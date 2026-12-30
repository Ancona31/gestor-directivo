-- Pruebas de 0904 (Quirófano, costuras de la tercera tanda: solicitud de consulta externa, Q2B,
-- con la programación, Q2A). Dos unidades: A (Ortopedia A) y B (Ortopedia B), la vecina.
-- 1. Una solicitud nueva mueve la huella del tablero (disparador `quirofano` y app.quirofano_version)
--    y avisa al tema de la unidad sin datos del paciente; la huella de B no cambia.
-- 2. La cola externa trae el acomodo a mano (`posicion`); la vecina no ve ni acomoda la de A.
-- 3. Programar una cirugía de consulta externa avisa con las vigencias CONFIGURADAS del servicio
--    (no las de fábrica); el mismo protocolo en B (de fábrica) no avisa.
-- 4. «Mis solicitudes» lee la fecha directo de la programación (sin SQL dinámico); la vecina no la
--    ve. Al desprogramar vuelve «en cola» sin fecha.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad y son futuras.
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
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000904' || n)::uuid $$;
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
-- Una solicitud completa: laboratorios de hace 20 días, VPO de hace 30 y VPA de hace 10.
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
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5).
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
  select pg_temp.u(x), true from unnest(array['d5', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '90400005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '90400008');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgname = 'quirofano'
                    and tgrelid = 'public.solicitudes_externa'::regclass), 'solicitudes_externa avisa al tablero';
  -- Lectura directa: ni SQL dinámico ni «si la tabla existe».
  assert pg_get_functiondef('app.mis_solicitudes()'::regprocedure) !~ '(execute|to_regclass)',
    'mis_solicitudes lee la programación directo';
  assert pg_get_functiondef('app.mis_solicitudes()'::regprocedure) ~ 'from public\.programaciones_quirofano p';
  -- La cola trae el acomodo a mano y sigue siendo solo para la sesión.
  assert exists (select from pg_proc p, unnest(p.proargnames) a
                  where p.oid = 'app.cola_externa()'::regprocedure and a = 'posicion');
  assert has_function_privilege('authenticated', 'app.cola_externa()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.cola_externa()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.quirofano_aviso_vigencia(uuid, date)', 'EXECUTE');
end $$;

-- ── Hospitales: cada jefe estrena el suyo con su sala fija (los tres turnos, toda la semana).
--    Vigencias: A deja la VPA en 1 mes; B, las de fábrica (3 meses).
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform app.fn_configurar_vigencias_externa(6, 1, 3, 20, null);
  assert (app.vigencias_externa() ->> 'vpa')::integer = 1;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
  assert (app.vigencias_externa() ->> 'vpa')::integer = 3;
end $$;

-- ── 1. Huella y señal: la solicitud nueva pone al día el tablero de A; el de B no se mueve ──
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('huella_a', null, app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('huella_b', null, app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30));
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sa', pg_temp.solicitar('a1', '4316207758', 'Paciente Externa A'));
end $$;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30) <> pg_temp.kt('huella_a'),
    'la solicitud nueva mueve la huella del tablero de A';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30) = pg_temp.kt('huella_b'),
    'la solicitud de A no mueve la huella de B';
  -- B manda la suya (mismo protocolo).
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sbx', pg_temp.solicitar('a2', '4316207758', 'Paciente Externa B'));
end $$;
reset role;
do $$
begin
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text);
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a2')::text);
  assert not exists (select from realtime.messages where topic like 'quirofano:%'
                        and (payload::text like '%Paciente%' or payload::text like '%4316207758%'
                             or payload::text like '%radio%'));
  insert into k values ('ca', pg_temp.cirugia_de(pg_temp.k('sa')), null),
                       ('cb', pg_temp.cirugia_de(pg_temp.k('sbx')), null);
end $$;

