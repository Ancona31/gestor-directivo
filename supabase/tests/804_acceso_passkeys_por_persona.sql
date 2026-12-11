-- Pruebas de 0804 (acceso, passkeys por persona y reconocibles; olvido del PIN con huella). Dos
-- unidades: A (la que se prueba) y B (la vecina: su sesión no usa passkeys de A, su código de
-- hospital no encuentra credenciales de A).
-- · La passkey es de la persona: registrada en un equipo, desbloquea otro de la misma persona;
--   nunca el de otra persona ni una sesión en 'requiere_pin'; el contador debe subir.
-- · Registrar exige sesión personal no cerrada ni en 'requiere_pin'; el manejador (userHandle) es
--   uno por persona, de 32 bytes, solo con el equipo desbloqueado.
-- · Equipo nuevo: persona_de_credencial y entrar_con_passkey solo en la unidad del código del
--   hospital; boleto → sesión con origen 'passkey'; acceso terminado solo tras passkey válida.
-- · Olvido con huella: la firma autoriza 5 min a esa sesión (aunque esté bloqueada); el PIN nuevo
--   la desbloquea, limpia fallos y avisa; un solo uso.
-- · Cerrar un equipo no revoca la passkey; la baja sí (no la cuenta del jefe).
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
language sql as $$ select ('00000000-0000-0000-0000-0000000804' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-804', 'sha256'), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-804-' || n, 'UTF8')) $$;
create or replace function pg_temp.s(id uuid) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.sesiones_dispositivo x where x.id = s.id
$$;
create or replace function pg_temp.estado(id uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select app.estado_de_sesion(x) from public.sesiones_dispositivo x where x.id = estado.id
$$;
create or replace function pg_temp.cred(id text) returns privado.credenciales_webauthn
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.credenciales_webauthn c where c.id = cred.id
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo and n.destinatario_id = avisos.destinatario
$$;
-- Una sesión por persona (como la que deja el servidor tras un boleto).
create or replace function pg_temp.equipo(persona uuid, usuario uuid, nombre text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select (app.canjear_boleto(app.emitir_boleto(persona, 'pin', pg_temp.eq(nombre), nombre, null), usuario, true,
                             pg_temp.eq(nombre))).id
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1, hgz-prueba-804-a): jefa e1 (cuenta f1); residentes c1 (PIN 6), c2 (rotación
--   terminada), médico de base c4. Equipos de c1: d1 y d2; de c2: d3; de c4: d4; piso d9.
-- B (a2/b2, hgz-prueba-804-b): residente c8, equipo d8.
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
  (pg_temp.u('a1'), 'hgz-prueba-804-a'), (pg_temp.u('a2'), 'hgz-prueba-804-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '80400001');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c1'), crypt(pg_temp.ph(pg_temp.u('c1'), '135792'), gen_salt('bf', 4)), 2, 1);
select pg_temp.equipo(pg_temp.u('c1'), pg_temp.u('d1'), 'tel1'), pg_temp.equipo(pg_temp.u('c1'), pg_temp.u('d2'), 'tel2'),
       pg_temp.equipo(pg_temp.u('c2'), pg_temp.u('d3'), 'tel3'), pg_temp.equipo(pg_temp.u('c4'), pg_temp.u('d4'), 'tel4'),
       pg_temp.equipo(pg_temp.u('c8'), pg_temp.u('d8'), 'tel8');
