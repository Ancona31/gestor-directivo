-- 1419 · Piso: la cama, dónde espera y salir de la unidad dicen qué se veía al abrir; «Deshacer» regresa solo lo suyo.
-- Origen: docs/propuestas/fase-1-guardados.md §3.
--
--  · fn_cambiar_cama, fn_liberar_cama_fuera, fn_sale_de_unidad, fn_regreso_a_unidad, fn_espera_cama, fn_cambiar_estado y
--    fn_marcar_grave reciben lo VISTO (p_visto). Si otra persona cambió ese dato, no se guarda y se contesta qué hay, quién y
--    cuándo, con el interruptor «piso» encendido o apagado (pedido 2026-12-26-82). Lo que cambió la misma persona no se le
--    pregunta. Sin lo visto (versión anterior) se guarda como antes, con lo que 1376 impide siempre.
--  · La cama viaja como un solo dato, {cama, ajena}; dónde espera, {lugar, detalle}: un detalle no vale en otro lugar.
--  · fn_usar_cama_apartada (nueva): «Liberar y usar» en una sola operación: cambian los dos pacientes o ninguno.
--  · fn_deshacer_en_censo (nueva): regresa lo que ESE guardado reemplazó (lo dice la bitácora, no la pantalla), con su médico
--    tratante si la cama se lo dio. Si algo de eso cambió después, no toca nada y dice qué hay, quién y cuándo. Siempre, también
--    con el interruptor apagado.
--  · Repetir un guardado ya recibido (1367): «listo» solo si lo suyo sigue; si no, lo que hay ahora, quién y cuándo.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea; pacientes, salidas, esperas, claves y bitácora se buscan
-- dentro de él.

-- El paciente, apartado con el candado débil de la 1376. Si ya egresó, el mismo rechazo de siempre, ahora con quién y cuándo.
create function app.censo_apartar(p_estancia uuid, p_version integer default null) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio for no key update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  perform app.avisar_egreso(e.id);
  if e.egreso_en is not null then
    raise exception 'El paciente ya egresó del censo' using errcode = 'P0001';
  elsif p_version <> e.version then
    raise exception 'El paciente cambió mientras lo editabas; vuelve a cargar el censo'
      using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  return e;
end $$;

-- La cama como un solo dato.
create function app.cama_como_dato(p_cama text, p_ajena boolean) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('cama', jsonb_build_object('cama', p_cama, 'ajena', coalesce(p_ajena, false)))
$$;

-- Lo visto, sin lo que cambió la misma persona que guarda: su pantalla puede ir atrás de lo que ella acaba de hacer. Solo
-- busca en la bitácora si algo difiere.
create function app.visto_sin_lo_mio(p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_columnas jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k text;
  v jsonb := p_visto;
begin
  if p_visto is null or p_visto @> p_ahora then
    return p_visto;
  end if;
  for k in select jsonb_object_keys(p_ahora) loop
    if p_visto ? k and p_visto -> k <> p_ahora -> k
       and (app.guardado_ultimo_cambio(p_tabla, p_registro, array(select jsonb_array_elements_text(p_columnas -> k)))
              #>> '{por,tu}')::boolean then
      v := jsonb_set(v, array[k], p_ahora -> k);
    end if;
  end loop;
  return v;
end $$;

-- app.revisar_guardado (1309) sin mirar el interruptor: avisa siempre que la pantalla manda lo visto.
create function app.revisar_siempre(
  p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_choque text[];
  v_falta text;
begin
  if p_visto is null then
    return 'guardar';
  end if;
  select string_agg(k, ', ' order by k) into v_falta
    from jsonb_object_keys(p_nuevo) k where not (p_visto ? k and p_ahora ? k);
  if v_falta is not null then
    raise exception 'Falta lo que se vio de: %', v_falta using errcode = '22023', hint = 'falta_visto';
  end if;
  select array_agg(k order by k) into v_choque
    from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_visto -> k and p_ahora -> k <> p_nuevo -> k;
  if v_choque is not null then
    perform app.guardado_choque('dato_cambio', p_tabla, p_registro, v_choque, p_ahora, p_columnas);
  end if;
  return case when p_ahora @> p_nuevo then 'igual' else 'guardar' end;
end $$;

-- La regla para la cama de un paciente ya apartado: «guardar» o «igual», o rechaza con lo que hay.
create function app.revisar_cama(e public.estancias, p_visto jsonb, p_cama text, p_ajena boolean) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c constant jsonb := '{"cama": ["cama", "cama_ajena"]}';
  v_ahora jsonb := app.cama_como_dato(e.cama, e.cama_ajena);
begin
  return app.revisar_siempre('public.estancias', e.id,
    app.visto_sin_lo_mio('public.estancias', e.id, p_visto, v_ahora, c), v_ahora,
    -- «b 2» y «B2» son la misma (1376).
    app.cama_como_dato(case when app.clave_de_cama(e.servicio_id, p_cama) = app.clave_de_cama(e.servicio_id, e.cama) then e.cama else p_cama end, p_ajena), c);
end $$;

-- 1367 · Al repetir un guardado ya recibido: si la cama ya no es la que dejó esa persona, se le enseña la de ahora.
create function app.cama_repetida(e public.estancias, p_cama text, p_ajena boolean) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.revisar_repetido('public.estancias', e.id, app.cama_como_dato(e.cama, e.cama_ajena),
    app.cama_como_dato(case when app.clave_de_cama(e.servicio_id, p_cama) = app.clave_de_cama(e.servicio_id, e.cama) then e.cama else p_cama end, p_ajena),
    '{"cama": ["cama", "cama_ajena"]}');
end $$;

-- El renglón de la bitácora que dejó el último cambio de cama. Con el paciente apartado, el de este guardado.
create function app.cama_ultimo_cambio(e public.estancias) returns bigint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select k.id from auditoria.cambios k
   where k.tabla = 'public.estancias' and k.registro_id = e.id and k.unidad_id = e.unidad_id and k.servicio_id = e.servicio_id
     and k.operacion = 'U' and k.campos && array['cama', 'cama_ajena']
   order by k.ocurrido_en desc, k.id desc limit 1
$$;

revoke all on function app.censo_apartar(uuid, integer), app.cama_como_dato(text, boolean),
  app.visto_sin_lo_mio(text, uuid, jsonb, jsonb, jsonb), app.revisar_cama(public.estancias, jsonb, text, boolean),
  app.revisar_siempre(text, uuid, jsonb, jsonb, jsonb, jsonb), app.cama_ultimo_cambio(public.estancias),
  app.cama_repetida(public.estancias, text, boolean)
  from public, anon, authenticated, service_role;

-- ── Cambio de cama ───────────────────────────────────────────────────────────────────────────────
-- p_visto: {cama: {cama, ajena}}, como se veía al abrir.
drop function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean);
CREATE OR REPLACE FUNCTION app.fn_cambiar_cama(p_estancia uuid, p_cama text, p_intercambiar boolean DEFAULT false, p_version integer DEFAULT NULL::integer, p_de_otro_servicio boolean DEFAULT NULL::boolean, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_cama text := left(nullif(trim(p_cama), ''), 20);
  e public.estancias;
  o public.estancias;
  v_otra uuid;
  v_anterior text;
  v_antes public.estancias;
  v_cambio boolean;
  r jsonb;
begin
  if coalesce(p_intercambiar, false) and v_cama is not null then
    select x.id into v_otra from public.estancias x
     where x.servicio_id = v_servicio and x.egreso_en is null and not x.cama_ajena
       and app.clave_de_cama(v_servicio, x.cama) = app.clave_de_cama(v_servicio, v_cama) and x.id <> p_estancia
     limit 1;
  end if;
  -- 1376 · Como app.censo_tomar_estancia, pero con el candado débil: mientras espera la cama no detiene a quien, ya con ella,
  -- solo apunta a uno de estos internamientos (el reingreso apunta al anterior).
  perform from public.estancias x where x.id in (p_estancia, v_otra) and x.servicio_id = v_servicio
   order by x.id for no key update;
  e := app.censo_apartar(p_estancia);
  r := app.guardado_repetido(p_clave, 'cama', jsonb_build_object('estancia', e.id, 'cama', v_cama, 'visto', p_visto,
                                                               'intercambiar', coalesce(p_intercambiar, false)));
  if r is not null then
    perform app.cama_repetida(e, v_cama, coalesce((r ->> 'ajena')::boolean, e.cama_ajena));
    return r || jsonb_build_object('repetido', true, 'cama', e.cama, 'version', e.version, 'cama_ajena', e.cama_ajena,
                                   'cama_de_la_otra', null);
  end if;
  e := app.censo_apartar(p_estancia, p_version);
  v_antes := e;
  -- 1376 · A quien está en otro servicio no se le pone cama de aquí, y al que ya regresó no se le anota una de allá.
  -- Sin saber qué veía la pantalla (versión anterior), basta que la cama sea de este servicio.
  if coalesce(p_de_otro_servicio <> e.cama_ajena,
              e.cama_ajena and v_cama is not null
                and app.clave_de_cama(v_servicio, v_cama) is distinct from app.clave_de_cama(v_servicio, e.cama)
                and app.cama_del_servicio(v_servicio, v_cama)) then
    if e.cama_ajena and p_visto is not null then
      perform app.guardado_choque('dato_cambio', 'public.estancias', e.id, array['cama'],
        jsonb_build_object('cama', jsonb_build_object('cama', e.cama, 'ajena', true, 'servicio', (
          select m.servicio_conjunto from public.manejos_conjuntos m
           where m.estancia_id = e.id and m.servicio_id = v_servicio and m.concluido_en is null))), '{"cama": ["cama_ajena"]}');
    end if;
    raise exception 'No se cambió la cama: %.% %',
      case when e.cama_ajena then 'el paciente está ' || coalesce('con ' || (
              select m.servicio_conjunto from public.manejos_conjuntos m
               where m.estancia_id = e.id and m.servicio_id = v_servicio and m.concluido_en is null), 'en otro servicio')
                || coalesce(', en la cama ' || e.cama, ', sin cama anotada')
           else 'el paciente ya regresó a este servicio' || coalesce(' y está en la ' || e.cama, ' y espera cama') end,
      coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama_ajena']), 'cambió', 'cambiaste') || '.', ''),
      case when e.cama_ajena then 'Para ponerlo en una cama de aquí, usa «Regresa a Ortopedia».'
           else 'Vuelve a elegir la cama.' end
      using errcode = 'P0001', hint = 'cambio_de_servicio';
  end if;
  v_anterior := e.cama;
  if app.revisar_cama(e, p_visto, v_cama, e.cama_ajena) = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'cambio', false, 'ajena', e.cama_ajena, 'intercambiada_con', null))
      || jsonb_build_object('cama', e.cama, 'version', e.version, 'cama_ajena', e.cama_ajena, 'cama_de_la_otra', null);
  end if;
  if v_otra is not null and not e.cama_ajena then
    select * into o from public.estancias where id = v_otra and servicio_id = v_servicio;
    if o.egreso_en is null and app.clave_de_cama(v_servicio, o.cama) = app.clave_de_cama(v_servicio, v_cama) then
      -- El turno del rol va antes que las dos camas.
      if e.tratante_temporal then
        perform from public.rol_tratante x where x.servicio_id = v_servicio for update;
      end if;
      update public.estancias set cama = null where id = e.id and servicio_id = v_servicio;
      update public.estancias set cama = v_anterior where id = o.id and servicio_id = v_servicio;
    else
      v_otra := null;
    end if;
  else
    v_otra := null;
  end if;
  update public.estancias set cama = v_cama where id = e.id and servicio_id = v_servicio returning * into e;
  v_cambio := e.cama is distinct from v_antes.cama;
  -- Se recuerda solo lo que «Deshacer» necesita: ids y la hora. La cama de antes está en la bitácora.
  r := app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'cambio', v_cambio, 'ajena', e.cama_ajena,
    'cambio_id', case when v_cambio and v_otra is null then app.cama_ultimo_cambio(e) end, 'intercambiada_con', v_otra,
    'en', clock_timestamp()));
  return r || jsonb_build_object('cama', e.cama, 'version', e.version, 'cama_ajena', e.cama_ajena,
                                 'cama_de_la_otra', case when v_otra is not null then v_anterior end);
