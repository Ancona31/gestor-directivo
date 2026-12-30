-- Pruebas de 1416 (Quirófano: «Actualizar estudios» de una solicitud externa y «Mis solicitudes» completas). Dos unidades:
-- A (Ortopedia A) y B (Ortopedia B), la vecina, en otra zona horaria.
-- 1. Forma: servicio de la sesión en la primera línea, permisos, sin delete; lo registrado no se edita.
-- 2. Quién: quien la mandó, el jefe y su suplente. Ni otro médico, ni un residente, ni nadie de la vecina.
-- 3. Varios en un solo guardado: todos o ninguno. Repetir con la misma clave contesta lo mismo.
-- 4. Dos personas: si otra puso otra fecha, se dice y no se pisa; en puntos distintos, los dos quedan.
-- 5. Suspendida: lo marcado al suspender falta hasta que hay uno nuevo; un solo aviso, que se quita al reprogramarla o
--    retirarla. Con nota libre sola, o si lo completa la jefatura, no se avisa.
-- 6. Internado con protocolo: se lee de Piso y aquí no se captura.
-- 7. Archivos: 3 por estudio vigente; los de antes quedan como anteriores, con su fecha.
-- 8. «Mis solicitudes»: solo las suyas, y nunca una fecha propuesta.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001490' || n)::uuid $$;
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
--         suplente c9 (cuenta f9), residente c7 (equipo d7).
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
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f9']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd7', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Seis', null),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Nueve', pg_temp.u('f9')),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Siete', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91490005'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), '91490006'),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), '91490009'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '91490008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d7'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c7'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
create or replace function pg_temp.fechas(solicitud uuid) returns date[]
language sql security definer as $$
  select array[labs_fecha, vpo_fecha, vpa_fecha] from public.solicitudes_externa where id = solicitud $$;
-- Actualizar: `dias` por estudio (0: hoy; -1: ayer) y lo visto igual.
create or replace function pg_temp.fechas_de(unidad text, dias jsonb) returns jsonb
language sql stable as $$ select jsonb_object_agg(e.key, pg_temp.hoy(unidad) + e.value::integer) from jsonb_each_text(dias) e $$;
create or replace function pg_temp.act(nombre text, dias jsonb, visto jsonb default null, clave uuid default null) returns jsonb
language sql as $$
  select app.fn_renovar_estudios_externa(pg_temp.k(nombre), pg_temp.fechas_de('a1', dias), pg_temp.fechas_de('a1', visto), clave) $$;
create or replace function pg_temp.no(nombre text, dias jsonb, visto jsonb default null, clave uuid default null) returns text
language sql as $$
  select pg_temp.error_de(format('select pg_temp.act(%L, %L, %L, %L)', nombre, dias, visto, clave)) $$;
-- El renglón de quien la mandó.
create or replace function pg_temp.mio(nombre text) returns jsonb
language sql stable as $$
  select f from jsonb_array_elements(app.concentrado_solicitudes(0, true) -> 'filas') f where f ->> 'cirugia_id' = pg_temp.k(nombre)::text $$;
create or replace function pg_temp.avisos(nombre text, vivos boolean default true) returns integer
language sql security definer as $$
  select count(*)::integer from public.notificaciones n
   where n.tipo = 'externa_completa' and n.recurso_id = pg_temp.k(nombre) and (n.resuelta_en is null or not vivos) $$;
-- Un archivo ya subido (en una sola transacción, `now()` no avanza: se le pone la hora de verdad).
create or replace function pg_temp.subir(solicitud uuid, punto text) returns uuid
language plpgsql security definer as $$
declare
  v uuid := (app.fn_reservar_archivo_externa(solicitud, punto, 'application/pdf', 1000) ->> 'archivo_id')::uuid;
begin
  set local session_replication_role = replica;
  update public.archivos set creado_en = clock_timestamp(), subido_en = clock_timestamp(), sha256 = sha256(v::text::bytea) where id = v;
  set local session_replication_role = origin;
  return v;
