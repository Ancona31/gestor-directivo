-- Pruebas de 1003–1004 (Acceso: registro con un enlace o un QR y bandeja de autorización). Dos
-- unidades: A (la que se prueba) y B (la vecina: su enlace no sirve en A, no ve ni autoriza nada
-- de A, y nada de A le llega).
-- · Todo servicio nace con su enlace vigente al azar; nunca queda sin uno.
-- · Sin sesión de jefatura: 42501 en todo lo de la bandeja. El formulario solo desde el servidor.
-- · El servicio sale siempre de la invitación. Código cambiado o apagado: 'apagado'.
-- · Una pendiente por teléfono; tope de 30 pendientes por servicio; 3 por teléfono al día.
-- · El PIN de una pendiente no entra (no hay persona con ese id). Autorizar crea la persona con
--   ese PIN y entra (comprobar_pin 'ok'); no autorizar lo borra; idempotente (lo resuelto se salta).
-- · Parecido a alguien del servicio (sin acentos ni mayúsculas).
-- · Tarea diaria: vencen a los 14 días (PIN a nulo) y se limpian a los 30; nada se borra.
-- · Privilegios.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000829' || n)::uuid $$;
create or replace function pg_temp.equipo(n integer) returns bytea
language sql as $$ select sha256(convert_to('equipo-829-' || n, 'UTF8')) $$;
create or replace function pg_temp.prehash(n integer) returns text
language sql as $$ select encode(sha256(convert_to('pin-829-' || n, 'UTF8')), 'hex') $$;
create or replace function pg_temp.invitacion(servicio uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select codigo from privado.invitaciones_registro where servicio_id = servicio and revocado_en is null
$$;
create or replace function pg_temp.sol(sid uuid) returns privado.solicitudes_acceso
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.solicitudes_acceso where id = sid
$$;
create or replace function pg_temp.solicitudes(servicio uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.solicitudes_acceso where servicio_id = servicio
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e where e.servicio_id = servicio and e.tipo = eventos.tipo
$$;
-- Solicitud como la manda el servidor (service_role).
create or replace function pg_temp.pedir(codigo text, sid uuid, nombre text, categoria text,
                                          grado text, rotante boolean, n integer) returns text
language sql as $$
  select app.fn_registrar_solicitud(codigo, sid, nombre, categoria, grado, rotante, pg_temp.prehash(n),
                                    pg_temp.equipo(n), null, case categoria when 'medico_base' then (82910000 + n)::text end)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1; jefe e1, cuenta f1; suplente e3, cuenta f3; residente c1 con su
--   teléfono d1; médico de base c2 «Luis Fernando Cámara Ruiz»). B (a2): Ortopedia B (b2; jefe
--   e2, cuenta f2).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 829'), (pg_temp.u('a2'), 'Hospital de prueba B 829');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values
  (pg_temp.u('f1'), false), (pg_temp.u('f2'), false), (pg_temp.u('f3'), false), (pg_temp.u('d1'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Prueba A', pg_temp.u('f3')),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Luis Fernando Cámara Ruiz', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '82900003'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), '82900004');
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

-- ── 1. Todo servicio nace con su enlace ────────────────────────────────────────
do $$
declare
  a text := pg_temp.invitacion(pg_temp.u('b1'));
  b text := pg_temp.invitacion(pg_temp.u('b2'));
begin
  assert a ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', a;
  assert b ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', b;
  assert a <> b;
  assert pg_temp.error_de(format('update privado.invitaciones_registro set revocado_en = now() where servicio_id = %L',
                                 pg_temp.u('b1'))) = '23514', 'nunca sin enlace';
  assert (select hospital from app.invitacion_de_codigo(a)) = 'Hospital de prueba A 829';
  assert (select servicio from app.invitacion_de_codigo(upper(a))) = 'Ortopedia A', 'sin importar mayúsculas';
  assert (select hospital_codigo from app.invitacion_de_codigo(a))
         = (select codigo from privado.codigos_hospital where unidad_id = pg_temp.u('a1') and revocado_en is null);
  assert not exists (select from app.invitacion_de_codigo('no-existe-0000'));
  assert not exists (select from app.invitacion_de_codigo(''));
end $$;

-- ── 2. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.invitacion_de_codigo(text)',
                           'app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid, text)',
                           'app.estado_de_mi_solicitud(text, bytea)', 'app.fn_retirar_solicitud(text, bytea)'] loop
    assert has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.invitacion_de_mi_servicio()', 'app.fn_invitacion_recibir(boolean)',
                           'app.fn_cambiar_invitacion()', 'app.solicitudes_de_mi_servicio()',
                           'app.fn_autorizar_solicitudes(uuid[], jsonb)', 'app.fn_rechazar_solicitudes(uuid[], jsonb)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.crear_invitacion_registro(uuid, uuid)', 'app.invitacion_vigente_de_codigo(text)',
                           'app.jefatura_de_la_sesion()', 'app.mantener_registro_servicio(uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  assert not has_table_privilege('authenticated', 'privado.solicitudes_acceso', 'SELECT');
  assert not has_table_privilege('service_role', 'privado.solicitudes_acceso', 'SELECT');
  assert not has_table_privilege('authenticated', 'privado.invitaciones_registro', 'SELECT');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.solicitudes_acceso'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.invitaciones_registro'::regclass);