select (app.canjear_enlace(app.crear_enlace_piso(pg_temp.u('b1')), pg_temp.u('d9'), 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('service_role', 'app.manejador_webauthn(uuid)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.passkey_usada(text, uuid, bigint)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.persona_de_credencial(text, text)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.entrar_con_passkey(text, text, bigint, bytea, text, inet)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.passkey_para_olvido(text, uuid, bigint)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_olvide_con_passkey(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.passkey_usada(text, uuid, bigint)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.entrar_con_passkey(text, text, bigint, bytea, text, inet)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.passkey_para_olvido(text, uuid, bigint)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_olvide_con_passkey(text)', 'EXECUTE');
  assert to_regprocedure('app.passkey_usada_dispositivo(text, uuid, bigint)') is null, 'retirada';
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.manejadores_webauthn'::regclass);
  assert not has_table_privilege('service_role', 'privado.manejadores_webauthn', 'SELECT');
  -- Dueño: persona o cuenta, exactamente uno.
  assert pg_temp.error_de(format($q$insert into privado.credenciales_webauthn (id, llave_publica) values (%L, '\x01')$q$,
                                 'credencial-sin-dueno-01')) = '23514';
  assert pg_temp.error_de(format($q$insert into privado.credenciales_webauthn (id, personal_id, auth_user_id, llave_publica)
                                    values (%L, %L, %L, '\x01')$q$, 'credencial-dos-duenos', pg_temp.u('c1'), pg_temp.u('f1'))) = '23514';
end $$;

-- ── 1. Manejador y registro ────────────────────────────────────────────────────
set local role service_role;
do $$
declare
  m bytea;
begin
  m := app.manejador_webauthn(pg_temp.u('d1'));
  assert octet_length(m) = 32;
  assert app.manejador_webauthn(pg_temp.u('d2')) = m, 'uno por persona, desde cualquiera de sus equipos';
  assert app.manejador_webauthn(pg_temp.u('d8')) <> m, 'la vecina tiene el suyo';
  assert pg_temp.error_de(format('select app.manejador_webauthn(%L)', pg_temp.u('d9'))) = '42501', 'el piso no';
  assert pg_temp.error_de(format('select app.manejador_webauthn(%L)', gen_random_uuid())) = '42501';

  perform app.passkey_registrar('credencial-c1-tel1', pg_temp.u('d1'), null, '\x01'::bytea, 5, '{internal}');
  perform app.passkey_registrar('credencial-c4-tel4', pg_temp.u('d4'), null, '\x04'::bytea, 0, '{internal}');
  perform app.passkey_registrar('credencial-c8-tel8', pg_temp.u('d8'), null, '\x08'::bytea, 0, '{internal}');
  perform app.passkey_registrar('credencial-c2-tel3', pg_temp.u('d3'), null, '\x02'::bytea, 0, '{}');
  perform app.passkey_registrar('credencial-cuenta-jefa', null, pg_temp.u('f1'), '\x0e'::bytea, 0, '{}');
  assert (pg_temp.cred('credencial-c1-tel1')).personal_id = pg_temp.u('c1');
  assert (pg_temp.cred('credencial-c1-tel1')).sesion_id = pg_temp.u('d1'), 'dónde se registró';
  assert (pg_temp.cred('credencial-cuenta-jefa')).personal_id is null;
  assert pg_temp.error_de(format($q$select app.passkey_registrar('credencial-piso-0001', %L, null, '\x09', 0, '{}')$q$,
                                 pg_temp.u('d9'))) = '42501', 'la computadora del piso no registra';

  -- Con sesión: todas las de su persona (no las de otros ni la cuenta).
  assert (select array_agg(id) from app.passkeys_de(pg_temp.u('d2'), null)) = array['credencial-c1-tel1'];
  assert (select array_agg(id) from app.passkeys_de(null, pg_temp.u('f1'))) = array['credencial-cuenta-jefa'];
  assert (select count(*) from app.passkeys_de(pg_temp.u('d8'), null)) = 1, 'la vecina, solo la suya';
end $$;
reset role;

-- ── 2. Desbloquear otro equipo de la misma persona ─────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
select app.fn_bloquear_ahora();
reset role;
set local role service_role;
do $$
begin
  assert pg_temp.estado(pg_temp.u('d2')) = 'bloqueada';
  assert not app.passkey_usada('credencial-c4-tel4', pg_temp.u('d2'), 1), 'la de otra persona no';
  assert not app.passkey_usada('credencial-c8-tel8', pg_temp.u('d2'), 1), 'ni la de la vecina';
  assert not app.passkey_usada('credencial-c1-tel1', pg_temp.u('d8'), 9), 'ni la de A en el equipo de B';
  assert not app.passkey_usada('credencial-c1-tel1', pg_temp.u('d2'), 5), 'el contador debe subir';
  assert app.passkey_usada('credencial-c1-tel1', pg_temp.u('d2'), 6), 'registrada en d1, abre d2';
  assert pg_temp.estado(pg_temp.u('d2')) = 'vigente';
  assert not app.passkey_usada('credencial-c1-tel1', pg_temp.u('d2'), 6), 'repetida';
  assert not app.passkey_usada('credencial-cuenta-jefa', pg_temp.u('d2'), 1), 'la cuenta del jefe no abre equipos';
end $$;
reset role;
-- En 'requiere_pin' (30 días sin entrar) la huella no abre; registrar tampoco.
update public.sesiones_dispositivo set creado_en = now() - interval '31 days', ultimo_uso_en = now() - interval '31 days'
 where id = pg_temp.u('d1');
update privado.actividad_sesiones set actividad_en = now() - interval '31 days', desbloqueada_en = now() - interval '31 days'
 where sesion_id = pg_temp.u('d1');
set local role service_role;
do $$
begin
  assert pg_temp.estado(pg_temp.u('d1')) = 'requiere_pin';
  assert not app.passkey_usada('credencial-c1-tel1', pg_temp.u('d1'), 7);
  assert pg_temp.error_de(format($q$select app.passkey_registrar('credencial-c1-tel1-b', %L, null, '\x01', 0, '{}')$q$,
                                 pg_temp.u('d1'))) = '42501';
  assert pg_temp.error_de(format('select app.manejador_webauthn(%L)', pg_temp.u('d1'))) = '42501';
end $$;
reset role;

-- ── 3. Entrar con passkey en un equipo nuevo ───────────────────────────────────
set local role service_role;
do $$
declare
  r record;
  s public.sesiones_dispositivo;
begin
  r := app.persona_de_credencial('hgz-prueba-804-a', 'credencial-c1-tel1');
  assert r.personal_id = pg_temp.u('c1') and r.llave_publica = '\x01'::bytea and r.contador = 6
     and r.manejador = app.manejador_webauthn(pg_temp.u('d2'));
  assert not exists (select from app.persona_de_credencial('hgz-prueba-804-b', 'credencial-c1-tel1')), 'otra unidad';
  assert not exists (select from app.persona_de_credencial('hgz-prueba-804-a', 'credencial-cuenta-jefa')), 'la cuenta no';
  assert not exists (select from app.persona_de_credencial('no-existe', 'credencial-c1-tel1'));

  assert pg_temp.error_de(format('select app.entrar_con_passkey(%L, %L, 7, %L, null, null)', 'hgz-prueba-804-a',
                                 'credencial-c1-tel1', '\x00'::bytea)) = '22023';
  r := app.entrar_con_passkey('hgz-prueba-804-b', 'credencial-c1-tel1', 7, pg_temp.eq('nuevo'), 'Nuevo', null);
  assert r.resultado = 'no_valida' and r.boleto is null, 'con el código de B no';
  r := app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-c1-tel1', 6, pg_temp.eq('nuevo'), 'Nuevo', null);
  assert r.resultado = 'no_valida', 'contador que no sube';
  r := app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-no-existe-01', 1, pg_temp.eq('nuevo'), 'Nuevo', null);
  assert r.resultado = 'no_valida';
  r := app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-c1-tel1', 7, pg_temp.eq('nuevo'), 'Nuevo', null);
  assert r.resultado = 'ok' and r.boleto is not null;
  s := app.canjear_boleto(r.boleto, pg_temp.u('d5'), true, pg_temp.eq('nuevo'));
  assert s.origen = 'passkey' and s.personal_declarado_id = pg_temp.u('c1') and s.unidad_id = pg_temp.u('a1');
  assert not s.recordado, 'd1 (en requiere PIN) y d2 ocupan los 2 lugares';
end $$;
reset role;
-- c2: su rotación terminó ayer.
update public.residentes set rotante = true, fin_rotacion = app.hoy_del_servicio(servicio_id) - 1
 where personal_id = pg_temp.u('c2');
set local role service_role;
do $$
declare
  r record;
begin
  r := app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-c2-tel3', 0, pg_temp.eq('nuevo2'), 'Nuevo', null);
  assert r.resultado = 'terminado' and r.boleto is null;
  r := app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-c2-tel3x', 0, pg_temp.eq('nuevo2'), 'Nuevo', null);
  assert r.resultado = 'no_valida';
end $$;
reset role;

-- ── 4. Olvidé mi PIN, con huella ───────────────────────────────────────────────
-- d2 bloqueado; c1 con 5 fallos desde equipos desconocidos (pausada).
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
select app.fn_bloquear_ahora();
do $$
begin
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', pg_temp.ph(pg_temp.u('c1'), '975310'))) = '42501',
    'sin huella, no';
end $$;
reset role;
insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase, tandas, fallos_desde_ok, pausado_hasta)
values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'otros', 1, 5, now() + interval '10 minutes');
set local role service_role;
do $$
begin
  assert not app.passkey_para_olvido('credencial-c4-tel4', pg_temp.u('d2'), 9), 'la de otra persona no';
  assert not app.passkey_para_olvido('credencial-c1-tel1', pg_temp.u('d8'), 9), 'ni en el equipo de la vecina';
  assert not app.passkey_para_olvido('credencial-c1-tel1', pg_temp.u('d2'), 7), 'contador que no sube';
  assert app.passkey_para_olvido('credencial-c1-tel1', pg_temp.u('d2'), 8);
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', pg_temp.ph(pg_temp.u('c8'), '975310'))) = '42501',
    'la autorización es de d2, no de la vecina';