end $$;
-- La suspensión que se acaba de registrar, a la hora de verdad.
create or replace function pg_temp.a_su_hora() returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.cirugia_suspensiones set registrada_en = clock_timestamp()
   where registrada_en = now() and servicio_id = pg_temp.u('b1');
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c9'), pg_temp.hoy('a1') - 1, pg_temp.hoy('a1') + 5);
-- La protección de guardados se enciende por servicio: solo A.
insert into public.proteccion_guardados (unidad_id, servicio_id, modulo, activo)
values (pg_temp.u('a1'), pg_temp.u('b1'), 'quirofano', true)
on conflict (servicio_id, modulo) do update set activo = true;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text := pg_get_functiondef('app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid)'::regprocedure);
begin
  assert f ~ 'declare\s+v_servicio uuid := app\.exigir_captura\(\);';
  assert f !~* '\mdelete\M';
  assert not has_table_privilege('authenticated', 'public.solicitud_externa_estudios', 'insert, update, delete');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.solicitud_externa_estudios'::regclass);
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
  perform pg_temp.guardar('sa', pg_temp.solicitar('a1', '4316207758', 'Paciente Varios A'));
  perform pg_temp.guardar('ss', pg_temp.solicitar('a1', '4316207760', 'Paciente Suspendido A'));
  perform pg_temp.guardar('sn', pg_temp.solicitar('a1', '4316207761', 'Paciente Con Nota A'));
  perform pg_temp.guardar('si', pg_temp.solicitar('a1', '4316207762', 'Paciente Internado A'));
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('so', pg_temp.solicitar('a1', '4316207763', 'Paciente De Otro A'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sb', pg_temp.solicitar('a2', '4316207758', 'Paciente Estudio B'));
end $$;
reset role;
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
insert into k select 'c' || right(nombre, 1), pg_temp.cirugia_de(id), null from k where nombre ~ '^s[a-z]$';

-- ── 2. Quién ───────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.no('ca', '{"vpo": 0}') like 'P0002:%', 'médico vecino';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.no('ca', '{"vpo": 0}') like 'P0002:%', 'jefe vecino';
  assert not exists (select from public.solicitud_externa_estudios);
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.no('ca', '{"vpo": 0}') like '42501:%', 'otro médico';
  perform pg_temp.como(pg_temp.u('d7'));
  assert pg_temp.no('ca', '{"vpo": 0}') like '42501:%', 'residente';
  -- El jefe y su suplente, sí: queda quién fue.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.act('ca', '{"vpo": -5}');
  assert r = '{"faltan": [], "avisada": false}', r::text;
  perform pg_temp.cuenta(pg_temp.u('f9'));
  r := pg_temp.act('ca', '{"vpa": -5}');
  perform pg_temp.como(pg_temp.u('d5'));
  r := pg_temp.mio('ca');
  assert r #>> '{estudios,por,vpo,nombre}' = 'Jefe Ortopedia A' and r #>> '{estudios,por,vpa,nombre}' = 'Suplente Nueve', r ->> 'estudios';
  assert not r #> '{estudios,por}' ? 'laboratorios' and r #> '{estudios,piso}' = 'null', r ->> 'estudios';
  -- Lo que pone quien la mandó no dice su nombre: es lo normal.
  perform pg_temp.act('ca', '{"vpo": -4}');
  assert not pg_temp.mio('ca') #> '{estudios,por}' ? 'vpo';
end $$;

-- ── 3. Varios a la vez ─────────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  v_clave uuid := gen_random_uuid();
  v_antes date[] := pg_temp.fechas(pg_temp.k('sa'));
begin
  -- Uno mal: no cambia ninguno.
  assert pg_temp.no('ca', '{"laboratorios": -1, "vpo": 1}') like '22023:%futura%';
  assert pg_temp.no('ca', '{"laboratorios": -1, "vpo": -9}') like '22023:%anterior%';
  assert pg_temp.no('ca', '{"laboratorios": -1, "otro": 0}') like '22023:%';
  assert pg_temp.error_de(format('select app.fn_renovar_estudios_externa(%L, %L)', pg_temp.k('ca'), '{}')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_renovar_estudios_externa(%L, %L)', pg_temp.k('ca'), '{"vpo": "2026-02-31"}')) like '22023:%';
  assert pg_temp.fechas(pg_temp.k('sa')) = v_antes;
  -- Los dos, antes de que venzan; repetir con la misma clave contesta lo mismo y no agrega.
  r := pg_temp.act('ca', '{"laboratorios": -3, "vpo": -3}', '{"laboratorios": -20, "vpo": -4}', v_clave);
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') - 5];
  assert pg_temp.act('ca', '{"laboratorios": -3, "vpo": -3}', '{"laboratorios": -20, "vpo": -4}', v_clave) = r;
  assert (select count(*) from public.solicitud_externa_estudios where solicitud_id = pg_temp.k('sa')) = 5;
  assert (select (antes, fecha, registrado_por) = (pg_temp.hoy('a1') - 20, pg_temp.hoy('a1') - 3, pg_temp.u('c5'))
            from public.solicitud_externa_estudios where solicitud_id = pg_temp.k('sa') and punto = 'laboratorios');
end $$;

-- ── 4. Dos personas ────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.act('ca', '{"vpo": -1}', '{"vpo": -3}');
  -- Quien la mandó tenía la pantalla abierta: no pisa la del jefe…
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.no('ca', '{"vpo": -2}', '{"vpo": -3}') like 'PT409:%', pg_temp.no('ca', '{"vpo": -2}', '{"vpo": -3}');
  assert pg_temp.no('ca', '{"laboratorios": -2, "vpo": 0}', '{"laboratorios": -3, "vpo": -3}') like 'PT409:%';
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') - 1, pg_temp.hoy('a1') - 5];
  -- …el otro estudio sí queda, la misma fecha también, y la suya después de ver la otra.
  perform pg_temp.act('ca', '{"laboratorios": -2}', '{"laboratorios": -3}');
  perform pg_temp.act('ca', '{"vpo": -1}', '{"vpo": -3}');
  perform pg_temp.act('ca', '{"vpo": 0}', '{"vpo": -1}');
  assert pg_temp.fechas(pg_temp.k('sa')) = array[pg_temp.hoy('a1') - 2, pg_temp.hoy('a1'), pg_temp.hoy('a1') - 5];
  assert pg_temp.error_de(format('select app.fn_renovar_estudios_externa(%L, %L, %L)', pg_temp.k('ca'),
           pg_temp.fechas_de('a1', '{"vpa": 0}'), pg_temp.fechas_de('a1', '{"vpo": 0}'))) like '22023:%', 'lo visto de otro estudio';
end $$;

-- ── 5. Suspendida ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('cs'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 13, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('cn'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 13, 660), 120);
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L, p_faltan => %L)', pg_temp.k('cs'), 'suspendida', 'falta_insumos',
                                 '{rx}')) like '22023:%';
  perform app.fn_suspender(pg_temp.k('cs'), 'suspendida', 'falta_insumos', p_que_falta => 'Que traiga su placa', p_faltan => '{vpa,laboratorios}');
  perform app.fn_suspender(pg_temp.k('cn'), 'suspendida', 'falta_insumos', p_que_falta => 'Que traiga su placa');
  perform pg_temp.a_su_hora();
  perform pg_temp.como(pg_temp.u('d5'));
  r := pg_temp.mio('cs');
  assert r #> '{estudios,faltan}' = '["laboratorios", "vpa"]' and r ->> 'que_falta' = 'Que traiga su placa', r::text;
  -- Falta uno nuevo: la misma fecha no lo cumple.
  assert pg_temp.no('cs', '{"laboratorios": -20}') like '22023: Falta el estudio nuevo%';
  r := pg_temp.act('cs', '{"laboratorios": -1}');
  assert r = '{"faltan": ["vpa"], "avisada": false}', r::text;
  assert pg_temp.avisos('cs') = 0;
  r := pg_temp.act('cs', '{"vpa": -1}');
  assert r = '{"faltan": [], "avisada": true}', r::text;
  assert pg_temp.avisos('cs') = 1;
  -- Ya completa, otro cambio no avisa de nuevo.
  r := pg_temp.act('cs', '{"vpa": 0}');
  assert r = '{"faltan": [], "avisada": false}' and pg_temp.avisos('cs', false) = 1, r::text;
  -- Con nota sola no se sabe qué falta: no se avisa.
  r := pg_temp.act('cn', '{"vpa": 0}');
  assert r = '{"faltan": [], "avisada": false}' and pg_temp.avisos('cn', false) = 0, r::text;
  -- El jefe ve el aviso; la vecina, no. Al reprogramarla se quita.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not exists (select from public.notificaciones where tipo = 'externa_completa');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select titulo from public.notificaciones where tipo = 'externa_completa') = 'Ya tiene sus estudios: Paciente Suspendido A';
  perform app.fn_ms_reprogramar(pg_temp.k('cs'), pg_temp.k('s1'), pg_temp.hoy('a1') + 14, 'matutino', 1::smallint, p_duracion_min => 120, p_festivo_ok => true);
  assert pg_temp.avisos('cs') = 0 and pg_temp.avisos('cs', false) = 1;
  -- Se vuelve a suspender y lo completa el jefe: no se avisa a sí mismo.
  perform app.fn_suspender(pg_temp.k('cs'), 'suspendida', 'falta_insumos', p_faltan => '{vpo}');
  perform pg_temp.a_su_hora();
  r := pg_temp.act('cs', '{"vpo": -1}');
  assert r = '{"faltan": [], "avisada": false}' and pg_temp.avisos('cs') = 0, r::text;
  -- Otra vez, lo completa quien la mandó, y se retira.
  perform app.fn_ms_reprogramar(pg_temp.k('cs'), pg_temp.k('s1'), pg_temp.hoy('a1') + 15, 'matutino', 1::smallint, p_duracion_min => 120, p_festivo_ok => true);
  perform app.fn_suspender(pg_temp.k('cs'), 'suspendida', 'falta_insumos', p_faltan => '{vpo}');
  perform pg_temp.a_su_hora();
  perform pg_temp.como(pg_temp.u('d5'));
  r := pg_temp.act('cs', '{"vpo": 0}');
  assert r = '{"faltan": [], "avisada": true}' and pg_temp.avisos('cs') = 1, r::text;
  -- La jefatura la retira: el aviso no se queda.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_retirar_externa(pg_temp.k('cs'), 'Se operó en otro hospital');
  assert pg_temp.avisos('cs') = 0 and pg_temp.avisos('cs', false) = 2;
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format('update public.solicitud_externa_estudios set fecha = fecha + 1 where solicitud_id = %L', pg_temp.k('sa')))
         like 'P0001:%no se edita%';
