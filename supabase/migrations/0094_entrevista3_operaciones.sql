-- Entrevista 3 con Ángel (docs/decisiones/2026-11-30-entrevista-3.md), reglas y operaciones:
--
--  · app.cirugia_hb_control: la marca del médico (cirugias.mayor_medico) manda sobre la regla.
--  · app.fn_marcar_cirugia_mayor: Sí/No de la cirugía mayor al capturar el posquirúrgico.
--  · app.fn_egresar_censo: igual que 0047 más p_destino (unidad de destino del traslado).
--  · app.fn_envio_tercer_nivel: igual que 0042 más p_destino (unidad que lo recibe).
--  · app.fn_configurar_unidades_destino: la lista que teclea el jefe (Jefatura › Servicio).
--  · app.fn_registrar_entrega_guardia: quién entrega y a quién, al cerrar la entrega.
--  · app.puede_anular_ingreso: ¿quien mira puede anular este ingreso? (quien lo hizo o el jefe).
--    app.fn_anular_ingreso (igual que 0074) usa la misma regla, un poco más estricta en la
--    computadora compartida del piso: ahí cuenta la persona que ingresó, no el dispositivo.
-- Mismas reglas de 0042: security definer, search_path fijo, app.exigir_captura, candados.

-- Texto libre de una unidad de destino: espacios normalizados, hasta 120 caracteres; vacío = nulo.
create or replace function app.texto_destino(t text) returns text
language sql immutable parallel safe as $$
  select left(nullif(regexp_replace(trim(t), '\s+', ' ', 'g'), ''), 120)
$$;

-- ── Cirugía mayor ──────────────────────────────────────────────────────────────
-- Por la marca del médico si la hay; si no, por el procedimiento (cat_procedimientos.hb_control)
-- o por el diagnóstico (lista hb_control_cie10 de la configuración del servicio), como en 0046.
create or replace function app.cirugia_hb_control(c public.cirugias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    c.mayor_medico,
    coalesce((select p.hb_control from public.cat_procedimientos p
               where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id)), false)
      or app.cie10_en_lista(coalesce(c.diagnostico_cie10,
                                     (select e.diagnostico_cie10 from public.estancias e where e.id = c.estancia_id)),
                            app.config_censo(c.servicio_id) -> 'hb_control_cie10'))
$$;

-- Sí/No del médico. Solo sobre una cirugía realizada del servicio; repetir con el mismo valor no
-- hace nada. Devuelve la cirugía.
create or replace function app.fn_marcar_cirugia_mayor(p_cirugia uuid, p_mayor boolean)
returns public.cirugias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  c public.cirugias;
begin
  if p_mayor is null then
    raise exception 'Indica si fue cirugía mayor (sí o no)' using errcode = '22023';
  end if;
  select * into c from public.cirugias where id = p_cirugia and servicio_id = v_servicio for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'realizada' then
    raise exception 'Solo se marca una cirugía ya realizada' using errcode = 'P0001';
  end if;
  if c.mayor_medico is distinct from p_mayor then
    update public.cirugias
       set mayor_medico = p_mayor, mayor_marcada_por = app.personal_actual(), mayor_marcada_en = now()
     where id = c.id returning * into c;
  end if;
  return c;
end $$;

-- ── Egreso con destino del traslado ────────────────────────────────────────────
drop function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb);

