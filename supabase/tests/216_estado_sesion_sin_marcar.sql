-- Pruebas de 0216: app.fn_estado_sesion(p_marcar). Por omisión marca actividad (como antes); con
-- false solo lee: una precarga o la lectura de estado no rejuvenecen la sesión ni la despiertan.
-- Dos unidades: lo que lee o marca un dispositivo es solo suyo. Todo relativo a now().
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;  -- persona y datos propios en dos sentencias (0171)

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
-- Como dueño: mueve la última actividad de una sesión (sin tocar nada más).
create or replace function pg_temp.actividad_hace(sesion uuid, hace interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update public.sesiones_dispositivo set creado_en = least(creado_en, now() - hace),
         ultimo_uso_en = least(ultimo_uso_en, now() - hace) where id = sesion;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en) values (sesion, now() - hace)
  on conflict (sesion_id) do update set actividad_en = excluded.actividad_en;
$$;
create or replace function pg_temp.actividad(sesion uuid) returns timestamptz
language sql security definer set search_path = pg_catalog, public as $$
  select actividad_en from privado.actividad_sesiones where sesion_id = sesion
$$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000216a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000216a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000216b1', '00000000-0000-0000-0000-0000000216a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000216b2', '00000000-0000-0000-0000-0000000216a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000216b1', '00000000-0000-0000-0000-0000000216a1'),
  ('00000000-0000-0000-0000-0000000216b2', '00000000-0000-0000-0000-0000000216a2');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000216d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000216c1', '00000000-0000-0000-0000-0000000216a1', '00000000-0000-0000-0000-0000000216b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000216c2', '00000000-0000-0000-0000-0000000216a2', '00000000-0000-0000-0000-0000000216b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000216c1', '00000000-0000-0000-0000-0000000216a1', '00000000-0000-0000-0000-0000000216b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000216c2', '00000000-0000-0000-0000-0000000216a2', '00000000-0000-0000-0000-0000000216b2', null, 'R1');
-- Enlaces personales (dispositivo con nombre fijo, bloqueo por inactividad de 15 min).
select (app.canjear_enlace(app.crear_enlace_persona('00000000-0000-0000-0000-0000000216c1'),
                           '00000000-0000-0000-0000-0000000216d1', null, null)).id;
select (app.canjear_enlace(app.crear_enlace_persona('00000000-0000-0000-0000-0000000216c2'),
                           '00000000-0000-0000-0000-0000000216d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
  assert to_regprocedure('app.fn_estado_sesion()') is null, 'una sola firma (sin sobrecarga)';
end $$;

-- La sesión de B lleva 10 min sin uso; la de A, 10 min también.
select pg_temp.actividad_hace('00000000-0000-0000-0000-0000000216d1', interval '10 minutes');
select pg_temp.actividad_hace('00000000-0000-0000-0000-0000000216d2', interval '10 minutes');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000216d1');
do $$
declare r record;
begin
  -- Solo leer (precarga, lectura de estado): vigente y la actividad no se mueve.
  select * into r from app.fn_estado_sesion(false);
  assert r.estado = 'vigente' and r.nombre_fijo, r::text;
  assert r.personal_id = '00000000-0000-0000-0000-0000000216c1', 'su propia persona, no la de B';
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d1') = now() - interval '10 minutes';
  -- Por omisión (navegación o acción de la persona): marca, como antes.
  assert (select estado from app.fn_estado_sesion()) = 'vigente';
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d1') = now();
  -- La de B no se tocó.
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d2') = now() - interval '10 minutes';
end $$;

-- A pasa de 15 min sin uso: ni leer ni marcar la despiertan.
reset role;
select pg_temp.actividad_hace('00000000-0000-0000-0000-0000000216d1', interval '16 minutes');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000216d1');
do $$
begin
  assert (select estado from app.fn_estado_sesion(false)) = 'bloqueada';
  assert (select estado from app.fn_estado_sesion(true)) = 'bloqueada';
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d1') = now() - interval '16 minutes';
end $$;

-- B: su lectura es suya; no ve ni mueve nada de A.
select pg_temp.como('00000000-0000-0000-0000-0000000216d2');
do $$
declare r record;
begin
  select * into r from app.fn_estado_sesion(false);
  assert r.estado = 'vigente' and r.personal_id = '00000000-0000-0000-0000-0000000216c2', r::text;
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d1') = now() - interval '16 minutes';
  assert pg_temp.actividad('00000000-0000-0000-0000-0000000216d2') = now() - interval '10 minutes';
  assert (select count(*) from public.sesiones_dispositivo
           where servicio_id = '00000000-0000-0000-0000-0000000216b1') = 0, 'B no ve sesiones de A';
end $$;

rollback;