end $$;

-- ── 3. El formulario (como el servidor) ────────────────────────────────────────
create temp table codigos on commit drop as
  select pg_temp.invitacion(pg_temp.u('b1')) as a, pg_temp.invitacion(pg_temp.u('b2')) as b;
grant select on codigos to public;
set local role service_role;
do $$
declare
  a text := (select a from codigos);
  b text := (select b from codigos);
begin
  -- Mariana (residente R2), Emilio (rotante), Luis (médico de base, se parece a uno que ya está).
  assert pg_temp.pedir(a, pg_temp.u('51'), '  Mariana   Euán Pech ', 'residente', 'R2', false, 1) = 'recibida';
  assert pg_temp.pedir(a, pg_temp.u('52'), 'Emilio Tun Cauich', 'residente', null, true, 2) = 'recibida';
  assert pg_temp.pedir(a, pg_temp.u('53'), 'Luis Camara Ruiz', 'medico_base', null, false, 3) = 'recibida';
  -- El mismo teléfono no manda otra mientras espera (no se dice nada más).
  assert pg_temp.pedir(a, pg_temp.u('54'), 'Otra Persona', 'residente', 'R1', false, 1) = 'ya_pendiente';
  -- Datos mal formados.
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('55'), 'Xy', 'residente', 'R1', false)) = '22023', 'nombre corto';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('55'), 'Nombre Bien', 'jefe', null, false)) = '22023', 'categoría';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('55'), 'Nombre Bien', 'residente', null, false)) = '22023', 'residente sin grado';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('55'), 'Nombre Bien', 'residente', 'R9', true)) = '22023', 'grado que no existe';
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('55'), 'Nombre Bien', 'medico_base', 'R2', false)) = '22023', 'base con grado';
  assert pg_temp.error_de(format('select app.fn_registrar_solicitud(%L, %L, %L, %L, %L, false, %L, %L)', a, pg_temp.u('55'), 'Nombre Bien', 'medico_base', null, 'nopin', pg_temp.equipo(9))) = '22023', 'PIN';
  -- Un id que ya es de alguien no sirve.
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L, %L, %L, %L, %L, 9)', a, pg_temp.u('c1'), 'Nombre Bien', 'medico_base', null, false)) = '22023', 'id de alguien';
  -- Código que no existe: 'apagado', y nada se escribe.
  assert pg_temp.pedir('zzzz-zzzz-zzzz', pg_temp.u('56'), 'Nadie Nunca', 'medico_base', null, false, 10) = 'apagado';
  -- La vecina con su propio código: queda en su servicio.
  assert pg_temp.pedir(b, pg_temp.u('61'), 'Bruno Vecino', 'residente', 'R3', false, 20) = 'recibida';
  -- Su estado lo ve solo ese teléfono y solo con el código de su servicio.
  assert (select estado from app.estado_de_mi_solicitud(a, pg_temp.equipo(1))) = 'pendiente';
  assert (select nombre from app.estado_de_mi_solicitud(a, pg_temp.equipo(1))) = 'Mariana Euán Pech';
  assert not exists (select from app.estado_de_mi_solicitud(b, pg_temp.equipo(1))), 'con el código de B, nada de A';
  assert not exists (select from app.estado_de_mi_solicitud(a, pg_temp.equipo(20))), 'con el código de A, nada de B';
  assert not exists (select from app.estado_de_mi_solicitud(a, pg_temp.equipo(77)));
