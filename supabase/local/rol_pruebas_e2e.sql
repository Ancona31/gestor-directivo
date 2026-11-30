-- SOLO PARA EL SUPABASE LOCAL DE PRUEBAS. Nunca va en supabase/migrations/ ni a la nube.
--
-- Rol de las pruebas E2E para sembrar y revisar datos ficticios por la API (PostgREST). La app
-- usa la clave de servicio (service_role) con los MISMOS privilegios que en el proyecto
-- hospedado: sin privilegios implícitos sobre las tablas de public (0102). Las pruebas no pueden
-- usar service_role para sembrar sin volver a dar esos privilegios implícitos (y ocultar otra vez
-- defectos como el de la prueba en staging: "permission denied for table archivos"), así que
-- siembran con este rol aparte. Lo aplican scripts/supabase-local.sh y
-- scripts/e2e-primer-arranque.sh después de crear o reiniciar la base. Idempotente.
do $$
begin
  if not exists (select from pg_roles where rolname = 'pruebas_e2e') then
    create role pruebas_e2e nologin bypassrls;
  end if;
end $$;

-- PostgREST cambia a este rol con el JWT de las pruebas (firmado con el secreto local).
grant pruebas_e2e to authenticator;
-- Las funciones que el servidor puede ejecutar (crear enlaces, sembrar catálogos…), sin tocar
-- la lista de quién ejecuta cada función (999_guardas_globales.sql): por pertenencia, no por grant.
grant service_role to pruebas_e2e;
grant usage on schema public, app to pruebas_e2e;
-- Sembrar, revisar y ajustar datos ficticios. Sin delete, como el resto.
grant select, insert, update on all tables in schema public to pruebas_e2e;
grant usage, select on all sequences in schema public to pruebas_e2e;
