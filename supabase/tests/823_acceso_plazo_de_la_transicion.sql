-- Pruebas de 0823 (Acceso: el plazo de 30 días de los enlaces empieza cuando la entrada nueva ya
-- funcionó). Dos unidades: A (la que se prueba) y B (la vecina: su plazo no empieza por lo de A).
-- · Un servicio nuevo nace sin plazo: la transición sigue vigente (enlaces y PIN de 4 sirven) y la
--   tarea diaria no cierra a nadie.
-- · El primer canje de un boleto con código o con PIN de alguien del servicio empieza el plazo
--   (día de ese canje + 30, en la zona de la unidad): evento y aviso a la jefatura (hay enlaces
--   vivos). Un canje con huella no lo empieza; el segundo canje no lo mueve.
-- · Vencido el plazo, la tarea cierra los teléfonos de enlace sin migrar (como 0808).
-- · resumen_accesos_del_servicio: hoy, plazo_iniciado y con_enlace, de SU servicio.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000823' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-823-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-823', 'sha256') $$;
create or replace function pg_temp.t(servicio uuid) returns privado.transicion_acceso
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.transicion_acceso where servicio_id = servicio
$$;
create or replace function pg_temp.hoy(servicio uuid) returns date
language sql security definer set search_path = pg_catalog, public as $$ select app.hoy_del_servicio(servicio) $$;
create or replace function pg_temp.eventos(servicio uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e where e.servicio_id = servicio and e.tipo = eventos.tipo
$$;
create or replace function pg_temp.avisos(servicio uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.servicio_id = servicio and n.tipo = 'transicion_iniciada'
$$;
create or replace function pg_temp.abierta(sesion uuid) returns boolean
language sql security definer set search_path = pg_catalog, public as $$
  select revocada_en is null from public.sesiones_dispositivo where id = sesion
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 (cuenta f1); residentes c1 (con código de alta 4829) y c2 (con enlace y su
--   teléfono de enlace s2). B (a2/b2): jefe e2 (cuenta f2); residente c8 (con huella: boleto
--   'passkey') y c9 (con enlace y su teléfono s9).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 823'), (pg_temp.u('a2'), 'Hospital de prueba B 823');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina'),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Bruno Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'alta', pg_temp.h('4829'), pg_temp.u('e1'),
          now() + interval '7 days');
grant execute on all functions in schema pg_temp to public;
create temp table tok on commit drop as
  select app.crear_enlace_persona(pg_temp.u('c2')) as c2, app.crear_enlace_persona(pg_temp.u('c9')) as c9;
grant select on tok to public;
-- Los teléfonos de enlace de c2 (A) y c9 (B), sin migrar.
select (app.canjear_enlace((select c2 from tok), pg_temp.u('d2'), 'Tel c2', null)).id;
select (app.canjear_enlace((select c9 from tok), pg_temp.u('d3'), 'Tel c9', null)).id;

-- ── 1. Sin plazo todavía ───────────────────────────────────────────────────────
do $$
begin
  assert (pg_temp.t(pg_temp.u('b1'))).enlaces_hasta is null and (pg_temp.t(pg_temp.u('b1'))).plazo_desde is null;
  assert (pg_temp.t(pg_temp.u('b2'))).enlaces_hasta is null;
  assert app.transicion_vigente(pg_temp.u('b1')) and app.pin_v1_vigente(pg_temp.u('b1'));
  assert app.transicion_vigente(pg_temp.u('b2'));
  -- La tarea diaria no cierra a nadie mientras el plazo no empiece.
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  perform app.mantener_accesos_servicio(pg_temp.u('b2'));
  assert pg_temp.abierta(pg_temp.u('d2')) and pg_temp.abierta(pg_temp.u('d3'));
  assert not has_function_privilege('authenticated', 'app.iniciar_plazo_transicion(uuid, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.iniciar_plazo_transicion(uuid, timestamptz)', 'EXECUTE');
end $$;

-- ── 2. El primer canje con código empieza el plazo de A (y solo de A) ──────────
-- La dirección de A (privado: la lee el dueño de la prueba, no service_role).
create temp table dir on commit drop as
  select codigo from privado.codigos_hospital where unidad_id = pg_temp.u('a1') and revocado_en is null;
