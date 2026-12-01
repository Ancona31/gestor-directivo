-- Primer arranque (0091): crea unidad, servicio y jefe titular en una sola operación auditada,
-- solo mientras no haya ninguna cuenta ligada; y app.salud(), la única función para anon.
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

-- La base de pruebas puede traer cuentas de otras pruebas o de la semilla: se simula una base
-- recién desplegada (todo se deshace al final).
update public.personal set auth_user_id = null where auth_user_id is not null;
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000084f1', 'duenio@ejemplo.test', false),
  ('00000000-0000-0000-0000-0000000084f2', null, true),
  ('00000000-0000-0000-0000-0000000084f3', 'otro@ejemplo.test', false);

do $$
begin
  -- Permisos: el primer arranque y la consulta son solo del servidor; salud es de todos.
  assert not has_function_privilege('anon', 'app.primer_arranque(text, text, text, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.primer_arranque(text, text, text, text, uuid)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.primer_arranque(text, text, text, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.hay_cuenta_ligada()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.hay_cuenta_ligada()', 'EXECUTE');
  assert has_function_privilege('anon', 'app.salud()', 'EXECUTE');
  assert not (select prosecdef from pg_proc where oid = 'app.salud()'::regprocedure), 'salud es security invoker';
  assert not app.hay_cuenta_ligada(), 'base recién desplegada';
  assert not app.recuperacion_disponible(sha256('codigo-de-recuperacion-1')), 'sin jefe no hay nada que recuperar';
  assert not has_function_privilege('authenticated', 'app.recuperar_jefe(bytea, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.recuperacion_disponible(bytea)', 'EXECUTE');
end $$;

set local role anon;
select app.salud();
reset role;

do $$
declare persona uuid; p public.personal; s public.servicios; u public.unidades;
begin
  assert pg_temp.error_de($q$select app.primer_arranque('Hospital', 'Ortopedia', 'Orto Pedia', 'Dr. Dueño Prueba',
           '00000000-0000-0000-0000-0000000084f1')$q$) = '22023', 'clave inválida';
  assert pg_temp.error_de($q$select app.primer_arranque('  ', 'Ortopedia', 'ortopedia', 'Dr. Dueño Prueba',
           '00000000-0000-0000-0000-0000000084f1')$q$) = '22023', 'unidad vacía';
  assert pg_temp.error_de($q$select app.primer_arranque('Hospital', 'Ortopedia', 'ortopedia', 'Dr. Dueño Prueba',
           '00000000-0000-0000-0000-0000000084f2')$q$) = '22023', 'una sesión anónima no es cuenta';
  assert pg_temp.error_de($q$select app.primer_arranque('Hospital', 'Ortopedia', 'ortopedia', 'Dr. Dueño Prueba',
           '00000000-0000-0000-0000-0000000084ff')$q$) = '22023', 'cuenta inexistente';
  assert not app.hay_cuenta_ligada(), 'los intentos fallidos no dejan nada';

  persona := app.primer_arranque('  Hospital   General de Prueba ', 'Traumatología y Ortopedia', 'traumatologia-y-ortopedia',
                                 'Dr. Dueño Prueba', '00000000-0000-0000-0000-0000000084f1');
  select * into p from public.personal where id = persona;
  select * into s from public.servicios where id = p.servicio_id;
  select * into u from public.unidades where id = p.unidad_id;
  assert u.nombre = 'Hospital General de Prueba' and u.zona_horaria = 'America/Merida';
  assert s.nombre = 'Traumatología y Ortopedia' and s.clave = 'traumatologia-y-ortopedia' and s.activo;
  assert (select umbrales = app.umbrales_de_fabrica() from public.configuracion_servicio where servicio_id = s.id),
    'parámetros de fábrica';
  -- 0096: los catálogos de fábrica que la semilla local sí sembraba (prueba 1 de Ángel).
  assert (select count(*) from public.cat_procedimientos c where c.servicio_id = s.id) > 30, 'procedimientos';
  assert (select count(*) from public.cat_servicios_interconsulta c where c.servicio_id = s.id) = 10, 'interconsultas';
  assert exists (select from public.metas_tiempo m where m.servicio_id = s.id and m.nombre = 'Fractura de cadera'),
    'meta de fractura de cadera';
  assert p.tipo = 'jefe' and p.activo and p.requiere_segundo_factor
     and p.auth_user_id = '00000000-0000-0000-0000-0000000084f1', 'jefe titular con segundo factor';
  assert app.hay_cuenta_ligada();
  assert exists (select from public.eventos_acceso e where e.tipo = 'primer_arranque' and e.personal_id = persona
                    and e.auth_user_id = '00000000-0000-0000-0000-0000000084f1');
  assert (select count(*) from auditoria.cambios c where c.operacion = 'I'
           and (c.tabla, c.registro_id) in (('public.unidades', u.id), ('public.servicios', s.id), ('public.personal', persona))) = 3,
    'unidad, servicio y jefe quedan en la bitácora';

  -- Una vez instalada, nunca más (aunque sea otra cuenta).
  assert pg_temp.error_de($q$select app.primer_arranque('Otro hospital', 'Otro servicio', 'otro', 'Dra. Intrusa Prueba',
           '00000000-0000-0000-0000-0000000084f3')$q$) = '42501', 'segundo arranque rechazado';
  assert (select count(*) from public.personal where auth_user_id is not null) = 1;
end $$;

-- ── Recuperación de emergencia del jefe titular (código de un solo uso) ─────────
select app.passkey_registrar('credencial-duenio-0001', null, '00000000-0000-0000-0000-0000000084f1', '\x01'::bytea, 0, '{internal}');
select app.marcar_segundo_factor('00000000-0000-0000-0000-0000000084f1', '00000000-0000-0000-0000-0000000084a1');
do $$
declare h bytea := sha256('codigo-de-recuperacion-1'); u uuid;
begin
  assert app.recuperacion_disponible(h), 'con titular y código sin usar';
  assert not app.recuperacion_disponible('\x01'::bytea), 'huella mal formada';
  assert pg_temp.error_de(format('select app.recuperar_jefe(%L::bytea, %L)', h, 'otro@ejemplo.test')) = '42501',
    'un correo que no es del titular no sirve';
  assert app.recuperacion_disponible(h), 'el intento fallido no gasta el código';

  u := app.recuperar_jefe(h, '  DUENIO@ejemplo.test ');
  assert u = '00000000-0000-0000-0000-0000000084f1';
  assert not exists (select from privado.credenciales_webauthn
                      where auth_user_id = u and revocada_en is null), 'sus passkeys quedan revocadas';
  assert (select verificado_en = '-infinity' from privado.segundo_factor_sesiones
           where sesion_auth = '00000000-0000-0000-0000-0000000084a1'), 'los segundos factores dados se anulan';
  assert (select requiere_segundo_factor from public.personal where auth_user_id = u);
  assert exists (select from public.eventos_acceso where tipo = 'recuperacion_jefe' and auth_user_id = u);
  assert exists (select from public.notificaciones where tipo = 'recuperacion_jefe' and destinatario_id is null
                    and leida_en is null), 'aviso al jefe en Jefatura';

  assert not app.recuperacion_disponible(h), 'un solo uso';
  assert pg_temp.error_de(format('select app.recuperar_jefe(%L::bytea, %L)', h, 'duenio@ejemplo.test')) = '42501';
  assert app.recuperacion_disponible(sha256('codigo-de-recuperacion-2')), 'un código nuevo sí';
end $$;

rollback;
