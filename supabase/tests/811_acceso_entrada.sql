-- Pruebas de 0811 (acceso, entrada en equipo nuevo). Dos unidades: A (la que se prueba) y B (la
-- vecina: su código da su nombre, nunca el de A, y sus sesiones no ven nada de A).
-- · hospital_de_codigo: solo service_role; el nombre de la unidad del código; código inválido,
--   revocado o inexistente: nulo.
-- · fn_estado_sesion: por_persona, recordado y tiene_pin_6; tiene_passkey de una sesión que entró
--   con huella (passkey de su persona); una sesión de enlace sigue como antes.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000811' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-811-' || n, 'UTF8')) $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
-- Sesión por persona como la deja el servidor tras un boleto (origen y equipo del boleto).
create or replace function pg_temp.equipo(persona uuid, usuario uuid, origen text, nombre text,
                                          recordar boolean default true) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select (app.canjear_boleto(app.emitir_boleto(persona, origen, pg_temp.eq(nombre), nombre, null,
                                               (select k.id from privado.codigos_acceso k
                                                 where origen = 'codigo' and k.personal_id = persona)),
                             usuario, recordar, pg_temp.eq(nombre))).id
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1, «hgz-prueba-811-a»): residentes c1 (PIN 6), c2 (sin PIN), c3 (solo PIN de 4).
-- B (a2/b2, «hgz-prueba-811-b»): residente c8 (PIN 6). Código revocado de A: «hgz-viejo-811».
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 811'), (pg_temp.u('a2'), 'Hospital de prueba B 811');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo, revocado_en) values
  (pg_temp.u('a1'), 'hgz-prueba-811-a', null), (pg_temp.u('a2'), 'hgz-prueba-811-b', null),
  (pg_temp.u('a1'), 'hgz-viejo-811', now());
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(repeat('a', 64), gen_salt('bf', 4)), 2, 1 from unnest(array[pg_temp.u('c1'), pg_temp.u('c8')]) x;
insert into privado.pines (personal_id, hash) values (pg_temp.u('c3'), crypt('4321', gen_salt('bf', 4)));
-- Passkey de c1 (registrada en otro equipo) para la entrada con huella.
insert into privado.credenciales_webauthn (id, personal_id, llave_publica, contador)
  values ('credencial-811-c1', pg_temp.u('c1'), '\x01', 0);
-- Códigos de alta de c2 y c3 (su primer ingreso).
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  select pg_temp.u('a1'), pg_temp.u('b1'), x, 'alta', sha256(convert_to(x::text, 'UTF8')), pg_temp.u('c1'),
         now() + interval '7 days'
    from unnest(array[pg_temp.u('c2'), pg_temp.u('c3')]) x;
select pg_temp.equipo(pg_temp.u('c1'), pg_temp.u('d1'), 'pin', 'tel1');
select pg_temp.equipo(pg_temp.u('c1'), pg_temp.u('d2'), 'passkey', 'mac1');
select pg_temp.equipo(pg_temp.u('c1'), pg_temp.u('d3'), 'pin', 'pc1');
select pg_temp.equipo(pg_temp.u('c2'), pg_temp.u('d4'), 'codigo', 'tel2');
select pg_temp.equipo(pg_temp.u('c3'), pg_temp.u('d5'), 'codigo', 'tel3');
select pg_temp.equipo(pg_temp.u('c8'), pg_temp.u('d8'), 'pin', 'vecina');
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('service_role', 'app.hospital_de_codigo(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.hospital_de_codigo(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.hospital_de_codigo(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_estado_sesion(boolean)', 'EXECUTE');
end $$;

-- ── 1. Nombre del hospital: solo del código ────────────────────────────────────
set local role service_role;
do $$
begin
  assert app.hospital_de_codigo('hgz-prueba-811-a') = 'Hospital de prueba A 811';
  assert app.hospital_de_codigo('  HGZ-Prueba-811-B ') = 'Hospital de prueba B 811', 'sin mayúsculas ni espacios';
  assert app.hospital_de_codigo('hgz-viejo-811') is null, 'revocado';
  assert app.hospital_de_codigo('no-existe-811') is null;
  assert app.hospital_de_codigo(pg_temp.u('a1')::text) is null, 'un id de unidad no es un código';
  assert app.hospital_de_codigo(null) is null and app.hospital_de_codigo('') is null;
end $$;
reset role;

-- ── 2. Estado de la sesión ─────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r record;
begin
  -- c1 en su teléfono (PIN, recordado): por persona, PIN de 6, sin passkey registrada ahí.
  perform pg_temp.como(pg_temp.u('d1'));
  select * into r from app.fn_estado_sesion(false);
  assert r.estado = 'vigente' and r.por_persona and r.recordado and r.tiene_pin and r.tiene_pin_6
     and not r.tiene_passkey and r.personal_id = pg_temp.u('c1');
  -- c1 en la Mac a la que entró con su huella: la passkey de su persona cuenta.
  perform pg_temp.como(pg_temp.u('d2'));
  select * into r from app.fn_estado_sesion(false);
  assert r.por_persona and r.recordado and r.tiene_passkey, 'entró con huella';
  -- Tercer equipo de c1: «solo esta vez».
  perform pg_temp.como(pg_temp.u('d3'));
  select * into r from app.fn_estado_sesion(false);
  assert r.por_persona and not r.recordado and not r.tiene_passkey;
  -- c2 entró con su código de alta y aún no crea su PIN.
  perform pg_temp.como(pg_temp.u('d4'));
  select * into r from app.fn_estado_sesion(false);
  assert r.por_persona and not r.tiene_pin and not r.tiene_pin_6;
  -- c3 solo tiene el PIN de 4: tiene_pin sí, tiene_pin_6 no.
  perform pg_temp.como(pg_temp.u('d5'));
  select * into r from app.fn_estado_sesion(false);
  assert r.tiene_pin and not r.tiene_pin_6;
  -- La vecina ve solo lo suyo.
  perform pg_temp.como(pg_temp.u('d8'));
  select * into r from app.fn_estado_sesion(false);
  assert r.personal_id = pg_temp.u('c8') and r.personal_nombre = 'Ana Vecina' and r.tiene_pin_6;
  -- Sin sesión: nada.
  perform pg_temp.como(pg_temp.u('d9'));
  assert not exists (select from app.fn_estado_sesion(false));
end $$;
reset role;

-- Una passkey revocada ya no cuenta; un PIN apagado tampoco.
update privado.credenciales_webauthn set revocada_en = now() where id = 'credencial-811-c1';
update privado.pines set apagado_en = now() where personal_id = pg_temp.u('c1');
set local role authenticated;
do $$
declare
  r record;
begin
  perform pg_temp.como(pg_temp.u('d2'));
  select * into r from app.fn_estado_sesion(false);
  assert not r.tiene_passkey and not r.tiene_pin and not r.tiene_pin_6;
  -- La vecina no se entera de nada de A.
  perform pg_temp.como(pg_temp.u('d8'));
  select * into r from app.fn_estado_sesion(false);
  assert r.tiene_pin_6, 'el PIN de B sigue';
end $$;
reset role;

rollback;
