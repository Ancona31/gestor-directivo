-- 0091 · Primer arranque y salud
--
-- 1. Primer arranque: en un despliegue vacío (staging, producción) no hay unidad, servicio ni
--    cuenta de jefe, y la semilla es solo local. La ruta /instalar del servidor (con el código de
--    INSTALACION_CODIGO, ver docs/operacion/primer-arranque.md) crea la cuenta de Auth ya
--    confirmada y llama a app.primer_arranque, que en UNA transacción crea la unidad, el servicio
--    con su configuración de fábrica y al jefe titular ligado a esa cuenta, con segundo factor
--    obligatorio. Solo funciona mientras no exista ninguna cuenta ligada a personal: después,
--    app.hay_cuenta_ligada() es verdadero para siempre y la ruta responde 404.
--    Las tablas ya auditadas (unidades, servicios, configuracion_servicio, personal) dejan su
--    rastro en auditoria.cambios; además queda el evento 'primer_arranque' en eventos_acceso.
-- 2. Recuperación de emergencia del jefe titular (sin la clave de servicio fuera de Vercel):
--    con RECUPERACION_CODIGO puesta, /recuperar-jefe restablece la contraseña del jefe TITULAR
--    (por su correo), revoca TODAS sus passkeys y anula los segundos factores ya dados, así que
--    debe registrar una passkey nueva. El código es de UN SOLO USO: su huella SHA-256 queda en
--    privado.recuperaciones_usadas y ese mismo valor ya no abre la ruta. Queda el evento
--    'recuperacion_jefe' y un aviso al jefe que ve en Jefatura la siguiente vez que entra.
-- 3. Salud: app.salud() devuelve true y nada más. Es la ÚNICA función que anon puede ejecutar
--    (security invoker, sin tablas): /api/salud la llama con la clave publicable para saber si
--    la Data API expone el esquema app y los permisos básicos siguen en pie.

alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo in (
  'dispositivo_nuevo', 'enlace_agotado', 'dispositivo_cerrado_por_persona',
  'bloqueo_manual', 'desbloqueo_passkey', 'desbloqueo_pin', 'desbloqueo_piso', 'terminar_piso',
  'pin_definido', 'pin_fallido', 'pin_bloqueado', 'pin_desbloqueado_por_jefe',
  'pin_restablecido_por_jefe', 'passkey_registrada', 'acceso_vencido', 'sesion_inactiva_cerrada',
  'cuenta_instalada', 'segundo_factor', 'instalacion_creada', 'primer_arranque',
  'recuperacion_jefe'));

-- ¿Ya hay alguna cuenta (correo y contraseña) ligada a una persona? Entonces ya se instaló.
create or replace function app.hay_cuenta_ligada() returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal p where p.auth_user_id is not null)
$$;

create or replace function app.primer_arranque(
  p_unidad text, p_servicio text, p_clave text, p_jefe text, p_usuario uuid
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad text := nullif(btrim(regexp_replace(p_unidad, '\s+', ' ', 'g')), '');
  v_servicio text := nullif(btrim(regexp_replace(p_servicio, '\s+', ' ', 'g')), '');
  v_jefe text := nullif(btrim(regexp_replace(p_jefe, '\s+', ' ', 'g')), '');
  u public.unidades;
  s public.servicios;
  persona uuid;
begin
  -- Una sola instalación aunque lleguen dos a la vez: la segunda espera y luego ve la cuenta.
  perform pg_advisory_xact_lock(hashtext('app.primer_arranque'));
  if app.hay_cuenta_ligada() then
    raise exception 'Ya instalado' using errcode = '42501';
  end if;
  if v_unidad is null or length(v_unidad) not between 3 and 120
     or v_servicio is null or length(v_servicio) not between 3 and 120
     or v_jefe is null or length(v_jefe) not between 5 and 120
     or p_clave is null or p_clave !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_clave) > 40 then
    raise exception 'Datos de instalación no válidos' using errcode = '22023';
  end if;
  if not exists (select from auth.users x where x.id = p_usuario and not coalesce(x.is_anonymous, false)) then
    raise exception 'Cuenta no válida' using errcode = '22023';
  end if;

  insert into public.unidades (nombre, zona_horaria) values (v_unidad, 'America/Merida') returning * into u;
  insert into public.servicios (unidad_id, nombre, clave) values (u.id, v_servicio, p_clave) returning * into s;
  insert into public.configuracion_servicio (servicio_id, unidad_id) values (s.id, u.id);
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor)
  values (u.id, s.id, 'jefe', v_jefe, p_usuario, true)
  returning id into persona;
  perform app.registrar_evento_acceso(s.id, 'primer_arranque', persona, null, null, p_usuario);
  return persona;
