-- Pruebas de RLS de los catálogos clínicos y de auth_user_id fuera de lo legible.
-- Cruces: otro servicio, otra unidad, kiosko, pantalla, quirófano, sin sesión y jefe ajeno.
begin;
\ir lib/computadora_del_piso.sql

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

create or replace function pg_temp.filas(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute consulta;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- ── Datos: servicio SA (…b1) en A1 y SB (…b2) en A2 ────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 5) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');

-- La siembra de fábrica sigue funcionando (como el servidor) y es idempotente
do $$
declare r jsonb;
begin
  r := app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
  assert (r ->> 'procedimientos')::int > 0 and (r ->> 'metas')::int = 1, r::text;
  r := app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b2');
  assert (r ->> 'procedimientos')::int > 0;
  r := app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
  assert (r ->> 'procedimientos')::int = 0 and (r ->> 'metas')::int = 0, 'segunda siembra no duplica';
end $$;
insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'S72', 10),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'S72', 12);

-- Dispositivos: d1 personal A · d2 personal B · d3 kiosko A · d4 pantalla A · d5 quirófano A
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1'),
  '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b2'),
  '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'kiosko'),
  '00000000-0000-0000-0000-0000000000d3', null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'pantalla'),
  '00000000-0000-0000-0000-0000000000d4', null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'quirofano'),
  '00000000-0000-0000-0000-0000000000d5', null, null)).id;

create temp table conteos as
  select (select count(*) from public.cat_diagnosticos) as diagnosticos,
         (select count(*) from public.cat_procedimientos
           where servicio_id = '00000000-0000-0000-0000-0000000000b1') as proc_a,
         (select count(*) from public.cat_servicios_interconsulta
           where servicio_id = '00000000-0000-0000-0000-0000000000b1') as inter_a;
grant select on conteos to authenticated;

-- ── Sin sesión: nada ───────────────────────────────────────────────────────────
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = 0, 'sin sesión: diagnósticos';
  assert (select count(*) from public.cat_procedimientos) = 0, 'sin sesión: procedimientos';
  assert (select count(*) from public.estancia_esperada) = 0, 'sin sesión: estancia';
  assert (select count(*) from public.metas_tiempo) = 0, 'sin sesión: metas';
  assert (select count(*) from public.cat_servicios_interconsulta) = 0, 'sin sesión: interconsultas';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b1', 'rafi', 5)) = 0, 'sin sesión: búsqueda';
end $$;
reset role;

set local role anon;
select pg_temp.debe_fallar($q$select count(*) from public.cat_diagnosticos$q$, 'anon: diagnósticos');
select pg_temp.debe_fallar($q$select count(*) from public.cat_procedimientos$q$, 'anon: procedimientos');
select pg_temp.debe_fallar($q$select count(*) from public.metas_tiempo$q$, 'anon: metas');
reset role;

-- ── Dispositivo personal de A (d1) ─────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = (select diagnosticos from conteos),
    'el catálogo global completo';
  assert (select count(*) from public.cat_procedimientos) = (select proc_a from conteos),
    'procedimientos solo de A';
  assert not exists (select from public.cat_procedimientos
                      where servicio_id <> '00000000-0000-0000-0000-0000000000b1'), 'nada de B';
  assert (select count(*) from public.cat_servicios_interconsulta) = (select inter_a from conteos);
  assert (select array_agg(dias) from public.estancia_esperada) = array[10], 'estancia solo de A';
  assert (select count(*) from public.metas_tiempo) = 1;
  -- Funciones invoker que dependen de RLS
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b1', 'rafi', 5)) > 0, 'busca en su servicio';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b2', 'rafi', 5)) = 0, 'otro servicio: vacío';
  assert app.dias_estancia_esperados('00000000-0000-0000-0000-0000000000b1', 'S72.0') = 10;
  assert (app.meta_tiempo_para('00000000-0000-0000-0000-0000000000b1', 'S72.0')).nombre
       = 'Fractura de cadera';
  assert (app.meta_tiempo_para('00000000-0000-0000-0000-0000000000b2', 'S72.0')).id is null,
    'la meta de B no se ve';
  assert (select count(*) from app.buscar_diagnosticos('fx cadera', 3)) > 0, 'búsqueda global';

  -- No escribe (0250: los catálogos del servicio ya no se escriben directo, ni el jefe)
  assert pg_temp.error_de($q$update public.cat_procedimientos set activo = false$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.metas_tiempo set horas_rojo = 99$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.estancia_esperada set dias = 1$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.cat_servicios_interconsulta set activo = false$q$) like '42501:%';
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'Procedimiento intruso', 'otro', 'menor')$q$, 'dispositivo da de alta procedimiento');
select pg_temp.debe_fallar(
  $q$insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Intrusa')$q$,
  'dispositivo da de alta interconsulta');
select pg_temp.debe_fallar($q$update public.cat_diagnosticos set descripcion = 'x'$q$,
  'nadie edita diagnósticos');
select pg_temp.debe_fallar($q$delete from public.cat_procedimientos$q$, 'delete de procedimientos');

-- auth_user_id: error de permiso, no cero filas
do $$
begin
  assert pg_temp.error_de($q$select auth_user_id from public.personal$q$) like '42501:%',
    'dispositivo pide auth_user_id';
  assert (select string_agg(nombre_completo, ', ' order by nombre_completo) from public.personal) = 'Jefe Prueba A, Residente De Turno',
    'el resto de personal sigue legible';
end $$;

