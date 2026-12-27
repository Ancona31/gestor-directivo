-- 1444 · Piso: «¿Va a requerir cirugía?», «Iniciar protocolo quirúrgico» y «¿Requiere material?» al ingresar dicen qué se veía al
-- abrir, y cada uno es una sola operación: su respuesta de material va en el mismo guardado o no se guarda nada.
--
-- · Si otra persona ya contestó otra cosa, no se cambia nada y se dice qué hay, quién y cuándo; siempre, con la protección encendida o
--   apagada. Se compara solo lo que ese guardado cambia: si va a requerir cirugía, si requiere material y el estado que se quitaría.
--   Lo que cambió uno mismo no se pregunta (1419).
-- · Repetir con la misma clave contesta como la primera vez solo si lo suyo sigue (1367).
-- · «Deshacer» el inicio del protocolo regresa también la respuesta de material que puso. Si otra persona ya cambió algo de eso o
--   atendió lo que se pidió, no toca nada y lo dice.
-- · Sin lo visto (la versión anterior) contestan y guardan como antes.
-- La respuesta de material la guarda la función de Material (1322); aquí solo se llama.

alter table public.protocolo_inicios add column material_previo jsonb, add column prealta_hasta_previa timestamptz;
comment on column public.protocolo_inicios.material_previo is
  'Si ese inicio cambió «¿Requiere material?»: lo que puso (puso) y lo que había (requiere, en, por), para deshacerlo';
comment on column public.protocolo_inicios.prealta_hasta_previa is
  'Si estaba en prealta: hasta cuándo, para que «Deshacer» no reinicie sus 24 horas';

