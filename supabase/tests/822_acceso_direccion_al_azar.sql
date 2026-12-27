-- Pruebas de 0822 (Acceso: la dirección del hospital nace sola, al azar, y se puede cambiar). Dos
-- unidades: A (la que se prueba; con dos servicios) y B (la vecina: su dirección no cambia y no
-- recibe nada de A).
-- · Toda unidad nueva nace con un código vigente al azar (12 símbolos sin ambiguos, en 3 grupos),
--   distinto en cada unidad, que cumple el check de la tabla. 200 códigos al azar: todos distintos
--   y del alfabeto.
-- · Nunca sin dirección: revocar o borrar la última sin crear otra falla al terminar la operación.
-- · fn_cambiar_direccion_hospital: solo el jefe titular (ni el suplente, ni el residente, ni una
--   sesión sin cuenta); revoca la vigente y crea otra; la anterior ya no lleva a la unidad; evento
--   en cada servicio de la unidad y aviso a la jefatura del OTRO servicio; nada en B.
-- · Enfriamiento: un cambio por unidad cada 24 h (también desde otro servicio del hospital); la
--   siembra de 0822 no cuenta como cambio.
-- · Privilegios: solo authenticated ejecuta fn_cambiar_direccion_hospital; las internas, nadie.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000822' || n)::uuid $$;
create or replace function pg_temp.vigente(unidad uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select codigo from privado.codigos_hospital where unidad_id = unidad and revocado_en is null
$$;
create or replace function pg_temp.codigos(unidad uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.codigos_hospital where unidad_id = unidad
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e where e.servicio_id = servicio and e.tipo = eventos.tipo
$$;
create or replace function pg_temp.avisos(servicio uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.servicio_id = servicio and n.tipo = 'direccion_cambiada'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1): Cirugía A (b1; jefa e1, cuenta f1; suplente e3, cuenta f3; residente c1 con su teléfono
--   d1) y Ortopedia A (b3; jefe e4, cuenta f4). B (a2): Cirugía B (b2; jefe e2, cuenta f2).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 822'), (pg_temp.u('a2'), 'Hospital de prueba B 822');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) values
  (pg_temp.u('f1'), false), (pg_temp.u('f2'), false), (pg_temp.u('f3'), false), (pg_temp.u('f4'), false),
  (pg_temp.u('d1'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2')),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f4'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Prueba A', pg_temp.u('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '82200003');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e3'), current_date - 1, current_date + 1);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
values (pg_temp.u('d1'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c1'), true, false, 'pin', true);
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
  values (pg_temp.u('d1'), now(), now());
grant execute on all functions in schema pg_temp to public;

-- ── 1. Nace con su dirección, al azar ──────────────────────────────────────────
do $$
declare
  a text := pg_temp.vigente(pg_temp.u('a1'));
  b text := pg_temp.vigente(pg_temp.u('a2'));
  n integer;
begin
  assert a ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', a;
  assert b ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', b;
  assert a <> b and pg_temp.codigos(pg_temp.u('a1')) = 1 and pg_temp.codigos(pg_temp.u('a2')) = 1;
  assert app.unidad_de_codigo(a) = pg_temp.u('a1') and app.unidad_de_codigo(b) = pg_temp.u('a2');
  assert a !~ '[01ilo]', 'sin símbolos ambiguos';
  -- No sale del nombre del hospital. El número «822» no se busca: el azar sí lo puede formar.
  assert a !~ 'hospital|prueba';
  -- 200 al azar: distintos y del alfabeto.
  select count(distinct c) into n from (select app.codigo_hospital_al_azar() as c from generate_series(1, 200)) x
   where c ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$';
  assert n = 200, format('%s distintos y bien formados de 200', n);
  -- Pedir otra con una vigente no crea otra.
  assert app.crear_codigo_hospital(pg_temp.u('a1')) = a and pg_temp.codigos(pg_temp.u('a1')) = 1;
end $$;

-- ── 2. Nunca sin dirección ─────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de(format('update privado.codigos_hospital set revocado_en = now() where unidad_id = %L',
                                 pg_temp.u('a1'))) = '23514', 'revocar la última';
  assert pg_temp.error_de(format('delete from privado.codigos_hospital where unidad_id = %L',
                                 pg_temp.u('a1'))) = '23514', 'borrar la última';
  assert pg_temp.vigente(pg_temp.u('a1')) is not null;
end $$;

-- ── 3. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert has_function_privilege('authenticated', 'app.fn_cambiar_direccion_hospital()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_cambiar_direccion_hospital()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_cambiar_direccion_hospital()', 'EXECUTE');
  foreach f in array array['app.codigo_hospital_al_azar()', 'app.crear_codigo_hospital(uuid)',
                           'app.agregar_tipos_evento_acceso(text[])'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
end $$;

-- Tercera auditoría (H): la siembra de 0822 en B (sustituye una puesta a mano) no cuenta como
-- cambio: su jefe podrá cambiarla hoy mismo (abajo).
do $$ begin
  set constraints privado.codigo_hospital_siempre deferred;
  update privado.codigos_hospital set revocado_en = now() where unidad_id = pg_temp.u('a2') and revocado_en is null;
  perform app.crear_codigo_hospital(pg_temp.u('a2'));
  perform app.registrar_evento_acceso(pg_temp.u('b2'), 'direccion_creada', null, null, 'siembra');
  set constraints privado.codigo_hospital_siempre immediate;
end $$;

-- ── 4. Cambiar la dirección ────────────────────────────────────────────────────
create temp table antes on commit drop as
  select pg_temp.vigente(pg_temp.u('a1')) as a, pg_temp.vigente(pg_temp.u('a2')) as b;
grant select on antes to public;
set local role authenticated;
-- Ni el residente desde su teléfono, ni la suplente, ni sin sesión.
select pg_temp.como(pg_temp.u('d1'));
do $$ begin
  assert pg_temp.error_de('select app.fn_cambiar_direccion_hospital()') = '42501', 'residente';
end $$;
select pg_temp.como(pg_temp.u('f3'));
do $$ begin
  assert app.es_jefe(), 'la suplente sí es jefatura';
  assert pg_temp.error_de('select app.fn_cambiar_direccion_hospital()') = '42501', 'suplente';
end $$;
select pg_temp.como(null);
do $$ begin
  assert pg_temp.error_de('select app.fn_cambiar_direccion_hospital()') = '42501', 'sin sesión';
end $$;
-- La jefa titular de A.
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  nueva text;
begin
  nueva := app.fn_cambiar_direccion_hospital();
  assert nueva ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$' and nueva <> (select a from antes);
  assert (select codigo from app.direccion_del_hospital()) = nueva, 'la jefatura ve la nueva';
end $$;
reset role;
do $$
begin
  assert app.unidad_de_codigo((select a from antes)) is null, 'la anterior ya no sirve';
  assert app.unidad_de_codigo(pg_temp.vigente(pg_temp.u('a1'))) = pg_temp.u('a1');
  assert pg_temp.codigos(pg_temp.u('a1')) = 2, 'la anterior queda revocada (nunca se reasigna)';
  assert pg_temp.eventos(pg_temp.u('b1'), 'direccion_cambiada') = 1;
  assert pg_temp.eventos(pg_temp.u('b3'), 'direccion_cambiada') = 1, 'el otro servicio del hospital';
  assert pg_temp.avisos(pg_temp.u('b3')) = 1 and pg_temp.avisos(pg_temp.u('b1')) = 0;
  -- El evento no lleva el código.
  assert not exists (select from public.eventos_acceso e where e.tipo = 'direccion_cambiada'
                       and e.detalle like '%' || pg_temp.vigente(pg_temp.u('a1')) || '%');
  -- La vecina: igual que antes, sin eventos ni avisos.
  assert pg_temp.vigente(pg_temp.u('a2')) = (select b from antes) and pg_temp.codigos(pg_temp.u('a2')) = 2;
  assert pg_temp.eventos(pg_temp.u('b2'), 'direccion_cambiada') = 0 and pg_temp.avisos(pg_temp.u('b2')) = 0;
end $$;
-- Enfriamiento: otra vez en menos de 24 h, no (55000); la de A no cambia.
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  antes text := (select codigo from app.direccion_del_hospital());
begin
  assert pg_temp.error_de('select app.fn_cambiar_direccion_hospital()') = '55000';
  assert (select codigo from app.direccion_del_hospital()) = antes;
end $$;
-- Tampoco el jefe del otro servicio del mismo hospital (es la misma dirección).
select pg_temp.como(pg_temp.u('f4'));
do $$ begin
  assert pg_temp.error_de('select app.fn_cambiar_direccion_hospital()') = '55000', 'misma unidad';
end $$;
reset role;
-- Pasadas 24 h, sí.
-- (La bitácora es inmutable: se envejece sin disparadores, solo en esta prueba.)
set local session_replication_role = replica;
update public.eventos_acceso set ocurrido_en = now() - interval '25 hours'
 where unidad_id = pg_temp.u('a1') and tipo = 'direccion_cambiada';
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  perform app.fn_cambiar_direccion_hospital();
end $$;
reset role;
do $$ begin
  assert pg_temp.codigos(pg_temp.u('a1')) = 3;
end $$;

-- El jefe de B cambia solo la suya (la siembra de hoy no le cuenta).
set local role authenticated;
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  a_ahora text;
begin
  perform app.fn_cambiar_direccion_hospital();
end $$;
reset role;
do $$
begin
  assert pg_temp.vigente(pg_temp.u('a2')) <> (select b from antes);
  assert pg_temp.codigos(pg_temp.u('a1')) = 3, 'A no cambia';
  assert pg_temp.eventos(pg_temp.u('b1'), 'direccion_cambiada') = 2;
end $$;

rollback;