-- Igual que 0047. p_destino: unidad de destino, solo en traslado (de la lista del jefe o escrita);
-- opcional: no bloquea el egreso.
create or replace function app.fn_egresar_censo(
  p_estancia uuid,
  p_tipo public.tipo_egreso,
  p_medio public.medio_egreso default null,
  p_ambulancia text default null,
  p_pendientes text default null,
  p_decisiones jsonb default '[]',
  p_destino text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
  v_destino text := app.texto_destino(p_destino);
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null and e.egreso_tipo = p_tipo then
    return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', true, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;
  if p_tipo = 'defuncion' and p_medio is not null then
    raise exception 'El medio de egreso no aplica en defunción' using errcode = '22023';
  end if;
  if p_tipo <> 'defuncion' and p_medio is null then
    raise exception 'Indica el medio de egreso (por sus medios o ambulancia)' using errcode = '22023';
  end if;
  if v_destino is not null and p_tipo <> 'traslado' then
    raise exception 'La unidad de destino solo aplica al traslado' using errcode = '22023';
  end if;
  if v_ambulancia not in ('disponible', 'solicitada', 'no_solicitada') then
    raise exception 'Ambulancia: disponible, solicitada o no_solicitada' using errcode = '22023';
  end if;
  if p_pendientes is not null and p_pendientes not in ('resueltos', 'no_aplican', 'uno_por_uno') then
    raise exception 'Pendientes: resueltos, no_aplican o uno_por_uno' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    if v_ambulancia = 'no_solicitada' then
      perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
    end if;
    if e.estado <> 'alta_demorada' then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id returning * into e;
    end if;
    return jsonb_build_object('estancia_id', e.id, 'egresado', false, 'repetido', false, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;

  if p_medio = 'ambulancia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ambulancia disponible al egreso'
     where estancia_id = e.id and tipo = 'solicitar_ambulancia' and estado = 'abierto';
  end if;
  if p_pendientes in ('resueltos', 'no_aplican') then
    update public.pendientes
       set estado = case p_pendientes when 'resueltos' then 'resuelto' else 'cancelado' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = case p_pendientes when 'resueltos' then 'hecho' else 'no_aplica' end::public.decision_pendiente,
           cierre_nota = 'Al egreso: ' || case p_pendientes when 'resueltos' then 'ya se resolvieron' else 'ya no aplican' end
     where estancia_id = e.id and estado = 'abierto';
    get diagnostics n = row_count;
  elsif p_pendientes = 'uno_por_uno' then
    if jsonb_typeof(coalesce(p_decisiones, '[]'::jsonb)) <> 'array' then
      raise exception 'Decisiones inválidas' using errcode = '22023';
    end if;
    for d in select (x ->> 'pendiente_id')::uuid as id, (x ->> 'decision')::public.decision_pendiente as decision
               from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) x loop
      update public.pendientes
         set estado = case d.decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
             cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = d.decision,
             cierre_nota = 'Al egreso: ' || case d.decision when 'hecho' then 'hecho' when 'no_aplica' then 'ya no aplica'
                                                            else 'se resuelve en consulta externa' end
       where id = d.id and estancia_id = e.id and estado = 'abierto';
      n := n + (case when found then 1 else 0 end);
    end loop;
  end if;

  perform app.fn_egresar(e.id, p_tipo);
  if p_medio is not null or v_destino is not null then
    update public.estancias set egreso_medio = p_medio, egreso_destino = v_destino where id = e.id;
  end if;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $$;

-- ── Envío a tercer nivel con unidad de destino ─────────────────────────────────
drop function app.fn_envio_tercer_nivel(uuid, boolean, timestamptz, text);

-- Igual que 0042 más p_destino (la unidad que lo recibe; se conserva la anterior si no se manda).
create or replace function app.fn_envio_tercer_nivel(
  p_estancia uuid, p_enviar boolean default true, p_fecha timestamptz default null, p_folio text default null,
  p_destino text default null
) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_datos jsonb;
begin
  if coalesce(p_enviar, true) then
    update public.estancias
       set envio_tercer_nivel = true,
           envio_tercer_nivel_en = coalesce(p_fecha, envio_tercer_nivel_en),
           envio_tercer_nivel_folio = coalesce(left(nullif(trim(p_folio), ''), 60), envio_tercer_nivel_folio),
           envio_tercer_nivel_destino = coalesce(app.texto_destino(p_destino), envio_tercer_nivel_destino)
     where id = e.id returning * into e;
    v_datos := jsonb_strip_nulls(jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio,
                                                    'destino', e.envio_tercer_nivel_destino));
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, 'envio_tercer_nivel', 'manual', v_datos, app.personal_actual())
    on conflict do nothing;
    update public.pendientes set datos = v_datos
     where estancia_id = e.id and tipo = 'envio_tercer_nivel' and estado = 'abierto' and datos is distinct from v_datos;
  else
    perform app.censo_cerrar_pendientes(e.id, array['envio_tercer_nivel']::public.tipo_pendiente[], 'cancelado',
                                        'Envío cancelado');
    update public.estancias
       set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null,
           envio_tercer_nivel_destino = null
     where id = e.id returning * into e;
  end if;
  return e;
end $$;

-- ── Lista de unidades de destino (Jefatura › Servicio) ─────────────────────────
-- Reemplaza la lista completa: sin vacíos ni repetidos (sin distinguir mayúsculas), en el orden
-- dado, hasta 40 de hasta 120 caracteres. Queda en el historial de la configuración. Devuelve la
-- lista vigente.
create or replace function app.fn_configurar_unidades_destino(p_unidades text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_lista jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia la lista de unidades de destino' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(u.t order by u.orden), '[]'::jsonb) into v_lista
    from (select distinct on (lower(x.t)) x.t, x.orden
            from (select app.texto_destino(t) as t, o as orden
                    from unnest(coalesce(p_unidades, '{}')) with ordinality as a (t, o)) x
           where x.t is not null
           order by lower(x.t), x.orden) u;
  if jsonb_array_length(v_lista) > 40 then
    raise exception 'Hasta 40 unidades de destino' using errcode = '22023';
  end if;
  if exists (select from jsonb_array_elements_text(v_lista) t where t ~ '[[:cntrl:]]') then
    raise exception 'Nombre de unidad inválido' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,unidades_destino}', v_lista)
   where servicio_id = v_servicio
     and app.config_censo(v_servicio) -> 'unidades_destino' is distinct from v_lista;
  return app.config_censo(v_servicio) -> 'unidades_destino';
end $$;

