-- 1519 · Se retiran las tres funciones que programaban por hora: app.fn_programar (0902, 1202), app.fn_mover_programacion
-- (0902) y app.fn_reprogramar (0941, 1424, 1454). Todo se programa por turno y espacio: en «Mi servicio», app.fn_ms_programar,
-- app.fn_ms_mover y app.fn_ms_reprogramar; en la mesa de la colegiada, las suyas.
--
-- Las dos primeras ya no las podía llamar la app (1454). A la tercera ya no la llamaba ninguna pantalla: «Reprogramar» abre el
-- tablero y usa app.fn_ms_reprogramar. Las piezas comunes (app.programar_paciente, app.programar_efectos, app.quirofano_lugar)
-- se quedan: las usan las de turno y las que siguen.
do $$
declare
  v_llaman text;
begin
  -- Postgres no avisa si una función usa por dentro a la que se quita: se comprueba antes.
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into v_llaman
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public', 'privado')
     and p.proname not in ('fn_programar', 'fn_mover_programacion', 'fn_reprogramar')
     and p.prosrc ~ '\m(fn_programar|fn_mover_programacion|fn_reprogramar)\M';
  if v_llaman is not null then
    raise exception 'Todavía se usan las funciones que programan por hora: %', v_llaman;
  end if;
end $$;

drop function app.fn_reprogramar(uuid, uuid, timestamptz, integer, boolean, uuid);
drop function app.fn_mover_programacion(uuid, uuid, timestamptz, integer);
drop function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid, text, text, text, text);
