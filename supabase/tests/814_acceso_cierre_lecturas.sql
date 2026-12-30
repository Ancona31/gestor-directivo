-- Pruebas de 0814 (acceso: «Venció el 5 dic» en Jefatura › Accesos). Dos unidades: A (la que se
-- prueba) y B (la vecina, con su propio código vencido que A nunca ve).
-- · accesos_del_servicio().codigo_vencio_en: la fecha en que venció el código de alta más reciente
--   de quien aún no crea su PIN (estado 'codigo_vencido'); nula en cualquier otro estado.
-- · Un código nuevo vigente quita el vencido; el PIN de 6 también.
-- (La columna gemela de personas_de_la_colegiada se prueba en 810.)
-- · mis_equipos().maximo: el parámetro dispositivos_por_persona del servicio de la sesión (2 de
--   fábrica); el de la unidad vecina no cuenta.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-814-' || n, 'UTF8')) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000814' || n)::uuid $$;

-- A (a1/b1): jefa e1 (cuenta f1); c1 residente con código vencido hace 5 días; c2 médico de base
--   con código vencido; c3 con código vigente; c4 con PIN
--   de 6 y un código viejo vencido (activo: sin fecha).
-- B (a2/b2): jefe e2 (cuenta f2); c8 con código vencido.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false),
  (pg_temp.u('d4'), true), (pg_temp.u('d8'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Dora Cuatro'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1'
    from public.personal p where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Bruno Dos');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), '81400002');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c4'), crypt(repeat('a', 64), gen_salt('bf', 4)), 2, 1);
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, creado_en, vence_en)
values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'alta', sha256('c1'), pg_temp.u('e1'),
   now() - interval '12 days', now() - interval '5 days'),

  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c2'), 'alta', sha256('c2'), pg_temp.u('e1'),
   now() - interval '9 days', now() - interval '2 days'),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c3'), 'alta', sha256('c3'), pg_temp.u('e1'),
   now(), now() + interval '7 days'),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), 'alta', sha256('c4'), pg_temp.u('e1'),
   now() - interval '9 days', now() - interval '2 days'),
  (pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('c8'), 'alta', sha256('c8'), pg_temp.u('e2'),
   now() - interval '9 days', now() - interval '1 day');
-- Teléfonos recordados de c4 (A) y c8 (B).
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('tel4'), 'Tel 4', null),
                           pg_temp.u('d4'), true, pg_temp.eq('tel4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('tel8'), 'Tel 8', null),
                           pg_temp.u('d8'), true, pg_temp.eq('tel8'))).id;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert has_function_privilege('authenticated', 'app.accesos_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.accesos_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.accesos_del_servicio()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.personas_de_la_colegiada()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.mis_equipos()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.mis_equipos()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.personas_de_la_colegiada()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  assert (select array_agg(personal_id order by nombre) from app.accesos_del_servicio())
       = array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c4')], 'sin la vecina';
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c1');
  assert r.estado = 'codigo_vencido' and r.codigo_vencio_en = now() - interval '5 days' and r.codigo_tipo is null, r::text;
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c2');
  assert r.estado = 'codigo_vencido' and r.codigo_vencio_en = now() - interval '2 days', 'médico de base';
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c3');
  assert r.estado = 'falta_pin' and r.codigo_vencio_en is null and r.codigo_vence_en = now() + interval '7 days';
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c4');
  assert r.estado <> 'codigo_vencido' and r.codigo_vencio_en is null, 'con PIN de 6: sin fecha de vencido';
end $$;

-- Un código nuevo vigente reemplaza al vencido (el vencido se anula, como app.guardar_codigo):
-- ya no hay fecha de vencido.
reset role;
update privado.codigos_acceso set anulado_en = now() where personal_id = pg_temp.u('c1');
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, creado_en, vence_en)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'alta', sha256('c1-nuevo'), pg_temp.u('e1'),
        now(), now() + interval '7 days');
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c1');
  assert r.estado = 'falta_pin' and r.codigo_vencio_en is null, r::text;
end $$;

-- El jefe de B: solo lo suyo, con su propia fecha.
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  assert (select array_agg(personal_id) from app.accesos_del_servicio()) = array[pg_temp.u('c8')];
  select * into r from app.accesos_del_servicio();
  assert r.estado = 'codigo_vencido' and r.codigo_vencio_en = now() - interval '1 day';
end $$;
reset role;

-- Mis equipos: el tope del servicio de la sesión.
set local role authenticated;
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert (select array_agg(maximo) from app.mis_equipos()) = array[2], 'de fábrica, 2';
end $$;
reset role;
update public.configuracion_servicio set banderas = banderas || '{"dispositivos_por_persona": 3}'
 where servicio_id = pg_temp.u('b1');
update public.configuracion_servicio set banderas = banderas || '{"dispositivos_por_persona": 1}'
 where servicio_id = pg_temp.u('b2');
set local role authenticated;
do $$
begin
  assert (select array_agg(maximo) from app.mis_equipos()) = array[3], 'el de su servicio';
end $$;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert (select array_agg(maximo) from app.mis_equipos()) = array[1], 'la vecina, el suyo';
end $$;
-- La jefa (cuenta, sin teléfono personal) no tiene equipos: nada.
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert not exists (select from app.mis_equipos());
end $$;
reset role;

rollback;