-- ── Dispositivo de B (d2): solo B ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert not exists (select from public.cat_procedimientos
                      where servicio_id = '00000000-0000-0000-0000-0000000000b1'), 'B no ve A';
  assert (select array_agg(dias) from public.estancia_esperada) = array[12];
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b1', 'rafi', 5)) = 0, 'B busca en A: vacío';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b2', 'rafi', 5)) > 0;
end $$;

-- ── Equipos sin persona (1611): quirófano (d5), kiosko (d3) y pantalla (d4), nada ──
select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert (select count(*) from public.cat_procedimientos) = 0 and (select count(*) from public.cat_diagnosticos) = 0;
  assert pg_temp.error_de($q$update public.cat_procedimientos set activo = false$q$) like '42501:%';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = 0, 'kiosko: diagnósticos';
  assert (select count(*) from public.cat_procedimientos) = 0, 'kiosko: procedimientos';
  assert (select count(*) from public.estancia_esperada) = 0, 'kiosko: estancia';
  assert (select count(*) from public.metas_tiempo) = 0, 'kiosko: metas';
  assert (select count(*) from public.cat_servicios_interconsulta) = 0, 'kiosko: interconsultas';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b1', 'rafi', 5)) = 0, 'kiosko: búsqueda';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = 0, 'pantalla: diagnósticos';
  assert (select count(*) from public.cat_procedimientos) = 0, 'pantalla: procedimientos';
  assert (select count(*) from public.estancia_esperada) = 0, 'pantalla: estancia';
  assert (select count(*) from public.metas_tiempo) = 0, 'pantalla: metas';
  assert (select count(*) from public.cat_servicios_interconsulta) = 0, 'pantalla: interconsultas';
end $$;

-- ── Jefe de A (f1) ─────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) > 0;
  assert (select count(*) from public.cat_procedimientos) = (select proc_a from conteos);

  -- 0250: los catálogos del servicio no tienen pantalla; ni el jefe los escribe directo (ni
  -- los suyos ni los de B). Cuando haya pantalla, irán por función.
  assert pg_temp.error_de($q$insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            'Procedimiento nuevo del jefe', 'otro', 'menor')$q$) like '42501:%';
  assert pg_temp.error_de($q$insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'S82', 5)$q$) like '42501:%';
  assert pg_temp.error_de($q$insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            'Fractura expuesta', array['S82'], 6, 12)$q$) like '42501:%';
  assert pg_temp.error_de($q$insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Psiquiatría')$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.cat_procedimientos set activo = false$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.metas_tiempo set horas_rojo = 36 where nombre = 'Fractura de cadera'$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.estancia_esperada set dias = 11 where cie10_prefijo = 'S72'$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.cat_servicios_interconsulta set activo = false$q$) like '42501:%';
  assert (select version from public.metas_tiempo where nombre = 'Fractura de cadera') = 1, 'sin cambios';
  assert not exists (select from public.metas_tiempo
                      where servicio_id = '00000000-0000-0000-0000-0000000000b2'), 'jefe A no lee B';

  -- auth_user_id: tampoco el jefe la lee; sabe quién es por app.jefe()
  assert pg_temp.error_de($q$select auth_user_id from public.personal$q$) like '42501:%',
    'jefe pide auth_user_id';
  assert (app.jefe()).id = '00000000-0000-0000-0000-0000000000c1', 'el jefe se reconoce';
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Jefe Prueba A'
    where id = '00000000-0000-0000-0000-0000000000c1'$q$) = 1, 'el jefe sigue editando personal';
  assert app.fn_editar_persona('00000000-0000-0000-0000-0000000000c1', 'nombre_completo', 'Jefe Prueba A2') = '{"igual": false}',
    'también por la función';
  perform app.fn_guardias_iniciar(array['A']);
  perform app.fn_alta_residente('Residente Nuevo', 'R1', (select id from public.guardias where nombre = 'A'));
  assert (select string_agg(nombre_completo, ', ' order by nombre_completo) from public.personal)
         = 'Jefe Prueba A2, Residente De Turno, Residente Nuevo';
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad)
     values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2',
             'Plantado en B', 'otro', 'menor')$q$, 'jefe A da de alta en B');
select pg_temp.debe_fallar(
  $q$insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2',
             'Unidad cruzada', array['S82'], 6, 12)$q$, 'unidad y servicio cruzados');
select pg_temp.debe_fallar(
  $q$update public.cat_procedimientos set servicio_id = '00000000-0000-0000-0000-0000000000b2'$q$,
  'mover procedimientos de servicio');
select pg_temp.debe_fallar($q$update public.cat_procedimientos set version = 9$q$, 'versión a mano');
select pg_temp.debe_fallar(
  $q$insert into public.cat_diagnosticos (cie10, descripcion) values ('Z99.9', 'Inventado')$q$,
  'jefe da de alta diagnósticos');
select pg_temp.debe_fallar($q$delete from public.metas_tiempo$q$, 'jefe borra metas');
select pg_temp.debe_fallar($q$delete from public.estancia_esperada$q$, 'jefe borra estancia');

-- ── Jefe de B (f2): no ve lo que hizo A ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert not exists (select from public.cat_procedimientos where nombre = 'Procedimiento nuevo del jefe');
  assert not exists (select from public.cat_servicios_interconsulta where nombre = 'Psiquiatría');
  assert (select horas_rojo from public.metas_tiempo where nombre = 'Fractura de cadera') = 48;
  assert (select array_agg(dias) from public.estancia_esperada) = array[12];
end $$;
reset role;

rollback;
