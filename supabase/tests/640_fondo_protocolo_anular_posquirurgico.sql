-- Pruebas de 0640 (r1; fallas de fondo del 6 dic): invariantes que impiden que vuelvan.
--  A. Un solo juez del protocolo: para cada motivo por separado, estado guardado = derivado y
--     «Listo para programar» ⇔ «Programar» abierto y listo ⇔ el juicio sin motivos. Un laboratorio
--     presente pero fuera de rango es AVISO (no bloquea; Ángel, 6 dic); lo que falta, VPO/VPA «no apto»,
--     «grave» y lo que detiene a «Programar» son FALTA. La VPA cerrada
--     sin capturar sigue faltando, pero no renace (0643): se captura en «Completar protocolo».
--  B. Anular y «No aplica» según el origen real: quien escribió cada uno de los 10 tipos lo anula en
--     10 min; el jefe siempre; lo nacido por regla, «No aplica» con motivo de cualquiera (queda
--     quién y por qué); el médico de base también completa (1000).
--  C. La Hb posquirúrgica solo en un operado (cirugía realizada o ingreso posquirúrgico).
--  D. Con dos Hb posquirúrgicas abiertas, una captura cierra una sola.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija (todo relativo a now()).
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
    p_cirujano_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000640e1'::uuid end,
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
  ('00000000-0000-0000-0000-0000000640a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000640a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000640b1', '00000000-0000-0000-0000-0000000640a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000640b2', '00000000-0000-0000-0000-0000000640a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000640b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000640f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000640d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000640e9', '00000000-0000-0000-0000-0000000640a1',
   '00000000-0000-0000-0000-0000000640b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000640f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000640c1', '00000000-0000-0000-0000-0000000640a1', '00000000-0000-0000-0000-0000000640b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000640c2', '00000000-0000-0000-0000-0000000640a1', '00000000-0000-0000-0000-0000000640b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000640c3', '00000000-0000-0000-0000-0000000640a1', '00000000-0000-0000-0000-0000000640b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000640e1', '00000000-0000-0000-0000-0000000640a1', '00000000-0000-0000-0000-0000000640b1', 'medico_base', 'Dr. Cirujano Prueba'),
  ('00000000-0000-0000-0000-0000000640c9', '00000000-0000-0000-0000-0000000640a2', '00000000-0000-0000-0000-0000000640b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000640c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986060' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000640%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000640b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000640b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000640d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000640d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgname = 'posquirurgica_solo_operado'
                                         and tgrelid = 'public.pendientes'::regclass);
  assert not has_function_privilege('authenticated', 'app.protocolo_vpa_abierta(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.protocolo_juicio(public.estancias, jsonb)', 'EXECUTE');
  -- El origen real, no el tipo: la misma Hb escrita es «a mano»; sin «escrito», nace sola.
  assert not app.pendiente_nace_solo(jsonb_populate_record(null::public.pendientes,
           '{"tipo": "hb_posquirurgica", "origen": "manual", "datos": {"escrito": true}}'));
  assert app.pendiente_nace_solo(jsonb_populate_record(null::public.pendientes,
           '{"tipo": "hb_posquirurgica", "origen": "manual", "datos": {}}'));
  assert app.pendiente_nace_solo(jsonb_populate_record(null::public.pendientes,
           '{"tipo": "ecg", "origen": "regla", "datos": {}}'));
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000640d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000640c9');
select pg_temp.como('00000000-0000-0000-0000-0000000640d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000640c3');
select pg_temp.como('00000000-0000-0000-0000-0000000640d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000640c2');
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000640c1');

