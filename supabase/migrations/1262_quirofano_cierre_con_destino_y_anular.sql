-- 1262 · Quirófano: el cierre pregunta «¿A dónde va?» y mete al paciente a la bitácora; y «Anular
-- cierre», solo del jefe o su suplente y con motivo (docs/especificacion/quirofano-dia.md §3 bis y
-- §3 ter; Ángel, 23-dic).

-- Tras anular el cierre de un internado, su Rx y su Hb de control quedaron cancelados y su clave de
-- regla no se repite: al cerrar de nuevo vuelven encadenados (con su nacimiento).
create function app.quirofano_volver_a_pedir_control(e public.estancias, c public.cirugias) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, datos)
  select e.unidad_id, e.servicio_id, e.id, x.tipo, 'cadena', x.id,
         x.datos || case when x.tipo = 'hb_posquirurgica' then jsonb_build_object('sangrado_ml', c.sangrado_ml)
                         else '{}'::jsonb end
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'cancelado'
     and x.cierre_nota = 'Cierre de la cirugía anulado' and x.datos ->> 'cirugia_id' = c.id::text
     and (x.tipo = 'rx_control' or (x.tipo = 'hb_posquirurgica' and c.sangrado_ml > 100))
     and not exists (select from public.pendientes s where s.anterior_id = x.id)
  on conflict do nothing
$$;
revoke all on function app.quirofano_volver_a_pedir_control(public.estancias, public.cirugias)
  from public, anon, authenticated, service_role;

-- ── Cerrar ────────────────────────────────────────────────────────────────────────────────────
-- Recreada desde su última definición (1250): lo marcado «1262». Los permisos se conservan.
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
  -- 1262: a dónde va el de consulta externa.
  v_ligar uuid;
  v_destino text;
  v_defuncion timestamptz;
  v_como public.salida_operado;
