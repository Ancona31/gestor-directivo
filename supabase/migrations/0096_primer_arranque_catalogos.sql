-- 0096 · El primer arranque también siembra los catálogos del servicio
--
-- Hallazgo de la prueba 1 de Ángel (staging instalado con /instalar, sin semilla): la semilla local
-- llama a app.sembrar_catalogos_servicio (0007) y app.primer_arranque (0091) no. Un servicio
-- instalado quedaba sin procedimientos (búsqueda de cirugías), sin servicios de interconsulta y
-- sin la meta de tiempo de fractura de cadera (reloj del censo). Aquí:
--   1. app.primer_arranque siembra esos valores de fábrica en la misma transacción;
--   2. los servicios ya instalados que no tengan NINGUNO de los tres catálogos los reciben
--      (idempotente: la función usa "on conflict do nothing"; un servicio con algo propio no se
--      toca).
-- Misma firma y mismos permisos que en 0091 (create or replace conserva los grant).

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
  -- Valores de fábrica del servicio, como los de la semilla local (0007).
  perform app.sembrar_catalogos_servicio(s.id);
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor)
  values (u.id, s.id, 'jefe', v_jefe, p_usuario, true)
  returning id into persona;
  perform app.registrar_evento_acceso(s.id, 'primer_arranque', persona, null, null, p_usuario);
  return persona;
end $$;

-- Servicios ya instalados sin ningún catálogo (p. ej. staging instalado antes de esta migración).
do $$
declare v_servicio uuid;
begin
  for v_servicio in
    select s.id from public.servicios s
     where not exists (select from public.cat_procedimientos c where c.servicio_id = s.id)
       and not exists (select from public.cat_servicios_interconsulta c where c.servicio_id = s.id)
       and not exists (select from public.metas_tiempo m where m.servicio_id = s.id)
  loop
    perform app.sembrar_catalogos_servicio(v_servicio);
  end loop;
end $$;
