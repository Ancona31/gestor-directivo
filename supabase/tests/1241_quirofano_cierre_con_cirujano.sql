-- Pruebas de 1241 (Quirófano: no se cierra como realizada sin decir quién operó). Dos unidades: A
-- (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina, en otra zona horaria).
-- 1. Sin cirujano programado ni en el formulario: 22023 con la pista «cirujano», y nada se guarda;
--    diciéndolo se cierra, y quien operó queda aparte de quien capturó.
-- 2. Con cirujano programado y sin mandarlo, se cierra con el programado.
-- 3. Suspender y cancelar no lo piden.
-- 4. La vecina: también se le exige; no puede poner a un cirujano de A ni cerrar las de A.
-- 5. Una ya cerrada sin cirujano (de antes) se queda como está y se sigue leyendo.
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
declare
  v_pista text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_pista = pg_exception_hint;
    return sqlstate || ':' || coalesce(v_pista, '') || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001250' || n)::uuid $$;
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
-- Una solicitud de consulta externa completa (Q2B), como en 904.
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
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
-- Un cierre con lo mínimo; `cirujano` nulo = el formulario no lo manda.
create or replace function pg_temp.cierre(cirujano uuid default null) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', 'limpia', 'material', '[]'::jsonb, 'cirujano_id', cirujano,
    -- 1262: dicho, para que la hora a la que corra la prueba (cierre tardío) no lo pregunte.
    'destino', 'casa')
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6).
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
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91250005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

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
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
  -- Consulta externa: nace sin cirujano. X1–X5 en A (los manda el médico de base); XB en B.
  perform pg_temp.como(pg_temp.u('d5'));
  for i in 1..5 loop
    perform pg_temp.guardar('x' || i, pg_temp.cirugia_de(pg_temp.solicitar('a1', '900000125' || i, 'Externa ' || i)));
  end loop;
end $$;
reset role;
-- La vecina la manda su jefe.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('xb', pg_temp.cirugia_de(pg_temp.solicitar('a2', '9000001259', 'Externa Vecina')));
end $$;

-- Hoy: X2 con cirujano (el médico de base); las demás, sin él.
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  for i in 1..5 loop
    perform pg_temp.programar_por_hora(pg_temp.k('x' || i), null, pg_temp.k('s1'),
                             pg_temp.t('a1', pg_temp.hoy('a1'), 480 + (i - 1) * 90), 60,
                             p_cirujano => case when i = 2 then pg_temp.u('c5') end);
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.programar_por_hora(pg_temp.k('xb'), null, pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2'), 480), 60);
  assert (pg_temp.cx(pg_temp.k('x1'))).cirujano_id is null and (pg_temp.cx(pg_temp.k('xb'))).cirujano_id is null;
  assert (pg_temp.cx(pg_temp.k('x2'))).cirujano_id = pg_temp.u('c5');
end $$;

-- ── 1 a 3. El residente de A ───────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  v text;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  foreach v in array array['mano', 'qr'] loop
    assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('x1'), pg_temp.cierre(), v))
      = '22023:cirujano: Falta decir quién operó', v;
  end loop;
  -- Vacío es lo mismo que no mandarlo.
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('x1'),
                                 pg_temp.cierre() || '{"cirujano_id": ""}')) like '22023:cirujano:%';
  c := pg_temp.cx(pg_temp.k('x1'));
  assert c.estado = 'programada' and c.cerrada_en is null and c.cirujano_id is null, 'nada se guardó';
  -- Uno de la vecina no vale.
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('x1'),
                                 pg_temp.cierre(pg_temp.u('e2')))) like '22023:%no es del servicio%';
  perform app.fn_cerrar_cirugia(pg_temp.k('x1'), pg_temp.cierre(pg_temp.u('c5')), 'qr');
  c := pg_temp.cx(pg_temp.k('x1'));
  assert c.estado = 'realizada' and c.cirujano_id = pg_temp.u('c5') and c.cerrada_por = pg_temp.u('c6'),
    'quien operó y quien capturó, aparte';
  -- Con cirujano programado no hace falta mandarlo.
  perform app.fn_cerrar_cirugia(pg_temp.k('x2'), pg_temp.cierre());
  c := pg_temp.cx(pg_temp.k('x2'));
  assert c.estado = 'realizada' and c.cirujano_id = pg_temp.u('c5'), 'el programado';
  -- No se operó: no se pide.
  perform app.fn_suspender(pg_temp.k('x3'), 'suspendida', 'falta_insumos');
  perform app.fn_suspender(pg_temp.k('x4'), 'cancelada', 'negativa_paciente');
  assert (pg_temp.cx(pg_temp.k('x3'))).estado = 'suspendida' and (pg_temp.cx(pg_temp.k('x4'))).estado = 'cancelada';
end $$;

-- ── 4. La vecina ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('x5'),
                                 pg_temp.cierre(pg_temp.u('e2')))) like 'P0002:%', 'no cierra las de A';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('xb'), pg_temp.cierre()))
    like '22023:cirujano:%', 'también se le exige';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('xb'),
                                 pg_temp.cierre(pg_temp.u('c5')))) like '22023:%no es del servicio%';
  perform app.fn_cerrar_cirugia(pg_temp.k('xb'), pg_temp.cierre(pg_temp.u('e2')));
  c := pg_temp.cx(pg_temp.k('xb'));
  assert c.estado = 'realizada' and c.cirujano_id = pg_temp.u('e2') and c.cerrada_por = pg_temp.u('c8');
  assert (pg_temp.cx(pg_temp.k('x5'))).estado = 'programada', 'A sigue igual';
end $$;
reset role;

-- ── 5. Una de antes, cerrada sin cirujano ──────────────────────────────────────────────────────
update public.cirugias set cirujano_id = null where id = pg_temp.k('x1');
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cierre_de_cirugia(pg_temp.k('x1')) ->> 'estado' = 'realizada'
     and app.cierre_de_cirugia(pg_temp.k('x1')) ->> 'cirujano_id' is null;
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('x1'),
                                 pg_temp.cierre(pg_temp.u('c5')))) like 'P0001:estado:%', 'no se vuelve a cerrar';
end $$;
reset role;
rollback;
