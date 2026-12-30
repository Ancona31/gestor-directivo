-- Pruebas de 1101 (Acceso: registro con enlace, segunda entrega: la colegiada). Dos unidades:
-- A (anfitrión b1 de la colegiada, jefe f1 = moderador de fábrica; otro servicio b3, jefe f4, cuyo
-- enlace se usa) y B (anfitrión b2, jefe f2 = su moderador). Una tercera, C, sin colegiada.
-- · La lista cerrada sale del enlace (solo con colegiada, solo los servicios de su hospital).
-- · Médico en un servicio que solo asiste: 22023. Servicio de otra unidad: 22023.
-- · Lo ve la jefatura del enlace y el moderador de la unidad; vale lo que haga el primero.
-- · Autorizar crea a la persona en el anfitrión, en la colegiada, con su ficha de Quirófano y su PIN.
-- · El moderador de B no ve ni toca nada de A; sin sesión, nada.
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
language sql as $$ select ('00000000-0000-0000-0000-0000001101' || n)::uuid $$;
create or replace function pg_temp.equipo(n integer) returns bytea
language sql as $$ select sha256(convert_to('equipo-1101-' || n, 'UTF8')) $$;
create or replace function pg_temp.prehash(n integer) returns text
language sql as $$ select encode(sha256(convert_to('pin-1101-' || n, 'UTF8')), 'hex') $$;
create or replace function pg_temp.invitacion(servicio uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select codigo from privado.invitaciones_registro where servicio_id = servicio and revocado_en is null
$$;
create or replace function pg_temp.sol(sid uuid) returns privado.solicitudes_acceso
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.solicitudes_acceso where id = sid
$$;
create or replace function pg_temp.pedir(codigo text, sid uuid, nombre text, categoria text,
                                          servicio_hospital uuid, n integer) returns text
language sql as $$
  select app.fn_registrar_solicitud(codigo, sid, nombre, categoria, null, false, pg_temp.prehash(n),
                                    pg_temp.equipo(n), servicio_hospital, case categoria when 'medico_base' then (11010000 + n)::text end)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital A 1101'), (pg_temp.u('a2'), 'Hospital B 1101'), (pg_temp.u('a3'), 'Hospital C 1101');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b4'), pg_temp.u('a3'), 'Ortopedia C', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'), pg_temp.u('b4'));
