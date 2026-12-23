-- 1263 · Quirófano: lecturas del ingreso tras la cirugía (quirofano-dia.md §3 bis y §3 ter).
--   app.cierre_de_cirugia       a dónde va, cómo quedó su ingreso y si se puede anular el cierre.
--   app.ingresos_por_completar  lo que Piso necesita para «Por completar» (la pantalla es de Piso).

-- Lo que falta de un ingreso que nació de un cierre. Se calcula: al contestar lo último, desaparece.
create function app.faltan_del_ingreso(e public.estancias) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_remove(array[
    case when e.lado is null and exists (select from public.cat_diagnosticos d
                                          where d.cie10 = e.diagnostico_cie10 and d.admite_lado) then 'lado' end,
    case when 'preguntar_cronicas' = any (a.t) then 'cronicas' end,
    case when 'preguntar_alergias' = any (a.t) then 'alergias' end,
    case when 'preguntar_anticoagulante' = any (a.t) then 'anticoagulante' end,
    case when 'rx_lesion' = any (a.t) then 'imagen' end,
    case when e.medico_tratante_id is null then 'tratante' end], null)
    from (select coalesce(array_agg(x.tipo::text), '{}') as t from public.pendientes x
           where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
             -- «No tiene estudio» ya contesta la imagen, aunque su pendiente siga abierto.
             and not (x.tipo = 'rx_lesion' and x.datos ? 'sin_estudio')) a
$$;
revoke all on function app.faltan_del_ingreso(public.estancias) from public, anon, authenticated, service_role;

-- Para Piso: `por_completar`, los ingresos vivos que nacieron de un cierre y qué les falta (se
-- contestan con las operaciones de siempre: fn_corregir_diagnostico para el lado,
-- fn_contestar_antecedente, fn_cerrar_estudio_de_imagen para la imagen); y `sin_ingresar`, los
-- operados de los últimos 30 días que debían quedarse y no tienen ingreso aquí, con su motivo.
create function app.ingresos_por_completar() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
  v_unidad uuid := app.unidad_id();
begin
  -- Es de Piso: un servicio que no ha estrenado Quirófano recibe las listas vacías, no un error.
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'por_completar', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'version', e.version, 'cirugia_id', c.id, 'paciente', pa.nombre_completo,
               'cama', e.cama, 'ingreso_en', e.ingreso_en, 'faltan', to_jsonb(f.x),
               -- Para «Quirófano escribió «…». Confírmalo.»: el lado nunca se da por hecho.
               'diagnostico', jsonb_build_object('cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto),
               'procedimiento', app.quirofano_nombre_cie9(c.procedimiento_realizado_texto, c.procedimiento_realizado_cie9),
               'sangrado_ml', c.sangrado_ml) order by e.ingreso_en, e.id), '[]')
        from public.estancias e
        join public.cirugias c on c.id = e.ingreso_de_cirugia_id and c.servicio_id = e.servicio_id
        join public.pacientes pa on pa.id = e.paciente_id
        cross join lateral (select app.faltan_del_ingreso(e) as x) f
       where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null and e.invalidada_en is null
         and cardinality(f.x) > 0),
    'sin_ingresar', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'cirugia_id', c.id, 'paciente', pa.nombre_completo, 'motivo', c.ingreso_resultado,
               'defuncion', c.destino_tras_cirugia = 'defuncion', 'salida_quirofano', c.salida_quirofano)
               order by c.salida_quirofano, c.id), '[]')
        from public.cirugias c join public.pacientes pa on pa.id = c.paciente_id
       where c.servicio_id = v_servicio and c.unidad_id = v_unidad and c.estado = 'realizada' and c.estancia_id is null
         and c.ingreso_resultado in ('otro_servicio', 'falta_tratante', 'falta_complemento', 'falta_dato', 'error')
         and c.cerrada_en > now() - interval '30 days'));
end $$;
revoke all on function app.ingresos_por_completar() from public, anon, authenticated, service_role;
grant execute on function app.ingresos_por_completar() to authenticated;

