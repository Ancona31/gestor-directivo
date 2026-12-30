-- Pruebas de 0930–0931 (Quirófano, Q3A: publicar el día y sus impresos). Dos unidades: A (Ortopedia
-- A) y B (Ortopedia B), la vecina.
-- 1. Forma: tablas con RLS forzada, sin escritura directa e inmutables; permisos de las funciones.
-- 2. Folio: consecutivo por servicio al programar (B empieza en 1).
-- 3. Publicar: solo jefe o suplente; publicar dos veces sin cambios NO crea versión 2; tras mover una
--    cirugía, sí (y solo una vez). Lo que cambia después marca la programación y su historial, y la
--    banda lo dice (movida, antes y ahora). Día pasado y día vacío no se publican.
-- 4. Hoja del día: todo el servicio la emite; queda como impreso y en la bitácora de lecturas.
-- 5. Hojas quirúrgicas: todas las del día (o varias a la vez), jefe o suplente; imprimir o
--    reimprimir la de una cirugía, todo el servicio (médico de base y residente; 0966 la
--    reimpresión, 0972 también la primera). Cada hoja lleva el QR
--    de su cirugía: el mismo al reimprimir y al reprogramar (0966); «reimprimir su hoja» la deja
--    como reimpresa.
-- 6. El QR: abre su cirugía con la sesión del servicio; el de la vecina no abre; un token impreso
--    antes de 0966 sigue abriendo su cirugía mientras siga abierta (aunque esté consumido o venció).
-- 7. La vecina no ve, no publica, no imprime ni toca nada de A (ids reales de A).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000930' || n)::uuid $$;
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
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 5),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 5),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 5)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
-- Lo que la prueba lee directo (fuera de la RLS de la sesión).
create or replace function pg_temp.folio(cirugia uuid) returns integer
language sql security definer as $$ select folio from public.cirugias where id = cirugia $$;
create or replace function pg_temp.versiones(servicio uuid, f date) returns integer
language sql security definer as $$ select count(*)::integer from public.publicaciones_dia where servicio_id = servicio and fecha = f $$;
create or replace function pg_temp.marcada(p uuid) returns boolean
language sql security definer as $$ select cambio_tras_publicar_en is not null from public.programaciones_quirofano where id = p $$;
create or replace function pg_temp.historial_tras_publicar(p uuid) returns boolean[]
language sql security definer as $$
  select array_agg(tras_publicar order by orden) from public.programacion_cambios where programacion_id = p
$$;
create or replace function pg_temp.hash(token text) returns bytea
language sql immutable as $$ select sha256(convert_to(token, 'UTF8')) $$;
create or replace function pg_temp.qr(cirugia uuid) returns text
language sql security definer as $$ select codigo_qr from public.cirugias where id = cirugia $$;
create or replace function pg_temp.tokens() returns integer
language sql security definer as $$ select count(*)::integer from privado.tokens_recurso where tipo = 'cierre_cirugia' $$;
create or replace function pg_temp.consumir(token text) returns void
language sql security definer as $$
  update privado.tokens_recurso set consumido_en = now() where token_hash = sha256(convert_to(token, 'UTF8'))
$$;
create or replace function pg_temp.caducar(token text) returns void
language sql security definer as $$
  update privado.tokens_recurso set expira_en = now() - interval '1 minute'
   where token_hash = sha256(convert_to(token, 'UTF8'))
$$;
create or replace function pg_temp.impresos(servicio uuid, tipo text) returns integer
language sql security definer as $$
  select count(*)::integer from public.impresos_quirofano i where i.servicio_id = servicio and i.tipo = impresos.tipo
$$;
create or replace function pg_temp.lecturas(objeto uuid) returns integer
language sql security definer as $$
  select count(*)::integer from auditoria.lecturas l where l.objeto_id = objeto and l.objeto_tipo = 'impreso_quirofano'
