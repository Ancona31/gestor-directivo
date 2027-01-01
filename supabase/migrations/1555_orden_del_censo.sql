-- Registro de cambios, PR 7 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): el censo que lee solo a quien cambió.
--
-- La pantalla junta el renglón nuevo con los que ya tenía. Para ponerlo en su lugar (le cambiaron la cama) y para saber si entró o
-- salió alguien, pide los internamientos del servicio de la sesión en el orden del censo: el mismo de app.censo_del_dia.
create function app.orden_del_censo() returns uuid[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(e.id order by e.cama nulls last, e.ingreso_en, e.id), '{}')
    from public.estancias e
   where e.servicio_id = (select app.servicio_id()) and e.egreso_en is null
$$;

revoke all on function app.orden_del_censo() from public, anon, authenticated, service_role;
grant execute on function app.orden_del_censo() to authenticated;
