-- 1387 · Material: el pedido, la marca a mano, el material usado y el Excel usan la regla de Base (1308 y 1309).
-- Con el módulo «material» apagado, o sin `p_visto`, todo se guarda como antes. No dependen del interruptor el punto 7 y repetir
-- por mala señal: contesta lo mismo solo si nadie cambió lo que esa persona dejó; si alguien lo cambió, se rechaza.
--
--  1. app.material_revisar: app.revisar_guardado cuando cada dato vive en su propia fila. Dice quién y cuándo de cada
--     uno, y no enseña el nombre de un proveedor a quien no es la jefatura.
--  2. app.fn_pedir_material: choca si alguien cambió el pedido, no si contestó el proveedor. Dos datos: las opciones (sus
--     sistemas y piezas, en su orden) y las observaciones. Lo que no se toca se queda; las opciones que no cambian
--     conservan su respuesta, como siempre. Si el cambio quita una opción que se confirmó después de abrir, avisa.
--  3. app.fn_marcar_opcion_material: choca si otra persona de la jefatura marcó a mano lo que esta marca cambia.
--  4. app.fn_guardar_material_usado: pieza por pieza (clave y medida), y aparte la opción y «No se usó». Dos personas que
--     anotan piezas distintas las guardan las dos; la misma pieza con otra cuenta choca.
--  5. app.fn_aplicar_excel_material: el Excel no pisa el precio que alguien puso después del cotejo (lo demás del contrato
--     ya lo cuida su versión). app.fn_deshacer_excel_material ya no se deshacía si algo cambió después; ahora aparta las
--     filas antes de comprobarlo, para que tampoco se le escape un precio que se está guardando a la vez.
--  6. app.fn_agregar_contrato_material y app.fn_agregar_grupos_contrato: clave contra repetidos.
--  2 a 6, al repetir por mala señal con la misma clave: la clave incluye lo visto y contesta lo mismo solo si sigue lo que
--     esta persona dejó; si alguien lo cambió, choca. El pedido, la marca y lo usado lo comparan con app.revisar_repetido
--     (1367); el Excel, el contrato y los grupos no tienen un dato que elegir: se rechazan (conflicto_version) y se releen.
--     Apagado, esas funciones exigen la versión: también se rechaza, sin tarjeta.
--  7. app.pedido_material dice por qué en dos casos: `vuelve_por` (lo confirmado a mano se borró al pasar a la
--     siguiente cirugía, 1342 y 1344, o al cambiar de día, 1284) y `sin_hora` (urgencia abierta sin hora de quirófano, con otro material de por medio).
--     El pedido en texto confirmado sin fecha también vuelve a «Solicitado» cuando la tiene. Y al cerrar tarde una nota no se
--     cancela el pendiente que ya sirve para la siguiente cirugía.
--  9. app.material_solicitado_de contesta lo mismo, pero ya no se vuelve lentísima cuando la base trae estadísticas viejas.
--
-- Varias unidades: todo sale de la sesión y cada fila se busca dentro de su servicio antes de llamar a la regla.

-- Cambia el texto de una función vigente; cada pedazo tiene que estar una sola vez.
create function pg_temp.parchar(p_funcion regprocedure, p_cambios text[]) returns text language plpgsql as $$
declare
  def text := pg_get_functiondef(p_funcion);
  cambio text[];
begin
  foreach cambio slice 1 in array p_cambios loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception '% cambió: revisa 1387 (%)', p_funcion, cambio[1];
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  return def;
end $$;

-- ── 1. La regla, con cada dato en su fila ───────────────────────────────────────────────────────
-- p_de: {dato: {"tabla", "registro", "columnas"}}. Interna: quien la llama ya apartó las filas y comprobó que son suyas.
-- p_repetida: ya se guardó y se perdió la respuesta; compara app.revisar_repetido (1367) lo que hay con lo que dejó.
create function app.material_revisar(p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_de jsonb, p_repetida boolean default false) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_detalle text;
  v_mensaje text;
  v_datos jsonb := '[]';
  x jsonb;
begin
  if p_repetida then
    perform app.revisar_repetido('public.solicitudes_material', null, p_ahora, p_nuevo);
    return 'igual';
  end if;
  return app.revisar_guardado('material', 'public.solicitudes_material', null, p_visto, p_ahora, p_nuevo);
exception when sqlstate 'PT409' then
  get stacked diagnostics v_detalle = pg_exception_detail, v_mensaje = message_text;
  for x in select y from jsonb_array_elements(v_detalle::jsonb -> 'datos') y loop
    x := x || app.guardado_ultimo_cambio(
      p_de -> (x ->> 'dato') ->> 'tabla', (p_de -> (x ->> 'dato') ->> 'registro')::uuid,
      array(select jsonb_array_elements_text(p_de -> (x ->> 'dato') -> 'columnas')));
    -- Quién provee solo lo sabe la jefatura.
    if x -> 'por' ->> 'tipo' = 'proveedor' and not coalesce(app.es_jefe(), false) then
      x := x || '{"por": null}';
    end if;
    v_datos := v_datos || x;
  end loop;
  raise exception '%', v_mensaje
    using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', v_datos)::text;
end $$;
revoke all on function app.material_revisar(jsonb, jsonb, jsonb, jsonb, boolean) from public, anon, authenticated, service_role;

