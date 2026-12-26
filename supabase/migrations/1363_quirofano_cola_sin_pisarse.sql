-- 1363 · Quirófano: el orden a mano de «Por programar» sin pisarse (fase 1 de guardados, pieza 3;
-- docs/propuestas/fase-1-guardados.md). Parte de la versión vigente; parámetros nuevos, opcionales y al final.
--
--  · Antes: Ana sube la 3; Beto, que veía 1-2-3, sube la 2, y se pierde lo de Ana. Ahora el orden es un solo dato: si otra
--    persona lo movió, se dice cuál quedó, quién y cuándo, y no se guarda nada.
--  · p_visto: {orden: los acomodados a mano, como se veían; lista: todos los que se veían}. p_clave: repetir contesta lo
--    mismo. Sin p_visto o con el interruptor apagado, queda el último, como antes.
--
-- Varias unidades: unidad y servicio salen de la sesión; los ids de otro servicio contestan «no encontrado».

drop function app.fn_ordenar_cola(text, uuid[]);
create function app.fn_ordenar_cola(p_cola text, p_ids uuid[], p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  n integer := coalesce(cardinality(p_ids), 0);
  v_visibles uuid[];
  v_ahora uuid[];
  v_ultimo uuid;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if p_cola is null or p_cola not in ('piso', 'externa') then
    raise exception 'Cola no válida' using errcode = '22023';
  end if;
  if n > 500 or (select count(distinct x) from unnest(coalesce(p_ids, '{}')) x) <> n
     or array_position(coalesce(p_ids, '{}'), null) is not null then
    raise exception 'Lista no válida' using errcode = '22023';
  end if;
  if p_visto is not null
     and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{orden,lista}'::text[] <> '{}'
          or jsonb_typeof(p_visto -> 'orden') is distinct from 'array'
          or jsonb_typeof(coalesce(p_visto -> 'lista', '[]')) <> 'array') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if app.guardado_repetido(p_clave, 'ordenar_cola', jsonb_build_array(p_cola, to_jsonb(p_ids))) is not null then
    return n;
  end if;
  if p_cola = 'piso' and exists (select from unnest(coalesce(p_ids, '{}')) x
                                  where not exists (select from public.estancias e
                                                     where e.id = x and e.servicio_id = v_servicio
                                                       and e.egreso_en is null and e.invalidada_en is null)) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if p_cola = 'externa' and exists (select from unnest(coalesce(p_ids, '{}')) x
                                     where not exists (select from public.cirugias c
                                                        where c.id = x and c.servicio_id = v_servicio
                                                          and c.origen = 'externa' and c.estado = 'en_cola')) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  -- El orden es un solo dato de toda la cola: quien llega después espera. También sin protección: sin orden previo no hay
  -- renglones que esperar, y la segunda chocaba con su índice único (23505).
  perform pg_advisory_xact_lock(hashtextextended('cola_orden:' || v_servicio || ':' || p_cola, 0));
  if p_visto is not null and app.guardados_protegidos('quirofano') then
    v_visibles := coalesce(p_ids, '{}') || array(select x::uuid from jsonb_array_elements_text(p_visto -> 'orden') x)
                  || array(select x::uuid from jsonb_array_elements_text(coalesce(p_visto -> 'lista', '[]')) x);
    -- Los acomodados que ya salieron de la cola no cuentan; los que llegaron después de abrir, sí.
    if exists (select from public.cola_orden o where o.servicio_id = v_servicio and o.cola = p_cola and o.anulado_en is null
                 and not coalesce(o.estancia_id, o.cirugia_id) = any (v_visibles)) then
      v_visibles := v_visibles || case p_cola
        when 'piso' then array(select (x ->> 'estancia_id')::uuid from jsonb_array_elements(app.cola_piso()) x)
        else array(select x.id from app.cola_externa() x) end;
    end if;
    select coalesce(array_agg(coalesce(o.estancia_id, o.cirugia_id) order by o.posicion), '{}') into v_ahora
      from public.cola_orden o
     where o.servicio_id = v_servicio and o.cola = p_cola and o.anulado_en is null
       and coalesce(o.estancia_id, o.cirugia_id) = any (v_visibles);
    select o.id into v_ultimo from public.cola_orden o
     where o.servicio_id = v_servicio and o.cola = p_cola
     order by o.anulado_en is not null, coalesce(o.anulado_en, o.en) desc, o.posicion limit 1;
    if app.revisar_guardado('quirofano', 'public.cola_orden', v_ultimo, p_visto, jsonb_build_object('orden', to_jsonb(v_ahora)),
         jsonb_build_object('orden', to_jsonb(coalesce(p_ids, '{}'))), '{"orden": ["posicion", "anulado_en"]}') = 'igual' then
      perform app.guardado_listo(p_clave, to_jsonb(n));
      return n;
    end if;
  end if;
  update public.cola_orden set anulado_en = now()
   where servicio_id = v_servicio and cola = p_cola and anulado_en is null;
  insert into public.cola_orden (unidad_id, servicio_id, cola, estancia_id, cirugia_id, posicion, por)
  select v_unidad, v_servicio, p_cola, case when p_cola = 'piso' then x end, case when p_cola = 'externa' then x end,
         o, v_quien
    from unnest(coalesce(p_ids, '{}')) with ordinality u (x, o);
  perform app.guardado_listo(p_clave, to_jsonb(n));
  return n;
end $$;
revoke all on function app.fn_ordenar_cola(text, uuid[], jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ordenar_cola(text, uuid[], jsonb, uuid) to authenticated;
