-- 1459 · Piso: la base no guarda encima de lo que no se vio, tampoco en egreso, otro servicio, actualizar y valoración.
-- Origen: docs/propuestas/fase-1-guardados.md §3 y lo que dejó el PR 364: la pantalla lee cómo está el paciente justo antes
-- de guardar, pero entre esa lectura y el guardado otra persona todavía puede cambiarlo.
--
--  · Reciben lo VISTO (p_visto) fn_egresar_censo, fn_egresar_cambio_servicio, fn_a_cargo_otro_servicio, fn_manejo_conjunto,
--    fn_pasa_a_otro_servicio, fn_actualizacion_diaria, fn_ya_en_condiciones, fn_valoracion_no_apta y fn_agregar_pedido. Si otra
--    persona cambió uno de los datos que vienen, no se guarda nada y se contesta qué hay, quién y cuándo (1309, 1419): PT409,
--    pista dato_cambio.
--  · p_visto trae lo que esa pantalla enseña, con las mismas formas de la 1419: {cama: {cama, ajena}, estado: {estado, motivo},
--    pendientes: [ids], hoy: {id}|null, valoracion: {id}|null}. Lo que no viene no se compara; sin p_visto (una versión anterior,
--    o lo guardado sin conexión) hace lo mismo que antes.
--  · De los pendientes cuentan los abiertos que no se vieron; que otra persona ya haya cerrado uno no estorba. En el egreso, uno
--    que se decide de uno en uno está visto, y si queda alguno sin decidir se dice cuál, como siempre (0593).
--  · fn_decidir_no_candidato y fn_decidir_no_se_pudo reciben cuál decisión se vio (p_decision_vista). Con dos estudios que no se
--    pudieron en la misma valoración, lo contestado para uno ya no queda en el otro: si ya se decidió, o la que sigue es otra, no
--    se guarda. Aquí también cuenta lo de uno mismo. Apartan al paciente antes de mirar la clave: enviado dos veces a la vez,
--    contesta lo que ya quedó en vez de decidir la siguiente.
--  · Lo que cambió la misma persona no se le pregunta (1419). Un guardado repetido con su clave se contesta antes de comparar.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea y todo se busca dentro de él.

-- Avisa con un dato ya armado {dato, ahora, por, en}; nada si viene vacío. El mismo rechazo de app.guardado_choque.
create function app.choque_de_dato(p_dato jsonb) returns void
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  if p_dato is not null then
    raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
      using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', jsonb_build_array(p_dato))::text;
  end if;
end $$;

