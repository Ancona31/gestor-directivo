-- Pruebas de 0817 (arreglos de auditoría de los códigos de un solo uso; de 4 números desde el
-- 10 dic 2026). Dos unidades: A (la que se prueba; Cirugía A es el anfitrión de su colegiada) y
-- B (la vecina, con su colegiada): la vecina no ve ni toca nada de A.
-- 1. Al quinto fallo solo hay evento y avisos si de verdad se anuló un código vigente; la respuesta
--    es la misma ('anulado:0') con código, sin código, inexistente y de otra unidad.
-- 2. «Código anulado: mándale otro» en las listas de la jefatura y del moderador (estado
--    'codigo_anulado'), solo para quien no tiene un PIN que sirva; un código nuevo lo quita.
-- 3. (0824) Las cuentas de fallos ya no caducan cada día: la de un código dura lo que el código; la
--    de quien no tiene código, 8 días; la tarea diaria borra las viejas de su unidad (no las de B).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000817' || n)::uuid $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-817', 'sha256') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-817-' || n, 'UTF8')) $$;
create or replace function pg_temp.res(hospital text, persona uuid, codigo text, equipo text default 'x') returns text
language sql as $$
  select r.resultado || coalesce(':' || r.restantes, '')
    from app.revisar_codigo(hospital, persona, pg_temp.h(codigo), pg_temp.eq(equipo)) r
$$;
create or replace function pg_temp.cinco(hospital text, persona uuid, equipo text) returns text
language plpgsql as $$
declare
  r text;
begin
  for i in 1 .. 5 loop
    r := pg_temp.res(hospital, persona, '0000000' || i, equipo || i);
  end loop;
  return r;
end $$;
create or replace function pg_temp.vigentes(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.codigos_acceso c where c.personal_id = persona and c.usado_en is null and c.anulado_en is null
$$;
create or replace function pg_temp.eventos(tipo text, persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e where e.tipo = eventos.tipo and e.personal_id = persona
$$;
create or replace function pg_temp.avisos(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.tipo = 'codigo_anulado' and n.recurso_id = persona
$$;
create or replace function pg_temp.codigo(persona uuid, huella text) returns void
-- extensions: en Supabase pgcrypto (hmac) vive ahí; en local, en public.
language sql security definer set search_path = pg_catalog, public, extensions as $$
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  select p.unidad_id, p.servicio_id, p.id, 'alta', pg_temp.h(huella),
         (select j.id from public.personal j where j.servicio_id = p.servicio_id and j.tipo = 'jefe' limit 1),
         now() + interval '7 days'
    from public.personal p where p.id = persona
$$;
create or replace function pg_temp.limites(prefijo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.limites_intentos where clave like prefijo || '%'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1, hgz-prueba-817-a): Cirugía A (b1, anfitrión): jefa e1 (cuenta f1, moderadora de
--   fábrica); residentes c1 «Rosa Uno» (con código) y c2 «Raúl Dos» (sin código); médico de base
--   c3 «Berta Tres» (con PIN y código); colegiada c6 «Mía Colegiada» (con código).
-- B (a2, hgz-prueba-817-b): Cirugía B (b2, anfitrión): jefe e2 (cuenta f2); residente c8; colegiada c9.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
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
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-817-a'), (pg_temp.u('a2'), 'hgz-prueba-817-b');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Rosa Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Raúl Dos'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Rosa Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Berta Tres');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), '81700003');
insert into privado.pines (personal_id, hash, version, pimienta_version) values (pg_temp.u('c3'), 'x', 2, 1);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Mía Colegiada'),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Mar Colegiada');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, referencia_externa, creado_por) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', pg_temp.u('71')::text, pg_temp.u('e1')),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', pg_temp.u('78')::text, pg_temp.u('e2'));
select pg_temp.codigo(pg_temp.u('c1'), '4829');
select pg_temp.codigo(pg_temp.u('c3'), '5803');
select pg_temp.codigo(pg_temp.u('c6'), '6157');
select pg_temp.codigo(pg_temp.u('c8'), '4829');
select pg_temp.codigo(pg_temp.u('c9'), '3467');
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert not exists (select from privado.limites_intentos where clave like 'codigo_persona:%' and ventana = 'epoch'),
    'las cuentas sin fecha se borraron';
end $$;

-- ── 1. El quinto fallo ─────────────────────────────────────────────────────────
set local role service_role;
do $$
begin
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('c2'), 'raul') = 'anulado:0', 'sin código';
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('c1'), 'rosa') = 'anulado:0', 'con código';
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('c6'), 'mia') = 'anulado:0', 'colegiada con código';
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('c3'), 'berta') = 'anulado:0', 'con PIN y código';
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('99'), 'nadie') = 'anulado:0', 'inexistente';
  assert pg_temp.cinco('hgz-prueba-817-a', pg_temp.u('c9'), 'vecina') = 'anulado:0', 'de otra unidad';