end $$;
reset role;
do $$
begin
  assert (pg_temp.sol(pg_temp.u('51'))).servicio_id = pg_temp.u('b1') and (pg_temp.sol(pg_temp.u('51'))).unidad_id = pg_temp.u('a1');
  assert (pg_temp.sol(pg_temp.u('61'))).servicio_id = pg_temp.u('b2') and (pg_temp.sol(pg_temp.u('61'))).unidad_id = pg_temp.u('a2');
  assert (pg_temp.sol(pg_temp.u('51'))).nombre_buscable = 'mariana euan pech';
  assert (pg_temp.sol(pg_temp.u('51'))).pin_hash like '$2%', 'el PIN se guarda con bcrypt';
  assert not exists (select from privado.solicitudes_acceso where id = pg_temp.u('54'));
  assert pg_temp.solicitudes(pg_temp.u('b1')) = 3 and pg_temp.solicitudes(pg_temp.u('b2')) = 1;
  assert pg_temp.eventos(pg_temp.u('b1'), 'solicitud_recibida') = 3;
  assert pg_temp.eventos(pg_temp.u('b2'), 'solicitud_recibida') = 1;
  assert not exists (select from privado.limites_intentos where clave like 'registro_equipo:%'
                       and clave like '%' || encode(pg_temp.equipo(10), 'hex')), 'con código inexistente no se escribe nada';
end $$;

-- ── 4. El PIN de una pendiente no entra ────────────────────────────────────────
do $$
declare
  h text := (select codigo from privado.codigos_hospital where unidad_id = pg_temp.u('a1') and revocado_en is null);
begin
  assert app.comprobar_pin(pg_temp.u('51'), 'otros', pg_temp.prehash(1)) = 'incorrecto';
  assert (select resultado from app.entrar_con_pin(h, pg_temp.u('51'), pg_temp.prehash(1), pg_temp.equipo(1),
                                                    'prueba', '10.8.29.1')) = 'incorrecto';
  assert not exists (select from privado.pines where personal_id = pg_temp.u('51'));
end $$;

-- ── 5. Sin sesión de jefatura, nada ────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$ begin
  assert pg_temp.error_de('select * from app.solicitudes_de_mi_servicio()') = '42501', 'sin sesión';
  assert pg_temp.error_de('select * from app.invitacion_de_mi_servicio()') = '42501', 'sin sesión';
  assert pg_temp.error_de(format('select app.fn_autorizar_solicitudes(array[%L]::uuid[])', pg_temp.u('51'))) = '42501';
  assert pg_temp.error_de('select app.fn_invitacion_recibir(false)') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin
  assert pg_temp.error_de('select * from app.solicitudes_de_mi_servicio()') = '42501', 'residente';
  assert pg_temp.error_de(format('select app.fn_rechazar_solicitudes(array[%L]::uuid[])', pg_temp.u('51'))) = '42501';
end $$;

-- ── 6. La vecina no ve ni toca nada de A ───────────────────────────────────────
select pg_temp.como(pg_temp.u('f2'));
do $$ begin
  assert (select count(*) from app.solicitudes_de_mi_servicio()) = 1;
  assert (select nombre from app.solicitudes_de_mi_servicio()) = 'Bruno Vecino';
  assert app.fn_autorizar_solicitudes(array[pg_temp.u('51'), pg_temp.u('52')]) = 0;
  assert app.fn_rechazar_solicitudes(array[pg_temp.u('53')]) = 0;
  assert (select esperan from app.invitacion_de_mi_servicio()) = 1;
  assert (select codigo from app.invitacion_de_mi_servicio()) = (select b from codigos);
