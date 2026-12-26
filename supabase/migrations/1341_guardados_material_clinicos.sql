-- 1341 · Material: los guardados que hoy pierden información clínica usan la regla de Base (1308 y 1309).
-- Origen: docs/propuestas/fase-1-guardados.md §2 (tabla de Material) y §3. Con el módulo «material» apagado, o sin
-- `p_visto` (quien aún no lo manda), todo se guarda como antes.
--
--  1. app.fn_responder_material, la respuesta del proveedor. La granularidad es la CLAVE pedida, más la nota:
--     · Cada clave es un hecho por sí mismo («esa placa sí la hay»). Si uno corrige la placa y su compañero los
--       tornillos, los dos tienen razón y quedan las dos cosas; si dicen lo contrario de la misma clave, choca.
--     · Por opción o por pedido entero chocarían correcciones que no se contradicen; por renglón no cambia nada en
--       las piezas (una clave) y en los juegos la clave es lo que se guarda y lo que lee la bitácora.
--     · La pantalla manda siempre todas sus claves. Se toma como dicho por la persona lo que cambió respecto a lo
--       que vio y todo lo que sigue sin contestar; lo demás se deja como esté.
--     · La nota es una por empresa para todo el pedido: es un solo dato, de texto.
--  2. app.fn_contestar_material, la respuesta de Piso. Con lo visto: no pisa la respuesta de otra persona, un «No» no
--     pisa un pedido ya hecho, y un «No» a sabiendas quita el pendiente que dejó el «Sí».
--  3. app.fn_material_no_requiere, la de la ficha de Material: lo mismo.
--
-- La clave contra repetidos (`p_clave`) incluye lo visto. Si se perdió la respuesta y se repite, contesta lo mismo solo si lo
-- que esa persona dejó sigue ahí; si alguien lo cambió entretanto, choca como cualquier otro guardado y no dice «ok».
--
-- `p_visto`: {"<id de la clave>": "pendiente|confirmada|sin_existencia", …, "nota": texto o null} en la primera;
-- {"requiere_material": true|false|null} en las otras dos.
--
-- Varias unidades: unidad, servicio, persona y empresa salen de la sesión; cada id se comprueba dentro de ellos antes
-- de llamar a las piezas de Base.

