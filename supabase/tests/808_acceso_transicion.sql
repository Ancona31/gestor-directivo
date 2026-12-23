-- Pruebas de 0808 (Acceso, transición desde los enlaces personales). Dos unidades: A (la que se
-- prueba; su transición termina a media prueba) y B (la vecina: sus enlaces siguen y nada de A la
-- toca).
-- · transicion_acceso: una fila por servicio (también los nuevos), sin plazo hasta que la entrada
--   nueva funcione (0823); RLS forzada y sin
--   grants. pin_v1_vigente sigue a la fecha de cada servicio.
-- · canjear_enlace: el teléfono de un enlace de persona cuenta para el máximo de 2 por persona.
-- · mi_transicion y fn_migrar_mi_equipo: sin PIN de 6 no migra; con él queda migrada (por persona,
--   recordada si hay lugar), sobrevive a la revocación del enlace y registra enlace_migrado;
--   fn_recordar_este_equipo también para la migrada.
-- · Tras enlaces_hasta: el enlace personal ya no se canjea (el del piso sí; los de la vecina sí);
--   enlace_apagado da la fecha y el código del hospital (solo service_role, solo enlaces personales
--   de un servicio ya terminado); no se migra; mantener_accesos_servicio cierra los teléfonos de
--   enlace sin migrar y apaga los enlaces personales, sin tocar el piso, las migradas ni la vecina.
-- · resumen_accesos_del_servicio trae la fecha.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000808' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-808', 'sha256'), 'hex') $$;
create or replace function pg_temp.s(id uuid) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.sesiones_dispositivo x where x.id = s.id
$$;
create or replace function pg_temp.hoy(servicio uuid) returns date
language sql security definer set search_path = pg_catalog, public as $$
  select app.hoy_del_servicio(servicio)
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and (persona is null or e.personal_id = persona)
$$;
-- Sesión del acceso nuevo (entró con PIN), recordada y desbloqueada.
create or replace function pg_temp.sesion_pin(id uuid, persona uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  p public.personal;
begin
  select * into p from public.personal x where x.id = persona;
  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  values (id, p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true);
  insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values (id, now(), now());
end $$;
-- La sesión recién canjeada, desbloqueada (como la deja /e/ tras el canje).
create or replace function pg_temp.desbloquear(id uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en) values (id, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1, hospital hgz-prueba-808-a): jefa e1 (cuenta f1); residentes c1 «Ana Uno» (sin PIN),
--   c2 «Bruno Dos» (PIN 6, ya con dos equipos del acceso nuevo d1 y d2), c3 «Carla Tres» (solo PIN
--   de 4). Enlaces personales de c1, c2 y c3 y el de la computadora del piso.
-- B (a2/b2, hgz-prueba-808-b): jefe e2 (cuenta f2); residente c8 (sin PIN) con su enlace.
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
  (pg_temp.u('a1'), 'hgz-prueba-808-a'), (pg_temp.u('a2'), 'hgz-prueba-808-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c2'), crypt(pg_temp.ph(pg_temp.u('c2'), '135792'), gen_salt('bf', 4)), 2, 1);
insert into privado.pines (personal_id, hash) values (pg_temp.u('c3'), crypt('4321', gen_salt('bf', 4)));
grant execute on all functions in schema pg_temp to public;

select pg_temp.sesion_pin(pg_temp.u('d1'), pg_temp.u('c2'));
select pg_temp.sesion_pin(pg_temp.u('d2'), pg_temp.u('c2'));
create temp table tok on commit drop as
  select app.crear_enlace_persona(pg_temp.u('c1')) as c1, app.crear_enlace_persona(pg_temp.u('c2')) as c2,
         app.crear_enlace_persona(pg_temp.u('c3')) as c3, app.crear_enlace_piso(pg_temp.u('b1')) as piso,
         app.crear_enlace_persona(pg_temp.u('c8')) as c8;
grant select on tok to public;