-- Los pendientes abiertos que no se vieron y no puso ni reabrió quien guarda, como dato; vacío si no hay.
create function app.pendientes_sin_ver(e public.estancias, p_visto jsonb, p_decisiones jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  x public.pendientes;
  v_cambio jsonb;
  v_textos text[];
  v_ultimo jsonb;
begin
  if not p_visto ? 'pendientes' or p_visto is null then
    return null;
  end if;
  if jsonb_typeof(p_visto -> 'pendientes') <> 'array' then
    raise exception 'Falta lo que se vio de: pendientes' using errcode = '22023', hint = 'falta_visto';
  end if;
  for x in select y.* from public.pendientes y
            where y.estancia_id = e.id and y.servicio_id = v_servicio and y.estado = 'abierto'
              and not (p_visto -> 'pendientes') ? y.id::text
              and not exists (select from jsonb_array_elements(p_decisiones) d where d ->> 'pendiente_id' = y.id::text)
            order by y.creado_en, y.id loop
    -- Quién lo dejó abierto: quien lo reabrió o, si nadie, quien lo puso.
    v_cambio := app.guardado_ultimo_cambio('public.pendientes', x.id, '{estado}');
    if v_cambio ->> 'en' is null then
      v_cambio := jsonb_build_object('por', app.guardado_quien(x.creado_por), 'en', x.creado_en);
    end if;
    if not coalesce((v_cambio #>> '{por,tu}')::boolean, false) then
      v_textos := v_textos || app.texto_breve_pendiente(x);
      v_ultimo := v_cambio;
    end if;
  end loop;
  return jsonb_build_object('dato', 'pendientes', 'ahora', array_to_string(v_textos, ' · ')) || v_ultimo;
end $$;

-- El último renglón vivo de una lista (la actualización de hoy, la respuesta de la valoración) contra el que se vio. Con
-- p_vivo: {id, orden, por, en, ahora}; p_visto_es: el renglón que se vio, con anulada_por y anulada_en si alguien lo anuló.
create function app.revisar_ultimo(p_dato text, p_visto jsonb, p_vivo jsonb, p_visto_es jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nuevo boolean := p_vivo is not null and coalesce((p_vivo ->> 'orden')::bigint > (p_visto_es ->> 'orden')::bigint, true);
  v_por uuid := case when v_nuevo then p_vivo ->> 'por' else p_visto_es ->> 'anulada_por' end;
begin
  if jsonb_typeof(p_visto -> p_dato) not in ('object', 'null') then
    raise exception 'Falta lo que se vio de: %', p_dato using errcode = '22023', hint = 'falta_visto';
  end if;
  if p_vivo ->> 'id' is distinct from p_visto #>> array[p_dato, 'id'] and v_por is distinct from app.personal_actual() then
    perform app.choque_de_dato(jsonb_build_object('dato', p_dato, 'ahora', p_vivo -> 'ahora', 'por', app.guardado_quien(v_por),
      'en', case when v_nuevo then p_vivo -> 'en' else p_visto_es -> 'anulada_en' end));
  end if;
end $$;

-- Compara cada dato de p_visto con el de ahora. Con el paciente ya apartado (app.censo_tomar_estancia): nadie lo cambia después.
create function app.revisar_lo_visto(e public.estancias, p_visto jsonb, p_valoracion uuid default null) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  c constant jsonb := '{"cama": ["cama", "cama_ajena"]}';
  v_cama jsonb := app.cama_como_dato(e.cama, e.cama_ajena);
begin
  if p_visto is null then
    return;
  end if;
  if p_visto ? 'estado' then
    -- Sin un estado que se quiera poner: solo importa si es el que se vio.
    perform app.revisar_estado(e, jsonb_build_object('estado', p_visto -> 'estado'), '', null);
  end if;
  if p_visto ? 'cama' then
    perform app.revisar_siempre('public.estancias', e.id,
      app.visto_sin_lo_mio('public.estancias', e.id, p_visto, v_cama, c), v_cama, '{"cama": null}', c);
  end if;
  if p_visto ? 'hoy' then
    perform app.revisar_ultimo('hoy', p_visto,
      (select jsonb_build_object('id', a.id, 'orden', a.secuencia, 'por', a.creado_por, 'en', a.creado_en,
                                 'ahora', jsonb_build_object('valor', a.valor, 'texto', a.texto))
         from public.pendiente_actualizaciones a
        where a.estancia_id = e.id and a.servicio_id = v_servicio and a.anulada_en is null
        order by a.secuencia desc limit 1),
      (select jsonb_build_object('orden', a.secuencia, 'anulada_por', a.anulada_por, 'anulada_en', a.anulada_en)
         from public.pendiente_actualizaciones a
        where a.estancia_id = e.id and a.servicio_id = v_servicio and a.id::text = p_visto #>> '{hoy,id}'));
  end if;
  if p_visto ? 'valoracion' and p_valoracion is not null then
    perform app.revisar_ultimo('valoracion', p_visto,
      (select jsonb_build_object('id', u.id, 'orden', u.orden, 'por', u.creado_por, 'en', u.creado_en,
                                 'ahora', jsonb_build_object('quien', u.quien, 'respuesta', u.respuesta, 'motivo', u.motivo))
         from public.valoracion_vueltas u
        where u.estancia_id = e.id and u.servicio_id = v_servicio and p_valoracion in (u.madre_id, u.nodo_id) and u.anulada_en is null
        order by u.orden desc limit 1),
      (select jsonb_build_object('orden', u.orden, 'anulada_por', u.anulada_por, 'anulada_en', u.anulada_en)
         from public.valoracion_vueltas u
        where u.estancia_id = e.id and u.servicio_id = v_servicio and u.id::text = p_visto #>> '{valoracion,id}'));
  end if;
  perform app.choque_de_dato(app.pendientes_sin_ver(e, p_visto));
end $$;

-- ¿Sigue sin decidir la decisión que se vio, y es la que se tomaría? Con el paciente ya apartado.
create function app.revisar_decision(p_sobre text, p_pendiente uuid, p_vista uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
  v public.valoracion_decisiones;
  s public.valoracion_decisiones;
begin
  if p_vista is null then
    return;
  end if;
  select * into v from public.valoracion_decisiones x where x.id = p_vista and x.servicio_id = v_servicio;
  if v.id is null then
    raise exception 'Decisión no encontrada' using errcode = 'P0002';
  end if;
  if v.decision is not null or v.anulada_en is not null then
    perform app.choque_de_dato(jsonb_build_object('dato', 'decisiones',
      'ahora', jsonb_build_object('id', v.id, 'tipo', v.tipo, 'decision', case when v.anulada_en is null then v.decision end),
      'por', app.guardado_quien(coalesce(v.anulada_por, v.decidida_por)), 'en', coalesce(v.anulada_en, v.decidida_en)));
  end if;
  select * into m from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio and x.estado = 'abierto';
  if p_sobre = 'no_se_pudo' then
    s := app.hilo_no_se_pudo(m);
  elsif app.hilo_fase(m) = 'jefatura' then
    s := app.hilo_decision_de((app.hilo_vuelta_madre(m)).id);
  end if;
  -- Sin ninguna que siga, lo dice la función como siempre.
  if s.id <> v.id then
    perform app.choque_de_dato(jsonb_build_object('dato', 'decisiones',
      'ahora', jsonb_build_object('id', s.id, 'tipo', s.tipo, 'decision', s.decision), 'por', null, 'en', s.creado_en));
  end if;
end $$;

revoke all on function app.choque_de_dato(jsonb), app.pendientes_sin_ver(public.estancias, jsonb, jsonb),
  app.revisar_ultimo(text, jsonb, jsonb, jsonb), app.revisar_lo_visto(public.estancias, jsonb, uuid),
  app.revisar_decision(text, uuid, uuid)
  from public, anon, authenticated, service_role;

-- ── Las funciones ──────────────────────────────────────────────────────────────
-- Cada una parte de su versión vigente: se le agrega lo visto (p_param) al final y la comparación en su lugar; la firma anterior se quita.
-- Si el texto donde entra ya no está, o está dos veces, la migración se detiene. p_cambios: pares {antes, después}.
create function pg_temp.con_lo_visto(p_firma text, p_cambios text[], p_comentario text, p_param text default 'p_visto jsonb')
returns void language plpgsql as $$
declare
  v_fn regprocedure := p_firma::regprocedure;
  d text := pg_get_functiondef(v_fn);
  v_nombre text := split_part(p_firma, '(', 1);
  v_nueva text := left(p_firma, -1) || ', ' || split_part(p_param, ' ', 2) || ')';
  v_cambios text[] := array[array[E')\n RETURNS jsonb', format(E', %s DEFAULT NULL)\n RETURNS jsonb', p_param)]] || p_cambios;
begin
  for i in 1 .. array_length(v_cambios, 1) loop
    if (length(d) - length(replace(d, v_cambios[i][1], ''))) / length(v_cambios[i][1]) <> 1 then
      raise exception '1459: % cambió; revisa dónde entra lo visto: %', v_nombre, v_cambios[i][1];
    end if;
    d := replace(d, v_cambios[i][1], v_cambios[i][2]);
  end loop;
  execute format('drop function %s', v_fn);
  execute d;
  execute format('revoke all on function %s from public, anon, authenticated, service_role', v_nueva);
  execute format('grant execute on function %s to authenticated', v_nueva);
  execute format('comment on function %s is %L', v_nueva, p_comentario);
end $$;

-- Egreso. Los pendientes sin ver se buscan antes de cerrarlos y se avisan al final: primero, los rechazos que dicen cuál falta.
select pg_temp.con_lo_visto(
  'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid)',
  array[
    [E'  v_antes public.estancia_egresos_deshechos;\nbegin\n',
     E'  v_antes public.estancia_egresos_deshechos;\n  v_sin_ver jsonb;\nbegin\n'],
    [E'  e := app.censo_tomar_estancia(p_estancia);\n',
     E'  e := app.censo_tomar_estancia(p_estancia);\n'
     || E'  -- 1459 · Lo que otra persona cambió y no se vio. Lo que se decide uno por uno está visto.\n'
     || E'  perform app.revisar_lo_visto(e, p_visto - ''pendientes'');\n'
     || E'  v_sin_ver := app.pendientes_sin_ver(e, p_visto, case when p_pendientes = ''uno_por_uno''\n'
     || E'    and jsonb_typeof(p_decisiones) = ''array'' then p_decisiones end);\n'],
    [E'  -- Como app.fn_egresar, con la hora declarada',
     E'  -- 1459 · Ningún pendiente se cierra sin que se haya visto.\n  perform app.choque_de_dato(v_sin_ver);\n\n'
     || E'  -- Como app.fn_egresar, con la hora declarada']],
  'guardado: compara estado, cama y pendientes con lo que se veía (app.revisar_lo_visto); ninguno se cierra sin verse');

select pg_temp.con_lo_visto('app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz, uuid)',
  array[['p_egreso_en, p_clave => p_clave)', 'p_egreso_en, p_clave => p_clave, p_visto => p_visto)']],
  'guardado: compara lo que se veía en app.fn_egresar_censo');

select pg_temp.con_lo_visto('app.fn_a_cargo_otro_servicio(uuid, text, text)',
  array[
    [E'declare\n', E'declare\n  v_servicio uuid := app.exigir_captura();\n'],
    ['  m := app.manejo_conjunto_iniciar(', E'  perform app.revisar_lo_visto(e, p_visto);\n  m := app.manejo_conjunto_iniciar('],
    ['from public.estancias where id = e.id;', 'from public.estancias x where x.id = e.id and x.servicio_id = v_servicio;']],
  'guardado: compara lo que se veía (app.revisar_lo_visto)');

select pg_temp.con_lo_visto('app.fn_manejo_conjunto(uuid, text, text, text, uuid)',
  array[
    [E'declare\n', E'declare\n  v_servicio uuid := app.exigir_captura();\n'],
    ['  m := app.manejo_conjunto_iniciar(',
     E'  -- 1459 · El mismo envío repetido ya quedó: se contesta, no se compara.\n'
     || E'  if p_clave is null or not exists (select from public.manejos_conjuntos x\n'
     || E'                                     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave) then\n'
     || E'    perform app.revisar_lo_visto(e, p_visto);\n  end if;\n  m := app.manejo_conjunto_iniciar('],
    ['from public.estancias where id = e.id;', 'from public.estancias x where x.id = e.id and x.servicio_id = v_servicio;']],
  'guardado: compara lo que se veía (app.revisar_lo_visto)');

select pg_temp.con_lo_visto('app.fn_pasa_a_otro_servicio(uuid, text, text, boolean, text)',
  array[
    [E'declare\n', E'declare\n  v_sesion uuid := app.exigir_captura();\n'],
    ['  -- 1376 · Su cama de aquí no pasa', E'  perform app.revisar_lo_visto(e, p_visto);\n  -- 1376 · Su cama de aquí no pasa']],
  'guardado: compara estado, cama y pendientes con lo que se veía (app.revisar_lo_visto)');

-- Actualizar: después del motivo, que dice mejor qué cambió (1431).
select pg_temp.con_lo_visto('app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text, text, text)',
  array[['  insert into public.pendiente_actualizaciones',
         E'  perform app.revisar_lo_visto(e, p_visto);\n  insert into public.pendiente_actualizaciones']],
  'guardado: compara estado, pendientes y la actualización de hoy con lo que se veía (app.revisar_lo_visto)');

select pg_temp.con_lo_visto('app.fn_ya_en_condiciones(uuid, text, uuid, text, text)',
  array[['p_motivo_visto => p_motivo_visto)', 'p_motivo_visto => p_motivo_visto, p_visto => p_visto)']],
  'guardado: compara lo que se veía en app.fn_actualizacion_diaria');

select pg_temp.con_lo_visto('app.fn_valoracion_no_apta(uuid, text, text, text, jsonb, uuid)',
  array[['  if v_motivo is null then', E'  perform app.revisar_lo_visto(e, p_visto, m.id);\n  if v_motivo is null then']],
  'guardado: compara la respuesta de la valoración y los pendientes con lo que se veía (app.revisar_lo_visto)');

select pg_temp.con_lo_visto('app.fn_agregar_pedido(uuid, jsonb)',
  array[['  v_hijos := app.hilo_crear_pedidos(', E'  perform app.revisar_lo_visto(e, p_visto, n.id);\n  v_hijos := app.hilo_crear_pedidos(']],
  'guardado: compara la respuesta de la valoración y los pendientes con lo que se veía (app.revisar_lo_visto)');

select pg_temp.con_lo_visto(f.firma,
  array[
    [E'  if p_clave is not null then\n',
     E'  -- 1459 · El paciente se aparta antes: el mismo envío, dos veces a la vez, contesta lo que ya quedó.\n'
     || E'  perform from public.estancias x join public.pendientes y on y.estancia_id = x.id and y.servicio_id = x.servicio_id\n'
     || E'    where y.id = p_pendiente and y.servicio_id = v_servicio for update of x;\n  if p_clave is not null then\n'],
    [E'  m := app.hilo_tomar_madre(',
     format(E'  perform app.revisar_decision(%L, p_pendiente, p_decision_vista);\n  m := app.hilo_tomar_madre(', f.sobre)]],
  'guardado: solo decide la que se vio, si sigue sin decidir (app.revisar_decision)', 'p_decision_vista uuid')
  from (values ('app.fn_decidir_no_candidato(uuid, text, text, text, uuid)', 'no_candidato'),
               ('app.fn_decidir_no_se_pudo(uuid, text, uuid)', 'no_se_pudo')) f (firma, sobre);

drop function pg_temp.con_lo_visto(text, text[], text, text);
