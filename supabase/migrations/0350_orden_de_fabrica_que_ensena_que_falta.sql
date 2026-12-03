-- 0350 · Orden de fábrica del censo que enseña qué falta (entrevista del 2 dic, punto 18;
-- docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md y docs/propuestas/mesa/02-piso.md §5).
--
-- A 1280 px el orden de fábrica anterior (NSS, agregado, nombre, edad, #, ingreso, días,
-- diagnóstico, médico, estado…) dejaba Estado y Pendientes fuera de la pantalla. El nuevo pone
-- primero lo que dice qué le falta a cada paciente: Cama (fija) · Nombre · Diagnóstico · Estado ·
-- Pendientes · Médico, y después lo demás (NSS, agregado, edad, #, ingreso, días, Hb,
-- laboratorios, VPO · VPA), que sigue ahí para copiar.
--
-- Solo cambia el VALOR DE FÁBRICA (app.columnas_censo_fabrica, 0206): lo usa el servicio que no
-- ha guardado su Oficial. Un orden que el jefe ya guardó no se toca: vive en
-- configuracion_servicio.banderas.censo.orden_columnas y app.fn_ordenar_columnas_censo nunca
-- guarda uno igual al de fábrica (lo quita), así que todo orden guardado es una decisión del jefe
-- y se conserva tal cual. Para ver el nuevo, el jefe usa «Restablecer» en «Columnas».
--
-- app.censo_valores_de_fabrica (0206) ya llama a esta función al leer: no hay que reescribirla.
-- Espejo en la app: COLUMNAS_ORDENABLES de src/lib/dominio/censo/columnas.ts (mismo arreglo).
-- create or replace conserva los grants (authenticated y service_role, guarda 12).

create or replace function app.columnas_censo_fabrica() returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['nombre', 'diagnostico', 'estado', 'pendientes', 'medico', 'nss', 'agregado', 'edad',
               'numero', 'ingreso', 'dias', 'hb', 'labs', 'valoraciones']
$$;
