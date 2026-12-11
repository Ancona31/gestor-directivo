-- Pruebas de 0812 (acceso, dirección del hospital para la hoja de códigos). Dos unidades: A (la
-- que se prueba) y B (la vecina: su jefe solo ve su propio código; nunca el de A).
-- · direccion_del_hospital: solo jefe o suplente; el código vigente de la unidad de la sesión (el
--   revocado no), el hospital y el servicio. Desde 0822 toda unidad tiene el suyo (al azar). Un
--   residente: 42501.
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
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000812' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-812-' || n, 'UTF8')) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 (cuenta f1), residente c1 con su teléfono d1; código vigente
--   «hgz-prueba-812-a» y uno revocado. B (a2/b2): jefe e2 (cuenta f2), código «hgz-prueba-812-b».
-- C (a3/b3): jefe e3 (cuenta f3), sin código.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 812'), (pg_temp.u('a2'), 'Hospital de prueba B 812'),
  (pg_temp.u('a3'), 'Hospital de prueba C 812');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a3'), 'Cirugía C', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo, creado_en, revocado_en) values
  (pg_temp.u('a1'), 'hgz-viejo-812', now() - interval '1 day', now() - interval '1 hour'),
  (pg_temp.u('a1'), 'hgz-prueba-812-a', now(), null),
  (pg_temp.u('a2'), 'hgz-prueba-812-b', now(), null);
insert into auth.users (id, is_anonymous) values
  (pg_temp.u('f1'), false), (pg_temp.u('f2'), false), (pg_temp.u('f3'), false), (pg_temp.u('d1'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a3'), pg_temp.u('b3'), 'jefe', 'Jefe Prueba C', pg_temp.u('f3'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c1'), crypt(repeat('a', 64), gen_salt('bf', 4)), 2, 1);
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel1'), 'Tel 1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('tel1'))).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.direccion_del_hospital()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.direccion_del_hospital()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.direccion_del_hospital()', 'EXECUTE');
end $$;

set local role authenticated;

-- ── 1. Sin jefatura: nada ──────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de('select * from app.direccion_del_hospital()') = '42501', 'el residente no';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select * from app.direccion_del_hospital()') = '42501', 'sin sesión no';
end $$;

-- ── 2. La jefa de A: su código vigente (no el revocado), su hospital y su servicio ─
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  assert (select count(*) from app.direccion_del_hospital()) = 1;
  select * into r from app.direccion_del_hospital();
  assert r.codigo = 'hgz-prueba-812-a', 'el vigente: ' || coalesce(r.codigo, 'nulo');
  assert r.hospital = 'Hospital de prueba A 812' and r.servicio = 'Cirugía A';
end $$;

-- ── 3. Vecina: solo lo suyo ────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  select * into r from app.direccion_del_hospital();
  assert r.codigo = 'hgz-prueba-812-b' and r.hospital = 'Hospital de prueba B 812';
end $$;

-- ── 4. Unidad sin código propio de la prueba: la suya, nacida al azar (0822) ───
select pg_temp.como(pg_temp.u('f3'));
do $$
declare
  r record;
begin
  select * into r from app.direccion_del_hospital();
  assert r.codigo ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', r.codigo;
  assert r.hospital = 'Hospital de prueba C 812' and r.servicio = 'Cirugía C';
end $$;
reset role;

rollback;