-- Si va a requerir cirugía, como lo enseña la pregunta: null mientras sigue abierta.
create function app.cirugia_contestada(e public.estancias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when exists (select from public.pendientes p
                            where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'preguntar_cirugia'
                              and p.estado = 'abierto')
              then 'null' else to_jsonb(e.requiere_protocolo) end
$$;

-- Si requiere material: un pendiente de material abierto también es un «Sí», aunque nadie contestara la pregunta (1322).
create function app.material_dicho(e public.estancias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when exists (select from public.pendientes p
                            where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'material_osteosintesis'
                              and p.estado = 'abierto')
              then 'true' else coalesce(to_jsonb(e.requiere_material), 'null') end
$$;

-- Quién y cuándo dejó ese dato como está.
create function app.protocolo_quien(e public.estancias, p_dato text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb;
  p public.pendientes;
begin
  if p_dato = 'material' then
    v := app.guardado_ultimo_cambio('public.estancias', e.id, '{requiere_material}');
    if e.requiere_material is not true then
      select * into p from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
       order by x.creado_en desc, x.id limit 1;
      if p.id is not null then
        v := jsonb_build_object('por', app.guardado_quien(p.creado_por), 'en', p.creado_en);
      end if;
    end if;
    return v;
  end if;
  -- La pregunta se cierra al contestarla, aunque el protocolo siga igual; después pudo cambiar por otro lado.
  v := app.guardado_ultimo_cambio('public.estancias', e.id, '{requiere_protocolo}');
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo = 'preguntar_cirugia'
   order by coalesce(x.cerrado_en, x.creado_en) desc, x.id limit 1;
  if coalesce(p.cerrado_en, p.creado_en) >= coalesce((v ->> 'en')::timestamptz, '-infinity') then
    v := jsonb_build_object('por', app.guardado_quien(case when p.cerrado_en is null then p.creado_por else p.cerrado_por end),
                            'en', coalesce(p.cerrado_en, p.creado_en));
  end if;
  return v;
end $$;

/**
 * Compara `cirugia`, `material` y, si se quitaría, el estado, y avisa de todo lo que otra persona cambió en una sola tarjeta.
 * p_modo: «guardar» con lo visto al abrir; «repetir», contra lo que dejó ese guardado; «deshacer», igual, sin lo que cambió uno mismo.
 */
create function app.protocolo_revisar(e public.estancias, p_modo text, p_visto jsonb, p_nuevo jsonb, p_estado boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k text;
  v_ahora jsonb := jsonb_build_object('cirugia', app.cirugia_contestada(e), 'material', app.material_dicho(e));
  v_quien jsonb;
  v_datos jsonb := '[]';
  v_detalle text;
begin
  for k in select x from jsonb_object_keys(p_nuevo) x order by x loop
    if p_modo = 'guardar' and not p_visto ? k then
      raise exception 'Falta lo que se vio de: %', k using errcode = '22023', hint = 'falta_visto';
    end if;
    if v_ahora -> k = p_nuevo -> k or p_modo = 'guardar' and v_ahora -> k = p_visto -> k then
      continue;
    end if;
    v_quien := app.protocolo_quien(e, k);
    if p_modo = 'repetir' or (v_quien #>> '{por,tu}')::boolean is not true then
      v_datos := v_datos || (jsonb_build_object('dato', k, 'ahora', v_ahora -> k) || v_quien);
    end if;
  end loop;
  if p_estado and p_modo = 'guardar' then
    begin
      perform app.revisar_estado(e, p_visto, 'recien_ingresado', null);
    exception when sqlstate 'PT409' then
      get stacked diagnostics v_detalle = pg_exception_detail;
      v_datos := v_datos || (v_detalle::jsonb -> 'datos');
    end;
  elsif p_estado then
    v_quien := app.guardado_ultimo_cambio('public.estancias', e.id, '{estado,estado_motivo}');
    if (v_quien #>> '{por,tu}')::boolean is not true then
      v_datos := v_datos || (jsonb_build_object('dato', 'estado', 'ahora',
                               jsonb_build_object('estado', e.estado, 'motivo', e.estado_motivo)) || v_quien);
    end if;
  end if;
  if v_datos <> '[]' then
    raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
      using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', v_datos)::text;
  end if;
end $$;

-- Guarda «¿Requiere material?» con la función de Material. Un «No» se lleva también el pendiente abierto, como en el panel de Material
-- (1322); si ya se pidió, no se guarda. Lo revisado antes va como visto: aquí ya no vuelve a preguntar.
create function app.protocolo_material(e public.estancias, p_requiere boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d record;
begin
  if app.material_dicho(e) = to_jsonb(p_requiere) and e.requiere_material is not distinct from p_requiere then
    return;
  end if;
  if not p_requiere then
    d := app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
    if (d.c).estado is distinct from 'realizada'
       and app.material_estado_de(d.c, d.e, d.m) not in ('falta_pedir', 'sin_contestar', 'no_requiere') then
      raise exception 'El material ya se pidió' using errcode = 'P0001', hint = 'estado';
    end if;
  end if;
  perform app.fn_contestar_material(e.id, p_requiere, p_visto => jsonb_build_object('requiere_material',
            case when p_requiere then to_jsonb(e.requiere_material) else app.material_dicho(e) end));
  if not p_requiere then
    perform app.material_quitar_pendientes(e.servicio_id, e.id);
  end if;
end $$;
revoke all on function app.cirugia_contestada(public.estancias), app.material_dicho(public.estancias),
  app.protocolo_quien(public.estancias, text), app.protocolo_revisar(public.estancias, text, jsonb, jsonb, boolean),
  app.protocolo_material(public.estancias, boolean) from public, anon, authenticated, service_role;

-- ── «¿Requiere material?» al ingresar ─────────────────────────────────────────────────────────────────────────────────────────
create function app.fn_requiere_material(p_estancia uuid, p_requiere boolean, p_visto jsonb, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_apartar(p_estancia);
  v_nuevo jsonb := jsonb_build_object('material', p_requiere);
  r jsonb;
begin
  if p_requiere is null or p_visto is null then
    raise exception 'Contesta si requiere material de osteosíntesis: Sí o No' using errcode = '22023';
  end if;
  r := app.guardado_repetido(p_clave, 'requiere_material', jsonb_build_object('estancia', e.id, 'nuevo', v_nuevo, 'visto', p_visto));
  if r is not null then
    perform app.protocolo_revisar(e, 'repetir', null, v_nuevo, false);
    return r || '{"repetido": true}';
  end if;
  perform app.protocolo_revisar(e, 'guardar', p_visto, v_nuevo, false);
  perform app.protocolo_material(e, p_requiere);
  return app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'requiere', p_requiere));
end $$;
revoke all on function app.fn_requiere_material(uuid, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_requiere_material(uuid, boolean, jsonb, uuid) to authenticated;
comment on function app.fn_requiere_material(uuid, boolean, jsonb, uuid) is
  'guardado: compara siempre la respuesta de material que se veía (app.protocolo_revisar)';

-- ── «¿Va a requerir cirugía?», con su respuesta de material ───────────────────────────────────────────────────────────────────
drop function app.fn_responder_cirugia(uuid, boolean);
CREATE FUNCTION app.fn_responder_cirugia(p_estancia uuid, p_requiere boolean, p_material boolean DEFAULT NULL::boolean,
                                          p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.estancias := app.censo_apartar(p_estancia);
  -- Con «No» no hay material que contestar.
  v_nuevo jsonb := jsonb_build_object('cirugia', p_requiere)
                   || case when p_requiere and p_material is not null then jsonb_build_object('material', p_material) else '{}' end;
  r jsonb;
begin
  if p_requiere is null then
    raise exception 'Indica si va a requerir cirugía' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  r := app.guardado_repetido(p_clave, 'responder_cirugia', jsonb_build_object('estancia', e.id, 'nuevo', v_nuevo, 'visto', p_visto));
  if r is not null then
    perform app.protocolo_revisar(e, 'repetir', null, v_nuevo, false);
    return r || jsonb_build_object('repetido', true, 'estado', e.estado, 'version', e.version);
  end if;
  if p_visto is not null then
    perform app.protocolo_revisar(e, 'guardar', p_visto, v_nuevo, p_requiere and e.estado = 'en_evolucion');
    if p_requiere and p_material is null and e.requiere_material is null then
      raise exception 'Contesta si requiere material de osteosíntesis' using errcode = '22023';
    end if;
  end if;
  -- Ya lo contestó igual otra persona: no se escribe otra vez.
  if p_visto is null or app.cirugia_contestada(e) <> v_nuevo -> 'cirugia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = case when p_requiere then 'Sí va a requerir cirugía'
                              else 'No requiere cirugía: seguimiento con actualización diaria' end
     where estancia_id = e.id and servicio_id = e.servicio_id and tipo = 'preguntar_cirugia' and estado = 'abierto';
    if p_requiere then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
             cierre_nota = 'Requiere cirugía: entra al protocolo prequirúrgico'
       where estancia_id = e.id and servicio_id = e.servicio_id and tipo = 'a_cargo_otro_servicio' and estado = 'abierto';
      update public.estancias
         set estado = 'recien_ingresado', estado_manual = false, estado_motivo = null
       where id = e.id and servicio_id = e.servicio_id and estado = 'en_evolucion';
      e := app.fn_requiere_protocolo(e.id, true);
      perform app.asegurar_pendientes_regla(e, true);  -- idempotente; por si ya tenía protocolo
    else
      e := app.fn_requiere_protocolo(e.id, false);
    end if;
  end if;
  if v_nuevo ? 'material' then
    select * into e from public.estancias where id = p_estancia and servicio_id = e.servicio_id;
    perform app.protocolo_material(e, p_material);
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = e.servicio_id;
  return app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'estado', e.estado,
                                                        'requiere_protocolo', e.requiere_protocolo, 'version', e.version));
end $function$;
revoke all on function app.fn_responder_cirugia(uuid, boolean, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_responder_cirugia(uuid, boolean, boolean, jsonb, uuid) to authenticated;
comment on function app.fn_responder_cirugia(uuid, boolean, boolean, jsonb, uuid) is
  'guardado: compara siempre lo que se veía de cirugía, material y estado (app.protocolo_revisar)';

-- ── «Iniciar protocolo quirúrgico», con su respuesta de material ──────────────────────────────────────────────────────────────
drop function app.fn_iniciar_protocolo(uuid, text[], text, uuid);
CREATE FUNCTION app.fn_iniciar_protocolo(p_estancia uuid, p_tipos text[], p_material text DEFAULT NULL::text, p_clave uuid DEFAULT NULL::uuid,
                                          p_requiere_material boolean DEFAULT NULL::boolean, p_visto jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  i public.protocolo_inicios;
  prop jsonb;
  r jsonb;
  t text;
  v jsonb;
  m public.pendientes;
  v_id uuid := gen_random_uuid();
  v_tipos text[] := array(select distinct x from unnest(coalesce(p_tipos, '{}')) x where x is not null);
  v_material text := left(nullif(regexp_replace(trim(coalesce(p_material, '')), '\s+', ' ', 'g'), ''), 300);
  v_pedidos text[] := '{}';
  v_omitidos text[] := '{}';
  v_creados uuid[] := '{}';
  v_cerrados uuid[] := '{}';
  v_datos jsonb := jsonb_build_object('protocolo_inicio', v_id);
  v_salida boolean;
  v_previo public.estancias;
  v_nuevo jsonb := '{"cirugia": true}'::jsonb
                   || case when p_requiere_material is not null then jsonb_build_object('material', p_requiere_material) else '{}' end;
  v_abiertos uuid[];
  v_material_previo jsonb;
begin
  if not v_tipos <@ app.protocolo_renglones() then
    raise exception 'Renglón del protocolo desconocido' using errcode = '22023';
  end if;
  if p_requiere_material is false and 'material_osteosintesis' = any (v_tipos) then
    raise exception 'Dijiste que no requiere material' using errcode = '22023';
  end if;
  -- Con la estancia tomada (doble toque: el segundo espera y encuentra el primero).
  e := app.censo_apartar(p_estancia);
  if p_clave is not null then
    select * into i from public.protocolo_inicios
     where servicio_id = v_servicio and clave_idempotencia = p_clave;
    if found then
      if p_visto is not null then
        perform app.repetido_ya_no(i.deshecho_en is not null, i.deshecho_por, i.deshecho_en);
        perform app.protocolo_revisar(e, 'repetir', null, v_nuevo, false);
      end if;
      return jsonb_build_object('inicio_id', i.id, 'creados', to_jsonb(i.creados), 'pedidos', to_jsonb(i.pedidos),
                                'omitidos', to_jsonb(i.omitidos), 'repetido', true, 'estado', e.estado);
    end if;
  end if;
  if e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló' using errcode = 'P0001';
  end if;
  v_salida := e.estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  if p_visto is not null then
    perform app.protocolo_revisar(e, 'guardar', p_visto, v_nuevo, v_salida);
    if p_requiere_material is null and e.requiere_material is null then
      raise exception 'Contesta si requiere material de osteosíntesis' using errcode = '22023';
    end if;
  end if;
  prop := app.protocolo_propuesto_de(e);
  -- Lo que la pantalla proponía marcado y no se pidió: «ya no se ocupa» (queda registrado).
  v_omitidos := array(select x ->> 'tipo' from jsonb_array_elements(prop -> 'renglones') x
                       where (x ->> 'marcado')::boolean and not (x ->> 'tipo') = any (v_tipos));

  -- Primero, el paciente entra al protocolo (así lo que nace ya cuenta para su estado). Lo de antes
  -- se guarda para «Deshacer».
  v_previo := e;
  update public.estancias
     set requiere_protocolo = true,
         estado = case when v_salida then 'recien_ingresado' else estado end,
         estado_manual = case when v_salida then false else estado_manual end,
         estado_motivo = case when v_salida then null else estado_motivo end
   where id = e.id and servicio_id = v_servicio
  returning * into e;

  -- «¿Va a requerir cirugía?» (ingreso por otro servicio) queda contestada: sí.
  with c as (
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Sí va a requerir cirugía: se inició el protocolo quirúrgico'
     where estancia_id = e.id and servicio_id = v_servicio and tipo = 'preguntar_cirugia' and estado = 'abierto'
    returning id)
  select coalesce(array_agg(id), '{}') into v_cerrados from c;

  foreach t in array app.protocolo_renglones() loop
    if not t = any (v_tipos) then
      continue;
    end if;
    r := (select x from jsonb_array_elements(prop -> 'renglones') x where x ->> 'tipo' = t);
    -- Ya pedido: no se duplica.
    if r is null or r ->> 'estado' = 'abierto' then
      continue;
    end if;
    m := null;
    if t in ('vpo', 'vpa') and r ->> 'estado' = 'ya_tiene' then
      -- La vigente es apta: se vuelve a pedir como «Pedir revaloración» (0468), con su hoja redactada.
      v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por, del_jefe)
      values (e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'manual',
              v_datos || jsonb_build_object('revaloracion', jsonb_build_object(
                'motivo', 'Se inició el protocolo quirúrgico', 'valoracion_id', v ->> 'valoracion_id',
                'fecha_previa', v ->> 'fecha', 'resultado_previo', v ->> 'resultado', 'clave', null)),
              app.personal_actual(), app.es_jefe())
      on conflict do nothing
      returning * into m;
    else
      -- Como la regla del ingreso cuando nunca nació (mismo regla_clave: idempotente con
      -- app.asegurar_pendientes_regla); si ya nació y se cerró, nace de nuevo, a mano.
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos,
                                     creado_por, del_jefe)
      select e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'regla', t, v_datos,
             app.personal_actual(), app.es_jefe()
       where t <> 'material_osteosintesis'
      on conflict do nothing
      returning * into m;
      if m.id is null then
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos,
                                       creado_por, del_jefe)
        values (e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente,
                case when t = 'material_osteosintesis' then v_material end, 'manual', v_datos,
                app.personal_actual(), app.es_jefe())
        on conflict do nothing
        returning * into m;
      end if;
    end if;
    if m.id is not null then
      v_creados := v_creados || m.id;
      v_pedidos := v_pedidos || t;
      if t in ('vpo', 'vpa') then
        perform app.hilo_anotar_pelota(m.id);
      end if;
    end if;
  end loop;

  -- «¿Requiere material?», en el mismo guardado: con «Sí» su pendiente ya nació arriba (o ya estaba) y no se duplica.
  if p_requiere_material is not null then
    v_abiertos := array(select x.id from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio
                           and x.tipo = 'material_osteosintesis' and x.estado = 'abierto');
    perform app.protocolo_material(e, p_requiere_material);
    v_cerrados := v_cerrados || array(select x.id from public.pendientes x where x.id = any (v_abiertos)
                                         and x.servicio_id = v_servicio and x.estado <> 'abierto');
    v_creados := v_creados || array(select x.id from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio
                                       and x.tipo = 'material_osteosintesis' and x.estado = 'abierto' and not x.id = any (v_abiertos));
    if v_previo.requiere_material is distinct from p_requiere_material then
      v_material_previo := jsonb_build_object('puso', p_requiere_material, 'requiere', v_previo.requiere_material,
                             'en', v_previo.requiere_material_en, 'por', v_previo.requiere_material_por);
    end if;
  end if;

  insert into public.protocolo_inicios
    (id, unidad_id, servicio_id, estancia_id, pedidos, omitidos, creados, cerrados, material, estado_previo,
     estado_manual_previo, estado_motivo_previo, requeria_protocolo, clave_idempotencia, iniciado_por,
     material_previo, prealta_hasta_previa)
  values (v_id, e.unidad_id, e.servicio_id, e.id, v_pedidos, v_omitidos, v_creados, v_cerrados,
          case when 'material_osteosintesis' = any (v_pedidos) then v_material end, v_previo.estado,
          v_previo.estado_manual, v_previo.estado_motivo, v_previo.requiere_protocolo, p_clave,
          app.personal_actual(), v_material_previo, v_previo.prealta_hasta);
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  return jsonb_build_object('inicio_id', v_id, 'creados', to_jsonb(v_creados), 'cerrados', to_jsonb(v_cerrados),
                            'pedidos', to_jsonb(v_pedidos), 'omitidos', to_jsonb(v_omitidos),
                            'estado', e.estado, 'repetido', false);
end $function$;
revoke all on function app.fn_iniciar_protocolo(uuid, text[], text, uuid, boolean, jsonb) from public, anon, service_role;
grant execute on function app.fn_iniciar_protocolo(uuid, text[], text, uuid, boolean, jsonb) to authenticated;
comment on function app.fn_iniciar_protocolo(uuid, text[], text, uuid, boolean, jsonb) is
  'guardado: compara siempre lo que se veía de cirugía, material y estado (app.protocolo_revisar)';

-- ── «Deshacer» el inicio ──────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.fn_deshacer_inicio_protocolo(p_inicio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  i public.protocolo_inicios;
  e public.estancias;
  v_quedan uuid[];
  n integer := 0;
  c public.pendientes;
begin
  select * into i from public.protocolo_inicios where id = p_inicio and servicio_id = v_servicio;
  if i.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  e := app.censo_apartar(i.estancia_id);
  select * into i from public.protocolo_inicios where id = p_inicio and servicio_id = v_servicio for update;
  if i.deshecho_en is not null then
    return jsonb_build_object('inicio_id', i.id, 'repetido', true, 'estado', e.estado);
  end if;
  if not app.es_mio_o_jefe(i.iniciado_por) then
    raise exception 'Solo quien lo inició (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if i.iniciado_en < now() - interval '10 minutes' then
    raise exception 'Ya no se deshace: pasaron más de 10 minutos' using errcode = 'P0001';
  end if;

  -- Si otra persona cambió después lo que este inicio puso, o atendió lo que pidió, no se toca nada.
  perform app.protocolo_revisar(e, 'deshacer', null,
            '{"cirugia": true}'::jsonb || case when i.material_previo is null then '{}'
                                        else jsonb_build_object('material', i.material_previo -> 'puso') end,
            i.estado_previo in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
              and e.estado not in ('recien_ingresado', 'listo_para_programar'));
  select * into c from public.pendientes x
   where x.id = any (i.creados) and x.servicio_id = v_servicio and x.estado <> 'abierto' and x.cerrado_por <> app.personal_actual()
   order by x.cerrado_en desc, x.id limit 1;
  if c.id is not null then
    raise exception 'No se cambió nada: ya se atendió algo de lo que se pidió. %',
      app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(c.cerrado_por), 'en', c.cerrado_en), 'cerró', 'cerraste') || '.'
      using errcode = 'P0001';
  end if;

  -- Lo que ya se pidió (hoja impresa o entregada) se queda: el papel ya salió.
  v_quedan := array(select x.id from public.pendientes x
                     where x.id = any (i.creados) and x.servicio_id = v_servicio and x.estado = 'abierto'
                       and (app.solicitud_vigente(x.id)).id is not null);
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'anulado',
         cierre_nota = 'Se deshizo «Iniciar protocolo quirúrgico»'
   where id = any (i.creados) and servicio_id = v_servicio and estado = 'abierto' and not id = any (v_quedan);
  get diagnostics n = row_count;

  -- «¿Va a requerir cirugía?» vuelve a preguntarse (reapertura encadenada, 0141).
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'protocolo_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.id = any (i.cerrados) and x.servicio_id = v_servicio and x.estado <> 'abierto'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;

  update public.protocolo_inicios set deshecho_en = now(), deshecho_por = app.personal_actual() where id = i.id and servicio_id = v_servicio;

  -- La respuesta de material vuelve a la de antes, salvo que su pendiente ya siguiera su camino.
  if e.requiere_material = (i.material_previo ->> 'puso')::boolean
     and not exists (select from public.pendientes x where x.id = any (i.creados) and x.servicio_id = v_servicio
                        and x.tipo = 'material_osteosintesis' and x.estado <> 'cancelado') then
    update public.estancias
       set requiere_material = (i.material_previo ->> 'requiere')::boolean,
           requiere_material_en = (i.material_previo ->> 'en')::timestamptz,
           requiere_material_por = (i.material_previo ->> 'por')::uuid
     where id = e.id and servicio_id = v_servicio;
  end if;

  -- Si nada quedó abierto, el paciente vuelve como estaba (requiere protocolo y estado).
  if cardinality(v_quedan) = 0 then
    perform set_config('app.prealta_hasta', coalesce(i.prealta_hasta_previa::text, ''), true);
    update public.estancias
       set requiere_protocolo = requiere_protocolo and i.requeria_protocolo,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar')
                              and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                         then i.estado_previo else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar')
                                     and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                                then i.estado_manual_previo else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar')
                                     and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                                then i.estado_motivo_previo else estado_motivo end
     where id = e.id and servicio_id = v_servicio;
    perform set_config('app.prealta_hasta', '', true);
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = i.estancia_id and servicio_id = v_servicio;
  return jsonb_build_object('inicio_id', i.id, 'cancelados', n, 'quedan', to_jsonb(v_quedan),
                            'estado', e.estado, 'repetido', false);
end $function$;
comment on function app.fn_deshacer_inicio_protocolo(uuid) is
  'guardado: regresa solo lo que ese inicio puso; si otra persona lo cambió, no toca nada y lo dice (app.protocolo_revisar)';