end $function$;
revoke all on function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean, jsonb, uuid) to authenticated;
comment on function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean, jsonb, uuid) is
  'guardado: compara la cama con la que se veía (app.revisar_cama); a quien ya está en otro servicio nunca le pone una de aquí';

-- «Liberar y usar»: la cama apartada de quien está fuera pasa a este paciente. Los dos cambian, o ninguno.
create function app.fn_usar_cama_apartada(p_estancia uuid, p_de uuid, p_cama text, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cama text := left(nullif(trim(p_cama), ''), 20);
  e public.estancias;
  o public.estancias;
  s public.salidas_de_unidad;
  r jsonb;
  v_uso jsonb;
begin
  if v_cama is null or p_de is null or p_de = p_estancia then
    raise exception 'Indica la cama y de quién es' using errcode = '22023';
  end if;
  -- Los dos, siempre en el mismo orden: dos personas cruzadas esperan, no se traban.
  perform from public.estancias x where x.id in (p_estancia, p_de) and x.servicio_id = v_servicio order by x.id for no key update;
  e := app.censo_apartar(p_estancia);
  r := app.guardado_repetido(p_clave, 'usar_cama', jsonb_build_object('estancia', e.id, 'de', p_de, 'cama', v_cama, 'visto', p_visto));
  if r is not null then
    perform app.cama_repetida(e, v_cama, false);
    return r || jsonb_build_object('repetido', true, 'cama', e.cama, 'version', e.version);
  end if;
  select * into o from public.estancias x where x.id = p_de and x.servicio_id = v_servicio;
  if o.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = o.id and x.servicio_id = v_servicio and x.cierre is null;
  if o.egreso_en is not null or s.id is null or o.cama_ajena or app.clave_de_cama(v_servicio, o.cama) is distinct from app.clave_de_cama(v_servicio, v_cama) then
    raise exception 'La % ya no está apartada: %.% Elige otra.', v_cama,
      case when o.egreso_en is not null then 'su paciente ya egresó'
           when o.cama_ajena then 'su paciente pasó a otro servicio'
           when o.cama is null then 'ya se liberó'
           when app.clave_de_cama(v_servicio, o.cama) <> app.clave_de_cama(v_servicio, v_cama) then 'su paciente ya está en la ' || o.cama
           else 'su paciente ya regresó a ella' end,
      case when o.egreso_en is null and (o.cama is null or o.cama_ajena or app.clave_de_cama(v_servicio, o.cama) <> app.clave_de_cama(v_servicio, v_cama)) then
        coalesce(' ' || app.texto_quien_y_cuando(
          app.guardado_ultimo_cambio('public.estancias', o.id, array['cama', 'cama_ajena']), 'cambió', 'cambiaste') || '.', '') else '' end
      using errcode = 'P0001', hint = 'otra_cama';
  end if;
  -- El turno del rol va antes que las camas (1376).
  if e.tratante_temporal then
    perform from public.rol_tratante x where x.servicio_id = v_servicio for update;
  end if;
  perform app.fn_liberar_cama_fuera(o.id, null, v_cama);
  v_uso := app.fn_cambiar_cama(e.id, v_cama, p_de_otro_servicio => coalesce((p_visto #>> '{cama,ajena}')::boolean, false), p_visto => p_visto);
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  r := app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'cambio', true, 'cambio_id', app.cama_ultimo_cambio(e),
    'otra', o.id, 'salida_id', s.id, 'en', clock_timestamp()));
  return r || jsonb_build_object('cama', v_uso ->> 'cama', 'version', e.version);
end $$;
revoke all on function app.fn_usar_cama_apartada(uuid, uuid, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_usar_cama_apartada(uuid, uuid, text, jsonb, uuid) to authenticated;
comment on function app.fn_usar_cama_apartada(uuid, uuid, text, jsonb, uuid) is
  'guardado: compara la cama de los dos pacientes (app.fn_liberar_cama_fuera y app.fn_cambiar_cama); cambian los dos o ninguno';

-- p_deshace: la clave del guardado que se deshace («Cambio de cama» o «Liberar y usar»).
create function app.fn_deshacer_en_censo(p_estancia uuid, p_deshace uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_otra uuid;
  e public.estancias;
  o public.estancias;
  s public.salidas_de_unidad;
  a public.esperas_de_cama;
  t public.rol_tratante;
  g privado.guardados_recibidos;
  c auditoria.cambios;
  v_puso text[];
  v_tocado text[];
  v_en timestamptz;
  r jsonb;
begin
  select * into g from privado.guardados_recibidos x
   where x.servicio_id = v_servicio and x.clave = p_deshace and x.operacion in ('cama', 'usar_cama')
     and x.resultado ->> 'estancia_id' = p_estancia::text
     and (x.personal_id = app.personal_actual() or app.es_jefe());
  if g.clave is null then
    raise exception 'Ese cambio no se puede deshacer' using errcode = 'P0002';
  end if;
  v_otra := (g.resultado ->> 'otra')::uuid;
  perform from public.estancias x where x.id in (p_estancia, v_otra) and x.servicio_id = v_servicio order by x.id for no key update;
  e := app.censo_apartar(p_estancia);
  select * into c from auditoria.cambios k
   where k.id = (g.resultado ->> 'cambio_id')::bigint and k.unidad_id = e.unidad_id and k.servicio_id = v_servicio
     and k.tabla = 'public.estancias' and k.registro_id = e.id;
  r := app.guardado_repetido(p_clave, 'deshacer_en_censo', jsonb_build_object('estancia', e.id, 'deshace', p_deshace));
  if r is not null then
    perform app.cama_repetida(e, c.antes ->> 'cama', coalesce((r ->> 'ajena')::boolean, e.cama_ajena));
    return r || jsonb_build_object('repetido', true, 'cama', e.cama);
  end if;
  if g.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; usa «Cambiar de cama»' using errcode = 'P0001';
  end if;
  if c.id is null then
    raise exception 'Ese guardado no cambió la cama: no hay qué deshacer' using errcode = 'P0001';
  end if;
  v_en := (g.resultado ->> 'en')::timestamptz;

  -- Lo que puso ese guardado: la cama y, si era la primera, su médico tratante del rol.
  v_puso := array(select x from unnest(c.campos) x where x = any (array['cama', 'cama_ajena', 'medico_tratante_id', 'tratante_temporal',
                    'rol_consumido_orden', 'rol_previo_orden', 'rol_previo_personal_id']));
  select array_agg(distinct x) into v_tocado
    from auditoria.cambios k, unnest(k.campos) x
   where k.tabla = 'public.estancias' and k.registro_id = e.id and k.unidad_id = e.unidad_id and k.servicio_id = v_servicio
     and k.ocurrido_en > v_en and (x = any (v_puso) or x = 'cama_ajena');
  if v_tocado && array['cama', 'cama_ajena'] then
    perform app.guardado_choque('dato_cambio', 'public.estancias', e.id, array['cama'], app.cama_como_dato(e.cama, e.cama_ajena),
                                '{"cama": ["cama", "cama_ajena"]}');
  elsif v_tocado is not null then
    perform app.guardado_choque('dato_cambio', 'public.estancias', e.id, array['tratante'],
      jsonb_build_object('tratante', (select p.nombre_completo from public.personal p
                                       where p.id = e.medico_tratante_id and p.servicio_id = v_servicio)),
      '{"tratante": ["medico_tratante_id", "tratante_temporal"]}');
  end if;
  -- Lo dejó esperando cama y alguien ya anotó dónde espera.
  if e.cama is null and not e.cama_ajena then
    select * into a from public.esperas_de_cama x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
    if exists (select from auditoria.cambios k
                where k.tabla = 'public.esperas_de_cama' and k.registro_id = a.id and k.unidad_id = e.unidad_id
                  and k.servicio_id = v_servicio and k.ocurrido_en > v_en) then
      perform app.guardado_choque('dato_cambio', 'public.esperas_de_cama', a.id, array['espera'],
        jsonb_build_object('espera', jsonb_build_object('lugar', a.lugar, 'detalle', a.detalle)),
        '{"espera": ["lugar", "detalle", "desde"]}');
    end if;
  end if;
  if v_otra is not null then
    select * into o from public.estancias x where x.id = v_otra and x.servicio_id = v_servicio;
    if o.egreso_en is not null then
      raise exception 'No se cambió nada: quien estaba en esa cama ya egresó.' using errcode = 'P0001';
    end if;
    if o.cama is not null or o.cama_ajena then
      perform app.guardado_choque('dato_cambio', 'public.estancias', o.id, array['cama_de_fuera'],
        jsonb_build_object('cama_de_fuera', app.cama_como_dato(o.cama, o.cama_ajena) -> 'cama'), '{"cama_de_fuera": ["cama", "cama_ajena"]}');
    end if;
    select * into s from public.salidas_de_unidad x
     where x.id = (g.resultado ->> 'salida_id')::uuid and x.servicio_id = v_servicio for update;
    if s.cierre is not null or s.cama_liberada_en is null then
      raise exception 'No se cambió nada: quien estaba en esa cama ya no está fuera de la unidad.%',
        coalesce(' ' || app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(s.cerrada_por), 'en', s.cierre_registrado_en),
                                                 'registró', 'registraste') || '.', '') using errcode = 'P0001';
    end if;
  end if;

  -- El turno del rol, antes que la cama: el mismo orden que al darla (1376).
  if 'tratante_temporal' = any (v_puso) then
    select * into t from public.rol_tratante x where x.servicio_id = v_servicio for update;
  end if;
  update public.estancias x
     set cama = c.antes ->> 'cama',
         medico_tratante_id = case when 'medico_tratante_id' = any (v_puso) then (c.antes ->> 'medico_tratante_id')::uuid else x.medico_tratante_id end,
         rol_consumido_orden = case when 'rol_consumido_orden' = any (v_puso) then (c.antes ->> 'rol_consumido_orden')::integer else x.rol_consumido_orden end,
         rol_previo_orden = case when 'rol_previo_orden' = any (v_puso) then (c.antes ->> 'rol_previo_orden')::integer else x.rol_previo_orden end,
         rol_previo_personal_id = case when 'rol_previo_personal_id' = any (v_puso) then (c.antes ->> 'rol_previo_personal_id')::uuid
                                       else x.rol_previo_personal_id end
   where x.id = e.id and x.servicio_id = v_servicio;
  if 'tratante_temporal' = any (v_puso) then
    -- Aparte: el disparador lo quita si cambia junto con el médico.
    update public.estancias x set tratante_temporal = (c.antes ->> 'tratante_temporal')::boolean
     where x.id = e.id and x.servicio_id = v_servicio;
    -- El turno del rol regresa, si nadie más lo tomó después.
    if t.ultimo_personal_id = e.medico_tratante_id and t.ultimo_orden = e.rol_consumido_orden then
      update public.rol_tratante x set ultimo_orden = e.rol_previo_orden, ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()
       where x.servicio_id = v_servicio;
    end if;
  end if;
  if v_otra is not null then
    o := app.salida_tomar_cama(o, s.cama_liberada, 'No se cambió nada.');
    update public.salidas_de_unidad x
       set cama_liberada = null, cama_liberada_en = null, cama_liberada_por = null, clave_liberacion = null
     where x.id = s.id and x.servicio_id = v_servicio;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  r := app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'ajena', e.cama_ajena));
  return r || jsonb_build_object('cama', e.cama);
