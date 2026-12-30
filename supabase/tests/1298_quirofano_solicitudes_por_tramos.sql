-- Pruebas de 1298 (Quirófano › Solicitudes: las cerradas por tramos de 3 meses). Dos unidades: A y B, la vecina,
-- con otra zona horaria.
-- 1. Forma: permisos y servicio de la sesión en la primera línea; las internas, sin grant.
-- 2. Quién lee: el jefe y su suplente; los demás, 42501. La vecina no ve ni encuentra nada de A.
-- 3. Primera carga: las abiertas siempre (también las de hace un año) y las cerradas de 3 meses, por el día en que
--    se cerraron (no el de envío), con el borde exacto y en la zona de la unidad.
-- 4. «Ver más»: el tramo que sigue, saltando los vacíos, sin repetir ni perder ninguna; «anteriores» cuadra.
-- 5. El buscador en las no cargadas: nombre sin acentos, NSS, diagnóstico y tope de 50.
-- 6. El día de cierre es el mismo que da el renglón completo, y la lectura de antes no cambió.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001298' || n)::uuid $$;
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
create temp table k (nombre text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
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
-- Una solicitud completa con su incapacidad (tipo y días desde el inicio).
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text, dx text, tipo text, desde integer)
returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', dx, 'diagnostico_texto', 'Texto del médico ' || dx,
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    jsonb_build_object('tiene', true, 'tipo', tipo, 'inicio', pg_temp.hoy(unidad) - desde),
    '{"requiere": true, "texto": "Placa de compresión"}'::jsonb, gen_random_uuid())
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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), suplente c4 (cuenta f4), médicos de base c5 (d5) y
--         c7 (d7), residente c6 (d6), colegiada ca (dc), proveedor cb (db), kiosko (d9).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), médico de base c8 (d8).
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
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd7', 'd8', 'd9', 'db', 'dc']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Siete', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '12980004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '12980005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), '12980007'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '12980008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), d.hoy - 2, d.hoy + 30 from dias d where d.unidad = 'a1';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d7'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c7'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-1298', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.concentrado_solicitudes(integer, boolean)', 'app.concentrado_buscar(text, integer, boolean)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert pg_get_functiondef(f::regprocedure) ~ 'declare\s+v_servicio uuid := app\.servicio_id\(\);', f;
  end loop;
  foreach f in array array['app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', 'app.solicitudes_servicio_cierres(boolean)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert pg_get_functiondef(f::regprocedure) ~ 'declare\s+v_servicio uuid := app\.servicio_id\(\);', f;
  end loop;
end $$;

-- ── Solicitudes ──
-- A: dos en cola, una suspendida, una programada, cuatro retiradas, una operada y una cancelada. B: una en cola y
-- una retirada.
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
  perform pg_temp.guardar('s_cola', pg_temp.solicitar('a1', '4316129801', 'Paciente Cola', 'S52.3', 'riesgo_trabajo', 40));
  perform pg_temp.guardar('s_cola2', pg_temp.solicitar('a1', '4316129802', 'Paciente Cola Vieja', 'S52.3', 'riesgo_trabajo', 40));
  perform pg_temp.guardar('s_susp', pg_temp.solicitar('a1', '4316129803', 'Paciente Suspendida', 'S52.3', 'enfermedad_general', 40));
  perform pg_temp.guardar('s_prog', pg_temp.solicitar('a1', '4316129804', 'Paciente Programada', 'M16.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_borde', pg_temp.solicitar('a1', '4316129805', 'Paciente Borde', 'M17.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_fuera', pg_temp.solicitar('a1', '4316129806', 'Paciente Fuera', 'M17.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_oper', pg_temp.solicitar('a1', '4316129807', 'Paciente Operada', 'M16.1', 'enfermedad_general', 5));
  perform pg_temp.guardar('s_canc', pg_temp.solicitar('a1', '4316129808', 'Paciente Cancelada', 'M75.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_anio', pg_temp.solicitar('a1', '4316129809', 'José Núñez Lejano', 'M17.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_reci', pg_temp.solicitar('a1', '4316129810', 'Paciente Reciente', 'M17.1', 'riesgo_trabajo', 10));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('s_vcola', pg_temp.solicitar('a2', '4316129801', 'Vecina Cola', 'S52.3', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('s_vret', pg_temp.solicitar('a2', '4316129809', 'José Núñez Vecino', 'M17.1', 'riesgo_trabajo', 10));
end $$;
reset role;
insert into k select 'c' || substr(nombre, 2), pg_temp.cirugia_de(id) from k where nombre like 's\_%';
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('c_prog'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 28, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('c_susp'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 29, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('c_canc'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 30, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('c_oper'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 31, 480), 120);
  perform app.fn_suspender(pg_temp.k('c_susp'), 'suspendida', 'falta_insumos', null, 'Gasas');
  perform app.fn_suspender(pg_temp.k('c_canc'), 'cancelada', 'negativa_paciente');
  perform app.fn_retirar_externa(pg_temp.k('c_borde'), 'Prueba');
  perform app.fn_retirar_externa(pg_temp.k('c_fuera'), 'Prueba');
  perform app.fn_retirar_externa(pg_temp.k('c_anio'), 'Prueba');
  perform app.fn_retirar_externa(pg_temp.k('c_reci'), 'Prueba');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_retirar_externa(pg_temp.k('c_vret'), 'Prueba');
end $$;
reset role;

-- Las fechas de cada una (disparadores apagados: en la app nada de esto se reescribe).
alter table public.solicitudes_externa disable trigger user;
alter table public.cirugia_suspensiones disable trigger user;
alter table public.cirugias disable trigger user;
-- Todas se mandaron hace un año o más: la fecha de envío no decide nada.
update public.solicitudes_externa set enviada_el = enviada_el - 500, declarado_en = declarado_en - interval '500 days'
 where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- El borde: el primer minuto del primer día que se ve, y el último minuto del día anterior.
update public.solicitudes_externa
   set retirada_en = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '3 months')::date, 0) where cirugia_id = pg_temp.k('c_borde');
update public.solicitudes_externa
   set retirada_en = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '3 months')::date, -1) where cirugia_id = pg_temp.k('c_fuera');
update public.solicitudes_externa
   set retirada_en = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '14 months')::date, 600) where cirugia_id = pg_temp.k('c_anio');
-- La vecina, en su zona (Tijuana): el mismo instante es otro día allá.
update public.solicitudes_externa
   set retirada_en = pg_temp.t('a2', (pg_temp.hoy('a2') - interval '3 months')::date, -1) where cirugia_id = pg_temp.k('c_vret');
update public.cirugias set estado = 'realizada', cerrada_en = now(),
       entrada_quirofano = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '4 months')::date, 490),
       salida_quirofano = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '4 months')::date, 580)
 where id = pg_temp.k('c_oper');
