-- Tareas programadas con pg_cron (MODELO-DE-DATOS §9). Horario en UTC; Mérida = UTC−6 fijo.
--
-- Condicional: solo si pg_cron está disponible (Supabase lo trae; el Postgres simple de las
-- pruebas locales no). Si está disponible y no instalada, se instala; si no está, la migración
-- solo avisa y no falla. Idempotente: cron.schedule con nombre reemplaza la tarea del mismo
-- nombre, así que volver a correrla no duplica.
--
-- Privilegios (ver 0015 C): los privilegios por omisión del rol de migraciones quitan EXECUTE a
-- PUBLIC en funciones nuevas, pero en Supabase la extensión la crea supabase_admin y concede
-- EXECUTE de cron.schedule/unschedule a postgres explícitamente (comprobado en el Supabase local).
-- Por eso se verifica el privilegio antes de programar, con un error claro si faltara. Los roles
-- de la API (anon, authenticated, service_role) no tienen USAGE en el esquema cron.
-- La tarea corre como el rol que la programa (postgres), dueño de app.avanzar_prealtas.
--
-- Tareas:
--   avanzar_prealtas — cada 15 min: prealtas con 24 h cumplidas → listo para alta (0016).

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programan tareas (normal en el Postgres local de pruebas)';
    return;
  end if;

  create extension if not exists pg_cron;

  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;

  perform cron.schedule('avanzar_prealtas', '*/15 * * * *', 'select app.avanzar_prealtas()');
end $$;