insert into auth.users (id, is_anonymous) values
  (pg_temp.u('f1'), false), (pg_temp.u('f2'), false), (pg_temp.u('f4'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f4')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
-- Servicios del hospital (catálogo de Quirófano; aquí se siembran a mano, solo en la prueba).
insert into public.servicios_hospital (id, unidad_id, servicio_id, nombre, abreviatura, color, opera) values
  (pg_temp.u('d1'), pg_temp.u('a1'), pg_temp.u('b1'), 'Anestesiología Prueba', 'ZAN', 1, true),
  (pg_temp.u('d2'), pg_temp.u('a1'), pg_temp.u('b1'), 'CEyE Prueba', 'ZCE', 2, false),
  (pg_temp.u('d3'), pg_temp.u('a2'), pg_temp.u('b2'), 'Urología Vecina', 'ZUR', 3, true);
grant execute on all functions in schema pg_temp to public;
create temp table codigos on commit drop as
  select pg_temp.invitacion(pg_temp.u('b3')) as a, pg_temp.invitacion(pg_temp.u('b2')) as b,
         pg_temp.invitacion(pg_temp.u('b4')) as c;
grant select on codigos to public;

-- ── 1. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert has_function_privilege('service_role', 'app.servicios_de_registro(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.servicios_de_registro(text)', 'EXECUTE');
  foreach f in array array['app.solicitudes_de_mi_colegiada()', 'app.fn_autorizar_solicitudes_colegiada(uuid[], jsonb)',
                           'app.fn_rechazar_solicitudes_colegiada(uuid[], jsonb)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.renglones_de_solicitudes(uuid, uuid, boolean)',
                           'app.dar_alta_solicitud(privado.solicitudes_acceso, uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
end $$;

-- ── 2. El formulario: la lista cerrada y las categorías nuevas ─────────────────
set local role service_role;
do $$
declare
  a text := (select a from codigos);
  b text := (select b from codigos);
  c text := (select c from codigos);
begin
  -- La lista del enlace de A: sus servicios del hospital (no los de B); C no tiene colegiada.
  assert (select count(*) from app.servicios_de_registro(a)
           where id in (pg_temp.u('d1'), pg_temp.u('d2'))) = 2;
  assert not exists (select from app.servicios_de_registro(a) where id = pg_temp.u('d3'));
  assert (select opera from app.servicios_de_registro(a) where id = pg_temp.u('d2')) = false;
  assert not exists (select from app.servicios_de_registro(c)), 'sin colegiada, sin lista';
  assert not exists (select from app.servicios_de_registro('zzzz-zzzz-zzzz'));
  -- Médico de Anestesiología y asistente de CEyE, por el enlace de Cirugía A.
  assert pg_temp.pedir(a, pg_temp.u('51'), 'Andrea Poot Chan', 'colegiada_medico', pg_temp.u('d1'), 1) = 'recibida';
  assert pg_temp.pedir(a, pg_temp.u('52'), 'Rosa Canul May', 'colegiada_asistente', pg_temp.u('d2'), 2) = 'recibida';
  assert pg_temp.pedir(a, pg_temp.u('53'), 'Pedro Pech Uc', 'colegiada_asistente', pg_temp.u('d1'), 3) = 'recibida';
  -- Médico en un servicio que solo asiste, servicio de otra unidad, sin servicio, o sin colegiada.
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, 9)', a, pg_temp.u('59'), 'Médico Mal', 'colegiada_medico', pg_temp.u('d2'))) = '22023';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, 9)', a, pg_temp.u('59'), 'Médico Mal', 'colegiada_medico', pg_temp.u('d3'))) = '22023';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, null, 9)', a, pg_temp.u('59'), 'Médico Mal', 'colegiada_medico')) = '22023';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, null, 9)', c, pg_temp.u('59'), 'Médico Mal', 'colegiada_asistente')) = '22023';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, 9)', a, pg_temp.u('59'), 'Base Mal', 'medico_base', pg_temp.u('d1'))) = '22023';
  -- B, con su colegiada.
  assert pg_temp.pedir(b, pg_temp.u('61'), 'Bruno Vecino', 'colegiada_medico', pg_temp.u('d3'), 20) = 'recibida';
end $$;
reset role;
do $$ begin
  assert (pg_temp.sol(pg_temp.u('51'))).servicio_id = pg_temp.u('b3'), 'del servicio del enlace';
  assert (pg_temp.sol(pg_temp.u('51'))).servicio_hospital_id = pg_temp.u('d1');
  assert (pg_temp.sol(pg_temp.u('61'))).unidad_id = pg_temp.u('a2');
end $$;

-- ── 3. Quién las ve ─────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$ begin
  assert pg_temp.error_de('select * from app.solicitudes_de_mi_colegiada()') = '42501', 'sin sesión';
  assert pg_temp.error_de(format('select app.fn_autorizar_solicitudes_colegiada(array[%L]::uuid[])', pg_temp.u('51'))) = '42501';
end $$;
-- La jefa del servicio del enlace (no modera): las ve en su bandeja, con el servicio del hospital.
select pg_temp.como(pg_temp.u('f4'));
do $$ begin
  assert (select count(*) from app.solicitudes_de_mi_servicio()) = 3;
  assert (select servicio_hospital from app.solicitudes_de_mi_servicio() where id = pg_temp.u('52')) = 'CEyE Prueba';
  assert pg_temp.error_de('select * from app.solicitudes_de_mi_colegiada()') = '42501', 'no modera';
end $$;
-- El moderador de A (jefe del anfitrión): las de la colegiada de su unidad, no las de B.
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  assert (select count(*) from app.solicitudes_de_mi_colegiada()) = 3;
  assert not exists (select from app.solicitudes_de_mi_colegiada() where id = pg_temp.u('61'));
  assert (select count(*) from app.solicitudes_de_mi_servicio()) = 0, 'su propio servicio no recibió ninguna';