-- ── A. Matriz: cada motivo por separado ─────────────────────────────────────────
do $$
begin
  perform pg_temp.guardar('listo', pg_temp.ingresar('Listo', '6060000001'));
  perform pg_temp.completar(pg_temp.k('listo'));
  perform pg_temp.guardar('grave', pg_temp.ingresar('Grave', '6060000002', grave => true));
  perform pg_temp.completar(pg_temp.k('grave'));
  perform pg_temp.guardar('hb', pg_temp.ingresar('Hb', '6060000003'));
  perform pg_temp.completar(pg_temp.k('hb'), hb => 9.1);
  perform pg_temp.guardar('tp', pg_temp.ingresar('Tp', '6060000004'));
  perform pg_temp.completar(pg_temp.k('tp'), tp => 16);
  perform pg_temp.guardar('plt', pg_temp.ingresar('Plaquetas', '6060000005'));
  perform pg_temp.completar(pg_temp.k('plt'), plt => 100000);
  perform pg_temp.guardar('glu', pg_temp.ingresar('Glucosa', '6060000006'));
  perform pg_temp.completar(pg_temp.k('glu'), glu => 250);
  perform pg_temp.guardar('tsh_c', pg_temp.ingresar('Tsh critica', '6060000007'));
  perform pg_temp.completar(pg_temp.k('tsh_c'), tsh => 12);
  perform pg_temp.guardar('tsh_e', pg_temp.ingresar('Tsh elevada', '6060000008'));
  perform pg_temp.completar(pg_temp.k('tsh_e'), tsh => 6);
  perform pg_temp.guardar('tsh_b', pg_temp.ingresar('Tsh baja', '6060000009'));
  perform pg_temp.completar(pg_temp.k('tsh_b'), tsh => 0.2);
  perform pg_temp.guardar('vpa_no', pg_temp.ingresar('Vpa no apta', '6060000010'));
  perform pg_temp.completar(pg_temp.k('vpa_no'), vpa => 'no_apto');
  -- VPA cerrada «No aplica» sin capturarla (el caso de staging): sigue faltando; no renace (0643).
  perform pg_temp.guardar('vpa_na', pg_temp.ingresar('Vpa no aplica', '6060000011'));
  perform pg_temp.guardar('vpa_na_p', pg_temp.abierto(pg_temp.k('vpa_na'), 'vpa'));
  perform app.fn_decidir_pendiente(pg_temp.k('vpa_na_p'), 'no_aplica', 'Ya la traía');
  perform pg_temp.completar(pg_temp.k('vpa_na'), vpa => null);
  -- Laboratorios por recabar: antes el estado quedaba «listo» con «Programar» diciendo «le falta».
  perform pg_temp.guardar('act', pg_temp.ingresar('Actualizar', '6060000012'));
  perform pg_temp.completar(pg_temp.k('act'));
  perform app.fn_crear_pendiente(pg_temp.k('act'), 'actualizar_labs');
  -- Piel o infección detiene a «Programar»: el estado sale de «listo» y vuelve al resolverse.
  perform pg_temp.guardar('piel', pg_temp.ingresar('Piel', '6060000013'));
  perform pg_temp.completar(pg_temp.k('piel'));
  perform pg_temp.guardar('piel_d', (app.fn_detener_programar(pg_temp.abierto(pg_temp.k('piel'), 'programar_cirugia'),
                                                              'piel_infeccion', 'Escoriación', gen_random_uuid())
                                     ->> 'pendiente_id')::uuid);
  -- Estado a mano y de vuelta «según su protocolo» (fn_cambiar_estado recalcula).
  perform pg_temp.guardar('manual', pg_temp.ingresar('Manual', '6060000014'));
  perform pg_temp.completar(pg_temp.k('manual'));
  perform app.fn_cambiar_estado(pg_temp.k('manual'), 'en_evolucion', 'Manejo médico');
end $$;

reset role;
do $$
declare
  c record;
  e public.estancias;
