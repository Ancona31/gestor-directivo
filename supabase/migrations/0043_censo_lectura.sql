-- Censo del día en una sola llamada (para las vistas lista, tabla y tablero, la entrega de guardia
-- y el impreso). SECURITY INVOKER: todo lo que devuelve pasa por la RLS de quien consulta (otro
-- servicio no ve nada; anónimo no puede llamarla; quirófano ve estancias, laboratorios y
-- valoraciones pero no pendientes).
--
-- Bitácora del día X: de las 07:00 de X a las 06:59 de X+1, hora de Mérida (UTC−6 fijo). Las
-- "cirugías realizadas" son las de la bitácora previa (el censo del lunes muestra las del domingo).
--
-- Devuelve:
--   fecha_bitacora, desde, hasta, generado_en, servicio {id, nombre}, config (app.config_censo),
--   ocupacion (app.ocupacion_servicio), contadores_base {ingresos, egresos, cirugias_realizadas},
--   pacientes [...]: una fila por estancia activa con todo lo que pintan las columnas (§11),
--     semáforo y pendientes abiertos; el resto (contadores del encabezado, siguiente paso,
--     alertas de tiempo, reloj de cadera) lo deduce src/lib/dominio/censo con estas mismas filas.
--   egresos_del_dia [...]: egresados en la bitácora en curso (deshacer egreso, entrega de guardia).
--   cirugias_dia_previo [...]: planeada vs realizada, sangrado, salida marcada.
-- Número de paciente (1, 2, 3…): de presentación, lo pone quien ordena.
create or replace function app.censo_del_dia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), b as (
  select ((now() at time zone 'America/Merida') - interval '7 hours')::date as fecha
), p as (
  select b.fecha,
         ((b.fecha + time '07:00') at time zone 'America/Merida') as desde,
         ((b.fecha + time '07:00') at time zone 'America/Merida') + interval '24 hours' as hasta
    from b
), filas as (
  select e.cama, e.ingreso_en, jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', jsonb_build_object(
      'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
      'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
      'edad', case when pa.fecha_nacimiento is not null
                   then extract(year from age(app.fecha_merida(now()), pa.fecha_nacimiento))::integer
                   else e.edad_al_ingreso + (extract(year from app.fecha_merida(now()))
                                             - extract(year from app.fecha_merida(e.ingreso_en)))::integer end,
      'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
      'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional),
    'cama', e.cama,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
    'dias_esperados', app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10),
    'diagnostico', jsonb_build_object('cie10', e.diagnostico_cie10, 'descripcion', d.descripcion,
                                      'texto', e.diagnostico_texto),
    'comorbilidades', to_jsonb(e.comorbilidades),
    'comorbilidad_otra', e.comorbilidad_otra,
    'estudios_imagen', to_jsonb(e.estudios_imagen),
    'anticoagulante', e.anticoagulante,
    'anticoagulante_detalle', e.anticoagulante_detalle,
    'grave', e.grave, 'grave_motivo', e.grave_motivo, 'grave_desde', e.grave_desde,
    'impedimentos', to_jsonb(e.impedimentos),
    'estado', e.estado, 'estado_desde', e.estado_desde, 'estado_motivo', e.estado_motivo,
    'estado_manual', e.estado_manual, 'prealta_hasta', e.prealta_hasta,
    'medico_tratante', case when e.medico_tratante_id is not null then
      jsonb_build_object('id', e.medico_tratante_id, 'nombre', m.nombre_completo) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio) end,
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
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                          'origen', x.origen, 'datos', x.datos, 'creado_en', x.creado_en,
                                          'anterior_id', x.anterior_id) order by x.creado_en, x.id)
        from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto'), '[]'::jsonb),
    'a_cargo_otro_servicio', (
      select jsonb_build_object(
               'pendiente_id', x.id, 'motivo', x.descripcion, 'servicio', x.datos ->> 'servicio',
               'desde', x.creado_en,
               'ultima_actualizacion', (
                 select jsonb_build_object('texto', a.texto, 'creado_en', a.creado_en,
                                           'fecha_bitacora', a.fecha_bitacora)
                   from public.pendiente_actualizaciones a where a.pendiente_id = x.id
                  order by a.secuencia desc limit 1),
               'actualizado_hoy', exists (
                 select from public.pendiente_actualizaciones a
                  where a.pendiente_id = x.id and a.fecha_bitacora = (select fecha from p)))
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.tipo = 'a_cargo_otro_servicio'),
    'semaforo', app.semaforo_prequirurgico(e),
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'procedimiento', coalesce(c.procedimiento_realizado_texto, pr.nombre,
                                         c.procedimiento_planeado_texto, pp.nombre),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
        left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
        left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    'meta_tiempo', case when mt.id is not null then
      jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo) end
  ) as fila
    from public.estancias e
    join public.pacientes pa on pa.id = e.paciente_id
    left join public.personal m on m.id = e.medico_tratante_id
    left join public.cat_diagnosticos d on d.cie10 = e.diagnostico_cie10
    left join lateral app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10) mt on true
   where e.servicio_id = (select id from s) and e.egreso_en is null
)
select jsonb_build_object(
  'fecha_bitacora', (select fecha from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', app.config_censo((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s)
                    and e.ingreso_en >= (select desde from p) and e.ingreso_en < (select hasta from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s)
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by f.cama nulls last, f.ingreso_en) from filas f), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s)
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', coalesce(c.procedimiento_planeado_texto, pp.nombre),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', coalesce(c.procedimiento_realizado_texto, pr.nombre),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
      left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$$;

grant execute on function app.censo_del_dia() to authenticated;