end $$;
reset role;
do $$ begin
  assert (pg_temp.sol(pg_temp.u('51'))).estado = 'pendiente';
  assert (pg_temp.sol(pg_temp.u('53'))).estado = 'pendiente';
end $$;

-- ── 7. La bandeja de A ─────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f3'));  -- la suplente también (decisión de Ángel, 17 dic)
do $$
declare
  r record;
begin
  assert (select count(*) from app.solicitudes_de_mi_servicio()) = 3;
  assert not exists (select from app.solicitudes_de_mi_servicio() where id = pg_temp.u('61')), 'la suplente de A no ve B';
  assert app.fn_rechazar_solicitudes(array[pg_temp.u('61')]) = 0, 'la suplente de A no toca B';
  assert (select esperan from app.invitacion_de_mi_servicio()) = 3;
  select * into r from app.solicitudes_de_mi_servicio() where id = pg_temp.u('53');
  assert r.parecido_nombre = 'Luis Fernando Cámara Ruiz' and r.parecido_tipo = 'medico_base'
         and not r.parecido_es_solicitud, 'se parece a alguien del servicio';
  select * into r from app.solicitudes_de_mi_servicio() where id = pg_temp.u('51');
  assert r.parecido_nombre is null and r.categoria = 'residente' and r.grado = 'R2' and not r.rotante;
  select * into r from app.solicitudes_de_mi_servicio() where id = pg_temp.u('52');
  assert r.grado is null and r.rotante;
end $$;

-- Autorizar (un toque): Mariana. Idempotente.
do $$ begin
  assert pg_temp.error_de(format('select app.fn_autorizar_solicitudes(array[%L]::uuid[])', pg_temp.u('51'))) = '22023', 'con su guardia (1422)';
  assert app.fn_autorizar_residente(pg_temp.u('51'), 'R2') = 1;
  assert app.fn_autorizar_residente(pg_temp.u('51'), 'R2') = 0 and app.fn_autorizar_solicitudes(array[pg_temp.u('51')]) = 0, 'lo ya resuelto se salta';
  -- No autorizar: Emilio.
  assert app.fn_rechazar_solicitudes(array[pg_temp.u('52')]) = 1;
  assert app.fn_rechazar_solicitudes(array[pg_temp.u('52')]) = 0;
  assert app.fn_autorizar_solicitudes(array[pg_temp.u('61')]) = 0, 'la de B, desde A, no';
  assert (select count(*) from app.solicitudes_de_mi_servicio() where estado = 'pendiente') = 1;
  assert (select count(*) from app.solicitudes_de_mi_servicio() where estado = 'rechazada') = 1;
  assert (select esperan from app.invitacion_de_mi_servicio()) = 1;
  assert pg_temp.error_de('select app.fn_autorizar_solicitudes(array[]::uuid[])') = '22023';
end $$;
reset role;
do $$
declare
  p public.personal;
  r public.residentes;
begin
  select * into p from public.personal where id = pg_temp.u('51');
  assert p.nombre_completo = 'Mariana Euán Pech' and p.tipo = 'residente' and p.activo
         and p.servicio_id = pg_temp.u('b1') and p.unidad_id = pg_temp.u('a1');
  select * into r from public.residentes where personal_id = pg_temp.u('51');
  assert r.grado = 'R2' and not r.rotante;
  assert (pg_temp.sol(pg_temp.u('51'))).estado = 'autorizada' and (pg_temp.sol(pg_temp.u('51'))).pin_hash is null
         and (pg_temp.sol(pg_temp.u('51'))).resuelta_por = pg_temp.u('e3');
  -- Su PIN, el que creó al pedir acceso, ya sirve; otro no.
  assert app.comprobar_pin(pg_temp.u('51'), 'otros', pg_temp.prehash(1)) = 'ok';
  assert app.comprobar_pin(pg_temp.u('51'), 'otros', pg_temp.prehash(2)) = 'incorrecto';
  -- Al no autorizar, el PIN se borra.
  assert (pg_temp.sol(pg_temp.u('52'))).estado = 'rechazada' and (pg_temp.sol(pg_temp.u('52'))).pin_hash is null;
  assert not exists (select from public.personal where id = pg_temp.u('52'));
  assert pg_temp.eventos(pg_temp.u('b1'), 'solicitud_autorizada') = 1;
  assert pg_temp.eventos(pg_temp.u('b1'), 'solicitud_rechazada') = 1;
  assert pg_temp.eventos(pg_temp.u('b2'), 'solicitud_autorizada') = 0;
  assert (pg_temp.sol(pg_temp.u('61'))).estado = 'pendiente', 'la de B sigue igual';