begin
  if p_clave is not null then
    select * into c from public.cirugias x where x.servicio_id = v_servicio and x.cierre_clave = p_clave;
    if c.id is not null then
      return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', true,
                                'tardio', coalesce(c.cierre_tardio, false),
                                'destino', c.destino_tras_cirugia, 'ingreso', c.ingreso_resultado,
                                'estancia_id', c.estancia_id);
    end if;
    -- 1262: el reintento tardío de un cierre que el jefe ya anuló no vuelve a cerrar.
    if exists (select from public.cirugia_cierres_anulados x
                where x.servicio_id = v_servicio and x.cierre_clave = p_clave) then
      raise exception 'Ese cierre se anuló: vuelve a abrir la cirugía para cerrarla' using errcode = 'P0001', hint = 'estado';
    end if;
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía de cierre no válida' using errcode = '22023';
  end if;
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos del cierre no válidos' using errcode = '22023';
  end if;
  -- 1262: consulta externa, los candados en el orden de Piso (1261). Si este mismo envío entró a la
  -- vez por otro lado, al soltarse ya está cerrada con su clave: se contesta igual.
  perform app.quirofano_tomar_externa(p_cirugia, v_servicio);
  if p_clave is not null then
    select * into c from public.cirugias x where x.servicio_id = v_servicio and x.cierre_clave = p_clave;
    if c.id is not null then
      return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', true,
                                'tardio', coalesce(c.cierre_tardio, false),
                                'destino', c.destino_tras_cirugia, 'ingreso', c.ingreso_resultado,
                                'estancia_id', c.estancia_id);
    end if;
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
  -- 1250: obligatorio (quirurgico.md §8, 1 bis). Quien captura no cuenta como quien operó.
  if v_cirujano is null then
    raise exception 'Falta decir quién operó' using errcode = '22023', hint = 'cirujano';
  end if;
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- 1262: solo el jefe y los médicos de base (Ángel, 23-dic). Si operó un residente, su responsable.
  if not exists (select from public.personal x where x.id = v_cirujano and x.servicio_id = v_servicio
                    and x.tipo in ('jefe', 'medico_base')) then
    raise exception 'El cirujano es el jefe o un médico de base: si operó un residente, elige al médico responsable'
      using errcode = '22023', hint = 'cirujano';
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
  -- 1262: el de consulta externa que ya estaba internado en el servicio se liga a ese ingreso.
  v_ligar := case when c.estancia_id is null then app.estancia_para_ligar(c, v_salida) end;
  -- 0964: el internado (estancia viva del servicio) sale de quirófano con su salida del operado.
  select * into e from public.estancias x
   where x.id = coalesce(c.estancia_id, v_ligar) and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  -- 1262: si se internó mientras se llenaba el cierre, la pantalla no lo preguntó: se liga y «¿Cómo
  -- sale?» queda por decir, como en las cerradas antes de 0964.
  if e.id is not null and (c.estancia_id is not null or d ? 'sale') then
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
  -- 1262: ¿a dónde va? Lo de la solicitud, salvo que se diga otra cosa. Pasado el tope no se da por
  -- hecho (quizá ya se fue): se pregunta.
  if c.origen = 'externa' and c.estancia_id is null and v_ligar is null then
    v_destino := coalesce(nullif(d ->> 'destino', ''),
      case when not v_tardio then case c.modalidad when 'hospitalizacion' then 'interna' when 'ambulatoria' then 'casa' end end);
    if v_destino is null or v_destino not in ('interna', 'casa', 'defuncion') then
      raise exception 'Falta decir a dónde va el paciente' using errcode = '22023', hint = 'destino';
    end if;
    if v_destino = 'interna' then
      if coalesce(nullif(d ->> 'como', ''), 'en_evolucion') not in ('en_evolucion', 'prealta') then
        raise exception 'Se queda en evolución o en prealta' using errcode = '22023', hint = 'destino';
      end if;
      v_como := coalesce(nullif(d ->> 'como', ''), 'en_evolucion')::public.salida_operado;
    elsif v_destino = 'defuncion' then
      begin
        v_defuncion := (d ->> 'defuncion_en')::timestamptz;
      exception when others then
        v_defuncion := null;
      end;
      if v_defuncion is null then
        raise exception 'Falta la hora de la defunción' using errcode = '22023', hint = 'defuncion';
      end if;
      if v_defuncion < v_entrada or v_defuncion > now() + interval '1 minute' then
        raise exception 'La defunción va después de la entrada a quirófano y no puede ser futura'
          using errcode = '22023', hint = 'defuncion';
      end if;
    end if;
  end if;
  update public.cirugias
     set estado = 'realizada', cerrada_en = now(), cerrada_por = v_quien, cerrada_via = p_via,
         fue_la_planeada = v_planeada,
         procedimiento_realizado_cie9 = case when v_planeada then procedimiento_planeado_cie9 else v_cie9 end,
         procedimiento_realizado_texto = case when v_planeada then procedimiento_planeado_texto else v_texto end,
         procedimiento_realizado_id = case when v_planeada then procedimiento_planeado_id else null end,
         complicaciones = v_comp, complicaciones_texto = v_comp_texto, sangrado_ml = v_sangrado,
         entrada_quirofano = v_entrada, salida_quirofano = v_salida, cirujano_id = v_cirujano,
         mayor_medico = v_mayor, mayor_marcada_por = v_quien, mayor_marcada_en = now(),
         herida = v_herida, cierre_tardio = v_tardio, cierre_clave = p_clave,
         estancia_id = coalesce(estancia_id, v_ligar), destino_tras_cirugia = v_destino, defuncion_en = v_defuncion,
         ingreso_sale = v_como, ingreso_resultado = case when v_ligar is not null then 'ligado' end,
         ingreso_version = null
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

  -- 1262: con ingreso o defunción, entra a la bitácora en este mismo acto (nunca impide cerrar).
  if v_destino in ('interna', 'defuncion') then
    c := app.ingreso_tras_cirugia(c);
  end if;

  -- Piso: la Rx de control ya nació (disparador de 0139). La Hb de control, solo si pasa de 100 ml.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null then
    perform app.quirofano_volver_a_pedir_control(e, c);  -- 1262: si es el cierre siguiente a uno anulado
  end if;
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
                                          and x.datos ->> 'cirugia_id' = c.id::text and x.estado <> 'cancelado');
  -- 0964: la salida del operado, con la función de Piso (cumple su «Marcar salida del operado»).
  if e.id is not null and v_sale is not null then
    perform app.fn_salida_operado(e.id, v_sale, v_motivo_salida, c.id);
  end if;
  -- El tablero de la unidad se pone al día (la programación viva no cambió).
  if p.id is not null then
    perform app.quirofano_enviar(p.unidad_id, p.sala_id, p.fecha, p.servicio_hospital_id);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', false, 'tardio', v_tardio,
                            'rx_control', v_rx, 'hb_control', v_hb, 'material', n,
                            'cerrada_en', c.cerrada_en, 'sale', v_sale, 'sale_motivo', v_motivo_salida,
                            'destino', c.destino_tras_cirugia, 'ingreso', c.ingreso_resultado,
                            'estancia_id', c.estancia_id);
end $function$;

