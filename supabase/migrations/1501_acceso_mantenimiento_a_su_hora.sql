-- 1501 · Acceso: el mantenimiento diario de accesos corre a la medianoche de cada hospital.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 7).
--
--  · app.mantener_accesos_de_la_hora(): la tarea la llama cada hora, en el minuto 5, y atiende solo a los servicios
--    donde son las 00 h. Los cambios de horario de verano de México son a las 02:00: esa hora pasa una vez cada día.
--    En la hora del centro sigue siendo a las 06:05 UTC. Un servicio con error deja aviso en el registro y no detiene a
--    los demás. Repetirla no repite nada: cada cierre toca solo lo abierto y cada aviso lleva su clave.
--  · app.mantener_accesos() queda igual, para atender a todos a mano.
--  · app.tarea_de_accesos_programada(): busca la tarea nueva; de ella salen /api/salud y el aviso de Accesos.
--
-- Varias unidades: servicio por servicio, cada uno con la zona de su unidad.

create function app.mantener_accesos_de_la_hora(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  n integer := 0;
begin
  for v in select x.id from public.servicios x join public.unidades u on u.id = x.unidad_id
            where extract(hour from p_ahora at time zone u.zona_horaria) = 0 order by x.id loop
    begin
      n := n + app.mantener_accesos_servicio(v.id);
    exception when others then
      raise warning 'Mantenimiento de accesos del servicio %: % (%)', v.id, sqlerrm, sqlstate;
    end;
    begin
      perform app.mantener_registro_servicio(v.id);
    exception when others then
      raise warning 'Mantenimiento del registro del servicio %: % (%)', v.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.mantener_accesos_de_la_hora(timestamptz) from public, anon, authenticated, service_role;

create or replace function app.tarea_de_accesos_programada() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v boolean;
begin
  if to_regclass('cron.job') is null then
    return false;
  end if;
  execute $q$select exists (select from cron.job j
                             where j.command ~ 'app\.mantener_accesos_de_la_hora\(\)' and j.active)$q$
     into v;
  return coalesce(v, false);
end $$;

-- El mismo nombre reemplaza a la tarea de las 06:05 UTC (0083).
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa mantener_accesos (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('mantener_accesos', '5 * * * *', 'select app.mantener_accesos_de_la_hora()');
end $$;
