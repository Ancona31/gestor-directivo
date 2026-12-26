-- 1324 · Acceso: el rol de médico tratante guarda con la regla de «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son de 1308 y 1309.
--
-- El rol son dos cosas a la vez:
--  · quién está: lo que cada quien agrega o quita se suma, no choca;
--  · en qué orden: es un solo dato; si dos lo mueven distinto, el segundo recibe PT409 con lo que hay, quién y cuándo.
-- Nadie sale del rol porque la pantalla de quien guarda no lo traía. «Deshacer» usa la misma regla.
--
-- p_visto y p_clave son opcionales: sin p_visto, o con el módulo apagado, se guarda el orden tal como llega. La clave
-- y los renglones apartados no dependen de eso.
--
-- Varias unidades: servicio y persona salen de la sesión; todo se busca dentro de ese servicio.

-- Los de p_lista que también están en p_de, en su orden. En un ciclo (la rotación de guardias) da igual dónde empieza
-- la lista: se gira para empezar siempre por el mismo.
create function app.orden_comun(p_lista uuid[], p_de uuid[], p_ciclo boolean default false) returns uuid[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v uuid[] := array(select x from unnest(p_lista) with ordinality l(x, i) where x = any (p_de) order by i);
begin
  if p_ciclo and cardinality(v) > 0 then
    v := app.rotar_orden(v, array_position(v, (select x from unnest(v) x order by x limit 1)) - 1);
  end if;
  return v;
end $$;

-- Junta mi lista ordenada con lo que otra persona hizo mientras la veía. null: los dos movieron el orden, distinto.
create function app.mezclar_orden(p_visto uuid[], p_ahora uuid[], p_nuevo uuid[], p_ciclo boolean default false)
returns uuid[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  -- El orden de los que siguen en las tres listas: como lo vi, como está y como lo quiero.
  v_todos uuid[] := app.orden_comun(app.orden_comun(p_visto, p_ahora), p_nuevo);
  v_visto uuid[] := app.orden_comun(v_todos, v_todos, p_ciclo);
  v_ahora uuid[] := app.orden_comun(p_ahora, v_todos, p_ciclo);
  v_nuevo uuid[] := app.orden_comun(p_nuevo, v_todos, p_ciclo);
begin
  -- Nadie lo tocó desde que lo vi: queda lo mío, tal cual.
  if p_ahora = p_visto then
    return p_nuevo;
  end if;
  if v_nuevo = v_visto and app.orden_comun(p_nuevo, p_visto, p_ciclo) <> app.orden_comun(p_visto, p_nuevo, p_ciclo) then
    raise exception 'Lo que moviste ya no está en la lista' using errcode = '22023';
  end if;
  if v_nuevo = v_visto or v_nuevo = v_ahora then
    -- El orden que hay, sin los que quité y con los que agregué al final.
    return array(select x from unnest(p_ahora) with ordinality l(x, i)
                  where x = any (p_nuevo) or not x = any (p_visto) order by i)
        || array(select x from unnest(p_nuevo) with ordinality l(x, i)
                  where not x = any (p_visto) and not x = any (p_ahora) order by i);
  elsif v_ahora = v_visto then
    -- Mi orden, sin los que quitó otra persona y con los que agregó al final.
    return array(select x from unnest(p_nuevo) with ordinality l(x, i)
                  where x = any (p_ahora) or not x = any (p_visto) order by i)
        || array(select x from unnest(p_ahora) with ordinality l(x, i)
                  where not x = any (p_visto) and not x = any (p_nuevo) order by i);
  end if;
  return null;
end $$;

drop function app.fn_ordenar_rol(uuid[]);
create function app.fn_ordenar_rol(orden uuid[], p_visto jsonb default null, p_clave uuid default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_repetido jsonb;
  v_ahora uuid[];
  v_final uuid[];
  v_orden uuid[];
  v_registro uuid;
  v_total integer;
  v_validos integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ordena el rol' using errcode = '42501';
  end if;
  if orden is null then
    raise exception 'Falta el orden del rol' using errcode = '22023';
  end if;
  if cardinality(orden) <> (select count(distinct x) from unnest(orden) x where x is not null) then
    raise exception 'El rol no puede repetir ni dejar huecos' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rol', jsonb_build_object('orden', orden, 'visto', p_visto));
  if v_repetido is not null then
    return (v_repetido ->> 'total')::integer;
  end if;

  -- Un solo cambio del rol a la vez (el mismo candado del alta que entra al rol). Las personas van antes que sus
  -- datos, como en la baja.
  perform from public.servicios s where s.id = v_servicio for no key update;
  perform from public.personal p
    where p.servicio_id = v_servicio and p.tipo = 'medico_base' order by p.id for share;
  perform from public.medicos_base m where m.servicio_id = v_servicio order by m.personal_id for update;
  v_ahora := array(select m.personal_id from public.medicos_base m join public.personal p on p.id = m.personal_id
                    where m.servicio_id = v_servicio and p.activo and m.orden_rol is not null order by m.orden_rol);

  if p_visto ? 'orden' and app.guardados_protegidos('acceso') then
    v_final := app.mezclar_orden(array(select jsonb_array_elements_text(p_visto -> 'orden'))::uuid[], v_ahora, orden);
    if v_final is null then
      -- El rol vive en un renglón por médico: «quién» es quien movió el último; entrar o salir no es mover el orden.
      select c.registro_id into v_registro
        from public.medicos_base m
        cross join lateral (
          select b.registro_id, b.ocurrido_en, b.id, num_nulls(b.antes ->> 'orden_rol', b.despues ->> 'orden_rol') as entra_o_sale
            from auditoria.cambios b
           where b.tabla = 'public.medicos_base' and b.registro_id = m.personal_id and b.campos && '{orden_rol}'
             and b.antes ->> 'orden_rol' is distinct from b.despues ->> 'orden_rol'
           order by entra_o_sale, b.ocurrido_en desc, b.id desc limit 1) c
       where m.servicio_id = v_servicio
       order by c.entra_o_sale, c.ocurrido_en desc, c.id desc limit 1;
    end if;
  end if;
  v_orden := coalesce(v_final, orden, '{}');
  -- Si se pudo juntar, lo visto ya es lo que hay; si no, aquí se rechaza.
  perform app.revisar_guardado('acceso', 'public.medicos_base', v_registro,
    case when v_final is null then p_visto else jsonb_build_object('orden', v_ahora) end,
    jsonb_build_object('orden', v_ahora), jsonb_build_object('orden', v_orden), '{"orden": ["orden_rol"]}');

  v_total := cardinality(v_orden);
  select count(*) into v_validos
    from public.personal p join public.medicos_base m on m.personal_id = p.id
   where p.id = any (v_orden) and p.servicio_id = v_servicio
     and p.tipo = 'medico_base' and p.activo;
  if v_validos <> v_total then
    raise exception 'En el rol solo entran médicos de base activos del servicio' using errcode = '22023';
  end if;

  set constraints public.medicos_base_orden_rol_unico deferred;
  update public.medicos_base m set orden_rol = null
   where m.servicio_id = v_servicio and m.orden_rol is not null and not (m.personal_id = any (v_orden));
  update public.medicos_base m set orden_rol = o.lugar
    from unnest(v_orden) with ordinality as o (id, lugar)
   where m.personal_id = o.id and m.servicio_id = v_servicio and m.orden_rol is distinct from o.lugar;
  set constraints public.medicos_base_orden_rol_unico immediate;
  perform app.guardado_listo(p_clave, jsonb_build_object('total', v_total));
  return v_total;
end $$;

revoke all on function app.orden_comun(uuid[], uuid[], boolean), app.mezclar_orden(uuid[], uuid[], uuid[], boolean),
  app.fn_ordenar_rol(uuid[], jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_ordenar_rol(uuid[], jsonb, uuid) to authenticated;