-- ── 2. El pedido por opciones ───────────────────────────────────────────────────────────────────
-- p_visto: {"opciones": [{"id"}], "observaciones": texto o null, "confirmadas": [{"id"}]}. Una opción nunca cambia por
-- dentro (se pide otra), así que su id basta para saber qué se vio. p_repetida: ya se guardó y se perdió la respuesta; lo que
-- debe seguir es lo que esta persona dejó, no lo que vio.
create function app.material_pedido_protegido(
  p_servicio uuid, m public.solicitudes_material, p public.solicitud_material_pedidos, p_opciones jsonb, p_obs text,
  p_visto jsonb, p_repetida boolean, out toca_opciones boolean, out observaciones text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vivas jsonb;
  v_ids text[];
  v_ahora text[];
  v_vistas text[];
  v_nuevas text[];
  v_pierde jsonb;
  v_visto jsonb;
  v_nuevo jsonb := '{}';
begin
  if jsonb_typeof(p_visto -> 'opciones') is distinct from 'array'
     or jsonb_typeof(p_visto -> 'confirmadas') is distinct from 'array' or not p_visto ? 'observaciones' then
    raise exception 'Falta lo que se vio del pedido' using errcode = '22023', hint = 'falta_visto';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre, 'piezas', (
             select coalesce(jsonb_agg(jsonb_build_object('nombre', r ->> 'nombre', 'cantidad', r -> 'cantidad',
                                                          'complemento', r ->> 'complemento')), '[]')
               from jsonb_array_elements(app.material_renglones_de(o.id, p_servicio)) r)) order by o.orden), '[]'),
         coalesce(array_agg(o.id::text order by o.orden), '{}'),
         coalesce(array_agg(app.material_firma_opcion(o.sistema_id, app.material_renglones_de(o.id, p_servicio)) order by o.orden), '{}')
    into v_vivas, v_ids, v_ahora
    from public.solicitud_material_opciones o
   where o.solicitud_id = m.id and o.servicio_id = p_servicio and o.anulada_en is null;
  v_vistas := array(
    select app.material_firma_opcion(o.sistema_id, app.material_renglones_de(o.id, p_servicio))
      from jsonb_array_elements(p_visto -> 'opciones') with ordinality v (x, i)
      join public.solicitud_material_opciones o on o.id::text = v.x ->> 'id' and o.solicitud_id = m.id and o.servicio_id = p_servicio
     order by v.i);
  v_nuevas := array(
    select app.material_firma_opcion((x ->> 'sistema_id')::uuid, x -> 'renglones')
      from jsonb_array_elements(p_opciones) with ordinality n (x, i) order by n.i);
  v_visto := jsonb_build_object(
    'opciones', case when v_ids = array(select x ->> 'id' from jsonb_array_elements(p_visto -> 'opciones') with ordinality v (x, i) order by v.i)
                     then v_vivas else p_visto -> 'opciones' end,
    'observaciones', app.material_texto_corto(p_visto ->> 'observaciones'));

  if v_nuevas <> v_vistas then
    v_nuevo := jsonb_build_object('opciones', case when v_nuevas = v_ahora then v_vivas else p_opciones end);
    -- Lo ya confirmado que este cambio quitaría, si al abrir no lo estaba.
    select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre) order by o.orden), '[]') into v_pierde
      from public.solicitud_material_opciones o
     where o.id::text = any (v_ids) and o.servicio_id = p_servicio and o.estado = 'confirmada'
       and app.material_firma_opcion(o.sistema_id, app.material_renglones_de(o.id, p_servicio)) <> all (v_nuevas);
    if jsonb_array_length(v_pierde) > 0 then
      v_nuevo := v_nuevo || '{"confirmadas": []}';
      v_visto := v_visto || jsonb_build_object('confirmadas',
        case when not exists (select from jsonb_array_elements(v_pierde) x
                               where not exists (select from jsonb_array_elements(p_visto -> 'confirmadas') y where y ->> 'id' = x ->> 'id'))
             then v_pierde else p_visto -> 'confirmadas' end);
    end if;
  end if;
  if p_obs is distinct from v_visto ->> 'observaciones' then
    v_nuevo := v_nuevo || jsonb_build_object('observaciones', p_obs);
  end if;
  perform app.material_revisar(v_visto,
    jsonb_build_object('opciones', v_vivas, 'observaciones', p.observaciones, 'confirmadas', v_pierde), v_nuevo,
    jsonb_build_object(
      'opciones', jsonb_build_object('tabla', 'public.solicitudes_material', 'registro', m.id, 'columnas', '["solicitada_en"]'::jsonb),
      'observaciones', jsonb_build_object('tabla', 'public.solicitud_material_pedidos', 'registro', p.id, 'columnas', '["observaciones"]'::jsonb),
      'confirmadas', jsonb_build_object('tabla', 'public.solicitud_material_opciones', 'registro', v_pierde -> 0 -> 'id', 'columnas', '["estado"]'::jsonb)), p_repetida);
  toca_opciones := v_nuevo ? 'opciones' and v_nuevas <> v_ahora;
  observaciones := case when v_nuevo ? 'observaciones' then p_obs else p.observaciones end;
end $$;
revoke all on function app.material_pedido_protegido(uuid, public.solicitudes_material, public.solicitud_material_pedidos, jsonb, text, jsonb, boolean)
  from public, anon, authenticated, service_role;

do $$
declare
  def text := pg_temp.parchar('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)', array[
    ['p_clave uuid DEFAULT NULL::uuid)', 'p_clave uuid DEFAULT NULL::uuid, p_visto jsonb DEFAULT NULL::jsonb)'],
    [$v$  v_conservadas integer;
$v$, $v$  v_conservadas integer;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('material');
  v_toca boolean := true;
  v_ya jsonb;
$v$],
    [$v$  if p.id is not null and p_clave is not null and p.clave_idempotencia = p_clave then$v$,
     $v$  -- 1387: con lo visto, repetir contesta lo mismo solo si aquel pedido sigue como esta persona lo dejó.
  if v_protegido then
    v_ya := app.guardado_repetido(p_clave, 'pedir_material', jsonb_build_object('cirugia', p_cirugia, 'estancia', p_estancia,
              'opciones', p_opciones, 'observaciones', p_observaciones, 'visto', p_visto));
  end if;
  if v_ya is not null then
    select * into m from public.solicitudes_material x
     where x.id = (v_ya ->> 'solicitud_id')::uuid and x.servicio_id = v_servicio for update;
    p := app.material_pedido_de(m.id, v_servicio);
    if m.id is null or m.anulada_en is not null or p.id is null then
      raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    perform app.material_pedido_protegido(v_servicio, m, p, app.material_opciones_validas(v_servicio, v_unidad, p_opciones),
                                          v_obs, p_visto, true);
  end if;
  if v_ya is not null or not v_protegido and p.id is not null and p_clave is not null and p.clave_idempotencia = p_clave then$v$],
    -- 1387: con lo visto, la versión (que sube con cada respuesta del proveedor) solo cuenta si no hay pedido por opciones.
    [$v$and (p.id is not null or p_version is not null) then$v$,
     $v$and (p.id is null and p_version is not null or p.id is not null and not v_protegido) then$v$],
    [$v$  -- La respuesta de Piso queda en «Sí» y su pendiente$v$,
     $v$  if v_protegido then
    select x.toca_opciones, x.observaciones into v_toca, v_obs
      from app.material_pedido_protegido(v_servicio, m, p, v_opciones, v_obs, p_visto, false) x;
  end if;

  -- La respuesta de Piso queda en «Sí» y su pendiente$v$],
    [$v$       set nombre = v_opciones -> 0 ->> 'nombre', solicitada_por = v_quien, solicitada_en = now(),$v$,
     $v$       set nombre = case when v_toca then v_opciones -> 0 ->> 'nombre' else nombre end,
           solicitada_por = case when v_toca then v_quien else solicitada_por end,
           solicitada_en = case when v_toca then now() else solicitada_en end,$v$],
    [$v$  v_conservadas := app.material_poner_opciones(m, v_opciones, v_quien);$v$,
     $v$  if v_toca then
    v_conservadas := app.material_poner_opciones(m, v_opciones, v_quien);
  else
    v_conservadas := (select count(*) from public.solicitud_material_opciones x
                       where x.solicitud_id = m.id and x.servicio_id = v_servicio and x.anulada_en is null);
  end if;$v$],
    -- Quien cambia el pedido sin clave quita la del anterior: así, apagado, repetir aquel ya no contesta «guardado».
    ['clave_idempotencia = coalesce(p_clave, clave_idempotencia)', 'clave_idempotencia = p_clave'],
    [$v$  m := app.material_resolver(m.id);
$v$, $v$  m := app.material_resolver(m.id);
  if v_protegido then
    perform app.guardado_listo(p_clave, jsonb_build_object('solicitud_id', m.id));
  end if;
$v$]
  ]);
