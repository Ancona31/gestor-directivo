-- Pruebas de 1264 (Quirófano: la fecha del estudio nuevo en una solicitud de consulta externa). Dos
-- unidades: A (Ortopedia A) y B (Ortopedia B), la vecina, en otra zona horaria.
-- 1. Forma: servicio de la sesión en la primera línea, permisos, sin delete.
-- 2. La vecina (jefe y médico) no la encuentra; ni otro médico, ni un residente cambian
--    la de otro (la jefatura sí, desde la 1416).
-- 3. La fecha: ni futura, ni anterior a la que había, ni de un estudio ya vencido; punto inválido.
-- 4. Quien la mandó la pone: el aviso desaparece en la cola y en «Solicitudes» del jefe; repetir no
--    cambia nada; quedan la fecha anterior, quién y cuándo; la huella de A se mueve y la de B no.
-- 5. Programada (el aviso de su ficha desaparece) y suspendida sí; retirada y operada no.
-- Ninguna prueba depende de la hora del día.
begin;
\ir lib/sin_pantalla.sql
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001264' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid, texto text);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.kt(n text) returns text language sql as $$ select texto from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid, t text default null) returns uuid
language sql as $$
  insert into k values (n, v, t) on conflict (nombre) do update set id = excluded.id, texto = excluded.texto
  returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Una solicitud completa: laboratorios de hace 20 días, VPO de hace 30 y VPA de hace 10; con
-- incapacidad (riesgo de trabajo, desde hace 40 días) y material pedido.
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    jsonb_build_object('tiene', true, 'tipo', 'riesgo_trabajo', 'inicio', pg_temp.hoy(unidad) - 40),
    '{"requiere": true, "texto": "Placa de compresión de radio"}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo_quirofano(), 'la política se instala con Realtime presente';
  end if;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médicos de base c5 (equipo d5) y c6 (equipo d6),
--         residente c7 (equipo d7).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), médico de base c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd7', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Siete', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91264005'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), '91264006'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '91264008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d7'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c7'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
-- Lo que ven la cola externa y «Solicitudes» de una cirugía, con la sesión en curso.
create or replace function pg_temp.vigencia(cirugia uuid) returns text
language sql stable as $$ select c.vigencia || ':' || c.vence_punto from app.cola_externa() c where c.id = cirugia $$;
-- «Falta: …» en la cola de Mi servicio y en la ficha de la cirugía programada.
create or replace function pg_temp.falta_cola(cirugia uuid) returns jsonb
language sql stable as $$
  select i -> 'protocolo' -> 'falta' from jsonb_path_query(app.ms_cola(), '$.**') i
   where jsonb_typeof(i) = 'object' and i ? 'protocolo' and i -> 'ref' ->> 'id' = cirugia::text limit 1 $$;
create or replace function pg_temp.falta_ficha(cirugia uuid, fecha date) returns jsonb
language sql stable as $$
  select i -> 'protocoloIncompleto'
    from jsonb_path_query(app.ms_semana(date_trunc('week', fecha)::date), '$.**') i
   where jsonb_typeof(i) = 'object' and i ? 'protocoloIncompleto' and i::text like '%' || cirugia::text || '%' limit 1 $$;
create or replace function pg_temp.fechas(solicitud uuid) returns date[]
language sql security definer as $$
  select array[labs_fecha, vpo_fecha, vpa_fecha] from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.renovar(nombre text, punto text, fecha date) returns text
language sql as $$
  select pg_temp.error_de(format('select app.fn_renovar_estudios_externa(%L, %L)', pg_temp.k(nombre),
    jsonb_build_object(coalesce(punto, ''), fecha))) $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text := pg_get_functiondef('app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid)'::regprocedure);
begin
  assert has_function_privilege('authenticated', 'app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid)', 'EXECUTE');
  assert f ~ 'declare\s+v_servicio uuid := app\.exigir_captura\(\);';
  assert f !~* '\mdelete\M';
