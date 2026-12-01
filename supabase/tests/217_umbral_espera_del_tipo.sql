-- Pruebas de 0217: el umbral de espera de cama en Urgencias sale del tipo de hospital por el único
-- punto de lectura (app.umbral_espera_cama) y app.config_censo lo devuelve igual; el ajuste a mano
-- del jefe manda; cambiar el tipo lo retira. Dos unidades: la vecina no ve ni toca nada.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.umbral(servicio uuid) returns integer
language sql as $$ select app.umbral_espera_cama(servicio) $$;
create or replace function pg_temp.cfg(servicio uuid) returns integer
language sql as $$ select (app.config_censo(servicio) ->> 'espera_cama_alerta_horas')::integer $$;

-- a: unidad A (servicio b1, jefe f1/e1) · b: unidad B (servicio b2, jefe f2/e2)
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000217a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000217a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000217b1', '00000000-0000-0000-0000-0000000217a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000217b2', '00000000-0000-0000-0000-0000000217a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000217b1', '00000000-0000-0000-0000-0000000217a1', 10),
  ('00000000-0000-0000-0000-0000000217b2', '00000000-0000-0000-0000-0000000217a2', 10);
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000217f1', false),
  ('00000000-0000-0000-0000-0000000217f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000217e1', '00000000-0000-0000-0000-0000000217a1',
   '00000000-0000-0000-0000-0000000217b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000217f1'),
  ('00000000-0000-0000-0000-0000000217e2', '00000000-0000-0000-0000-0000000217a2',
   '00000000-0000-0000-0000-0000000217b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000217f2');
grant execute on all functions in schema pg_temp to public;

-- Sin tipo: 8 h, como hoy.
do $$
begin
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 8;
  assert pg_temp.cfg('00000000-0000-0000-0000-0000000217b1') = 8;
end $$;

-- ── Jefe A ─────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000217f1');
do $$
begin
  -- Segundo nivel (HGR): 12 h, por el único punto de lectura y por config_censo.
  perform app.fn_elegir_tipo_hospital('hgr');
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 12;
  assert pg_temp.cfg('00000000-0000-0000-0000-0000000217b1') = 12;
  -- Tercer nivel: 8 h.
  perform app.fn_elegir_tipo_hospital('umae_cardiologia');
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 8;
  perform app.fn_elegir_tipo_hospital('hgz');
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 12;
  -- El jefe lo ajusta a mano: manda sobre el del tipo.
  assert app.fn_configurar_alerta_espera_cama(6) = 6;
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 6;
  assert pg_temp.cfg('00000000-0000-0000-0000-0000000217b1') = 6;
  -- Deshacer el ajuste (volver a 12) queda como ajuste a mano de 12.
  assert app.fn_configurar_alerta_espera_cama(12) = 12;
  assert (select banderas #>> '{censo,espera_cama_alerta_horas}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000217b1') = '12';
  assert app.fn_configurar_alerta_espera_cama(4) = 4;
  -- Cambiar el tipo retira el ajuste: vuelve al del tipo.
  perform app.fn_elegir_tipo_hospital('umae_traumatologia');
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 8;
  assert (select banderas #> '{censo,espera_cama_alerta_horas}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000217b1') is null;
  -- Sin tipo y sin ajuste: 8 h.
  perform app.fn_elegir_tipo_hospital(null);
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 8;
  perform app.fn_elegir_tipo_hospital('hgs');
  -- La vecina: no la ve (sin configuración visible, 8 por omisión) y no cambió.
  assert pg_temp.cfg('00000000-0000-0000-0000-0000000217b2') is distinct from 12;
end $$;

-- ── Jefe B: lo suyo sigue igual ───────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000217f2');
do $$
begin
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b2') = 8;
  assert pg_temp.cfg('00000000-0000-0000-0000-0000000217b2') = 8;
  -- Su ajuste no toca a A.
  assert app.fn_configurar_alerta_espera_cama(24) = 24;
end $$;
reset role;
do $$
begin
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217a1'::uuid) = 8; -- no es servicio: 8
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b1') = 12, 'A: HGS, sin ajuste';
  assert pg_temp.umbral('00000000-0000-0000-0000-0000000217b2') = 24, 'B: su ajuste';
  assert (select tipo_hospital from public.unidades where id = '00000000-0000-0000-0000-0000000217a2') is null;
end $$;
rollback;