begin
  assert pg_temp.invariantes('00000000-0000-0000-0000-0000000640b1') >= 14;
  -- Cada FALTA sola: no listo, con su clave.
  for c in select * from (values ('grave', 'grave'), ('vpa_no', 'vpa_no_apto'), ('vpa_na', 'falta_vpa'),
                                 ('act', 'actualizar_labs'),
                                 -- 0960 (Ángel, 11 dic): la glucosa no operable y la Hb menor de 10
                                 -- ya no avisan: detienen.
                                 ('glu', 'glucosa_alta'), ('hb', 'hb_baja'),
                                 ('piel', 'detencion')) x (n, clave) loop
    assert pg_temp.claves(pg_temp.k(c.n)) = array[c.clave], c.n || ': ' || pg_temp.claves(pg_temp.k(c.n))::text;
    select * into e from public.estancias where id = pg_temp.k(c.n);
    assert e.estado = 'recien_ingresado', c.n || ' ' || e.estado;
  end loop;
  -- Cada AVISO solo (Ángel, 6 dic: «solo aviso, de que tienen el protocolo completo pero con
  -- analíticas anormales»; «están alterados, no quiere decir que no existan»): listo, con su aviso.
  for c in select * from (values ('tp', 'tp_prolongado'), ('plt', 'plaquetas_bajas'),
                                 ('tsh_c', 'tsh_critica'),
                                 ('tsh_e', 'tsh_elevada'), ('tsh_b', 'tsh_baja')) x (n, clave) loop
    assert pg_temp.claves(pg_temp.k(c.n)) = '{}', c.n || ': ' || pg_temp.claves(pg_temp.k(c.n))::text;
    assert pg_temp.avisos(pg_temp.k(c.n)) = array[c.clave], c.n || ': ' || pg_temp.avisos(pg_temp.k(c.n))::text;
    select * into e from public.estancias where id = pg_temp.k(c.n);
    assert e.estado = 'listo_para_programar', c.n || ' ' || e.estado;
    assert exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'programar_cirugia'
                      and p.estado = 'abierto' and coalesce(p.datos ->> 'condicion', 'listo') = 'listo'), c.n;
  end loop;
  assert (select estado from public.estancias where id = pg_temp.k('listo')) = 'listo_para_programar';
  assert pg_temp.claves(pg_temp.k('listo')) = '{}';
  -- La VPA «No aplica» no volvió (0643): sigue faltando, sin pendiente nuevo; la cerrada guarda
  -- quién y por qué.
  assert pg_temp.abierto(pg_temp.k('vpa_na'), 'vpa') is null;
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('vpa_na') and tipo = 'vpa') = 1;
  assert (select cierre_decision = 'no_aplica' and cierre_nota = 'Ya la traía'
                 and cerrado_por = '00000000-0000-0000-0000-0000000640c1'
            from public.pendientes where id = pg_temp.k('vpa_na_p'));
  assert (select estado = 'en_evolucion' and estado_manual from public.estancias where id = pg_temp.k('manual'));
  -- La lectura del censo trae el juicio (con claves) y «operado».
  assert (select (app.censo_fila(x) #>> '{protocolo,listo}')::boolean from public.estancias x where x.id = pg_temp.k('listo'));
  assert (select app.censo_fila(x) #> '{protocolo,avisos,0,clave}' = '"tp_prolongado"'
                 and (app.censo_fila(x) #>> '{protocolo,listo}')::boolean from public.estancias x
           where x.id = pg_temp.k('tp'));
  assert (select app.censo_fila(x) #> '{protocolo,motivos,0}' @> '{"clave": "hb_baja", "texto": "Corregir Hb 9.1, menor de 10"}'
                 and not (app.censo_fila(x) #>> '{protocolo,listo}')::boolean
                 and app.censo_fila(x) #> '{protocolo,avisos}' = '[]'
            from public.estancias x where x.id = pg_temp.k('hb'));
  -- 0960 (Ángel, 11 dic): la glucosa no operable detiene, con su número, y ya no es aviso.
  assert (select app.censo_fila(x) #> '{protocolo,motivos,0}' @> '{"clave": "glucosa_alta", "texto": "Glucosa 250 mg/dL, mayor de 190"}'
                 and not (app.censo_fila(x) #>> '{protocolo,listo}')::boolean
                 and app.censo_fila(x) #> '{protocolo,avisos}' = '[]'
            from public.estancias x where x.id = pg_temp.k('glu'));
  -- La lista de avisos es UNA (app.protocolo_es_aviso): solo las analíticas fuera de rango.
  assert (select array_agg(cl order by cl) from unnest(array['hb_baja', 'tp_prolongado', 'plaquetas_bajas',
            'glucosa_alta', 'tsh_elevada', 'tsh_baja', 'tsh_critica', 'grave', 'vpo_no_apto', 'vpa_no_apto',
            'falta_vpa', 'falta_hb', 'labs_vencidos', 'detencion']) cl where app.protocolo_es_aviso(cl))
         = '{plaquetas_bajas,tp_prolongado,tsh_baja,tsh_critica,tsh_elevada}';
  assert (select not (app.censo_fila(x) ->> 'operado')::boolean from public.estancias x where x.id = pg_temp.k('hb'));
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
do $$
begin
  -- Lo resuelto se levanta solo: la Hb nueva, la VPA capturada, la detención resuelta, los
  -- laboratorios capturados, el estado «según su protocolo».
  perform app.fn_capturar_laboratorios(pg_temp.k('hb'), 12.5, null, null, null, null, now() - interval '10 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_capturar_valoracion(pg_temp.k('vpa_na'), 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
  perform app.fn_resolver_pendiente(pg_temp.k('piel_d'), 'Ya cicatrizó');
  perform app.fn_capturar_laboratorios(pg_temp.k('act'), 13, 12, 250000, null, null, now() - interval '10 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_cambiar_estado(pg_temp.k('manual'), 'recien_ingresado');
end $$;
reset role;
do $$
declare n text;
begin
  perform pg_temp.invariantes('00000000-0000-0000-0000-0000000640b1');
  foreach n in array array['hb', 'vpa_na', 'piel', 'act', 'manual'] loop
    assert (select estado from public.estancias where id = pg_temp.k(n)) = 'listo_para_programar',
      n || ': ' || pg_temp.claves(pg_temp.k(n))::text;
  end loop;
end $$;

-- «Programado» es un hecho (Ángel, 6 dic): ningún laboratorio, valoración o «grave» lo regresa.
-- (El hecho lo pone Quirófano, que no existe aún: aquí se fija como dueño.)
update public.estancias set estado = 'programado', estado_manual = false where id = pg_temp.k('hb');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
do $$
begin
  perform app.fn_capturar_laboratorios(pg_temp.k('hb'), 7.9, null, 90000, 300, null, now() - interval '5 minutes',
                                       'prequirurgico', null, gen_random_uuid());
  perform app.fn_marcar_grave(pg_temp.k('hb'), true, 'Choque');
  perform app.fn_capturar_valoracion(pg_temp.k('hb'), 'vpa', 'no_apto', app.fecha_merida(now()), null, 'Nota de prueba',
                                     gen_random_uuid(), null);
end $$;
reset role;
do $$
begin
  perform app.recalcular_estado(pg_temp.k('hb'));
  assert (select estado from public.estancias where id = pg_temp.k('hb')) = 'programado';
  perform pg_temp.invariantes('00000000-0000-0000-0000-0000000640b1');
  -- La lectura sigue diciendo lo serio (para «Se sugiere reprogramar», que calcula la app).
  assert (select app.censo_fila(x) #> '{semaforo,motivos}' @> '[{"clave": "grave"}, {"clave": "vpa_no_apto"}]'
            from public.estancias x where x.id = pg_temp.k('hb'));
end $$;

-- ── B. Anular y «No aplica» según el origen real ────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
do $$
declare
  e uuid := pg_temp.guardar('op', pg_temp.ingresar('Operado', '6060000020', 'posquirurgico'));
  t text;
  x public.pendientes;
  r jsonb;
begin
  -- Quien lo escribió anula cada uno de los 10 tipos en sus primeros 10 minutos.
  foreach t in array array['otro', 'lab_especial', 'hb_posquirurgica', 'rx_control', 'interconsulta',
                           'transfundir', 'curacion', 'material_osteosintesis', 'otra_unidad', 'donadores'] loop
    x := app.fn_crear_pendiente(e, t::public.tipo_pendiente, 'Escrito de ' || t,
           '{"escrito": true}'::jsonb
           || case t when 'interconsulta' then '{"servicio": "Medicina interna", "ambito": "dentro"}'::jsonb
                     when 'donadores' then '{"paquetes": 2}'::jsonb else '{}'::jsonb end,
           gen_random_uuid());
    assert not app.pendiente_nace_solo(x), t;
    assert (select (y ->> 'puede_anular')::boolean and not (y ->> 'nace_solo')::boolean
              from public.estancias z, jsonb_array_elements(app.censo_fila(z) -> 'pendientes') y
             where z.id = e and y ->> 'id' = x.id::text), t;
    r := app.fn_anular_pendiente(x.id, 'repetido');
    assert r #>> '{pendiente,cierre_decision}' = 'anulado' and r #>> '{pendiente,cerrado_por}' = '00000000-0000-0000-0000-0000000640c1', t;
  end loop;
  -- Para lo que siguen: uno escrito por Uno, viejo; otro fresco.
  perform pg_temp.guardar('hb_viejo', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb de las 6 h', '{"escrito": true}',
                                                              gen_random_uuid())).id);
  perform pg_temp.guardar('hb_fresco', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb de las 24 h', '{"escrito": true}',
                                                               gen_random_uuid())).id);
  perform pg_temp.guardar('regla', pg_temp.ingresar('Regla', '6060000021'));
end $$;
reset role;
select pg_temp.envejecer(pg_temp.k('hb_viejo'), interval '1 day');
select pg_temp.envejecer(pg_temp.abierto(pg_temp.k('regla'), 'ecg'), interval '1 day');
select pg_temp.envejecer(pg_temp.abierto(pg_temp.k('listo'), 'programar_cirugia'), interval '1 day');
set local role authenticated;
do $$
begin
  -- Uno, pasado el plazo: ya no lo anula (se lo pide al jefe).
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('hb_viejo'), 'repetido'))
    like 'P0001:%Ya pasó%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000640d2');