update public.cirugia_suspensiones set registrada_en = pg_temp.t('a1', (pg_temp.hoy('a1') - interval '1 month')::date, 600)
 where cirugia_id = pg_temp.k('c_canc');
alter table public.solicitudes_externa enable trigger user;
alter table public.cirugia_suspensiones enable trigger user;
alter table public.cirugias enable trigger user;

-- Los nombres cortos de las filas de una respuesta, en orden alfabético.
create or replace function pg_temp.quienes(r jsonb) returns text
language sql stable as $$
  select coalesce(string_agg(substr(k.nombre, 3), ' ' order by k.nombre collate "C"), '')
    from jsonb_array_elements(r -> 'filas') f join k on k.id = (f ->> 'cirugia_id')::uuid and k.nombre like 'c\_%'
$$;
grant execute on function pg_temp.quienes(jsonb) to public;

-- ── 2. Quién lee ──
set local role authenticated;
do $$
declare
  v text;
  r jsonb;
begin
  foreach v in array array['d5', 'd6', 'dc', 'db', 'd9'] loop
    perform pg_temp.como(pg_temp.u(v));
    assert pg_temp.error_de('select app.concentrado_solicitudes()') = '42501', v;
    assert pg_temp.error_de('select app.concentrado_solicitudes(3)') = '42501', v;
    assert pg_temp.error_de($q$select app.concentrado_buscar('nunez', 3)$q$) = '42501', v;
  end loop;
  perform pg_temp.como(null);
  assert pg_temp.error_de('select app.concentrado_solicitudes()') = '42501';
  assert pg_temp.error_de($q$select app.concentrado_buscar('nunez', 3)$q$) = '42501';
  -- El suplente ve lo mismo que el jefe.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  r := app.concentrado_solicitudes();
  assert jsonb_array_length(r -> 'filas') = 7, pg_temp.quienes(r);
  -- La vecina: solo lo suyo, en la carga, en «Ver más» y en el buscador.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := app.concentrado_solicitudes();
  assert pg_temp.quienes(r) = 'vcola' and jsonb_array_length(r -> 'filas') = 1 and (r ->> 'anteriores')::int = 1, r::text;
  r := app.concentrado_solicitudes(3);
  assert pg_temp.quienes(r) = 'vret' and jsonb_array_length(r -> 'filas') = 1 and (r ->> 'anteriores')::int = 0, r::text;
  r := app.concentrado_buscar('nunez', 3);
  assert pg_temp.quienes(r) = 'vret' and (r ->> 'total')::int = 1, r::text;
  assert (app.concentrado_buscar('4316129806', 3) ->> 'total')::int = 0;
