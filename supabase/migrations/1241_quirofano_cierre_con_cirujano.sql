-- Quirófano · una cirugía no se cierra como realizada sin decir quién operó (quirurgico.md §8, 1 bis).
--
-- Recrea app.fn_cerrar_cirugia desde su última definición (1136) con el cuerpo íntegro salvo una
-- comprobación: si no hay cirujano (ni el que manda el formulario ni el programado), error 22023 con
-- la pista «cirujano». Nunca se rellena con quien captura (ese queda en cerrada_por). Suspender y
-- cancelar (app.fn_suspender) no lo piden. Las ya cerradas sin cirujano no se tocan. Los permisos y
-- el comentario de la función se conservan (create or replace).

CREATE OR REPLACE FUNCTION app.fn_cerrar_cirugia(p_cirugia uuid, p_datos jsonb, p_via text DEFAULT 'mano'::text, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
    -- 1135: el código es obligatorio (es lo que cuenta en la estadística). 1136: el complemento
    -- también (es lo que se ve).
    if v_cie9 is null then
      raise exception 'Falta buscar la cirugía que se hizo' using errcode = '22023', hint = 'planeada';
    end if;
    perform app.exigir_complemento(v_texto, 'cie9', v_cie9, 'planeada');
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
  -- 1241: obligatorio (quirurgico.md §8, 1 bis). Quien captura no cuenta como quien operó.
  if v_cirujano is null then
    raise exception 'Falta decir quién operó' using errcode = '22023', hint = 'cirujano';
  end if;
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
end $function$;