$$;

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
--         (equipo d6).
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
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '93000005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '93000008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true);
-- Desde 1247 nadie publica a mano (lo hace liberar la programación oficial): aquí se prueba la
-- función de siempre con el dueño de la base y la sesión de quien se diga.
create or replace function pg_temp.publicar(f date) returns jsonb
language sql security definer as $$ select app.fn_publicar_dia(f) $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['publicaciones_dia', 'impresos_quirofano'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert exists (select from pg_trigger where tgname = 'inmutable' and tgrelid = ('public.' || t)::regclass), t;
  end loop;
  assert exists (select from pg_trigger where tgname = 'publicada' and tgrelid = 'public.programaciones_quirofano'::regclass);
  assert exists (select from pg_trigger where tgname = 'publicada' and tgrelid = 'public.programacion_cambios'::regclass);
  assert exists (select from pg_trigger where tgname = 'folio' and tgrelid = 'public.cirugias'::regclass);
  assert not has_function_privilege('authenticated', 'app.fn_publicar_dia(date)', 'EXECUTE'), '1247';
  assert has_function_privilege('authenticated', 'app.cirugia_de_qr(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.cirugia_de_qr(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_reimprimir_hoja_quirurgica(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_reimprimir_hoja_quirurgica(uuid)', 'EXECUTE');
  assert to_regprocedure('app.cirugia_de_token(bytea)') is null, '0966: una sola validación';
  assert not has_function_privilege('authenticated', 'app.hoja_del_dia_contenido(uuid, uuid, date)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.cambios_tras_publicar(jsonb, jsonb, uuid, timestamptz)', 'EXECUTE');
end $$;

-- ── Hospitales, salas y tres cirugías de consulta externa en A, una en B ───────────────────────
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
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sa1', pg_temp.solicitar('a1', '4316207758', 'Paciente Publicar Uno'));
  perform pg_temp.guardar('sa2', pg_temp.solicitar('a1', '4108236517', 'Paciente Publicar Dos'));
  perform pg_temp.guardar('sa3', pg_temp.solicitar('a1', '4117350294', 'Paciente Publicar Tres'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sb1', pg_temp.solicitar('a2', '4316207758', 'Paciente Vecino Uno'));
end $$;
reset role;
insert into k select 'c' || n, pg_temp.cirugia_de(pg_temp.k('sa' || n)), null from generate_series(1, 3) n;
insert into k values ('cb', pg_temp.cirugia_de(pg_temp.k('sb1')), null);

-- ── 2. Programar (día D = hoy + 7) y folio ─────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d_a date := pg_temp.hoy('a1') + 7;
  d_b date := pg_temp.hoy('a2') + 7;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('p1', (pg_temp.programar_por_hora(pg_temp.k('c1'), null, pg_temp.k('s1'), pg_temp.t('a1', d_a, 480), 120)
                                 ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('p2', (pg_temp.programar_por_hora(pg_temp.k('c2'), null, pg_temp.k('s1'), pg_temp.t('a1', d_a, 660), 90)
                                 ->> 'programacion_id')::uuid);
  assert pg_temp.folio(pg_temp.k('c1')) = 1 and pg_temp.folio(pg_temp.k('c2')) = 2,
    'folio consecutivo del servicio';
  assert pg_temp.folio(pg_temp.k('c3')) is null, 'sin programar no lleva folio';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('pb', (pg_temp.programar_por_hora(pg_temp.k('cb'), null, pg_temp.k('sb'), pg_temp.t('a2', d_b, 480), 120)
                                 ->> 'programacion_id')::uuid);
  assert pg_temp.folio(pg_temp.k('cb')) = 1, 'B lleva su propio consecutivo';
  assert not pg_temp.marcada(pg_temp.k('p1')), 'tentativa: nada marcado';
end $$;

-- ── 3. Publicar ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 7;
  r jsonb;
  b jsonb;
  cambio jsonb;
begin
  -- Tentativa: la banda no dice nada de ese día.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  b := app.publicaciones_rango(d - 3, d + 3);
  assert (b -> 'dias') = '{}'::jsonb and (b ->> 'puede_publicar')::boolean, b::text;
  -- El médico de base no publica (ve la banda, sin «publicar»).
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select pg_temp.publicar(%L)', d)) = '42501';
  assert not (app.publicaciones_rango(d - 3, d + 3) ->> 'puede_publicar')::boolean;
  -- El jefe publica: versión 1.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.publicar(d);
  assert (r ->> 'version')::integer = 1 and (r ->> 'nueva')::boolean and (r ->> 'cirugias')::integer = 2, r::text;
  perform pg_temp.guardar('v1', (r ->> 'publicacion_id')::uuid);
  -- Otra vez, sin cambios: la misma versión 1.
  r := pg_temp.publicar(d);
  assert (r ->> 'version')::integer = 1 and not (r ->> 'nueva')::boolean
         and (r ->> 'publicacion_id')::uuid = pg_temp.k('v1'), r::text;
  assert pg_temp.versiones(pg_temp.u('b1'), d) = 1;
  b := app.publicaciones_rango(d - 3, d + 3);
  assert (b -> 'dias' -> d::text ->> 'version')::integer = 1
         and b -> 'dias' -> d::text ->> 'publicada_por' = 'Jefe Ortopedia A'
         and jsonb_array_length(b -> 'dias' -> d::text -> 'cambios') = 0, b::text;
  -- Lo publicado guarda la hoja ya resuelta (folio, horas locales, sin días de estancia).
  assert (select count(*) from public.publicaciones_dia x, jsonb_array_elements(x.contenido -> 'cirugias') e
           where x.id = pg_temp.k('v1') and e ->> 'folio_texto' like 'TyO-00000_'
             and e ->> 'hora_inicio' in ('08:00', '11:00') and not e ? 'dias_estancia') = 2;

  -- Se mueve una cirugía (11:00 → 14:00): queda marcada, su historial también, y la banda lo dice.
  perform pg_temp.mover_por_hora(pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.t('a1', d, 840));
  assert pg_temp.marcada(pg_temp.k('p2')) and not pg_temp.marcada(pg_temp.k('p1'));
  assert pg_temp.historial_tras_publicar(pg_temp.k('p2')) = array[false, true],
    pg_temp.historial_tras_publicar(pg_temp.k('p2'))::text;
  b := app.publicaciones_rango(d - 3, d + 3);
  assert jsonb_array_length(b -> 'dias' -> d::text -> 'cambios') = 1, b::text;
  cambio := b -> 'dias' -> d::text -> 'cambios' -> 0;
  assert cambio ->> 'tipo' = 'movida' and (cambio ->> 'programacion_id')::uuid = pg_temp.k('p2')
         and cambio -> 'antes' ->> 'hora_inicio' = '11:00' and cambio -> 'ahora' ->> 'hora_inicio' = '14:00'
         and not (cambio ->> 'reimpresa')::boolean and cambio ->> 'paciente' = 'Paciente Publicar Dos', cambio::text;
  -- Publicar otra vez: versión 2; y otra más sin cambios: sigue la 2.
  r := pg_temp.publicar(d);
  assert (r ->> 'version')::integer = 2 and (r ->> 'nueva')::boolean, r::text;
  r := pg_temp.publicar(d);
  assert (r ->> 'version')::integer = 2 and not (r ->> 'nueva')::boolean, r::text;
  assert pg_temp.versiones(pg_temp.u('b1'), d) = 2;
  assert jsonb_array_length(app.publicaciones_rango(d - 3, d + 3) -> 'dias' -> d::text -> 'cambios') = 0;
  -- Una cirugía nueva ese día, ya publicado: «nueva».
  perform pg_temp.guardar('p3', (pg_temp.programar_por_hora(pg_temp.k('c3'), null, pg_temp.k('s1'), pg_temp.t('a1', d, 1020), 60)
                                 ->> 'programacion_id')::uuid);
  assert pg_temp.marcada(pg_temp.k('p3'));
  assert (select x ->> 'tipo' from jsonb_array_elements(app.publicaciones_rango(d, d) -> 'dias' -> d::text -> 'cambios') x
           where (x ->> 'programacion_id')::uuid = pg_temp.k('p3')) = 'nueva';
  -- Día pasado: no. Día sin cirugías (nunca publicado): no.
  assert pg_temp.error_de(format('select pg_temp.publicar(%L)', pg_temp.hoy('a1') - 1)) = 'P0001';
  assert pg_temp.error_de(format('select pg_temp.publicar(%L)', d + 1)) = 'P0001';
end $$;

-- ── 4. Hoja del día ───────────────────────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 7;
  h jsonb;
  clave uuid := gen_random_uuid();
begin
  -- El médico de base la emite (todo el servicio la imprime).
  perform pg_temp.como(pg_temp.u('d5'));
  h := app.fn_emitir_hoja_del_dia(d, clave);
  assert jsonb_array_length(h -> 'cirugias') = 3 and (h -> 'publicacion' ->> 'version')::integer = 2
         and h ->> 'servicio' = 'Ortopedia A' and h ->> 'servicio_hospital' = 'TyO'
         and jsonb_array_length(h -> 'salas') = 1 and jsonb_array_length(h -> 'turnos') = 3, h::text;
  assert (select count(*) from jsonb_array_elements(h -> 'cambios') x where x ->> 'tipo' = 'nueva') = 1, h::text;
  -- La misma clave no duplica el impreso.
  assert (app.fn_emitir_hoja_del_dia(d, clave) ->> 'impreso_id')::uuid = (h ->> 'impreso_id')::uuid;
  perform pg_temp.guardar('ih', (h ->> 'impreso_id')::uuid);
end $$;
reset role;
do $$
begin
  assert pg_temp.impresos(pg_temp.u('b1'), 'hoja_dia') = 1;
  assert pg_temp.lecturas(pg_temp.k('ih')) = 2, 'cada emisión queda en la bitácora de lecturas';
end $$;

-- ── 5. Hojas quirúrgicas y 6. el QR ────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 7;
  h jsonb;
  hoja jsonb;
begin
  -- El médico de base y el residente no imprimen todas las del día ni varias a la vez (0972).
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.fn_emitir_hojas_quirurgicas(%L)', d)) = '42501';
  assert pg_temp.error_de(format('select app.fn_emitir_hojas_quirurgicas(%L, %L)', d,
                                 array[pg_temp.k('p1'), pg_temp.k('p2')])) = '42501', 'varias, el jefe';
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format('select app.fn_emitir_hojas_quirurgicas(%L)', d)) = '42501';
  -- 0972: la PRIMERA hoja de una cirugía la imprime cualquiera del servicio (aquí, el residente),
  -- con el QR de su cirugía.
  assert not exists (select from public.impresos_quirofano i
                      where i.tipo = 'hoja_quirurgica' and i.cirugia_id = pg_temp.k('c1'));
  h := app.fn_reimprimir_hoja_quirurgica(pg_temp.k('c1'));
  assert jsonb_array_length(h -> 'hojas') = 1 and h -> 'hojas' -> 0 ->> 'token' = pg_temp.qr(pg_temp.k('c1')),
    h::text;
  -- El jefe: todas (tres), cada una con el QR de su cirugía (0966: sin token nuevo).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  h := app.fn_emitir_hojas_quirurgicas(d, null, gen_random_uuid());
  assert jsonb_array_length(h -> 'hojas') = 3, h::text;
  for hoja in select x from jsonb_array_elements(h -> 'hojas') x loop
    assert hoja ->> 'token' ~ '^[0-9a-f]{64}$' and hoja ->> 'token' = pg_temp.qr((hoja ->> 'cirugia_id')::uuid),
      hoja::text;
  end loop;
  assert pg_temp.tokens() = 0, 'ya no se crea un token por impresión';
  hoja := (select x from jsonb_array_elements(h -> 'hojas') x where (x ->> 'id')::uuid = pg_temp.k('p1'));
  perform pg_temp.guardar('tok1', null, hoja ->> 'token');
  assert hoja ->> 'folio_texto' = 'TyO-000001' and hoja -> 'cambio' = 'null'::jsonb, hoja::text;
  hoja := (select x from jsonb_array_elements(h -> 'hojas') x where (x ->> 'id')::uuid = pg_temp.k('p3'));
  assert hoja -> 'cambio' ->> 'tipo' = 'nueva', hoja::text;
  -- Abre su cirugía con la sesión del servicio (jefe, médico o residente).
  assert app.cirugia_de_qr(pg_temp.kt('tok1')) = pg_temp.k('c1');
  perform pg_temp.como(pg_temp.u('d5'));
  assert app.cirugia_de_qr(pg_temp.kt('tok1')) = pg_temp.k('c1');
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cirugia_de_qr(pg_temp.kt('tok1')) = pg_temp.k('c1');
  -- Un código que no es de nadie, o mal formado: «no sirve».
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', repeat('0', 64))) = 'P0002';
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', 'corto')) = 'P0002';

  -- Se mueve después de publicar y se reimprime solo su hoja: queda reimpresa.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.mover_por_hora(pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 600));
  assert not (select (x ->> 'reimpresa')::boolean from jsonb_array_elements(
                app.publicaciones_rango(d, d) -> 'dias' -> d::text -> 'cambios') x
               where (x ->> 'programacion_id')::uuid = pg_temp.k('p1'));
  h := app.fn_emitir_hojas_quirurgicas(d, array[pg_temp.k('p1')], gen_random_uuid());
  assert jsonb_array_length(h -> 'hojas') = 1 and h -> 'hojas' -> 0 -> 'cambio' ->> 'tipo' = 'movida'
         and h -> 'hojas' -> 0 -> 'cambio' -> 'antes' ->> 'hora_inicio' = '08:00', h::text;
  assert (select (x ->> 'reimpresa')::boolean from jsonb_array_elements(
            app.publicaciones_rango(d, d) -> 'dias' -> d::text -> 'cambios') x
           where (x ->> 'programacion_id')::uuid = pg_temp.k('p1'));
  -- 0966: reprogramada (otra hora), la reimpresión lleva el MISMO QR y los datos nuevos.
  assert h -> 'hojas' -> 0 ->> 'token' = pg_temp.kt('tok1'), 'reimprimir da el mismo QR';
  assert h -> 'hojas' -> 0 -> 'cambio' -> 'ahora' ->> 'hora_inicio' = '10:00', h::text;
  assert app.cirugia_de_qr(pg_temp.kt('tok1')) = pg_temp.k('c1');
  -- Ya impresa, la reimprimen el médico de base y el residente (por programación o por cirugía).
  perform pg_temp.como(pg_temp.u('d5'));
  h := app.fn_emitir_hojas_quirurgicas(d, array[pg_temp.k('p1')]);
  assert h -> 'hojas' -> 0 ->> 'token' = pg_temp.kt('tok1'), h::text;
  perform pg_temp.como(pg_temp.u('d6'));
  h := app.fn_reimprimir_hoja_quirurgica(pg_temp.k('c1'));
  assert jsonb_array_length(h -> 'hojas') = 1 and h -> 'hojas' -> 0 ->> 'token' = pg_temp.kt('tok1')
         and (h ->> 'fecha')::date = d, h::text;
  assert pg_temp.error_de(format('select app.fn_reimprimir_hoja_quirurgica(%L)', gen_random_uuid())) = 'P0002';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Pedir una que no es de ese día: no existe.
  assert pg_temp.error_de(format('select app.fn_emitir_hojas_quirurgicas(%L, %L)', d + 1,
                                 array[pg_temp.k('p1')])) = 'P0002';
end $$;
reset role;
do $$
declare
  f record;
begin
  -- Cada impresión y reimpresión queda en la bitácora: residente (la primera, 0972) + 3 + jefe +
  -- médico + residente.
  assert pg_temp.impresos(pg_temp.u('b1'), 'hoja_quirurgica') = 7;
  assert (select count(distinct i.emitido_por) from public.impresos_quirofano i
           where i.cirugia_id = pg_temp.k('c1')) = 3;
  -- Un QR impreso antes de 0966 (token con huella), consumido y vencido: sigue abriendo su cirugía
  -- mientras siga abierta.
  perform pg_temp.guardar('tokv', null, app.token_cierre_nuevo(pg_temp.k('c1'), pg_temp.u('b1'), pg_temp.u('a1')));
  perform pg_temp.consumir(pg_temp.kt('tokv'));
  perform pg_temp.caducar(pg_temp.kt('tokv'));
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cirugia_de_qr(pg_temp.kt('tokv')) = pg_temp.k('c1'), 'el token viejo sigue sirviendo';
end $$;

-- ── 7. La vecina ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 7;
  h jsonb;
  tok text;
begin
  -- El QR de A (hoja de la cirugía 2) y un token viejo de A.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  tok := app.fn_emitir_hojas_quirurgicas(d, array[pg_temp.k('p2')]) -> 'hojas' -> 0 ->> 'token';
  assert app.cirugia_de_qr(tok) = pg_temp.k('c2');
  -- B: el QR de A no abre; ni con su jefe ni con su médico; tampoco el token viejo; no reimprime.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', tok)) = 'P0002', 'el QR de la vecina no abre';
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.kt('tokv'))) = 'P0002';
  assert pg_temp.error_de(format('select app.fn_reimprimir_hoja_quirurgica(%L)', pg_temp.k('c2'))) = 'P0002';
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', tok)) = 'P0002';
  assert pg_temp.error_de(format('select app.fn_reimprimir_hoja_quirurgica(%L)', pg_temp.k('c2'))) = 'P0002';
  -- B no ve lo publicado ni lo impreso de A, ni directo ni por funciones.
  assert not exists (select from public.publicaciones_dia);
  assert not exists (select from public.impresos_quirofano);
  assert (app.publicaciones_rango(d - 3, d + 3) -> 'dias') = '{}'::jsonb;
  -- La hoja del día de B ese mismo día: solo la suya.
  h := app.fn_emitir_hoja_del_dia(pg_temp.hoy('a2') + 7);
  assert jsonb_array_length(h -> 'cirugias') = 1 and h -> 'cirugias' -> 0 ->> 'paciente' = 'Paciente Vecino Uno'
         and h -> 'publicacion' = 'null'::jsonb, h::text;
  -- Pedir las hojas de A con ids reales de A: no existen para B.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_emitir_hojas_quirurgicas(%L, %L)', d,
                                 array[pg_temp.k('p1')])) = 'P0002';
  -- B publica su propio día (versión 1 de B); A sigue en su versión 2.
  assert (pg_temp.publicar(pg_temp.hoy('a2') + 7) ->> 'version')::integer = 1;
  assert (select count(*) from public.publicaciones_dia) = 1;
  -- Nadie escribe directo.
  assert pg_temp.error_de(format($q$insert into public.publicaciones_dia (unidad_id, servicio_id, fecha, version,
           contenido, huella) values (%L, %L, %L, 9, '{}', md5('x'))$q$, pg_temp.u('a2'), pg_temp.u('b2'), d)) = '42501';
  assert pg_temp.error_de(format($q$insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha,
           contenido) values (%L, %L, 'hoja_dia', %L, '{}')$q$, pg_temp.u('a2'), pg_temp.u('b2'), d)) = '42501';
end $$;
reset role;
do $$
begin
  assert pg_temp.versiones(pg_temp.u('b1'), pg_temp.hoy('a1') + 7) = 2;
  assert pg_temp.versiones(pg_temp.u('b2'), pg_temp.hoy('a2') + 7) = 1;
  -- Inmutables.
  assert pg_temp.error_de(format('update public.publicaciones_dia set version = 5 where id = %L', pg_temp.k('v1'))) = 'P0001';
  assert pg_temp.error_de(format('delete from public.impresos_quirofano where id = %L', pg_temp.k('ih'))) = 'P0001';
  -- La señal de publicar no lleva pacientes.
  assert not exists (select from realtime.messages where topic like 'quirofano:%' and payload::text like '%Paciente%');
end $$;

rollback;
