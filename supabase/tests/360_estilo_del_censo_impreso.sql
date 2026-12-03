-- Pruebas de 0360: estilo, color y tamaño del censo impreso. El jefe fija el del servicio (solo
-- él, solo listas cerradas, versionado en la configuración); cada persona recuerda el suyo (solo
-- ella lo lee y lo escribe; null = como la jefatura). Dos unidades, dos personas por unidad: la
-- vecina no ve ni toca nada; nada directo por la tabla. Sin depender de la hora.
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
-- Unidad A (servicio b1): jefe (cuenta f1), Res Uno (teléfono d1), Res Dos (teléfono d2).
-- Unidad B (servicio b2): jefe (cuenta f2) y Res Vecino (teléfono d4).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000360a1', 'Hospital impreso A'),
  ('00000000-0000-0000-0000-0000000360a2', 'Hospital impreso B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000360b1', '00000000-0000-0000-0000-0000000360a1', 'Ortopedia impreso A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000360b2', '00000000-0000-0000-0000-0000000360a2', 'Ortopedia impreso B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000360b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000360f1', false), ('00000000-0000-0000-0000-0000000360f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000360d' || i)::uuid, true from unnest(array[1, 2, 4]) i;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000360c1', '00000000-0000-0000-0000-0000000360a1',
   '00000000-0000-0000-0000-0000000360b1', 'jefe', 'Jefe Impreso A', '00000000-0000-0000-0000-0000000360f1'),
  ('00000000-0000-0000-0000-0000000360c2', '00000000-0000-0000-0000-0000000360a2',
   '00000000-0000-0000-0000-0000000360b2', 'jefe', 'Jefe Impreso B', '00000000-0000-0000-0000-0000000360f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000360e1', '00000000-0000-0000-0000-0000000360a1',
   '00000000-0000-0000-0000-0000000360b1', 'residente', 'Res Impreso Uno'),
  ('00000000-0000-0000-0000-0000000360e2', '00000000-0000-0000-0000-0000000360a1',
   '00000000-0000-0000-0000-0000000360b1', 'residente', 'Res Impreso Dos'),
  ('00000000-0000-0000-0000-0000000360e9', '00000000-0000-0000-0000-0000000360a2',
   '00000000-0000-0000-0000-0000000360b2', 'residente', 'Res Impreso Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000360e%';
create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000360e1') as uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000360e2') as dos,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000360e9') as vecino;
select (app.canjear_enlace((select uno from enl), '00000000-0000-0000-0000-0000000360d1', null, null)).id;
select (app.canjear_enlace((select dos from enl), '00000000-0000-0000-0000-0000000360d2', null, null)).id;
select (app.canjear_enlace((select vecino from enl), '00000000-0000-0000-0000-0000000360d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma y privilegios ─────────────────────────────────────────────────────
do $$
begin
  assert app.impreso_censo_valido(null);
  assert app.impreso_censo_valido('{"estilo": "banda", "color": "grises", "tamano": "grande"}');
  assert not app.impreso_censo_valido('{"estilo": "banda", "color": "grises"}'), 'faltan llaves';
  assert not app.impreso_censo_valido('{"estilo": "neon", "color": "color", "tamano": "normal"}');
  assert not app.impreso_censo_valido('{"estilo": "barra", "color": "color", "tamano": "normal", "servicio_id": "x"}');
  assert not app.impreso_censo_valido('"barra"');
  assert not has_function_privilege('anon', 'app.fn_impreso_censo()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_configurar_impreso_censo(jsonb)', 'EXECUTE');
  assert not has_column_privilege('authenticated', 'public.vistas_de_censo', 'impreso', 'UPDATE');
end $$;

-- ── 1. Sin nada guardado: de fábrica ───────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000360d1');
set local role authenticated;
do $$
declare r jsonb := app.fn_impreso_censo();
begin
  assert r = '{"mio": null, "filas": null, "jefe": false, "editable": true,
               "servicio": {"color": "color", "estilo": "barra", "tamano": "compacto"}}', r::text;
end $$;
-- El residente no fija el del servicio.
select pg_temp.debe_fallar(
  $q$select app.fn_configurar_impreso_censo('{"estilo": "tinta", "color": "grises", "tamano": "normal"}')$q$,
  'residente fija el del servicio');
reset role;

-- ── 2. El jefe de A fija el del servicio (versionado) ──────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000360f1');
set local role authenticated;
do $$
declare
  v0 integer := (select version from public.configuracion_servicio
                  where servicio_id = '00000000-0000-0000-0000-0000000360b1');
  r jsonb;
begin
  assert app.es_jefe();
  r := app.fn_configurar_impreso_censo('{"estilo": "tinta", "color": "grises", "tamano": "normal"}');
  assert r ->> 'estilo' = 'tinta', r::text;
  assert (select banderas #>> '{censo,impreso,tamano}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') = 'normal';
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') = v0 + 1, 'versionado';
  -- Lo mismo otra vez no hace otra versión.
  perform app.fn_configurar_impreso_censo('{"estilo": "tinta", "color": "grises", "tamano": "normal"}');
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') = v0 + 1, 'sin versión de más';
  r := app.fn_impreso_censo();
  assert r ->> 'jefe' = 'true' and r #>> '{servicio,estilo}' = 'tinta', r::text;
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_configurar_impreso_censo('{"estilo": "tinta", "color": "sepia", "tamano": "normal"}')$q$,
  'color inventado');
select pg_temp.debe_fallar(
  $q$update public.configuracion_servicio set banderas = '{}'$q$, 'banderas directo');
reset role;

-- ── 3. Cada residente recuerda el suyo; el otro no lo ve ni lo toca ───────────
select pg_temp.como('00000000-0000-0000-0000-0000000360d1');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_impreso_censo();
  assert r #>> '{servicio,estilo}' = 'tinta' and r -> 'mio' = 'null'::jsonb, 'Uno ve el del jefe: ' || r::text;
  perform app.fn_guardar_impreso_censo('{"estilo": "banda", "color": "color", "tamano": "grande"}');
  r := app.fn_impreso_censo();
  assert r #>> '{mio,estilo}' = 'banda' and r #>> '{mio,tamano}' = 'grande', r::text;
  assert (select personal_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000360e1';
  -- La vista guardada (0290) no cambia por esto.
  assert (select vista from public.vistas_de_censo) is null;
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_guardar_impreso_censo('{"estilo": "banda", "color": "color", "tamano": "enorme"}')$q$,
  'tamaño inventado');
select pg_temp.debe_fallar($q$update public.vistas_de_censo set impreso = null$q$, 'nada directo');
select pg_temp.debe_fallar(
  $q$insert into public.vistas_de_censo (unidad_id, servicio_id, personal_id, impreso)
     values ('00000000-0000-0000-0000-0000000360a1', '00000000-0000-0000-0000-0000000360b1',
             '00000000-0000-0000-0000-0000000360e2', '{"estilo": "banda", "color": "color", "tamano": "grande"}')$q$,
  'insert directo a nombre de otro');
select pg_temp.debe_fallar($q$delete from public.vistas_de_censo$q$, 'sin delete');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000360d2');
set local role authenticated;
do $$
declare r jsonb := app.fn_impreso_censo();
begin
  assert not exists (select from public.vistas_de_censo), 'Dos no ve la de Uno';
  assert r -> 'mio' = 'null'::jsonb and r #>> '{servicio,estilo}' = 'tinta', 'Dos: ' || r::text;
  perform app.fn_guardar_impreso_censo('{"estilo": "barra", "color": "grises", "tamano": "compacto"}');
  -- «Como la jefatura»: olvida la propia.
  perform app.fn_guardar_impreso_censo(null);
  assert app.fn_impreso_censo() -> 'mio' = 'null'::jsonb;
end $$;
reset role;
do $$
begin
  assert (select impreso ->> 'estilo' from public.vistas_de_censo
           where personal_id = '00000000-0000-0000-0000-0000000360e1') = 'banda', 'la de Uno sigue';
  assert (select impreso from public.vistas_de_censo
           where personal_id = '00000000-0000-0000-0000-0000000360e2') is null;
end $$;

-- ── 4. Unidad B: ni su jefe ni su residente ven o tocan lo de A ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000360f2');
set local role authenticated;
do $$
declare r jsonb := app.fn_impreso_censo();
begin
  assert not exists (select from public.vistas_de_censo), 'el jefe de B no ve las de A';
  assert r #>> '{servicio,estilo}' = 'barra', 'B sigue de fábrica: ' || r::text;
  -- Fijar el suyo no toca el de A.
  perform app.fn_configurar_impreso_censo('{"estilo": "banda", "color": "color", "tamano": "compacto"}');
end $$;
select pg_temp.debe_fallar($q$update public.vistas_de_censo set impreso = null$q$, 'jefe B directo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000360d4');
set local role authenticated;
do $$
declare r jsonb := app.fn_impreso_censo();
begin
  assert not exists (select from public.vistas_de_censo), 'el vecino no ve las de A';
  assert r #>> '{servicio,estilo}' = 'banda' and r -> 'mio' = 'null'::jsonb, 'vecino: ' || r::text;
  perform app.fn_guardar_impreso_censo('{"estilo": "tinta", "color": "color", "tamano": "normal"}');
end $$;
reset role;
do $$
begin
  assert (select banderas #>> '{censo,impreso,estilo}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') = 'tinta', 'A intacto';
  assert (select count(*) from public.vistas_de_censo
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') = 2;
  assert (select personal_id from public.vistas_de_censo
           where servicio_id = '00000000-0000-0000-0000-0000000360b2') = '00000000-0000-0000-0000-0000000360e9';
end $$;

-- ── 5. El jefe de A restablece: vuelve a fábrica sin guardar nada ─────────────
select pg_temp.como('00000000-0000-0000-0000-0000000360f1');
set local role authenticated;
do $$
begin
  assert app.fn_configurar_impreso_censo(null) = app.impreso_censo_fabrica();
  assert app.fn_impreso_censo() -> 'servicio' = app.impreso_censo_fabrica();
end $$;
reset role;
do $$
begin
  assert (select banderas #> '{censo,impreso}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000360b1') is null;
  -- Lo guardado viejo o mal formado vale lo de fábrica al leer (escrito por el dueño, a propósito).
  update public.configuracion_servicio
     set banderas = jsonb_set(banderas, '{censo}', '{"impreso": {"estilo": "x"}}')
   where servicio_id = '00000000-0000-0000-0000-0000000360b1';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000360d1');
set local role authenticated;
do $$
begin
  assert app.fn_impreso_censo() -> 'servicio' = app.impreso_censo_fabrica();
end $$;
reset role;

-- ── 6. Sin sesión, nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
set local role authenticated;
select pg_temp.debe_fallar($q$select app.fn_impreso_censo()$q$, 'sin sesión lee');
select pg_temp.debe_fallar(
  $q$select app.fn_guardar_impreso_censo('{"estilo": "banda", "color": "color", "tamano": "grande"}')$q$,
  'sin sesión guarda');
reset role;

rollback;