begin
  drop function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid);
  execute def;
end $$;
revoke all on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid, jsonb) to authenticated;
comment on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid, jsonb) is
  'Pide el material o cambia el pedido. guardado: revisa opciones y observaciones en app.material_pedido_protegido (1387).';

-- ── 3. La marca a mano ──────────────────────────────────────────────────────────────────────────
-- p_visto: {"<id de la opción>": "confirmada|sin_existencia" o null}: lo marcado a mano en cada una.
drop function app.fn_marcar_opcion_material(uuid, text, integer);
create function app.fn_marcar_opcion_material(
  p_opcion uuid, p_estado text, p_version integer default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  o public.solicitud_material_opciones;
  m public.solicitudes_material;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('material');
  v_ya jsonb;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_de jsonb;
begin
  if coalesce(p_estado, '') not in ('confirmada', 'sin_existencia', 'pendiente') then
    raise exception 'Elige cómo queda la opción' using errcode = '22023';
  end if;
  select * into o from public.solicitud_material_opciones x
   where x.id = p_opcion and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if o.id is null then
    raise exception 'Opción de material no encontrada' using errcode = 'P0002';
  end if;
  select * into m from public.solicitudes_material x
   where x.id = o.solicitud_id and x.servicio_id = j.servicio_id for update;
  select * into o from public.solicitud_material_opciones x where x.id = o.id;
  v_ya := app.guardado_repetido(p_clave, 'marcar_opcion_material', jsonb_build_object('opcion', o.id, 'estado', p_estado, 'visto', p_visto));
  if v_ya is not null and not v_protegido then
    perform app.material_sigue_igual(v_ya, m.version, 'este pedido');
    return v_ya;
  end if;
  if m.anulada_en is not null or o.anulada_en is not null
     or (p_version is not null and m.version <> p_version and not v_protegido) then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if v_ya is null and exists (select from public.cirugias c where c.id = m.cirugia_id and c.servicio_id = j.servicio_id
                                             and c.estado in ('realizada', 'cancelada')) then
    raise exception 'Esta cirugía ya no admite cambios de material' using errcode = 'P0001', hint = 'estado';
  end if;
  if v_protegido then
    select jsonb_object_agg(x.id, x.mano),
           jsonb_object_agg(x.id, jsonb_build_object('tabla', 'public.solicitud_material_opciones', 'registro', x.id, 'columnas', '["mano"]'::jsonb))
      into v_ahora, v_de
      from public.solicitud_material_opciones x
     where x.solicitud_id = m.id and x.servicio_id = j.servicio_id and x.anulada_en is null;
    -- Confirmar esta le quita la marca a la que estaba confirmada a mano: también es un cambio.
    v_nuevo := (select coalesce(jsonb_object_agg(k.key, null::text), '{}') from jsonb_each_text(v_ahora) k
                 where p_estado = 'confirmada' and k.value = 'confirmada')
               || jsonb_build_object(o.id, nullif(p_estado, 'pendiente'));
    -- Al repetir, lo que debe seguir es lo que esta persona marcó.
    perform app.material_revisar(
      (select jsonb_object_agg(k, null::text) from jsonb_object_keys(v_ahora) k) || p_visto,
      v_ahora, v_nuevo, v_de, v_ya is not null);
    if v_ya is not null then
      return v_ya || jsonb_build_object('version', m.version, 'estado', m.estado, 'opcion_confirmada', m.opcion_confirmada);
    end if;
  end if;
  -- Solo una puede estar confirmada a mano.
  if p_estado = 'confirmada' then
    update public.solicitud_material_opciones set mano = null, mano_por = null, mano_en = null
     where solicitud_id = m.id and servicio_id = j.servicio_id and anulada_en is null and id <> o.id and mano = 'confirmada';
  end if;
  if not v_protegido or o.mano is distinct from nullif(p_estado, 'pendiente') then
    update public.solicitud_material_opciones
       set mano = nullif(p_estado, 'pendiente'),
           mano_por = case when p_estado <> 'pendiente' then j.id end,
           mano_en = case when p_estado <> 'pendiente' then now() end
     where id = o.id;
  end if;
  m := app.material_recalcular(m.id);
  return app.guardado_listo(p_clave, jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado,
                                                        'opcion_confirmada', m.opcion_confirmada));