end $$;
revoke all on function app.fn_deshacer_en_censo(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_deshacer_en_censo(uuid, uuid, uuid) to authenticated;
comment on function app.fn_deshacer_en_censo(uuid, uuid, uuid) is
  'guardado: solo regresa lo que ese guardado reemplazó; si algo cambió después, no escribe y dice qué hay, quién y cuándo';

-- ── Fuera de la unidad ───────────────────────────────────────────────────────────────────────────
drop function app.fn_liberar_cama_fuera(uuid, uuid, text);
CREATE OR REPLACE FUNCTION app.fn_liberar_cama_fuera(p_estancia uuid, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_cama text DEFAULT NULL::text, p_visto jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  s public.salidas_de_unidad;
  v_cama text;
  v_cambio jsonb;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_liberacion = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      -- 1367 · Si ya le dieron otra, se enseña cuál.
      perform app.cama_repetida(app.censo_apartar(s.estancia_id), null, false);
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_apartar(p_estancia);
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null for update;
  if s.id is null then
    raise exception 'No está fuera de la unidad: su cama no se libera desde aquí' using errcode = 'P0001';
  end if;
  if app.revisar_cama(e, p_visto, null, false) = 'igual' then
    -- Alguien ya la liberó: es lo que se quería.
    return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetida', true, 'cambio', false);
  end if;
  if e.cama_ajena or e.cama is null then
    raise exception 'No tiene cama apartada: ya está sin cama' using errcode = 'P0001';
  end if;
  -- 1376 · Solo se libera la cama que se nombró. Sin nombre (versión anterior), la que tenía al salir o puso esta persona.
  v_cambio := app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']);
  if coalesce(app.clave_de_cama(v_servicio, p_cama) <> app.clave_de_cama(v_servicio, e.cama),
              (v_cambio ->> 'en')::timestamptz > s.creado_en and not coalesce((v_cambio #>> '{por,tu}')::boolean, false)) then
    raise exception 'No se liberó ninguna cama: el paciente ya está en la %.%', e.cama,
      coalesce(' ' || app.texto_quien_y_cuando(v_cambio, 'cambió', 'cambiaste') || '.', '') using errcode = 'P0001', hint = 'otra_cama';
  end if;
  if s.cama_liberada_en is not null then
    raise exception 'Su cama ya se liberó una vez en esta salida; para dejarlo sin cama usa «Cambiar de cama»'
      using errcode = 'P0001';
  end if;
  v_cama := e.cama;
  update public.salidas_de_unidad
     set cama_liberada = v_cama, cama_liberada_en = now(), cama_liberada_por = app.personal_actual(),
         clave_liberacion = p_clave_idempotencia
   where id = s.id and servicio_id = v_servicio
  returning * into s;
  update public.estancias set cama = null where id = e.id and servicio_id = v_servicio;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetida', false);
end $function$;
revoke all on function app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb) from public, anon, service_role;
grant execute on function app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb) to authenticated;
comment on function app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb) is
  'guardado: libera solo la cama que se nombra (app.revisar_cama); si el paciente ya está en otra, dice en cuál y quién lo cambió';

drop function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text);
CREATE OR REPLACE FUNCTION app.fn_sale_de_unidad(p_estancia uuid, p_destino text, p_motivo motivo_salida_unidad, p_motivo_texto text DEFAULT NULL::text, p_salio_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_guarda_cama boolean DEFAULT NULL::boolean, p_cama text DEFAULT NULL::text, p_visto jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := left(nullif(regexp_replace(trim(p_destino), '\s+', ' ', 'g'), ''), 120);
  v_texto text := left(nullif(trim(p_motivo_texto), ''), 120);
  v_salio timestamptz := coalesce(p_salio_en, now());
  v_libera boolean;
  v_ya_sin_cama boolean := false;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_salida = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      -- 1367 · Si ya regresó, se deshizo la salida o le dieron otra cama, se dice.
      e := app.censo_apartar(s.estancia_id);
      select * into s from public.salidas_de_unidad x where x.id = s.id and x.servicio_id = v_servicio;
      perform app.repetido_ya_no(s.cierre is not null, s.cerrada_por, s.cierre_registrado_en);
      if not coalesce(p_guarda_cama, true) then
        perform app.cama_repetida(e, null, false);
      end if;
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'cama', e.cama,
                                                             'repetida', true);
    end if;
  end if;
  e := app.censo_apartar(p_estancia);
  if e.cama_ajena then
    raise exception 'Está en cama de otro servicio: no se marca fuera de la unidad' using errcode = 'P0001';
  end if;
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null;
  if s.id is not null then
    raise exception 'Ya está fuera de la unidad desde las %.%',
      to_char(s.salio_en at time zone app.zona_horaria_servicio(v_servicio), 'HH24:MI'),
      coalesce(' ' || app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(s.creado_por), 'en', s.creado_en),
                                               'registró', 'registraste') || '.', '') using errcode = 'P0001';
  end if;
  if v_destino is null then
    raise exception 'Indica a qué unidad va' using errcode = '22023';
  end if;
  if p_motivo is null then
    raise exception 'Indica a qué va (estudio, interconsulta, procedimiento u otro)' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_texto is null then
    raise exception 'Escribe a qué va' using errcode = '22023';
  end if;
  if p_motivo <> 'otro' then
    v_texto := null;
  end if;
  if v_salio > now() + interval '2 minutes' then
    raise exception 'La hora de salida no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_salio < e.ingreso_en then
    raise exception 'La hora de salida es antes de su ingreso' using errcode = '22023';
  end if;
  if v_salio < now() - interval '48 hours' then
    raise exception 'La hora de salida es de hace más de 48 horas' using errcode = '22023';
  end if;
  -- 1376 · Solo se libera la cama que se nombró.
  if p_cama is not null and not coalesce(p_guarda_cama, true) then
    v_ya_sin_cama := app.revisar_cama(e, p_visto, null, false) = 'igual';
  end if;
  if p_cama is not null and not coalesce(p_guarda_cama, true) and not v_ya_sin_cama
     and app.clave_de_cama(v_servicio, p_cama) is distinct from app.clave_de_cama(v_servicio, e.cama) then
    raise exception 'No se anotó la salida ni se liberó cama: el paciente ya %.%',
      coalesce('está en la ' || e.cama, 'no tiene la ' || trim(p_cama)),
      coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']), 'cambió', 'cambiaste') || '.', '')
      using errcode = 'P0001', hint = 'otra_cama';
  end if;
  v_libera := e.cama is not null and not coalesce(p_guarda_cama, true);
  if e.cama is not null and p_guarda_cama is null then
    raise exception 'Indica si se guarda su cama % o se libera', e.cama using errcode = '22023';
  end if;
  insert into public.salidas_de_unidad
    (unidad_id, servicio_id, estancia_id, destino, motivo, motivo_texto, salio_en, creado_por, clave_salida,
     cama_liberada, cama_liberada_en, cama_liberada_por)
  values (e.unidad_id, e.servicio_id, e.id, v_destino, p_motivo, v_texto, least(v_salio, now()),
          app.personal_actual(), p_clave_idempotencia,
          case when v_libera then e.cama end, case when v_libera then now() end,
          case when v_libera then app.personal_actual() end)
  returning * into s;
  if v_libera then
    -- Su cama queda libre en este momento; él sigue en el censo, sin cama.
    update public.estancias set cama = null where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $function$;
