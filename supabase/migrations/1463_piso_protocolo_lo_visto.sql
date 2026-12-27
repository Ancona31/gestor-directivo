-- 1463 · Piso: «Completar protocolo» tampoco guarda encima de lo que no se vio.
-- Origen: lo que dejaron el PR 388 y la 1459. La pantalla lee cómo está el paciente justo antes de guardar, pero entre esa
-- lectura y el guardado otra persona todavía podía: poner «No apto» (el pendiente sigue abierto) y quedar tapada por un «Apto»;
-- capturar otra toma de laboratorio; o pedir un estudio que enseguida se daba por hecho.
--
--  · Reciben lo VISTO (p_visto, opcional) fn_capturar_valoracion, fn_capturar_bateria y fn_decidir_pendiente, con la misma regla
--    y el mismo aviso de la 1459: PT409, pista dato_cambio, qué hay, quién y cuándo. Sin él, hacen lo mismo que antes: así los
--    llaman las demás pantallas.
--  · app.revisar_lo_visto compara además lo que enseña esa pantalla: {vpo: {id}|null, vpa: {id}|null, labs: {valores: {hb, tp,
--    plaquetas, glucosa, tsh: {id}}, pedido: 'por_pedir'|'pedidos'|null}, estudios: [{id, pedido}]}.
--  · Dos tomas distintas del mismo día siguen siendo válidas: solo se avisa que hay una que no se había visto; con otro toque
--    entra la segunda. Una toma más vieja que la que se ve no avisa.
--  · Lo propio no se pregunta, pero nunca esconde lo ajeno: si otra persona puso «No apto» y después uno mismo guardó algo en otra
--    pantalla, el «No apto» que no se vio se avisa.
--  · «Se tomaron» repetido (se perdió la respuesta) ya no cierra el pendiente que ese mismo toque dejó pedido.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea y todo se busca dentro de él.

