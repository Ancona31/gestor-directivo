-- Pruebas de 0641: camino 2, «Programar sin protocolo / de urgencia» (la única salida de lo que
-- detiene el camino normal). Jefe y médico de base sí; residente no; motivo obligatorio; queda
-- quién, cuándo, motivo y qué faltaba; el paciente queda «Listo para programar» marcado «Sin
-- protocolo completo» con lo que falta; los pendientes siguen abiertos; la marca termina sola al
-- completarse; se deshace (quien la puso o el jefe). Dos unidades: la vecina no ve ni toca nada.
-- Sin hora fija.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso default 'urgencias',
                                            grave boolean default false) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => via <> 'posquirurgico',
    p_cirujano_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000641e1'::uuid end,
    p_grave => grave, p_grave_motivo => case when grave then 'Choque' end) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(est uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = est and tipo = t and estado = 'abierto'
   order by nacio_en, creado_en, id limit 1
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;
-- Protocolo completo con los valores dados (lo demás normal) y la VPA con el resultado dado.
create or replace function pg_temp.completar(est uuid, hb numeric default 13, tp numeric default 12,
                                             plt integer default 250000, glu numeric default 100,
                                             tsh numeric default null, vpa text default 'apto')
returns void language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, hb, tp, plt, glu, tsh, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  if vpa is not null then
    perform app.fn_capturar_valoracion(est, 'vpa', vpa::public.resultado_valoracion, app.fecha_merida(now()), null,
                                       case when vpa <> 'apto' then 'Nota de prueba' end, gen_random_uuid(), null);
  end if;
end $$;
-- Claves del juicio de una estancia.
create or replace function pg_temp.claves(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave'
                 from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m
                where e.id = est)
$$;
-- Claves de los avisos (no bloquean) de una estancia.
create or replace function pg_temp.avisos(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave'
                 from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'avisos') m
                where e.id = est)
$$;
-- Envejece un pendiente (como si llevara ese tiempo): solo el dueño, disparador apagado.
create or replace function pg_temp.envejecer(pendiente uuid, hace interval) returns void
language plpgsql as $$
begin
  alter table public.pendientes disable trigger fila_fija;
  update public.pendientes
     set creado_en = creado_en - hace, nacio_en = nacio_en - hace, proceso_desde = proceso_desde - hace
   where id = pendiente;
  alter table public.pendientes enable trigger fila_fija;
end $$;
-- LAS INVARIANTES, sobre todo el servicio (como dueño, sin RLS). Devuelve cuántas estancias revisó.
create or replace function pg_temp.invariantes(servicio uuid) returns integer
language plpgsql as $$
declare
  e public.estancias;
  j jsonb;
  prog public.pendientes;
  n integer := 0;
begin
  for e in select * from public.estancias x
            where x.servicio_id = servicio and x.egreso_en is null and x.invalidada_en is null loop
    n := n + 1;
    -- (1) Nada desfasado: el estado guardado es el que se deriva.
    assert e.estado = app.estado_derivado(e), format('desfasado %s: %s ≠ %s', e.id, e.estado, app.estado_derivado(e));
    continue when not e.requiere_protocolo or e.estado_manual
               or e.estado not in ('recien_ingresado', 'listo_para_programar');
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    select * into prog from public.pendientes p
     where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto';
    -- (2) Listo ⇔ sin motivos.
    assert (j ->> 'listo')::boolean = (jsonb_array_length(j -> 'motivos') = 0), j::text;
    -- (3) «Listo para programar» ⇔ «Programar» abierto y listo ⇔ el juicio listo.
    assert (e.estado = 'listo_para_programar') = (j ->> 'listo')::boolean, format('%s %s', e.estado, j);
    assert (e.estado = 'listo_para_programar')
           = (prog.id is not null and coalesce(prog.datos ->> 'condicion', 'listo') = 'listo'),
           format('estado %s, «Programar» %s', e.estado, prog.datos);
    -- (5) Falta y aviso no se mezclan: un aviso nunca bloquea, una falta nunca es aviso.
    assert not exists (select from jsonb_array_elements(j -> 'motivos') m where app.protocolo_es_aviso(m ->> 'clave'))
       and not exists (select from jsonb_array_elements(j -> 'avisos') m where not app.protocolo_es_aviso(m ->> 'clave')),
           j::text;
    -- (4) La VPA no renace ni se duplica (0643): a lo más una abierta, y ninguna nacida al
    --     recalcular. «Falta VPA» sin pendiente se captura en «Completar protocolo».
    assert (select count(*) from public.pendientes p
             where p.estancia_id = e.id and p.tipo = 'vpa' and p.estado = 'abierto') <= 1,
           format('VPA duplicada en %s', e.id);
    assert not exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.tipo = 'vpa' and p.datos ->> 'reabre' = 'vpa_del_protocolo'),
           format('VPA renacida en %s', e.id);
  end loop;
  return n;
