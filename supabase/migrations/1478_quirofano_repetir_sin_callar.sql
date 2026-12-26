-- 1478 · Quirófano: repetir un guardado cuya respuesta se perdió ya no contesta «listo» si otra persona cambió ese dato
-- (fase 1 de guardados; docs/propuestas/fase-1-guardados.md).
--
-- Ana guarda y se pierde la respuesta; Beto cambia ese dato; Ana repite lo mismo sin haberlo visto. Como la clave es la
-- misma, la base contestaba «listo». Ahora choca y dice qué hay, quién y cuándo. Si sigue lo que Ana dejó, contesta lo
-- mismo, sin escribir. Con el interruptor apagado o sin p_visto, igual que antes.
--
-- Son las funciones de 1347, 1348 y 1349, con la regla de app.quirofano_visto_al_repetir (1463); las de 1463 a 1465 ya la
-- traen. Se parte de la definición vigente y solo se cambian estos renglones: si uno ya no está como se espera, falla.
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
      -- Cirujano, sangre y notas.
      ('app.fn_ms_datos(uuid, integer, uuid, jsonb, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido || '{"repetido": true}';
  end if;
  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
$v$, $v$  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
  if v_repetido is not null and not v_protegido then
    return v_repetido || '{"repetido": true}';
  end if;
  p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
$v$],
        [$v$  if cardinality(v_toca) > 0 then$v$, $v$  if v_repetido is not null then
    return v_repetido || '{"repetido": true}';
  end if;
  if cardinality(v_toca) > 0 then$v$]]),
      -- El código, en Mi servicio.
      ('app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
$v$, $v$  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
  if v_repetido is not null and not v_protegido then
    return v_repetido;
  end if;
  p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
$v$],
        [$v$  if v_op is null and v_dx is null then$v$, $v$  if v_repetido is not null then
    return v_repetido;
  end if;
  if v_op is null and v_dx is null then$v$]]),
      -- El código, en la mesa. «Lo corrige su servicio» es de quien ya vio uno, no de quien repite.
      ('app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then
    return v_repetido;
  end if;
$v$, $v$  if v_repetido is not null and not v_protegido then
    return v_repetido;
  end if;
$v$],
        [$v$'Ya tiene código. Lo corrige su servicio' using errcode = 'P0001', hint = 'codigo_ajeno';
  end if;
$v$, $v$'Ya tiene código. Lo corrige su servicio' using errcode = 'P0001', hint = 'codigo_ajeno';
  end if;
  p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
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
        [$v$       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}') = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false));$v$,
         $v$       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}') = 'igual' then
    return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false)));$v$]]),
      -- Donadores, protocolo y tiempo de sala.
      ('app.fn_mesa_requisitos(text, uuid, jsonb, integer, jsonb, uuid)', array[
        [$v$  v_igual boolean := false;
$v$, $v$  v_igual boolean := false;
  v_repetido jsonb;
$v$],
        [$v$  if app.guardado_repetido(p_clave, 'mesa_requisitos', jsonb_build_array(r, p_datos)) is not null then$v$,
         $v$  v_repetido := app.guardado_repetido(p_clave, 'mesa_requisitos', jsonb_build_array(r, p_datos));
  p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
  if v_repetido is not null and not v_protegido then$v$],
        [$v$  if not v_protegido and p_version is not null and d.version <> p_version then$v$,
         $v$  if v_repetido is not null then
    return jsonb_build_object('repetido', true, 'protocolo', app.mesa_protocolo_json(pr));
  end if;
  if not v_protegido and p_version is not null and d.version <> p_version then$v$]]),
      -- Anestesiólogo, de una cirugía o de todo el turno. Si solo algunas lo tienen, se dice.
      ('app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text, jsonb, uuid)', array[
        [$v$  if v_repetido is not null then$v$, $v$  if v_repetido is not null and not v_protegido then$v$],
        [$v$      select a.id into v_puesto from public.mesa_anestesiologos a
       where a.unidad_id = v_unidad and a.fecha = v_fecha and a.sala_id = v_sala and a.turno is not distinct from v_turno
         and (a.programacion_id$v$, $v$      v_visto := app.quirofano_visto_al_repetir(v_repetido, v_visto);
      select a.id into v_puesto from public.mesa_anestesiologos a
       where a.unidad_id = v_unidad and a.fecha = v_fecha and a.sala_id = v_sala and a.turno is not distinct from v_turno
         and (a.programacion_id$v$],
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
        [$v$        else jsonb_build_object('nombre', v_ahora) end;
$v$, $v$        else jsonb_build_object('nombre', v_ahora) end;
      v_visto := app.quirofano_visto_al_repetir(v_repetido, v_visto);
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
$v$, $v$  if v_repetido is not null and not coalesce(p_visto ? 'procedencia' and app.guardados_protegidos('quirofano'), false) then
    return v_repetido;
  end if;
  p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
$v$]]),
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
  if v_repetido is not null and not v_protegido then$v$],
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
      p_visto := app.quirofano_visto_al_repetir(v_repetido, p_visto);
    end if;
    select coalesce(array_agg(coalesce(o.estancia_id, o.cirugia_id) order by o.posicion), '{}') into v_ahora$v$]])
    ) x(firma, cambios)
  loop
    def := pg_get_functiondef(f.firma::regprocedure);
    foreach cambio slice 1 in array f.cambios loop
      if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
        raise exception '% cambió: revisa 1478 (%)', f.firma, cambio[1];
      end if;
      def := replace(def, cambio[1], cambio[2]);
    end loop;
    execute def;
  end loop;
end $$;
