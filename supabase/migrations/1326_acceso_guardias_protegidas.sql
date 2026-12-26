-- 1326 · Acceso: crear, renombrar, activar y configurar por primera vez las guardias, con la regla de «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son de 1308, 1309 y 1325.
--
--  · Crear solo agrega: no choca. Dos a la vez esperan turno y las dos quedan en la rotación; repetir con la misma
--    clave contesta la guardia ya creada.
--  · Renombrar: el nombre es un dato y sí choca (PT409).
--  · Activar o desactivar: solo hay dos valores; si otra persona ya lo hizo, ya quedó.
--  · Primera configuración: si otra persona la hizo antes, distinta, choca. Al confirmar con esa lista a la vista,
--    quedan las que se eligieron y las demás salen de la rotación desactivadas; nada se borra.
--
-- p_visto y p_clave son opcionales, como en 1324. Servicio y persona salen de la sesión.

drop function app.fn_guardia_crear(text);
create function app.fn_guardia_crear(p_nombre text, p_clave uuid default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_id uuid;
begin
  v_repetido := app.guardado_repetido(p_clave, 'guardia_crear', jsonb_build_object('nombre', p_nombre));
  if v_repetido is not null then
    return (v_repetido ->> 'id')::uuid;
  end if;
  perform app.apartar_guardias();
  insert into public.guardias (unidad_id, servicio_id, nombre)
  values (app.unidad_id(), v_servicio, btrim(p_nombre)) returning id into v_id;
  perform app.continuar_rotacion(v_servicio, coalesce(app.orden_vigente(v_servicio), '{}') || v_id);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;
comment on function app.fn_guardia_crear(text, uuid) is
  'guardado: solo agrega una guardia al final de la rotación que hay';

drop function app.fn_guardia_renombrar(uuid, text);
create function app.fn_guardia_renombrar(p_guardia uuid, p_nombre text, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_ahora text;
begin
  if app.guardado_repetido(p_clave, 'guardia_nombre',
       jsonb_build_object('guardia', p_guardia, 'nombre', p_nombre, 'visto', p_visto)) is not null then
    return;
  end if;
  select g.nombre into v_ahora from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia inexistente' using errcode = 'P0002';
  end if;
  if app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('nombre', v_ahora),
                          jsonb_build_object('nombre', btrim(p_nombre))) = 'guardar' then
    update public.guardias set nombre = btrim(p_nombre) where id = p_guardia and servicio_id = v_servicio;
  end if;
  perform app.guardado_listo(p_clave, '{}');
end $$;

drop function app.fn_guardia_activa(uuid, boolean);
create function app.fn_guardia_activa(p_guardia uuid, p_activa boolean, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_ahora boolean;
  v_orden uuid[];
begin
  if app.guardado_repetido(p_clave, 'guardia_activa',
       jsonb_build_object('guardia', p_guardia, 'activa', p_activa, 'visto', p_visto)) is not null then
    return;
  end if;
  perform app.apartar_guardias();
  select g.activa into v_ahora from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia no encontrada' using errcode = 'P0002';
  end if;
  if app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('activa', v_ahora),
                          jsonb_build_object('activa', p_activa)) = 'guardar' and v_ahora is distinct from p_activa then
    update public.guardias set activa = p_activa where id = p_guardia and servicio_id = v_servicio;
    v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
    if p_activa then
      if array_position(v_orden, p_guardia) is null then
        perform app.continuar_rotacion(v_servicio, v_orden || p_guardia);
      end if;
    elsif array_position(v_orden, p_guardia) is not null then
      perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
    end if;
  end if;
  perform app.guardado_listo(p_clave, '{}');
end $$;

drop function app.fn_guardias_iniciar(text[]);
create function app.fn_guardias_iniciar(nombres text[], p_visto jsonb default null, p_clave uuid default null)
returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora text[];
  v_orden uuid[] := '{}';
  v_id uuid;
  v_nombre text;
  v_hoy date := app.dia_de_guardia(now());
begin
  if cardinality(nombres) is null or cardinality(nombres) not between 1 and 12 then
    raise exception 'De 1 a 12 guardias' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardias_iniciar',
                                      jsonb_build_object('nombres', nombres, 'visto', p_visto));
  if v_repetido is not null then
    return array(select jsonb_array_elements_text(v_repetido -> 'ids'))::uuid[];
  end if;
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := array(select g.nombre from unnest(v_rot.orden) with ordinality o(id, i)
                     join public.guardias g on g.id = o.id and g.servicio_id = v_servicio order by o.i);
  if app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id, p_visto,
       jsonb_build_object('guardias', v_ahora),
       jsonb_build_object('guardias', array(select btrim(x) from unnest(nombres) with ordinality n(x, i) order by i)),
       '{"guardias": ["orden"]}') = 'igual' then
    v_orden := v_rot.orden;
  else
    foreach v_nombre in array nombres loop
      select g.id into v_id from public.guardias g
       where g.servicio_id = v_servicio and lower(g.nombre) = lower(btrim(v_nombre));
      if v_id is null then
        insert into public.guardias (unidad_id, servicio_id, nombre)
        values (app.unidad_id(), v_servicio, btrim(v_nombre)) returning id into v_id;
      elsif not (select activa from public.guardias where id = v_id) then
        update public.guardias set activa = true where id = v_id;
      end if;
      v_orden := v_orden || v_id;
      v_id := null;
    end loop;
    if p_visto is not null and app.guardados_protegidos('acceso') then
      update public.guardias g set activa = false
       where g.servicio_id = v_servicio and g.activa and not g.id = any (v_orden);
    end if;
    perform app.guardar_rotacion(v_servicio, v_hoy, v_orden, v_hoy);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('ids', v_orden));
  return v_orden;
end $$;

revoke all on function app.fn_guardia_crear(text, uuid), app.fn_guardia_renombrar(uuid, text, jsonb, uuid),
  app.fn_guardia_activa(uuid, boolean, jsonb, uuid), app.fn_guardias_iniciar(text[], jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_crear(text, uuid), app.fn_guardia_renombrar(uuid, text, jsonb, uuid),
  app.fn_guardia_activa(uuid, boolean, jsonb, uuid), app.fn_guardias_iniciar(text[], jsonb, uuid) to authenticated;
