-- "Fuera de la unidad" (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
-- última sección): tipos nuevos en su propia migración, antes de usarlos (0166).
--
-- · motivo_salida_unidad: a qué sale el paciente (un toque en el embudo; "otro" pide texto).
-- · cierre_salida_unidad: cómo terminó la salida. "regreso" (regresó a la unidad), "egreso" (egresó
--   o se trasladó definitivamente estando fuera: la salida se cierra con ese evento) o "deshecho"
--   (se deshizo en su plazo: no ocurrió).

create type public.motivo_salida_unidad as enum ('estudio', 'interconsulta', 'procedimiento', 'otro');
create type public.cierre_salida_unidad as enum ('regreso', 'egreso', 'deshecho');