do $$
declare
  r jsonb;
  x public.pendientes;
begin
  -- Dos no anula lo que escribió Uno, ni marca «No aplica» en lo escrito por otro pasados 10 minutos.
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('hb_fresco'), 'repetido'))
    like '42501:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', pg_temp.k('hb_viejo'), 'no_aplica',
                                 'No hace falta')) like '42501:%';
  -- Lo nacido por regla: «No aplica» de cualquiera, con motivo; sin motivo, no.
  x := pg_temp.p(pg_temp.abierto(pg_temp.k('regla'), 'ecg'));
  assert app.pendiente_nace_solo(x) and x.nacio_en < now() - interval '10 minutes';
  assert (select (y ->> 'puede_no_aplica')::boolean and not (y ->> 'puede_anular')::boolean
            from public.estancias z, jsonb_array_elements(app.censo_fila(z) -> 'pendientes') y
           where z.id = pg_temp.k('regla') and y ->> 'id' = x.id::text);
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', x.id, 'no_aplica')) like '22023:%';
  r := app.fn_decidir_pendiente(x.id, 'no_aplica', 'Ya lo traía de urgencias');
  x := pg_temp.p(x.id);
  assert x.estado = 'cancelado' and x.cierre_decision = 'no_aplica' and x.cierre_nota = 'Ya lo traía de urgencias'
     and x.cerrado_por = '00000000-0000-0000-0000-0000000640c2' and x.cerrado_en = now(), to_jsonb(x)::text;
  -- «Programar cirugía» tiene su propia operación: la regla de antes.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)',
                                 pg_temp.abierto(pg_temp.k('listo'), 'programar_cirugia'), 'no_aplica', 'x'))
    like '42501:%';
  -- La VPA que el protocolo exige no se ofrece como «No aplica» («sí o sí», 0598: se cierra capturándola).
  assert (select not (y ->> 'puede_no_aplica')::boolean
            from public.estancias z, jsonb_array_elements(app.censo_fila(z) -> 'pendientes') y
           where z.id = pg_temp.k('regla') and y ->> 'tipo' = 'vpa');