end $$;
set local role service_role;
do $$ begin
  assert (select estado from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(1))) = 'autorizada';
  assert (select persona from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(1))) = pg_temp.u('51');
  assert (select estado from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(2))) = 'rechazada';
  assert (select persona from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(2))) is null;
end $$;
reset role;

-- «Autorizar de todos modos» a una no autorizada: entra a la lista, sin PIN (le toca un código).
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  assert app.fn_autorizar_residente(pg_temp.u('52'), 'R3', p_inicio => current_date, p_fin => current_date + 60) = 1;
end $$;
reset role;
do $$ begin
  assert exists (select from public.personal where id = pg_temp.u('52') and tipo = 'residente');
  assert (select rotante from public.residentes where personal_id = pg_temp.u('52'));
  assert not exists (select from privado.pines where personal_id = pg_temp.u('52'));
end $$;

-- ── 8. Interruptor y cambio de enlace ──────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f3'));
do $$ begin
  assert app.fn_invitacion_recibir(false) = false;
  assert not (select recibe from app.invitacion_de_mi_servicio());
  assert pg_temp.error_de('select app.fn_cambiar_invitacion()') = '42501', 'la suplente no cambia el enlace';
end $$;
reset role;
set local role service_role;
do $$ begin
  assert pg_temp.pedir((select a from codigos), pg_temp.u('57'), 'Rosa Apagado', 'medico_base', null, false, 30) = 'apagado';
  assert not (select recibe from app.invitacion_de_codigo((select a from codigos)));
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  nuevo text;
begin
  perform app.fn_invitacion_recibir(true);
  nuevo := app.fn_cambiar_invitacion();
  assert nuevo <> (select a from codigos) and (select codigo from app.invitacion_de_mi_servicio()) = nuevo;
  assert (select recibe from app.invitacion_de_mi_servicio()), 'conserva el interruptor';
  assert pg_temp.error_de('select app.fn_cambiar_invitacion()') = '55000', 'una vez al día';
end $$;
reset role;
set local role service_role;
do $$ begin
  assert not exists (select from app.invitacion_de_codigo((select a from codigos))), 'el anterior ya no sirve';
  assert pg_temp.pedir((select a from codigos), pg_temp.u('57'), 'Rosa Vieja', 'medico_base', null, false, 31) = 'apagado';
  -- Quien ya pidió con el anterior sigue viendo cómo va.
  assert (select estado from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(3))) = 'pendiente';
  -- Retirar la suya.
  assert app.fn_retirar_solicitud((select a from codigos), pg_temp.equipo(3));
  assert not app.fn_retirar_solicitud((select a from codigos), pg_temp.equipo(3));
  assert (select estado from app.estado_de_mi_solicitud((select a from codigos), pg_temp.equipo(3))) = 'retirada';
end $$;
reset role;
do $$ begin
  assert (pg_temp.sol(pg_temp.u('53'))).pin_hash is null;
  assert pg_temp.invitacion(pg_temp.u('b2')) = (select b from codigos), 'el de B no cambia';
end $$;

-- ── 9. Tope de 30 pendientes y 3 por teléfono al día ───────────────────────────
set local role service_role;
do $$
declare
  c text := pg_temp.invitacion(pg_temp.u('b1'));
  i integer;
begin
  for i in 1 .. 30 loop
    assert pg_temp.pedir(c, gen_random_uuid(), 'Persona Tope ' || i, 'residente', 'R1', false, 100 + i) = 'recibida', i::text;
  end loop;
  assert pg_temp.pedir(c, gen_random_uuid(), 'Persona Treinta Uno', 'residente', 'R1', false, 200) = 'lleno';
  assert (select lleno from app.invitacion_de_codigo(c));
  -- La vecina no se llena por A.
  assert pg_temp.pedir((select b from codigos), gen_random_uuid(), 'Bea Vecina', 'medico_base', null, false, 201) = 'recibida';