end $$;

-- ── Recuperación de emergencia del jefe titular ─────────────────────────────────
create table privado.recuperaciones_usadas (
  codigo_hash bytea primary key check (length(codigo_hash) = 32),
  personal_id uuid not null references public.personal (id),
  usado_en timestamptz not null default now()
);
alter table privado.recuperaciones_usadas enable row level security;
revoke all on privado.recuperaciones_usadas from public, anon, authenticated;

-- ¿Puede abrirse /recuperar-jefe con ese código? Hay un jefe titular con cuenta y el código no
-- se ha usado.
create or replace function app.recuperacion_disponible(p_codigo_hash bytea) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select length(p_codigo_hash) = 32
     and not exists (select from privado.recuperaciones_usadas r where r.codigo_hash = p_codigo_hash)
     and exists (select from public.personal p where p.tipo = 'jefe' and p.activo and p.auth_user_id is not null)
$$;

-- Consume el código y deja la cuenta del titular lista para una contraseña y passkey nuevas.
-- Devuelve el usuario de Auth (el servidor le pone la contraseña nueva). Mismo error para todo
-- lo que no cuadra (código usado, correo que no es del titular).
create or replace function app.recuperar_jefe(p_codigo_hash bytea, p_correo text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  perform pg_advisory_xact_lock(hashtext('app.recuperar_jefe'));
  if p_codigo_hash is null or length(p_codigo_hash) <> 32
     or exists (select from privado.recuperaciones_usadas r where r.codigo_hash = p_codigo_hash) then
    raise exception 'No disponible' using errcode = '42501';
  end if;
  select x.* into p
    from public.personal x join auth.users u on u.id = x.auth_user_id
   where x.tipo = 'jefe' and x.activo and lower(u.email) = lower(btrim(p_correo))
   limit 1;
  if p.id is null then
    raise exception 'No disponible' using errcode = '42501';
  end if;
  insert into privado.recuperaciones_usadas (codigo_hash, personal_id) values (p_codigo_hash, p.id);
  update privado.credenciales_webauthn set revocada_en = now()
   where auth_user_id = p.auth_user_id and revocada_en is null;
  update privado.segundo_factor_sesiones set verificado_en = '-infinity'
   where user_id = p.auth_user_id;
  update public.personal set requiere_segundo_factor = true where id = p.id and not requiere_segundo_factor;
  perform app.registrar_evento_acceso(p.servicio_id, 'recuperacion_jefe', p.id, null, null, p.auth_user_id);
  perform app.fn_notificar(p.servicio_id, 'recuperacion_jefe', 'atencion',
    'Se restableció tu acceso con el código de recuperación',
    'recuperacion_jefe:' || encode(p_codigo_hash, 'hex'),
    format('El %s se puso una contraseña nueva y se quitaron tus huellas o caras registradas. Si no fuiste tú, avisa al responsable de la plataforma.',
           to_char(now() at time zone 'America/Merida', 'DD/MM/YYYY HH24:MI')));
  return p.auth_user_id;
end $$;

create or replace function app.salud() returns boolean
language sql immutable security invoker set search_path = pg_catalog, pg_temp as $$
  select true
$$;

revoke all on function app.hay_cuenta_ligada() from public, anon, authenticated;
revoke all on function app.primer_arranque(text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function app.recuperacion_disponible(bytea) from public, anon, authenticated;
revoke all on function app.recuperar_jefe(bytea, text) from public, anon, authenticated;
revoke all on function app.salud() from public;
grant execute on function app.hay_cuenta_ligada() to service_role;
grant execute on function app.primer_arranque(text, text, text, text, uuid) to service_role;
grant execute on function app.recuperacion_disponible(bytea) to service_role;
grant execute on function app.recuperar_jefe(bytea, text) to service_role;
grant execute on function app.salud() to anon, authenticated, service_role;
