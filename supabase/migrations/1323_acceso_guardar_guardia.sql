-- 1323 · Acceso: cambiar la guardia de un residente sigue la regla «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza app.fn_asignar_guardia (0174) y conserva sus permisos y todo
-- lo demás: la llama el jefe o su suplente, rige desde el día de guardia de hoy (o p_desde) y la anterior queda en su
-- historia.
--  · p_visto: {"guardia": <id o null>}, la que tenía al abrir. Se compara con la que rige el día del cambio. Sin p_visto,
--    queda la última.
--  · p_clave: repetir el mismo envío contesta lo mismo sin guardar otra vez.
--  · Contesta {"id", "igual"}. `igual`: ya estaba en esa guardia. Con la regla
--    encendida, entonces no se escribe otra asignación.
-- Varias unidades: la unidad y el servicio salen de la sesión.

drop function app.fn_asignar_guardia(uuid, uuid, date);
create function app.fn_asignar_guardia(
  p_residente uuid, p_guardia uuid, p_desde date default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_desde date := coalesce(p_desde, app.dia_de_guardia(now()));
  v_previo jsonb;
  v_id uuid;
  v_revisado text;
  a public.guardia_asignaciones;
begin
  v_previo := app.guardado_repetido(p_clave, 'guardia', jsonb_build_object(
    'residente', p_residente, 'guardia', p_guardia, 'desde', p_desde, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  if not exists (select from public.residentes r where r.personal_id = p_residente and r.servicio_id = v_servicio) then
    raise exception 'Solo residentes del servicio' using errcode = '22023';
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023';
  end if;
  perform from public.residentes r where r.personal_id = p_residente for no key update;
  select * into a from public.guardia_asignaciones x
   where x.residente_id = p_residente and x.anulado_en is null and x.desde <= v_desde
     and (x.hasta is null or x.hasta >= v_desde);
  v_revisado := app.revisar_guardado('acceso', 'public.guardia_asignaciones', a.id, p_visto,
    jsonb_build_object('guardia', a.guardia_id), jsonb_build_object('guardia', p_guardia),
    '{"guardia": ["guardia_id"]}');
  if v_revisado = 'igual' then
    v_id := a.id;
  else
    update public.guardia_asignaciones set anulado_en = now()
     where residente_id = p_residente and anulado_en is null and desde >= v_desde;
    update public.guardia_asignaciones set hasta = v_desde - 1
     where residente_id = p_residente and anulado_en is null and desde < v_desde
       and (hasta is null or hasta >= v_desde);
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
    values (app.unidad_id(), v_servicio, p_residente, p_guardia, v_desde) returning id into v_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'igual', a.guardia_id is not distinct from p_guardia));
end $$;

revoke all on function app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid) to authenticated;