end $$;
revoke all on function app.fn_marcar_opcion_material(uuid, text, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_marcar_opcion_material(uuid, text, integer, jsonb, uuid) to authenticated;
comment on function app.fn_marcar_opcion_material(uuid, text, integer, jsonb, uuid) is
  'La jefatura marca una opción a mano. guardado: revisa lo marcado en cada opción con app.material_revisar (1387).';

-- ── 4. El material usado ────────────────────────────────────────────────────────────────────────
-- Una pieza se reconoce por su clave y su medida fija; lo que se compara es cuántas, o cuántas de cada medida.
create function app.material_usado_valores(p_filas jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(x.llave, x.valor), '{}')
    from (select (f ->> 'clave') || '|' || app.medida_material_comparable(f ->> 'medida') as llave,
                 case when max(f ->> 'pide') is null then jsonb_build_object('cantidad', max((f ->> 'cantidad')::integer))
                      else jsonb_build_object('medidas', coalesce(
                             jsonb_agg(jsonb_build_object('valor', (f ->> 'valor')::numeric, 'cantidad', (f ->> 'cantidad')::integer)
                                       order by (f ->> 'valor')::numeric) filter (where f ->> 'valor' is not null), '[]')) end as valor
            from jsonb_array_elements(p_filas) f group by 1) x
$$;
revoke all on function app.material_usado_valores(jsonb) from public, anon, authenticated, service_role;

-- p_visto: {"opcion": id o null, "no_se_uso": true, false o null (nada anotado), "<clave|medida>": lo anotado, …}. Lo que no
-- trae, no estaba anotado. Contesta cómo queda y qué piezas se vuelven a escribir. p_repetida: como en el pedido.
create function app.material_usado_protegido(
  p_servicio uuid, u public.material_usado, p_opcion uuid, p_no boolean, p_filas jsonb, p_visto jsonb,
  p_repetida boolean, out escribe boolean, out opcion uuid, out no_se_uso boolean, out llaves text[])
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_filas jsonb;
  v_ahora jsonb;
  v_dicho jsonb := app.material_usado_valores(p_filas);
  v_visto jsonb := p_visto - array['opcion', 'no_se_uso'];
  v_nuevo jsonb;
  v_todas text[];
  v_de jsonb;
begin
  if jsonb_typeof(p_visto) <> 'object' or not p_visto ?& array['opcion', 'no_se_uso'] then
    raise exception 'Falta lo que se vio del material usado' using errcode = '22023', hint = 'falta_visto';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') into v_filas from public.material_usado_renglones r
   where r.registro_id = u.id and r.servicio_id = p_servicio and r.anulado_en is null;
  v_ahora := app.material_usado_valores(v_filas);
  v_todas := array(select jsonb_object_keys(v_ahora) union select jsonb_object_keys(v_dicho) union select jsonb_object_keys(v_visto));
  select coalesce(jsonb_object_agg(k, coalesce(v_ahora -> k, 'null')), '{}'), coalesce(jsonb_object_agg(k, coalesce(v_visto -> k, 'null')), '{}'),
         -- «No se usó» también quita lo que se haya anotado después de abrir: eso hay que verlo antes.
         coalesce(jsonb_object_agg(k, coalesce(v_dicho -> k, 'null'))
                  filter (where v_dicho -> k is distinct from nullif(v_visto -> k, 'null') or (p_no and v_ahora ? k)), '{}')
    into v_ahora, v_visto, v_nuevo from unnest(v_todas) k;
  if to_jsonb(p_opcion) is distinct from nullif(p_visto -> 'opcion', 'null') or (p_no and u.opcion_id is not null) then
    v_nuevo := v_nuevo || jsonb_build_object('opcion', p_opcion);
  end if;
  if p_no <> u.no_se_uso or (p_repetida and to_jsonb(p_no) <> p_visto -> 'no_se_uso') then
    v_nuevo := v_nuevo || jsonb_build_object('no_se_uso', p_no);
  end if;
  v_ahora := v_ahora || jsonb_build_object('opcion', u.opcion_id, 'no_se_uso', u.no_se_uso);
  v_visto := v_visto || jsonb_build_object('opcion', p_visto -> 'opcion', 'no_se_uso', p_visto -> 'no_se_uso');
  -- La última fila de cada pieza, aunque ya se haya quitado.
  select coalesce(jsonb_object_agg(x.llave, jsonb_build_object('tabla', 'public.material_usado_renglones', 'registro', x.id,
                                                               'columnas', '["clave", "anulado_en"]'::jsonb)), '{}') into v_de
    from (select distinct on (1) r.clave || '|' || app.medida_material_comparable(r.medida) as llave, r.id
            from public.material_usado_renglones r where r.registro_id = u.id and r.servicio_id = p_servicio
           order by 1, greatest(r.creado_en, r.anulado_en) desc, r.anulado_en desc nulls first, r.id) x;
  perform app.material_revisar(v_visto, v_ahora, v_nuevo, v_de || jsonb_build_object(
    'opcion', jsonb_build_object('tabla', 'public.material_usado', 'registro', u.id, 'columnas', '["opcion_id"]'::jsonb),
    'no_se_uso', jsonb_build_object('tabla', 'public.material_usado', 'registro', u.id, 'columnas', '["no_se_uso"]'::jsonb)), p_repetida);
  opcion := case when v_nuevo ? 'opcion' then p_opcion else u.opcion_id end;
  no_se_uso := p_no;
  llaves := array(select k from unnest(v_todas) k where v_nuevo ? k and v_nuevo -> k <> v_ahora -> k);
  escribe := cardinality(llaves) > 0 or opcion is distinct from u.opcion_id or no_se_uso <> u.no_se_uso;
  if not p_no and not exists (select from unnest(v_todas) k
                               where case when k = any (llaves) then v_nuevo -> k else v_ahora -> k end <> 'null') then
    raise exception 'Marca qué se usó, o «No se usó»' using errcode = '22023', hint = 'material';
  end if;
end $$;
revoke all on function app.material_usado_protegido(uuid, public.material_usado, uuid, boolean, jsonb, jsonb, boolean)
  from public, anon, authenticated, service_role;

do $$
declare
  def text := pg_temp.parchar('app.fn_guardar_material_usado(uuid, jsonb, integer, uuid)', array[
    ['p_clave uuid DEFAULT NULL::uuid)', 'p_clave uuid DEFAULT NULL::uuid, p_visto jsonb DEFAULT NULL::jsonb)'],
    [$v$  v_orden integer := 0;
$v$, $v$  v_orden integer := 0;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('material');
  v_llaves text[];
  v_previo integer := 0;
  s record;
  v_repetida boolean := false;
$v$],
    [$v$  if u.id is not null and p_clave is not null and u.clave_idempotencia = p_clave then$v$,
     $v$  -- 1387: con lo visto, repetir contesta lo mismo solo si sigue lo que esta persona anotó (más abajo, pieza por pieza).
  if v_protegido then
    v_repetida := app.guardado_repetido(p_clave, 'guardar_material_usado',
                    jsonb_build_object('cirugia', p_cirugia, 'datos', p_datos, 'visto', p_visto)) is not null;
  elsif u.id is not null and p_clave is not null and u.clave_idempotencia = p_clave then$v$],
    [$v$o.servicio_id = v_servicio and m.cirugia_id = c.id and o.anulada_en is null;$v$,
     $v$o.servicio_id = v_servicio and (v_repetida or m.cirugia_id = c.id and o.anulada_en is null);$v$],
    [$v$  if u.id is not null and u.version is distinct from p_version then$v$,
     $v$  if u.id is not null and u.version is distinct from p_version and not v_protegido then$v$],
    [$v$  if u.id is null then
    insert into public.material_usado ($v$,
     $v$  -- 1387: pieza por pieza; lo que esta persona no tocó se queda como esté.
  if v_protegido and u.id is not null then
    select * into s from app.material_usado_protegido(v_servicio, u, v_opcion, v_no, v_filas, p_visto, v_repetida);
    if v_repetida or not s.escribe then
      perform app.guardado_listo(p_clave, '{}');
      return app.material_usado_de(c.id);
    end if;
    v_opcion := s.opcion;
    v_no := s.no_se_uso;
    v_llaves := s.llaves;
    v_filas := (select coalesce(jsonb_agg(y), '[]') from jsonb_array_elements(v_filas) y
                 where (y ->> 'clave') || '|' || app.medida_material_comparable(y ->> 'medida') = any (v_llaves));
  end if;
  if u.id is null then
    insert into public.material_usado ($v$],
    -- Como en el pedido.
    ['clave_idempotencia = coalesce(p_clave, clave_idempotencia)', 'clave_idempotencia = p_clave'],
    [$v$     where registro_id = u.id and servicio_id = v_servicio and anulado_en is null;
  end if;$v$, $v$     where registro_id = u.id and servicio_id = v_servicio and anulado_en is null
       and (v_llaves is null or clave || '|' || app.medida_material_comparable(medida) = any (v_llaves));
    v_previo := coalesce((select max(y.orden) from public.material_usado_renglones y
                           where y.registro_id = u.id and y.servicio_id = v_servicio and y.anulado_en is null), 0);
  end if;$v$],
    [$v$u.id, (y ->> 'orden')::smallint, y ->> 'clave'$v$, $v$u.id, (v_previo + (y ->> 'orden')::integer)::smallint, y ->> 'clave'$v$],
    [$v$kc.servicio_id = v_servicio;
$v$, $v$kc.servicio_id = v_servicio;
  if v_protegido then
    perform app.guardado_listo(p_clave, '{}');
  end if;
$v$]
  ]);
begin
  drop function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid);
  execute def;
end $$;
revoke all on function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid, jsonb) to authenticated;
comment on function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid, jsonb) is
  'El material usado en una cirugía. guardado: revisa pieza por pieza en app.material_usado_protegido (1387).';

