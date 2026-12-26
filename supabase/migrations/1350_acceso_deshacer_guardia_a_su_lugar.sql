-- 1350 · Acceso: «Deshacer» una guardia desactivada la regresa a su lugar en la rotación. Reemplaza
-- app.fn_guardia_activa (1326) y conserva sus permisos y todo lo demás.
--
--  · Al salir o entrar contesta {"antes": [...]}: la rotación que había justo antes.
--  · Con p_antes (solo «Deshacer»), la guardia vuelve detrás de la que iba antes que ella; si esa ya no está, detrás de
--    la anterior. Lo que otra persona haya movido, agregado o quitado mientras tanto se queda.
--  · Sin p_antes («Reactivar»), entra al final, como siempre.
--
-- De p_antes solo se usa el orden: a la rotación no entra ninguna otra guardia. Servicio y persona salen de la sesión.

-- p_orden con la guardia puesta donde estaba en p_antes. La rotación es un ciclo: antes de la primera va la última.
create function app.orden_con_su_lugar(p_orden uuid[], p_guardia uuid, p_antes uuid[]) returns uuid[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  n integer := coalesce(cardinality(p_antes), 0);
  v_lugar integer := array_position(p_antes, p_guardia);
  v_i integer;
begin
  for k in 1..n - 1 loop
    exit when v_lugar is null;
    v_i := array_position(p_orden, p_antes[((v_lugar - 1 - k + n) % n) + 1]);
    if v_i is not null then
      return p_orden[:v_i] || p_guardia || p_orden[v_i + 1:];
    end if;
  end loop;
  return p_orden || p_guardia;
end $$;

drop function app.fn_guardia_activa(uuid, boolean, jsonb, uuid);
create function app.fn_guardia_activa(
  p_guardia uuid, p_activa boolean, p_visto jsonb default null, p_clave uuid default null, p_antes uuid[] default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_ahora boolean;
  v_orden uuid[];
begin
  v_repetido := app.guardado_repetido(p_clave, 'guardia_activa',
    jsonb_build_object('guardia', p_guardia, 'activa', p_activa, 'visto', p_visto, 'antes', p_antes));
  if v_repetido is not null then
    return v_repetido;
  end if;
  perform app.apartar_guardias();
  select g.activa into v_ahora from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia no encontrada' using errcode = 'P0002';
  end if;
  v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
  if app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('activa', v_ahora),
                          jsonb_build_object('activa', p_activa)) = 'guardar' and v_ahora is distinct from p_activa then
    update public.guardias set activa = p_activa where id = p_guardia and servicio_id = v_servicio;
    if p_activa then
      if array_position(v_orden, p_guardia) is null then
        perform app.continuar_rotacion(v_servicio, app.orden_con_su_lugar(v_orden, p_guardia, p_antes));
      end if;
    elsif array_position(v_orden, p_guardia) is not null then
      perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_orden));
end $$;

revoke all on function app.orden_con_su_lugar(uuid[], uuid, uuid[]),
  app.fn_guardia_activa(uuid, boolean, jsonb, uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_activa(uuid, boolean, jsonb, uuid, uuid[]) to authenticated;
