-- 1380 · Quirófano: repetir un guardado cuya respuesta se perdió ya no contesta «listo» si otra persona cambió ese dato
-- (fase 1 de guardados; docs/propuestas/fase-1-guardados.md).
--
-- Ana guarda y se pierde la respuesta; Beto cambia ese dato; Ana repite lo mismo sin haberlo visto. Como la clave es la
-- misma, la base contestaba «listo». Ahora choca y dice qué hay, quién y cuándo. Si sigue lo que Ana dejó, contesta lo
-- mismo, sin escribir. También apagado y sin lo visto. La regla es la de Base (1367), con app.quirofano_revisar (1376).
-- El código, que apagado no se puede poner encima, y la ficha y los requisitos, que apagados exigen la versión, ahí solo
-- dicen que cambió (app.repetido_ya_no): la pantalla vuelve a leer.
--
-- Son la ficha, el código, los requisitos, el anestesiólogo, la procedencia y el orden de la cola; los ajustes ya la traen en
-- 1376 a 1378. El orden se compara completo y en su orden, no con app.lista_sigue, que solo mira qué hay. Se parte de la
-- definición vigente y solo se cambian estos renglones: si uno ya no está como se espera, falla.
--
-- Varias unidades: nada nuevo. La unidad y el servicio salen de la sesión, y el renglón se busca en ella antes de comparar.

do $$
declare
  f record;
  def text;
  cambio text[];