end $$;
reset role;
do $$
begin
  -- Raúl no tenía código: ni evento de anulado ni aviso a nadie (sí sus intentos).
  assert pg_temp.eventos('codigo_fallido', pg_temp.u('c2')) = 5;
  assert pg_temp.eventos('codigo_anulado_fallos', pg_temp.u('c2')) = 0;
  assert pg_temp.avisos(pg_temp.u('c2')) = 0;
  -- Rosa, Berta y Mía sí: evento y aviso a la jefatura (la de la colegiada, la del anfitrión).
  assert pg_temp.eventos('codigo_anulado_fallos', pg_temp.u('c1')) = 1;
  assert pg_temp.avisos(pg_temp.u('c1')) = 1;
  assert pg_temp.eventos('codigo_anulado_fallos', pg_temp.u('c6')) = 1;
  assert (select count(*) from public.notificaciones where tipo = 'codigo_anulado' and recurso_id = pg_temp.u('c6')
            and servicio_id = pg_temp.u('b1') and destinatario_id is null) = 1;
  assert pg_temp.vigentes(pg_temp.u('c1')) = 0 and pg_temp.vigentes(pg_temp.u('c6')) = 0;
  -- La vecina: su código sigue y no recibe nada.
  assert pg_temp.vigentes(pg_temp.u('c9')) = 1 and pg_temp.vigentes(pg_temp.u('c8')) = 1;
  assert (select count(*) from public.notificaciones where servicio_id = pg_temp.u('b2')) = 0;
  assert pg_temp.eventos('codigo_anulado_fallos', pg_temp.u('c9')) = 0;
end $$;
-- Un sexto intento de Raúl vuelve a contar desde uno: sigue sin avisos.
set local role service_role;
do $$
begin
  assert pg_temp.res('hgz-prueba-817-a', pg_temp.u('c2'), '0006', 'raul6') = 'incorrecto:4';
end $$;
reset role;

-- ── 2. «Código anulado: mándale otro» ──────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert (select estado from app.accesos_del_servicio() where personal_id = pg_temp.u('c1')) = 'codigo_anulado';
  assert (select estado from app.accesos_del_servicio() where personal_id = pg_temp.u('c2')) = 'falta_pin',
    'sin código anulado';
  assert (select estado from app.accesos_del_servicio() where personal_id = pg_temp.u('c3')) = 'activo',
    'su PIN sirve: el código anulado no le estorba';
  assert (select estado from app.personas_de_la_colegiada() where personal_id = pg_temp.u('c6')) = 'codigo_anulado',
    'el moderador lo ve en su lista';
  assert not exists (select from app.personas_de_la_colegiada() where personal_id = pg_temp.u('c9'));
  assert not exists (select from app.accesos_del_servicio() where personal_id = pg_temp.u('c8'));
  -- Un código nuevo lo quita.
  perform app.fn_nuevo_codigo_alta(pg_temp.u('c1'), pg_temp.h('7304'));
  assert (select estado from app.accesos_del_servicio() where personal_id = pg_temp.u('c1')) = 'falta_pin';
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert (select estado from app.personas_de_la_colegiada() where personal_id = pg_temp.u('c9')) = 'falta_pin',
    'B: su colegiada, sin nada de A';
  assert not exists (select from app.personas_de_la_colegiada() where personal_id = pg_temp.u('c6'));
  assert (select count(*) from app.accesos_del_servicio() where estado = 'codigo_anulado') = 0;
end $$;
reset role;

-- ── 3. Las cuentas ya no caducan cada día (0824) ───────────────────────────────
-- Antes (0817) la cuenta empezaba de nuevo cada día: 4 fallos hoy y 4 mañana nunca anulaban. Ahora
-- la de un código dura lo que el código y la de quien no tiene código, 8 días desde su primer fallo.
-- Como si fuera ayer: el código nuevo de Rosa ya lleva 4 fallos; «nadie» (A) también, y otra de A
-- empezó hace 9 días; la vecina tiene una cuenta vieja en B.
update privado.codigos_acceso set fallos = 4
 where personal_id = pg_temp.u('c1') and usado_en is null and anulado_en is null;
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('98'), now() - interval '1 day', 4),
  ('codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('97'), now() - interval '9 days', 4),
  ('codigo_persona:' || pg_temp.u('a2') || ':' || pg_temp.u('96'), now() - interval '9 days', 4);
set local role service_role;
do $$
begin
  assert pg_temp.res('hgz-prueba-817-a', pg_temp.u('c1'), '0011', 'n1') = 'anulado:0', 'su quinto, un día después';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 0, 'el código de Rosa se anuló';
  assert pg_temp.res('hgz-prueba-817-a', pg_temp.u('98'), '0011', 'n2') = 'anulado:0', 'no existe: igual';
  assert pg_temp.res('hgz-prueba-817-a', pg_temp.u('97'), '0011', 'n3') = 'incorrecto:4',
    'la cuenta de hace 9 días empieza de nuevo';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos('codigo_anulado_fallos', pg_temp.u('c1')) = 2, 'otra vez: el código nuevo';
  -- La tarea diaria de A borra las de más de 8 días de su unidad, no las recientes ni las de B.
  update privado.limites_intentos set ventana = now() - interval '9 days'
   where clave = 'codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('99');
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  assert pg_temp.limites('codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('99')) = 0;
  assert pg_temp.limites('codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('97')) = 1, 'la reciente sigue';
  assert pg_temp.limites('codigo_persona:' || pg_temp.u('a2') || ':') = 1, 'la de B no se toca';
  perform app.mantener_accesos_servicio(pg_temp.u('b2'));
  assert pg_temp.limites('codigo_persona:' || pg_temp.u('a2') || ':') = 0;
end $$;

rollback;
