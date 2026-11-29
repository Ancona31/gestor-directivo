-- Decisiones del 29-nov-2026: operaciones del censo que cambian o se agregan. Mismas reglas que
-- 0042 (security definer, search_path fijo, app.exigir_captura, candados estancia → filas hijas)
-- y mismos SQLSTATE.

-- ── Completar ingreso: + Hb posquirúrgica y laboratorios especiales ─────────────
drop function app.fn_completar_ingreso(uuid, numeric, numeric, integer, numeric, numeric, timestamptz, text[], text[]);

-- p_labs_especiales: textos ("Tiempos de coagulación", "Enzimas hepáticas" u otro escrito);
-- cada uno es un pendiente "lab_especial". p_pedir_hb_posquirurgica: el pendiente de control.
create or replace function app.fn_completar_ingreso(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_labs_tomados_en timestamptz default null,
  p_protocolo text[] default '{}',
  p_impedimentos text[] default null,
  p_pedir_hb_posquirurgica boolean default false,
  p_labs_especiales text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_tipos public.tipo_pendiente[];
begin
  if not coalesce(p_protocolo, '{}') <@ array['labs', 'ecg', 'rx_torax'] then
    raise exception 'Protocolo desconocido (labs, ecg, rx_torax)' using errcode = '22023';
  end if;
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is not null then
    perform app.fn_capturar_laboratorios(
      p_estancia => e.id, p_hb => p_hb, p_tp_seg => p_tp_seg, p_plaquetas => p_plaquetas,
      p_glucosa => p_glucosa, p_tsh => p_tsh, p_tomado_en => coalesce(p_labs_tomados_en, e.ingreso_en),
      p_contexto => case when e.via_ingreso = 'posquirurgico' then 'posquirurgico' else 'prequirurgico' end
                      ::public.contexto_laboratorio,
      p_clave_idempotencia => md5('censo:ingreso:labs:' || e.id::text)::uuid);
  end if;
  v_tipos := array(select case t when 'labs' then 'labs_prequirurgicos' else t end::public.tipo_pendiente
                     from unnest(coalesce(p_protocolo, '{}')) t);
  if cardinality(v_tipos) > 0 then
    perform app.censo_cerrar_pendientes(e.id, v_tipos, 'resuelto', 'Ya lo tenía al ingresar');
  end if;
  if p_impedimentos is not null and p_impedimentos is distinct from e.impedimentos then
    update public.estancias set impedimentos = p_impedimentos where id = e.id;
  end if;
  if coalesce(p_pedir_hb_posquirurgica, false) then
    perform app.fn_crear_pendiente(e.id, 'hb_posquirurgica');
  end if;
  perform app.fn_crear_pendiente(e.id, 'lab_especial', l)
     from unnest(coalesce(p_labs_especiales, '{}')) l where length(trim(l)) > 0;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'version', e.version,
                            'semaforo', app.semaforo_prequirurgico(e));
end $$;

-- ── ¿Requiere protocolo prequirúrgico? (cambiar después del ingreso) ────────────
-- Sí: se crean los pendientes de protocolo y vuelve al cálculo del semáforo. No: se cancelan los
-- de protocolo abiertos y queda "En evolución" con motivo "Manejo médico".
create or replace function app.fn_requiere_protocolo(p_estancia uuid, p_requiere boolean)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if p_requiere is null then
    raise exception 'Indica si requiere protocolo' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  if e.requiere_protocolo = p_requiere then
    return e;
  end if;
  if p_requiere then
    update public.estancias
       set requiere_protocolo = true,
           estado = case when estado = 'en_evolucion' then 'recien_ingresado' else estado end,
           estado_manual = case when estado = 'en_evolucion' then false else estado_manual end,
           estado_motivo = case when estado = 'en_evolucion' then null else estado_motivo end
     where id = e.id returning * into e;
    perform app.asegurar_pendientes_regla(e, true);
  else
    perform app.censo_cerrar_pendientes(e.id,
      array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh']::public.tipo_pendiente[],
      'cancelado', 'Sin protocolo prequirúrgico');
    update public.estancias
       set requiere_protocolo = false,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar') then 'en_evolucion' else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar') then true else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar') then 'Manejo médico'
                                else estado_motivo end
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;

