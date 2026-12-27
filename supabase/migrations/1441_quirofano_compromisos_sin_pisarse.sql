-- 1441 · Quirófano: los compromisos de la junta sin pisarse (fase 1 de guardados, pieza 6;
-- docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
-- Antes: Ana marca «Cumplido»; Beto, con la junta pasada abierta desde antes, marca «No cumplido» y queda lo de Beto,
-- sin aviso.
--
--  · p_visto: {dato: lo que se vio al abrir}, SOLO de lo que se toca. Con quirófano protegido, si otra persona ya cambió
--    ese dato se rechaza con lo que hay, quién y cuándo; lo que ya estaba igual no se vuelve a escribir (sigue a nombre
--    de quien lo revisó) y la versión de la fila deja de rechazar lo que no chocaba.
--  · Quitar un compromiso se compara entero («compromiso»): si alguien lo corrigió, no se quita sin verlo.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió,
--    choca, también con el interruptor apagado y sin p_visto (app.quirofano_revisar, 1425).
--    Al anotar uno nuevo sigue mandando la clave que ya tenía el renglón.
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--
-- Varias unidades: la unidad sale de la sesión y el compromiso se busca en ella antes de comparar.

drop function app.fn_revisar_compromiso(uuid, text, integer);
create function app.fn_revisar_compromiso(
  p_compromiso uuid, p_estado text, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
  c public.colegiada_ciclos;
  v_ahora public.colegiada_ciclos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.colegiada_exigir(v_unidad);
  if p_estado is null or p_estado not in ('cumplido', 'no_cumplido', 'pendiente') then
    raise exception 'Marca cumplido o no cumplido' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{estado}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'revisar_compromiso', jsonb_build_array(p_compromiso, p_estado));
  k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso,
                                      case when not v_protegido and v_repetido is null then p_version end);
  if v_repetido is not null then
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_compromisos', k.id, p_visto,
      jsonb_build_object('estado', k.estado), jsonb_build_object('estado', p_estado), '{}', p_version is not null);
    return v_repetido;
  end if;
  select * into c from public.colegiada_ciclos x where x.id = k.ciclo_id and x.unidad_id = v_unidad;
  if c.cerrada_en is null then
    raise exception 'Los compromisos se revisan al iniciar la junta siguiente' using errcode = 'P0001';
  end if;
  -- La junta en que se revisa: la primera abierta (sin cerrar) después de aquella.
  select * into v_ahora from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.semana > c.semana and x.cerrada_en is null
   order by x.semana, x.junta_en, x.id
   limit 1;
  if v_ahora.id is null then
    raise exception 'Los compromisos se revisan al iniciar la junta siguiente' using errcode = 'P0001';
  end if;
  if v_protegido and app.revisar_guardado('quirofano', 'public.colegiada_compromisos', k.id, p_visto,
       jsonb_build_object('estado', k.estado), jsonb_build_object('estado', p_estado)) = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('id', k.id, 'version', k.version, 'estado', k.estado));
  end if;
  update public.colegiada_compromisos
     set estado = p_estado,
         revisado_en_ciclo_id = case when p_estado = 'pendiente' then null else v_ahora.id end,
         revisado_por = case when p_estado = 'pendiente' then null else m.id end,
         revisado_en = case when p_estado = 'pendiente' then null else now() end
   where id = k.id and unidad_id = v_unidad
  returning * into k;
  return app.guardado_listo(p_clave, jsonb_build_object('id', k.id, 'version', k.version, 'estado', k.estado));