revoke all on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb)
  from public, anon, service_role;
grant execute on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb)
  to authenticated;
comment on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb) is
  'guardado: agrega una salida, con una sola abierta por paciente, y libera solo la cama que se nombra (app.revisar_cama)';

drop function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean);
CREATE OR REPLACE FUNCTION app.fn_regreso_a_unidad(p_estancia uuid, p_regreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_cama text DEFAULT NULL::text, p_en_espera boolean DEFAULT false, p_visto jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_regreso timestamptz := coalesce(p_regreso_en, now());
  v_cama text := upper(left(nullif(trim(p_cama), ''), 20));
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_regreso = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      -- 1367 · Si se deshizo, volvió a salir o ya no está en la cama a la que regresó, se dice.
      e := app.censo_apartar(s.estancia_id);
      select * into s from public.salidas_de_unidad x where x.id = s.id and x.servicio_id = v_servicio;
      perform app.repetido_ya_no(s.cierre is distinct from 'regreso');
      perform app.repetido_ya_no(true, x.creado_por, x.creado_en) from public.salidas_de_unidad x
        where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null;
      if v_cama is not null or coalesce(p_en_espera, false) then
        perform app.cama_repetida(e, v_cama, false);
      end if;
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'cama', e.cama,
                                                             'repetida', true);
    end if;
  end if;
  e := app.censo_apartar(p_estancia);
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null for update;
  if s.id is null then
    select * into s from public.salidas_de_unidad x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre = 'regreso' order by x.secuencia desc limit 1;
    raise exception 'No está fuera de la unidad.%', coalesce(' Su regreso: ' || app.texto_quien_y_cuando(
        jsonb_build_object('por', app.guardado_quien(s.cerrada_por), 'en', s.cierre_registrado_en), 'registró', 'registraste') || '.', '')
      using errcode = 'P0001';
  end if;
  if v_regreso > now() + interval '2 minutes' then
    raise exception 'La hora de regreso no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_regreso < s.salio_en then
    raise exception 'La hora de regreso es antes de la salida (%)',
      to_char(s.salio_en at time zone app.zona_horaria_servicio(v_servicio), 'HH24:MI') using errcode = '22023';
  end if;
  if v_cama is not null and app.revisar_cama(e, p_visto, v_cama, false) = 'igual' then
    v_cama := null;  -- ya tiene esa: regresa a la suya
  end if;
  if v_cama is not null and (e.cama is not null or e.cama_ajena) then
    raise exception 'Su cama % sigue apartada: regresa a ella', coalesce(e.cama, '') using errcode = '22023';
  end if;
  if s.cama_liberada_en is not null and e.cama is null and not e.cama_ajena
     and v_cama is null and not coalesce(p_en_espera, false) then
    raise exception 'Su cama % se liberó: indica a qué cama regresa o si queda en espera', s.cama_liberada
      using errcode = '22023', hint = 'pide_cama';
  end if;
  if v_cama is not null then
    e := app.salida_tomar_cama(e, v_cama, 'Elige otra cama.');
  end if;
  update public.salidas_de_unidad
     set cierre = 'regreso', cerrada_en = least(v_regreso, now()), cierre_registrado_en = now(),
         cerrada_por = app.personal_actual(), clave_regreso = p_clave_idempotencia, cama_al_regresar = v_cama
   where id = s.id and servicio_id = v_servicio
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $function$;
revoke all on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb) from public, anon, service_role;
grant execute on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb) to authenticated;
comment on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb) is
  'guardado: cierra la única salida abierta; si pide cama, la compara con la que tiene ahora (app.revisar_cama)';