end $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000641a1', 'Hospital de prueba A7'),
  ('00000000-0000-0000-0000-0000000641a2', 'Hospital de prueba B7');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000641b1', '00000000-0000-0000-0000-0000000641a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000641b2', '00000000-0000-0000-0000-0000000641a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000641b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000641f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000641d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000641e9', '00000000-0000-0000-0000-0000000641a1',
   '00000000-0000-0000-0000-0000000641b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000641f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000641c1', '00000000-0000-0000-0000-0000000641a1', '00000000-0000-0000-0000-0000000641b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000641c2', '00000000-0000-0000-0000-0000000641a1', '00000000-0000-0000-0000-0000000641b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000641c3', '00000000-0000-0000-0000-0000000641a1', '00000000-0000-0000-0000-0000000641b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000641e1', '00000000-0000-0000-0000-0000000641a1', '00000000-0000-0000-0000-0000000641b1', 'medico_base', 'Dr. Cirujano Prueba'),
  ('00000000-0000-0000-0000-0000000641c9', '00000000-0000-0000-0000-0000000641a2', '00000000-0000-0000-0000-0000000641b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000641c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986070' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000641%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000641b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000641b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000641d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000641d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;


set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000641d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000641c9');
select pg_temp.como('00000000-0000-0000-0000-0000000641d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000641c3');
select pg_temp.como('00000000-0000-0000-0000-0000000641d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000641c1');

-- Pacientes: le falta la VPA; grave; VPA «no apto»; completo.
do $$
begin
  perform pg_temp.guardar('vpa', pg_temp.ingresar('Sin vpa', '6070000001'));
  perform pg_temp.completar(pg_temp.k('vpa'), vpa => null);
  perform pg_temp.guardar('grave', pg_temp.ingresar('Grave', '6070000002', grave => true));
  perform pg_temp.completar(pg_temp.k('grave'));
  perform pg_temp.guardar('noapto', pg_temp.ingresar('No apto', '6070000003'));
  perform pg_temp.completar(pg_temp.k('noapto'), vpa => 'no_apto');
  perform pg_temp.guardar('listo', pg_temp.ingresar('Listo', '6070000004'));
  perform pg_temp.completar(pg_temp.k('listo'));
  -- El residente NO programa sin protocolo.
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'urgencia')$q$, pg_temp.k('vpa')))
         like '42501:%jefe y los médicos de base%';
end $$;

reset role;
do $$
begin
  assert (select estado from public.estancias where id = pg_temp.k('vpa')) = 'recien_ingresado';
  assert (select estado from public.estancias where id = pg_temp.k('grave')) = 'recien_ingresado';
  assert (select estado from public.estancias where id = pg_temp.k('noapto')) = 'recien_ingresado';
  assert (select estado from public.estancias where id = pg_temp.k('listo')) = 'listo_para_programar';
  assert not exists (select from public.protocolo_excepciones);
end $$;

-- Médico de base: motivo obligatorio; «Otro» con texto.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000641d3');
do $$
declare r jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, null)$q$, pg_temp.k('vpa'))) like '22023:%motivo%';
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'otro', '  ')$q$, pg_temp.k('vpa'))) like '22023:%motivo%';
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'capricho')$q$, pg_temp.k('vpa'))) like '22023:%';
  -- Al que no le falta nada: el camino normal.
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'urgencia')$q$, pg_temp.k('listo')))
         like '22023:%No le falta nada%';
  r := app.fn_programar_sin_protocolo(pg_temp.k('vpa'), 'urgencia', null, '00000000-0000-0000-0000-00000632aa01');
  assert r ->> 'estado' = 'listo_para_programar' and not (r ->> 'repetido')::boolean, r::text;
  assert r -> 'faltaba' @> '[{"clave": "falta_vpa"}]', r::text;
  perform pg_temp.guardar('ex_vpa', (r ->> 'excepcion_id')::uuid);
  -- Idempotente por clave; una vigente por paciente.
  assert (app.fn_programar_sin_protocolo(pg_temp.k('vpa'), 'urgencia', null, '00000000-0000-0000-0000-00000632aa01')
          ->> 'repetido')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'indicacion')$q$, pg_temp.k('vpa')))
         like '22023:%Ya está marcado%';
  -- Grave y «no apto» también tienen salida (camino 2), con su motivo.
  r := app.fn_programar_sin_protocolo(pg_temp.k('grave'), 'otro', 'Lo indica el jefe de cirugía');
  assert r ->> 'estado' = 'listo_para_programar' and r -> 'faltaba' @> '[{"clave": "grave"}]', r::text;
  r := app.fn_programar_sin_protocolo(pg_temp.k('noapto'), 'sin_especialista');
  assert r ->> 'estado' = 'listo_para_programar' and r -> 'faltaba' @> '[{"clave": "vpa_no_apto"}]', r::text;
  perform pg_temp.guardar('ex_noapto', (r ->> 'excepcion_id')::uuid);
