-- Pruebas de 0806 (Acceso, «Mi acceso»). Dos unidades: A (la que se prueba) y B (la vecina: no ve
-- ni toca nada de A).
-- · Privilegios: solo authenticated; nada para anon ni service_role.
-- · mis_equipos: solo los equipos abiertos de la persona de la sesión, de su servicio y unidad
--   (ni los de otra persona, ni la computadora del piso, ni los cerrados); este primero; recordado
--   y «solo esta vez»; huella por equipo; fechas en la zona de la unidad. Sin sesión personal o con
--   la sesión bloqueada: nada.
-- · fn_cerrar_mi_equipo: cierra uno propio; no este, ni el de otra persona, ni el de la vecina.
-- · fn_cambiar_pin: con el actual correcto cambia (el viejo deja de servir, aviso a la persona);
--   incorrecto no cambia y cuenta como fallo propio (pausa a los 5); formatos.
-- · fn_quitar_huella_aqui: solo la de este equipo.
-- · fn_cerrar_todos_mis_accesos: cierra todos sus equipos, sus huellas, apaga su PIN, revoca su
--   enlace y anula sus códigos y boletos; saca su nombre de la computadora del piso; avisa a la
--   jefatura; nada de la vecina ni de otra persona.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000806' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-806', 'sha256'), 'hex') $$;
create or replace function pg_temp.s(id uuid) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.sesiones_dispositivo x where x.id = s.id
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and (persona is null or e.personal_id = persona)
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo
     and n.destinatario_id is not distinct from avisos.destinatario
$$;
create or replace function pg_temp.pin_ok(persona uuid, pin text) returns boolean
language sql security definer set search_path = pg_catalog, extensions, public as $$
  select exists (select from privado.pines k where k.personal_id = persona and k.apagado_en is null
                    and k.hash = crypt(pg_temp.ph(persona, pin), k.hash))
$$;
-- Sesión de una persona del acceso nuevo, desbloqueada.
create or replace function pg_temp.sesion(id uuid, persona uuid, recordado boolean, navegador text,
                                          hace_dias integer default 0, uso_hace_dias integer default 0) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  p public.personal;
begin
  select * into p from public.personal x where x.id = persona;
  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen,
     recordado, navegador, creado_en, ultimo_uso_en)
  values (id, p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', recordado, navegador,
          now() - make_interval(days => hace_dias), now() - make_interval(days => uso_hace_dias));
  insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
  values (id, now() - make_interval(days => uso_hace_dias), now() - make_interval(days => uso_hace_dias));
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): residente c1 «Ana Uno» (PIN 135792) con equipos d1 (este, recordado), d2 (recordado,
--   de hace 20 días), d3 (solo esta vez); residente c2 «Bruno Dos» (PIN 135792) con d4; la
--   computadora del piso d5 con c1 desbloqueada. Enlace personal de c1 y un código de alta.
-- B (a2/b2): residente c8 (PIN 135792) con d8.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.ph(x, '135792'), gen_salt('bf', 4)), 2, 1
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8')]) x;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sesion(pg_temp.u('d1'), pg_temp.u('c1'), true,
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 8);
select pg_temp.sesion(pg_temp.u('d2'), pg_temp.u('c1'), true,
  'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36', 20, 1);
select pg_temp.sesion(pg_temp.u('d3'), pg_temp.u('c1'), false, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0');
select pg_temp.sesion(pg_temp.u('d4'), pg_temp.u('c2'), true, 'Tel de Bruno');
select pg_temp.sesion(pg_temp.u('d8'), pg_temp.u('c8'), true, 'Tel de la vecina');
-- La computadora del piso, con c1 desbloqueada.
create temp table tok on commit drop as
  select app.crear_enlace_piso(pg_temp.u('b1')) as piso, app.crear_enlace_persona(pg_temp.u('c1')) as c1;
select app.canjear_enlace((select piso from tok), pg_temp.u('d5'), 'Piso', null);
update public.sesiones_dispositivo set personal_declarado_id = pg_temp.u('c1') where id = pg_temp.u('d5');
insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
values (pg_temp.u('d5'), now(), now())
on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now();
-- Huellas: una registrada desde d1, otra desde d2.
insert into privado.credenciales_webauthn (id, personal_id, sesion_id, llave_publica) values
  ('credencial-806-d1', pg_temp.u('c1'), pg_temp.u('d1'), '\x01'),
  ('credencial-806-d2', pg_temp.u('c1'), pg_temp.u('d2'), '\x02'),
  ('credencial-806-c8', pg_temp.u('c8'), pg_temp.u('d8'), '\x08');
-- Un código de alta sin usar y un boleto en vuelo de c1.
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, vence_en, creado_por)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), 'pin', sha256('codigo-806'), now() + interval '10 minutes', pg_temp.u('c2'));
select app.emitir_boleto(pg_temp.u('c1'), 'pin', sha256('equipo-806'), 'Nav', null);

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.mis_equipos()', 'app.fn_cerrar_mi_equipo(uuid)', 'app.fn_cerrar_todos_mis_accesos()',
                           'app.fn_cambiar_pin(text, text)', 'app.fn_quitar_huella_aqui()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
