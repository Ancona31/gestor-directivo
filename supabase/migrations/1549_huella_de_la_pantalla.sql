-- Registro de cambios, PR 5 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): con qué se pinta una pantalla del piso.
--
--  · Con el módulo «piso» encendido en su servicio, el cursor de la libreta: la pantalla sabe después qué cambió y relee solo si
--    le importa. Apagado, o con un servicio del hospital en pausa, la huella de siempre (app.en_vivo_version).
--  · Es una sola consulta en los dos casos, y se pide antes de leer los datos.
create function app.huella_de_la_pantalla() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.cambios_de_la_sesion();
begin
  return case when (v -> 'modulos') ? 'piso' and app.servicio_id() is not null then v ->> 'cursor' else app.en_vivo_version() end;
end $$;

revoke all on function app.huella_de_la_pantalla() from public, anon, authenticated, service_role;
grant execute on function app.huella_de_la_pantalla() to authenticated;

-- Encender o apagar la página de familiares también se anota: es la única tabla privada que una pantalla ve cambiar.
create trigger anotar_nuevas after insert on privado.atencion_pagina referencing new table as filas
  for each statement execute function app.anotar_la_clase('servicio', 'atencion');
