-- Pruebas de 0813 (lecturas de la pantalla /colegiada del moderador). Dos unidades: A (anfitrión
-- Cirugía A, que estrena su jefa; otro servicio, Ortopedia A) y B (la vecina, con su anfitrión).
-- 1. Privilegios: solo authenticated; nunca anon ni service_role.
-- 2. app.candidatos_a_moderador: solo el moderador; desde 3 letras; jefes y médicos de base de SU
--    unidad (nunca residentes, la colegiada ni la vecina); fuera la jefa titular del anfitrión y
--    quien ya modera; el moderador sin cuenta al que se le quitó vuelve a salir; tope de búsquedas.
-- 3. app.hospital_de_la_colegiada: el código, el hospital y el anfitrión de SU unidad; la vecina
--    ve los suyos; quien no modera, 42501.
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
create or replace function pg_temp.cuenta(usuario uuid, sesion uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', sesion), true)
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000813' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-813-' || n, 'UTF8')) $$;
create or replace function pg_temp.nombres(texto text) returns text
language sql as $$ select coalesce(string_agg(nombre, ', ' order by nombre), '') from app.candidatos_a_moderador(texto) $$;
create or replace function pg_temp.dar_pin(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public, extensions as $$
  insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (persona, crypt(repeat('a', 64), gen_salt('bf', 4)), 2, 1)
  on conflict (personal_id) do nothing
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Cirugía A (b1, anfitrión): jefa e1 «Carla Jefa» (cuenta f1), residente c1 «Carmen
--   Residente», médico de base c2 «Carlos Base» (sin cuenta); Ortopedia A (b3): jefe e3 «Carlos
--   Ortopedista» (cuenta f3), médico de base c5 «Carolina Cinco» (cuenta f5).
-- B (a2): Cirugía B (b2, anfitrión): jefe e2 «Carlos Vecino» (cuenta f2), médico de base c8 «Carlos
--   Ocho».
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-813-a'), (pg_temp.u('a2'), 'hgz-prueba-813-b');
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 5) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Carla Jefa', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Carlos Ortopedista', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Carlos Vecino', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carmen Residente');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Carlos Base', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Carolina Cinco', pg_temp.u('f5')),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Carlos Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), '81300002'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '81300005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '81300008');
-- Teléfono del residente c1 (d1).
select pg_temp.dar_pin(pg_temp.u('c1'));
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
-- B: anfitrión sembrado por operador.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;

-- ── 1. Privilegios ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.candidatos_a_moderador(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.hospital_de_la_colegiada()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.candidatos_a_moderador(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.hospital_de_la_colegiada()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.candidatos_a_moderador(text)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.hospital_de_la_colegiada()', 'EXECUTE');
end $$;

set local role authenticated;
-- Sin colegiada en A todavía: nadie modera ni busca.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de('select * from app.candidatos_a_moderador(''carl'')') = '42501';
  assert pg_temp.error_de('select * from app.hospital_de_la_colegiada()') = '42501';
  assert app.fn_estrenar_colegiada() = pg_temp.u('b1');
end $$;

-- ── 2. Candidatos ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  assert pg_temp.nombres('ca') = '', 'menos de 3 letras: nadie';
  -- Jefes y médicos de base de A (con y sin cuenta), sin acentos ni mayúsculas; nunca el
  -- residente, la jefa titular del anfitrión (moderadora de fábrica) ni la vecina.
  assert pg_temp.nombres('CÁR') = 'Carlos Base, Carlos Ortopedista, Carolina Cinco', pg_temp.nombres('CÁR');
  assert pg_temp.nombres('carl') = 'Carlos Base, Carlos Ortopedista';
  assert pg_temp.nombres('ortop carl') = 'Carlos Ortopedista', 'nombre y apellido en cualquier orden';
  select * into r from app.candidatos_a_moderador('carolina');
  assert r.personal_id = pg_temp.u('c5') and r.servicio_id = pg_temp.u('b3') and r.servicio_nombre = 'Ortopedia A'
     and r.grupo = 'medico_base' and r.tiene_cuenta;
  select * into r from app.candidatos_a_moderador('carlos base');
  assert r.servicio_id = pg_temp.u('b1') and not r.tiene_cuenta;
  -- Con lo que devuelve se nombra; ya nombrada, no vuelve a salir.
  perform app.fn_nombrar_moderador(pg_temp.u('c5'), pg_temp.u('b3'));
  assert pg_temp.nombres('car') = 'Carlos Base, Carlos Ortopedista';
end $$;
-- El moderador sin cuenta en otro servicio: al quitarle la membresía vuelve a ser candidato.
do $$
declare
  v_id uuid := app.fn_alta_moderador('Carmela Moderadora');
begin
  assert pg_temp.nombres('carmela') = '', 'ya modera';
  perform app.fn_quitar_moderador((select k.id from app.moderadores_de_la_colegiada() k where k.personal_id = v_id));
  assert pg_temp.nombres('carmela') = 'Carmela Moderadora';
end $$;

-- Quien no modera: 42501 (el jefe de otro servicio, el residente en su teléfono).
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$ begin assert pg_temp.error_de('select * from app.candidatos_a_moderador(''carl'')') = '42501'; end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert pg_temp.error_de('select * from app.candidatos_a_moderador(''carl'')') = '42501'; end $$;

-- La vecina (B) solo ve a su gente.
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert pg_temp.nombres('carl') = 'Carlos Ocho', pg_temp.nombres('carl');
end $$;

-- Tope de búsquedas por moderador (60 cada 10 min).
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  for i in 1 .. 60 loop
    begin
      perform pg_temp.nombres('zzz');
    exception when sqlstate '54000' then
      null;
    end;
  end loop;
  assert pg_temp.error_de('select * from app.candidatos_a_moderador(''carl'')') = '54000';
  -- La vecina no se ve frenada por los intentos de A.
  perform pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
  assert pg_temp.nombres('carl') = 'Carlos Ocho';
end $$;

-- ── 3. Hospital y anfitrión ────────────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
declare
  r record;
begin
  -- La médica de Ortopedia A, ya moderadora: SU hospital y su anfitrión.
  select * into r from app.hospital_de_la_colegiada();
  assert r.codigo = 'hgz-prueba-813-a' and r.hospital = 'Hospital de prueba A' and r.anfitrion = 'Cirugía A';
  assert (select count(*) from app.hospital_de_la_colegiada()) = 1;
end $$;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  r record;
begin
  select * into r from app.hospital_de_la_colegiada();
  assert r.codigo = 'hgz-prueba-813-b' and r.hospital = 'Hospital de prueba B' and r.anfitrion = 'Cirugía B';
end $$;
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$ begin assert pg_temp.error_de('select * from app.hospital_de_la_colegiada()') = '42501'; end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert pg_temp.error_de('select * from app.hospital_de_la_colegiada()') = '42501'; end $$;

rollback;