end $$;

-- ── 1. Mis equipos ─────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  filas jsonb;
begin
  select jsonb_agg(to_jsonb(x)) into filas from app.mis_equipos() x;
  assert jsonb_array_length(filas) = 3, 'sus tres equipos (ni Bruno, ni la vecina, ni el piso): ' || filas;
  assert (filas -> 0 ->> 'sesion_id')::uuid = pg_temp.u('d1') and (filas -> 0 ->> 'es_este')::boolean, 'este primero';
  assert (filas -> 1 ->> 'sesion_id')::uuid = pg_temp.u('d2') and (filas -> 1 ->> 'recordado')::boolean;
  assert (filas -> 2 ->> 'sesion_id')::uuid = pg_temp.u('d3') and not (filas -> 2 ->> 'recordado')::boolean, 'solo esta vez';
  assert (filas -> 0 ->> 'huella')::boolean and not (filas -> 2 ->> 'huella')::boolean;
  assert (filas -> 0 ->> 'hoy')::date between current_date - 1 and current_date + 1;
  assert (filas -> 1 ->> 'creado_dia')::date = (filas -> 0 ->> 'hoy')::date - 20, 'fecha en la zona de la unidad';
  assert (filas -> 1 ->> 'uso_dia')::date = (filas -> 0 ->> 'hoy')::date - 1, 'usado ayer';
end $$;
-- La vecina solo ve lo suyo.
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert (select count(*) from app.mis_equipos()) = 1;
  assert (select sesion_id from app.mis_equipos()) = pg_temp.u('d8');
  assert not app.fn_cerrar_mi_equipo(pg_temp.u('d2')), 'la vecina no cierra un equipo de A';
end $$;
-- La computadora del piso y una sesión bloqueada no tienen «Mi acceso».
select pg_temp.como(pg_temp.u('d5'));
do $$
begin
  assert (select count(*) from app.mis_equipos()) = 0;
  assert pg_temp.error_de('select app.fn_cerrar_todos_mis_accesos()') = '42501', 'el piso no cierra nada';
  assert pg_temp.error_de('select app.fn_quitar_huella_aqui()') = '42501';
end $$;
reset role;
update privado.actividad_sesiones set bloqueada_en = now() where sesion_id = pg_temp.u('d4');
set local role authenticated;
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert (select count(*) from app.mis_equipos()) = 0, 'bloqueada: nada';
  assert pg_temp.error_de(format('select app.fn_cerrar_mi_equipo(%L)', pg_temp.u('d1'))) = '42501';
end $$;
reset role;
update privado.actividad_sesiones set bloqueada_en = null, desbloqueada_en = now() where sesion_id = pg_temp.u('d4');

-- ── 2. Cerrar uno ──────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert not app.fn_cerrar_mi_equipo(pg_temp.u('d1')), 'este no (para eso, bloquear)';
  assert not app.fn_cerrar_mi_equipo(pg_temp.u('d4')), 'ni el de Bruno';
  assert not app.fn_cerrar_mi_equipo(pg_temp.u('d5')), 'ni la computadora del piso';
  assert app.fn_cerrar_mi_equipo(pg_temp.u('d3'));
  assert not app.fn_cerrar_mi_equipo(pg_temp.u('d3')), 'ya cerrado';
  assert (select count(*) from app.mis_equipos()) = 2;
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d3'))).revocada_en is not null;
  assert (pg_temp.s(pg_temp.u('d4'))).revocada_en is null;
  assert pg_temp.eventos(pg_temp.u('b1'), 'dispositivo_cerrado_por_persona', pg_temp.u('c1')) = 1;
end $$;