end $$;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (app.sesion()).id is null, 'sigue bloqueado';
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', '975310')) = '22023';
  perform app.fn_olvide_con_passkey(pg_temp.ph(pg_temp.u('c1'), '975310'));
  assert (app.sesion()).id = pg_temp.u('d2'), 'el PIN nuevo lo desbloquea';
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', pg_temp.ph(pg_temp.u('c1'), '111111'))) = '42501',
    'un solo uso';
  assert (app.fn_desbloquear_con_pin(pg_temp.ph(pg_temp.u('c1'), '975310'))).resultado = 'ok';
end $$;
reset role;
do $$
begin
  assert (select pausado_hasta is null and fallos_desde_ok = 0 from privado.pin_fallos
           where personal_id = pg_temp.u('c1') and clase = 'otros'), 'PIN nuevo: sin fallos';
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_cambiado', pg_temp.u('c1')) = 1, 'aviso a la persona';
  assert exists (select from public.eventos_acceso where personal_id = pg_temp.u('c1') and tipo = 'pin_definido'
                   and detalle = 'olvido con huella');
end $$;
set local role service_role;
do $$
begin
  assert (app.entrar_con_pin('hgz-prueba-804-a', pg_temp.u('c1'), pg_temp.ph(pg_temp.u('c1'), '975310'),
                             pg_temp.eq('otro'), 'Otro', null)).resultado = 'ok', 'el PIN nuevo vale en un equipo nuevo';
