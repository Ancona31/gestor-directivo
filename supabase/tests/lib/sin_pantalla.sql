-- Las 18 funciones de Quirófano que ya no llama ninguna pantalla perdieron el permiso de la app (1454). Estas pruebas las usan
-- para preparar sus casos y para comprobar lo que hacen por dentro: se les da solo aquí, dentro de su transacción. Se carga con
-- «\ir» después de begin. Que la app no las pueda llamar lo comprueba 999.
do $$
declare
  f regprocedure;
begin
  for f in select p.oid from pg_proc p
            where p.pronamespace = 'app'::regnamespace
              and p.proname = any (array['fn_recorrer', 'fn_intercambiar', 'fn_desprogramar',
                    'fn_deshacer_cambio', 'fn_guardar_excepcion', 'fn_anular_excepcion', 'fn_guardar_semana_tipo', 'fn_guardar_turnos',
                    'fn_marcar_asistencia', 'fn_anotar_suspendida', 'fn_anular_suspendida', 'fn_cancelar_colegiada', 'fn_cargar_colegiada',
                    'fn_mover_colegiada', 'fn_recorrer_colegiada', 'fn_intercambiar_colegiada', 'fn_solicitar_cambio', 'fn_resolver_cambio']) loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- Las dos que además se retiraron (1519), para sembrar a una hora exacta:
\ir programar_por_hora.sql