end $$;

-- ── 6. Internado ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  r := app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Internado A', 'consulta_externa', '4316207762', '1M1985OR', 'S52.3',
    'Fractura de radio', p_cama => '308', p_medico_tratante_id => pg_temp.u('c5'), p_lado => 'derecho', p_requiere_protocolo => true);
  assert r ->> 'resultado' = 'creada', r::text;
  r := pg_temp.mio('ci') #> '{estudios,piso}';
  assert r = '{"cama": "308", "laboratorios": null, "vpo": null, "vpa": null}', r::text;
  assert pg_temp.no('ci', '{"vpo": 0}') like 'P0001: Ya está internado%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.no('ci', '{"vpo": 0}') like 'P0001: Ya está internado%', 'tampoco la jefatura';
  -- El del mismo expediente en la vecina no cuenta para la vecina.
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.mio('cb') #> '{estudios,piso}' = 'null';
end $$;

-- ── 7. Archivos ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  a uuid;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  a := pg_temp.subir(pg_temp.k('sn'), 'vpo');
  perform pg_temp.subir(pg_temp.k('sn'), 'vpo');
  perform pg_temp.subir(pg_temp.k('sn'), 'vpo');
  assert pg_temp.error_de(format($q$select app.fn_reservar_archivo_externa(%L, 'vpo', 'application/pdf', 1000)$q$, pg_temp.k('sn')))
         like '22023: Ya hay 3%';
  perform pg_temp.act('cn', '{"vpo": -1}');
  perform pg_temp.subir(pg_temp.k('sn'), 'vpo');
  assert (select count(*) from app.archivos_de_solicitud_externa(pg_temp.k('sn')) x
           where x.punto = 'vpo' and x.anterior and x.fecha = pg_temp.hoy('a1') - 30) = 3, 'los de antes, con su fecha';
  assert (select count(*) from app.archivos_de_solicitud_externa(pg_temp.k('sn')) x
           where x.punto = 'vpo' and not x.anterior and x.fecha = pg_temp.hoy('a1') - 1) = 1, 'el del vigente';
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from app.archivos_de_solicitud_externa(pg_temp.k('sn'))), 'la vecina, ninguno';
end $$;