-- ── Estado: "En evolución" exige motivo ────────────────────────────────────────
create or replace function app.fn_cambiar_estado(
  p_estancia uuid, p_estado public.estado_estancia, p_motivo text default null, p_version integer default null
) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia, p_version);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_manual boolean;
begin
  if p_estado is null then
    raise exception 'Falta el estado' using errcode = '22023';
  end if;
  if p_estado = 'alta_demorada' and v_motivo is null then
    raise exception 'El alta demorada requiere la causa (p. ej. sin ambulancia, papeleo)' using errcode = '22023';
  end if;
  if p_estado = 'en_evolucion' and v_motivo is null then
    raise exception 'En evolución requiere motivo (p. ej. manejo médico, complicación)' using errcode = '22023';
  end if;
  if p_estado = 'programado' and not exists (
       select from public.cirugias c where c.estancia_id = e.id and c.estado = 'programada') then
    raise exception 'Programado se marca al asignar fecha en el calendario de quirófano' using errcode = '22023';
  end if;
  v_manual := p_estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  e.estado := p_estado;
  e.estado_manual := v_manual;
  update public.estancias
     set estado = app.estado_derivado(e), estado_manual = v_manual,
         estado_motivo = case when v_manual then v_motivo end
   where id = e.id
  returning * into e;
  return e;
end $$;

-- ── Salida del operado: en evolución con motivo; Hb por cirugía mayor o sangrado ─
create or replace function app.fn_salida_operado(
  p_estancia uuid, p_salida public.salida_operado, p_motivo text default null, p_cirugia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  c public.cirugias;
  s public.salidas_operado;
  v_mayor boolean;
  v_sugerir boolean;
begin
  if p_salida is null then
    raise exception 'Falta la salida del operado (alta, prealta o en evolución)' using errcode = '22023';
  end if;
  if p_salida = 'en_evolucion' and v_motivo is null then
    raise exception 'En evolución requiere motivo (p. ej. complicación, se agravó)' using errcode = '22023';
  end if;
  select * into c from public.cirugias x
   where x.estancia_id = e.id and x.estado = 'realizada' and (p_cirugia is null or x.id = p_cirugia)
   order by coalesce(x.salida_quirofano, x.entrada_quirofano, x.cerrada_en, x.solicitada_en) desc
   limit 1;
  if c.id is null then
    raise exception 'No hay una cirugía realizada registrada para este paciente' using errcode = 'P0001';
  end if;
  insert into public.salidas_operado (unidad_id, servicio_id, estancia_id, cirugia_id, salida, motivo, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, c.id, p_salida, v_motivo, app.personal_actual())
  returning * into s;
  update public.estancias
     set estado = case p_salida when 'alta' then 'listo_para_alta' when 'prealta' then 'prealta'
                                else 'en_evolucion' end::public.estado_estancia,
         estado_manual = true,
         estado_motivo = coalesce(v_motivo, case p_salida when 'alta' then 'Alta tras cirugía'
                                                         when 'prealta' then 'Prealta (24 h)' end)
   where id = e.id returning * into e;
  v_mayor := app.cirugia_hb_control(c);
  v_sugerir := (v_mayor or coalesce(c.sangrado_ml > (cfg ->> 'sangrado_sugiere_hb_ml')::numeric, false))
    and not exists (select from public.laboratorios l
                     where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null
                       and l.tomado_en >= coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en));
  return jsonb_build_object('salida_id', s.id, 'cirugia_id', c.id, 'estancia_id', e.id, 'estado', e.estado,
                            'version', e.version, 'prealta_hasta', e.prealta_hasta, 'sugerir_hb', v_sugerir,
                            'cirugia_mayor', v_mayor);
end $$;

-- ── Pendientes: laboratorio especial por texto; decisión al cerrar ─────────────
create or replace function app.fn_crear_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}'
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_desc text := left(nullif(trim(p_descripcion), ''), 300);
  p public.pendientes;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de pendiente' using errcode = '22023';
  end if;
  if p_tipo in ('labs_tomados', 'a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, v_desc, 'manual', coalesce(p_datos, '{}'::jsonb),
          app.personal_actual())
  on conflict do nothing
  returning * into p;
  if p.id is null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = p_tipo and x.estado = 'abierto'
       and (p_tipo not in ('otro', 'lab_especial') or lower(trim(x.descripcion)) = lower(v_desc));
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;

-- Cerrar un pendiente con decisión: hecho (resuelve y encadena), no aplica (cancela) o se
-- resuelve en consulta externa (cierra sin encadenar). Repetir sobre uno cerrado no hace nada.
create or replace function app.fn_decidir_pendiente(
  p_pendiente uuid, p_decision public.decision_pendiente, p_nota text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendientes;
begin
  if p_decision is null then
    raise exception 'Falta la decisión' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' then
    update public.pendientes
       set estado = case p_decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = p_decision,
           cierre_nota = left(coalesce(nullif(trim(p_nota), ''),
                                       case p_decision when 'consulta_externa' then 'Se resuelve en consulta externa' end), 300)
     where id = p.id returning * into p;
    if p_decision = 'hecho' and p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, creado_por)
      values (e.unidad_id, e.servicio_id, e.id, 'labs_tomados', 'cadena', p.id, app.personal_actual())
      on conflict do nothing;
    end if;
    if p_decision = 'no_aplica' and p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
      update public.estancias
         set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
       where id = e.id;
    end if;
    perform app.recalcular_estado(e.id);
  end if;
  if p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
    select * into s from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'labs_tomados' and x.estado = 'abierto';
  end if;
  return jsonb_build_object('pendiente', to_jsonb(p),
                            'siguiente', case when s.id is not null then to_jsonb(s) end);
