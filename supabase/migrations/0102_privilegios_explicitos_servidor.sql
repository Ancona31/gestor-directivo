-- 0102 · Privilegios explícitos de la clave de servicio (service_role) en public
--
-- Defecto de staging (prueba de Ángel, Logs de Vercel): "[adjuntos] falló confirmacion (42501):
-- No se pudo leer el archivo: permission denied for table archivos". Al confirmar una subida, el
-- servidor lee bucket y ruta de public.archivos con la clave de servicio
-- (src/lib/servidor/privilegiado/archivos.ts). Ninguna migración le daba ese SELECT a
-- service_role: en el Supabase local lo recibía IMPLÍCITO (los privilegios por omisión del stack
-- local dan a service_role todo sobre las tablas que crea postgres en public; 0015 solo le
-- quitó borrar), y el proyecto hospedado no da esos privilegios por omisión.
--
-- Revisión de TODO lo que corre con la clave de servicio (src/lib/servidor/privilegiado/*,
-- scripts/instalar-cuenta.mjs; el worker usa su propio rol trabajador_mensajes):
--   - funciones (RPC): todas security definer y con grant explícito, que vigila la lista blanca de
--     999_guardas_globales.sql (canje y enlaces, intentos, retos y passkeys, instalación de
--     cuenta, primer arranque, recuperación del jefe, reservar y confirmar archivos);
--   - Auth (cuentas) y Storage: no dependen de privilegios de public;
--   - acceso directo a tablas: SOLO public.archivos (id, bucket, ruta), para descargar el objeto
--     reservado antes de calcular su SHA-256.
-- anon y authenticated ya no tenían privilegios implícitos en public (0015 los quitó y cada tabla
-- concede lo suyo): comparado tabla por tabla, local y una base sin privilegios por omisión dan
-- lo mismo para esos dos roles.
--
-- Aquí: se quita a service_role todo privilegio de tabla y secuencia en public y los privilegios
-- por omisión que lo daban, y se concede solo lo de arriba, por columnas. En la nube el revoke
-- no cambia nada de lo que la app usa; en local hace que el stack se comporte como la nube, así
-- que cualquier dependencia nueva de privilegios implícitos falla en las pruebas (y la guarda 15
-- de 999_guardas_globales.sql obliga a declararla aquí).

revoke all on all tables in schema public from service_role;
revoke all on all sequences in schema public from service_role;
alter default privileges in schema public revoke all on tables from service_role;
alter default privileges in schema public revoke all on sequences from service_role;

-- Confirmar una subida (privilegiado/archivos.ts → confirmarArchivoSubido).
grant select (id, bucket, ruta) on public.archivos to service_role;