-- Recreada desde su última definición vigente: solo lo marcado «1263». Los permisos se conservan.
CREATE OR REPLACE FUNCTION app.cierre_de_cirugia(p_cirugia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
  v_externa jsonb;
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
  -- 1263: el de consulta externa que ya está internado aquí: se liga al cerrar y pregunta «¿Cómo sale?».
  select * into e from public.estancias x
   where x.servicio_id = v_servicio
     and x.id = coalesce(c.estancia_id, case when app.cirugia_abierta(c) then app.estancia_para_ligar(c, coalesce(p.fin, now())) end);
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null
   order by x.registrada_en desc limit 1;
  v_tope := app.cirugia_tope_cierre(c);
  -- 1263: a dónde va el de consulta externa y cómo quedó su ingreso.
  if c.origen = 'externa' then
    v_externa := jsonb_build_object(
      'situacion', case when not app.cirugia_abierta(c) then null
                        when e.id is not null then 'aqui'
                        when app.impedimento_de_ingreso(c, now()) = 'otro_servicio' then 'otro_servicio' end,
      'ruta', case c.modalidad when 'hospitalizacion' then 'con_ingreso' when 'ambulatoria' then 'ambulatoria' end,
      -- Lo de la solicitud viene contestado; pasado el tope no se da por hecho.
      'sugerido', case when v_tope is not null and v_tope < now() then null
                       else case c.modalidad when 'hospitalizacion' then 'interna' when 'ambulatoria' then 'casa' end end,
      'destino', c.destino_tras_cirugia, 'resultado', c.ingreso_resultado, 'como', c.ingreso_sale,
      'defuncion_en', c.defuncion_en,
      'falta_ingresar', coalesce(c.ingreso_resultado in ('falta_tratante', 'falta_complemento', 'falta_dato', 'error') and c.estancia_id is null, false),
      'retirado', coalesce(e.invalidada_en is not null, false),
      -- El complemento de la solicitud cuando no sirve para ingresar (largo, o solo el nombre oficial).
      'complemento', case when c.ingreso_resultado = 'falta_complemento' then coalesce(c.diagnostico_texto, '') end,
      'desde', case when e.ingreso_de_cirugia_id = c.id then e.ingreso_en end,
      'tratante', (select x.nombre_completo from public.personal x where x.id = e.medico_tratante_id),
      'faltan', case when e.ingreso_de_cirugia_id = c.id and e.egreso_en is null then to_jsonb(app.faltan_del_ingreso(e)) else '[]'::jsonb end,
      'tocado', case when e.ingreso_de_cirugia_id = c.id and e.invalidada_en is null then app.ingreso_tocado(e, c) end,
      'puede_retirar', coalesce(e.ingreso_de_cirugia_id = c.id and e.egreso_en is null and app.puede_anular_ingreso(e), false),
      'tratantes', case when c.ingreso_resultado = 'falta_tratante' then
        (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo) order by x.nombre_completo), '[]')
           from public.personal x
          where x.servicio_id = v_servicio and app.medico_tratante_valido(x.id, v_servicio)) else '[]'::jsonb end);
  end if;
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
    'diagnostico', coalesce(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9), ''),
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
    -- 1263: consulta externa y «Anular cierre» (solo jefe y suplente).
    'externa', v_externa,
    'estancia_id', c.estancia_id,
    'puede_anular', c.estado = 'realizada' and app.es_jefe(),
    'sin_cierre', app.cirugia_abierta(c) and v_tope is not null and v_tope < now(),
    'tope', v_tope,
    'cierre', case when c.estado = 'realizada' then jsonb_build_object(
                'fue_la_planeada', c.fue_la_planeada,
                'procedimiento_realizado', app.quirofano_nombre_cie9(c.procedimiento_realizado_texto, c.procedimiento_realizado_cie9),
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
                              and so.estancia_id = c.estancia_id  -- 1263: no la de un ingreso retirado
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
end $function$
;
