-- Ronda 3 del censo, lecturas (docs/decisiones/2026-11-30-salidas-labs-adjuntos.md). Mismas
-- definiciones que 0075 (censo_fila) y 0048 (entrega_de_guardia), con lo nuevo al final:
--   censo_fila           + labs_personalizados {total, de_la_guardia, ultimos[≤3]}
--                        + adjuntos {estudios, documentos}
--                        (la usan censo_del_dia, hoy_en_el_piso y entrega_de_guardia);
--   entrega_de_guardia   + sección "laboratorios": pacientes con laboratorios personalizados de
--                          la guardia, cada uno con laboratorios_guardia[].
-- Los laboratorios personalizados no entran al semáforo (app.semaforo_prequirurgico no cambia).

create or replace function app.censo_fila(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_merida(now()), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_merida(now()))
                                               - extract(year from app.fecha_merida(e.ingreso_en)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
    'dias_esperados', app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10),
    'diagnostico', jsonb_build_object(
      'cie10', e.diagnostico_cie10,
      'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10),
      'texto', e.diagnostico_texto, 'lado', e.lado),
    'comorbilidades', to_jsonb(e.comorbilidades),
    'comorbilidad_otra', e.comorbilidad_otra,
    'estudios_imagen', to_jsonb(e.estudios_imagen),
    'anticoagulante', e.anticoagulante,
    'anticoagulante_detalle', e.anticoagulante_detalle,
    'grave', e.grave, 'grave_motivo', e.grave_motivo, 'grave_desde', e.grave_desde,
    -- Obsoleto (ronda 2): siempre vacío; se conserva la llave para no romper a quien la lea.
    'impedimentos', '[]'::jsonb,
    'requiere_protocolo', e.requiere_protocolo,
    'manejo_inicial', e.manejo_inicial,
    'tratamiento_requerido', e.tratamiento_requerido,
    'estado', e.estado, 'estado_desde', e.estado_desde, 'estado_motivo', e.estado_motivo,
    'estado_manual', e.estado_manual, 'prealta_hasta', e.prealta_hasta,
    'medico_tratante', case when e.medico_tratante_id is not null then
      jsonb_build_object('id', e.medico_tratante_id,
                         'nombre', (select m.nombre_completo from public.personal m where m.id = e.medico_tratante_id),
                         'temporal', e.tratante_temporal) end,
    'ingreso', jsonb_build_object(
      'por', case when e.ingresado_por is not null then
        jsonb_build_object('id', e.ingresado_por,
                           'nombre', (select m.nombre_completo from public.personal m where m.id = e.ingresado_por)) end,
      'anulable_hasta', e.creado_en
                        + make_interval(mins => coalesce((app.config_censo(e.servicio_id) ->> 'anular_ingreso_min')::integer, 15))),
    'cama_censable', app.cama_censable(e.servicio_id, e.cama),
    'avisos_programacion', app.avisos_programacion(e),
    'suplencia', case when e.suplente_cirujano_id is not null then
      jsonb_build_object(
        'cirujano_id', e.suplente_cirujano_id,
        'cirujano', (select m.nombre_completo from public.personal m where m.id = e.suplente_cirujano_id),
        'titular_id', e.suplente_de_id,
        'titular', (select m.nombre_completo from public.personal m where m.id = e.suplente_de_id)) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio) end,
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, app.config_censo(e.servicio_id) -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select round((extract(epoch from sum(coalesce(h.hasta, now()) - h.desde)) / 3600)::numeric, 1)
        from public.estancia_estados h where h.estancia_id = e.id and h.estado = 'alta_demorada'),
    'labs', app.censo_labs_vigentes(e.id),
    'hb_posquirurgica', (
      select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'cirugia_id', l.cirugia_id)
        from public.laboratorios l
       where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null and l.contexto = 'posquirurgico'
       order by l.tomado_en desc, l.secuencia desc limit 1),
    'valoraciones', jsonb_build_object('vpo', app.censo_valoracion_vigente(e.id, 'vpo'),
                                       'vpa', app.censo_valoracion_vigente(e.id, 'vpa')),
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo),
                                          'descripcion', x.descripcion, 'origen', x.origen, 'datos', x.datos,
                                          'creado_en', x.creado_en, 'anterior_id', x.anterior_id,
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', x.origen = 'manual' and x.visto_en is null)
                       order by x.creado_en, x.id)
        from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto'), '[]'::jsonb),
    'a_cargo_otro_servicio', (
      select jsonb_build_object(
               'pendiente_id', x.id, 'motivo', x.descripcion, 'servicio', x.datos ->> 'servicio',
               'desde', x.creado_en,
               'ultima_actualizacion', (
                 select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                           'fecha_bitacora', a.fecha_bitacora)
                   from public.pendiente_actualizaciones a where a.estancia_id = e.id
                  order by a.secuencia desc limit 1),
               'actualizado_hoy', exists (
                 select from public.pendiente_actualizaciones a
                  where a.estancia_id = e.id and a.fecha_bitacora = app.fecha_merida(app.guardia_desde())))
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.tipo = 'a_cargo_otro_servicio'),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = app.fecha_merida(app.guardia_desde()))
        from public.pendiente_actualizaciones a where a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', app.semaforo_prequirurgico(e),
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', app.cirugia_hb_control(c),
               'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                         c.procedimiento_planeado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
               'fecha_programada', (select cp.fecha_cirugia from public.cirugia_preparacion cp where cp.cirugia_id = c.id),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    'meta_tiempo', (
      select case when mt.id is not null then
               jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo) end
        from app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10) mt),
    -- Ronda 3: laboratorios personalizados (resumen) y adjuntos (conteo)
    'labs_personalizados', app.censo_labs_personalizados(e.id),
    'adjuntos', app.censo_adjuntos_conteo(e.id)
  )
$$;

create or replace function app.entrega_de_guardia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_merida(desde), 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) order by e.ingreso_en) from act e
       where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) || jsonb_build_object('cirugia_guardia', jsonb_build_object(
               'cirugia_id', c.id,
               'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                         c.procedimiento_planeado_texto),
               'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
               'paciente_estable', c.paciente_estable,
               'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por)))
             order by c.entrada_quirofano)
        from public.cirugias c join act e on e.id = c.estancia_id
       where c.estado = 'realizada'
         and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
         and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g)), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) order by e.estado_desde) from act e
       where e.estado = 'listo_para_alta' or (e.estado = 'prealta' and e.prealta_hasta <= now())), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) order by e.prealta_hasta) from act e
       where e.estado = 'prealta' and e.prealta_hasta > now()), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) order by e.estado_desde) from act e
       where e.estado = 'alta_demorada' or e.envio_tercer_nivel), '[]'::jsonb)),
    -- Ronda 3: laboratorios personalizados tomados o capturados en la guardia
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) || jsonb_build_object('laboratorios_guardia', lg.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from act e
        cross join lateral (
          select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
            from public.laboratorios_personalizados l
           where l.estancia_id = e.id and l.anulado_en is null
             and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
             and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
       where lg.lista is not null), '[]'::jsonb)))
)
$$;
