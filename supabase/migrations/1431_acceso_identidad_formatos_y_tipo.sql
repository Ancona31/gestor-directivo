-- 1431 · Acceso: la identidad de la unidad, los catálogos de los formatos y el tipo de hospital siguen la regla «esto es
-- lo que vi». Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza app.fn_configurar_identidad (1100),
-- app.fn_configurar_formatos (0391) y app.fn_elegir_tipo_hospital (1100); conserva sus permisos y quién puede.
--
-- Identidad y formatos llegan con el formulario entero, y p_visto es el formulario como decía al abrir. Lo que cambió la
-- persona es la diferencia entre los dos: solo eso se compara y se guarda; lo demás se queda como esté ahora.
--  · Un renglón o un texto es un dato: si otra persona lo cambió, choca.
--  · Los renglones de la institución y los estudios de laboratorio son listas: se aplica lo que se agregó y lo que se
--    quitó a la lista de ahora. Si no caben juntos, la lista se trata como un solo dato.
-- Sin p_visto, o con el módulo apagado, se guarda el formulario entero, como antes.
-- p_clave: repetir el mismo envío no guarda otra vez; contesta cómo está.
-- Varias unidades: la unidad y el servicio salen de la sesión.

-- La lista de ahora con lo que la persona quitó y agregó entre lo visto y lo nuevo. Quitar uno y poner otro es cambiarlo
-- en su lugar. Null si no se pueden juntar: otra persona cambió el mismo renglón, solo se movió el orden o pasa del máximo.
create function app.mezclar_renglones(p_visto text[], p_ahora text[], p_nuevo text[], p_maximo integer) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v_quita text[] := array(select x from unnest(p_visto) with ordinality r(x, i) where not x = any (p_nuevo) order by i);
  v_pone text[] := array(select x from unnest(p_nuevo) with ordinality r(x, i) where not x = any (p_visto) order by i);
  v text[] := p_ahora;
begin
  if p_ahora = p_visto then
    return p_nuevo;
  elsif cardinality(v_quita) + cardinality(v_pone) = 0 then
    return null;
  end if;
  for i in 1..greatest(cardinality(v_quita), cardinality(v_pone)) loop
    if v_pone[i] is null or v_pone[i] = any (v) then
      v := array_remove(v, v_quita[i]);
    elsif v_quita[i] is null then
      v := v || v_pone[i];
    elsif v_quita[i] = any (v) then
      v := array_replace(v, v_quita[i], v_pone[i]);
    else
      return null;
    end if;
  end loop;
  return case when cardinality(v) <= p_maximo then v end;
end $$;
revoke all on function app.mezclar_renglones(text[], text[], text[], integer)
  from public, anon, authenticated, service_role;

-- ── Identidad ────────────────────────────────────────────────────────────────
drop function app.fn_configurar_identidad(jsonb);
create function app.fn_configurar_identidad(p_identidad jsonb, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_limpio jsonb;
  v_ahora jsonb;
  v_visto jsonb := p_visto;
  v_cambia jsonb;
  v_lista text[];
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular cambia la identidad de la unidad' using errcode = '42501';
  end if;
  if app.guardado_repetido(p_clave, 'identidad', jsonb_build_object('nueva', p_identidad, 'visto', p_visto)) is not null then
    return app.fn_identidad();
  end if;
  if p_identidad is null or not app.identidad_textos_validos(p_identidad)
     or (p_visto is not null and not app.identidad_textos_validos(p_visto)) then
    raise exception 'Identidad de la unidad mal formada' using errcode = '22023';
  end if;
  v_limpio := jsonb_build_object(
    'instituciones', (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}'))), '[]'::jsonb)
                        from jsonb_array_elements(coalesce(p_identidad -> 'instituciones', '[]'::jsonb)) x),
    'unidad', to_jsonb(nullif(btrim(p_identidad ->> 'unidad'), '')),
    'delegacion', to_jsonb(nullif(btrim(p_identidad ->> 'delegacion'), '')),
    'ciudad', to_jsonb(nullif(btrim(p_identidad ->> 'ciudad'), '')));
  perform from public.configuracion_servicio c
    where c.servicio_id = v_servicio and c.unidad_id = j.unidad_id for update;
  if p_visto is not null then
    if not p_visto ?& array['instituciones', 'unidad', 'delegacion', 'ciudad'] then
      raise exception 'Falta lo que se vio de la identidad' using errcode = '22023', hint = 'falta_visto';
    end if;
    if app.guardados_protegidos('acceso') then
      select jsonb_object_agg(k, i -> k) into v_ahora
        from app.fn_identidad() i, unnest(array['instituciones', 'unidad', 'delegacion', 'ciudad']) k;
      select coalesce(jsonb_object_agg(k, v_limpio -> k), '{}') into v_cambia
        from jsonb_object_keys(v_limpio) k where v_limpio -> k <> p_visto -> k;
      if v_cambia ? 'instituciones' then
        v_lista := app.mezclar_renglones(array(select jsonb_array_elements_text(p_visto -> 'instituciones')),
                                         array(select jsonb_array_elements_text(v_ahora -> 'instituciones')),
                                         array(select jsonb_array_elements_text(v_limpio -> 'instituciones')), 3);
        if v_lista is not null then
          v_cambia := v_cambia || jsonb_build_object('instituciones', v_lista);
          v_visto := v_visto || jsonb_build_object('instituciones', v_ahora -> 'instituciones');
        end if;
      end if;
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, v_visto, v_ahora, v_cambia,
        '{"instituciones": ["membrete.instituciones", "membrete.institucion"], "unidad": ["membrete.unidad"],
          "delegacion": ["membrete.delegacion"], "ciudad": ["membrete.ciudad"]}');
      v_limpio := v_ahora || v_cambia;
    end if;
  end if;
  v_limpio := jsonb_strip_nulls(v_limpio);
  update public.configuracion_servicio c
     set membrete = (c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
                     - 'servicio' - 'leyenda') || v_limpio
   where c.servicio_id = v_servicio
     and c.unidad_id = j.unidad_id
     and c.membrete is distinct from
         ((c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
           - 'servicio' - 'leyenda') || v_limpio);
  perform app.guardado_listo(p_clave, '{}');
  return app.fn_identidad();