grant select on dir to public;
-- Boletos de huella (B) y de PIN (A) como los emiten entrar_con_passkey y entrar_con_pin.
create temp table bol on commit drop as
  select app.emitir_boleto(pg_temp.u('c8'), 'passkey', pg_temp.eq('c8'), 'Tel c8', null) as c8,
         app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1-2'), 'Tel c1 2', null) as c1;
grant select on bol to public;
set local role service_role;
do $$
declare
  r record;
  s public.sesiones_dispositivo;
begin
  -- Un canje con huella en B no empieza el plazo de B.
  s := app.canjear_boleto((select c8 from bol), pg_temp.u('d4'), true, pg_temp.eq('c8'));
  assert s.origen = 'passkey';
  r := app.canjear_codigo((select codigo from dir), pg_temp.u('c1'), pg_temp.h('4829'), pg_temp.eq('c1'),
                          'Tel c1', null);
  assert r.resultado = 'ok' and r.boleto is not null, r::text;
  s := app.canjear_boleto(r.boleto, pg_temp.u('d1'), true, pg_temp.eq('c1'));
  assert s.origen = 'codigo';
end $$;
reset role;
do $$
begin
  assert (pg_temp.t(pg_temp.u('b1'))).plazo_desde = now();
  assert (pg_temp.t(pg_temp.u('b1'))).enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')) + 30;
  assert app.transicion_vigente(pg_temp.u('b1')), 'el plazo apenas empieza';
  assert pg_temp.eventos(pg_temp.u('b1'), 'transicion_iniciada') = 1;
  assert pg_temp.avisos(pg_temp.u('b1')) = 1, 'hay enlaces vivos: aviso a la jefatura';
  -- B: el canje con huella no empezó nada.
  assert (pg_temp.t(pg_temp.u('b2'))).enlaces_hasta is null;
  assert pg_temp.eventos(pg_temp.u('b2'), 'transicion_iniciada') = 0 and pg_temp.avisos(pg_temp.u('b2')) = 0;
end $$;
-- Un segundo canje (con PIN) no mueve la fecha.
update privado.transicion_acceso set plazo_desde = now() - interval '3 days',
       enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')) + 27
 where servicio_id = pg_temp.u('b1');
set local role service_role;
do $$
declare
  s public.sesiones_dispositivo;
begin
  s := app.canjear_boleto((select c1 from bol), pg_temp.u('d5'), true, pg_temp.eq('c1-2'));
  assert s.origen = 'pin';
end $$;
reset role;
do $$
begin
  assert (pg_temp.t(pg_temp.u('b1'))).enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')) + 27, 'no se mueve';
  assert pg_temp.eventos(pg_temp.u('b1'), 'transicion_iniciada') = 1;
end $$;

-- ── 3. El contador de la jefatura ──────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 2 and r.plazo_iniciado and r.hoy = pg_temp.hoy(pg_temp.u('b1'))
     and r.enlaces_hasta = r.hoy + 27 and r.con_enlace = 1, r::text;
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 2 and not r.plazo_iniciado and r.enlaces_hasta is null and r.con_enlace = 1, r::text;
end $$;
reset role;

-- ── 4. Vencido el plazo de A, la tarea cierra su teléfono de enlace (no el de B) ─
update privado.transicion_acceso set plazo_desde = now() - interval '30 days',
       enlaces_hasta = pg_temp.hoy(pg_temp.u('b1'))
 where servicio_id = pg_temp.u('b1');
do $$
begin
  assert not app.transicion_vigente(pg_temp.u('b1'));
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  perform app.mantener_accesos_servicio(pg_temp.u('b2'));
  assert not pg_temp.abierta(pg_temp.u('d2')), 'A: su teléfono de enlace se cerró';
  assert pg_temp.abierta(pg_temp.u('d3')), 'B: sin plazo, sigue';
  assert pg_temp.abierta(pg_temp.u('d1')), 'A: el que entró con código sigue';
end $$;

rollback;
