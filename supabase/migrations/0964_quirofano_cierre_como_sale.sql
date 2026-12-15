-- 0964 · Quirófano (QZ, el jefe al probar en staging, 15-dic): «¿Cómo sale?» dentro del cierre.
-- «Después de cerrar la cirugía, en Piso sigue saliendo la opción de marcar salida del operado…
-- Este flujo debe estar dentro del formulario de completar cirugía, no en el piso. Eso lo decide el
-- médico que lo operó… sería doble trabajo». Ninguna migración anterior se edita; las dos funciones
-- se vuelven a crear completas (cuerpo de 0941 más lo marcado «0964»).
--
-- · Solo el paciente INTERNADO (la cirugía tiene estancia viva) responde «¿Cómo sale?»: alta, prealta
--   o en evolución; en evolución, por qué: complicación, se agravó, a cargo de otro servicio, traslado
--   a otra unidad (las de Piso) o «Por petición del médico de base» con su razón escrita (nueva).
--   app.fn_cerrar_cirugia lo exige y lo guarda con la MISMA función de Piso que cumple ese pendiente:
--   app.fn_salida_operado (0047), sin tocarla. Su motivo es texto libre (≤ 300): se guardan los textos
--   que Piso ya usa («Complicación posquirúrgica», «Se agravó», «A cargo de otro servicio», «Espera de
--   traslado a otra unidad») y «Por petición del médico de base: <razón>». Con eso Piso ya no pide
--   «Marcar salida del operado» (lee public.salidas_operado de la cirugía) y el paciente queda en
--   listo para alta, prealta o en evolución con su motivo, como si lo hubiera marcado en Piso.
--   Lo que el embudo de Piso hace además en algunos motivos (qué complicación si no se escribió,
--   marcar grave, pasar a otro servicio, fecha y folio del traslado) se sigue haciendo en Piso.
-- · app.cierre_de_cirugia dice si el paciente está internado (`internado`) y, ya cerrada, cómo salió.
--
-- Varias unidades: igual que 0941; el servicio y la unidad salen de la sesión en la primera línea y
-- la estancia se busca dentro del servicio (fn_salida_operado vuelve a exigir la sesión de captura).