end $$;

-- ── Catálogos de los formatos ────────────────────────────────────────────────
drop function app.fn_configurar_formatos(jsonb);
create function app.fn_configurar_formatos(p_config jsonb, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fabrica jsonb := app.formatos_config_fabrica();
  v_nuevo jsonb;
  v_ahora jsonb;
  v_visto jsonb := p_visto;
  v_cambia jsonb;
  v_lista text[];
  v_limpio jsonb;
  k text;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia los catálogos de los formatos' using errcode = '42501';
  end if;
  if app.guardado_repetido(p_clave, 'formatos', jsonb_build_object('nuevos', p_config, 'visto', p_visto)) is not null then
    return app.fn_formatos_config();
  end if;
  if p_config is not null and jsonb_typeof(p_config) = 'null' then
    p_config := null;
  end if;
  if (p_config is not null and not app.formatos_config_valida(p_config))
     or (p_visto is not null and not app.formatos_config_valida(p_visto)) then
    raise exception 'Catálogo de formatos mal formado' using errcode = '22023';
  end if;
  -- Lo que no viene es lo de fábrica.
  select jsonb_object_agg(d.key, case when jsonb_typeof(d.value) = 'string' then to_jsonb(btrim(d.value #>> '{}'))
           else (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}'))), '[]') from jsonb_array_elements(d.value) x) end)
    into v_nuevo from jsonb_each(v_fabrica || coalesce(p_config, '{}')) d;
  perform from public.configuracion_servicio c where c.servicio_id = v_servicio for update;
  if p_visto is not null then
    if not p_visto ?& array['laboratorio', 'prequirurgicos', 'riesgos', 'beneficios'] then
      raise exception 'Falta lo que se vio de los formatos' using errcode = '22023', hint = 'falta_visto';
    end if;
    if app.guardados_protegidos('acceso') then
      v_ahora := app.fn_formatos_config() - 'editable' - 'de_fabrica';
      select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_cambia
        from jsonb_each(v_nuevo) d where d.value <> p_visto -> d.key;
      foreach k in array array['laboratorio', 'prequirurgicos'] loop
        -- Si nadie más la tocó, queda tal cual, con su orden.
        if v_cambia ? k and v_ahora -> k <> p_visto -> k then
          v_lista := app.lista_protegida('acceso', array(select jsonb_array_elements_text(p_visto -> k)),
                                         array(select jsonb_array_elements_text(v_ahora -> k)),
                                         array(select jsonb_array_elements_text(v_nuevo -> k)));
          if cardinality(v_lista) <= 24 and (k <> 'laboratorio' or cardinality(v_lista) > 0) then
            v_cambia := v_cambia || jsonb_build_object(k, v_lista);
            v_visto := v_visto || jsonb_build_object(k, v_ahora -> k);
          end if;
        end if;
      end loop;
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, v_visto, v_ahora, v_cambia,
        '{"laboratorio": ["banderas.formatos.laboratorio"], "prequirurgicos": ["banderas.formatos.prequirurgicos"],
          "riesgos": ["banderas.formatos.riesgos"], "beneficios": ["banderas.formatos.beneficios"]}');
      v_nuevo := v_ahora || v_cambia;
      -- Solo abre marcado lo que sigue en la lista corta.
      v_nuevo := v_nuevo || jsonb_build_object('prequirurgicos',
        (select coalesce(jsonb_agg(x order by i), '[]')
           from jsonb_array_elements(v_nuevo -> 'prequirurgicos') with ordinality r(x, i)
          where v_nuevo -> 'laboratorio' @> x));
    end if;
  end if;
  -- Solo se guarda lo que difiere de fábrica.
  select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_limpio
    from jsonb_each(v_nuevo) d where d.value <> v_fabrica -> d.key;
  if v_limpio = '{}'::jsonb then
    update public.configuracion_servicio c set banderas = c.banderas - 'formatos'
     where c.servicio_id = v_servicio and c.banderas ? 'formatos';
  else
    update public.configuracion_servicio c set banderas = jsonb_set(c.banderas, '{formatos}', v_limpio)
     where c.servicio_id = v_servicio and c.banderas -> 'formatos' is distinct from v_limpio;
  end if;
  perform app.guardado_listo(p_clave, '{}');
  return app.fn_formatos_config();
end $$;

-- ── Tipo de hospital ─────────────────────────────────────────────────────────
-- p_visto: {"tipo", "espera"}. «espera» es la espera de cama ajustada a mano, o null si es la del tipo: elegir el tipo la
-- retira, así que también se compara. Con p_visto contesta además «espera_antes», el ajuste que se retiró, y p_espera lo vuelve a poner:
-- con los dos, «Deshacer» deja el tipo y la espera como estaban.
drop function app.fn_elegir_tipo_hospital(public.tipo_hospital);
create function app.fn_elegir_tipo_hospital(
  p_tipo public.tipo_hospital, p_visto jsonb default null, p_clave uuid default null, p_espera integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_unidad uuid;
  v_tipo public.tipo_hospital;
  v_ajuste integer;
  v_previo jsonb;
  v_antes jsonb := '{}';
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular elige el tipo de hospital' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'tipo_hospital', jsonb_build_object(
    'tipo', p_tipo, 'visto', p_visto, 'espera', p_espera));
  if v_previo is not null then
    return app.tipo_hospital_servicio(v_servicio) || v_previo;
  end if;
  if p_espera is not null and p_espera not between 1 and 72 then
    raise exception 'El umbral va de 1 a 72 horas' using errcode = '22023';
  end if;
  select u.id, u.tipo_hospital into v_unidad, v_tipo
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = v_servicio and s.unidad_id = j.unidad_id
     for no key update of u;
  perform app.revisar_guardado('acceso', 'public.unidades', v_unidad, p_visto, jsonb_build_object('tipo', v_tipo),
    jsonb_build_object('tipo', p_tipo), '{"tipo": ["tipo_hospital"]}');
  if v_tipo is distinct from p_tipo then
    -- Primero se aparta el renglón y luego se lee: así se ve lo último que se guardó.
    perform from public.configuracion_servicio c where c.servicio_id = v_servicio and c.unidad_id = v_unidad for update;
    select app.umbral_espera_cama(v_servicio) into v_ajuste
      from public.configuracion_servicio c
     where c.servicio_id = v_servicio and c.banderas #> '{censo,espera_cama_alerta_horas}' is not null;
    if p_visto ? 'espera' then
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, p_visto,
        jsonb_build_object('espera', nullif(v_ajuste, coalesce(app.umbral_urgencias_por_tipo(v_servicio), 8))),
        jsonb_build_object('espera', p_espera), '{"espera": ["banderas.censo.espera_cama_alerta_horas"]}');
    end if;
    update public.unidades u
       set tipo_hospital = p_tipo,
           nivel_atencion = coalesce(app.nivel_de_tipo_hospital(p_tipo), 2)
     where u.id = v_unidad;
    -- El tipo asigna el umbral de espera en urgencias: se retira el ajuste a mano del servicio, o se pone el que se pide.
    update public.configuracion_servicio c
       set banderas = case when p_espera is null then c.banderas #- '{censo,espera_cama_alerta_horas}'
                           else jsonb_set(case when jsonb_typeof(c.banderas -> 'censo') = 'object' then c.banderas
                                               else c.banderas || '{"censo": {}}' end,
                                          '{censo,espera_cama_alerta_horas}', to_jsonb(p_espera)) end
     where c.servicio_id = v_servicio
       and c.unidad_id = v_unidad
       and (c.banderas #> '{censo,espera_cama_alerta_horas}' is not null or p_espera is not null);
  end if;
  if p_visto is not null then
    v_antes := jsonb_build_object('espera_antes', v_ajuste);
  end if;
  perform app.guardado_listo(p_clave, v_antes);
  return app.tipo_hospital_servicio(v_servicio) || v_antes;
end $$;

revoke all on function app.fn_configurar_identidad(jsonb, jsonb, uuid), app.fn_configurar_formatos(jsonb, jsonb, uuid),
  app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_configurar_identidad(jsonb, jsonb, uuid), app.fn_configurar_formatos(jsonb, jsonb, uuid),
  app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer) to authenticated;