-- ── 5. El Excel del contrato ────────────────────────────────────────────────────────────────────
-- Los precios de hoy, para mandarlos como vistos al aplicar: {clave: precio o null}.
create function app.precios_contrato_material(p_contrato uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return (select coalesce(jsonb_object_agg(k.clave, k.precio_unitario), '{}') from public.contrato_claves k
           where k.contrato_id = p_contrato and k.servicio_id = j.servicio_id and k.unidad_id = j.unidad_id and k.activo);
end $$;
revoke all on function app.precios_contrato_material(uuid) from public, anon, authenticated, service_role;
grant execute on function app.precios_contrato_material(uuid) to authenticated;

do $$
declare
  aplicar text := pg_temp.parchar('app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb)', array[
    ['p_decisiones jsonb)', 'p_decisiones jsonb, p_visto jsonb DEFAULT NULL::jsonb)'],
    [$v$  select * into imp from public.importaciones_contrato x
$v$, $v$  if p_visto is not null and app.guardados_protegidos('material') then  -- 1387: la misma clave con otros datos no pasa
    perform app.guardado_repetido(p_idempotencia, 'aplicar_excel_material', jsonb_build_object('contrato', p_contrato,
      'version', p_version, 'archivo', p_archivo, 'renglones', p_renglones, 'decisiones', p_decisiones, 'visto', p_visto));
  end if;
  select * into imp from public.importaciones_contrato x
$v$],
    -- La carga ya está hecha: «ya se aplicó» solo si lo suyo sigue como quedó. Si no, no hay un dato que elegir: se revisa.
    [$v$    return query select imp.id, c.version, true;$v$,
     $v$    if imp.estado = 'deshecha' or exists (
         select from public.importacion_renglones r
           left join public.contrato_claves k on k.id = r.contrato_clave_id and k.servicio_id = r.servicio_id
          where r.importacion_id = imp.id and r.servicio_id = j.servicio_id and r.contrato_clave_id is not null
            and k.version::text is distinct from imp.despues ->> r.contrato_clave_id::text) then
      raise exception 'Este contrato cambió después de que se aplicó tu Excel. Vuelve a abrirlo y revisa'
        using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return query select imp.id, c.version, true;$v$],
    [$v$  -- Foto para deshacer: $v$,
     $v$  -- 1387: el precio que alguien puso después del cotejo no se pisa sin verlo.
  if p_visto is not null then
    perform 1 from public.contrato_claves k where k.contrato_id = c.id and k.servicio_id = j.servicio_id order by k.id for update;
    perform app.material_revisar(
      jsonb_object_agg(k.clave, coalesce(p_visto -> k.clave, 'null')), jsonb_object_agg(k.clave, k.precio_unitario),
      coalesce(jsonb_object_agg(k.clave, r.precio) filter (where to_jsonb(r.precio) is distinct from p_visto -> k.clave), '{}'),
      jsonb_object_agg(k.clave, jsonb_build_object('tabla', 'public.contrato_claves', 'registro', k.id, 'columnas', '["precio_unitario"]'::jsonb)))
      from pg_temp.cotejo_excel r
      join public.contrato_claves k on k.contrato_id = c.id and k.servicio_id = j.servicio_id and k.clave = r.k and k.activo
     where r.principal and r.precio is not null
    having count(*) > 0;
  end if;

  -- Foto para deshacer: $v$],
    -- Con su versión: así se sabe si la carga cambió algo.
    [$v$jsonb_build_object('t', 'k', 'id', k.id,$v$, $v$jsonb_build_object('t', 'k', 'version', k.version, 'id', k.id,$v$],
    [$v$jsonb_build_object('t', 'g', 'id', g.id,$v$, $v$jsonb_build_object('t', 'g', 'version', g.version, 'id', g.id,$v$]
  ]);
  deshacer text := pg_temp.parchar('app.fn_deshacer_excel_material(uuid, integer)', array[
    [$v$  -- Nada de lo que tocó cambió después.
$v$, $v$  -- 1387: primero se apartan sus filas; un precio que se guarda a la vez se espera y se ve abajo.
  perform 1 from public.contrato_claves k
    where k.servicio_id = j.servicio_id and (k.contrato_id = c.id or imp.despues ? k.id::text) order by k.id for update;
  perform 1 from public.contrato_grupos g
    where g.servicio_id = j.servicio_id and (g.contrato_id = c.id or imp.despues ? g.id::text) order by g.id for update;
  -- Nada de lo que tocó cambió después.
$v$]
  ]);
begin
  drop function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb);
  execute aplicar;
  execute deshacer;
end $$;
revoke all on function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, service_role;
grant execute on function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
comment on function app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb) is
  'Aplica el Excel de un contrato, todo o nada. guardado: exige la versión del contrato y revisa cada precio con app.material_revisar (1387).';
comment on function app.fn_deshacer_excel_material(uuid, integer) is
  'Regresa un contrato a como estaba antes de su Excel. guardado: exige que nada de lo que tocó haya cambiado, fila por fila.';

-- ¿La carga cambió algo? Subir el mismo Excel no escribe nada en el contrato: no hay qué deshacer. Las cargas de antes de
-- 1387 no guardaron la versión en su foto: cuentan como que sí.
create function app.carga_excel_cambio(p_antes jsonb, p_despues jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select exists (select from jsonb_each_text(p_despues) d
                   left join jsonb_array_elements(p_antes) a on a ->> 'id' = d.key
                  where a ->> 'version' is distinct from d.value)
$$;
revoke all on function app.carga_excel_cambio(jsonb, jsonb) from public, anon, authenticated, service_role;
do $$
declare
  una text := pg_temp.parchar('app.carga_excel_material(uuid)', array[
    ['sistemas jsonb)', 'sistemas jsonb, cambio boolean)'],
    [$v$from usan u), '[]')$v$, $v$from usan u), '[]'),
           app.carga_excel_cambio(imp.antes, imp.despues)$v$]
  ]);
  todas text := pg_temp.parchar('app.cargas_excel_material(uuid)', array[
    ['decisiones jsonb)', 'decisiones jsonb, cambio boolean)'],
    [$v$d.importacion_id = i.id), '[]')$v$, $v$d.importacion_id = i.id), '[]'),
           app.carga_excel_cambio(i.antes, i.despues)$v$]
  ]);