end $$;
-- El moderador de B no ve ni toca nada de A.
select pg_temp.como(pg_temp.u('f2'));
do $$ begin
  assert (select count(*) from app.solicitudes_de_mi_colegiada()) = 1;
  assert app.fn_autorizar_solicitudes_colegiada(array[pg_temp.u('51')]) = 0;
  assert app.fn_rechazar_solicitudes_colegiada(array[pg_temp.u('52')]) = 0;
end $$;

-- ── 4. Autorizar: el moderador primero; la jefa después se salta ───────────────
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  assert app.fn_autorizar_solicitudes_colegiada(array[pg_temp.u('51')]) = 1;
  assert app.fn_rechazar_solicitudes_colegiada(array[pg_temp.u('53')]) = 1;
end $$;
select pg_temp.como(pg_temp.u('f4'));
do $$ begin
  assert app.fn_autorizar_solicitudes(array[pg_temp.u('51')]) = 0, 'vale lo que hizo el primero';
  assert app.fn_rechazar_solicitudes(array[pg_temp.u('51')]) = 0;
  -- La jefa autoriza a la asistente.
  assert app.fn_autorizar_solicitudes(array[pg_temp.u('52')]) = 1;
  assert (select count(*) from app.solicitudes_de_mi_servicio() where estado = 'pendiente') = 0;
end $$;
reset role;
do $$
declare
  p public.personal;
  f public.colegiada_personas;
begin
  select * into p from public.personal where id = pg_temp.u('51');
  assert p.tipo = 'colegiada_medico' and p.servicio_id = pg_temp.u('b1') and p.unidad_id = pg_temp.u('a1'),
         'en el anfitrión de la colegiada';
  assert exists (select from public.colegiada_miembros c where c.personal_id = p.id and c.servicio_id = pg_temp.u('b1')
                   and c.servicio_origen_nombre = 'Anestesiología Prueba');
  select * into f from public.colegiada_personas where personal_id = p.id and unidad_id = pg_temp.u('a1');
  assert f.servicio_hospital_id = pg_temp.u('d1'), 'su ficha de Quirófano';
  assert (select tipo from public.personal where id = pg_temp.u('52')) = 'colegiada_asistente';
  assert exists (select from public.colegiada_personas where personal_id = pg_temp.u('52'));
  -- Su PIN, el que creó al pedir acceso, ya sirve; la no autorizada no tiene persona ni PIN.
  assert app.comprobar_pin(pg_temp.u('51'), 'otros', pg_temp.prehash(1)) = 'ok';
  assert (pg_temp.sol(pg_temp.u('53'))).estado = 'rechazada' and (pg_temp.sol(pg_temp.u('53'))).pin_hash is null;
  assert not exists (select from public.personal where id = pg_temp.u('53'));
  assert (pg_temp.sol(pg_temp.u('51'))).resuelta_por = pg_temp.u('e1');
  assert (pg_temp.sol(pg_temp.u('61'))).estado = 'pendiente', 'la de B sigue igual';
  -- Es de la colegiada: entra por la dirección del hospital como cualquiera.
  assert app.persona_de_entrada(pg_temp.u('51'), pg_temp.u('a1'));
end $$;
-- En su teléfono: autorizada, con la persona (en el anfitrión) y «Colegiada · …».
set local role service_role;
do $$ begin
  assert (select persona from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(1))) = pg_temp.u('51');
  assert (select persona_detalle from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(1)))
         = 'Colegiada · Anestesiología Prueba';
end $$;
reset role;

-- ── 5. Sin colegiada al autorizar: mensaje claro ───────────────────────────────
do $$ begin
  delete from privado.colegiada_anfitrion where unidad_id = pg_temp.u('a2');
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('f2'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_autorizar_solicitudes(array[%L]::uuid[])', pg_temp.u('61'))) = 'P0002';
end $$;
reset role;

rollback;
