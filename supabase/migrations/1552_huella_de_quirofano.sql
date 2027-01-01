-- Registro de cambios, PR 6 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): con qué se pinta una pantalla de Quirófano.
--
--  · Con «quirofano» y «piso» encendidos en el servicio de la sesión, el cursor de la libreta. Hacen falta los dos: esas pantallas
--    enseñan también lo de sus pacientes, y una sola parte de la pantalla debe leer las dos cosas para no hacerlo dos veces.
--  · Si no, la huella de siempre de esos días (app.quirofano_version).
--  · Quien no entra a Quirófano, o pide un rango no válido, recibe el mismo rechazo de antes en los dos casos.
create function app.huella_de_quirofano(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.cambios_de_la_sesion();
begin
  if app.unidad_quirofano() is not null and p_hasta >= p_desde and p_hasta - p_desde <= 62 and (v -> 'modulos') @> '["piso", "quirofano"]' then
    return v ->> 'cursor';
  end if;
  return app.quirofano_version(p_desde, p_hasta);
end $$;

revoke all on function app.huella_de_quirofano(date, date) from public, anon, authenticated, service_role;
grant execute on function app.huella_de_quirofano(date, date) to authenticated;
