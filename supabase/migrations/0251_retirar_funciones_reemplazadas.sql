-- 0251 · Funciones reemplazadas que seguían ejecutables (f1-endurecer-piso, hallazgo 2 de
-- docs/auditoria/2026-12-01-cierre-piso.md).
--
-- Inventario (catálogo vivo tras 0250): funciones de app con EXECUTE para authenticated que
-- ninguna ruta, acción ni prueba e2e llama (src/, worker/src, e2e, scripts) y tienen sucesora:
--
--   * app.fn_egresar(uuid, tipo_egreso) — 0013. La sucesora es app.fn_egresar_censo (0042 en
--     adelante; 0215 hora real, 0220 72 h). La vieja egresaba sin medio ni unidad de destino, sin
--     la regla de ambulancia, sin cerrar pendientes y sin hora real (reproducción: residente A,
--     fn_egresar(e, 'traslado') → traslado sin medio ni destino). Ninguna otra función la llama
--     (pg_proc.prosrc), solo pruebas SQL, que pasan a la sucesora. Se ELIMINA: no queda nada
--     que la necesite y un stub seguiría siendo superficie en la Data API.
--   * app.fn_marcar_actividad() — 0080. La sucesora para el cliente es app.fn_estado_sesion
--     (p_marcar, 0216), que la llama por dentro (security definer, no necesita el grant). Directa
--     permitía rejuvenecer la sesión sin pasar por la regla de 0216 (las precargas no cuentan).
--     Se queda como función interna: solo se le quita el EXECUTE.
--
-- Revisadas y que se quedan (no tienen sucesora): app.fn_tomar_turno (kiosko de turnos de
-- atención: el bloque aún no tiene pantalla; sin cambios). Las demás funciones de app concedidas
-- a authenticated que src/ no nombra son lectores o reglas que llaman políticas, vistas u otras
-- funciones (guarda 13) — ver el reporte docs/estado/reportes/f1-endurecer-piso.md.

drop function app.fn_egresar(uuid, public.tipo_egreso);

revoke execute on function app.fn_marcar_actividad() from authenticated;
