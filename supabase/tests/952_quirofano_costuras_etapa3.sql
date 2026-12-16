-- Pruebas de 0952–0954 (Quirófano, integración de la etapa 3, I4): las costuras entre publicar y
-- hojas (Q3A), cierre (Q3B), urgencias (Q3C) y retirar (QX).
-- Dos unidades: A (a1, Ciudad de México): Ortopedia A (b1); B (a2, Tijuana): Ortopedia B (b2), la vecina.
-- 1. Un solo camino para el token: la función «para pruebas» ya no existe; el paquete de urgencia
--    emite con la pieza común y caduca a las 00:00 del día de su guardia + 30 (como la hoja); queda
--    en impresos_quirofano (tipo paquete_urgencia); cada impresión, un token nuevo.
-- 2. Urgencia + cierre: el tope sale de cirugia_urgencias.entrada_en (no de solicitada_en); la urgencia
--    sin cierre entra a la lista del jefe con su folio y guardia y a un pendiente prioritario de SU
--    guardia; cerrarla consume TODOS sus tokens (el QR dice «ya se usó»), cumple el pendiente y sale
--    de la lista; la señal en vivo sale sin datos del paciente y la huella cambia.
-- 3. «Mis solicitudes» trae el retiro (QX) en la misma lectura.
-- 4. La vecina no ve ni toca nada: lista, impresos, token, paquete, huella.
-- Ninguna prueba depende de la hora del día: la urgencia entró hace 10 h (en su guardia, sea cual sea).
begin;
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000952' || n)::uuid $$;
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
-- Instante de un minuto de un día en la zona de la unidad.
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Una urgencia: datos completos con cambios opcionales.
create or replace function pg_temp.datos(cirujano uuid, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia derecha',
                            'procedimiento_cie9', '78.17', 'procedimiento_texto', 'Lavado y fijación externa de tibia',
                            'motivo', 'fractura_expuesta', 'cirujano_id', cirujano) || extra
$$;
create or replace function pg_temp.urgencia(paciente jsonb, datos jsonb, clave uuid default gen_random_uuid())
returns uuid language sql as $$ select app.fn_solicitar_urgencia(paciente, datos, clave) $$;
create or replace function pg_temp.fila(cirugia uuid) returns public.cirugia_urgencias
language sql security definer as $$ select * from public.cirugia_urgencias where cirugia_id = cirugia $$;
create or replace function pg_temp.cx(cirugia uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias where id = cirugia $$;
create or replace function pg_temp.pac(cirugia uuid) returns public.pacientes
language sql security definer as $$
  select p.* from public.pacientes p join public.cirugias c on c.paciente_id = p.id where c.id = cirugia
$$;
create or replace function pg_temp.guardia(unidad uuid, instante timestamptz) returns date
language sql security definer as $$ select app.guardia_de_la_unidad(unidad, instante) $$;
create or replace function pg_temp.est(estancia uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.ingresar(nombre text, nss text, agregado text, via public.via_ingreso,
                                            protocolo boolean default true) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 hour', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => protocolo) ->> 'estancia_id')::uuid
$$;
-- Solicitud de consulta externa completa (Q2B): laboratorios de hace 20 días, VPO 30 y VPA 10.
create or replace function pg_temp.externa(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'prioritaria', false, 'ruta', 'con_ingreso'),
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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6), kiosko (d9).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8 (equipo d8).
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
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '95000005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R4'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-952', 'UTF8')));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;


create or replace function pg_temp.hash(token text) returns bytea
language sql immutable as $$ select pg_catalog.sha256(convert_to(token, 'UTF8')) $$;
create or replace function pg_temp.cierre() returns jsonb
language sql stable as $$
  select jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', now() - interval '8 hours', 'salida', now() - interval '7 hours', 'mayor', true,
    'herida', 'limpia', 'material', '[]'::jsonb,
    -- 0964: el internado sale de quirófano con su salida del operado.
    'sale', 'alta')
$$;
create or replace function pg_temp.tokens(cirugia uuid) returns table (vivos bigint, total bigint, expira timestamptz)
language sql security definer as $$
  select count(*) filter (where consumido_en is null), count(*), max(expira_en)
    from privado.tokens_recurso where tipo = 'cierre_cirugia' and recurso_id = cirugia
$$;
create or replace function pg_temp.impresos(cirugia uuid) returns bigint
language sql security definer as $$
  select count(*) from public.impresos_quirofano where cirugia_id = cirugia and tipo = 'paquete_urgencia'
$$;
create or replace function pg_temp.senales(unidad uuid) returns bigint
language sql security definer as $$
  select count(*) from realtime.messages where topic = 'quirofano:' || unidad::text
