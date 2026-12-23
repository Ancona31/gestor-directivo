-- 0826 · Acceso: salud del arranque, comprobable al desplegar y a la vista de la jefatura
-- (auditoría de arranque, docs/especificacion/origen/acceso.md «Arranque y auditoría externa
-- (10 dic 2026, noche)»: «lo que por seguridad tenga que ponerse fuera se comprueba al desplegar y
-- la app dice exactamente qué falta»).
--
-- Lo que vive en la base se comprueba aquí; lo que vive fuera (ACCESO_PIMIENTA, inicios anónimos
-- de Supabase) lo comprueba el servidor (src/lib/servidor/privilegiado/salud-acceso.ts). Solo
-- lectura; ningún nombre ni dato de personas.
--
-- 1. app.tarea_de_accesos_programada() → boolean (interna): pg_cron tiene activa la tarea que
--    llama a app.mantener_accesos() (0083). Sin pg_cron (el Postgres local de pruebas): false.
-- 2. app.salud_acceso() → table (unidades integer, unidades_sin_direccion integer,
--                                tarea_programada boolean)                   [service_role]
--    En agregado, para /api/salud y la prueba de humo: cuántas unidades hay y cuántas no tienen
--    dirección vigente (0822 lo impide; si aparece una, algo se saltó la regla).
-- 3. app.salud_acceso_del_servicio() → table (con_direccion boolean, tarea_programada boolean,
--                                             fallas_de_clave integer, limite_anonimos integer)
--                                                                           [authenticated]
--    Jefe o suplente del servicio de la sesión (42501 a los demás): si SU unidad tiene dirección,
--    si la tarea está programada y cuántos intentos de las últimas 24 h en su servicio no se
--    pudieron comprobar por la clave del servidor ('pimienta_desconocida', 0824) y cuántas
--    entradas rechazó Supabase por su límite de inicios anónimos ('limite_anonimos', 4). Para el
--    aviso rojo de Jefatura › Accesos.
-- 4. app.registrar_limite_anonimos(p_boleto text, p_enlace text) → void         [service_role]
--    Supabase respondió 429 a signInAnonymously (su límite de inicios anónimos por hora, que cuenta
--    la IP del servidor, no la del teléfono): el servidor lo apunta con el boleto que no pudo
--    canjear o con el enlace que no pudo abrir (de ahí sale el servicio; nunca viaja un id).
--    Registra 'limite_anonimos' y avisa (urgente) a la jefatura, una vez por hora y servicio.

do $$ begin perform app.agregar_tipos_evento_acceso(array['limite_anonimos']); end $$;

create or replace function app.registrar_limite_anonimos(p_boleto text, p_enlace text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid;
begin
  if p_boleto is not null then
    select b.servicio_id into v_servicio from privado.boletos_acceso b
     where b.huella = pg_catalog.sha256(convert_to(p_boleto, 'UTF8'));
  elsif p_enlace is not null then
    select e.servicio_id into v_servicio from privado.enlaces_acceso e
     where e.token_hash = pg_catalog.sha256(convert_to(p_enlace, 'UTF8'));
  end if;
  if v_servicio is null then
    return;
  end if;
  perform app.registrar_evento_acceso(v_servicio, 'limite_anonimos', null, null,
    'Supabase rechazó una entrada por su límite de inicios anónimos por hora');
  perform app.fn_notificar(v_servicio, 'limite_anonimos', 'urgente',
    'Supabase está rechazando entradas',
    'limite_anonimos:' || v_servicio::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
    'Se llegó al límite de inicios anónimos por hora de Supabase. Súbelo en Supabase › Authentication › Rate Limits (recomendado 1000 por hora).');
end $$;
revoke all on function app.registrar_limite_anonimos(text, text) from public, anon, authenticated, service_role;
grant execute on function app.registrar_limite_anonimos(text, text) to service_role;

create or replace function app.tarea_de_accesos_programada()
returns boolean
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v boolean;
begin
  if to_regclass('cron.job') is null then
    return false;
  end if;
  execute $q$select exists (select from cron.job j
                             where j.command ~ 'app\.mantener_accesos\(\)' and j.active)$q$
     into v;
  return coalesce(v, false);
end $$;
revoke all on function app.tarea_de_accesos_programada() from public, anon, authenticated, service_role;

create or replace function app.salud_acceso()
returns table (unidades integer, unidades_sin_direccion integer, tarea_programada boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer,
         count(*) filter (where not exists (select from privado.codigos_hospital c
                                             where c.unidad_id = u.id and c.revocado_en is null))::integer,
         app.tarea_de_accesos_programada()
    from public.unidades u
$$;
revoke all on function app.salud_acceso() from public, anon, authenticated, service_role;
grant execute on function app.salud_acceso() to service_role;

create or replace function app.salud_acceso_del_servicio()
returns table (con_direccion boolean, tarea_programada boolean, fallas_de_clave integer,
               limite_anonimos integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or v_unidad is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select exists (select from privado.codigos_hospital c
                    where c.unidad_id = v_unidad and c.revocado_en is null),
           app.tarea_de_accesos_programada(),
           (select count(*)::integer from public.eventos_acceso e
             where e.servicio_id = v_servicio and e.unidad_id = v_unidad
               and e.tipo = 'pimienta_desconocida' and e.ocurrido_en > now() - interval '24 hours'),
           (select count(*)::integer from public.eventos_acceso e
             where e.servicio_id = v_servicio and e.unidad_id = v_unidad
               and e.tipo = 'limite_anonimos' and e.ocurrido_en > now() - interval '24 hours');
end $$;
revoke all on function app.salud_acceso_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.salud_acceso_del_servicio() to authenticated;