-- ── Entrega de guardia ─────────────────────────────────────────────────────────
-- Al cerrar la entrega: quien entrega (persona declarada o jefe) elige a quien recibe de la
-- lista del personal activo del servicio. Guarda la guardia (07:00 a 07:00), cuántos pacientes
-- y el conteo por sección que se entregó. Idempotente por clave.
create or replace function app.fn_registrar_entrega_guardia(
  p_recibe uuid, p_clave_idempotencia uuid, p_pacientes integer default 0, p_secciones jsonb default '{}'
) returns public.entregas_guardia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la entrega' using errcode = '22023';
  end if;
  select * into r from public.entregas_guardia where clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    if r.servicio_id <> v_servicio then
      raise exception 'Clave de entrega inválida' using errcode = '22023';
    end if;
    return r;
  end if;
  if p_recibe is null or not exists (
       select from public.personal p where p.id = p_recibe and p.servicio_id = v_servicio and p.activo) then
    raise exception 'Quien recibe debe ser alguien activo del personal del servicio' using errcode = '22023';
  end if;
  if p_recibe = v_yo then
    raise exception 'Elige a quien recibe la guardia, no a ti' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_secciones, '{}'::jsonb)) <> 'object' then
    raise exception 'Secciones inválidas' using errcode = '22023';
  end if;
  insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                       entrega_sesion, recibe_id, pacientes, secciones)
  select s.unidad_id, s.id, p_clave_idempotencia, app.guardia_desde(), v_yo, auth.uid(), p_recibe,
         greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb)
    from public.servicios s where s.id = v_servicio
  on conflict (clave_idempotencia) do nothing
  returning * into r;
  if r.id is null then
    select * into r from public.entregas_guardia where clave_idempotencia = p_clave_idempotencia;
  end if;
  return r;
end $$;

-- ── ¿Quien mira puede anular este ingreso? ─────────────────────────────────────
-- El jefe, o quien lo ingresó. Si se sabe quién (ingresado_por), solo esa persona: en la
-- computadora compartida del piso el dispositivo es el mismo para todos, así que la sesión no
-- basta. Solo sin persona registrada vale el mismo dispositivo (como en 0074). El plazo lo dice
-- anulable_hasta. Es la regla de la pantalla y la de app.fn_anular_ingreso.
create or replace function app.puede_anular_ingreso(e public.estancias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.es_jefe(), false)
      or case when e.ingresado_por is not null then e.ingresado_por = app.personal_actual()
              else e.ingresado_sesion is not null and e.ingresado_sesion = auth.uid() end
$$;

-- Igual que 0074, con la regla de arriba.
create or replace function app.fn_anular_ingreso(p_estancia uuid, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  r public.rol_tratante;
  v_min integer;
  v_devuelto boolean := false;
  n integer;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'anulado' then
    return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', true, 'rol_devuelto', false);
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if not coalesce(app.puede_anular_ingreso(e), false) then
    raise exception 'Solo quien hizo el ingreso (o el jefe) puede anularlo' using errcode = '42501';
  end if;
  v_min := coalesce((app.config_censo(v_servicio) ->> 'anular_ingreso_min')::integer, 15);
  if now() > e.creado_en + make_interval(mins => v_min) then
    raise exception 'Ya pasaron % minutos del ingreso; el jefe puede retirarlo por error', v_min
      using errcode = 'P0001';
  end if;

  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado'
   where estancia_id = e.id and estado = 'abierto';
  get diagnostics n = row_count;

  if e.rol_consumido_orden is not null then
    select * into r from public.rol_tratante where servicio_id = v_servicio for update;
    if r.ultimo_personal_id = e.medico_tratante_id and r.ultimo_orden = e.rol_consumido_orden then
      update public.rol_tratante
         set ultimo_orden = e.rol_previo_orden, ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()
       where servicio_id = v_servicio;
      v_devuelto := true;
    end if;
  end if;

  update public.cirugias set estancia_id = null where estancia_id = e.id and origen <> 'piso';

  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'anulado',
         invalidada_motivo = left(nullif(trim(p_motivo), ''), 300), invalidada_por = app.personal_actual()
   where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', false, 'rol_devuelto', v_devuelto,
                            'pendientes_cancelados', n);
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
revoke all on function app.texto_destino(text) from public;
revoke all on function app.fn_marcar_cirugia_mayor(uuid, boolean) from public;
revoke all on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text)
  from public;
revoke all on function app.fn_envio_tercer_nivel(uuid, boolean, timestamptz, text, text) from public;
revoke all on function app.fn_configurar_unidades_destino(text[]) from public;
revoke all on function app.fn_registrar_entrega_guardia(uuid, uuid, integer, jsonb) from public;
revoke all on function app.puede_anular_ingreso(public.estancias) from public;
grant execute on function app.fn_marcar_cirugia_mayor(uuid, boolean) to authenticated;
grant execute on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text)
  to authenticated;
grant execute on function app.fn_envio_tercer_nivel(uuid, boolean, timestamptz, text, text) to authenticated;
grant execute on function app.fn_configurar_unidades_destino(text[]) to authenticated;
grant execute on function app.fn_registrar_entrega_guardia(uuid, uuid, integer, jsonb) to authenticated;
grant execute on function app.puede_anular_ingreso(public.estancias) to authenticated;