$$;
create or replace function pg_temp.pend(cirugia uuid) returns public.pendientes
language sql security definer as $$
  select * from public.pendientes where regla_clave = 'cierre_' || replace(cirugia::text, '-', '')
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert to_regprocedure('app.token_cierre_para_pruebas(uuid)') is null, 'la función «para pruebas» ya no existe';
  foreach f in array array['app.token_cierre_nuevo(uuid, uuid, uuid)', 'app.cirugia_urgencia_de(public.cirugias)',
                           'app.quirofano_soltar_cancelada(uuid, uuid, text)', 'app.quirofano_avisar_urgencia()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Una sola validación del token (la de la sesión de captura, con servicio y unidad).
  assert (select count(*) from pg_proc where proname = 'cirugia_de_token' and pronamespace = 'app'::regnamespace) = 1;
  assert pg_get_functiondef('app.cirugia_de_token(bytea)'::regprocedure) ~ 'x\.unidad_id = app\.unidad_id\(\)';
  assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = 'public.cirugia_urgencias'::regclass);
  assert exists (select from pg_trigger where tgname = 'quirofano_urgencia' and tgrelid = 'public.cirugias'::regclass);
  -- Una sola huella con todo lo de la etapa 3.
  assert pg_get_functiondef('app.quirofano_version(date, date)'::regprocedure)
         ~ 'publicaciones_dia.*impresos_quirofano.*cirugia_urgencias';
  assert pg_get_functiondef('app.quirofano_version(date, date)'::regprocedure) ~ 'cirugia_suspensiones';
end $$;