end $$;

-- Resolver y cancelar (0042) quedan como atajos de la decisión.
create or replace function app.fn_resolver_pendiente(p_pendiente uuid, p_nota text default null)
returns jsonb
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.fn_decidir_pendiente(p_pendiente, 'hecho', p_nota)
$$;

create or replace function app.fn_cancelar_pendiente(p_pendiente uuid, p_motivo text default null)
returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p public.pendientes;
begin
  p := jsonb_populate_record(null::public.pendientes,
         app.fn_decidir_pendiente(p_pendiente, 'no_aplica', p_motivo) -> 'pendiente');
  return p;
end $$;

-- ── Actualización diaria de un toque ───────────────────────────────────────────
drop function app.fn_actualizacion_diaria(uuid, text, uuid);

-- Para el paciente a cargo de otro servicio (obligatoria cada día) o cualquiera en evolución.
--   sigue_igual / mejoro / empeoro: solo se anota;
--   puede_irse: pasa a listo para alta (y, si estaba a cargo de otro servicio, ese pendiente se
--     resuelve);
--   regresa_ortopedia (solo a cargo de otro servicio): resuelve ese pendiente; sigue en evolución.
create or replace function app.fn_actualizacion_diaria(
  p_estancia uuid, p_valor public.valor_actualizacion, p_nota text default null,
  p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nota text := left(nullif(trim(p_nota), ''), 1000);
  p public.pendientes;
  a public.pendiente_actualizaciones;
begin
  if p_valor is null then
    raise exception 'Indica cómo sigue el paciente' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into a from public.pendiente_actualizaciones where clave_idempotencia = p_clave_idempotencia;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto' for update;
  if p.id is null and e.estado <> 'en_evolucion' then
    raise exception 'La actualización diaria es para pacientes en evolución o a cargo de otro servicio'
      using errcode = 'P0001';
  end if;
  if p_valor = 'regresa_ortopedia' and p.id is null then
    raise exception 'Solo regresa a Ortopedia quien está a cargo de otro servicio' using errcode = '22023';
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia, creado_por)
  values (e.unidad_id, e.servicio_id, p.id, e.id, app.fecha_bitacora(now()), p_valor, v_nota,
          p_clave_idempotencia, app.personal_actual())
  returning * into a;
  if p_valor in ('regresa_ortopedia', 'puede_irse') and p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = case p_valor when 'puede_irse' then 'Ya puede irse' else 'Regresa a Ortopedia' end
     where id = p.id;
  end if;
  if p_valor = 'puede_irse' then
    update public.estancias
       set estado = 'listo_para_alta', estado_manual = true, estado_motivo = 'Ya puede irse (actualización diaria)'
     where id = e.id returning * into e;
  elsif p_valor = 'regresa_ortopedia' then
    update public.estancias set estado_motivo = 'Regresó a Ortopedia'
     where id = e.id and estado = 'en_evolucion' returning * into e;
    select * into e from public.estancias where id = p_estancia;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', false);
end $$;

-- ── Egreso con medio y decisión sobre los pendientes ───────────────────────────
-- p_medio: obligatorio salvo defunción (no aplica). Con ambulancia que no está lista
-- (p_ambulancia 'solicitada' o 'no_solicitada'), NO egresa: pasa a alta demorada "Sin
-- ambulancia" (y si no se ha pedido, pendiente "Solicitar ambulancia").
-- p_pendientes: 'resueltos' (todos hechos), 'no_aplican' (todos cancelados), 'uno_por_uno'
-- (p_decisiones = [{pendiente_id, decision}]) o nulo (quedan abiertos). Nunca bloquea.
-- Repetir sobre una estancia ya egresada con el mismo tipo devuelve egresado sin hacer nada.
create or replace function app.fn_egresar_censo(
  p_estancia uuid,
  p_tipo public.tipo_egreso,
  p_medio public.medio_egreso default null,
  p_ambulancia text default null,
  p_pendientes text default null,
  p_decisiones jsonb default '[]'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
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
  if p_medio is not null then
    update public.estancias set egreso_medio = p_medio where id = e.id;
  end if;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'pendientes_cerrados', n);
end $$;