-- Los dos «Deshacer» de fuera: con su plazo y su dueño de siempre; si la cama cambió después, no tocan nada y dicen quién.
CREATE OR REPLACE FUNCTION app.fn_deshacer_salida_unidad(p_salida uuid, p_que text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_que is null or p_que not in ('salida', 'regreso') then
    raise exception 'Indica qué se deshace: la salida o el regreso' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.salidas_de_unidad x
   where x.id = p_salida and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Salida de la unidad no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into s from public.salidas_de_unidad x where x.id = p_salida and x.servicio_id = v_servicio for update;
  if p_que = 'salida' then
    if s.cierre = 'deshecho' then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
    end if;
    if s.cierre is not null then
      raise exception 'Ya regresó: deshaz primero el regreso' using errcode = 'P0001';
    end if;
    if s.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
      raise exception 'Solo quien lo registró (o el jefe) puede deshacerlo' using errcode = '42501';
    end if;
    if s.creado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer; registra que regresó' using errcode = 'P0001';
    end if;
    if s.cama_liberada_en is not null and (e.cama is not null or e.cama_ajena) then
      raise exception 'No se puede deshacer la salida: ya le dieron la cama %.% Registra «Regresó».', e.cama,
        coalesce(' ' || app.texto_quien_y_cuando(app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']), 'cambió', 'cambiaste') || '.', '')
        using errcode = 'P0001', hint = 'otra_cama';
    end if;
    if s.cama_liberada_en is not null then
      e := app.salida_tomar_cama(e, s.cama_liberada,
                                 'No se puede deshacer la salida: registra «Regresó» y elige cama.');
    end if;
    update public.salidas_de_unidad
       set cierre = 'deshecho', cerrada_en = greatest(now(), salio_en), cierre_registrado_en = now(),
           cerrada_por = app.personal_actual()
     where id = s.id and servicio_id = v_servicio
    returning * into s;
  else
    if s.cierre is null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
    end if;
    if s.cierre <> 'regreso' then
      raise exception 'Esa salida no terminó con un regreso' using errcode = 'P0001';
    end if;
    if s.cerrada_por is distinct from app.personal_actual() and not app.es_jefe() then
      raise exception 'Solo quien lo registró (o el jefe) puede deshacerlo' using errcode = '42501';
    end if;
    if s.cierre_registrado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer el regreso' using errcode = 'P0001';
    end if;
    if exists (select from public.salidas_de_unidad x
                where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null) then
      raise exception 'Hubo otra salida después; deshaz primero la más reciente.%', coalesce(' ' || (
          select app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(x.creado_por), 'en', x.creado_en), 'registró', 'registraste')
            from public.salidas_de_unidad x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null) || '.', '')
        using errcode = 'P0001';
    end if;
    if s.cama_al_regresar is not null then
      if e.cama is distinct from s.cama_al_regresar or e.cama_ajena then
        raise exception 'Cambió de cama después de regresar: ahora %.%', coalesce('está en la ' || e.cama, 'no tiene cama'),
          coalesce(' ' || app.texto_quien_y_cuando(
            app.guardado_ultimo_cambio('public.estancias', e.id, array['cama', 'cama_ajena']), 'cambió', 'cambiaste') || '.', '')
          using errcode = 'P0001', hint = 'otra_cama';
      end if;
      -- Sigue fuera y sin cama: la que tomó al regresar vuelve a quedar libre.
      update public.estancias set cama = null where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
    update public.salidas_de_unidad
       set cierre = null, cerrada_en = null, cierre_registrado_en = null, cerrada_por = null, clave_regreso = null,
           cama_al_regresar = null
     where id = s.id and servicio_id = v_servicio
    returning * into s;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', false);
end $function$;
comment on function app.fn_deshacer_salida_unidad(uuid, text) is
  'guardado: deshace solo esa salida o ese regreso; si la cama cambió después, no escribe y dice quién y cuándo';

CREATE OR REPLACE FUNCTION app.fn_deshacer_liberar_cama(p_salida uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  select x.estancia_id into v_estancia from public.salidas_de_unidad x
   where x.id = p_salida and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Salida de la unidad no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into s from public.salidas_de_unidad x where x.id = p_salida and x.servicio_id = v_servicio for update;
  if s.cama_liberada_en is null then
    return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
  end if;
  if s.cierre is not null then
    raise exception 'Ya no está fuera: su cama no se devuelve desde aquí' using errcode = 'P0001';
  end if;
  if s.cama_liberada_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la liberó (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if s.cama_liberada_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; asígnale cama al regresar' using errcode = 'P0001';
  end if;
  if e.cama is not null or e.cama_ajena then
    raise exception 'Ya tiene otra cama%; no se le devuelve la %.%', coalesce(', la ' || e.cama, ''), s.cama_liberada,
      coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama', 'cama_ajena']), 'cambió', 'cambiaste') || '.', '')
      using errcode = 'P0001', hint = 'otra_cama';
  end if;
  e := app.salida_tomar_cama(e, s.cama_liberada, 'No se puede devolver.');
  update public.salidas_de_unidad
     set cama_liberada = null, cama_liberada_en = null, cama_liberada_por = null, clave_liberacion = null
   where id = s.id and servicio_id = v_servicio
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', false);
end $function$;
comment on function app.fn_deshacer_liberar_cama(uuid) is
  'guardado: devuelve solo la cama que esa salida liberó; si ya tiene otra o la ocupa alguien, no escribe y dice quién y cuándo';

-- ── Dónde espera cama ────────────────────────────────────────────────────────────────────────────
-- p_visto: {donde: {lugar, detalle}, desde}, como se veía al abrir. Lo que la persona no cambió no
-- se escribe: se queda como está ahora.
drop function app.fn_espera_cama(uuid, text, timestamptz, boolean, text);
-- Lo que contesta al guardar; recuerda en qué renglón quedó y cuándo, para saber al repetir si sigue como lo dejó.
create function app.espera_lista(p_clave uuid, a public.esperas_de_cama) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.guardado_listo(p_clave, jsonb_build_object('estancia_id', a.estancia_id, 'espera_id', a.id, 'en', clock_timestamp()));
  return app.espera_cama_json(a);
end $$;
revoke all on function app.espera_lista(uuid, public.esperas_de_cama) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app.fn_espera_cama(p_estancia uuid, p_detalle text DEFAULT NULL::text, p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_aproximada boolean DEFAULT false, p_lugar text DEFAULT NULL::text, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_detalle text := left(nullif(regexp_replace(trim(p_detalle), '\s+', ' ', 'g'), ''), 40);
  v_lugar text := nullif(trim(p_lugar), '');
  v_cambio timestamptz;
  e public.estancias;
  a public.esperas_de_cama;
  r public.esperas_de_cama;
  p public.esperas_de_cama;
  v_visto jsonb := p_visto;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_choque text[];
  j jsonb;
  c constant jsonb := '{"donde": ["lugar", "detalle"], "desde": ["desde", "llegada_aproximada"]}';
begin
  e := app.censo_apartar(p_estancia);
  if v_lugar is not null and v_lugar not in ('urgencias', 'recuperacion', 'otro') then
    raise exception 'Lugar de espera no válido' using errcode = '22023';
  end if;
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
  if a.id is null then
    raise exception 'No está esperando cama%.%', coalesce(': ya está en la ' || e.cama, ''),
      case when e.cama is null then '' else coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama', 'cama_ajena']), 'cambió', 'cambiaste') || '.', '') end
      using errcode = 'P0001';
  end if;
  j := app.guardado_repetido(p_clave, 'espera_cama', jsonb_build_object('estancia', e.id, 'detalle', p_detalle, 'desde', p_desde,
    'aproximada', p_aproximada, 'lugar', p_lugar, 'visto', p_visto));
  if j is not null then
    -- 1367 · Si otra persona movió después dónde espera o desde cuándo, se enseña lo de ahora.
    r := app.espera_inicio(a);
    select array_agg(d order by d) into v_choque from jsonb_object_keys(c) d
     where d = 'donde' and a.id::text is distinct from j ->> 'espera_id'
        or exists (select from auditoria.cambios k
                    where k.tabla = 'public.esperas_de_cama' and k.registro_id in (a.id, r.id) and k.unidad_id = e.unidad_id
                      and k.servicio_id = v_servicio and k.ocurrido_en > (j ->> 'en')::timestamptz
                      and k.campos && array(select jsonb_array_elements_text(c -> d)));
    if v_choque is not null then
      perform app.guardado_choque('dato_cambio', 'public.esperas_de_cama', case when v_choque = '{desde}' then r.id else a.id end, v_choque,
        jsonb_build_object('donde', jsonb_build_object('lugar', a.lugar, 'detalle', a.detalle), 'desde', r.desde), c);
    end if;
    return app.espera_cama_json(a) || jsonb_build_object('repetido', true, 'cambio', false);
  end if;
  v_lugar := coalesce(v_lugar, a.lugar);
  if upper(v_detalle) = 'URG' then
    v_detalle := null;
  end if;
  if v_lugar = 'otro' and v_detalle is null then
    raise exception 'Escribe dónde espera cama' using errcode = '22023';
  end if;
  if coalesce(p_aproximada, false) and p_desde is not null then
    raise exception 'O se sabe la hora de llegada o es aproximada, no ambas' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde > now() + interval '2 minutes' then
    raise exception 'La hora de llegada no puede ser después de ahora' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;

  if p_visto is not null then
    r := app.espera_inicio(a);
    v_visto := p_visto || jsonb_build_object('desde', (p_visto ->> 'desde')::timestamptz);
    v_ahora := jsonb_build_object('donde', jsonb_build_object('lugar', a.lugar, 'detalle', a.detalle), 'desde', r.desde);
    v_nuevo := jsonb_build_object('donde', jsonb_build_object('lugar', v_lugar, 'detalle', v_detalle));
    if v_nuevo -> 'donde' = v_visto -> 'donde' then
      v_lugar := a.lugar;
      v_detalle := a.detalle;
      v_nuevo := '{}';
    else
      v_visto := app.visto_sin_lo_mio('public.esperas_de_cama', a.id, v_visto, v_ahora - 'desde', c);
      perform app.revisar_siempre('public.esperas_de_cama', a.id, v_visto, v_ahora, v_nuevo, c);
    end if;
    -- La hora solo se compara si corrige la de ahora: al cambiar de lugar es la del cambio.
    if p_desde is not null and v_lugar = a.lugar then
      v_visto := app.visto_sin_lo_mio('public.esperas_de_cama', r.id, v_visto, v_ahora - 'donde', c);
      perform app.revisar_siempre('public.esperas_de_cama', r.id, v_visto, v_ahora, jsonb_build_object('desde', least(p_desde, now())), c);
      v_nuevo := v_nuevo || jsonb_build_object('desde', least(p_desde, now()));
    end if;
    if v_ahora @> v_nuevo and p_aproximada is not true then
      return app.espera_lista(p_clave, a) || jsonb_build_object('cambio', false);
    end if;
  end if;

  if v_lugar <> a.lugar then
    if a.origen = 'cambio_de_lugar' and a.creado_en > now() - interval '10 minutes' then
      select * into p from public.esperas_de_cama x
       where x.id = a.continua_de and x.servicio_id = v_servicio for update;
    end if;
    if p.id is not null and p.lugar = v_lugar and p.cierre = 'lugar' then
      -- Deshacer un cambio de lugar recién hecho: el tramo nuevo queda en cero, el anterior sigue.
      update public.esperas_de_cama
         set hasta = desde, cierre = 'lugar', cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = a.id and servicio_id = v_servicio;
      update public.esperas_de_cama
         set hasta = null, cierre = null, cerrada_por = null, cierre_registrado_en = null, detalle = v_detalle,
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = p.id and servicio_id = v_servicio
      returning * into a;
      return app.espera_lista(p_clave, a);
    elsif a.creado_en <= now() - interval '10 minutes' then
      -- Cambio de lugar de verdad: se cierra el tramo en curso y empieza otro en el lugar nuevo.
      if coalesce(p_aproximada, false) then
        raise exception 'Al cambiar de lugar se anota la hora del cambio' using errcode = '22023';
      end if;
      v_cambio := least(coalesce(p_desde, now()), now());
      if v_cambio < a.desde then
        raise exception 'El cambio de lugar no puede ser antes de que empezara la espera (%)',
          to_char(a.desde at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
          using errcode = '22023';
      end if;
      update public.esperas_de_cama
         set hasta = v_cambio, cierre = 'lugar', cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = a.id and servicio_id = v_servicio;
      insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, creado_por, origen,
                                          continua_de, lugar, detalle)
      values (e.unidad_id, e.servicio_id, e.id, v_cambio, app.personal_actual(), 'cambio_de_lugar', a.id,
              v_lugar, v_detalle)
      returning * into a;
      return app.espera_lista(p_clave, a);
    end if;
    -- Si no: es una corrección del tramo recién registrado (abajo, en el mismo tramo).
  end if;

  r := app.espera_inicio(a);
  -- La hora de un cambio de lugar se corrige entre el inicio del tramo anterior y ahora.
  if p_desde is not null and r.origen = 'cambio_de_lugar' then
    select * into p from public.esperas_de_cama x where x.id = r.continua_de and x.servicio_id = v_servicio;
    if p_desde < p.desde then
      raise exception 'El cambio de lugar no puede ser antes de que empezara la espera (%)',
        to_char(p.desde at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
        using errcode = '22023';
    end if;
  -- Solo la espera del ingreso tiene «llegada» anterior: en las demás la hora no puede ser anterior
  -- a cuando se quedó sin cama.
  elsif p_desde is not null and r.origen <> 'ingreso'
     and p_desde < least(r.desde, r.creado_en) - interval '2 minutes' then
    raise exception 'La hora no puede ser antes de que se quedara sin cama (%)',
      to_char(least(r.desde, r.creado_en) at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
      using errcode = '22023';
  end if;
  update public.esperas_de_cama
     set lugar = v_lugar, detalle = v_detalle, actualizado_en = now(), actualizado_por = app.personal_actual()
   where id = a.id and servicio_id = v_servicio;
  if coalesce(p_aproximada, false) or p_desde is not null then
    update public.esperas_de_cama
       set desde = least(case when coalesce(p_aproximada, false) and r.origen <> 'ingreso' then least(r.desde, r.creado_en)
                              when coalesce(p_aproximada, false) then least(e.ingreso_en, now())
                              else least(p_desde, now()) end, coalesce(hasta, 'infinity')),
           llegada_aproximada = coalesce(p_aproximada, false),
           actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = r.id and servicio_id = v_servicio
    returning * into r;
    -- El tramo anterior a un cambio de lugar termina cuando empieza este (nunca antes de su inicio).
    if r.origen = 'cambio_de_lugar' then
      update public.esperas_de_cama x
         set hasta = greatest(r.desde, x.desde), actualizado_en = now(), actualizado_por = app.personal_actual()
       where x.id = r.continua_de and x.servicio_id = v_servicio and x.cierre = 'lugar';
    end if;
  end if;
  select * into a from public.esperas_de_cama x where x.id = a.id and x.servicio_id = v_servicio;
  return app.espera_lista(p_clave, a);
end $function$;
revoke all on function app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid) to authenticated;
comment on function app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid) is
  'guardado: compara dónde espera y desde cuándo con lo que se veía (app.revisar_siempre); lo que no se tocó no se escribe';

-- ── Estado y grave ───────────────────────────────────────────────────────────────────────────────
-- ¿El estado sigue como lo decidió quien lo vio? No cuenta lo que se mueve solo: el protocolo (recién ingresado, listo para
-- programar) y la prealta que cumple su hora. p_visto: {estado: {estado, motivo}}. Con «deshace», además, lo último tiene que ser
-- de quien deshace.
create function app.revisar_estado(e public.estancias, p_visto jsonb, p_estado text, p_motivo text) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c constant jsonb := '{"estado": ["estado", "estado_motivo"]}';
  v jsonb := p_visto -> 'estado';
  v_sigue boolean;
  v_igual boolean := e.estado::text = p_estado and e.estado_motivo is not distinct from p_motivo;
  v_mio boolean;
  v_solo constant text[] := '{recien_ingresado,listo_para_programar}';
begin
  if v ->> 'estado' is null then
    raise exception 'Falta lo que se vio de: estado' using errcode = '22023', hint = 'falta_visto';
  end if;
  v_sigue := v ->> 'estado' = any (v_solo) and e.estado::text = any (v_solo)
             or v ->> 'estado' = e.estado::text and v ->> 'motivo' is not distinct from e.estado_motivo
             or v ->> 'estado' = 'prealta' and e.estado = 'listo_para_alta'
                and (e.estado_motivo = 'Prealta cumplida (24 h)' or v ->> 'motivo' is not distinct from e.estado_motivo);
  if not v_sigue or (p_visto ->> 'deshace')::boolean then
    v_mio := coalesce((app.guardado_ultimo_cambio('public.estancias', e.id, '{estado,estado_motivo}') #>> '{por,tu}')::boolean, false);
    if not v_mio and (not v_igual or (p_visto ->> 'deshace')::boolean) or not v_sigue and (p_visto ->> 'deshace')::boolean then
      perform app.guardado_choque('dato_cambio', 'public.estancias', e.id, array['estado'],
        jsonb_build_object('estado', jsonb_build_object('estado', e.estado, 'motivo', e.estado_motivo)), c);
    end if;
  end if;
  return case when v_igual then 'igual' else 'guardar' end;
end $$;
revoke all on function app.revisar_estado(public.estancias, jsonb, text, text) from public, anon, authenticated, service_role;

-- p_sin_cirugia: «se va sin operarse» en el mismo guardado (como el egreso, 1376): todo o nada.
drop function app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer);
CREATE OR REPLACE FUNCTION app.fn_cambiar_estado(p_estancia uuid, p_estado estado_estancia, p_motivo text DEFAULT NULL::text, p_version integer DEFAULT NULL::integer, p_visto jsonb DEFAULT NULL::jsonb, p_sin_cirugia text DEFAULT NULL::text)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_manual boolean;
  v_actual public.estancia_estados;
  v_previo public.estancia_estados;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_apartar(e.id);
  e := app.censo_tomar_estancia(e.id, p_version);
  if p_estado is null then
    raise exception 'Falta el estado' using errcode = '22023';
  end if;
  if p_estado = 'alta_demorada' and v_motivo is null then
    raise exception 'El alta demorada requiere la causa (p. ej. sin ambulancia, papeleo)' using errcode = '22023';
  end if;
  if p_estado = 'en_evolucion' and v_motivo is null then
    raise exception 'En evolución requiere motivo (p. ej. manejo médico, complicación)' using errcode = '22023';
  end if;
  if p_visto is not null and app.revisar_estado(e, p_visto, p_estado::text, v_motivo) = 'igual' and p_sin_cirugia is null then
    return e;
  end if;
  if p_sin_cirugia is not null then
    perform app.fn_se_va_sin_operarse(e.id, p_sin_cirugia);
    select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  end if;
  if p_estado = 'programado' and not exists (
       select from public.cirugias c where c.estancia_id = e.id and c.servicio_id = v_servicio and c.estado = 'programada') then
    raise exception 'Programado se marca al asignar fecha en el calendario de quirófano' using errcode = '22023';
  end if;
  if p_estado = 'listo_para_programar' then
    raise exception 'Listo para programar lo decide el protocolo (elige «según su protocolo»)' using errcode = '22023';
  end if;
  -- Listo para alta y prealta nacen de sus acciones; aquí solo el ingreso posquirúrgico (sale de
  -- quirófano al llegar) o deshacer en 10 minutos lo que se acaba de hacer.
  if p_estado in ('prealta', 'listo_para_alta') and e.estado is distinct from p_estado
     and e.via_ingreso <> 'posquirurgico' then
    select * into v_actual from public.estancia_estados
     where estancia_id = e.id and servicio_id = v_servicio and hasta is null
     order by secuencia desc limit 1;
    select * into v_previo from public.estancia_estados
     where estancia_id = e.id and servicio_id = v_servicio and secuencia < v_actual.secuencia
     order by secuencia desc limit 1;
    if v_actual.id is null or v_actual.desde < now() - interval '10 minutes'
       or v_previo.estado is distinct from p_estado then
      raise exception 'El estado ya no se cambia a mano: «listo para alta» nace de «Actualizar hoy · Ya puede irse» o de la salida del operado'
        using errcode = 'P0001', hint = 'estado_automatico';
    end if;
  end if;
  v_manual := p_estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  e.estado := p_estado;
  e.estado_manual := v_manual;
  update public.estancias
     set estado = app.estado_derivado(e), estado_manual = v_manual,
         estado_motivo = case when v_manual then v_motivo end
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  -- 0640: «Programar» y el estado, juntos (laboratorios vencidos, VPA, detenciones).
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  return e;
end $function$;
revoke all on function app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer, jsonb, text) from public, anon, service_role;
grant execute on function app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer, jsonb, text) to authenticated;
comment on function app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer, jsonb, text) is
  'guardado: compara el estado y su motivo con lo que se veía (app.revisar_estado); al deshacer, solo si lo último es de quien deshace';

-- p_visto: {grave: {grave, motivo}}. Compara solo eso, no la versión del renglón entero.
drop function app.fn_marcar_grave(uuid, boolean, text, integer);
CREATE OR REPLACE FUNCTION app.fn_marcar_grave(p_estancia uuid, p_grave boolean, p_motivo text DEFAULT NULL::text, p_version integer DEFAULT NULL::integer, p_visto jsonb DEFAULT NULL::jsonb)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_apartar(p_estancia);
  v_ahora jsonb := jsonb_build_object('grave', jsonb_build_object('grave', e.grave, 'motivo', e.grave_motivo));
  c constant jsonb := '{"grave": ["grave", "grave_motivo"]}';
  v_motivo text := left(nullif(trim(p_motivo), ''), 200);
begin
  if p_grave is null then
    raise exception 'Falta indicar si está grave' using errcode = '22023';
  end if;
  if app.revisar_siempre('public.estancias', e.id, app.visto_sin_lo_mio('public.estancias', e.id, p_visto, v_ahora, c), v_ahora,
       jsonb_build_object('grave', jsonb_build_object('grave', p_grave, 'motivo', case when p_grave then coalesce(v_motivo, e.grave_motivo) end)),
       c) = 'igual' then
    return e;
  end if;
  if p_visto is null and p_version is not null and e.version <> p_version then
    if e.grave = p_grave and (not p_grave or v_motivo is null or v_motivo is not distinct from e.grave_motivo) then
      return e;
    end if;
    raise exception 'Este paciente cambió mientras lo veías. Ahora %. Revísalo antes de cambiarlo',
      case when e.grave then 'está grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), '')
           else 'no está grave' end
      using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if p_grave and v_motivo is null and nullif(trim(e.grave_motivo), '') is null then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;
  update public.estancias
     set grave = p_grave,
         grave_motivo = case when p_grave then coalesce(v_motivo, e.grave_motivo) end
   where id = e.id and servicio_id = v_servicio;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  return e;
end $function$;
revoke all on function app.fn_marcar_grave(uuid, boolean, text, integer, jsonb) from public, anon, service_role;
grant execute on function app.fn_marcar_grave(uuid, boolean, text, integer, jsonb) to authenticated;
comment on function app.fn_marcar_grave(uuid, boolean, text, integer, jsonb) is
  'guardado: compara si está grave y por qué con lo que se veía (app.revisar_siempre); sin lo visto, la versión (1297)';

-- ── «Deshacer» un egreso ─────────────────────────────────────────────────────────────────────────
-- Los pendientes vuelven en el orden que tenían. Los pedidos en un mismo guardado comparten hora y se ordenan por su
-- identificador: el nuevo empieza como el del cerrado.
CREATE OR REPLACE FUNCTION app.pendiente_reabrir_del_egreso(x pendientes)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  insert into public.pendientes (id, unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, anterior_id, datos, creado_por,
                                 visto_en, visto_por)
  values ((left(x.id::text, 24) || right(gen_random_uuid()::text, 12))::uuid, x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion,
          case when x.origen = 'regla' and not x.cerrado_al_egreso then 'cadena' else x.origen end,
          case when x.cerrado_al_egreso then x.regla_clave end, x.id,
          (x.datos - 'sin_cirugia') || jsonb_build_object('reabre', 'egreso_deshecho', 'del_egreso', x.id)
            || case when coalesce(x.datos ->> 'reabre', 'egreso_deshecho') = 'egreso_deshecho' then '{}'
                    else jsonb_build_object('reabria', x.datos -> 'reabre') end,
          app.personal_actual(), x.visto_en, x.visto_por)
  on conflict do nothing
  returning id
$function$;