-- ── 1. Urgencia de A (paciente del censo) que entró hace 10 h ──────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('censo', pg_temp.ingresar('Paciente Costura Censo', '9520000011', '1M1990OR', 'urgencias'));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('va0', null, app.quirofano_version(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('vb0', null, app.quirofano_version(pg_temp.hoy('a2') - 3, pg_temp.hoy('a2') + 3));
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('u1', pg_temp.urgencia(jsonb_build_object('estancia_id', pg_temp.k('censo')),
    pg_temp.datos(pg_temp.u('c5'), jsonb_build_object('entrada_en', now() - interval '10 hours'))));
  -- La huella de A cambia con la urgencia nueva (en vivo); la de B no.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.quirofano_version(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3) <> pg_temp.kt('va0'), 'la huella ve la urgencia';
end $$;
reset role;
-- La solicitud se registró AHORA (aunque entró hace 10 h): el tope sale de la entrada.
update public.cirugias set solicitada_en = now() where id = pg_temp.k('u1');
do $$
declare
  c public.cirugias := pg_temp.cx(pg_temp.k('u1'));
  u public.cirugia_urgencias := pg_temp.fila(pg_temp.k('u1'));
begin
  assert c.origen = 'urgencia' and c.estado = 'programada' and c.programacion_actual_id is null, c::text;
  assert app.cirugia_tope_cierre(c) = u.entrada_en + interval '6 hours', 'tope desde la entrada de la urgencia';
  assert pg_temp.senales(pg_temp.u('a1')) >= 1, 'la urgencia nueva avisa al tema de su unidad';
  assert not exists (select from realtime.messages m where m.payload::text like '%Costura%'), 'la señal no lleva al paciente';
end $$;

-- ── 2. Paquete: dos impresiones, dos tokens con caducidad de su guardia + 30, en impresos ────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_paquete_urgencia(pg_temp.k('u1'));
  perform pg_temp.guardar('tok1', null, r ->> 'token');
  assert length(r ->> 'token') = 43 and r ->> 'impreso_id' is not null, r::text;
  r := app.fn_paquete_urgencia(pg_temp.k('u1'));
  perform pg_temp.guardar('tok2', null, r ->> 'token');
  assert pg_temp.kt('tok1') <> pg_temp.kt('tok2');
  -- Los dos abren la misma cirugía con la sesión del servicio (residente y médico).
  assert app.cirugia_de_token(pg_temp.hash(pg_temp.kt('tok1'))) = pg_temp.k('u1');
  perform pg_temp.como(pg_temp.u('d5'));
  assert app.cirugia_de_token(pg_temp.hash(pg_temp.kt('tok2'))) = pg_temp.k('u1');
  -- Lo impreso se lee con la sesión del servicio (RLS).
  assert (select count(*) from public.impresos_quirofano where cirugia_id = pg_temp.k('u1')) = 2;
end $$;
reset role;
do $$
declare
  t record;
  u public.cirugia_urgencias := pg_temp.fila(pg_temp.k('u1'));
begin
  select * into t from pg_temp.tokens(pg_temp.k('u1'));
  assert t.vivos = 2 and t.total = 2, t::text;
  assert t.expira = app.instante_en_unidad(pg_temp.u('a1'), u.guardia + 30, 0), 'caduca como la hoja: su día + 30';
  assert pg_temp.impresos(pg_temp.k('u1')) = 2;
  assert (select bool_and(i.fecha = u.guardia and i.unidad_id = pg_temp.u('a1') and i.servicio_id = pg_temp.u('b1'))
            from public.impresos_quirofano i where i.cirugia_id = pg_temp.k('u1'));
end $$;

-- ── 3. Sin cierre: lista del jefe y pendiente prioritario de SU guardia ─────────────────────────
set local role authenticated;
do $$
declare
  l jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  l := (select x from jsonb_array_elements(app.sin_cierre_registrado()) x
         where (x ->> 'cirugia_id')::uuid = pg_temp.k('u1'));
  assert l is not null, app.sin_cierre_registrado()::text;
  assert l ->> 'origen' = 'urgencia' and l ->> 'folio' like 'UR-%'
         and (l ->> 'guardia')::date = (pg_temp.fila(pg_temp.k('u1'))).guardia, l::text;
  -- La vecina no la ve.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert jsonb_array_length(app.sin_cierre_registrado()) = 0;
end $$;
reset role;
do $$
declare
  p public.pendientes;
begin
  perform app.quirofano_pendientes_sin_cierre_todos();
  p := pg_temp.pend(pg_temp.k('u1'));
  assert p.id is not null and p.estado = 'abierto' and p.estancia_id = pg_temp.k('censo'), p::text;
  assert (p.datos ->> 'guardia_dia')::date = (pg_temp.fila(pg_temp.k('u1'))).guardia, 'en la guardia en que entró';
  assert exists (select from public.pendiente_prioridades x where x.pendiente_id = p.id), 'prioritario';
end $$;

-- ── 4. La vecina no toca nada de A ──────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.cirugia_de_token(%L::bytea)', pg_temp.hash(pg_temp.kt('tok1')))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_paquete_urgencia(%L)', pg_temp.k('u1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('u1'), pg_temp.cierre())) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('u1'), 'cancelada',
                                 'negativa_paciente')) like 'P0002:%';
  assert not exists (select from public.impresos_quirofano);
  assert not exists (select from public.cirugia_urgencias);
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(pg_temp.hoy('a2') - 3, pg_temp.hoy('a2') + 3) = pg_temp.kt('vb0'), 'la huella de B no se mueve';
end $$;
reset role;
do $$
begin
  assert (pg_temp.cx(pg_temp.k('u1'))).estado = 'programada';
  assert (select vivos from pg_temp.tokens(pg_temp.k('u1'))) = 2;
end $$;

-- ── 5. Cerrar la urgencia (médico, «Cerrar a mano»): consume TODOS sus tokens ─────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('va1', null, app.quirofano_version(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3));
  perform pg_temp.como(pg_temp.u('d5'));
  r := app.fn_cerrar_cirugia(pg_temp.k('u1'), pg_temp.cierre(), 'mano');
  assert r ->> 'estado' = 'realizada' and (r ->> 'tardio')::boolean, r::text;
  assert pg_temp.error_de(format('select app.cirugia_de_token(%L::bytea)', pg_temp.hash(pg_temp.kt('tok1')))) like 'P0001: Este QR ya se usó%';
  assert pg_temp.error_de(format('select app.cirugia_de_token(%L::bytea)', pg_temp.hash(pg_temp.kt('tok2')))) like 'P0001: Este QR ya se usó%';
  -- Ya cerrada: el paquete sale sin QR (y se anota igual).
  assert app.fn_paquete_urgencia(pg_temp.k('u1')) ->> 'token' is null;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from jsonb_array_elements(app.sin_cierre_registrado()) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('u1')), 'sale de «Sin cierre registrado»';
  assert app.quirofano_version(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3) <> pg_temp.kt('va1'), 'la huella ve el cierre';
end $$;
reset role;
do $$
begin
  assert (select vivos from pg_temp.tokens(pg_temp.k('u1'))) = 0 and (select total from pg_temp.tokens(pg_temp.k('u1'))) = 2;
  assert pg_temp.impresos(pg_temp.k('u1')) = 3;
  assert (pg_temp.pend(pg_temp.k('u1'))).estado = 'resuelto', 'el pendiente se cumple solo';
end $$;

-- ── 6. «Mis solicitudes» con el retiro (QX) en la misma lectura ─────────────────────────────────
set local role authenticated;
do $$
declare
  s record;
  c uuid;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  c := pg_temp.cirugia_de(pg_temp.externa('a1', '9520000022', 'Paciente Costura Externa'));
  perform app.fn_retirar_externa(c, 'Ya no desea operarse');
  select * into s from app.mis_solicitudes() x where x.cirugia_id = c;
  assert s.estado = 'cancelada' and s.retiro ->> 'motivo' = 'Ya no desea operarse'
         and (s.retiro ->> 'por_mi')::boolean and s.retiro ->> 'en' is not null and s.suspension is null, s::text;
  -- La vecina no la ve.
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from app.mis_solicitudes() x where x.cirugia_id = c);
end $$;
reset role;

rollback;