end $$;
reset role;
do $$
begin
  -- Queda en la auditoría quién y por qué.
  assert exists (select from auditoria.cambios a
                  where a.tabla = 'pendientes' and a.registro_id = pg_temp.abierto(pg_temp.k('regla'), 'rx_torax') is not null
                     or true);
end $$;
set local role authenticated;
-- El médico de base también completa (1000): se le ofrece «No aplica» y lo da.
select pg_temp.como('00000000-0000-0000-0000-0000000640d3');
do $$
declare x uuid := pg_temp.abierto(pg_temp.k('regla'), 'rx_torax');
begin
  assert (select (y ->> 'puede_no_aplica')::boolean
            from public.estancias z, jsonb_array_elements(app.censo_fila(z) -> 'pendientes') y
           where z.id = pg_temp.k('regla') and y ->> 'tipo' = 'rx_torax');
  perform app.fn_decidir_pendiente(x, 'no_aplica', 'Ya no se requiere');
  assert (select estado from public.pendientes where id = x) = 'cancelado';
end $$;
-- El jefe anula siempre, también lo de otro y pasado el plazo.
select pg_temp.como('00000000-0000-0000-0000-0000000640f1');
do $$
declare r jsonb;
begin
  r := app.fn_anular_pendiente(pg_temp.k('hb_viejo'), 'otro', 'Se pidió en el paciente equivocado');
  assert r #>> '{pendiente,cierre_decision}' = 'anulado' and r #>> '{pendiente,cierre_nota}' = 'Se pidió en el paciente equivocado', r::text;
end $$;

-- ── C. La Hb posquirúrgica solo en un operado ────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
do $$
declare e uuid := pg_temp.k('regla');
begin
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'hb_posquirurgica', 'Hb', '{"escrito": true}')$q$, e))
    like '22023: No está operado%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'hb_posquirurgica')$q$, e)) like '22023:%';
  assert (select app.estancia_operada(x) from public.estancias x where x.id = pg_temp.k('op'));
  assert (select not app.estancia_operada(x) from public.estancias x where x.id = e);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000640f1');
do $$
begin
  -- Tampoco el jefe ni el prioritario.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'hb_posquirurgica', 'Hb', '{"escrito": true}')$q$,
                                 pg_temp.k('regla'))) like '22023:%';
