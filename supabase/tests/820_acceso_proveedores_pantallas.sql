-- Pruebas de 0820 (acceso: pantallas de Proveedores en Jefatura). Dos unidades: A (Ortopedia A, la
-- que se prueba, y Cirugía A, otro servicio del mismo hospital) y B (la vecina, con su propio
-- proveedor con equipo abierto).
-- 1. app.nombres_de_proveedores_con_equipo(): el jefe y el suplente de Ortopedia A ven el nombre y
--    la empresa de SUS proveedores con equipo abierto (no los que no tienen ni los de equipo cerrado);
--    nunca los de Cirugía A ni los de la unidad vecina. Un médico de base, un residente, la
--    moderadora de la colegiada y el propio proveedor reciben 42501.
-- 2. app.proveedores_del_servicio(): estado 'codigo_anulado' tras el quinto fallo, como el personal;
--    la jefatura vecina no ve a nadie de A.
begin;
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid, sesion uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', sesion), true)
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000820' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-820-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-820', 'sha256') $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1), médico de base c5 (cuenta f5, suplente hoy),
--   médico de base c4 (cuenta f4), residente c1 (teléfono d1). Proveedores: p1 «Lic. Pablo Demo»
--   (equipo d2 abierto), p2 «Ing. Rita Demo» (sin equipo), p3 «Saúl Cerrado» (equipo d3 cerrado).
--   Cirugía A (b3, anfitrión de la colegiada): jefe e3 (cuenta f3), moderadora c6 (cuenta f6), su
--   proveedor p4 «Pedro Cirugía» (equipo d4).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), proveedor p5 «Lic. Pablo Demo» (equipo d5).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-820-a'), (pg_temp.u('a2'), 'hgz-prueba-820-b');
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 6) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Carlos Cinco', pg_temp.u('f5')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moni Seis', pg_temp.u('f6'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '82000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '82000005'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), '82000006');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), app.hoy_del_servicio(pg_temp.u('b1')),
   app.hoy_del_servicio(pg_temp.u('b1')) + 1);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b3'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c6'), pg_temp.u('b3'));