begin
  for f in
    select x.firma, x.cambios from (values
      -- El código, en Mi servicio.
      ('app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
$v$, $v$  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
  if v_repetido is not null then
    -- Lo visto ya no se compara: solo dice qué datos se mandaron.
    p_visto := coalesce(p_visto, jsonb_strip_nulls(jsonb_build_object('operacion', p_procedimiento_cie9, 'diagnostico', p_diagnostico_cie10)));
    v_protegido := true;
  end if;
$v$],
        [$v$app.revisar_guardado('quirofano', $v$, $v$app.quirofano_revisar(v_repetido, $v$],
        [$v$"diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}')$v$,
         $v$"diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}', true)$v$],
        [$v$  if v_op is null and v_dx is null then$v$, $v$  if v_repetido is not null then
    return v_repetido;
  end if;
  if v_op is null and v_dx is null then$v$]]),
      -- La ficha.
      ('app.fn_ms_datos(uuid, integer, uuid, jsonb, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null and not v_protegido then
    if not v_ahora @> v_nuevo then
      raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return v_repetido || '{"repetido": true}';
  end if;
  if v_protegido then
    -- Al repetir, lo visto es lo que dejó la primera vez: si otra persona lo cambió, choca.
    if app.revisar_guardado('quirofano', 'public.cirugias', x.id,
         case when v_repetido is null then p_visto else v_nuevo end, v_ahora, v_nuevo,
$v$, $v$  if v_protegido or v_repetido is not null then
    if app.quirofano_revisar(v_repetido, 'public.cirugias', x.id, p_visto, v_ahora, v_nuevo,
$v$],
        [$v$"sangre": ["sangre_paquetes", "sangre_tipo"]}')$v$, $v$"sangre": ["sangre_paquetes", "sangre_tipo"]}', p_version is not null)$v$]]),
      -- Los requisitos.
      ('app.fn_mesa_requisitos(text, uuid, jsonb, integer, jsonb, uuid)', array[
        [$v$  if v_protegido then
    -- Al repetir, lo visto es lo que dejó la primera vez: si otra persona lo cambió, choca.
    v_igual := app.revisar_guardado('quirofano', 'public.mesa_cirugia_datos', d.id,
      case when v_repetido then p_datos else p_visto end, v_ahora, p_datos) = 'igual';
  end if;
  if not v_protegido and ((v_repetido and not v_ahora @> p_datos) or (not v_repetido and d.version <> p_version)) then$v$,
         $v$  if v_protegido or v_repetido then
    v_igual := app.quirofano_revisar(case when v_repetido then '{}'::jsonb end, 'public.mesa_cirugia_datos', d.id, p_visto,
      v_ahora, p_datos, '{}', p_version is not null) = 'igual';
  elsif d.version <> p_version then$v$]]),
      -- El código, en la mesa. «Lo corrige su servicio» es de quien ya vio uno, no de quien repite.
      ('app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
$v$, $v$  if v_repetido is not null then
    -- Lo visto ya no se compara: solo dice qué datos se mandaron.
    p_visto := coalesce(p_visto, jsonb_strip_nulls(jsonb_build_object('operacion', p_procedimiento_cie9, 'diagnostico', p_diagnostico_cie10)));
    v_protegido := true;
  end if;
$v$],
        [$v$  if v_protegido and jsonb_strip_nulls(p_visto) <> '{}'$v$,
         $v$  if v_repetido is null and v_protegido and jsonb_strip_nulls(p_visto) <> '{}'$v$],
        [$v$app.revisar_guardado('quirofano', 'public.cirugias', x.id, p_visto, jsonb_build_object('operacion', v_ahora),$v$,
         $v$app.quirofano_revisar(v_repetido, 'public.cirugias', x.id, p_visto, jsonb_build_object('operacion', v_ahora),$v$],
        [$v$           '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}')$v$,
         $v$           '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}', true)$v$],
        [$v$app.revisar_guardado('quirofano',
$v$, $v$app.quirofano_revisar(v_repetido,
$v$],
        [$v$           '{"diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}')$v$,
         $v$           '{"diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}', true)$v$],
        [$v$     and app.revisar_guardado('quirofano', 'public.cirugias', x.id, p_visto,
$v$, $v$     and app.quirofano_revisar(v_repetido, 'public.cirugias', x.id, p_visto,
$v$],
        [$v$    if x.id is null then
      v_mat :=$v$, $v$    if v_repetido is not null then
      return v_repetido;
    end if;
    if x.id is null then
      v_mat :=$v$],
        [$v$  if x.procedimiento_planeado_cie9 is not null and not (v_protegido and p_visto ? 'operacion') then$v$,
         $v$  if v_repetido is not null and not p_visto ? 'operacion' then
    return v_repetido;
  end if;
  if x.procedimiento_planeado_cie9 is not null and not (v_protegido and p_visto ? 'operacion') then$v$],
        [$v$
       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}') = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false));$v$,
         $v$
       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}', true) = 'igual' then
    return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false)));$v$]]),
      -- Anestesiólogo, de una cirugía o de todo el turno. Si solo algunas lo tienen, se dice.
      ('app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
$v$, $v$  if v_repetido is not null then
    p_visto := coalesce(p_visto, '{"nombre": null}');
    v_protegido := true;
  end if;
$v$],
        [$v$    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and programacion_id$v$, $v$    if v_repetido is not null then
      return v_repetido;
    end if;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and programacion_id$v$],
        [$v$      select string_agg(distinct x.value collate "C", ', ' order by x.value collate "C") into v_ahora from jsonb_each_text(v_filas) x;
$v$, $v$      select case when count(x.value) > 0 then string_agg(distinct coalesce(x.value, 'sin anestesiólogo') collate "C", ', '
                                                         order by coalesce(x.value, 'sin anestesiólogo') collate "C") end
        into v_ahora from jsonb_each_text(v_filas) x;
$v$],
        [$v$    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and fecha$v$, $v$    if v_repetido is not null then
      return v_repetido;
    end if;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and fecha$v$]]),
      -- Procedencia.
      ('app.fn_mesa_poner_procedencia(uuid, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
$v$, $v$  if v_repetido is not null then
    p_visto := coalesce(p_visto, '{"procedencia": null}');
  end if;
$v$],
        [$v$  if app.guardados_protegidos('quirofano') and p_visto ? 'procedencia'
     and app.revisar_guardado('quirofano', $v$, $v$  if (v_repetido is not null or app.guardados_protegidos('quirofano')) and p_visto ? 'procedencia'
     and app.quirofano_revisar(v_repetido, $v$]]),
      -- El orden de la cola. La que ya salió no cuenta, ni en lo que dejó ni en lo que hay; la que llegó, solo si alguien la
      -- acomodó.
      ('app.fn_ordenar_cola(text, uuid[], jsonb, uuid)', array[
        [$v$  v_ultimo uuid;
$v$, $v$  v_ultimo uuid;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
$v$],
        [$v$  if app.guardado_repetido(p_clave, 'ordenar_cola', jsonb_build_array(p_cola, to_jsonb(p_ids))) is not null then$v$,
         $v$  v_repetido := app.guardado_repetido(p_clave, 'ordenar_cola', jsonb_build_array(p_cola, to_jsonb(p_ids)));
  v_protegido := v_protegido or v_repetido is not null;
  if v_repetido is not null and not v_protegido then$v$],
        [$v$app.revisar_guardado('quirofano', $v$, $v$app.quirofano_revisar(v_repetido, $v$],
        [$v$  if p_cola = 'piso' and exists$v$, $v$  if v_repetido is null and p_cola = 'piso' and exists$v$],
        [$v$  if p_cola = 'externa' and exists$v$, $v$  if v_repetido is null and p_cola = 'externa' and exists$v$],
        [$v$  if p_visto is not null and app.guardados_protegidos('quirofano') then
$v$, $v$  if v_protegido then
$v$],
        [$v$    if exists (select from public.cola_orden o where$v$, $v$    if v_repetido is not null or exists (select from public.cola_orden o where$v$],
        [$v$      v_visibles := v_visibles || case p_cola$v$, $v$      v_visibles := case when v_repetido is null then v_visibles else '{}' end || case p_cola$v$],
        [$v$    select coalesce(array_agg(coalesce(o.estancia_id, o.cirugia_id) order by o.posicion), '{}') into v_ahora$v$,
         $v$    if v_repetido is not null then
      p_ids := array(select u.x from unnest(p_ids) with ordinality u (x, i) where u.x = any (v_visibles) order by u.i);
    end if;
    select coalesce(array_agg(coalesce(o.estancia_id, o.cirugia_id) order by o.posicion), '{}') into v_ahora$v$]])
    ) x(firma, cambios)
  loop
    def := pg_get_functiondef(f.firma::regprocedure);
    if f.firma like 'app.fn_mesa_poner_anestesiologo%' then  -- dos llamadas iguales: la de una cirugía y la del turno
      def := replace(def, 'app.revisar_guardado(''quirofano'', ', 'app.quirofano_revisar(v_repetido, ');
    end if;
    foreach cambio slice 1 in array f.cambios loop
      if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
        raise exception '% cambió: revisa 1380 (%)', f.firma, cambio[1];
      end if;
      def := replace(def, cambio[1], cambio[2]);
    end loop;
    if def ~ 'app\.revisar_guardado\(' then
      raise exception '% compara sin la regla de repetir: revisa 1380', f.firma;
    end if;
    execute def;
    execute format('comment on function %s is %L', f.firma, 'guardado: lo compara app.quirofano_revisar (1376), también al repetir');
  end loop;
end $$;