end $$;
reset role;

-- ── 5. Cerrar un equipo no revoca la passkey; la baja sí ───────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert app.fn_cerrar_mi_dispositivo(pg_temp.u('d1'));
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d1'))).revocada_en is not null;
  assert (pg_temp.cred('credencial-c1-tel1')).revocada_en is null, 'su passkey sigue';
  -- Baja de c4 (como su jefa): sus equipos y su passkey; la cuenta de la jefa, intacta.
  update public.personal set activo = false where id = pg_temp.u('c4');
  assert (pg_temp.cred('credencial-c4-tel4')).revocada_en is not null;
  assert (pg_temp.s(pg_temp.u('d4'))).revocada_en is not null;
  assert (pg_temp.cred('credencial-cuenta-jefa')).revocada_en is null;
  assert (pg_temp.cred('credencial-c8-tel8')).revocada_en is null, 'la vecina, intacta';
  assert (pg_temp.cred('credencial-c1-tel1')).revocada_en is null;
end $$;
set local role service_role;
do $$
begin
  assert not exists (select from app.persona_de_credencial('hgz-prueba-804-a', 'credencial-c4-tel4')), 'revocada';
  assert (app.entrar_con_passkey('hgz-prueba-804-a', 'credencial-c4-tel4', 5, pg_temp.eq('x'), 'X', null)).resultado = 'no_valida';
end $$;
reset role;

rollback;
