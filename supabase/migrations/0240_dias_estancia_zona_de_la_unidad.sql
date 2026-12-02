-- 0240 · El día de calendario de los indicadores sale de la zona horaria de la UNIDAD
-- (docs/indicadores/auditoria-piso-urgencias.md, hallazgo 9; especificacion-grupo-a.md §1.2).
--
-- app.dias_estancia (0013) restaba fechas de Mérida (app.fecha_merida, zona fija): en una unidad de
-- otra zona el día cambiaba a otra hora. Ahora resta fechas en la zona de la unidad de la estancia
-- (unidades.zona_horaria). Para la unidad existente (zona de fábrica de la columna) el resultado es
-- el mismo: lo prueba supabase/tests/240_cimientos_indicadores.sql contra la fórmula vieja.
--
-- · app.fecha_local(instante, zona): la fecha de calendario de un instante en una zona. Inmutable;
--   es la pieza que usan la foto diaria (0244) y lo que venga de indicadores, en lugar de
--   app.fecha_merida.
-- · app.dias_estancia(e): misma firma, mismos grants. Sigue siendo SQL de quien llama (security
--   invoker): la zona se lee de public.unidades con la RLS de quien llama, que ve su unidad siempre
--   que ve la estancia (mismos ámbitos: jefe, personal, quirófano). Una fila ajena da null.
--   Sin `set search_path` para que Postgres la pueda seguir expandiendo dentro de app.censo_fila
--   (la lectura del censo); todo va calificado con su esquema.
--
-- No cambia (anotado en el reporte): la edad al ingreso y la antigüedad de reingreso se calculan
-- dentro de app.fn_ingresar_paciente con app.fecha_merida; solo difieren si el cumpleaños cae en las
-- horas entre las dos zonas. Se moverán cuando se toque esa función.

create or replace function app.fecha_local(instante timestamptz, zona text) returns date
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select (instante at time zone zona)::date
$$;
revoke all on function app.fecha_local(timestamptz, text) from public, anon;
grant execute on function app.fecha_local(timestamptz, text) to authenticated, service_role;

-- Días de estancia = días naturales en la zona de la unidad: fecha de egreso (o de hoy) − fecha de
-- ingreso. (La regla «mismo día = 1» del indicador es decisión pendiente del jefe: no se aplica aquí.)
create or replace function app.dias_estancia(e public.estancias) returns integer
language sql stable parallel safe as $$
  select (coalesce(e.egreso_en, now()) at time zone z.zona)::date - (e.ingreso_en at time zone z.zona)::date
    from (select (select u.zona_horaria from public.unidades u where u.id = e.unidad_id) as zona) z
$$;