-- ── Anular el cierre ──────────────────────────────────────────────────────────────────────────
-- La cirugía vuelve a estar por cerrar, con su programación. Lo que decía queda en
-- cirugia_cierres_anulados. El ingreso que nació de este cierre se retira en la misma transacción si
-- nadie lo ha tocado; si Piso ya le puso cama o datos, se rechaza hasta que el jefe lo retire por
-- error en Piso. En quien ya estaba internado, se cancelan la Rx y la Hb de control que nacieron y
-- vuelve al estado que tenía, si nadie se lo ha cambiado.
create function app.fn_anular_cierre(p_cirugia uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  v_motivo text := regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g');
  c public.cirugias;
  e public.estancias;
  p public.programaciones_quirofano;
  h public.estancia_estados;
  a public.estancia_estados;
  v_cierre jsonb;
  v_retirado boolean := false;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe o su suplente anulan un cierre' using errcode = '42501';
  end if;
  if length(v_motivo) not between 3 and 300 then
    raise exception 'Escribe por qué se anula (de 3 a 300 letras)' using errcode = '22023', hint = 'motivo';
  end if;
  -- Primero el internamiento y al final la cirugía, como Piso.
  select x.* into e from public.estancias x join public.cirugias y on y.estancia_id = x.id
   where y.id = p_cirugia and y.servicio_id = v_servicio and x.servicio_id = v_servicio for update of x;
  perform app.quirofano_tomar_externa(p_cirugia, v_servicio);
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'realizada' then
    raise exception 'Esta cirugía no está cerrada' using errcode = 'P0001', hint = 'estado';
  end if;
  if c.estancia_id is distinct from e.id then
    raise exception 'La cirugía cambió mientras tanto; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  v_cierre := (select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(c)) x (k, v)
                where k = any (array['estancia_id', 'cerrada_en', 'cerrada_por', 'cerrada_via', 'fue_la_planeada',
                  'procedimiento_realizado_id', 'procedimiento_realizado_cie9', 'procedimiento_realizado_texto',
                  'complicaciones', 'complicaciones_texto', 'sangrado_ml', 'entrada_quirofano', 'salida_quirofano',
                  'cirujano_id', 'mayor_medico', 'herida', 'cierre_tardio', 'destino_tras_cirugia', 'ingreso_sale',
                  'defuncion_en', 'ingreso_resultado']));

  if e.id is not null and e.ingreso_de_cirugia_id is not distinct from c.id then
    -- El ingreso nació de este cierre.
    if e.invalidada_en is null then
      perform app.retirar_ingreso_de_cirugia(e, c, 'Cierre de la cirugía anulado: ' || v_motivo);
      v_retirado := true;
    end if;
  elsif e.id is not null and e.egreso_en is not null and e.invalidada_en is null then
    raise exception 'El paciente ya egresó: primero se deshace su egreso en Piso' using errcode = 'P0001', hint = 'ingreso_tocado';
  end if;

  insert into public.cirugia_cierres_anulados (unidad_id, servicio_id, cirugia_id, motivo, cierre, cierre_clave,
                                               estancia_id, ingreso_retirado, anulado_por)
  values (c.unidad_id, v_servicio, c.id, v_motivo, v_cierre, c.cierre_clave, e.id, v_retirado, v_quien);
  update public.cirugia_material_usado set anulado_en = now()
   where servicio_id = v_servicio and cirugia_id = c.id and anulado_en is null;
  -- Vuelve a «programada» (también la urgencia, que nace así). Quién operó y cirugía mayor se quedan
  -- como propuesta del siguiente cierre.
  update public.cirugias
     set estado = 'programada', cerrada_en = null, cerrada_por = null, cerrada_via = null, fue_la_planeada = null,
         procedimiento_realizado_id = null, procedimiento_realizado_cie9 = null, procedimiento_realizado_texto = null,
         complicaciones = null, complicaciones_texto = null, sangrado_ml = null, entrada_quirofano = null,
         salida_quirofano = null, herida = null, cierre_tardio = null, cierre_clave = null,
         destino_tras_cirugia = null, defuncion_en = null, ingreso_sale = null, ingreso_resultado = null,
         ingreso_version = null,
         -- La de consulta externa suelta el ingreso retirado y también el que solo se ligó al cerrar.
         estancia_id = case when origen = 'externa' and (e.invalidada_en is not null or v_retirado
                                                         or c.ingreso_resultado is not distinct from 'ligado')
                            then null else estancia_id end
   where id = c.id
  returning * into c;

  -- Ya estaba internado: lo que el cierre disparó en Piso.
  if e.id is not null and not v_retirado and e.invalidada_en is null then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_quien, cierre_decision = 'no_aplica',
           cierre_nota = 'Cierre de la cirugía anulado'
     where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto'
       and tipo in ('rx_control', 'hb_posquirurgica') and datos ->> 'cirugia_id' = c.id::text;
    -- El estado de antes, solo si el vigente es el que puso la salida de esta cirugía.
    select * into h from public.estancia_estados x where x.estancia_id = e.id and x.hasta is null;
    if exists (select from public.salidas_operado so
                where so.cirugia_id = c.id and so.servicio_id = v_servicio and so.estancia_id = e.id
                  and so.creado_en = h.desde) then
      select * into a from public.estancia_estados x
       where x.estancia_id = e.id and x.secuencia < h.secuencia order by x.secuencia desc limit 1;
      if a.id is not null and a.estado is distinct from h.estado then
        update public.estancias set estado = a.estado, estado_manual = a.manual, estado_motivo = a.motivo where id = e.id;
        perform app.recalcular_estado(e.id);
      end if;
    end if;
  end if;
  p := app.programacion_viva_de(c);
  if p.id is not null then
    perform app.quirofano_enviar(p.unidad_id, p.sala_id, p.fecha, p.servicio_hospital_id);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'ingreso_retirado', v_retirado);
end $$;
revoke all on function app.fn_anular_cierre(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_anular_cierre(uuid, text) to authenticated;
