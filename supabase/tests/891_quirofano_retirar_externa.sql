-- Pruebas de 0891 (Quirófano, QX: retirar una solicitud de consulta externa). Dos unidades: A
-- (Ortopedia A) y B (Ortopedia B), la vecina.
-- 1. Forma: columnas del retiro, función con permisos de la sesión.
-- 2. La vecina (su jefe y su médico) no ve ni retira lo de A (P0002); otro médico de A no retira lo
--    ajeno (42501); sin motivo (22023) y con versión vieja (PT409) no se retira.
-- 3. El médico retira la suya sin fecha: sale de la cola externa, «Mis solicitudes» la ve cancelada,
--    queda quién, cuándo y por qué; el material se anula, la incapacidad se cierra, el acomodo a
--    mano se anula; la huella de A se mueve (y avisa a su tema sin datos del paciente); la de B no.
--    No se retira dos veces ni se reescribe el retiro.
-- 4. El paciente vuelve a solicitarse (misma incapacidad, mismo tipo).
-- 5. Con fecha: el médico ya no; la jefatura primero desprograma y luego la retira (de cualquiera).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000891' || n)::uuid $$;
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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médicos de base c5 (equipo d5) y c6 (equipo d6).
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
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '89100005'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), '89100006'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '89100008');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'solicitudes_externa'
             and column_name in ('retirada_en', 'retirada_por', 'retiro_motivo')) = 3;
  assert has_function_privilege('authenticated', 'app.fn_retirar_externa(uuid, text, integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_retirar_externa(uuid, text, integer)', 'EXECUTE');
  -- Servicio de la sesión en la primera línea.
  assert pg_get_functiondef('app.fn_retirar_externa(uuid, text, integer)'::regprocedure)
         ~ 'v_servicio uuid := app\.exigir_captura\(\);';
  -- Sin delete.
  assert pg_get_functiondef('app.fn_retirar_externa(uuid, text, integer)'::regprocedure) !~* '\mdelete\M';
end $$;

-- ── Hospitales (para programar en el paso 5) y las solicitudes ──
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sa', pg_temp.solicitar('a1', '4316207758', 'Paciente Retiro A'));
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('sc', pg_temp.solicitar('a1', '4316207759', 'Paciente Seis A'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sb', pg_temp.solicitar('a2', '4316207758', 'Paciente Retiro B'));
end $$;
reset role;
insert into k values ('ca', pg_temp.cirugia_de(pg_temp.k('sa')), null),
                     ('cc', pg_temp.cirugia_de(pg_temp.k('sc')), null),
                     ('cb', pg_temp.cirugia_de(pg_temp.k('sb')), null);

-- ── 2. Quién no puede ──
set local role authenticated;
do $$
begin
  -- La vecina: ni su médico ni su jefe la encuentran.
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Vecino')$q$, pg_temp.k('ca'))) = 'P0002';
  assert not exists (select from public.solicitudes_externa where id = pg_temp.k('sa'));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Vecino')$q$, pg_temp.k('ca'))) = 'P0002';
  -- Un id que no existe.
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Nada')$q$, gen_random_uuid())) = 'P0002';
  -- Otro médico de A: la ve (L-S) pero no la retira.
  perform pg_temp.como(pg_temp.u('d6'));
  assert exists (select from public.solicitudes_externa where id = pg_temp.k('sa'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'No es mía')$q$, pg_temp.k('ca'))) = '42501';
  -- Quien la mandó: sin motivo no; con una versión vieja no.
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, '   ')$q$, pg_temp.k('ca'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, null)$q$, pg_temp.k('ca'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, %L)$q$, pg_temp.k('ca'),
                                 repeat('x', 301))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Viejo', 999)$q$, pg_temp.k('ca'))) = 'PT409';
  -- Nada cambió.
  assert exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
end $$;

-- ── 3. El médico retira la suya sin fecha ──
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_ordenar_cola('externa', array[pg_temp.k('ca'), pg_temp.k('cc')]) = 2;
  perform pg_temp.guardar('huella_a', null, app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('huella_b', null, app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30));
end $$;
reset role;
insert into k values ('avisos_a', null,
  (select count(*)::text from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text));
set local role authenticated;
do $$
declare
  r jsonb;
  v integer;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  select c.version into v from app.cola_externa() c where c.id = pg_temp.k('ca');
  perform pg_temp.como(pg_temp.u('d5'));
  -- Como si fuera otra transacción (en la app, cada retiro es la suya): la huella mira el xmin de las
  -- filas (subtransacción propia) y la señal se manda una vez por transacción (se limpia su marca).
  perform set_config('app.quirofano_aviso', '', true);
  begin
    r := app.fn_retirar_externa(pg_temp.k('ca'), '  El paciente ya no quiere operarse  ', v);
  exception when others then
    raise;
  end;
  assert (r ->> 'solicitud_id')::uuid = pg_temp.k('sa') and (r ->> 'cirugia_id')::uuid = pg_temp.k('ca'), r::text;
  assert (select retirada_por from public.solicitudes_externa where id = pg_temp.k('sa')) = pg_temp.u('c5');
  assert (select retiro_motivo from public.solicitudes_externa where id = pg_temp.k('sa'))
         = 'El paciente ya no quiere operarse';
  assert (select retirada_en from public.solicitudes_externa where id = pg_temp.k('sa')) is not null;
  assert (select estado from app.mis_solicitudes() m where m.cirugia_id = pg_temp.k('ca')) = 'cancelada';
  assert (select programada from app.mis_solicitudes() m where m.cirugia_id = pg_temp.k('ca')) is null;
  assert not exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
  -- La otra solicitud de A sigue en su lugar.
  assert exists (select from app.cola_externa() c where c.id = pg_temp.k('cc') and c.posicion is not null);
  -- No dos veces.
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Otra vez')$q$, pg_temp.k('ca'))) = 'P0001';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Otra vez')$q$, pg_temp.k('ca'))) = 'P0001';
  assert app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30) <> pg_temp.kt('huella_a'),
    'retirar mueve la huella del tablero de A';
  assert not exists (select from app.cola_externa() c where c.id = pg_temp.k('ca'));
  -- B: su huella y su cola, intactas.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(pg_temp.hoy('a2'), pg_temp.hoy('a2') + 30) = pg_temp.kt('huella_b'),
    'retirar en A no mueve la huella de B';
  assert (select array_agg(c.id) from app.cola_externa() c) = array[pg_temp.k('cb')];