-- ── Preparación prequirúrgica ──────────────────────────────────────────────────
-- Fecha de la cirugía programada (la fija el jefe al programar; mientras no exista la
-- programación del equipo B, aquí). Cambiar la fecha borra las tareas ya marcadas. La estancia
-- pasa a "Programado" si estaba en el flujo prequirúrgico.
create or replace function app.fn_preparar_cirugia(p_cirugia uuid, p_fecha date)
returns public.cirugia_preparacion
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  c public.cirugias;
  e public.estancias;
  r public.cirugia_preparacion;
begin
  if not app.es_jefe() then
    raise exception 'La fecha de la cirugía la asigna el jefe' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha < app.fecha_merida(now()) then
    raise exception 'Fecha de cirugía inválida' using errcode = '22023';
  end if;
  select * into c from public.cirugias where id = p_cirugia and servicio_id = v_servicio;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'programada' or c.estancia_id is null then
    raise exception 'Solo una cirugía programada de un paciente internado' using errcode = 'P0001';
  end if;
  e := app.censo_tomar_estancia(c.estancia_id);
  insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
  values (c.unidad_id, c.servicio_id, c.id, e.id, p_fecha)
  on conflict (cirugia_id) do nothing
  returning * into r;
  if r.id is null then
    update public.cirugia_preparacion
       set fecha_cirugia = p_fecha, ayuno_en = null, ayuno_por = null, indicaciones_en = null, indicaciones_por = null,
           suspender_anticoagulante_en = null, suspender_anticoagulante_por = null,
           antibiotico_en = null, antibiotico_por = null
     where cirugia_id = c.id and fecha_cirugia <> p_fecha;
    select * into r from public.cirugia_preparacion where cirugia_id = c.id;
  end if;
  if e.estado in ('recien_ingresado', 'listo_para_programar') then
    update public.estancias set estado = 'programado', estado_manual = false, estado_motivo = null where id = e.id;
  end if;
  return r;
end $$;

-- Marcar (o desmarcar) una tarea del día previo. Suspender anticoagulante solo si lo toma.
create or replace function app.fn_marcar_preparacion(
  p_cirugia uuid, p_tarea public.tarea_preparacion, p_hecho boolean default true
) returns public.cirugia_preparacion
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  r public.cirugia_preparacion;
  e public.estancias;
  v_en timestamptz := case when coalesce(p_hecho, true) then now() end;
  v_por uuid := case when coalesce(p_hecho, true) then app.personal_actual() end;
begin
  select * into r from public.cirugia_preparacion where cirugia_id = p_cirugia and servicio_id = v_servicio;
  if r.id is null then
    raise exception 'La cirugía no tiene fecha de preparación' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(r.estancia_id);
  if p_tarea = 'suspender_anticoagulante' and not e.anticoagulante then
    raise exception 'El paciente no toma anticoagulante' using errcode = '22023';
  end if;
  update public.cirugia_preparacion
     set ayuno_en = case when p_tarea = 'ayuno' then v_en else ayuno_en end,
         ayuno_por = case when p_tarea = 'ayuno' then v_por else ayuno_por end,
         indicaciones_en = case when p_tarea = 'indicaciones' then v_en else indicaciones_en end,
         indicaciones_por = case when p_tarea = 'indicaciones' then v_por else indicaciones_por end,
         suspender_anticoagulante_en = case when p_tarea = 'suspender_anticoagulante' then v_en
                                            else suspender_anticoagulante_en end,
         suspender_anticoagulante_por = case when p_tarea = 'suspender_anticoagulante' then v_por
                                             else suspender_anticoagulante_por end,
         antibiotico_en = case when p_tarea = 'antibiotico' then v_en else antibiotico_en end,
         antibiotico_por = case when p_tarea = 'antibiotico' then v_por else antibiotico_por end
   where id = r.id
     and (case p_tarea when 'ayuno' then ayuno_en when 'indicaciones' then indicaciones_en
                       when 'suspender_anticoagulante' then suspender_anticoagulante_en else antibiotico_en end
          is null) = coalesce(p_hecho, true)
  returning * into r;
  if r.id is null then
    select * into r from public.cirugia_preparacion where cirugia_id = p_cirugia;
  end if;
  return r;
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.fn_completar_ingreso(uuid, numeric, numeric, integer, numeric, numeric,
  timestamptz, text[], text[], boolean, text[]) to authenticated;
grant execute on function app.fn_requiere_protocolo(uuid, boolean) to authenticated;
grant execute on function app.fn_decidir_pendiente(uuid, public.decision_pendiente, text) to authenticated;
grant execute on function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid) to authenticated;
grant execute on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb)
  to authenticated;
grant execute on function app.fn_preparar_cirugia(uuid, date) to authenticated;
grant execute on function app.fn_marcar_preparacion(uuid, public.tarea_preparacion, boolean) to authenticated;
