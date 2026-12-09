-- Pruebas del módulo de acceso (0080–0083): máximo de dispositivos y enlace agotado, dispositivo
-- nuevo con aviso, bloqueo real en el servidor (15 min, Bloquear ahora), PIN (hash, intentos,
-- bloqueo de 10 min, desbloquear y restablecer por el jefe), computadora del piso (nombre + PIN,
-- autoría, 3 min, Terminar), rotantes y 30 días sin entrar, passkeys (retos de un solo uso),
-- cuenta del jefe (segundo factor, suplente, instalación), avisos (ráfaga, alta) y que residente
-- y médico de base capturan igual. La concurrencia del PIN y del máximo está en
-- concurrencia_acceso.sh (j–k).
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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

-- Prehash del PIN como el del servidor (HMAC-SHA256 con una pimienta de prueba, 0802).
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-080', 'sha256'), 'hex') $$;
-- Computadora del piso con nombre + PIN de 6 (0802): solo el resultado.
create or replace function pg_temp.piso(persona uuid, pin text) returns text
language sql as $$ select (app.fn_desbloquear_piso(persona, pg_temp.ph(persona, pin))).resultado $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.claims(sesion_auth uuid) returns void
language sql as $$ select set_config('request.jwt.claims', coalesce(json_build_object('session_id', sesion_auth)::text, ''), true) $$;
-- Hace "viejo" el último uso de una sesión (simula el paso del tiempo).
create or replace function pg_temp.envejecer(sesion uuid, hace interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update public.sesiones_dispositivo set creado_en = now() - hace, ultimo_uso_en = now() - hace where id = sesion;
  update privado.actividad_sesiones set actividad_en = now() - hace,
         desbloqueada_en = case when desbloqueada_en is null then null else now() - hace end
   where sesion_id = sesion;
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.avisos(tipo text, destinatario uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.tipo = avisos.tipo
     and n.servicio_id = '00000000-0000-0000-0000-0000000080b1'
     and n.destinatario_id is not distinct from avisos.destinatario
$$;
create or replace function pg_temp.eventos(tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e where e.tipo = eventos.tipo
     and e.servicio_id = '00000000-0000-0000-0000-0000000080b1'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values ('00000000-0000-0000-0000-0000000080a1', 'Hospital acceso');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000080b1', '00000000-0000-0000-0000-0000000080a1', 'Ortopedia acceso', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000080b1', '00000000-0000-0000-0000-0000000080a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000080f1', false), ('00000000-0000-0000-0000-0000000080f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-00000000800' || n)::uuid, true from generate_series(1, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000080c1', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', 'jefe', 'Jefe Acceso', '00000000-0000-0000-0000-0000000080f1'),
  ('00000000-0000-0000-0000-0000000080e1', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', 'residente', 'Residente Uno', null),
  ('00000000-0000-0000-0000-0000000080e2', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', 'medico_base', 'Médico Dos', null),
  ('00000000-0000-0000-0000-0000000080e3', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', 'residente', 'Residente Rotante', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000080e1', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', null, 'R1');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000080e2', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', '77080002', null, null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000080e3', '00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1', null, 'R2');

-- Lo que Storage guarda al subir (sustituto en Postgres simple, como en 077).
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

create temp table t (nombre text primary key, valor text);
-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on t to authenticated, service_role;

-- ── 1. Máximo de dispositivos y enlace agotado ─────────────────────────────────
insert into t values ('uno', app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e1'));
select (app.canjear_enlace((select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-000000008001', 'Teléfono', null)).id;
-- Volver a abrirlo en el mismo dispositivo no gasta un lugar (reemplaza la sesión anterior).
select (app.canjear_enlace((select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-000000008002', 'Teléfono',
          null, '00000000-0000-0000-0000-000000008001')).id;
select (app.canjear_enlace((select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-000000008003', 'Computadora', null)).id;
do $$
begin
  assert (select revocada_en is not null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-000000008001'),
    'la sesión reemplazada se cierra';
  assert (select agotado_en is not null from privado.enlaces_acceso
           where personal_id = '00000000-0000-0000-0000-0000000080e1' and revocado_en is null), 'agotado al llegar a 2';
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)',
           (select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-000000008004')) = '28000',
    'un tercer dispositivo no entra (mismo error genérico)';
  assert pg_temp.avisos('dispositivo_nuevo') = 2, 'el jefe recibe un aviso por dispositivo nuevo (no por el reemplazo)';
  assert pg_temp.avisos('dispositivo_nuevo', '00000000-0000-0000-0000-0000000080e1') = 2, 'y la persona también';
  assert pg_temp.eventos('enlace_agotado') = 1;
end $$;

-- La persona ve sus dispositivos y cierra el que no reconoce; no puede cerrar uno ajeno.
insert into t values ('dos', app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e2'));
select (app.canjear_enlace((select valor from t where nombre = 'dos'), '00000000-0000-0000-0000-000000008005', 'Del médico', null)).id;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008002');
do $$
begin
  assert (select count(*) from app.mis_dispositivos()) = 2;
  assert (select count(*) from public.notificaciones) = 2, 've sus avisos de dispositivo nuevo';
  assert app.fn_cerrar_mi_dispositivo('00000000-0000-0000-0000-000000008005') = false, 'uno ajeno no';
  assert app.fn_cerrar_mi_dispositivo('00000000-0000-0000-0000-000000008003') = true, 'el suyo sí';
end $$;
reset role;
do $$
begin
  assert (select revocada_en is null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-000000008005');
  -- Con un lugar libre el enlace sigue agotado: solo vuelve a servir si el jefe lo regenera.
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)',
           (select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-000000008004')) = '28000';
end $$;

-- ── 2. Bloqueo real en el servidor ─────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008002');
do $$
begin
  assert (app.sesion()).id is not null, 'vigente recién canjeada';
  perform pg_temp.ingresar('Vigente', '5555555501');
end $$;
select pg_temp.envejecer('00000000-0000-0000-0000-000000008002', interval '16 minutes');
do $$
begin
  assert (app.sesion()).id is null, 'a los 15 min sin uso deja de valer';
  assert (select estado from app.fn_estado_sesion()) = 'bloqueada';
  assert (select estado from app.fn_estado_sesion(true)) = 'bloqueada', 'marcar actividad no la despierta';
  -- 0251: marcar actividad ya no se pide directo (solo por fn_estado_sesion).
  assert pg_temp.error_de($q$select app.fn_marcar_actividad()$q$) = '42501', 'directo, no';
  assert (select count(*) from public.personal_lista) = 0, 'bloqueada no lee';
  assert pg_temp.error_de($q$select pg_temp.ingresar('Bloqueado', '5555555502')$q$) = '42501', 'bloqueada no escribe';
  assert pg_temp.error_de(format('select app.fn_definir_pin(%L)', pg_temp.ph('00000000-0000-0000-0000-0000000080e1', '120634'))) = '42501',
    'ni crea su PIN';
end $$;

-- ── 3. PIN: respaldo del dispositivo sin passkey, hash, intentos y jefe ────────
-- Desbloquea con PIN: todavía no tiene → 'incorrecto' (0802: misma respuesta). El médico
-- (vigente) crea el suyo.
do $$
begin
  assert (app.fn_desbloquear_con_pin(pg_temp.ph('00000000-0000-0000-0000-0000000080e1', '120634'))).resultado = 'incorrecto';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000008005');
select app.fn_definir_pin(pg_temp.ph('00000000-0000-0000-0000-0000000080e2', '430621'));
reset role;
-- El residente crea su PIN desde su teléfono desbloqueado (lo desbloqueamos con passkey, abajo).
select app.passkey_registrar('credencial-residente-0001', '00000000-0000-0000-0000-000000008002', null,
                             '\x01'::bytea, 0, '{internal}');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008002');
select app.fn_definir_pin(pg_temp.ph('00000000-0000-0000-0000-0000000080e1', '120634'));
do $$
begin
  assert (app.sesion()).id is not null, 'registrar la passkey desbloquea';
  assert (select tiene_passkey and tiene_pin from app.fn_estado_sesion());
  assert pg_temp.error_de($q$select app.fn_definir_pin('12a4')$q$) = '22023';
  assert pg_temp.error_de(format('select app.fn_desbloquear_con_pin(%L)', pg_temp.ph('00000000-0000-0000-0000-0000000080e1', '120634'))) = '42501',
    'con passkey, el PIN no desbloquea ESE dispositivo';
end $$;
reset role;
do $$
declare h text;
begin
  select hash into h from privado.pines where personal_id = '00000000-0000-0000-0000-0000000080e1';
  assert h like '$2%' and h <> pg_temp.ph('00000000-0000-0000-0000-0000000080e1', '120634'), 'bcrypt con sal';
  assert (select hash from privado.pines where personal_id = '00000000-0000-0000-0000-0000000080e2') <> h,
    'sal distinta aunque el PIN se pareciera';
  -- Ni el PIN como valor (en cualquier nivel del JSON) ni su hash. No se busca "120634" como
  -- subcadena del texto: sellos de tiempo con microsegundos y UUID aleatorios lo contienen a veces.
  assert not exists (select from auditoria.cambios where servicio_id = '00000000-0000-0000-0000-0000000080b1'
                       and (jsonb_path_exists(coalesce(antes, '{}') || coalesce(despues, '{}'),
                                              'strict $.** ? (@ == "120634" || @ == "430621" || @ == 120634 || @ == 430621)')
                         or coalesce(antes::text, '') || coalesce(despues::text, '') like '%$2_$__$%')),
    'el PIN nunca llega a la bitácora';
end $$;
-- Reto de un solo uso; passkey desbloquea un dispositivo bloqueado.
select pg_temp.envejecer('00000000-0000-0000-0000-000000008002', interval '20 minutes');
do $$
declare r uuid;
begin
  r := app.reto_crear('00000000-0000-0000-0000-000000008002', 'desbloqueo_dispositivo', 'reto-de-prueba-0001');
  assert app.reto_consumir(r, '00000000-0000-0000-0000-000000008002', 'desbloqueo_dispositivo') = 'reto-de-prueba-0001';
  assert app.reto_consumir(r, '00000000-0000-0000-0000-000000008002', 'desbloqueo_dispositivo') is null, 'una sola vez';
  assert app.passkey_usada_dispositivo('credencial-residente-0001', '00000000-0000-0000-0000-000000008002', 3);
  assert not app.passkey_usada_dispositivo('credencial-ajena', '00000000-0000-0000-0000-000000008002', 3);
  -- El contador de firmas debe subir: repetir o bajar es una firma copiada.
  assert not app.passkey_usada_dispositivo('credencial-residente-0001', '00000000-0000-0000-0000-000000008002', 3), 'repetido';
  assert not app.passkey_usada_dispositivo('credencial-residente-0001', '00000000-0000-0000-0000-000000008002', 2), 'menor';
  assert app.passkey_usada_dispositivo('credencial-residente-0001', '00000000-0000-0000-0000-000000008002', 4);
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008002');
do $$
begin
  assert (app.sesion()).id is not null, 'la passkey desbloqueó';
  perform app.fn_bloquear_ahora();
  assert (app.sesion()).id is null, 'Bloquear ahora';
end $$;

-- ── 4. Computadora del piso ────────────────────────────────────────────────────
reset role;
insert into t values ('piso', app.crear_enlace_piso('00000000-0000-0000-0000-0000000080b1'));
select (app.canjear_enlace((select valor from t where nombre = 'piso'), '00000000-0000-0000-0000-000000008006', 'Piso', null)).id;
-- Crear un enlace compartido nuevo no toca el del piso.
select app.crear_enlace('00000000-0000-0000-0000-0000000080b1', 'personal') is not null;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008006');
do $$
declare i integer; r text;
begin
  assert (app.sesion()).id is null, 'sin desbloquear no vale';
  assert (select compartida from app.fn_estado_sesion());
  assert pg_temp.error_de($q$select * from app.personal_para_piso()$q$) = '42501', 'la lista completa se retiró (0802)';
  assert (select count(*) from app.buscar_en_piso('residente')) + (select count(*) from app.buscar_en_piso('medico')) = 3,
    'nombres sin el jefe';
  assert pg_temp.error_de($q$select app.declarar_personal('00000000-0000-0000-0000-0000000080e1')$q$) = '42501',
    'en el piso no se elige nombre sin PIN';
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e3', '000000') = 'incorrecto',
    'sin PIN creado no puede capturar ahí (misma respuesta que un PIN mal)';
  -- Mismo PIN de dos personas: cada uno vale solo con su nombre.
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '120634') = 'incorrecto';
  for i in 1 .. 3 loop
    r := pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '999000');
  end loop;
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '999000') = 'pausado', '5.º fallo pausa';
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '430621') = 'pausado',
    'en pausa aunque ponga el bueno';
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e1', '120634') = 'ok', 'otra persona sí entra';
  assert (app.sesion()).personal_declarado_id = '00000000-0000-0000-0000-0000000080e1';
  perform pg_temp.ingresar('Piso', '5555555503');
end $$;
reset role;
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.estancias' and operacion = 'I'
                    and sesion_id = '00000000-0000-0000-0000-000000008006'
                    and personal_declarado_id = '00000000-0000-0000-0000-0000000080e1'),
    'lo capturado queda a nombre de quien desbloqueó';
  assert pg_temp.avisos('pin_bloqueado') = 1 and pg_temp.eventos('pin_pausado') = 1, 'aviso al jefe';
  -- 0802: también cuenta el fallo de quien no tiene PIN (el del teléfono de Residente Uno y el
  -- de Residente Rotante en el piso) y el 5.º (el que pausa).
  assert pg_temp.eventos('pin_fallido') = 7;
end $$;
-- El jefe ve el bloqueo, lo desbloquea y restablece; un dispositivo no puede.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008006');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_desbloquear_pin('00000000-0000-0000-0000-0000000080e2')$q$) = '42501';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000080f1');
do $$
begin
  assert (select count(*) from app.pines_bloqueados()) = 1;
  perform app.fn_desbloquear_pin('00000000-0000-0000-0000-0000000080e2');
  assert (select count(*) from app.pines_bloqueados()) = 0;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000008006');
do $$
begin
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '430621') = 'ok', 'desbloqueado por el jefe';
  assert (app.sesion()).personal_declarado_id = '00000000-0000-0000-0000-0000000080e2', 'cambia la autoría';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000080f1');
select app.fn_restablecer_pin('00000000-0000-0000-0000-0000000080e2');
select pg_temp.como('00000000-0000-0000-0000-000000008006');
do $$
begin
  perform app.fn_bloquear_ahora();
  assert (app.sesion()).id is null, 'Terminar';
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e2', '430621') = 'incorrecto', 'restablecido';
  assert pg_temp.piso('00000000-0000-0000-0000-0000000080e1', '120634') = 'ok';
end $$;
select pg_temp.envejecer('00000000-0000-0000-0000-000000008006', interval '4 minutes');
do $$
begin
  assert (app.sesion()).id is null, 'a los 3 min sin uso se bloquea';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos('pin_restablecido_por_jefe') = 1 and pg_temp.eventos('pin_desbloqueado_por_jefe') = 1;
end $$;

-- ── 5. Rotantes y 30 días sin entrar ───────────────────────────────────────────
insert into t values ('rotante', app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e3'));
select (app.canjear_enlace((select valor from t where nombre = 'rotante'), '00000000-0000-0000-0000-000000008007', null, null)).id;
update public.residentes set rotante = true, fin_rotacion = app.fecha_merida(now()) + 5 where personal_id = '00000000-0000-0000-0000-0000000080e3';
select app.mantener_accesos();
do $$
begin
  assert pg_temp.avisos('rotante_por_vencer') = 1, 'aviso una semana antes';
end $$;
select app.mantener_accesos();
do $$
begin
  assert pg_temp.avisos('rotante_por_vencer') = 1, 'sin duplicar';
end $$;
update public.residentes set fin_rotacion = app.fecha_merida(now()) - 1 where personal_id = '00000000-0000-0000-0000-0000000080e3';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008007');
do $$
begin
  assert (app.sesion()).id is null, 'su acceso venció ayer: la sesión ya no vale aunque no haya corrido la tarea';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de($q$select app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e3')$q$) = 'P0002';
  assert app.mantener_accesos() >= 1;
  assert (select revocada_en is not null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-000000008007');
  assert not exists (select from privado.enlaces_acceso
                      where personal_id = '00000000-0000-0000-0000-0000000080e3' and revocado_en is null);
  assert pg_temp.eventos('acceso_vencido') = 1;
end $$;
select pg_temp.envejecer('00000000-0000-0000-0000-000000008005', interval '31 days');
do $$
begin
  perform app.mantener_accesos();
  assert (select revocada_en is not null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-000000008005'),
    '30 días sin entrar: se cierra';
end $$;

-- ── 6. Cuenta del jefe: segundo factor, instalación y suplente ─────────────────
update public.personal set requiere_segundo_factor = true where id = '00000000-0000-0000-0000-0000000080c1';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000080f1');
select pg_temp.claims('00000000-0000-0000-0000-00000000aa01');
do $$
begin
  assert not app.es_jefe(), 'sin verificar su passkey en esta sesión, no es jefe';
  assert (select requiere_segundo_factor and not verificada from app.fn_estado_cuenta());
end $$;
reset role;
-- Passkey de la cuenta: el mismo contador que la del dispositivo; 0 siempre se admite si nunca subió.
select app.passkey_registrar('credencial-jefe-00001', null, '00000000-0000-0000-0000-0000000080f1', '\x01'::bytea, 0, '{internal}');
select app.passkey_registrar('credencial-jefe-00002', null, '00000000-0000-0000-0000-0000000080f1', '\x02'::bytea, 7, '{internal}');
do $$
begin
  assert app.passkey_usada_cuenta('credencial-jefe-00001', '00000000-0000-0000-0000-0000000080f1', 0), 'sin contador';
  assert app.passkey_usada_cuenta('credencial-jefe-00001', '00000000-0000-0000-0000-0000000080f1', 0), 'sigue sin contador';
  assert app.passkey_usada_cuenta('credencial-jefe-00002', '00000000-0000-0000-0000-0000000080f1', 8);
  assert not app.passkey_usada_cuenta('credencial-jefe-00002', '00000000-0000-0000-0000-0000000080f1', 8), 'repetido';
  assert not app.passkey_usada_cuenta('credencial-jefe-00002', '00000000-0000-0000-0000-0000000080f1', 0), 'regresó a 0';
  assert not app.passkey_usada_cuenta('credencial-jefe-00002', '00000000-0000-0000-0000-0000000080f2', 9), 'de otra cuenta';
  assert (select contador from privado.credenciales_webauthn where id = 'credencial-jefe-00002') = 8;
end $$;
select app.marcar_segundo_factor('00000000-0000-0000-0000-0000000080f1', '00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
do $$
begin
  assert app.es_jefe(), 'verificada';
end $$;
select pg_temp.claims('00000000-0000-0000-0000-00000000aa02');
do $$
begin
  assert not app.es_jefe(), 'otra sesión de Auth no hereda la verificación';
end $$;
select pg_temp.claims('00000000-0000-0000-0000-00000000aa01');
-- El titular nombra suplente al médico para hoy y mañana.
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  ('00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1',
   '00000000-0000-0000-0000-0000000080e2', app.fecha_merida(now()), app.fecha_merida(now()) + 1);
do $$
begin
  assert pg_temp.error_de($q$insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
     values ('00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1',
             '00000000-0000-0000-0000-0000000080e1', app.fecha_merida(now()), app.fecha_merida(now()))$q$) = '22023', 'solo médicos de base';
  assert app.fn_puede_instalar_suplente('00000000-0000-0000-0000-0000000080e2');
end $$;
reset role;
do $$
declare tok text; r record;
begin
  tok := app.crear_instalacion_cuenta('00000000-0000-0000-0000-0000000080e2');
  assert (select nombre from app.instalacion_vigente(tok)) = 'Médico Dos';
  select * into r from app.consumir_instalacion_cuenta(tok);
  assert r.personal_id = '00000000-0000-0000-0000-0000000080e2' and r.auth_user_id is null;
  assert (select count(*) from app.consumir_instalacion_cuenta(tok)) = 0, 'un solo uso';
  perform app.ligar_cuenta('00000000-0000-0000-0000-0000000080e2', '00000000-0000-0000-0000-0000000080f2');
  perform app.marcar_segundo_factor('00000000-0000-0000-0000-0000000080f2', '00000000-0000-0000-0000-00000000aa03');
  assert pg_temp.error_de($q$select app.crear_instalacion_cuenta('00000000-0000-0000-0000-0000000080e1')$q$) = '22023',
    'un residente no tiene cuenta';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000080f2');
select pg_temp.claims('00000000-0000-0000-0000-00000000aa03');
do $$
begin
  assert app.es_jefe() and (app.jefe()).id = '00000000-0000-0000-0000-0000000080e2', 'suplente en su periodo, a su nombre';
  assert not app.fn_puede_instalar_suplente('00000000-0000-0000-0000-0000000080e2'), 'el suplente no instala';
  assert pg_temp.error_de($q$insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
     values ('00000000-0000-0000-0000-0000000080a1', '00000000-0000-0000-0000-0000000080b1',
             '00000000-0000-0000-0000-0000000080e2', app.fecha_merida(now()), app.fecha_merida(now()) + 30)$q$) = '42501',
    'el suplente no se extiende la suplencia';
end $$;
reset role;
update public.suplencias_jefatura set desde = app.fecha_merida(now()) - 10, hasta = app.fecha_merida(now()) - 1;
set local role authenticated;
do $$
begin
  assert not app.es_jefe(), 'fuera de su periodo ya no es jefe';
end $$;

-- ── 7. Avisos: ráfaga de cambios y alta ────────────────────────────────────────
reset role;
update public.configuracion_servicio set banderas = banderas || '{"rafaga_cambios": 15, "rafaga_minutos": 10}'
 where servicio_id = '00000000-0000-0000-0000-0000000080b1';
insert into t values ('dos_b', app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e2'));
select (app.canjear_enlace((select valor from t where nombre = 'dos_b'), '00000000-0000-0000-0000-000000008008', null, null)).id;
insert into t values ('uno_b', app.crear_enlace_persona('00000000-0000-0000-0000-0000000080e1'));
select (app.canjear_enlace((select valor from t where nombre = 'uno_b'), '00000000-0000-0000-0000-000000008009', null, null)).id;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008008');
do $$
declare i integer; e uuid;
begin
  -- 8. Médico de base y residente capturan lo mismo.
  for i in 1 .. 3 loop
    e := pg_temp.ingresar('Médico ' || i, '66666666' || lpad(i::text, 2, '0'));
  end loop;
  perform pg_temp.egresar(e, 'alta');
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000008009');
do $$
declare e uuid;
begin
  e := pg_temp.ingresar('Residente', '6666666699');
  perform pg_temp.egresar(e, 'alta');
end $$;
reset role;
do $$
begin
  assert pg_temp.avisos('rafaga_cambios') >= 1, 'ráfaga avisada';
  assert (select count(*) from public.notificaciones where tipo = 'rafaga_cambios'
           and recurso_id = '00000000-0000-0000-0000-000000008008') = 1, 'una vez por ventana';
  assert pg_temp.avisos('egreso_alta') = 2, 'aviso por cada alta';
  assert not exists (select from public.notificaciones where tipo = 'egreso_alta'
                      and servicio_id = '00000000-0000-0000-0000-0000000080b1' and (titulo like '%Paciente%' or cuerpo like '%Paciente%')), 'sin nombre del paciente';
  assert (select count(*) from public.estancias e join auditoria.cambios c on c.registro_id = e.id
           and c.tabla = 'public.estancias' and c.operacion = 'I'
           where (c.sesion_id, c.personal_declarado_id) in
                 (('00000000-0000-0000-0000-000000008008'::uuid, '00000000-0000-0000-0000-0000000080e2'::uuid),
                  ('00000000-0000-0000-0000-000000008009'::uuid, '00000000-0000-0000-0000-0000000080e1'::uuid))) = 4,
    'residente y médico capturan igual, cada quien a su nombre';
end $$;

-- ── 9. Adjuntos (0076–0079): una sesión bloqueada no sube ni abre ──────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008009');
do $$
declare e uuid; r jsonb; p jsonb;
begin
  e := pg_temp.ingresar('Adjuntos', '6666666688');
  r := app.fn_reservar_adjunto(e, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx');
  p := app.fn_reservar_adjunto(e, 'estudio', 'image/jpeg', 1000, p_modalidad => 'tac');
  insert into t values ('adj_estancia', e::text), ('adj_archivo', r ->> 'archivo_id'),
    ('adj_bucket', r ->> 'bucket'), ('adj_ruta', r ->> 'ruta'), ('adj_pendiente', p ->> 'ruta');
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo((select valor::uuid from t where nombre = 'adj_archivo'), sha256('rx sintética')) is not null;
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008009');
do $$
declare b text := (select valor from t where nombre = 'adj_bucket');
begin
  assert jsonb_array_length(app.adjuntos_de_estancia((select valor::uuid from t where nombre = 'adj_estancia'))) = 1,
    'vigente: ve su adjunto';
  assert app.puede_leer_objeto(b, (select valor from t where nombre = 'adj_ruta')), 'vigente: lo abre';
  assert app.puede_subir_objeto(b, (select valor from t where nombre = 'adj_pendiente')), 'vigente: sube lo reservado';
end $$;
reset role;
select pg_temp.envejecer('00000000-0000-0000-0000-000000008009', interval '16 minutes');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000008009');
do $$
declare b text := (select valor from t where nombre = 'adj_bucket');
begin
  assert (app.sesion()).id is null, 'bloqueada';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx')$q$,
           (select valor from t where nombre = 'adj_estancia'))) = '42501', 'bloqueada no reserva';
  assert not app.puede_subir_objeto(b, (select valor from t where nombre = 'adj_pendiente')), 'ni sube lo ya reservado';
  assert not app.puede_leer_objeto(b, (select valor from t where nombre = 'adj_ruta')), 'ni abre el archivo';
  assert (select count(*) from public.adjuntos) = 0, 'ni ve los adjuntos';
  assert coalesce(app.adjuntos_de_estancia((select valor::uuid from t where nombre = 'adj_estancia')), '[]') = '[]',
    'ni en la ficha';
  assert pg_temp.error_de(format($q$select app.fn_registrar_compartido('%s')$q$,
           (select valor from t where nombre = 'adj_archivo'))) = '42501', 'ni lo comparte';
end $$;
reset role;

rollback;