-- ── 2. Cola externa con el acomodo a mano; la vecina ni la ve ni la acomoda ──
set local role authenticated;
do $$
declare
  r record;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  select * into r from app.cola_externa();
  assert r.id = pg_temp.k('ca') and r.posicion is null and r.vpa_fecha = pg_temp.hoy('a1') - 10, r::text;
  -- El vencimiento ya usa la vigencia del servicio (1 mes).
  assert r.vence_punto = 'vpa' and r.vence_el = (pg_temp.hoy('a1') - 10 + interval '1 month')::date, r::text;
  assert app.fn_ordenar_cola('externa', array[pg_temp.k('ca')]) = 1;
  assert (select c.posicion from app.cola_externa() c where c.id = pg_temp.k('ca')) is not null;
  -- La vecina: solo la suya; acomodar la de A no existe para ella.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select array_agg(c.id) from app.cola_externa() c) = array[pg_temp.k('cb')];
  assert (select c.posicion from app.cola_externa() c) is null;
  assert pg_temp.error_de(format($q$select app.fn_ordenar_cola('externa', %L)$q$,
                                 array[pg_temp.k('ca')])) = 'P0002';
  -- El médico de B tampoco la ve.
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
  assert not exists (select from app.mis_solicitudes() m where m.cirugia_id = pg_temp.k('ca'));
end $$;

-- ── 3. Programar avisa con las vigencias configuradas: A (VPA 1 mes) sí; B (3 meses) no ──
do $$
declare
  d_a date := pg_temp.hoy('a1') + 28;
  d_b date := pg_temp.hoy('a2') + 28;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(pg_temp.k('ca'), null, pg_temp.k('s1'), pg_temp.t('a1', d_a, 480), 120);
  perform pg_temp.guardar('pa', (r ->> 'programacion_id')::uuid);
  assert exists (select from jsonb_array_elements(r -> 'avisos') a
                  where a ->> 'clave' = 'vence_antes'
                    and a ->> 'texto' = 'La valoración preanestésica vence el '
                                        || app.fecha_dia_mes((pg_temp.hoy('a1') - 10 + interval '1 month')::date)
                                        || ', antes de la cirugía.'), r::text;
  assert (select count(*) from jsonb_array_elements(r -> 'avisos') a where a ->> 'clave' = 'vence_antes') = 1, r::text;
  -- La vecina no programa la de A (no existe para ella).
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select pg_temp.programar_por_hora(%L, null, %L, %L, 120)', pg_temp.k('ca'),
                                 pg_temp.k('sb'), pg_temp.t('a2', d_b, 480))) = 'P0002';
  r := pg_temp.programar_por_hora(pg_temp.k('cb'), null, pg_temp.k('sb'), pg_temp.t('a2', d_b, 480), 120);
  assert not exists (select from jsonb_array_elements(r -> 'avisos') a where a ->> 'clave' = 'vence_antes'), r::text;
end $$;

-- ── 4. «Mis solicitudes»: la fecha, directo de la programación ──
do $$
declare
  m record;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  select * into m from app.mis_solicitudes() where cirugia_id = pg_temp.k('ca');
  assert m.estado = 'programada', m::text;
  assert m.programada ->> 'fecha' = (pg_temp.hoy('a1') + 28)::text and m.programada ->> 'turno' = 'matutino'
         and (m.programada ->> 'inicio')::timestamptz = pg_temp.t('a1', pg_temp.hoy('a1') + 28, 480), m::text;
  assert not exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
  -- El médico de B ve solo la suya.
  perform pg_temp.como(pg_temp.u('d8'));
  assert (select array_agg(x.cirugia_id) from app.mis_solicitudes() x) = array[pg_temp.k('cb')];
  -- Desprogramar: vuelve a la cola y sin fecha.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_desprogramar(pg_temp.k('pa'), 'Prueba');
  perform pg_temp.como(pg_temp.u('d5'));
  select * into m from app.mis_solicitudes() where cirugia_id = pg_temp.k('ca');
  assert m.estado = 'en_cola' and m.programada is null, m::text;
  assert exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
end $$;
reset role;

rollback;