-- Proveedores (como los deja el alta en bloque: su fila y su empresa).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Lic. Pablo Demo'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Ing. Rita Demo'),
  (pg_temp.u('73'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Saúl Cerrado'),
  (pg_temp.u('74'), pg_temp.u('a1'), pg_temp.u('b3'), 'proveedor', 'Pedro Cirugía'),
  (pg_temp.u('75'), pg_temp.u('a2'), pg_temp.u('b2'), 'proveedor', 'Lic. Pablo Demo');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select id, unidad_id, servicio_id,
         case when servicio_id = pg_temp.u('b1') then 'Osteosíntesis Demo, S.A.' else 'Otra Empresa' end
    from public.personal where tipo = 'proveedor' and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
-- Sus equipos: d1 (residente), d2 (p1), d3 (p3, luego cerrado), d4 (p4), d5 (p5 de B).
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('71'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('73'), 'pin', pg_temp.eq('p3'), 'Tel p3', null), pg_temp.u('d3'), true, pg_temp.eq('p3'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('74'), 'pin', pg_temp.eq('p4'), 'Tel p4', null), pg_temp.u('d4'), true, pg_temp.eq('p4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('75'), 'pin', pg_temp.eq('p5'), 'Tel p5', null), pg_temp.u('d5'), true, pg_temp.eq('p5'))).id;
update public.sesiones_dispositivo set revocada_en = now() where personal_declarado_id = pg_temp.u('73');
-- Rita: su código de alta se anuló por fallos (el quinto intento).
insert into privado.codigos_acceso (personal_id, unidad_id, servicio_id, tipo, huella, vence_en, anulado_en,
                                    anulado_motivo, creado_por)
  values (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), 'alta', pg_temp.h('4829'), now() + interval '7 days',
          now(), 'fallos', pg_temp.u('e1'));
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.nombres_de_proveedores_con_equipo()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.nombres_de_proveedores_con_equipo()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.nombres_de_proveedores_con_equipo()', 'EXECUTE');
  assert (select prosecdef and provolatile = 's' from pg_proc
           where oid = 'app.nombres_de_proveedores_con_equipo()'::regprocedure);
end $$;

set local role authenticated;

-- ── 1. Quién lee los nombres ───────────────────────────────────────────────────────────────────
-- La jefa de Ortopedia A: solo Pablo (con equipo abierto); ni Rita (sin equipo), ni Saúl (cerrado),
-- ni Pedro (Cirugía A), ni el Pablo de la unidad vecina.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
begin
  assert (select count(*) from app.nombres_de_proveedores_con_equipo()) = 1;
  select * into r from app.nombres_de_proveedores_con_equipo();
  assert r.personal_id = pg_temp.u('71') and r.nombre = 'Lic. Pablo Demo'
     and r.empresa_nombre = 'Osteosíntesis Demo, S.A.', r::text;
  -- La RLS de personal sigue sin dejarle leer al proveedor directamente (por eso la función).
  assert not exists (select from public.personal where id = pg_temp.u('71'));
  -- Pero su sesión sí (Jefatura › Dispositivos).
  assert exists (select from public.sesiones_dispositivo where personal_declarado_id = pg_temp.u('71'));
  -- Rita: «Código anulado» como el personal; Pablo y Saúl, «Falta crear PIN».
  assert (select estado from app.proveedores_del_servicio() where personal_id = pg_temp.u('72')) = 'codigo_anulado';
  assert (select estado from app.proveedores_del_servicio() where personal_id = pg_temp.u('71')) = 'falta_pin';
  assert (select count(*) from app.proveedores_del_servicio()) = 3, 'solo los de su servicio';
end $$;
-- El suplente de Ortopedia A: lo mismo.
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert (select array_agg(personal_id) from app.nombres_de_proveedores_con_equipo()) = array[pg_temp.u('71')];
end $$;
-- El jefe de Cirugía A: solo el suyo.
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
begin
  assert (select array_agg(personal_id) from app.nombres_de_proveedores_con_equipo()) = array[pg_temp.u('74')];
end $$;
-- La jefatura vecina (B): solo el suyo; nada de A, aunque se llame igual.
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert (select array_agg(personal_id) from app.nombres_de_proveedores_con_equipo()) = array[pg_temp.u('75')];
  assert not exists (select from app.proveedores_del_servicio() where personal_id in
                       (pg_temp.u('71'), pg_temp.u('72'), pg_temp.u('73'), pg_temp.u('74')));
  assert not exists (select from public.sesiones_dispositivo where personal_declarado_id = pg_temp.u('71'));
end $$;
-- Médico de base sin jefatura, moderadora de la colegiada, residente y el propio proveedor: 42501.
select pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
do $$ begin
  assert pg_temp.error_de('select * from app.nombres_de_proveedores_con_equipo()') = '42501', 'médico de base';
end $$;
select pg_temp.cuenta(pg_temp.u('f6'), pg_temp.u('96'));
do $$ begin
  assert pg_temp.error_de('select * from app.nombres_de_proveedores_con_equipo()') = '42501', 'moderadora';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin
  assert pg_temp.error_de('select * from app.nombres_de_proveedores_con_equipo()') = '42501', 'residente';
end $$;
select pg_temp.como(pg_temp.u('d2'));
do $$ begin
  assert pg_temp.error_de('select * from app.nombres_de_proveedores_con_equipo()') = '42501', 'proveedor';
  assert pg_temp.error_de('select * from app.proveedores_del_servicio()') = '42501', 'proveedor';
end $$;
-- Sin sesión: 42501.
select pg_temp.como(null);
do $$ begin
  assert pg_temp.error_de('select * from app.nombres_de_proveedores_con_equipo()') = '42501', 'sin sesión';
end $$;
reset role;

rollback;