end $$;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sa', pg_temp.solicitar('a1', '4316207758', 'Paciente Estudio A'));
  perform pg_temp.guardar('sr', pg_temp.solicitar('a1', '4316207760', 'Paciente Retirado A'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sb', pg_temp.solicitar('a2', '4316207758', 'Paciente Estudio B'));
end $$;
reset role;
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
insert into k values ('ca', pg_temp.cirugia_de(pg_temp.k('sa')), null),
                     ('cr', pg_temp.cirugia_de(pg_temp.k('sr')), null),
                     ('cb', pg_temp.cirugia_de(pg_temp.k('sb')), null);
-- Pasa el tiempo: los laboratorios de A y los de B (hace 200 días) ya vencieron.
update public.solicitudes_externa set labs_fecha = labs_fecha - 180
 where id in (pg_temp.k('sa'), pg_temp.k('sb'));

-- ── 2. Quién no puede ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a2')) like 'P0002:%', 'médico vecino';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a2')) like 'P0002:%', 'jefe vecino';
  assert pg_temp.error_de(format('select app.fn_renovar_estudios_externa(%L, %L)', gen_random_uuid(),
                                 jsonb_build_object('laboratorios', pg_temp.hoy('a2')))) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1')) like '42501:%', 'otro médico';
  perform pg_temp.como(pg_temp.u('d7'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1')) like '42501:%', 'residente';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.vigencia(pg_temp.k('ca')) = 'vencida:laboratorios', pg_temp.vigencia(pg_temp.k('ca'));
  assert pg_temp.falta_cola(pg_temp.k('ca')) = '["Laboratorios"]', pg_temp.falta_cola(pg_temp.k('ca'))::text;
  perform pg_temp.como(null);
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1')) like '42501:%', 'sin sesión';
end $$;

-- ── 3. Qué fecha no ────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1') + 1) like '22023:%futura%';
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1') - 201) like '22023:%anterior%';
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1') - 150) like '22023:%vencido%';
  assert pg_temp.renovar('ca', 'vpa', pg_temp.hoy('a1') - 11) like '22023:%anterior%';
  assert pg_temp.renovar('ca', 'laboratorios', null) like '22023:%';
  assert pg_temp.renovar('ca', 'rayos', pg_temp.hoy('a1')) like '22023:%';
  assert pg_temp.renovar('ca', null, pg_temp.hoy('a1')) like '22023:%';
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 200, pg_temp.hoy('a1') - 30, pg_temp.hoy('a1') - 10],
    'ningún rechazo cambió nada';
end $$;

-- ── 4. Quien la mandó la pone ──────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('huella_a', null, app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('huella_b', null, app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30));
end $$;
reset role;
insert into k values
  ('avisos_a', null, (select count(*)::text from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text)),
  ('bitacora', null, (select count(*)::text from auditoria.cambios where registro_id = pg_temp.k('sa')));
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  -- Como en la app: otra transacción (la huella mira el xmin; la señal, una por transacción).
  perform set_config('app.quirofano_aviso', '', true);
  begin
    r := app.fn_renovar_estudios_externa(pg_temp.k('ca'), jsonb_build_object('laboratorios', pg_temp.hoy('a1') - 1));
  exception when others then
    raise;
  end;
  assert r = '{"faltan": [], "avisada": false}', r::text;
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 1, pg_temp.hoy('a1') - 30, pg_temp.hoy('a1') - 10],
    'solo cambia el punto pedido';
  -- Repetir (un reintento) no falla ni cambia nada; regresarla, no.
  perform app.fn_renovar_estudios_externa(pg_temp.k('ca'), jsonb_build_object('laboratorios', pg_temp.hoy('a1') - 1));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1') - 2) like '22023:%anterior%';
  -- El jefe: la cola y «Solicitudes» ya no la ven vencida; la huella se movió.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.falta_cola(pg_temp.k('ca')) = '[]', pg_temp.falta_cola(pg_temp.k('ca'))::text;
  assert pg_temp.vigencia(pg_temp.k('ca')) not like 'vencida%', pg_temp.vigencia(pg_temp.k('ca'));
  assert (select s.laboratorios_vence > pg_temp.hoy('a1') and s.laboratorios_fecha = pg_temp.hoy('a1') - 1
            from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('ca'));
  assert app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30) <> pg_temp.kt('huella_a');
  -- B: su huella y su solicitud vencida, intactas.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30) = pg_temp.kt('huella_b');
  assert pg_temp.vigencia(pg_temp.k('cb')) = 'vencida:laboratorios';
end $$;
reset role;
do $$
declare
  a auditoria.cambios;
begin
  -- Un solo cambio en la bitácora (el repetido no cuenta), con la fecha anterior, quién y cuándo.
  assert (select count(*) from auditoria.cambios where registro_id = pg_temp.k('sa'))
         = pg_temp.kt('bitacora')::integer + 1;
  select x.* into a from auditoria.cambios x where x.registro_id = pg_temp.k('sa') order by x.id desc limit 1;
  assert (a.antes ->> 'labs_fecha')::date = pg_temp.hoy('a1') - 200, a.antes::text;
  assert (a.despues ->> 'labs_fecha')::date = pg_temp.hoy('a1') - 1, a.despues::text;
  assert a.personal_declarado_id = pg_temp.u('c5') and a.servicio_id = pg_temp.u('b1');
  assert (select count(*) from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text)
         > pg_temp.kt('avisos_a')::integer, 'avisa al tablero de A';
end $$;

-- ── 5. Con fecha y suspendida sí; retirada y operada no ────────────────────────────────────────
update public.solicitudes_externa set vpo_fecha = vpo_fecha - 300 where id = pg_temp.k('sa');
set local role authenticated;
do $$
declare
  v_dia date := pg_temp.hoy('a1') + 28;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('ca'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 28, 480), 120);
  assert pg_temp.falta_ficha(pg_temp.k('ca'), v_dia) = '["Valoración preoperatoria"]',
    pg_temp.falta_ficha(pg_temp.k('ca'), v_dia)::text;
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_renovar_estudios_externa(pg_temp.k('ca'), jsonb_build_object('vpo', pg_temp.hoy('a1')));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.falta_ficha(pg_temp.k('ca'), v_dia) = '[]', 'el aviso desaparece de la ficha';
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_retirar_externa(pg_temp.k('cr'), 'Ya no quiere operarse');
  assert pg_temp.renovar('cr', 'laboratorios', pg_temp.hoy('a1')) like 'P0001:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_suspender(pg_temp.k('ca'), 'suspendida', 'falta_insumos');
  perform pg_temp.como(pg_temp.u('d5'));
  assert (select m.estado from app.mis_solicitudes() m where m.cirugia_id = pg_temp.k('ca')) = 'suspendida';
  perform app.fn_renovar_estudios_externa(pg_temp.k('ca'), jsonb_build_object('vpa', pg_temp.hoy('a1')));
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 1, pg_temp.hoy('a1'), pg_temp.hoy('a1')];
end $$;
reset role;
update public.cirugias set estado = 'realizada' where id = pg_temp.k('ca');
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.renovar('ca', 'laboratorios', pg_temp.hoy('a1')) like 'P0001:%', 'ya operada';
end $$;
reset role;

rollback;
