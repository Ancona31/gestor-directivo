-- Pruebas de 0642: el material de osteosíntesis termina al imprimir la hoja o al entregarla (lo
-- primero), queda «Material solicitado» con quién y cuándo, sin «recabar»; el dato se consulta
-- (app.material_solicitado_de). Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
    p_cirujano_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000642e1'::uuid end,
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
    -- (4) «Falta VPA» siempre tiene su VPA abierta que capturar.
    assert not (j -> 'motivos' @> '[{"clave": "falta_vpa"}]')
           or exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'vpa' and p.estado = 'abierto'),
           format('falta VPA sin pendiente en %s', e.id);
  end loop;
  return n;
end $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000642a1', 'Hospital de prueba A33'),
  ('00000000-0000-0000-0000-0000000642a2', 'Hospital de prueba B33');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000642b1', '00000000-0000-0000-0000-0000000642a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000642b2', '00000000-0000-0000-0000-0000000642a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000642b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000642f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000642d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000642e9', '00000000-0000-0000-0000-0000000642a1',
   '00000000-0000-0000-0000-0000000642b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000642f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000642c1', '00000000-0000-0000-0000-0000000642a1', '00000000-0000-0000-0000-0000000642b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000642c2', '00000000-0000-0000-0000-0000000642a1', '00000000-0000-0000-0000-0000000642b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000642c3', '00000000-0000-0000-0000-0000000642a1', '00000000-0000-0000-0000-0000000642b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000642e1', '00000000-0000-0000-0000-0000000642a1', '00000000-0000-0000-0000-0000000642b1', 'medico_base', 'Dr. Cirujano Prueba'),
  ('00000000-0000-0000-0000-0000000642c9', '00000000-0000-0000-0000-0000000642a2', '00000000-0000-0000-0000-0000000642b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000642c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986060' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000642%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000642b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000642b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000642d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000642d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;


-- La función es interna (1317): se lee como la llamaría otra función.
create function pg_temp.solicitado(e public.estancias) returns jsonb language sql security definer
  as $$ select app.material_solicitado_de(e) $$;
grant execute on function pg_temp.solicitado(public.estancias) to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000642d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000642c9');
select pg_temp.como('00000000-0000-0000-0000-0000000642d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000642c1');

do $$
declare
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Material', '6330000001'));
  m public.pendientes;
  r jsonb;
begin
  assert pg_temp.solicitado((select x from public.estancias x where x.id = e)) ->> 'solicitado' = 'false';
  m := app.fn_crear_pendiente(e, 'material_osteosintesis', 'Placa DCP 4.5 de 8 orificios', '{"escrito": true}',
                              gen_random_uuid());
  perform pg_temp.guardar('m', m.id);
  -- «Ya la entregué sin imprimir»: se termina ahí (sin «recabar»).
  perform app.fn_pendiente_solicitar(m.id, gen_random_uuid());
  assert (select estado = 'resuelto' and cierre_decision = 'hecho' and cierre_nota = 'Material solicitado'
                 and cerrado_por = '00000000-0000-0000-0000-0000000642c1'
            from public.pendientes where id = m.id), 'se cierra al entregarla';
  r := pg_temp.solicitado((select x from public.estancias x where x.id = e));
  assert r @> '{"solicitado": true, "modo": "sin_imprimir", "por": "Res Uno Prueba",
                "material": "Placa DCP 4.5 de 8 orificios"}', r::text;
  -- Otro pedido de material, sin solicitar: sigue abierto (solo cierra la solicitud).
  m := app.fn_crear_pendiente(e, 'material_osteosintesis', 'Clavo centromedular', '{"escrito": true}', gen_random_uuid());
  perform pg_temp.guardar('m2', m.id);
  assert (select estado = 'abierto' from public.pendientes where id = m.id);
end $$;

-- La solicitud heredada al reabrir con «Deshacer» no vuelve a cerrar.
reset role;
do $$
declare
  m public.pendientes := pg_temp.p(pg_temp.k('m2'));
begin
  -- (La impresa es la misma fila con su hoja: se prueba en la e2e «Imprimir solicitud».)
  insert into public.pendiente_solicitudes (unidad_id, servicio_id, pendiente_id, estancia_id, modo, registrada_por,
                                            heredada_de)
  select m.unidad_id, m.servicio_id, m.id, m.estancia_id, 'sin_imprimir', '00000000-0000-0000-0000-0000000642c1',
         (select s.id from public.pendiente_solicitudes s where s.pendiente_id = pg_temp.k('m'));
  assert (select estado = 'abierto' from public.pendientes where id = m.id), 'la heredada no cierra';
  -- Un pendiente de otro tipo con solicitud no se toca (solo el material).
  assert exists (select from pg_trigger where tgname = 'material_solicitado'
                                          and tgrelid = 'public.pendiente_solicitudes'::regclass);
end $$;

-- La vecina no ve el dato ni puede solicitar lo ajeno.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000642d9');
do $$
begin
  assert (select count(*) from public.pendiente_solicitudes) = 0;
  assert not exists (select from public.estancias where id = pg_temp.k('e'));
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)', pg_temp.k('m2'))) like 'P0002:%';
end $$;

reset role;
rollback;
