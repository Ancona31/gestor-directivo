-- Tareas programadas (0017). En el Postgres simple no hay pg_cron: se comprueba que la migración
-- corrió sin dejar nada. En Supabase (npm run supabase:probar) se comprueba que la tarea quedó
-- registrada una sola vez, con su horario y comando, y que reprogramarla no la duplica.
begin;

do $$
declare
  hay_cron boolean := exists (select from pg_extension where extname = 'pg_cron');
  disponible boolean := exists (select from pg_available_extensions where name = 'pg_cron');
  j record;
begin
  if not disponible then
    assert not hay_cron, 'sin pg_cron disponible no se instala nada';
    raise notice 'pg_cron no disponible: 0017 corrió sin programar tareas';
    return;
  end if;

  assert hay_cron, 'con pg_cron disponible, 0017 la instala';
  execute $q$select count(*) as n, min(schedule) as horario, min(command) as comando, min(username) as rol
               from cron.job where jobname = 'avanzar_prealtas'$q$ into j;
  assert j.n = 1, 'una sola tarea avanzar_prealtas: ' || j.n;
  assert j.horario = '*/15 * * * *', 'cada 15 minutos: ' || j.horario;
  assert j.comando = 'select app.avanzar_prealtas()', j.comando;

  -- Idempotente: programar con el mismo nombre reemplaza, no duplica.
  execute $q$select cron.schedule('avanzar_prealtas', '*/15 * * * *', 'select app.avanzar_prealtas()')$q$;
  execute $q$select count(*) from cron.job where jobname = 'avanzar_prealtas'$q$ into j;
  assert j.count = 1, 'reprogramar no duplica';

  -- Quien corre las migraciones puede programar; los roles de la API no llegan al esquema cron.
  assert has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE');
  assert not has_schema_privilege('anon', 'cron', 'USAGE')
     and not has_schema_privilege('authenticated', 'cron', 'USAGE')
     and not has_schema_privilege('service_role', 'cron', 'USAGE'), 'cron fuera del alcance de la API';
end $$;

rollback;