-- ── Lo que necesita el formulario ──────────────────────────────────────────────────────────────
create or replace function app.cierre_de_cirugia(p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  pa public.pacientes;
  m public.solicitudes_material;
  s public.cirugia_suspensiones;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_tope timestamptz;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  p := app.programacion_viva_de(c);
  if p.id is null and c.estado in ('suspendida', 'cancelada') then
    select x.* into p from public.programaciones_quirofano x
     where x.cirugia_id = c.id and x.servicio_id = v_servicio
     order by x.liberada_en desc nulls first, x.inicio desc limit 1;
  end if;
  select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = v_servicio;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null
   order by x.registrada_en desc limit 1;
  v_tope := app.cirugia_tope_cierre(c);
  return jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'estado', c.estado,
    'origen', case when c.estancia_id is not null and c.origen <> 'urgencia' then 'piso' else c.origen::text end,
    'zona', app.zona_horaria_unidad(v_unidad), 'hoy', v_hoy, 'ahora', now(),
    'paciente', pa.nombre_completo,
    'edad', app.quirofano_edad(pa.id, coalesce(p.fecha, v_hoy), e.edad_al_ingreso),
    'cama', e.cama,
    -- 0964: internado (estancia viva): el cierre pregunta «¿Cómo sale?».
    'internado', e.id is not null and e.egreso_en is null and e.invalidada_en is null,
    'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
    'fecha', p.fecha, 'inicio', p.inicio, 'fin', p.fin,
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    -- Precarga de «cirugía mayor»: la marca del médico o la regla de Piso (procedimiento o diagnóstico).
    'mayor', app.cirugia_hb_control(c),
    -- Lo que se pidió (hasta la etapa 5 es un solo renglón con el nombre del sistema).
    'material', case when m.id is not null then jsonb_build_array(jsonb_build_object(
                  'clave', null, 'descripcion', m.nombre, 'cantidad', 1, 'estado', m.estado)) else '[]'::jsonb end,
    -- Se cierra o se registra hoy o después de su día; suspender o cancelar, cuando sea.
    'cerrable', app.cirugia_abierta(c) and (p.id is null or p.fecha <= v_hoy),
    'suspendible', app.cirugia_abierta(c),
    'sin_cierre', app.cirugia_abierta(c) and v_tope is not null and v_tope < now(),
    'tope', v_tope,
    'cierre', case when c.estado = 'realizada' then jsonb_build_object(
                'fue_la_planeada', c.fue_la_planeada,
                'procedimiento_realizado', coalesce(c.procedimiento_realizado_texto,
                  (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_realizado_cie9)),
                'procedimiento_realizado_cie9', c.procedimiento_realizado_cie9,
                'complicaciones', c.complicaciones, 'complicaciones_texto', c.complicaciones_texto,
                'sangrado_ml', c.sangrado_ml, 'entrada', c.entrada_quirofano, 'salida', c.salida_quirofano,
                'herida', c.herida, 'mayor', c.mayor_medico, 'via', c.cerrada_via, 'tardio', coalesce(c.cierre_tardio, false),
                'en', c.cerrada_en,
                'por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
                -- 0964: cómo salió (la última salida del operado de esta cirugía, de Piso o del cierre).
                'sale', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo)
                             from public.salidas_operado so
                            where so.cirugia_id = c.id and so.servicio_id = v_servicio
                            order by so.secuencia desc limit 1),
                'material', (select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'descripcion', u.descripcion,
                                                                          'cantidad', u.cantidad) order by u.creado_en, u.id), '[]')
                               from public.cirugia_material_usado u
                              where u.servicio_id = v_servicio and u.cirugia_id = c.id and u.anulado_en is null)) end,
    'suspension', case when s.id is not null then jsonb_build_object(
                    'id', s.id, 'tipo', s.tipo, 'grupo', s.grupo, 'causa', s.causa,
                    'causa_texto', app.causa_con_grupo(s.causa), 'detalle', s.detalle, 'que_falta', s.que_falta,
                    'en', s.registrada_en, 'via', s.via, 'resuelta', s.resuelta_en is not null,
                    'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por)) end);
end $$;
revoke all on function app.cierre_de_cirugia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cierre_de_cirugia(uuid) to authenticated;

-- ── Cerrar ─────────────────────────────────────────────────────────────────────────────────────
-- p_datos: {fue_la_planeada, procedimiento_cie9?, procedimiento_texto?, complicaciones,
-- complicaciones_texto?, sangrado_ml, entrada, salida, cirujano_id?, mayor, herida,
-- material: [{clave?, descripcion, cantidad, de_solicitud}],
-- 0964 (solo internado): sale: 'alta' | 'prealta' | 'en_evolucion', razon? ('complicacion' | 'se_agravo' |
-- 'otro_servicio' | 'traslado' | 'peticion_base'), razon_texto? (obligatorio en 'peticion_base')}.
-- p_via: 'qr' | 'mano'.
create or replace function app.fn_cerrar_cirugia(p_cirugia uuid, p_datos jsonb, p_via text default 'mano',
                                                 p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_planeada boolean;
  v_cie9 text;
  v_texto text;
  v_comp boolean;
  v_comp_texto text;
  v_sangrado integer;
  v_entrada timestamptz;
  v_salida timestamptz;
  v_cirujano uuid;
  v_mayor boolean;
  v_herida public.tipo_herida;
  v_tope timestamptz;
  v_tardio boolean;
  v_mat jsonb;
  r jsonb;
  n integer := 0;
  v_hb boolean := false;
  v_rx boolean;
  -- 0964: cómo sale el internado.
  v_sale public.salida_operado;
  v_razon text;
  v_razon_texto text;
  v_motivo_salida text;
begin
  if p_clave is not null then
    select * into c from public.cirugias x where x.servicio_id = v_servicio and x.cierre_clave = p_clave;
    if c.id is not null then
      return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', true,
                                'tardio', coalesce(c.cierre_tardio, false));
    end if;
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía de cierre no válida' using errcode = '22023';
  end if;
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos del cierre no válidos' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  p := app.programacion_viva_de(c);
  if p.id is not null and p.fecha > app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Todavía no es el día de esta cirugía' using errcode = 'P0001', hint = 'futura';
  end if;

  -- ¿Fue la planeada? Si no, cuál se hizo (buscador CIE-9).
  if jsonb_typeof(d -> 'fue_la_planeada') <> 'boolean' then
    raise exception 'Falta decir si fue la cirugía planeada' using errcode = '22023', hint = 'planeada';
  end if;
  v_planeada := (d ->> 'fue_la_planeada')::boolean;
  if not v_planeada then
    v_cie9 := nullif(btrim(coalesce(d ->> 'procedimiento_cie9', '')), '');
    v_texto := left(nullif(btrim(coalesce(d ->> 'procedimiento_texto', '')), ''), 300);
    if v_cie9 is not null and not exists (select from public.cat_cie9 x where x.codigo = v_cie9) then
      raise exception 'Esa clave CIE-9 no está en el catálogo' using errcode = '22023', hint = 'planeada';
    end if;
    if v_cie9 is null and v_texto is null then
      raise exception 'Falta buscar la cirugía que se hizo' using errcode = '22023', hint = 'planeada';
    end if;
    v_texto := coalesce(v_texto, (select x.descripcion from public.cat_cie9 x where x.codigo = v_cie9));
  end if;
  -- Complicaciones.
  if jsonb_typeof(d -> 'complicaciones') <> 'boolean' then
    raise exception 'Falta decir si hubo complicaciones' using errcode = '22023', hint = 'complicaciones';
  end if;
  v_comp := (d ->> 'complicaciones')::boolean;
  v_comp_texto := left(nullif(btrim(coalesce(d ->> 'complicaciones_texto', '')), ''), 300);
  if v_comp and v_comp_texto is null then
    raise exception 'Escribe cuál complicación' using errcode = '22023', hint = 'complicaciones';
  end if;
  if not v_comp then
    v_comp_texto := null;
  end if;
  -- Sangrado.
  if jsonb_typeof(d -> 'sangrado_ml') <> 'number' or (d ->> 'sangrado_ml')::numeric <> floor((d ->> 'sangrado_ml')::numeric)
     or (d ->> 'sangrado_ml')::numeric not between 0 and 20000 then
    raise exception 'Falta el sangrado (en mililitros)' using errcode = '22023', hint = 'sangrado';
  end if;
  v_sangrado := (d ->> 'sangrado_ml')::integer;
  -- Horas reales de entrada y salida (nunca se inventan).
  begin
    v_entrada := (d ->> 'entrada')::timestamptz;
    v_salida := (d ->> 'salida')::timestamptz;
  exception when others then
    raise exception 'Revisa las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end;
  if v_entrada is null or v_salida is null then
    raise exception 'Faltan las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida <= v_entrada then
    raise exception 'La salida debe ser después de la entrada' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida - v_entrada > interval '16 hours' then
    raise exception 'Revisa las horas: más de 16 horas en quirófano' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida > now() + interval '10 minutes' then
    raise exception 'La salida todavía no llega: revisa la hora' using errcode = '22023', hint = 'horas';
  end if;
  -- Quién operó (del servicio; de fábrica, el programado).
  v_cirujano := coalesce(nullif(d ->> 'cirujano_id', '')::uuid, c.cirujano_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- Cirugía mayor.
  if jsonb_typeof(d -> 'mayor') <> 'boolean' then
    raise exception 'Falta decir si fue cirugía mayor' using errcode = '22023', hint = 'mayor';
  end if;
  v_mayor := (d ->> 'mayor')::boolean;
  -- Tipo de herida: SIEMPRE lo elige el médico (Ángel, 10-dic: nunca precargado).
  if coalesce(d ->> 'herida', '') not in ('limpia', 'limpia_contaminada', 'contaminada', 'sucia_infectada') then
    raise exception 'Falta elegir el tipo de herida' using errcode = '22023', hint = 'herida';
  end if;
  v_herida := (d ->> 'herida')::public.tipo_herida;
  -- Material usado: con material pedido, al menos un renglón palomeado.
  v_mat := coalesce(d -> 'material', '[]'::jsonb);
  if jsonb_typeof(v_mat) <> 'array' or jsonb_array_length(v_mat) > 60 then
    raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
  end if;
  for r in select x from jsonb_array_elements(v_mat) x loop
    if jsonb_typeof(r) <> 'object' or length(btrim(coalesce(r ->> 'descripcion', ''))) not between 1 and 200
       or jsonb_typeof(r -> 'cantidad') <> 'number' or (r ->> 'cantidad')::numeric not between 0.01 and 999
       or length(coalesce(r ->> 'clave', '')) > 40 then
      raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
    end if;
  end loop;
  if jsonb_array_length(v_mat) = 0 and exists (select from public.solicitudes_material x
                                                where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                                  and x.anulada_en is null) then
    raise exception 'Falta palomear el material usado' using errcode = '22023', hint = 'material';
  end if;
  -- 0964: el internado (estancia viva del servicio) sale de quirófano con su salida del operado.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null then
    if coalesce(d ->> 'sale', '') not in ('alta', 'prealta', 'en_evolucion') then
      raise exception 'Falta decir cómo sale: alta, prealta o en evolución' using errcode = '22023', hint = 'sale';
    end if;
    v_sale := (d ->> 'sale')::public.salida_operado;
    if v_sale = 'en_evolucion' then
      v_razon := d ->> 'razon';
      v_razon_texto := left(nullif(btrim(coalesce(d ->> 'razon_texto', '')), ''), 250);
      v_motivo_salida := case v_razon
        -- Los textos que Piso ya guarda (flujo-salidas.ts, MOTIVOS_SALIDA_EVOLUCION).
        when 'complicacion' then 'Complicación posquirúrgica'
                                 || coalesce(': ' || case when v_comp then v_comp_texto end, '')
        when 'se_agravo' then 'Se agravó'
        when 'otro_servicio' then 'A cargo de otro servicio'
        when 'traslado' then 'Espera de traslado a otra unidad'
        when 'peticion_base' then 'Por petición del médico de base: ' || v_razon_texto
      end;
      if v_razon is null or v_razon not in ('complicacion', 'se_agravo', 'otro_servicio', 'traslado', 'peticion_base') then
        raise exception 'Falta decir por qué sigue en evolución' using errcode = '22023', hint = 'razon';
      end if;
      if v_razon = 'peticion_base' and v_razon_texto is null then
        raise exception 'Escribe la razón del médico de base' using errcode = '22023', hint = 'razon';
      end if;
    end if;
  end if;

  v_tope := app.cirugia_tope_cierre(c);
  v_tardio := v_tope is not null and now() > v_tope;
  update public.cirugias
     set estado = 'realizada', cerrada_en = now(), cerrada_por = v_quien, cerrada_via = p_via,
         fue_la_planeada = v_planeada,
         procedimiento_realizado_cie9 = case when v_planeada then procedimiento_planeado_cie9 else v_cie9 end,
         procedimiento_realizado_texto = case when v_planeada then procedimiento_planeado_texto else v_texto end,
         procedimiento_realizado_id = case when v_planeada then procedimiento_planeado_id else null end,
         complicaciones = v_comp, complicaciones_texto = v_comp_texto, sangrado_ml = v_sangrado,
         entrada_quirofano = v_entrada, salida_quirofano = v_salida, cirujano_id = v_cirujano,
         mayor_medico = v_mayor, mayor_marcada_por = v_quien, mayor_marcada_en = now(),
         herida = v_herida, cierre_tardio = v_tardio, cierre_clave = p_clave
   where id = c.id
  returning * into c;
  -- Lo palomeado.
  for r in select x from jsonb_array_elements(v_mat) x loop
    insert into public.cirugia_material_usado (unidad_id, servicio_id, cirugia_id, clave, descripcion, cantidad,
                                               de_solicitud, registrado_por)
    values (c.unidad_id, v_servicio, c.id, nullif(btrim(coalesce(r ->> 'clave', '')), ''), btrim(r ->> 'descripcion'),
            (r ->> 'cantidad')::numeric, coalesce((r ->> 'de_solicitud')::boolean, false), v_quien);
    n := n + 1;
  end loop;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien, 'Cirugía cerrada en Quirófano');

  -- Piso: la Rx de control ya nació (disparador de 0139). La Hb de control, solo si pasa de 100 ml.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null and v_sangrado > 100 then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
    values (e.unidad_id, e.servicio_id, e.id, 'hb_posquirurgica', 'regla', 'hbc_' || replace(c.id::text, '-', ''),
            jsonb_build_object('cirugia_id', c.id, 'sangrado_ml', v_sangrado))
    on conflict do nothing;
    v_hb := exists (select from public.pendientes x
                     where x.estancia_id = e.id and x.tipo = 'hb_posquirurgica' and x.estado = 'abierto');
  end if;
  v_rx := e.id is not null and exists (select from public.pendientes x
                                        where x.estancia_id = e.id and x.tipo = 'rx_control'
                                          and x.regla_clave = 'rxc_' || replace(c.id::text, '-', ''));
  -- 0964: la salida del operado, con la función de Piso (cumple su «Marcar salida del operado»).
  if e.id is not null then
    perform app.fn_salida_operado(e.id, v_sale, v_motivo_salida, c.id);
  end if;
  -- El tablero de la unidad se pone al día (la programación viva no cambió).
  if p.id is not null then
    perform app.quirofano_enviar(p.unidad_id, p.sala_id, p.fecha, p.servicio_hospital_id);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', false, 'tardio', v_tardio,
                            'rx_control', v_rx, 'hb_control', v_hb, 'material', n,
                            'cerrada_en', c.cerrada_en, 'sale', v_sale, 'sale_motivo', v_motivo_salida);
end $$;
revoke all on function app.fn_cerrar_cirugia(uuid, jsonb, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cerrar_cirugia(uuid, jsonb, text, uuid) to authenticated;