end $$;
reset role;
do $$ begin
  assert (select count(*) from privado.solicitudes_acceso where servicio_id = pg_temp.u('b1') and estado = 'pendiente') = 30;
  -- Un teléfono que ya mandó 3 hoy (aunque las haya retirado) espera a mañana.
  update privado.solicitudes_acceso set estado = 'retirada', resuelta_en = now()
   where servicio_id = pg_temp.u('b1') and estado = 'pendiente' and nombre like 'Persona Tope%';
end $$;
set local role service_role;
do $$
declare
  c text := pg_temp.invitacion(pg_temp.u('b1'));
begin
  assert pg_temp.pedir(c, gen_random_uuid(), 'Tercia Uno', 'residente', 'R1', false, 300) = 'recibida';
  perform app.fn_retirar_solicitud(c, pg_temp.equipo(300));
  assert pg_temp.pedir(c, gen_random_uuid(), 'Tercia Dos', 'residente', 'R1', false, 300) = 'recibida';
  perform app.fn_retirar_solicitud(c, pg_temp.equipo(300));
  assert pg_temp.pedir(c, gen_random_uuid(), 'Tercia Tres', 'residente', 'R1', false, 300) = 'recibida';
  perform app.fn_retirar_solicitud(c, pg_temp.equipo(300));
  assert pg_temp.pedir(c, gen_random_uuid(), 'Tercia Cuatro', 'residente', 'R1', false, 300) = 'demasiadas';
end $$;
reset role;

-- ── 10. Tarea diaria: vencer a los 14 días y limpiar a los 30 ─────────────────
do $$
declare
  c text := pg_temp.invitacion(pg_temp.u('b1'));
  antes bigint := (select count(*) from privado.solicitudes_acceso);
begin
  perform app.fn_registrar_solicitud(c, pg_temp.u('71'), 'Vieja Pendiente', 'medico_base', null, false,
                                     pg_temp.prehash(400), pg_temp.equipo(400), null, '82910400');
  update privado.solicitudes_acceso set creada_en = now() - interval '15 days' where id = pg_temp.u('71');
  update privado.solicitudes_acceso set resuelta_en = now() - interval '31 days' where id = pg_temp.u('52');
  -- La de B, igual de vieja: la tarea de A no la toca.
  update privado.solicitudes_acceso set creada_en = now() - interval '15 days' where id = pg_temp.u('61');
  perform app.mantener_registro_servicio(pg_temp.u('b1'));
  assert (pg_temp.sol(pg_temp.u('71'))).estado = 'vencida' and (pg_temp.sol(pg_temp.u('71'))).pin_hash is null;
  assert (pg_temp.sol(pg_temp.u('52'))).nombre is null and (pg_temp.sol(pg_temp.u('52'))).equipo is null
         and (pg_temp.sol(pg_temp.u('52'))).limpiada_en is not null, 'limpia a los 30 días';
  assert (pg_temp.sol(pg_temp.u('51'))).nombre is not null, 'la reciente se queda';
  assert (pg_temp.sol(pg_temp.u('61'))).estado = 'pendiente', 'la de B no se toca';
  assert (select count(*) from privado.solicitudes_acceso) = antes + 1, 'nada se borra';
  assert pg_temp.eventos(pg_temp.u('b1'), 'solicitud_vencida') = 1;
  -- La tarea completa (todos los servicios) también la pasa por B.
  perform app.mantener_accesos();
  assert (pg_temp.sol(pg_temp.u('61'))).estado = 'vencida';
end $$;

-- ── 11. Un servicio nuevo nace con su enlace ───────────────────────────────────
do $$ begin
  insert into public.servicios (id, unidad_id, nombre, clave)
  values (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia');
  assert pg_temp.invitacion(pg_temp.u('b3')) is not null;
end $$;

rollback;
