-- Pruebas de 0410: papel del censo impreso (carta, A4, oficio), cuarta llave opcional de lo que
-- fija el jefe y recuerda cada persona (0360). Lista cerrada; sin papel vale carta (lo de antes no
-- cambia). Dos unidades: la vecina no ve ni toca el papel de la otra.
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
-- Unidad A (servicio b1): jefe (cuenta f1) y Res Uno (teléfono d1).
-- Unidad B (servicio b2): jefe (cuenta f2) y Res Vecino (teléfono d4).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000410a1', 'Hospital papel A'),
  ('00000000-0000-0000-0000-0000000410a2', 'Hospital papel B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000410b1', '00000000-0000-0000-0000-0000000410a1', 'Ortopedia papel A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000410b2', '00000000-0000-0000-0000-0000000410a2', 'Ortopedia papel B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000410b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000410f1', false), ('00000000-0000-0000-0000-0000000410f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000410d' || i)::uuid, true from unnest(array[1, 4]) i;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000410c1', '00000000-0000-0000-0000-0000000410a1',
   '00000000-0000-0000-0000-0000000410b1', 'jefe', 'Jefe Papel A', '00000000-0000-0000-0000-0000000410f1'),
  ('00000000-0000-0000-0000-0000000410c2', '00000000-0000-0000-0000-0000000410a2',
   '00000000-0000-0000-0000-0000000410b2', 'jefe', 'Jefe Papel B', '00000000-0000-0000-0000-0000000410f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000410e1', '00000000-0000-0000-0000-0000000410a1',
   '00000000-0000-0000-0000-0000000410b1', 'residente', 'Res Papel Uno'),
  ('00000000-0000-0000-0000-0000000410e9', '00000000-0000-0000-0000-0000000410a2',
   '00000000-0000-0000-0000-0000000410b2', 'residente', 'Res Papel Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000410e%';
create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000410e1') as uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000410e9') as vecino;
select (app.canjear_enlace((select uno from enl), '00000000-0000-0000-0000-0000000410d1', null, null)).id;
select (app.canjear_enlace((select vecino from enl), '00000000-0000-0000-0000-0000000410d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma: papel opcional de lista cerrada ───────────────────────────────────
do $$
begin
  assert app.impreso_censo_valido('{"estilo": "banda", "color": "grises", "tamano": "grande"}'), 'sin papel';
  assert app.impreso_censo_valido('{"estilo": "banda", "color": "grises", "tamano": "grande", "papel": "a4"}');
  assert app.impreso_censo_valido('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "oficio"}');
  assert app.impreso_censo_valido('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "carta"}');
  assert not app.impreso_censo_valido('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "tabloide"}');
  assert not app.impreso_censo_valido('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": null}');
  assert not app.impreso_censo_valido('{"estilo": "barra", "color": "color", "papel": "a4"}'), 'faltan llaves';
  assert not has_function_privilege('anon', 'app.impreso_censo_valido(jsonb)', 'EXECUTE');
end $$;

-- ── 1. El jefe de A fija A4 para su servicio ────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000410f1');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_configurar_impreso_censo(
    '{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "a4"}');
  assert r ->> 'papel' = 'a4', r::text;
  assert app.fn_impreso_censo() #>> '{servicio,papel}' = 'a4';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_configurar_impreso_censo('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "carta oficio"}')$q$,
  'papel inventado');
reset role;

-- ── 2. El residente de A recuerda oficio; ve A4 del jefe ───────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000410d1');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_impreso_censo();
  assert r #>> '{servicio,papel}' = 'a4' and r -> 'mio' = 'null'::jsonb, r::text;
  perform app.fn_guardar_impreso_censo(
    '{"estilo": "tinta", "color": "grises", "tamano": "normal", "papel": "oficio"}');
  assert app.fn_impreso_censo() #>> '{mio,papel}' = 'oficio';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_guardar_impreso_censo('{"estilo": "tinta", "color": "grises", "tamano": "normal", "papel": "A4"}')$q$,
  'papel con otra grafía');
reset role;

-- ── 3. La unidad vecina no ve ni toca nada de A ────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000410d4');
set local role authenticated;
do $$
declare r jsonb := app.fn_impreso_censo();
begin
  assert r #>> '{servicio,papel}' is null, 'B no ve el papel de A: ' || r::text;
  assert r -> 'mio' = 'null'::jsonb, r::text;
  assert (select count(*) from public.vistas_de_censo) = 0, 'B no ve las elecciones de A';
  assert (select count(*) from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000410b1') = 0, 'B no ve la configuración de A';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_configurar_impreso_censo('{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "oficio"}')$q$,
  'el residente de B no fija nada');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000410f2');
set local role authenticated;
do $$
begin
  perform app.fn_configurar_impreso_censo(
    '{"estilo": "banda", "color": "color", "tamano": "compacto", "papel": "oficio"}');
  assert app.fn_impreso_censo() #>> '{servicio,papel}' = 'oficio';
end $$;
reset role;

-- El jefe de B no movió el papel de A.
do $$
begin
  assert (select banderas #>> '{censo,impreso,papel}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000410b1') = 'a4';
  assert (select impreso ->> 'papel' from public.vistas_de_censo
           where personal_id = '00000000-0000-0000-0000-0000000410e1') = 'oficio';
end $$;

rollback;