-- ── 3. Cambiar el PIN con el actual ────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  r record;
  i integer;
begin
  assert pg_temp.error_de(format('select app.fn_cambiar_pin(%L, %L)', '135792', pg_temp.ph(pg_temp.u('c1'), '258036'))) = '22023',
    'el PIN en claro no';
  select * into r from app.fn_cambiar_pin(pg_temp.ph(pg_temp.u('c1'), '000000'), pg_temp.ph(pg_temp.u('c1'), '258036'));
  assert r.resultado = 'incorrecto';
  select * into r from app.fn_cambiar_pin(pg_temp.ph(pg_temp.u('c1'), '135792'), pg_temp.ph(pg_temp.u('c1'), '258036'));
  assert r.resultado = 'ok', r.resultado;
  -- Cinco fallos pausan (clase propia), y durante la pausa ni el bueno sirve.
  for i in 1..5 loop
    select * into r from app.fn_cambiar_pin(pg_temp.ph(pg_temp.u('c1'), '000000'), pg_temp.ph(pg_temp.u('c1'), '369258'));
  end loop;
  select * into r from app.fn_cambiar_pin(pg_temp.ph(pg_temp.u('c1'), '258036'), pg_temp.ph(pg_temp.u('c1'), '369258'));
  assert r.resultado = 'pausado' and r.pausado_hasta > now(), 'pausado';
end $$;
reset role;
do $$
begin
  assert pg_temp.pin_ok(pg_temp.u('c1'), '258036') and not pg_temp.pin_ok(pg_temp.u('c1'), '135792'), 'el viejo ya no';
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_cambiado', pg_temp.u('c1')) = 1;
  assert pg_temp.pin_ok(pg_temp.u('c2'), '135792'), 'el de Bruno no cambia';
end $$;

-- ── 4. Quitar la huella de este equipo ─────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert app.fn_quitar_huella_aqui() = 1;
  assert app.fn_quitar_huella_aqui() = 0, 'ya no había';
  assert not (select huella from app.mis_equipos() where es_este);
  assert (select huella from app.mis_equipos() where sesion_id = pg_temp.u('d2')), 'la del otro equipo sigue';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'passkey_quitada', pg_temp.u('c1')) = 1;
end $$;

-- ── 5. Cerrar todos mis accesos ────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert app.fn_cerrar_todos_mis_accesos() = 2, 'd1 y d2';
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d1'))).revocada_en is not null and (pg_temp.s(pg_temp.u('d2'))).revocada_en is not null;
  assert (pg_temp.s(pg_temp.u('d4'))).revocada_en is null, 'Bruno sigue';
  assert (pg_temp.s(pg_temp.u('d8'))).revocada_en is null, 'la vecina sigue';
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is null and (pg_temp.s(pg_temp.u('d5'))).personal_declarado_id is null,
    'la computadora del piso sigue, sin su nombre';
  assert (select bloqueada_en is not null from privado.actividad_sesiones where sesion_id = pg_temp.u('d5'));
  assert not exists (select from privado.credenciales_webauthn where personal_id = pg_temp.u('c1') and revocada_en is null);
  assert exists (select from privado.credenciales_webauthn where personal_id = pg_temp.u('c8') and revocada_en is null);
  assert (select apagado_en is not null from privado.pines where personal_id = pg_temp.u('c1')), 'PIN apagado';
  assert (select apagado_en is null from privado.pines where personal_id = pg_temp.u('c8'));
  assert not exists (select from privado.enlaces_acceso where personal_id = pg_temp.u('c1') and revocado_en is null);
  assert not exists (select from privado.codigos_acceso where personal_id = pg_temp.u('c1') and anulado_en is null);
  assert not exists (select from privado.boletos_acceso where personal_id = pg_temp.u('c1') and vence_en > now());
  assert pg_temp.eventos(pg_temp.u('b1'), 'accesos_cerrados_por_persona', pg_temp.u('c1')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'accesos_cerrados_por_persona', null) = 1, 'aviso a la jefatura';
  assert pg_temp.avisos(pg_temp.u('b2'), 'accesos_cerrados_por_persona', null) = 0, 'nada a la vecina';
end $$;
-- Ya sin sesión, nada.
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select count(*) from app.mis_equipos()) = 0;
  assert pg_temp.error_de('select app.fn_cerrar_todos_mis_accesos()') = '42501';
end $$;
reset role;

rollback;
