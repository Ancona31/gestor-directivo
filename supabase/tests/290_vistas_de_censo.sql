-- Pruebas de 0290: «Mi vista» del censo, por persona y servicio, solo presentación.
-- Adversaria: cada papel intenta leer, escribir o borrar la vista ajena por la tabla y por las
-- funciones; la computadora del piso no guarda; la vista no toca la configuración del servicio.
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (servicio b1): jefe (cuenta f1), Res Uno (teléfono d1), Res Dos (teléfono d2) y la
-- computadora del piso (d3). Unidad B (servicio b2): jefe (cuenta f2) y Res Vecino (teléfono d4).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000290a1', 'Hospital vistas A'),
  ('00000000-0000-0000-0000-0000000290a2', 'Hospital vistas B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000290b1', '00000000-0000-0000-0000-0000000290a1', 'Ortopedia vistas A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000290b2', '00000000-0000-0000-0000-0000000290a2', 'Ortopedia vistas B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000290b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000290f1', false), ('00000000-0000-0000-0000-0000000290f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000290d' || i)::uuid, true from generate_series(1, 4) i;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000290c1', '00000000-0000-0000-0000-0000000290a1',
   '00000000-0000-0000-0000-0000000290b1', 'jefe', 'Jefe Vistas A', '00000000-0000-0000-0000-0000000290f1'),
  ('00000000-0000-0000-0000-0000000290c2', '00000000-0000-0000-0000-0000000290a2',
   '00000000-0000-0000-0000-0000000290b2', 'jefe', 'Jefe Vistas B', '00000000-0000-0000-0000-0000000290f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000290e1', '00000000-0000-0000-0000-0000000290a1',
   '00000000-0000-0000-0000-0000000290b1', 'residente', 'Res Vistas Uno'),
  ('00000000-0000-0000-0000-0000000290e2', '00000000-0000-0000-0000-0000000290a1',
   '00000000-0000-0000-0000-0000000290b1', 'residente', 'Res Vistas Dos'),
  ('00000000-0000-0000-0000-0000000290e9', '00000000-0000-0000-0000-0000000290a2',
   '00000000-0000-0000-0000-0000000290b2', 'residente', 'Res Vistas Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000290e%';

create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000290e1') as uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000290e2') as dos,
  app.crear_enlace_piso('00000000-0000-0000-0000-0000000290b1') as piso,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000290e9') as vecino;
select (app.canjear_enlace((select uno from enl), '00000000-0000-0000-0000-0000000290d1', null, null)).id;
select (app.canjear_enlace((select dos from enl), '00000000-0000-0000-0000-0000000290d2', null, null)).id;
select (app.canjear_enlace((select piso from enl), '00000000-0000-0000-0000-0000000290d3', null, null)).id;
select (app.canjear_enlace((select vecino from enl), '00000000-0000-0000-0000-0000000290d4', null, null)).id;
-- La computadora del piso, desbloqueada con el nombre de Res Dos (como en el piso real).
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000290e2'
 where id = '00000000-0000-0000-0000-0000000290d3';
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
values ('00000000-0000-0000-0000-0000000290d3', now(), now())
on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
grant execute on all functions in schema pg_temp to public;

-- Configuración del servicio antes de todo: la vista no debe cambiarla.
create temp table config_antes as
select servicio_id, banderas, version from public.configuracion_servicio
 where servicio_id::text like '00000000-0000-0000-0000-0000000290b%';
grant select on config_antes to public;

