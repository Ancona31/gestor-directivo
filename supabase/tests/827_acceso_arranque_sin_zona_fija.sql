-- Pruebas de 0827 (Acceso: arranque y recuperación del jefe sin zona fija ni «limit 1»). Dos
-- unidades: A (la que instala app.primer_arranque, zona de fábrica) y B (otra, en America/Tijuana,
-- con su jefe titular): recuperar al jefe de B no toca a A y su aviso sale con la hora de B.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000827' || n)::uuid $$;

-- ── 1. Primer arranque: zona de fábrica, con su dirección ──────────────────────
insert into auth.users (id, is_anonymous, email) values
  (pg_temp.u('f1'), false, 'jefa-a-827@ejemplo.test'), (pg_temp.u('f2'), false, 'jefe-b-827@ejemplo.test');
do $$
declare
  persona uuid;
  u public.unidades;
begin
  assert not app.hay_cuenta_ligada(), 'la base de pruebas empieza sin cuentas ligadas';
  persona := app.primer_arranque('Hospital de prueba A 827', 'Cirugía A', 'cirugia-827', 'Jefa Prueba A',
                                 pg_temp.u('f1'));
  select x.* into u from public.unidades x join public.personal p on p.unidad_id = x.id where p.id = persona;
  assert u.zona_horaria = app.zona_horaria_de_fabrica(), u.zona_horaria;
  assert exists (select from privado.codigos_hospital c where c.unidad_id = u.id and c.revocado_en is null),
    'nace con su dirección';
end $$;

-- ── 2. B, en otra zona, con su jefe titular ────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a2'), 'Hospital de prueba B 827', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));

-- ── 3. Recuperar al jefe de B ──────────────────────────────────────────────────
do $$
declare
  hora_b text := to_char(now() at time zone 'America/Tijuana', 'DD/MM/YYYY HH24:MI');
begin
  assert app.recuperar_jefe(sha256('codigo-827'), 'JEFE-B-827@ejemplo.test') = pg_temp.u('f2');
  assert (select cuerpo like 'El ' || hora_b || '%' from public.notificaciones
           where tipo = 'recuperacion_jefe' and servicio_id = pg_temp.u('b2')), 'con la hora de B';
  assert not exists (select from public.notificaciones n join public.servicios s on s.id = n.servicio_id
                      where n.tipo = 'recuperacion_jefe' and s.unidad_id <> pg_temp.u('a2')), 'A no recibe nada';
  assert (select personal_id from privado.recuperaciones_usadas where codigo_hash = sha256('codigo-827'))
         = pg_temp.u('e2');
end $$;
-- Un correo que no es de un jefe titular, o un código ya usado: lo mismo (42501).
do $$
begin
  begin
    perform app.recuperar_jefe(sha256('codigo-827-b'), 'nadie@ejemplo.test');
    raise exception 'debió fallar';
  exception when insufficient_privilege then null;
  end;
  begin
    perform app.recuperar_jefe(sha256('codigo-827'), 'jefa-a-827@ejemplo.test');
    raise exception 'debió fallar';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