begin
  drop function app.carga_excel_material(uuid);
  drop function app.cargas_excel_material(uuid);
  execute una;
  execute todas;
end $$;
revoke all on function app.carga_excel_material(uuid), app.cargas_excel_material(uuid) from public, anon, service_role;
grant execute on function app.carga_excel_material(uuid), app.cargas_excel_material(uuid) to authenticated;

-- ── 6. Contrato y grupos nuevos: clave contra repetidos ─────────────────────────────────────────
-- Al repetir: ¿lo que se agregó sigue en el contrato, y el contrato vigente? Si alguien lo quitó, no se contesta que está.
create function app.contrato_sigue_con(p_servicio uuid, p_contrato uuid, p_grupos jsonb) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.contratos_material c
                  where c.id = p_contrato and c.servicio_id = p_servicio and c.activo and c.desactivado_en is null)
     and not exists (select from jsonb_array_elements(coalesce(nullif(p_grupos, 'null'), '[]')) g
                      where not exists (select from public.contrato_grupos x
                                         where x.contrato_id = p_contrato and x.servicio_id = p_servicio and x.activo
                                           and x.nombre_comparable = app.nombre_material_comparable(app.renglon_de_texto(g ->> 'nombre'))))
     and not exists (select from jsonb_array_elements(coalesce(nullif(p_grupos, 'null'), '[]')) g,
                                 jsonb_array_elements_text(coalesce(nullif(g -> 'claves', 'null'), '[]')) k
                      where not exists (select from public.contrato_claves x
                                         where x.contrato_id = p_contrato and x.servicio_id = p_servicio and x.activo
                                           and x.clave = app.clave_material_canonica(k)))
$$;
revoke all on function app.contrato_sigue_con(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

do $$
declare
  contrato text := pg_temp.parchar('app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb)', array[
    ['p_grupos jsonb)', 'p_grupos jsonb, p_clave uuid DEFAULT NULL::uuid)'],
    [$v$  v_max numeric;
begin
$v$, $v$  v_max numeric;
  v_ya jsonb;
begin
  v_ya := app.guardado_repetido(p_clave, 'agregar_contrato_material',
            jsonb_build_object('empresa', p_empresa, 'proveedor', p_proveedor, 'contrato', p_contrato, 'grupos', p_grupos));
  if v_ya is not null then
    if not app.contrato_sigue_con(app.servicio_id(), (v_ya ->> 'contrato_id')::uuid, p_grupos) then
      raise exception 'Alguien cambió este contrato' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return query select (v_ya ->> 'empresa_id')::uuid, (v_ya ->> 'contrato_id')::uuid;
    return;
  end if;
$v$],
    [$v$  return query select v_empresa, v_contrato;$v$,
     $v$  perform app.guardado_listo(p_clave, jsonb_build_object('empresa_id', v_empresa, 'contrato_id', v_contrato));
  return query select v_empresa, v_contrato;$v$]
  ]);
  grupos text := pg_temp.parchar('app.fn_agregar_grupos_contrato(uuid, jsonb, integer)', array[
    ['p_version integer)', 'p_version integer, p_clave uuid DEFAULT NULL::uuid)'],
    [$v$  c public.contratos_material := app.contrato_apartado(j, p_contrato, p_version, app.guardados_protegidos('material'));
  v_version integer;
begin
$v$, $v$  c public.contratos_material;
  v_version integer;
  v_ya jsonb;
begin
  -- Antes que la versión: la primera vez ya la cambió.
  v_ya := app.guardado_repetido(p_clave, 'agregar_grupos_contrato', jsonb_build_object('contrato', p_contrato, 'grupos', p_grupos));
  if v_ya is not null then
    if not app.contrato_sigue_con(j.servicio_id, p_contrato, p_grupos) then
      raise exception 'Alguien cambió este contrato' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return (v_ya ->> 'version')::integer;
  end if;
  -- 1382: encendido, agregar no exige la versión de la fila.
  c := app.contrato_apartado(j, p_contrato, p_version, app.guardados_protegidos('material'));
$v$],
    [$v$  return v_version;$v$, $v$  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;$v$]
  ]);
begin
  drop function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb);
  drop function app.fn_agregar_grupos_contrato(uuid, jsonb, integer);
  execute contrato;
  execute grupos;