-- ── 0. Privilegios y política ──────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.vistas_de_censo'::regclass);
  assert has_table_privilege('authenticated', 'public.vistas_de_censo', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.vistas_de_censo', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.vistas_de_censo', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.vistas_de_censo', 'DELETE');
  assert not has_table_privilege('anon', 'public.vistas_de_censo', 'SELECT');
  assert not has_table_privilege('service_role', 'public.vistas_de_censo', 'DELETE');
  assert has_function_privilege('authenticated', 'app.fn_guardar_vista_censo(jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_guardar_vista_censo(jsonb)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.persona_vista_censo(uuid)', 'EXECUTE');
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vistas_de_censo') = 1,
    'una sola política (de lectura)';
end $$;

-- ── 1. Res Uno guarda su vista y su pestaña, y las lee ────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000290d1');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_mi_vista_censo();
  assert r = '{"vista": null, "pestana": "oficial", "editable": true}', 'de fábrica: ' || r::text;
  perform app.fn_guardar_vista_censo('{"orden": ["diagnostico", "nombre"], "ocultas": ["nss"],
    "filtros": {"medico": {"tipo": "valores", "valores": ["Dra. Cámara"]}}, "colapsadas": ["labs"]}');
  perform app.fn_guardar_pestana_censo('mi_vista');
  r := app.fn_mi_vista_censo();
  assert r ->> 'pestana' = 'mi_vista', 'recuerda la pestaña';
  assert r #>> '{vista,filtros,medico,valores,0}' = 'Dra. Cámara', 'lee su vista: ' || r::text;
  assert (select count(*) from public.vistas_de_censo) = 1, 'por la tabla ve solo la suya';
  -- Guardar la misma vista otra vez no cambia nada (ni versión).
  perform app.fn_guardar_vista_censo(r -> 'vista');
  assert (select version from public.vistas_de_censo) = 2, 'una inserción y un cambio de pestaña';
end $$;
-- Forma acotada: llaves desconocidas, algo que no es objeto o una pestaña inventada, no.
select pg_temp.debe_fallar($q$select app.fn_guardar_vista_censo('{"pacientes": []}')$q$, 'llave desconocida');
select pg_temp.debe_fallar($q$select app.fn_guardar_vista_censo('[1, 2]')$q$, 'no es objeto');
select pg_temp.debe_fallar(
  $q$select app.fn_guardar_vista_censo(jsonb_build_object('filtros', jsonb_build_object('nombre',
       jsonb_build_object('tipo', 'texto', 'texto', repeat('x', 20000)))))$q$, 'demasiado grande');
select pg_temp.debe_fallar($q$select app.fn_guardar_pestana_censo('tablero')$q$, 'pestaña desconocida');
-- Nada directo: ni insertar, ni cambiar, ni borrar.
select pg_temp.debe_fallar(
  $q$insert into public.vistas_de_censo (unidad_id, servicio_id, personal_id)
     values ('00000000-0000-0000-0000-0000000290a1', '00000000-0000-0000-0000-0000000290b1',
             '00000000-0000-0000-0000-0000000290e2')$q$, 'insert directo');
select pg_temp.debe_fallar($q$update public.vistas_de_censo set pestana = 'oficial'$q$, 'update directo');
select pg_temp.debe_fallar($q$delete from public.vistas_de_censo$q$, 'delete directo');
reset role;

-- ── 2. Res Dos (mismo servicio): no ve ni toca la de Res Uno ──────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000290d2');
set local role authenticated;
do $$
declare r jsonb;
begin
  assert not exists (select from public.vistas_de_censo), 'no ve la vista ajena';
  r := app.fn_mi_vista_censo();
  assert r -> 'vista' = 'null'::jsonb and r ->> 'pestana' = 'oficial', 'la suya está vacía: ' || r::text;
  -- Guardar la suya crea SU fila; la de Res Uno no cambia.
  perform app.fn_guardar_vista_censo('{"ocultas": ["labs"]}');
  assert (select count(*) from public.vistas_de_censo) = 1;
  assert (select personal_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000290e2';
end $$;
reset role;
do $$
begin
  assert (select vista #>> '{filtros,medico,valores,0}' from public.vistas_de_censo
           where personal_id = '00000000-0000-0000-0000-0000000290e1') = 'Dra. Cámara',
    'la de Res Uno sigue igual';
end $$;

-- ── 3. Computadora del piso: no hay de quién, no se guarda ni lee nada ────────
select pg_temp.como('00000000-0000-0000-0000-0000000290d3');
set local role authenticated;
do $$
declare r jsonb;
begin
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000290b1', 'la computadora está desbloqueada';
  r := app.fn_mi_vista_censo();
  assert r = '{"vista": null, "pestana": "oficial", "editable": false}', 'piso: ' || r::text;
  assert not exists (select from public.vistas_de_censo), 'ni la de quien la desbloqueó';
  assert app.fn_guardar_pestana_censo('mi_vista') = 'mi_vista', 'la pestaña no falla, pero no se guarda';
end $$;
select pg_temp.debe_fallar($q$select app.fn_guardar_vista_censo('{"ocultas": []}')$q$, 'el piso no guarda');
reset role;
do $$
begin
  assert (select pestana from public.vistas_de_censo
           where personal_id = '00000000-0000-0000-0000-0000000290e2') = 'oficial',
    'la pestaña de Res Dos no cambió desde la computadora del piso';
end $$;

-- ── 4. Jefe de A: la suya, sin ver las de su personal ─────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000290f1');
set local role authenticated;
do $$
declare r jsonb;
begin
  assert app.es_jefe();
  assert not exists (select from public.vistas_de_censo), 'el jefe no lee las vistas de su personal';
  perform app.fn_guardar_vista_censo('{"tareaOficial": true}');
  perform app.fn_guardar_pestana_censo('mi_vista');
  r := app.fn_mi_vista_censo();
  assert r #>> '{vista,tareaOficial}' = 'true' and r ->> 'editable' = 'true', 'jefe: ' || r::text;
  -- Restablecer a la oficial: la vista vuelve a nula; la pestaña se queda.
  perform app.fn_guardar_vista_censo(null);
  r := app.fn_mi_vista_censo();
  assert r -> 'vista' = 'null'::jsonb and r ->> 'pestana' = 'mi_vista', 'restablecida: ' || r::text;
  perform app.fn_guardar_vista_censo('null'::jsonb);
  assert (select count(*) from public.vistas_de_censo) = 1;
end $$;
reset role;

-- ── 5. Unidad B: el jefe y el residente vecinos no ven ni tocan nada de A ─────
select pg_temp.como('00000000-0000-0000-0000-0000000290f2');
set local role authenticated;
do $$
begin
  assert not exists (select from public.vistas_de_censo), 'el jefe de B no ve las de A';
  assert app.fn_mi_vista_censo() -> 'vista' = 'null'::jsonb;
  perform app.fn_guardar_vista_censo('{"ocultas": ["hb"]}');
  assert (select servicio_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000290b2',
    'lo que guarda queda en su servicio';
end $$;
select pg_temp.debe_fallar($q$update public.vistas_de_censo set vista = null$q$, 'jefe B update directo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000290d4');
set local role authenticated;
do $$
begin
  assert not exists (select from public.vistas_de_censo), 'el vecino no ve las de A ni la de su jefe';
  perform app.fn_guardar_pestana_censo('mi_vista');
  assert (select count(*) from public.vistas_de_censo) = 1;
  assert (select personal_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000290e9';
end $$;
select pg_temp.debe_fallar($q$delete from public.vistas_de_censo$q$, 'vecino delete directo');
reset role;

-- ── 6. Nada más cambió: las de A siguen; la configuración de los servicios, intacta ──
do $$
begin
  assert (select count(*) from public.vistas_de_censo where servicio_id = '00000000-0000-0000-0000-0000000290b1') = 3;
  assert (select count(*) from public.vistas_de_censo where servicio_id = '00000000-0000-0000-0000-0000000290b2') = 2;
  assert (select vista from public.vistas_de_censo where personal_id = '00000000-0000-0000-0000-0000000290e2')
         = '{"ocultas": ["labs"]}';
  assert not exists (
    select from config_antes a join public.configuracion_servicio c using (servicio_id)
     where (a.banderas, a.version) is distinct from (c.banderas, c.version)),
    'la vista no toca la configuración del servicio';
  -- La persona de una fila no cambia (ni el dueño de la tabla).
  begin
    update public.vistas_de_censo set personal_id = '00000000-0000-0000-0000-0000000290e1'
     where personal_id = '00000000-0000-0000-0000-0000000290e2';
    raise exception 'debió fallar: cambiar de persona';
  exception when others then
    if sqlerrm like 'debió fallar%' then raise; end if;
  end;
end $$;

-- ── 7. Sin sesión: nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
set local role authenticated;
do $$ begin assert not exists (select from public.vistas_de_censo); end $$;
select pg_temp.debe_fallar($q$select app.fn_mi_vista_censo()$q$, 'sin sesión no lee');
select pg_temp.debe_fallar($q$select app.fn_guardar_pestana_censo('oficial')$q$, 'sin sesión no guarda');
reset role;

rollback;