end $$;
revoke all on function app.fn_revisar_compromiso(uuid, text, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_revisar_compromiso(uuid, text, integer, jsonb, uuid) to authenticated;

drop function app.fn_guardar_compromiso(uuid, jsonb, integer, uuid);
create function app.fn_guardar_compromiso(
  p_compromiso uuid, p_datos jsonb, p_version integer default null, p_clave uuid default null,
  p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  k public.colegiada_compromisos;
  c public.colegiada_ciclos;
  p public.programaciones_quirofano;
  v_datos constant text[] := '{responsable_personal_id,responsable_servicio_hospital_id,texto,para_fecha,programacion_id}';
  v_protegido boolean := p_compromiso is not null and p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_repetido jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos del compromiso no válidos' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - v_datos <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if p_compromiso is null then
    if p_clave is not null then
      select * into k from public.colegiada_compromisos x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
      if k.id is not null then
        return jsonb_build_object('id', k.id, 'version', k.version, 'repetido', true);
      end if;
    end if;
    begin
      c := app.colegiada_ciclo_tomar(v_unidad, (p_datos ->> 'ciclo_id')::uuid, null);
    exception when invalid_text_representation then
      raise exception 'Esa colegiada no existe' using errcode = 'P0002';
    end;
    k.ciclo_id := c.id;
  else
    v_repetido := app.guardado_repetido(p_clave, 'guardar_compromiso', jsonb_build_array(p_compromiso, p_datos));
    k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso,
                                        case when not v_protegido and v_repetido is null then p_version end);
    if k.estado <> 'pendiente' and v_repetido is null then
      raise exception 'Ese compromiso ya se revisó' using errcode = 'P0001';
    end if;
    v_ahora := to_jsonb(k);
  end if;
  begin
    if p_datos ? 'responsable_personal_id' then
      k.responsable_personal_id := (p_datos ->> 'responsable_personal_id')::uuid;
    end if;
    if p_datos ? 'responsable_servicio_hospital_id' then
      k.responsable_servicio_hospital_id := (p_datos ->> 'responsable_servicio_hospital_id')::uuid;
    end if;
    if p_datos ? 'texto' then k.texto := nullif(btrim(p_datos ->> 'texto'), ''); end if;
    if p_datos ? 'para_fecha' then k.para_fecha := (p_datos ->> 'para_fecha')::date; end if;
    if p_datos ? 'programacion_id' then k.programacion_id := (p_datos ->> 'programacion_id')::uuid; end if;
  exception when others then
    raise exception 'Revisa los datos del compromiso' using errcode = '22023';
  end;
  if v_repetido is not null then
    -- Sin fecha se puso la de la cirugía: esa no la mandó nadie.
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_compromisos', k.id, p_visto, v_ahora,
      (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(to_jsonb(k)) x
        where x.key = any (v_datos) and p_datos ? x.key and (x.key <> 'para_fecha' or x.value <> 'null')),
      '{}', p_version is not null);
    return v_repetido || '{"repetido": true}';
  end if;
  if k.responsable_personal_id is null and k.responsable_servicio_hospital_id is null then
    raise exception 'Elige quién se compromete' using errcode = '22023', hint = 'responsable';
  end if;
  if k.responsable_personal_id is not null and not app.colegiada_en_directorio(v_unidad, k.responsable_personal_id) then
    raise exception 'Esa persona no está en el directorio de la colegiada' using errcode = 'P0002';
  end if;
  if k.responsable_servicio_hospital_id is not null
     and not exists (select from public.servicios_hospital h
                      where h.id = k.responsable_servicio_hospital_id and h.unidad_id = v_unidad and h.quitado_en is null) then
    raise exception 'Ese servicio no está en el hospital' using errcode = 'P0002';
  end if;
  if k.texto is null or length(k.texto) > 200 then
    raise exception 'Escribe a qué se compromete (texto corto)' using errcode = '22023', hint = 'texto';
  end if;
  if k.programacion_id is not null then
    select * into p from public.programaciones_quirofano x
     where x.id = k.programacion_id and x.unidad_id = v_unidad and x.liberada_en is null;
    if p.id is null then
      raise exception 'Esa cirugía ya no está programada' using errcode = 'P0002';
    end if;
    k.para_fecha := coalesce(k.para_fecha, p.fecha);
  end if;
  if k.para_fecha is null then
    raise exception 'Elige para cuándo' using errcode = '22023', hint = 'para_fecha';
  end if;
  if p_compromiso is null then
    insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_personal_id,
                                              responsable_servicio_hospital_id, texto, para_fecha, programacion_id,
                                              anotado_por, clave_idempotencia)
    values (v_unidad, v_anfitrion, k.ciclo_id, k.responsable_personal_id, k.responsable_servicio_hospital_id,
            k.texto, k.para_fecha, k.programacion_id, m.id, p_clave)
    returning * into k;
    return jsonb_build_object('id', k.id, 'version', k.version, 'repetido', false);
  end if;
  if v_protegido and app.revisar_guardado('quirofano', 'public.colegiada_compromisos', k.id, p_visto, v_ahora,
       (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(to_jsonb(k)) x
         where x.key = any (v_datos) and p_datos ? x.key)) = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('id', k.id, 'version', k.version, 'repetido', false));
  end if;
  update public.colegiada_compromisos
     set responsable_personal_id = k.responsable_personal_id,
         responsable_servicio_hospital_id = k.responsable_servicio_hospital_id,
         texto = k.texto, para_fecha = k.para_fecha, programacion_id = k.programacion_id
   where id = k.id and unidad_id = v_unidad
  returning * into k;
  return app.guardado_listo(p_clave, jsonb_build_object('id', k.id, 'version', k.version, 'repetido', false));