end $$;

reset role;
do $$
declare
  e public.estancias;
  j jsonb;
begin
  perform pg_temp.invariantes('00000000-0000-0000-0000-0000000641b1');
  select * into e from public.estancias where id = pg_temp.k('vpa');
  j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
  -- Listo, con la marca y la lista de lo que falta (de la misma fuente).
  assert (j ->> 'listo')::boolean and j -> 'motivos' = '[]', j::text;
  assert j -> 'sin_protocolo_completo' @> '{"origen": "excepcion", "motivo": "urgencia", "por": "Dra. Base Prueba"}', j::text;
  assert j #> '{sin_protocolo_completo,faltan}' @> '[{"clave": "falta_vpa"}]', j::text;
  -- «Programar» abierto y listo; la VPA sigue abierta (los pendientes del protocolo no se cierran).
  assert exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'programar_cirugia'
                    and p.estado = 'abierto' and p.datos ->> 'condicion' = 'listo');
  assert exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'vpa' and p.estado = 'abierto');
  -- La lectura del censo la trae.
  assert app.censo_fila(e) #>> '{protocolo,sin_protocolo_completo,motivo}' = 'urgencia';
  -- Registro: quién, cuándo, motivo, qué faltaba; auditado.
  assert (select puesta_por = '00000000-0000-0000-0000-0000000641c3' and faltaba @> '[{"clave": "falta_vpa"}]'
            from public.protocolo_excepciones where id = pg_temp.k('ex_vpa'));
  -- Lo que detiene a «Programar» (piel, otro) NO lo salta el camino 2: es una decisión aparte.
  assert app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) ->> 'listo' = 'true';
end $$;

-- Sin escritura directa.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000641d1');
do $$
begin
  assert pg_temp.error_de(format($q$update public.protocolo_excepciones set nota = 'x' where id = %L$q$, pg_temp.k('ex_vpa')))
         like '42501:%';
  assert pg_temp.error_de(format($q$delete from public.protocolo_excepciones where id = %L$q$, pg_temp.k('ex_vpa')))
         like '42501:%';
  -- El residente no la deshace (no la puso ni es jefe).
  assert pg_temp.error_de(format($q$select app.fn_deshacer_sin_protocolo(%L)$q$, pg_temp.k('ex_noapto'))) like '42501:%';
  -- El residente sí ve la marca (lectura del servicio).
  assert (select count(*) from public.protocolo_excepciones) = 3;
  -- Completar lo que faltaba: la marca se va sola.
  perform app.fn_capturar_valoracion(pg_temp.k('vpa'), 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
end $$;

reset role;
do $$
declare e public.estancias;
begin
  select * into e from public.estancias where id = pg_temp.k('vpa');
  assert e.estado = 'listo_para_programar';
  assert (select terminada_en is not null and terminada_nota = 'Se completó el protocolo'
            from public.protocolo_excepciones where id = pg_temp.k('ex_vpa'));
  assert not (app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) ? 'sin_protocolo_completo');
end $$;

-- El jefe deshace la de otro: vuelve a detenerse en el camino normal.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000641f1');
do $$
declare r jsonb;
begin
  r := app.fn_deshacer_sin_protocolo(pg_temp.k('ex_noapto'));
  assert r ->> 'estado' = 'recien_ingresado' and not (r ->> 'repetido')::boolean, r::text;
  assert (app.fn_deshacer_sin_protocolo(pg_temp.k('ex_noapto')) ->> 'repetido')::boolean;
end $$;
reset role;
do $$
begin
  assert (select deshecha_por = '00000000-0000-0000-0000-0000000641e9' from public.protocolo_excepciones
           where id = pg_temp.k('ex_noapto'));
  perform pg_temp.invariantes('00000000-0000-0000-0000-0000000641b1');
  -- Auditoría: la tabla queda en el registro.
  assert exists (select from pg_trigger where tgrelid = 'public.protocolo_excepciones'::regclass and tgname = 'auditar');
end $$;

-- La vecina (otra unidad) no ve ni toca nada.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000641d9');
do $$
begin
  assert (select count(*) from public.protocolo_excepciones) = 0;
  assert pg_temp.error_de(format($q$select app.fn_programar_sin_protocolo(%L, 'urgencia')$q$, pg_temp.k('grave')))
         like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_sin_protocolo(%L)$q$, pg_temp.k('ex_noapto'))) like '42501:%';
end $$;

reset role;
rollback;