end $$;
revoke all on function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb, uuid),
  app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid) from public, anon, service_role;
grant execute on function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb, uuid),
  app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid) to authenticated;
comment on function app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb, uuid) is
  'guardado: solo agrega un contrato nuevo; repetirlo con la misma clave contesta el mismo (1387).';
comment on function app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid) is
  'guardado: solo agrega, y lo que ya está en el contrato se queda como está; repetirlo con la misma clave contesta lo mismo (1387).';

-- ── 7. Por qué está así el pedido ───────────────────────────────────────────────────────────────
alter table public.solicitudes_material add column desconfirmada_en timestamptz,
  add column desconfirmada_por text check (desconfirmada_por in ('cirugia', 'fecha')),
  add constraint solicitudes_material_desconfirmada check ((desconfirmada_en is null) = (desconfirmada_por is null));
comment on column public.solicitudes_material.desconfirmada_en is
  'Cuándo se borró sola la confirmación a mano de la jefatura. Se vacía al confirmar, contestar o cambiar el pedido, o si regresa a la cirugía de la que salió (1387).';
comment on column public.solicitudes_material.desconfirmada_por is
  'Por qué se borró: el pedido pasó a la siguiente cirugía, o su día cambió, llegó o se quitó (1387).';

-- El pedido en texto, confirmado a mano en p_confirmado, que ya tiene fecha. Lo de una cirugía ya hecha no cambia. Interna: la
-- llama app.material_tras_mover con lo de su propia fila.
create function app.material_texto_con_fecha(p_solicitud uuid, p_confirmado timestamptz) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud for update;
  if m.id is null or m.anulada_en is not null or m.estado <> 'confirmado' or m.confirmada_en is distinct from p_confirmado
     or (app.material_pedido_de(m.id, m.servicio_id)).id is not null or (app.material_cuando(m)).dia is null
     or not exists (select from public.cirugias c
                     where c.id = m.cirugia_id and c.servicio_id = m.servicio_id and c.estado in ('en_cola', 'programada', 'suspendida')) then
    return;
  end if;
  update public.solicitudes_material
     set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null,
         desconfirmada_en = now(), desconfirmada_por = 'fecha'
   where id = m.id;
end $$;
revoke all on function app.material_texto_con_fecha(uuid, timestamptz) from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.material_al_operar(public.cirugias, uuid)'::regprocedure;
  -- `m` es el pedido como estaba antes de borrarle nada.
  def text := pg_temp.parchar(f, array[
    [$v$update public.solicitudes_material set cirugia_id = null where id = m.id;$v$,
     $v$update public.solicitudes_material
         set cirugia_id = null,  -- 1387: y si estaba confirmado a mano, se recuerda
             desconfirmada_en = case when m.estado = 'confirmado' and m.confirmada_via = 'jefe' then now() else desconfirmada_en end,
             desconfirmada_por = case when m.estado = 'confirmado' and m.confirmada_via = 'jefe' then 'cirugia' else desconfirmada_por end
       where id = m.id;$v$]
  ]);
  cierra constant text := $v$   where servicio_id = c.servicio_id and estancia_id = c.estancia_id and tipo = 'material_osteosintesis'
     and estado = 'abierto' and creado_en <= v_salida$v$;
  ligar constant text := 'update public.solicitudes_material set cirugia_id = c.id where id = m.id;';