end $$;
revoke all on function app.fn_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb) to authenticated;

drop function app.fn_mesa_guardar_compromiso(uuid, jsonb, integer, uuid);
create function app.fn_mesa_guardar_compromiso(
  p_compromiso uuid, p_datos jsonb, p_version integer default null, p_clave uuid default null,
  p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
  v_general boolean;
  v_prog uuid;
  v_resp uuid;
  r jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos del compromiso no válidos' using errcode = '22023';
  end if;
  if p_visto is not null and jsonb_typeof(p_visto) <> 'object' then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if p_compromiso is not null then
    k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, null);
  end if;
  begin
    v_general := coalesce((p_datos ->> 'general')::boolean, k.general, false);
    v_prog := case when p_datos ? 'programacion_id' then (p_datos ->> 'programacion_id')::uuid else k.programacion_id end;
    v_resp := case when p_datos ? 'responsable_servicio_hospital_id'
                   then (p_datos ->> 'responsable_servicio_hospital_id')::uuid else k.responsable_servicio_hospital_id end;
  exception when others then
    raise exception 'Revisa los datos del compromiso' using errcode = '22023';
  end;
  if not v_general and v_prog is null then
    raise exception 'El compromiso va ligado a una cirugía (o márcalo «General»)' using errcode = '22023', hint = 'cirugia';
  end if;
  if v_resp is null then
    raise exception 'Elige el servicio que se compromete' using errcode = '22023', hint = 'responsable';
  end if;
  if not exists (select from public.servicios_hospital h
                  where h.id = v_resp and h.unidad_id = v_unidad and h.quitado_en is null and h.responde_compromisos) then
    raise exception 'Ese servicio no responde compromisos' using errcode = 'P0002';
  end if;
  -- «General» no cambia una vez anotado (la cirugía ligada tampoco): lo demás, la versión y la clave son de la función de
  -- abajo.
  r := app.fn_guardar_compromiso(p_compromiso, (p_datos - 'general')
                                 || case when v_general then jsonb_build_object('programacion_id', null) else '{}'::jsonb end,
                                 p_version, p_clave,
                                 (p_visto - 'general')
                                 || case when v_general then jsonb_build_object('programacion_id', k.programacion_id) else '{}'::jsonb end);
  update public.colegiada_compromisos set general = v_general
   where id = (r ->> 'id')::uuid and unidad_id = v_unidad and general is distinct from v_general
  returning * into k;
  if k.id is not null then
    r := r || jsonb_build_object('version', k.version);
  end if;
  return r;
end $$;
revoke all on function app.fn_mesa_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb) to authenticated;

drop function app.fn_anular_compromiso(uuid, integer);
create function app.fn_anular_compromiso(
  p_compromiso uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
begin
  perform app.colegiada_exigir(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{compromiso}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if app.guardado_repetido(p_clave, 'anular_compromiso', to_jsonb(p_compromiso)) is not null then
    return;
  end if;
  k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, case when not v_protegido then p_version end);
  if k.estado <> 'pendiente' then
    raise exception 'Ese compromiso ya se revisó' using errcode = 'P0001';
  end if;
  if v_protegido then
    perform app.revisar_guardado('quirofano', 'public.colegiada_compromisos', k.id, p_visto,
      jsonb_build_object('compromiso', jsonb_build_object(
        'texto', k.texto, 'para_fecha', k.para_fecha, 'responsable_servicio_hospital_id', k.responsable_servicio_hospital_id,
        'responsable_personal_id', k.responsable_personal_id)),
      '{"compromiso": null}',
      '{"compromiso": ["texto", "para_fecha", "responsable_servicio_hospital_id", "responsable_personal_id"]}');
  end if;
  update public.colegiada_compromisos set anulado_en = now(), anulado_por = m.id
   where id = k.id and unidad_id = v_unidad;
  perform app.guardado_listo(p_clave, '{}');
end $$;
revoke all on function app.fn_anular_compromiso(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_anular_compromiso(uuid, integer, jsonb, uuid) to authenticated;
comment on function app.fn_mesa_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb) is
  'guardado: lo compara y lo guarda app.fn_guardar_compromiso, a la que llama';