-- Avisa si el cambio {por, en} no es de quien guarda.
create function app.choque_si_es_ajeno(p_dato text, p_ahora jsonb, p_cambio jsonb) returns void
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  if not coalesce((p_cambio #>> '{por,tu}')::boolean, false) then
    perform app.choque_de_dato(jsonb_build_object('dato', p_dato, 'ahora', p_ahora, 'por', null, 'en', null) || coalesce(p_cambio, '{}'));
  end if;
end $$;

-- Quién dejó así un pendiente, y cuándo: quien lo cerró; si sigue abierto, quien lo pidió o deshizo lo pedido, quien lo reabrió o
-- quien lo puso.
create function app.pendiente_quien_lo_dejo(p public.pendientes) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  s public.pendiente_solicitudes;
  v jsonb;
begin
  if p.id is null or p.servicio_id is distinct from v_servicio then
    return null;
  end if;
  if p.estado <> 'abierto' then
    return jsonb_build_object('por', app.guardado_quien(p.cerrado_por), 'en', p.cerrado_en);
  end if;
  select * into s from public.pendiente_solicitudes x where x.pendiente_id = p.id and x.servicio_id = v_servicio
   order by coalesce(x.deshecha_en, x.contestada_en, x.creado_en) desc limit 1;
  if s.id is not null then
    return jsonb_build_object(
      'por', app.guardado_quien(case when s.deshecha_en is not null then s.deshecha_por
                                     when s.contestada_en is not null then s.contestada_por else s.registrada_por end),
      'en', coalesce(s.deshecha_en, s.contestada_en, s.creado_en));
  end if;
  v := app.guardado_ultimo_cambio('public.pendientes', p.id, '{estado}');
  return case when v ->> 'en' is null then jsonb_build_object('por', app.guardado_quien(p.creado_por), 'en', p.creado_en) else v end;
end $$;

-- Lo que se captura en «Completar protocolo», contra lo que se vio. Con el paciente ya apartado.
create function app.revisar_protocolo(e public.estancias, p_visto jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  k text;
  c text;
  v_id text;
  v_pedido text;
  v public.valoraciones;
  vv public.valoraciones;
  l public.laboratorios;
  lv public.laboratorios;
  p public.pendientes;
begin
  foreach k in array '{vpo,vpa,labs,estudios}'::text[] loop
    if not p_visto ? k then
      continue;
    end if;
    if (k = 'estudios' and jsonb_typeof(p_visto -> k) <> 'array')
       or (k = 'labs' and coalesce(jsonb_typeof(p_visto #> '{labs,valores}'), '') <> 'object')
       or (k in ('vpo', 'vpa') and jsonb_typeof(p_visto -> k) not in ('object', 'null')) then
      raise exception 'Falta lo que se vio de: %', k using errcode = '22023', hint = 'falta_visto';
    end if;
  end loop;

  -- La última que no puse yo, o la que se vio. La mía no esconde la de otra persona.
  foreach k in array '{vpo,vpa}'::text[] loop
    if not p_visto ? k then
      continue;
    end if;
    v_id := p_visto #>> array[k, 'id'];
    select * into vv from public.valoraciones x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.id::text = v_id;
    select * into v from public.valoraciones x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo::text = k and x.anulado_en is null
       and (x.capturado_por is distinct from v_yo or x.id::text = v_id)
     order by x.secuencia desc limit 1;
    if v.id::text is distinct from v_id then
      perform app.choque_si_es_ajeno(k,
        case when v.id is not null then jsonb_build_object('id', v.id, 'resultado', v.resultado, 'nota', v.nota) end,
        case when v.id is not null and (vv.id is null or v.secuencia > vv.secuencia)
             then jsonb_build_object('por', app.guardado_quien(v.capturado_por), 'en', v.creado_en)
             else app.guardado_ultimo_cambio('public.valoraciones', vv.id, '{anulado_en}') end);
    end if;
  end loop;

  if p_visto ? 'labs' then
    for k, c in values ('hb', 'hb'), ('tp', 'tp_seg'), ('plaquetas', 'plaquetas'), ('glucosa', 'glucosa'), ('tsh', 'tsh') loop
      v_id := p_visto #>> array['labs', 'valores', k, 'id'];
      select * into lv from public.laboratorios x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.id::text = v_id;
      select * into l from public.laboratorios x
       where x.estancia_id = e.id and x.servicio_id = v_servicio and x.anulado_en is null and to_jsonb(x) ->> c is not null
         and (x.capturado_por is distinct from v_yo or x.id::text = v_id)
       order by x.tomado_en desc, x.secuencia desc limit 1;
      if l.id::text is distinct from v_id then
        perform app.choque_si_es_ajeno('labs', jsonb_build_object('valores', jsonb_build_object(k, to_jsonb(l) -> c)),
          case when l.id is not null and (lv.id is null or (l.tomado_en, l.secuencia) > (lv.tomado_en, lv.secuencia))
               then jsonb_build_object('por', app.guardado_quien(l.capturado_por), 'en', l.creado_en)
               else app.guardado_ultimo_cambio('public.laboratorios', lv.id, '{anulado_en}') end);
      end if;
    end loop;
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'labs_prequirurgicos'
     order by x.estado = 'abierto' desc, coalesce(x.cerrado_en, x.creado_en) desc limit 1;
    v_pedido := case when p.estado = 'abierto' then
      case when (app.solicitud_vigente(p.id)).id is null then 'por_pedir' else 'pedidos' end end;
    if v_pedido is distinct from p_visto #>> '{labs,pedido}' then
      perform app.choque_si_es_ajeno('labs', jsonb_build_object('pedido', v_pedido), app.pendiente_quien_lo_dejo(p));
    end if;
  end if;

  if p_visto ? 'estudios' then
    for p in select x.* from public.pendientes x
              where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo in ('ecg', 'rx_lesion', 'rx_torax')
                and (x.estado = 'abierto' or p_visto -> 'estudios' @> jsonb_build_array(jsonb_build_object('id', x.id)))
              order by x.creado_en, x.id loop
      v_pedido := case when p.estado <> 'abierto' then 'cerrado'
                       when (app.solicitud_vigente(p.id)).id is null then 'por_pedir' else 'pedido' end;
      -- Abierto, y pedido o no como se vio. Si la pantalla no dice si estaba pedido, basta que siga abierto.
      if v_pedido = 'cerrado'
         or not exists (select from jsonb_array_elements(p_visto -> 'estudios') y
                         where y ->> 'id' = p.id::text and coalesce((y ->> 'pedido')::boolean, v_pedido = 'pedido') = (v_pedido = 'pedido')) then
        perform app.choque_si_es_ajeno('estudios', jsonb_build_object('tipo', p.tipo, 'esta', v_pedido), app.pendiente_quien_lo_dejo(p));
      end if;
    end loop;
  end if;
end $$;

revoke all on function app.choque_si_es_ajeno(text, jsonb, jsonb), app.pendiente_quien_lo_dejo(public.pendientes),
  app.revisar_protocolo(public.estancias, jsonb)
  from public, anon, authenticated, service_role;

-- ── Las funciones ──────────────────────────────────────────────────────────────
-- Cada una parte de su versión vigente (como en la 1459): si el texto donde entra la comparación ya no está, o está dos veces, la
-- migración se detiene. p_cambios: pares {antes, después}.
create function pg_temp.con_cambios(p_fn regprocedure, p_cambios text[]) returns text language plpgsql as $$
declare
  d text := pg_get_functiondef(p_fn);
begin
  for i in 1 .. array_length(p_cambios, 1) loop
    if (length(d) - length(replace(d, p_cambios[i][1], ''))) / length(p_cambios[i][1]) <> 1 then
      raise exception '1463: % cambió; revisa dónde entra lo visto: %', p_fn, p_cambios[i][1];
    end if;
    d := replace(d, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  return d;
end $$;
create function pg_temp.con_lo_visto(p_firma text, p_regresa text, p_cambios text[], p_comentario text) returns void
language plpgsql as $$
declare
  d text := pg_temp.con_cambios(p_firma::regprocedure, array[array[
    format(E')\n RETURNS %s', p_regresa), format(E', p_visto jsonb DEFAULT NULL)\n RETURNS %s', p_regresa)]] || p_cambios);
  v_nueva text := left(p_firma, -1) || ', jsonb)';
begin
  execute format('drop function %s', p_firma::regprocedure);
  execute d;
  execute format('revoke all on function %s from public, anon, authenticated, service_role', v_nueva);
  execute format('grant execute on function %s to authenticated', v_nueva);
  execute format('comment on function %s is %L', v_nueva, p_comentario);
end $$;

do $$
begin
  execute pg_temp.con_cambios('app.revisar_lo_visto(public.estancias, jsonb, uuid)', array[[
    '  perform app.choque_de_dato(app.pendientes_sin_ver(e, p_visto));',
    E'  perform app.revisar_protocolo(e, p_visto);\n  perform app.choque_de_dato(app.pendientes_sin_ver(e, p_visto));']]);
end $$;

select pg_temp.con_lo_visto(
  'app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid)', 'valoraciones',
  array[['  insert into public.valoraciones', E'  -- 1463 · Un «No apto» que no se vio nunca queda tapado.\n'
         || E'  perform app.revisar_lo_visto(e, p_visto, q.id);\n  insert into public.valoraciones']],
  'guardado: compara lo que se veía (app.revisar_lo_visto); si otra persona ya cerró ese pendiente, no guarda y dice quién');

select pg_temp.con_lo_visto(
  'app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)', 'jsonb',
  array[[E'  if jsonb_typeof(f) <> ''object'' or jsonb_typeof(o) <> ''array'' then',
         E'  -- 1463 · Solo si la pantalla mandó lo que vio: dos tomas del mismo día son válidas.\n  perform app.revisar_lo_visto(e, p_visto);\n'
         || E'  if jsonb_typeof(f) <> ''object'' or jsonb_typeof(o) <> ''array'' then']],
  'guardado: agrega números, no reescribe los de nadie; si la pantalla manda lo que vio, lo compara (app.revisar_lo_visto)');

select pg_temp.con_lo_visto('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)', 'jsonb',
  array[['  -- 0971: el cierre de la cirugía solo sale de Quirófano',
         E'  -- 1463 · Se veía sin pedir y ya lo pedí yo: es el mismo toque repetido, no «Ya están».\n'
         || E'  if p_decision = ''hecho'' and p.tipo = ''labs_prequirurgicos'' and p_visto #>> ''{labs,pedido}'' = ''por_pedir'' then\n'
         || E'    s := app.solicitud_vigente(p.id);\n'
         || E'    if s.registrada_por = app.personal_actual() then\n'
         || E'      return jsonb_build_object(''pendiente'', to_jsonb(p), ''siguiente'', to_jsonb(p), ''solicitud'', to_jsonb(s),\n'
         || E'                                ''avanzo'', true, ''repetido'', true);\n    end if;\n  end if;\n'
         || E'  perform app.revisar_lo_visto(e, p_visto);\n'
         || E'  -- 0971: el cierre de la cirugía solo sale de Quirófano']],
  'guardado: solo cierra lo que sigue abierto, con el renglón apartado; si la pantalla manda lo que vio, lo compara (app.revisar_lo_visto)');

drop function pg_temp.con_lo_visto(text, text, text[], text), pg_temp.con_cambios(regprocedure, text[]);