-- ── 8. «Mis solicitudes» ───────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('co'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 14, 480), 120);
end $$;
reset role;
set local session_replication_role = replica;
update public.programaciones_quirofano set estado = 'propuesta' where cirugia_id = pg_temp.k('co') and liberada_en is null;
set local session_replication_role = origin;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert (select array_agg(f ->> 'cirugia_id') from jsonb_array_elements(app.concentrado_solicitudes(0, true) -> 'filas') f)
         = array[pg_temp.k('co')::text], 'solo las suyas';
  r := pg_temp.mio('co');
  assert r ->> 'estado' = 'en_cola' and r -> 'programada_el' = 'null' and r -> 'fecha_cirugia' = 'null' and r -> 'inicio' = 'null'
         and r -> 'sala' = 'null' and r -> 'turno' = 'null', 'la propuesta no se le dice: ' || r::text;
  assert strpos(r::text, to_char(pg_temp.hoy('a1') + 14, 'YYYY-MM-DD')) = 0, r::text;
  assert app.concentrado_buscar('Paciente', 0, true) ->> 'total' = '0';
  -- Las del servicio siguen siendo de la jefatura.
  assert pg_temp.error_de('select app.concentrado_solicitudes(0)') like '42501:%';
  assert pg_temp.error_de('select app.concentrado_solicitudes(0, null)') like '42501:%';
  assert pg_temp.error_de($q$select app.concentrado_buscar('Paciente', 0)$q$) like '42501:%';
  perform pg_temp.como(pg_temp.u('d8'));
  assert (select array_agg(f ->> 'cirugia_id') from jsonb_array_elements(app.concentrado_solicitudes(0, true) -> 'filas') f)
         = array[pg_temp.k('cb')::text], 'la vecina, la suya';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select f ->> 'programacion_estado' from jsonb_array_elements(app.concentrado_solicitudes(0) -> 'filas') f
           where f ->> 'cirugia_id' = pg_temp.k('co')::text) = 'propuesta', 'la jefatura sí la ve';
end $$;
reset role;

rollback;
