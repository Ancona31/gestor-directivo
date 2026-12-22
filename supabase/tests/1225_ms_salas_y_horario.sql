-- Pruebas de 1225 (Mi servicio por bloques, S5): la configuración única de salas.
-- Dos unidades: A (a1): Ortopedia A (b1, TyO, anfitrión; su jefe e1 configura y es moderador de
-- fábrica) con un médico de base (e4); B (a2): Ortopedia B (b2), la vecina.
-- 1. app.mesa_configuracion trae el tiempo de sala de fábrica en sus reglas; cambiarlo en A no toca B.
-- 2. app.fn_ms_restaurar_sala: «Deshacer» de quitar una sala (la vuelve a activar tal como estaba);
--    se niega si otra sala viva tomó su nombre, a quien no configura y con ids de otra unidad.
-- Ninguna prueba depende de la hora del día.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001225' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.quitada(sala uuid) returns boolean
language sql stable security definer as $$ select s.quitada_en is not null from public.salas s where s.id = sala $$;
create or replace function pg_temp.salas_vistas() returns text
language sql stable as $$
  select coalesce(string_agg(x ->> 'nombre', ',' order by x ->> 'nombre'), '')
    from jsonb_array_elements(app.mesa_configuracion() -> 'salas') x
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1225', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1225', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f4']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Médica Ortopedia A', pg_temp.u('f4')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1'), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;

-- ── 1. Tiempo de sala de fábrica en la lectura ─────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_configuracion();
  assert (r -> 'reglas' ->> 'tiempoSalaMin')::int = 120, r -> 'reglas';
  -- Lo de siempre sigue igual (la envoltura solo agrega).
  assert (r -> 'reglas' ->> 'espaciosPorTurno')::int = 2 and jsonb_array_length(r -> 'hospital') = 6, r::text;
  perform app.fn_mesa_guardar_reglas(2::smallint, 180::smallint, null, 150::smallint);
  assert (app.mesa_configuracion() -> 'reglas' ->> 'tiempoSalaMin')::int = 150;
  -- La vecina conserva el suyo y no ve las salas de A.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (app.mesa_configuracion() -> 'reglas' ->> 'tiempoSalaMin')::int = 120;
  assert pg_temp.salas_vistas() = 'Sala B', pg_temp.salas_vistas();
  -- Lo renombrado no se ejecuta desde la app.
  assert not has_function_privilege('authenticated', 'app.mesa_configuracion_1155()', 'EXECUTE');
end $$;

-- ── 2. Quitar y «Deshacer» ─────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_quitar_sala(pg_temp.k('s2'));
  assert pg_temp.quitada(pg_temp.k('s2'));
  assert pg_temp.salas_vistas() = 'Sala 1', pg_temp.salas_vistas();
  -- La vecina no la encuentra (ni la suya cuenta como de A).
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_ms_restaurar_sala(%L)', pg_temp.k('s2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_restaurar_sala(%L)', pg_temp.k('sb'))) like 'P0002:%';
  assert pg_temp.quitada(pg_temp.k('s2'));
  -- Quien no configura el quirófano tampoco.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  perform pg_temp.error_de(format('select app.fn_ms_restaurar_sala(%L)', pg_temp.k('s2')));
  assert pg_temp.quitada(pg_temp.k('s2'));
  -- La jefatura la regresa tal como estaba.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (app.fn_ms_restaurar_sala(pg_temp.k('s2')) ->> 'nombre') = 'Sala 2';
  assert not pg_temp.quitada(pg_temp.k('s2'));
  assert pg_temp.salas_vistas() = 'Sala 1,Sala 2', pg_temp.salas_vistas();
  -- Una sala viva no se «restaura».
  assert pg_temp.error_de(format('select app.fn_ms_restaurar_sala(%L)', pg_temp.k('s2'))) like 'P0002:%';
  -- Si mientras tanto otra sala tomó su nombre, se niega con el motivo.
  perform app.fn_quitar_sala(pg_temp.k('s2'));
  perform pg_temp.guardar('s2b', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'sala 2'), null));
  assert pg_temp.error_de(format('select app.fn_ms_restaurar_sala(%L)', pg_temp.k('s2'))) like '23505: Ya hay otra sala%';
  assert pg_temp.quitada(pg_temp.k('s2'));
  -- La vecina sigue intacta.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.salas_vistas() = 'Sala B', pg_temp.salas_vistas();
  assert not pg_temp.quitada(pg_temp.k('sb'));
end $$;

reset role;
rollback;