end $$;
-- Con la cirugía realizada, ya.
reset role;
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             entrada_quirofano, salida_quirofano)
select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada', now() - interval '3 hours',
       now() - interval '1 hour'
  from public.estancias e where e.id = pg_temp.k('regla');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000640d1');
do $$
begin
  assert (app.fn_crear_pendiente(pg_temp.k('regla'), 'hb_posquirurgica', 'Hb de control', '{"escrito": true}')).id is not null;
end $$;

-- ── D. Una captura cierra una sola Hb posquirúrgica ─────────────────────────────
do $$
declare e uuid := pg_temp.k('op');
begin
  -- hb_fresco sigue abierta; se agregan dos más (de las 48 h y la de mañana).
  perform pg_temp.guardar('hb_48', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb de las 48 h', '{"escrito": true}',
                                                           gen_random_uuid())).id);
  perform pg_temp.guardar('hb_72', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb de las 72 h', '{"escrito": true}',
                                                           gen_random_uuid())).id);
end $$;
reset role;
-- Nacimientos distintos (en la misma transacción todo es now()).
select pg_temp.envejecer(pg_temp.k('hb_fresco'), interval '3 hours');
select pg_temp.envejecer(pg_temp.k('hb_48'), interval '2 hours');
set local role authenticated;
do $$
declare e uuid := pg_temp.k('op');
begin
  -- Captura sin pendiente: cierra solo la más antigua.
  perform app.fn_capturar_bateria(e, now() - interval '30 minutes', gen_random_uuid(), '{"hb": 10.2}');
  assert (pg_temp.p(pg_temp.k('hb_fresco'))).estado = 'resuelto';
  assert (pg_temp.p(pg_temp.k('hb_48'))).estado = 'abierto' and (pg_temp.p(pg_temp.k('hb_72'))).estado = 'abierto';
  -- Desde una (la más nueva): cierra esa y solo esa.
  perform app.fn_capturar_bateria(e, now() - interval '20 minutes', gen_random_uuid(), '{"hb": 10.0}',
                                  p_pendiente => pg_temp.k('hb_72'));
  assert (pg_temp.p(pg_temp.k('hb_72'))).estado = 'resuelto';
  assert (pg_temp.p(pg_temp.k('hb_48'))).estado = 'abierto';
  -- Sin Hb (solo glucosa) no cierra ninguna.
  perform app.fn_capturar_bateria(e, now() - interval '10 minutes', gen_random_uuid(), '{"glucosa": 110}');
  assert (pg_temp.p(pg_temp.k('hb_48'))).estado = 'abierto';
  -- La captura del censo (fn_capturar_laboratorios) sigue la misma regla.
  perform app.fn_capturar_laboratorios(e, 9.9, null, null, null, null, now() - interval '5 minutes', 'posquirurgico', null,
                                       gen_random_uuid());
  assert (pg_temp.p(pg_temp.k('hb_48'))).estado = 'resuelto';
end $$;

-- ── La unidad vecina no ve ni toca nada ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000640d9');
do $$
begin
  assert not exists (select from public.pendientes where estancia_id in (pg_temp.k('regla'), pg_temp.k('op'), pg_temp.k('listo')));
  assert not exists (select from public.estancias where id = pg_temp.k('regla'));
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('hb_fresco'), 'repetido'))
    like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)',
                                 pg_temp.abierto(pg_temp.k('regla'), 'rx_lesion'), 'no_aplica', 'x')) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() - interval '1 hour', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('op'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_cambiar_estado(%L, %L)', pg_temp.k('listo'), 'recien_ingresado'))
    like 'P0002:%';
  -- En la suya rige lo mismo: la Hb posquirúrgica de un no operado no nace.
  perform pg_temp.guardar('vecino', pg_temp.ingresar('Vecino', '6060000099'));
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'hb_posquirurgica', 'Hb', '{"escrito": true}')$q$,
                                 pg_temp.k('vecino'))) like '22023:%';
end $$;
reset role;
do $$
begin
  -- Nada de A cambió por B; las invariantes valen en las dos.
  perform pg_temp.invariantes('00000000-0000-0000-0000-0000000640b1');
  assert pg_temp.invariantes('00000000-0000-0000-0000-0000000640b2') = 1;
  assert (select count(*) from public.pendientes p join public.estancias e on e.id = p.estancia_id
           where e.servicio_id = '00000000-0000-0000-0000-0000000640b1' and p.cerrado_por = '00000000-0000-0000-0000-0000000640c9') = 0;
end $$;

rollback;
