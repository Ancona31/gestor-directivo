-- 0231 · Las comparaciones de CIE-10 se incrustan en la consulta que las usa
--
-- Hallazgo (docs/estado/reportes/f1-rendimiento-censo.md): ya en un paso (0230), la lectura del
-- censo con 96 internados hacía 3 218 llamadas a app.normalizar_cie10 (~30 ms de ~250): cada
-- renglón compara su diagnóstico contra cada prefijo de «estancia esperada», de las metas de tiempo
-- y de las listas de la configuración. Postgres no puede incrustar app.normalizar_cie10 (su cuerpo
-- tiene FROM) ni app.cie10_empieza_con (es STRICT y llama a una función que no lo es): cada
-- comparación ejecuta dos funciones SQL aparte.
--
-- Cambio: el MISMO cálculo escrito como una sola expresión (sin FROM) y sin STRICT, para que el
-- planificador las incruste. Con NULL dan NULL igual que antes (upper, regexp_replace, length,
-- replace y LIKE devuelven NULL con NULL; el CASE cae en nullif(NULL, '') = NULL). Mismas firmas,
-- IMMUTABLE y PARALLEL SAFE; `create or replace` conserva los grants. Prueba de equivalencia contra
-- los cuerpos anteriores en supabase/tests/230_censo_en_un_paso.sql.

create or replace function app.normalizar_cie10(t text) returns text
language sql immutable parallel safe called on null input as $$
  select case when length(upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g'))) > 3
              then left(upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')), 3) || '.'
                   || substr(upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')), 4)
              else nullif(upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')), '') end
$$;

create or replace function app.cie10_empieza_con(codigo text, prefijo text) returns boolean
language sql immutable parallel safe called on null input as $$
  select replace(app.normalizar_cie10(codigo), '.', '')
         like replace(app.normalizar_cie10(prefijo), '.', '') || '%'
$$;