begin
  if (length(def) - length(replace(def, ligar, ''))) / length(ligar) <> 2 then
    raise exception 'app.material_al_operar cambió cómo liga: revisa 1387';
  end if;
  def := replace(def, ligar, 'update public.solicitudes_material set cirugia_id = c.id, desconfirmada_en = null, desconfirmada_por = null where id = m.id;');
  -- Al cerrar tarde la nota, el pendiente que ya sirve para la siguiente cirugía se queda, aunque sea anterior a la salida:
  -- si después de salir alguien repitió «Sí requiere», inició el protocolo o pidió material (el criterio de 1342). Sin horas de
  -- quirófano no se puede saber: como antes.
  if (length(def) - length(replace(def, cierra, ''))) / length(cierra) <> 1 then
    raise exception 'app.material_al_operar cambió cómo cierra: revisa 1387';
  end if;
  execute replace(def, cierra, cierra || $v$
     and (coalesce(c.salida_quirofano, c.entrada_quirofano) is null or app.material_sin_senas_de_otra(c))$v$);

  -- Lo que va en texto no tiene renglón de pedido, y material_al_dia no lo toca. Confirmado sin fecha y ahora la tiene: vuelve
  -- a «Solicitado». Dos caminos: se liga a la cirugía que ya tiene día, o la suya, que esperaba, se programa.
  execute pg_temp.parchar('app.material_tras_mover()', array[
    [$v$    perform app.material_al_dia(new.id);
$v$, $v$    perform app.material_al_dia(new.id);
    -- 1387: `new` es como estaba al ligarse; lo confirmado después, ya con su fecha a la vista, se queda.
    if old.cirugia_id is null and new.estado = 'confirmado' then
      perform app.material_texto_con_fecha(new.id, new.confirmada_en);
    end if;
$v$],
    [$v$      where x.servicio_id = new.servicio_id and x.cirugia_id = new.cirugia_id and x.anulada_en is null;
$v$, $v$      where x.servicio_id = new.servicio_id and x.cirugia_id = new.cirugia_id and x.anulada_en is null;
    if new.liberada_en is null and (tg_op = 'INSERT' or old.liberada_en is not null)
       -- La urgencia ya tenía día: el de su guardia.
       and not exists (select from public.cirugia_urgencias g
                        where g.cirugia_id = new.cirugia_id and g.servicio_id = new.servicio_id and g.anulada_en is null
                          and g.guardia = new.fecha) then
      perform app.material_texto_con_fecha(x.id, x.confirmada_en) from public.solicitudes_material x
        where x.servicio_id = new.servicio_id and x.cirugia_id = new.cirugia_id and x.anulada_en is null and x.estado = 'confirmado';
    end if;
$v$]
  ]);
  -- En texto no pasa por material_recalcular: al marcarlo o cambiarlo, el por qué tampoco aplica ya.
  execute pg_temp.parchar('app.fn_marcar_material(uuid, uuid, public.estado_material)', array[
    [$v$         opcion_confirmada = null
   where id = m.id returning * into m;$v$, $v$         opcion_confirmada = null, desconfirmada_en = null, desconfirmada_por = null  -- 1387
   where id = m.id returning * into m;$v$]
  ]);
  execute pg_temp.parchar('app.fn_pedir_material_simple(uuid, text, uuid)', array[
    [$v$confirmada_via = null, opcion_confirmada = null,$v$, $v$confirmada_via = null, opcion_confirmada = null, desconfirmada_en = null, desconfirmada_por = null,$v$]
  ]);

  -- Al cambiar de día. Aquí todavía está la marca, aunque Quirófano ya haya puesto el pedido en «Solicitado».
  execute pg_temp.parchar('app.material_al_dia(uuid)', array[
    [$v$    perform app.material_reconfirmar(m.id, m.servicio_id);
$v$, $v$    update public.solicitudes_material x set desconfirmada_en = now(), desconfirmada_por = 'fecha'  -- 1387
     where x.id = m.id and exists (select from public.solicitud_material_opciones o
                                    where o.solicitud_id = m.id and o.servicio_id = m.servicio_id and o.anulada_en is null
                                      and o.mano = 'confirmada');
    perform app.material_reconfirmar(m.id, m.servicio_id);
$v$]
  ]);

  -- Por aquí pasa todo lo que se marca a mano, contesta el proveedor o cambia en las opciones: el por qué ya no aplica.
  execute pg_temp.parchar('app.material_recalcular(uuid)', array[
    [$v$  update public.solicitudes_material
     set estado = v_estado,$v$, $v$  if exists (select from public.solicitud_material_opciones x  -- 1387
              where x.solicitud_id = m.id and x.servicio_id = m.servicio_id
                and (greatest(x.creado_en, x.anulada_en) > m.desconfirmada_en
                     or x.anulada_en is null
                        and (x.mano is not null
                             or exists (select from public.solicitud_material_claves k
                                         where k.opcion_id = x.id and k.servicio_id = x.servicio_id and k.estado <> 'pendiente')))) then
    m.desconfirmada_en := null;
    m.desconfirmada_por := null;
  end if;
  update public.solicitudes_material
     set desconfirmada_en = m.desconfirmada_en, desconfirmada_por = m.desconfirmada_por, estado = v_estado,$v$]
  ]);

  execute pg_temp.parchar('app.material_otros(public.cirugias, public.estancias, uuid)', array[
    [$v$'estado', m.estado, 'opcion_confirmada', m.opcion_confirmada,$v$,
     $v$'estado', m.estado, 'opcion_confirmada', m.opcion_confirmada,
           'vuelve_por', case when m.estado = 'solicitado' then m.desconfirmada_por end,  -- 1387
           'dia_antes', case when p.dia_antes is distinct from p.dia then p.dia_antes end,$v$]
  ]);

  execute pg_temp.parchar('app.pedido_material(uuid, uuid)', array[
    [$v$    'solicitud_id', m.id, 'version', m.version,
$v$, $v$    'solicitud_id', m.id, 'version', m.version,
    'vuelve_por', case when m.estado = 'solicitado' then m.desconfirmada_por end,  -- 1387
    -- 1387: en la ficha, la urgencia abierta que ya tiene su pedido y a la que después se le agregó otro material
    -- (material_destino la deja aparte). Sin hora de quirófano se cuenta desde que se pidió: puede ser de cualquiera.
    'sin_hora', p_estancia is not null and (d.c).id is null and exists (
        select from public.cirugias x
         where x.estancia_id = (d.e).id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'urgencia'
           and (app.programacion_viva_de(x)).inicio is null and app.material_ya_es_de_otra(x, d.e)),
$v$]
  ]);
end $$;

-- ── 8. Las que ninguna pantalla usa ─────────────────────────────────────────────────────────────
comment on function app.fn_marcar_material(uuid, uuid, public.estado_material) is
  'guardado: ninguna pantalla la llama; la reemplazó app.fn_marcar_opcion_material (1284). Si vuelve a usarse, necesita la regla.';
comment on function app.fn_pedir_material_simple(uuid, text, uuid) is
  'guardado: ninguna pantalla la llama; la reemplazó app.fn_pedir_material (1284). Tiene clave contra repetidos. Si vuelve a usarse, '
  'necesita la regla. Jefe o suplente: pide el material de un paciente de Piso desde Quirófano (0980).';

-- ── 9. Lo solicitado, sin depender de las estadísticas ──────────────────────────────────────────
-- Primero las solicitudes de este paciente (`offset 0` fija ese orden) y luego lo demás. Con estadísticas de tablas casi
-- vacías, la base recorría las de todos por cada pedido: la prueba 1344 pasaba de 15 s a más de 15 min. Contesta lo mismo.
do $$
begin
  execute pg_temp.parchar('app.material_solicitado_de(public.estancias)', array[
    [$v$      from public.pendiente_solicitudes s
      join public.pendientes p on p.id = s.pendiente_id and p.servicio_id = s.servicio_id
     where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.deshecha_en is null
       and s.creado_en > app.material_desde(e)  -- 1318: no lo de la cirugía ya hecha
$v$, $v$      from (select x.id, x.creado_en, x.modo, x.folio, x.registrada_por, x.pendiente_id, q.descripcion, q.cierre_nota
              from public.pendiente_solicitudes x
              join public.pendientes q on q.id = x.pendiente_id and q.servicio_id = x.servicio_id
             where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.deshecha_en is null
               and x.creado_en > app.material_desde(e)  -- 1318: no lo de la cirugía ya hecha
            offset 0) s  -- 1387
      cross join lateral (select s.pendiente_id as id, s.descripcion, s.cierre_nota) p
     where true
$v$]
  ]);
end $$;