end $$;
reset role;
do $$
begin
  -- Material anulado, incapacidad cerrada con el motivo, acomodo anulado; nada borrado.
  assert (select anulada_en from public.solicitudes_material where cirugia_id = pg_temp.k('ca')) is not null;
  assert (select motivo_cierre from public.incapacidades where cirugia_id = pg_temp.k('ca'))
         = 'Solicitud de cirugía retirada: El paciente ya no quiere operarse';
  assert (select cerrada_en from public.incapacidades where cirugia_id = pg_temp.k('ca')) is not null;
  assert not exists (select from public.cola_orden where cirugia_id = pg_temp.k('ca') and anulado_en is null);
  assert exists (select from public.cola_orden where cirugia_id = pg_temp.k('ca'));
  assert exists (select from public.cirugias where id = pg_temp.k('ca') and estado = 'cancelada');
  -- La de B y la otra de A, intactas.
  assert (select anulada_en from public.solicitudes_material where cirugia_id = pg_temp.k('cb')) is null;
  assert (select cerrada_en from public.incapacidades where cirugia_id = pg_temp.k('cb')) is null;
  assert (select retirada_en from public.solicitudes_externa where id = pg_temp.k('sb')) is null;
  assert (select retirada_en from public.solicitudes_externa where id = pg_temp.k('sc')) is null;
  -- Avisó al tema de A, sin datos del paciente.
  assert (select count(*) from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text)
         > pg_temp.kt('avisos_a')::integer, 'retirar avisa al tablero de A';
  assert not exists (select from realtime.messages where topic like 'quirofano:%'
                        and (payload::text like '%Paciente%' or payload::text like '%4316207758%'
                             or payload::text like '%operarse%'));
  -- El retiro no se reescribe ni se deshace (ni siquiera por el dueño de la tabla).
  assert pg_temp.error_de(format($q$update public.solicitudes_externa set retiro_motivo = 'Otro' where id = %L$q$,
                                 pg_temp.k('sa'))) = 'P0001';
  assert pg_temp.error_de(format($q$update public.solicitudes_externa
                                     set retirada_en = null, retirada_por = null, retiro_motivo = null
                                   where id = %L$q$, pg_temp.k('sa'))) = 'P0001';
  -- Los tres juntos.
  assert pg_temp.error_de(format($q$update public.solicitudes_externa set retiro_motivo = 'Solo' where id = %L$q$,
                                 pg_temp.k('sc'))) = '23514';
end $$;

-- ── 4. El paciente vuelve a solicitarse (misma incapacidad) ──
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sa2', pg_temp.solicitar('a1', '4316207758', 'Paciente Retiro A'));
  assert pg_temp.k('sa2') <> pg_temp.k('sa');
  assert (select array_agg(m.estado order by m.enviada_el, m.estado) from app.mis_solicitudes() m
           where m.paciente = 'Paciente Retiro A') @> array['en_cola', 'cancelada']::public.estado_cirugia[];
end $$;
reset role;
insert into k values ('ca2', pg_temp.cirugia_de(pg_temp.k('sa2')), null);

-- ── 5. Con fecha: el médico no; la jefatura desprograma y luego la retira ──
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(pg_temp.k('ca2'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 28, 480), 120);
  perform pg_temp.guardar('pa2', (r ->> 'programacion_id')::uuid);
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Ya no')$q$, pg_temp.k('ca2'))) = 'P0001';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Ya no')$q$, pg_temp.k('ca2'))) = 'P0001';
  perform app.fn_desprogramar(pg_temp.k('pa2'), 'Se va a retirar');
  -- La jefatura retira la de otro médico (la de c6) y esta, ya sin fecha.
  r := app.fn_retirar_externa(pg_temp.k('ca2'), 'Se operará en otra unidad');
  r := app.fn_retirar_externa(pg_temp.k('cc'), 'Error al capturar');
  assert not exists (select from app.cola_externa() c where c.id in (pg_temp.k('ca2'), pg_temp.k('cc')));
  assert (select retirada_por from public.solicitudes_externa where id = pg_temp.k('sc')) = pg_temp.u('e1');
  -- La vecina sigue sin ver nada de A.
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from public.solicitudes_externa where unidad_id = pg_temp.u('a1'));
  assert not exists (select from app.mis_solicitudes() m where m.cirugia_id in (pg_temp.k('ca'), pg_temp.k('ca2')));
  assert (select array_agg(c.id) from app.cola_externa() c) = array[pg_temp.k('cb')];
end $$;
reset role;

rollback;