-- ── 1. Respuesta del proveedor ──────────────────────────────────────────────────────────────────
-- La regla, clave por clave. Contesta qué claves se escriben y con qué nota; {} si no hay nada que escribir. Antes de
-- llamarla, `p_mias` ya son las claves vivas de la empresa de quien contesta, con la solicitud apartada.
-- `p_repetida`: ya se había guardado y se manda otra vez. No hay nada que escribir: solo comprueba que siga lo que dejó.
create function app.material_respuesta_protegida(
  p_servicio uuid, p_mias uuid[], p_tengo uuid[], p_nota text, p_visto jsonb, p_repetida boolean, out claves uuid[], out nota text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ahora jsonb;
  v_dicho jsonb;
  v_nuevo jsonb;
  v_visto jsonb := p_visto || case when p_visto ? 'nota'
    then jsonb_build_object('nota', app.material_texto_corto(p_visto ->> 'nota')) else '{}' end;
  v_una uuid;
  v_detalle text;
  v_mensaje text;
begin
  select jsonb_object_agg(k.id, k.estado),
         jsonb_object_agg(k.id, case when k.id = any (p_tengo) then 'confirmada' else 'sin_existencia' end),
         (array_agg(k.id order by k.respondida_en desc, k.id) filter (where k.estado <> 'pendiente'))[1]
    into v_ahora, v_dicho, v_una
    from public.solicitud_material_claves k where k.id = any (p_mias) and k.servicio_id = p_servicio;
  -- Ya se había contestado y se volvió a pedir la confirmación (cambió el día y regresó): lo que vio ya no es.
  if exists (select from jsonb_each_text(v_ahora) a where a.value = 'pendiente' and (p_repetida or v_visto ->> a.key <> 'pendiente')) then
    raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  -- Sin nada contestado todavía no hay nota de otra persona que cuidar.
  v_ahora := v_ahora || jsonb_build_object('nota', case when v_una is null then v_visto -> 'nota' else to_jsonb(
    (select max(k.nota) from public.solicitud_material_claves k where k.id = any (p_mias) and k.servicio_id = p_servicio)) end);
  v_ahora := v_ahora || jsonb_build_object('nota', coalesce(v_ahora -> 'nota', 'null'));
  v_dicho := v_dicho || jsonb_build_object('nota', p_nota);
  select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_nuevo from jsonb_each(v_dicho) d
   where d.value is distinct from v_visto -> d.key or v_ahora -> d.key = '"pendiente"';
  if p_repetida then
    v_visto := v_visto || v_nuevo;  -- lo que dejó la primera vez
  end if;
  begin
    perform app.revisar_guardado('material', 'public.solicitud_material_claves', v_una, v_visto, v_ahora, v_nuevo);
  exception when sqlstate 'PT409' then
    -- Cada clave es su propio renglón: quién y cuándo se buscan en el suyo.
    get stacked diagnostics v_detalle = pg_exception_detail, v_mensaje = message_text;
    select jsonb_build_object('datos', jsonb_agg(x || case when x ->> 'dato' = 'nota'
               then app.guardado_ultimo_cambio('public.solicitud_material_claves', v_una, '{nota}')
               else app.guardado_ultimo_cambio('public.solicitud_material_claves', (x ->> 'dato')::uuid, '{estado}') end))::text
      into v_detalle from jsonb_array_elements(v_detalle::jsonb -> 'datos') x;
    raise exception '%', v_mensaje using errcode = 'PT409', hint = 'dato_cambio', detail = v_detalle;
  end;
  claves := array(select n.key::uuid from jsonb_each(v_nuevo) n where n.key <> 'nota' and n.value <> v_ahora -> n.key);
  nota := case when v_nuevo ? 'nota' then p_nota else v_ahora ->> 'nota' end;
end $$;
revoke all on function app.material_respuesta_protegida(uuid, uuid[], uuid[], text, jsonb, boolean)
  from public, anon, authenticated, service_role;

do $$
declare
  def text := pg_get_functiondef('app.fn_responder_material(uuid, date, uuid[], uuid[], text)'::regprocedure);
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    ['p_nota text DEFAULT NULL::text)', 'p_nota text DEFAULT NULL::text, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)'],
    [$v$  v_nota text := app.material_texto_corto(p_nota);
$v$, $v$  v_nota text := app.material_texto_corto(p_nota);
  v_toca uuid[];
  v_escribe boolean := true;
  v_ya jsonb;
$v$],
    [$v$  select * into f from app.material_con_fecha_de_empresa($v$,
     $v$  -- 1341: lo mismo otra vez (mala señal) contesta lo mismo, si nadie cambió lo que dejó.
  v_ya := app.guardado_repetido(p_clave, 'responder_material',
            jsonb_build_object('solicitud', m.id, 'fecha', p_fecha, 'tengo', to_jsonb(v_tengo), 'no_tengo', to_jsonb(v_no), 'nota', v_nota,
                               'visto', p_visto));
  if v_ya is not null then
    if p_visto is not null and app.guardados_protegidos('material') then
      if array(select x from unnest(v_tengo || v_no) x order by x) <> v_mias then
        raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = 'PT409', hint = 'conflicto_version';
      end if;
      perform app.material_respuesta_protegida(v.servicio, v_mias, v_tengo, v_nota, p_visto, true);
    end if;
    return v_ya;
  end if;
  select * into f from app.material_con_fecha_de_empresa($v$],
    [$v$  with antes as ($v$,
     $v$  -- 1341: solo las claves que esta persona contestó, si nadie más las cambió antes.
  v_toca := v_mias;
  if p_visto is not null and app.guardados_protegidos('material') then
    select x.claves, x.nota into v_toca, v_nota
      from app.material_respuesta_protegida(v.servicio, v_mias, v_tengo, v_nota, p_visto, false) x;
    update public.solicitud_material_claves k set nota = v_nota
     where k.id = any (v_mias) and k.id <> all (v_toca) and k.servicio_id = v.servicio and k.nota is distinct from v_nota;
    v_escribe := found or cardinality(v_toca) > 0;
  end if;
  with antes as ($v$],
    [$v$     where k.id = any (v_mias) and k.servicio_id = v.servicio
    returning k.id, k.estado$v$, $v$     where k.id = any (v_toca) and k.servicio_id = v.servicio
    returning k.id, k.estado$v$],
    [$v$  m := app.material_recalcular(m.id);$v$, $v$  if v_escribe then
    m := app.material_recalcular(m.id);
  end if;$v$],
    [$v$  return jsonb_build_object('solicitud_id', m.id, 'estado',$v$,
     $v$  return app.guardado_listo(p_clave, jsonb_build_object('solicitud_id', m.id, 'estado',$v$],
    [$v$then 'confirmado' else 'sin_existencia' end);$v$, $v$then 'confirmado' else 'sin_existencia' end));$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.fn_responder_material cambió: revisa 1341 (%)', cambio[1];
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  -- Con parámetros nuevos es otra firma: la anterior se quita para que no queden dos.
  drop function app.fn_responder_material(uuid, date, uuid[], uuid[], text);
  execute def;
end $$;
revoke all on function app.fn_responder_material(uuid, date, uuid[], uuid[], text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_responder_material(uuid, date, uuid[], uuid[], text, jsonb, uuid) to authenticated;
comment on function app.fn_responder_material(uuid, date, uuid[], uuid[], text, jsonb, uuid) is
  'La respuesta de la empresa a un pedido. guardado: revisa clave por clave en app.material_respuesta_protegida (1341).';

-- ── 2. ¿Requiere material? Sí o No ──────────────────────────────────────────────────────────────
-- Quita los pendientes de material abiertos de un paciente que no lo requiere (salió de app.fn_material_no_requiere, 1292).
create function app.material_quitar_pendientes(p_servicio uuid, p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
begin
  for p in
    select * from public.pendientes x
     where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
  loop
    if app.es_jefe() then
      perform app.fn_anular_pendiente(p.id, 'otro', 'No requiere material');
    else
      perform app.fn_decidir_pendiente(p.id, 'no_aplica', 'No requiere material');
    end if;
  end loop;
exception when insufficient_privilege then
  raise exception 'Ese pendiente de material lo escribió otra persona: lo quita ella o la jefatura' using errcode = 'P0001', hint = 'estado';
end $$;
revoke all on function app.material_quitar_pendientes(uuid, uuid) from public, anon, authenticated, service_role;

-- Un «No» que se repite: si después alguien dijo que sí (la respuesta o un pendiente), choca.
create function app.material_repetir_no(p_servicio uuid, p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_dejo constant jsonb := '{"requiere_material": false}';
  v_hay constant jsonb := '{"requiere_material": true}';
  v_pendiente uuid;
begin
  if (select x.requiere_material from public.estancias x where x.id = p_estancia and x.servicio_id = p_servicio) then
    perform app.revisar_guardado('material', 'public.estancias', p_estancia, v_dejo, v_hay, v_dejo);
  end if;
  select x.id into v_pendiente from public.pendientes x
   where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
   order by x.creado_en desc, x.id limit 1;
  if v_pendiente is not null then
    perform app.revisar_guardado('material', 'public.pendientes', v_pendiente, v_dejo, v_hay, v_dejo, '{"requiere_material": ["estado"]}');
  end if;
end $$;
revoke all on function app.material_repetir_no(uuid, uuid) from public, anon, authenticated, service_role;

drop function app.fn_contestar_material(uuid, boolean, text);
create function app.fn_contestar_material(
  p_estancia uuid, p_requiere boolean, p_material text default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('material');
  e public.estancias;
  m public.pendientes;
  d record;
  v_ya jsonb;
  v_material text := left(nullif(regexp_replace(btrim(coalesce(p_material, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_requiere is null then
    raise exception 'Contesta si requiere material de osteosíntesis: Sí o No' using errcode = '22023';
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.egreso_en is null and x.invalidada_en is null
     for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  v_ya := app.guardado_repetido(p_clave, 'contestar_material',
            jsonb_build_object('estancia', e.id, 'requiere', p_requiere, 'material', v_material, 'visto', p_visto));
  if v_ya is not null then
    if v_protegido and p_requiere then
      perform app.revisar_guardado('material', 'public.estancias', e.id, '{"requiere_material": true}',
                jsonb_build_object('requiere_material', e.requiere_material), '{"requiere_material": true}');
    elsif v_protegido then
      perform app.material_repetir_no(v_servicio, e.id);
    end if;
    return v_ya;
  end if;
  if v_protegido and not p_requiere then
    d := app.material_destino(v_servicio, v_unidad, null, e.id);
    if (d.c).estado is distinct from 'realizada'
       and app.material_estado_de(d.c, d.e, d.m) not in ('falta_pedir', 'sin_contestar', 'no_requiere') then
      raise exception 'El material ya se pidió' using errcode = 'P0001', hint = 'estado';
    end if;
    -- Un pendiente de material abierto también es un «Sí», aunque nadie haya contestado la pregunta.
    select * into m from public.pendientes p
     where p.estancia_id = e.id and p.servicio_id = v_servicio and p.tipo = 'material_osteosintesis'
       and p.estado = 'abierto' and e.requiere_material is distinct from true
     order by p.creado_en desc, p.id
     limit 1;
  end if;
  if m.id is not null then
    perform app.revisar_guardado('material', 'public.pendientes', m.id, p_visto,
              '{"requiere_material": true}', '{"requiere_material": false}', '{"requiere_material": ["estado"]}');
    m := null;
  else
    perform app.revisar_guardado('material', 'public.estancias', e.id, p_visto,
              jsonb_build_object('requiere_material', e.requiere_material), jsonb_build_object('requiere_material', p_requiere));
  end if;
  if e.requiere_material is distinct from p_requiere then
    update public.estancias
       set requiere_material = p_requiere, requiere_material_en = now(), requiere_material_por = v_yo
     where id = e.id
    returning * into e;
  end if;
  if p_requiere then
    select * into m from public.pendientes p
     where p.estancia_id = e.id and p.servicio_id = v_servicio and p.tipo = 'material_osteosintesis'
       and p.estado = 'abierto'
     order by p.creado_en desc, p.id
     limit 1;
    if m.id is null then
      -- Como «Iniciar protocolo quirúrgico» con el renglón marcado (0510): manual, con su texto.
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_por, del_jefe)
      values (e.unidad_id, e.servicio_id, e.id, 'material_osteosintesis', v_material, 'manual', v_yo, app.es_jefe())
      on conflict do nothing
      returning * into m;
    end if;
  elsif v_protegido then
    perform app.material_quitar_pendientes(v_servicio, e.id);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'requiere', e.requiere_material,
                                                        'en', e.requiere_material_en, 'pendiente_id', m.id));
end $$;
revoke all on function app.fn_contestar_material(uuid, boolean, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_contestar_material(uuid, boolean, text, jsonb, uuid) to authenticated;

-- ── 3. «No requiere» desde la ficha de Material ─────────────────────────────────────────────────
drop function app.fn_material_no_requiere(uuid);
create function app.fn_material_no_requiere(p_estancia uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  d record;
  p public.pendientes;
  v_estado text;
  v_ya jsonb;
  v_ahora jsonb;
begin
  -- El paciente y sus cirugías, como al pedir (1318): quien pide a la vez termina antes o espera, y no se cruza con el cierre.
  perform app.material_tomar_paciente(v_servicio, v_unidad, p_estancia);
  d := app.material_destino(v_servicio, v_unidad, null, p_estancia);
  v_ya := app.guardado_repetido(p_clave, 'material_no_requiere', jsonb_build_object('estancia', p_estancia, 'visto', p_visto));
  v_estado := app.material_estado_de(d.c, d.e, d.m);
  if v_ya is not null then
    if p_visto is not null and app.guardados_protegidos('material') then
      perform app.material_repetir_no(v_servicio, p_estancia);
      if v_estado = 'falta_pedir' then  -- lo dijo su cirugía
        perform app.revisar_guardado('material', 'public.cirugias', (d.c).id, '{"requiere_material": false}',
                  '{"requiere_material": true}', '{"requiere_material": false}');
      end if;
    end if;
    return v_ya;
  end if;
  if v_estado not in ('falta_pedir', 'sin_contestar', 'no_requiere') then
    raise exception 'El material ya se pidió' using errcode = 'P0001', hint = 'estado';
  end if;
  -- Lo que la ficha enseña: «Falta elegir» es que sí requiere, lo dijera la pregunta, un pendiente o su cirugía.
  v_ahora := jsonb_build_object('requiere_material', case v_estado when 'falta_pedir' then true when 'no_requiere' then false end);
  if v_estado = 'falta_pedir' and (d.e).requiere_material is distinct from true then
    select * into p from public.pendientes x
     where x.estancia_id = p_estancia and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
     order by x.creado_en desc, x.id limit 1;
  end if;
  if p.id is not null then
    perform app.revisar_guardado('material', 'public.pendientes', p.id, p_visto, v_ahora,
              '{"requiere_material": false}', '{"requiere_material": ["estado"]}');
  elsif v_estado = 'falta_pedir' and (d.e).requiere_material is distinct from true then
    perform app.revisar_guardado('material', 'public.cirugias', (d.c).id, p_visto, v_ahora, '{"requiere_material": false}');
  else
    perform app.revisar_guardado('material', 'public.estancias', p_estancia, p_visto, v_ahora, '{"requiere_material": false}');
  end if;
  perform app.fn_contestar_material(p_estancia, false);
  perform app.material_quitar_pendientes(v_servicio, p_estancia);
  update public.cirugias set requiere_material = false
   where estancia_id = p_estancia and servicio_id = v_servicio and estado in ('en_cola', 'programada', 'suspendida')
     and (d.c).id is not null and requiere_material  -- 1318: a la que ya empezó no se le quita su «Sí»
     and ((app.material_destino(v_servicio, v_unidad, id, null)).m).id is null;  -- ni a otra que ya tiene su pedido
  d := app.material_destino(v_servicio, v_unidad, null, p_estancia);
  return app.guardado_listo(p_clave, jsonb_build_object('estancia_id', p_estancia, 'estado', app.material_estado_de(d.c, d.e, d.m)));
end $$;
revoke all on function app.fn_material_no_requiere(uuid, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_material_no_requiere(uuid, jsonb, uuid) to authenticated;
comment on function app.fn_material_no_requiere(uuid, jsonb, uuid) is
  '«No requiere» material, aunque antes se haya contestado «Sí» (1292). Quita su pendiente. Solo mientras no haya pedido. '
  'Con lo visto, no pisa el «Sí» de otra persona (1341).';