-- ── 0. Tabla, fechas y privilegios ─────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.transicion_acceso'::regclass);
  assert not has_table_privilege('authenticated', 'privado.transicion_acceso', 'SELECT');
  assert not has_table_privilege('service_role', 'privado.transicion_acceso', 'SELECT');
  assert (select count(*) from privado.transicion_acceso
           where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'))) = 2, 'cada servicio nuevo tiene su fecha';
  -- 0823: el plazo no empieza hasta que la entrada nueva funcione (lo prueba 823).
  assert (select enlaces_hasta is null and plazo_desde is null from privado.transicion_acceso
           where servicio_id = pg_temp.u('b1'));
  assert not exists (select from public.servicios s where not exists
                       (select from privado.transicion_acceso t where t.servicio_id = s.id and t.unidad_id = s.unidad_id)),
    'todos los servicios tienen su fila, con su unidad';
  assert app.pin_v1_vigente(pg_temp.u('b1')) and app.pin_v1_vigente(pg_temp.u('b2'));
  assert has_function_privilege('service_role', 'app.enlace_apagado(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.enlace_apagado(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.enlace_apagado(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_migrar_mi_equipo()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.mi_transicion()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_migrar_mi_equipo()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.transicion_vigente(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.enlaces_hasta(uuid)', 'EXECUTE');
end $$;

-- ── 1. Canje durante la transición: máximo 2 por persona ───────────────────────
do $$
declare
  s public.sesiones_dispositivo;
begin
  s := app.canjear_enlace((select c1 from tok), pg_temp.u('d3'), 'Tel de Ana', null);
  assert s.origen = 'enlace' and s.recordado and s.migrada_en is null;
  s := app.canjear_enlace((select c2 from tok), pg_temp.u('d4'), 'Tel viejo de Bruno', null);
  assert not s.recordado, 'Bruno ya tiene 2 equipos recordados: el del enlace no cuenta como tercero';
  s := app.canjear_enlace((select c3 from tok), pg_temp.u('d5'), 'Tel de Carla', null);
  s := app.canjear_enlace((select piso from tok), pg_temp.u('d6'), 'Piso', null);
  s := app.canjear_enlace((select c8 from tok), pg_temp.u('d8'), 'Tel de la vecina', null);
  assert s.unidad_id = pg_temp.u('a2');
  perform pg_temp.desbloquear(x) from unnest(array[pg_temp.u('d3'), pg_temp.u('d4'), pg_temp.u('d5'), pg_temp.u('d8')]) x;
end $$;

-- ── 2. Migrar el teléfono del enlace ───────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
declare
  t record;
begin
  select * into t from app.mi_transicion();
  assert t.migrable and t.vigente and t.enlaces_hasta is null, 'teléfono de enlace sin migrar';
  assert pg_temp.error_de('select app.fn_migrar_mi_equipo()') = '42501', 'sin PIN de 6 no migra';
  perform app.fn_definir_pin(pg_temp.ph(pg_temp.u('c1'), '258036'));
  assert app.fn_migrar_mi_equipo(), 'Ana tenía lugar: queda recordada';
  assert app.fn_migrar_mi_equipo(), 'otra vez: igual';
  select * into t from app.mi_transicion();
  assert not t.migrable;
  assert (select por_persona and tiene_pin_6 from app.fn_estado_sesion(false)), 'ya es del acceso nuevo';
end $$;
-- Bruno: su teléfono viejo migra sin lugar; recordarlo solo tras cerrar otro.
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert not app.fn_migrar_mi_equipo(), 'sin lugar: solo esta vez';
  assert not app.fn_recordar_este_equipo(), 'sigue sin lugar';
  assert app.fn_cerrar_mi_equipo(pg_temp.u('d1'));
  assert app.fn_recordar_este_equipo(), 'el migrado también se recuerda';
end $$;
-- Una sesión del acceso nuevo o la computadora del piso no migran.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert not (select migrable from app.mi_transicion());
  assert pg_temp.error_de('select app.fn_migrar_mi_equipo()') = '42501';
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d3'))).migrada_en is not null and (pg_temp.s(pg_temp.u('d3'))).recordado;
  assert pg_temp.eventos(pg_temp.u('b1'), 'enlace_migrado', pg_temp.u('c1')) = 1;
  -- Revocar el enlace (regenerarlo, por ejemplo) ya no la tumba.
  update privado.enlaces_acceso set revocado_en = now() where personal_id = pg_temp.u('c1') and revocado_en is null;
  assert (pg_temp.s(pg_temp.u('d3'))).revocada_en is null, 'migrada: sigue';
end $$;

-- ── 3. Termina la transición de A (la de B sigue) ──────────────────────────────
update privado.transicion_acceso set enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')), plazo_desde = now() - interval '30 days'
 where servicio_id = pg_temp.u('b1');
do $$
declare
  r record;
begin
  assert not app.pin_v1_vigente(pg_temp.u('b1')), 'el PIN de 4 deja de valer';
  assert app.pin_v1_vigente(pg_temp.u('b2')), 'en la vecina sigue';
  assert app.comprobar_pin(pg_temp.u('c3'), 'otros', null, '4321') <> 'ok', 'Carla ya no entra con el de 4';
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, %L, null)', (select c3 from tok), pg_temp.u('d7'), 'Otro')) = '28000',
    'enlace personal apagado';
  assert (app.canjear_enlace((select piso from tok), pg_temp.u('d7'), 'Piso 2', null)).compartida, 'el del piso sigue';
  assert (app.canjear_enlace((select c8 from tok), pg_temp.u('d9'), 'Vecina 2', null)).unidad_id = pg_temp.u('a2'),
    'los de la vecina siguen';