end $$;

-- ── 3 y 4. La primera carga y «Ver más» ──
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.concentrado_solicitudes();
  -- Las cuatro abiertas (mandadas hace más de un año) y las tres cerradas dentro de los 3 meses.
  assert pg_temp.quienes(r) = 'borde canc cola cola2 prog reci susp', pg_temp.quienes(r);
  assert jsonb_array_length(r -> 'filas') = 7;
  assert (r ->> 'meses')::int = 3 and (r ->> 'anteriores')::int = 3, r - 'filas';
  assert (r ->> 'desde')::date = (pg_temp.hoy('a1') - interval '3 months')::date;
  -- El tramo que sigue: cerradas de 3 a 6 meses. La operada cuenta por el día de la operación.
  r := app.concentrado_solicitudes(3);
  assert pg_temp.quienes(r) = 'fuera oper', pg_temp.quienes(r);
  assert (r ->> 'meses')::int = 6 and (r ->> 'anteriores')::int = 1, r - 'filas';
  -- De 6 a 12 no hay ninguna: brinca hasta el tramo de la siguiente.
  r := app.concentrado_solicitudes(6);
  assert pg_temp.quienes(r) = 'anio', pg_temp.quienes(r);
  assert (r ->> 'meses')::int = 15 and (r ->> 'anteriores')::int = 0, r - 'filas';
  -- Ya no hay más.
  r := app.concentrado_solicitudes(15);
  assert r -> 'filas' = '[]' and (r ->> 'meses')::int = 15 and (r ->> 'anteriores')::int = 0, r::text;
  assert pg_temp.error_de('select app.concentrado_solicitudes(-1)') = '22023';
  assert pg_temp.error_de('select app.concentrado_solicitudes(null)') = '22023';
end $$;

-- ── 5. El buscador en las no cargadas ──
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.quienes(app.concentrado_buscar('  NUÑEZ leja', 3)) = 'anio';
  assert pg_temp.quienes(app.concentrado_buscar('29806', 3)) = 'fuera';
  assert pg_temp.quienes(app.concentrado_buscar('m17.1', 3)) = 'anio fuera';
  -- Todas las palabras, en cualquier orden, del complemento y del catálogo.
  assert pg_temp.quienes(app.concentrado_buscar('radio M16', 3)) = 'oper';
  -- Lo que ya está en pantalla (abiertas y cerradas recientes) no se repite.
  assert (app.concentrado_buscar('Paciente Cola', 3) ->> 'total')::int = 0;
  assert (app.concentrado_buscar('Reciente', 3) ->> 'total')::int = 0;
  assert pg_temp.quienes(app.concentrado_buscar('m17.1', 6)) = 'anio';
  -- Un comodín es texto, no un patrón.
  assert (app.concentrado_buscar('%%%', 3) ->> 'total')::int = 0;
  assert pg_temp.error_de($q$select app.concentrado_buscar(' ab ', 3)$q$) = '22023';
end $$;

-- ── 6. Un solo día de cierre, y la lectura de antes igual ──
reset role;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select count(*) from app.solicitudes_del_servicio()) = 10;
  assert not exists (
    select from app.solicitudes_del_servicio() s
      full join app.solicitudes_servicio_cierres() x on x.solicitud_id = s.solicitud_id
     where s.solicitud_id is null or x.solicitud_id is null
        or x.abierta is distinct from (s.estado in ('en_cola', 'programada', 'suspendida'))
        or x.cerrada_el is distinct from coalesce(s.operada_el, s.cerrada_el));
end $$;

rollback;
