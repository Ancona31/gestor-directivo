-- 1425 · Acceso: el orden de la rotación de guardias y su arranque guardan con la regla de «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son de 1308, 1309 y 1424.
--
--  · fn_ordenar_rotacion solo ordena: las guardias que hay en la rotación siguen ahí, aunque la pantalla de quien
--    guarda no las trajera, y las que ya salieron no vuelven. Si dos mueven el orden distinto, choca (PT409). La
--    rotación es un ciclo: empezar la lista en otra guardia no es otro orden. Contesta el orden que quedó.
--  · fn_fijar_rotacion (el día y la guardia con que arranca) depende de toda la rotación: con otra guardia más, el
--    mismo arranque pone a otra a cubrir hoy. Por eso cualquier cambio de otra persona choca.
--  · Todo cambio de la rotación espera al anterior: se aparta el renglón del servicio.
--
-- p_visto y p_clave son opcionales, como en 1424. Servicio y persona salen de la sesión.

-- Exige al jefe y aparta la configuración de guardias de su servicio.
create function app.apartar_guardias() returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
begin
  perform from public.servicios s where s.id = v_servicio for no key update;
  return v_servicio;
end $$;

-- El renglón de app.orden_vigente: la rotación que ve la pantalla.
create function app.rotacion_vigente(servicio uuid) returns public.guardia_rotaciones
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r from public.guardia_rotaciones r
   where r.servicio_id = servicio and r.anulado_en is null and r.desde <= app.dia_de_guardia(now()) + 1
   order by r.desde desc limit 1
$$;

drop function app.fn_ordenar_rotacion(uuid[]);
create function app.fn_ordenar_rotacion(p_orden uuid[], p_visto jsonb default null, p_clave uuid default null)
returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora uuid[];
  v_final uuid[];
  v_orden uuid[] := p_orden;
begin
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rotacion_orden', jsonb_build_object('orden', p_orden, 'visto', p_visto));
  if v_repetido is not null then
    return array(select jsonb_array_elements_text(v_repetido -> 'orden'))::uuid[];
  end if;
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := coalesce(v_rot.orden, '{}');
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g where g.id = x and g.servicio_id = v_servicio)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;

  if p_visto ? 'orden' and app.guardados_protegidos('acceso') then
    v_final := app.mezclar_orden(array(select jsonb_array_elements_text(p_visto -> 'orden'))::uuid[], v_ahora, p_orden, true);
    if v_final is not null then
      v_final := app.orden_comun(v_final, v_ahora)
              || array(select x from unnest(v_ahora) with ordinality l(x, i) where not x = any (v_final) order by i);
      v_orden := v_final;
    end if;
  end if;
  if app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id,
       case when v_final is null then p_visto else jsonb_build_object('orden', v_ahora) end,
       jsonb_build_object('orden', v_ahora), jsonb_build_object('orden', v_orden)) = 'guardar' then
    if exists (select from unnest(v_orden) x
                where not exists (select from public.guardias g
                                   where g.id = x and g.servicio_id = v_servicio and g.activa)) then
      raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
    end if;
    perform app.continuar_rotacion(v_servicio, v_orden);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('orden', v_orden));
  return v_orden;
end $$;

drop function app.fn_fijar_rotacion(date, uuid[]);
create function app.fn_fijar_rotacion(p_desde date, p_orden uuid[], p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_hoy date := app.dia_de_guardia(now());
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_id uuid;
begin
  if p_desde is null or abs(p_desde - v_hoy) > 400 then
    raise exception 'Elige una fecha de arranque de este año' using errcode = '22023';
  end if;
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rotacion_arranque',
                                      jsonb_build_object('desde', p_desde, 'orden', p_orden, 'visto', p_visto));
  if v_repetido is not null then
    return (v_repetido ->> 'id')::uuid;
  end if;
  perform app.apartar_guardias();
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g where g.id = x and g.servicio_id = v_servicio)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  v_rot := app.rotacion_vigente(v_servicio);
  -- Aunque sea igual a lo que hay, se fija: lo que hay puede regir hasta mañana y el arranque rige desde hoy.
  perform app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id, p_visto,
    jsonb_build_object('rotacion', case when v_rot.id is not null then
      jsonb_build_object('ancla', coalesce(v_rot.ancla, v_rot.desde), 'orden', v_rot.orden) end),
    jsonb_build_object('rotacion', jsonb_build_object('ancla', p_desde, 'orden', p_orden)),
    '{"rotacion": ["orden", "ancla"]}');
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g
                                 where g.id = x and g.servicio_id = v_servicio and g.activa)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  v_id := app.guardar_rotacion(v_servicio, v_hoy - 1, p_orden, p_desde);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

revoke all on function app.apartar_guardias(), app.rotacion_vigente(uuid),
  app.fn_ordenar_rotacion(uuid[], jsonb, uuid), app.fn_fijar_rotacion(date, uuid[], jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_ordenar_rotacion(uuid[], jsonb, uuid), app.fn_fijar_rotacion(date, uuid[], jsonb, uuid)
  to authenticated;