end $$;
set local role service_role;
do $$
declare
  r record;
begin
  select * into r from app.enlace_apagado((select c3 from tok));
  assert r.enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')) and r.hospital = 'hgz-prueba-808-a', 'fecha y hospital';
  select * into r from app.enlace_apagado((select c1 from tok));
  assert r.hospital = 'hgz-prueba-808-a', 'también el ya revocado';
  assert not exists (select from app.enlace_apagado((select piso from tok))), 'el del piso no';
  assert not exists (select from app.enlace_apagado((select c8 from tok))), 'el de la vecina no (sigue vigente)';
  assert not exists (select from app.enlace_apagado('no-existe')), 'uno inventado no';
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
begin
  assert not (select vigente from app.mi_transicion());
  perform app.fn_definir_pin(pg_temp.ph(pg_temp.u('c3'), '258036'));
  assert pg_temp.error_de('select app.fn_migrar_mi_equipo()') = '42501', 'ya no se migra';
end $$;
reset role;

-- ── 4. La tarea diaria apaga lo de A y nada más ────────────────────────────────
do $$
begin
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  perform app.mantener_accesos_servicio(pg_temp.u('b2'));
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is not null, 'teléfono de enlace sin migrar: cerrado';
  assert (pg_temp.s(pg_temp.u('d3'))).revocada_en is null and (pg_temp.s(pg_temp.u('d4'))).revocada_en is null,
    'los migrados siguen';
  assert (pg_temp.s(pg_temp.u('d2'))).revocada_en is null, 'el del acceso nuevo sigue';
  assert (pg_temp.s(pg_temp.u('d6'))).revocada_en is null and (pg_temp.s(pg_temp.u('d7'))).revocada_en is null,
    'la computadora del piso sigue';
  assert (pg_temp.s(pg_temp.u('d8'))).revocada_en is null and (pg_temp.s(pg_temp.u('d9'))).revocada_en is null,
    'la vecina sigue';
  assert not exists (select from privado.enlaces_acceso
                      where servicio_id = pg_temp.u('b1') and personal_id is not null and revocado_en is null),
    'enlaces personales de A apagados';
  assert exists (select from privado.enlaces_acceso
                  where servicio_id = pg_temp.u('b1') and para_piso and revocado_en is null), 'el del piso no';
  assert exists (select from privado.enlaces_acceso
                  where servicio_id = pg_temp.u('b2') and personal_id = pg_temp.u('c8') and revocado_en is null),
    'el de la vecina no';
end $$;

-- ── 5. Contador de Jefatura con la fecha ───────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 3 and r.con_pin = 3 and r.enlaces_hasta = pg_temp.hoy(pg_temp.u('b1')), format('%s', r);
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 1 and r.con_pin = 0 and r.enlaces_hasta is null and not r.plazo_iniciado, format('%s', r);
end $$;
reset role;

rollback;
