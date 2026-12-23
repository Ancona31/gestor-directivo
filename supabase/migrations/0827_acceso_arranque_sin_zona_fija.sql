-- 0827 · Acceso: el arranque y la recuperación del jefe sin zona horaria fija ni «limit 1»
-- (segunda auditoría de arranque, punto 11; reglas de varias unidades de CLAUDE.md). Mismo
-- comportamiento para un hospital; nada del alta de un segundo hospital (no se pidió).
--
-- 1. app.primer_arranque (parte de 0096, MISMA firma y permisos): la unidad nace con la zona de
--    fábrica de la columna public.unidades.zona_horaria (la que da app.zona_horaria_de_fabrica,
--    0245) en vez del literal. Hoy es la misma; cambiarla ya no pide tocar esta función.
--    Sigue siendo la instalación de UN despliegue vacío (app.hay_cuenta_ligada): dar de alta un
--    segundo hospital desde la app pide otra pantalla y otra función (pendiente, fuera de alcance).
-- 2. app.recuperar_jefe (parte de 0091, MISMA firma y permisos): busca al jefe titular por su correo
--    sin «limit 1» (auth_user_id es único en personal y el correo en auth.users: hay a lo más uno)
--    y la hora del aviso sale de la zona de la unidad de ESE jefe (app.zona_horaria_servicio), no de
--    Mérida. El código de recuperación sigue siendo uno por despliegue (variable del servidor).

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

  -- La zona: la de fábrica de la columna (y la dirección del hospital nace con la unidad, 0822).
  insert into public.unidades (nombre) values (v_unidad) returning * into u;
  insert into public.servicios (unidad_id, nombre, clave) values (u.id, v_servicio, p_clave) returning * into s;
  insert into public.configuracion_servicio (servicio_id, unidad_id) values (s.id, u.id);
  perform app.sembrar_catalogos_servicio(s.id);
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor)
  values (u.id, s.id, 'jefe', v_jefe, p_usuario, true)
  returning id into persona;
  perform app.registrar_evento_acceso(s.id, 'primer_arranque', persona, null, null, p_usuario);
  return persona;
end $$;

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
  -- A lo más uno: el correo es único en auth.users y auth_user_id es único en personal.
  select x.* into p
    from public.personal x join auth.users u on u.id = x.auth_user_id
   where x.tipo = 'jefe' and x.activo and lower(u.email) = lower(btrim(p_correo));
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
           to_char(now() at time zone coalesce(app.zona_horaria_servicio(p.servicio_id),
                                               app.zona_horaria_de_fabrica()),
                   'DD/MM/YYYY HH24:MI')));
  return p.auth_user_id;
end $$;
