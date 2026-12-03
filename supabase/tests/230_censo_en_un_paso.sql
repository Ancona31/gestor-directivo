-- 0230/0231: la lectura del censo en un paso devuelve EXACTAMENTE lo mismo que antes.
--
-- Compara, como cada tipo de sesión (jefe, dispositivo del personal con nombre declarado, sin
-- nombre, quirófano y sin sesión), el texto JSON de app.censo_del_dia, hoy_en_el_piso,
-- programacion_servicio, pendientes_antiguos y entrega_de_guardia (o el error, si lo hay) contra
-- las definiciones ANTERIORES, conservadas aquí abajo como copia literal (pg_temp). Y, por cada
-- estancia, cirugía y pendiente que ve la sesión, las funciones que cambiaron de cuerpo:
-- censo_fila, semáforo, vigencia de laboratorios, protocolo, avisos, «Programar», condición viva,
-- Hb de control y los permisos de anular; más normalizar_cie10 y cie10_empieza_con sobre una lista
-- de códigos. Todo en la misma transacción (el mismo now()): byte a byte, sin normalizar nada.
--
-- 0422 (estados automáticos) cambió a propósito la salida: la alta demorada automática (listo para
-- alta por más de alerta_listo_alta_dias) cuenta en horas_alta_demorada, «por egresar», «altas
-- detenidas» y la entrega. Las copias de abajo llevan ese mismo cambio (marcado «0422») para que
-- la prueba siga comparando todo lo demás byte a byte.
--
-- Las copias anteriores llaman a las funciones de una sola consulta que app.censo_filas repite por
-- dentro (espera de cama, salidas, labs vigentes, valoraciones, metas, estancia
-- esperada…) en su versión VIGENTE: si alguien cambia una sin la otra, esta prueba falla.
--
-- Datos: dos unidades propias (A con jefe con segundo factor; B sin él) sembradas con las funciones
-- de la app, y se recorren TODOS los servicios con jefe que haya en la base: corrida sobre la demo
-- (scripts/probar-demo.sh la corre también ahí) compara además los 41 pacientes de la demo. Cada
-- sesión comprueba que no ve nada de las otras unidades (ni por app.censo_filas con sus ids).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

-- ── Definiciones anteriores a 0230/0231 (copia literal, como pg_temp) ─────────────
-- (Se crean antes de las que llaman; no se validan los cuerpos hasta usarlas.)
set local check_function_bodies = off;

create function pg_temp.censo_fila(e estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('espera_cama', app.espera_cama_abierta_json(e),
                            'llegada_urgencias', app.llegada_urgencias(e),
                            'llegada_aproximada', coalesce(app.llegada_urgencias_aproximada(e), false),
                            'fuera', app.fuera_de_unidad_json(e),
                            'salidas_unidad', app.salidas_de_unidad_json(e)) || jsonb_build_object(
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
    'cama_ajena', e.cama_ajena,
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
                        + make_interval(mins => coalesce((app.config_censo(e.servicio_id) ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', pg_temp.puede_anular_ingreso(e)),
    'cama_censable', app.cama_censable(e.servicio_id, e.cama),
    'avisos_programacion', pg_temp.avisos_programacion(e),
    'suplencia', case when e.suplente_cirujano_id is not null then
      jsonb_build_object(
        'cirujano_id', e.suplente_cirujano_id,
        'cirujano', (select m.nombre_completo from public.personal m where m.id = e.suplente_cirujano_id),
        'titular_id', e.suplente_de_id,
        'titular', (select m.nombre_completo from public.personal m where m.id = e.suplente_de_id)) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio,
                         'destino', e.envio_tercer_nivel_destino) end,
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, app.config_censo(e.servicio_id) -> 'ambulancia_cie10'),
    -- 0422: más la alta demorada automática.
    'horas_alta_demorada', (
      select case when x.s is not null or x.d is not null
                  then round(((coalesce(x.s, 0) + coalesce(x.d, 0)) / 3600)::numeric, 1) end
        from (select (select extract(epoch from sum(coalesce(h.hasta, now()) - h.desde))
                        from public.estancia_estados h
                       where h.estancia_id = e.id and h.estado = 'alta_demorada') as s,
                     extract(epoch from now() - app.alta_demorada_desde(
                       e.estado, e.estado_desde, e.prealta_hasta,
                       app.horas_demora_alta(app.config_censo(e.servicio_id)), now())) as d) x),
    'labs', app.censo_labs_vigentes(e.id),
    'vigencia_labs', pg_temp.vigencia_labs(e),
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
                                          'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
                                          'proceso_desde', x.proceso_desde,
                                          'puede_anular', pg_temp.puede_anular_pendiente(x),
                                          'nace_solo', pg_temp.pendiente_nace_solo(x),
                                          'anulable_hasta', pg_temp.pendiente_anulable_hasta(x),
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', pg_temp.pendiente_nuevo(x))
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
    'semaforo', pg_temp.semaforo_prequirurgico(e),
    'programar', pg_temp.programar_json(e),
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', pg_temp.cirugia_hb_control(c),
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
$function$
;

create function pg_temp.censo_del_dia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_merida(desde) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', app.config_censo((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) and e.ingreso_en < (select hasta from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(pg_temp.censo_fila(e) order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', coalesce(c.procedimiento_planeado_texto, pp.nombre),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', coalesce(c.procedimiento_realizado_texto, pr.nombre),
             'mayor', pg_temp.cirugia_hb_control(c),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por),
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
$function$
;

create function pg_temp.entrega_de_guardia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
      select jsonb_agg(pg_temp.censo_fila(e) order by e.ingreso_en) from act e
       where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg(pg_temp.censo_fila(e) || jsonb_build_object('cirugia_guardia', jsonb_build_object(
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
      select jsonb_agg(pg_temp.censo_fila(e) order by e.estado_desde) from act e
       where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(app.config_censo(e.servicio_id)), now()) = 'listo_para_alta'), '[]'::jsonb)),  -- 0422
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg(pg_temp.censo_fila(e) order by e.prealta_hasta) from act e
       where e.estado = 'prealta' and e.prealta_hasta > now()), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg(pg_temp.censo_fila(e) order by e.estado_desde) from act e
       where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(app.config_censo(e.servicio_id)), now()) = 'alta_demorada' or e.envio_tercer_nivel), '[]'::jsonb)),  -- 0422
    -- Fuera de la unidad (0168): los que están fuera y los que salieron y regresaron en la guardia
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg(pg_temp.censo_fila(e) || jsonb_build_object('salidas_guardia', fg.lista)
                       order by fa.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from act e
        left join lateral (
          select x.salio_en from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.cierre is null) fa on true
        cross join lateral (
          select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
                 count(*) as n
            from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.cierre = 'regreso'
             and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
       where fa.salio_en is not null or fg.n > 0), '[]'::jsonb)),
    -- Ronda 3: laboratorios personalizados tomados o capturados en la guardia
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg(pg_temp.censo_fila(e) || jsonb_build_object('laboratorios_guardia', lg.lista)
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
$function$
;

create function pg_temp.hoy_en_el_piso()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id, app.config_censo(app.servicio_id()) as cfg
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta,
         app.fecha_merida(app.guardia_desde()) as hoy
), act as (
  select e.*, pa.nombre_completo as nombre
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.egreso_en is null
), ingresos as (
  select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,
         (select count(*) from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto') as pendientes
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), cx as (
  select c.*, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre
    from public.cirugias c
    join public.pacientes pa on pa.id = c.paciente_id
    left join public.estancias e on e.id = c.estancia_id
    left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
   where c.servicio_id = (select id from s)
     and ((c.estado = 'programada' and cp.fecha_cirugia = (select hoy from g))
          or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano)
                >= (select desde from g) and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado = 'suspendida' and c.actualizado_en >= (select desde from g)))
), pend as (
  select app.grupo_pendiente(x.tipo) as grupo, x.id, x.tipo, x.descripcion, a.id as estancia_id, a.nombre, a.cama,
         pg_temp.pendiente_nuevo(x) as nuevo, x.del_jefe, x.creado_en, x.nacio_en, x.proceso_desde
    from public.pendientes x join act a on a.id = x.estancia_id
   where x.estado = 'abierto'
  union all
  -- "Sin actualizar hoy": a cargo de otro servicio, o en evolución desde antes de esta guardia,
  -- sin la actualización de la guardia. Un renglón por paciente: si está a cargo de otro
  -- servicio, el de ese pendiente; si solo está en evolución, pendiente_id = la estancia (no hay
  -- pendiente) con tipo "otro" y el texto "En evolución: <motivo>" (así lo pintan las pantallas
  -- sin cambiar; no se resuelve aquí sino con la actualización diaria).
  select 'sin_actualizar_hoy',
         coalesce((select x.id from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                      and x.tipo = 'a_cargo_otro_servicio'), a.id),
         case when exists (select from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                              and x.tipo = 'a_cargo_otro_servicio')
              then 'a_cargo_otro_servicio' else 'otro' end::public.tipo_pendiente,
         coalesce((select x.descripcion from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                      and x.tipo = 'a_cargo_otro_servicio'),
                  'En evolución' || coalesce(': ' || a.estado_motivo, '')),
         a.id, a.nombre, a.cama, false, false, null::timestamptz, null::timestamptz, null::timestamptz
    from act a
   where (a.estado = 'en_evolucion' and a.estado_desde < (select desde from g)
          or exists (select from public.pendientes x where x.estancia_id = a.id and x.estado = 'abierto'
                       and x.tipo = 'a_cargo_otro_servicio'))
     and not exists (select from public.pendiente_actualizaciones u
                      where u.estancia_id = a.id and u.fecha_bitacora = (select hoy from g))
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', hoy, 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'graves', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                          'motivo', a.grave_motivo, 'desde', a.grave_desde)
                                       order by a.grave_desde)
                        from act a where a.grave), '[]'::jsonb),
  'ingresos', jsonb_build_object(
    'total', (select count(*) from ingresos),
    'con_pendientes', (select count(*) from ingresos where pendientes > 0),
    'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                                  and not exists (select from public.salidas_de_unidad x
                                                   where x.estancia_id = i.id and x.cierre is null)),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                                           'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena, 'ingreso_en', i.ingreso_en,
                                                           'pendientes', i.pendientes, 'egresado', i.egreso_en is not null)
                                        order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
  'cirugias_hoy', jsonb_build_object(
    'programadas', (select count(*) from cx where fecha_cirugia = (select hoy from g)),
    'realizadas', (select count(*) from cx where estado = 'realizada'),
    'suspendidas', (select count(*) from cx where estado = 'suspendida'),
    'por_operar', (select count(*) from cx where estado = 'programada'),
    'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre, 'cama', c.cama,
                                'estado', c.estado,
                                'procedimiento', coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto,
                                  (select p.nombre from public.cat_procedimientos p
                                    where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id))))
                              order by c.estado, c.nombre) from cx c), '[]'::jsonb)),
  'pendientes_por_tipo', coalesce((
    select jsonb_agg(jsonb_build_object('grupo', grupo, 'conteo', conteo, 'nuevos', nuevos, 'del_jefe', del_jefe,
                                        'pacientes', pacientes) order by conteo desc, grupo)
      from (select grupo, count(*) as conteo, count(*) filter (where nuevo) as nuevos,
                   count(*) filter (where del_jefe) as del_jefe,
                   jsonb_agg(jsonb_build_object('estancia_id', estancia_id, 'nombre', nombre, 'cama', cama,
                                                'pendiente_id', id, 'tipo', tipo, 'descripcion', descripcion,
                                                'nuevo', nuevo, 'del_jefe', del_jefe, 'creado_en', creado_en,
                                                'nacio_en', nacio_en, 'proceso_desde', proceso_desde)
                             order by cama nulls last, nombre) as pacientes
              from pend group by grupo) t), '[]'::jsonb),
  'pendientes_resumen', jsonb_build_object(
    'abiertos', (select count(*) from pend where grupo <> 'sin_actualizar_hoy'),
    'nuevos', (select count(*) from pend where nuevo),
    'del_jefe', (select count(*) from pend where del_jefe),
    'sin_actualizar_hoy', (select count(*) from pend where grupo = 'sin_actualizar_hoy')),
  'salidas', jsonb_build_object(
    'por_egresar', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                                 'estado', a.estado, 'desde', a.estado_desde,
                                                                 'ambulancia_sugerida',
                                                                 app.cie10_en_lista(a.diagnostico_cie10, (select cfg from s) -> 'ambulancia_cie10'))
                                              order by a.estado_desde)
                               from act a
                              where app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now()) = 'listo_para_alta'),  -- 0422
                            '[]'::jsonb),
    'altas_detenidas', coalesce((select jsonb_agg(jsonb_build_object(
                                   -- 0422: causa solo si se anotó; días-cama con la automática.
                                   'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama, 'causa', case when a.estado = 'alta_demorada' then a.estado_motivo end,
                                   'dias_cama_perdidos', round(((coalesce(extract(epoch from (
                                      select sum(coalesce(h.hasta, now()) - h.desde) from public.estancia_estados h
                                       where h.estancia_id = a.id and h.estado = 'alta_demorada')), 0)
                                   + coalesce(extract(epoch from now() - app.alta_demorada_desde(
                                       a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now())), 0))
                                   / 86400)::numeric, 1))
                                   order by a.estado_desde)
                                   from act a where app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now()) = 'alta_demorada'), '[]'::jsonb),
    'prealtas', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
                                                              'prealta_hasta', a.prealta_hasta) order by a.prealta_hasta)
                            from act a where a.estado = 'prealta' and a.prealta_hasta > now()), '[]'::jsonb)),
  'preparar_manana', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', cp.cirugia_id, 'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama,
             'fecha_cirugia', cp.fecha_cirugia,
             'procedimiento', coalesce(c.procedimiento_planeado_texto,
                                       (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
             'anticoagulante', a.anticoagulante, 'anticoagulante_detalle', a.anticoagulante_detalle,
             'tareas', jsonb_build_object(
               'ayuno', cp.ayuno_en is not null,
               'indicaciones', cp.indicaciones_en is not null,
               'suspender_anticoagulante', case when a.anticoagulante then cp.suspender_anticoagulante_en is not null end,
               'antibiotico', cp.antibiotico_en is not null))
           order by a.cama nulls last, a.nombre)
      from public.cirugia_preparacion cp
      join public.cirugias c on c.id = cp.cirugia_id and c.estado = 'programada'
      join act a on a.id = cp.estancia_id
     where cp.fecha_cirugia = (select hoy from g) + 1), '[]'::jsonb),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o)
)
$function$
;

create function pg_temp.semaforo_prequirurgico(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  tsh numeric;
  abiertos text[];
  r text;
  vv jsonb;
  m record;
  vig jsonb;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
  tsh := (labs #>> '{tsh,valor}')::numeric;
  if tsh > (cfg ->> 'tsh_critica')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_critica', 'nivel', 'rojo',
      'texto', format('TSH mayor de %s: probable hipotiroidismo sin control', cfg ->> 'tsh_critica'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    vv := app.censo_valoracion_vigente(e.id, m.tipo::public.tipo_valoracion);
    r := vv ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto' || coalesce(' · ' || nullif(trim(vv ->> 'nota'), ''), ''));
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo o algo está fuera de rango. (Los "impedimentos" TCE y derrame pleural
  -- ya no existen: eran ejemplos de motivo de gravedad; un paciente grave ya es rojo.)
  v := (labs #>> '{hb,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_hb', 'nivel', 'amarillo', 'texto', 'Falta hemoglobina');
  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
  end if;
  v := (labs #>> '{tp,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_tp', 'nivel', 'amarillo', 'texto', 'Falta tiempo de protrombina');
  elsif v > (cfg ->> 'tp_prolongado_seg')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tp_prolongado', 'nivel', 'amarillo',
      'texto', format('TP mayor de %s s', cfg ->> 'tp_prolongado_seg'));
  end if;
  v := (labs #>> '{plaquetas,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_plaquetas', 'nivel', 'amarillo', 'texto', 'Faltan plaquetas');
  elsif v < (cfg ->> 'plaquetas_bajas')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'plaquetas_bajas', 'nivel', 'amarillo',
      'texto', format('Plaquetas menores de %s', to_char((cfg ->> 'plaquetas_bajas')::numeric, 'FM999,999,999')));
  end if;
  if 'diabetes' = any (e.comorbilidades) and labs -> 'glucosa' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_glucosa', 'nivel', 'amarillo', 'texto', 'Falta glucosa (diabético)');
  end if;
  if tsh is null then
    if 'tiroides' = any (e.comorbilidades) then
      motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
    end if;
  elsif tsh <= (cfg ->> 'tsh_critica')::numeric and tsh > (cfg ->> 'tsh_alta')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_elevada', 'nivel', 'amarillo',
      'texto', format('TSH elevada (mayor de %s)', cfg ->> 'tsh_alta'));
  elsif tsh < (cfg ->> 'tsh_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_baja', 'nivel', 'amarillo',
      'texto', format('TSH baja (menor de %s)', cfg ->> 'tsh_baja'));
  end if;
  -- Vigencia (0155): solo cuentan los valores; vencidos = el protocolo no está completo.
  vig := pg_temp.vigencia_labs(e);
  if (vig ->> 'aplica')::boolean and jsonb_array_length(vig -> 'vencidos') > 0 then
    motivos := motivos || jsonb_build_object('clave', 'labs_vencidos', 'nivel', 'amarillo',
      'texto', app.texto_labs_vencidos(vig));
  end if;
  abiertos := array(select distinct p.tipo::text from public.pendientes p
                     where p.estancia_id = e.id and p.estado = 'abierto'
                       and p.tipo in ('ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa'));
  if 'ecg' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_ecg', 'nivel', 'amarillo', 'texto', 'Falta electrocardiograma');
  end if;
  if 'rx_lesion' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_lesion', 'nivel', 'amarillo',
      'texto', 'Falta radiografía de la lesión');
  end if;
  if 'rx_torax' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_torax', 'nivel', 'amarillo', 'texto', 'Falta tele de tórax');
  end if;
  if 'vpo' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if 'vpa' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $function$
;

create function pg_temp.vigencia_labs(e estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  -- materialized: cada lectura una sola vez (si no, se repite en cada uso de la columna).
  with cfg as materialized (
    select greatest(coalesce((app.config_censo(e.servicio_id) ->> 'vigencia_labs_dias')::integer, 30), 1) as dias
  ), v as materialized (select app.censo_labs_vigentes(e.id) as labs),
  req as (
    select k, o from unnest(array['hb', 'tp', 'plaquetas']
                || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end
                || case when 'tiroides' = any (e.comorbilidades) then array['tsh'] else '{}'::text[] end)
                with ordinality as r (k, o)
  ), x as (
    select req.k, req.o, (v.labs -> req.k ->> 'tomado_en')::timestamptz as tomado_en,
           v.labs -> req.k ->> 'laboratorio_id' as laboratorio_id
      from req, v where jsonb_typeof(v.labs -> req.k) = 'object'
  ), y as materialized (
    select x.*, app.fecha_merida(x.tomado_en) + cfg.dias as vence_el,
           app.lab_dias_restantes(x.tomado_en, cfg.dias, now()) as restantes
      from x, cfg
  )
  select jsonb_build_object(
    'aplica', pg_temp.vigencia_aplica(e),
    'dias', (select dias from cfg),
    'labs', coalesce((select jsonb_object_agg(y.k, jsonb_build_object(
                        'tomado_en', y.tomado_en, 'laboratorio_id', y.laboratorio_id,
                        'vence_el', y.vence_el, 'restantes', y.restantes)) from y), '{}'::jsonb),
    'vence_el', (select min(y.vence_el) from y),
    'restantes', (select min(y.restantes) from y),
    'vencidos', coalesce((select jsonb_agg(y.k order by y.o) from y where y.restantes < 0), '[]'::jsonb))
$function$
;

create function pg_temp.vigencia_aplica(e estancias)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select e.requiere_protocolo and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion')
     and not exists (select from public.cirugias c where c.estancia_id = e.id and c.estado = 'realizada')
$function$
;

create function pg_temp.protocolo_para_programar(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  motivos text[] := '{}';
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_object('cumple', false, 'motivos', jsonb_build_array('No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    motivos := motivos || case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end;
  end if;
  for m in select * from jsonb_array_elements(pg_temp.semaforo_prequirurgico(e) -> 'motivos') loop
    motivos := motivos || (m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  for t in select distinct x.tipo::text from public.pendientes x
            where x.estancia_id = e.id and x.estado = 'abierto'
              and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
            order by 1 loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    motivos := motivos || case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end;
  end loop;
  return jsonb_build_object('cumple', cardinality(motivos) = 0, 'motivos', to_jsonb(motivos));
end $function$
;

create function pg_temp.avisos_programacion(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  hb numeric := (app.censo_labs_vigentes(e.id) #>> '{hb,valor}')::numeric;
  avisos jsonb := '[]'::jsonb;
  v jsonb;
  t text;
  c text;
begin
  if hb is not null and hb < (cfg ->> 'hb_baja')::numeric then
    avisos := avisos || to_jsonb(format(
      'La última hemoglobina registrada es menor de %s. Actualice el dato; riesgo alto de suspensión.', cfg ->> 'hb_baja'));
  end if;
  foreach t in array array['vpo', 'vpa'] loop
    v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
    c := nullif(trim(v ->> 'nota'), '');
    if v ->> 'resultado' = 'condicionada' then
      c := coalesce(c, nullif(trim(v ->> 'riesgo'), ''));
      avisos := avisos || to_jsonb(upper(t) || ' apto con recomendación' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'no_apto' then
      avisos := avisos || to_jsonb(upper(t) || ' no apto' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'apto' and c is not null then
      avisos := avisos || to_jsonb(upper(t) || ': ' || c);
    end if;
  end loop;
  return avisos;
end $function$
;

create function pg_temp.programar_json(e estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al condicionarse y al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', pg_temp.protocolo_para_programar(e),
    'confirmado_en', p.datos ->> 'confirmado_en',
    'confirmado_por', (select m.nombre_completo from public.personal m
                        where m.id = (p.datos ->> 'confirmado_por')::uuid),
    'faltantes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                          'faltante', x.datos ->> 'faltante', 'creado_en', x.creado_en)
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb),
    'veces_condicionado', (
      select count(*) from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo = 'condicionado'
         and not exists (select from public.programar_eventos d where d.deshace_id = v.id)),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'tipo', v.tipo, 'origen', v.origen, 'faltantes', to_jsonb(v.faltantes),
               'otro_texto', v.otro_texto, 'pidio', v.pidio, 'pidio_otro', v.pidio_otro,
               'motivos', to_jsonb(v.motivos), 'creado_en', v.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = v.creado_por),
               'deshecho', exists (select from public.programar_eventos d where d.deshace_id = v.id),
               'puede_deshacer', v.tipo = 'condicionado' and v.origen = 'manual'
                                 and v.creado_en > now() - interval '10 minutes'
                                 and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
                                 and app.es_mio_o_jefe(v.creado_por))
             order by v.secuencia)
        from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo <> 'deshecho'), '[]'::jsonb))
    from public.pendientes p
   where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$function$
;

create function pg_temp.cirugia_hb_control(c cirugias)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select coalesce(
    c.mayor_medico,
    coalesce((select p.hb_control from public.cat_procedimientos p
               where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id)), false)
      or app.cie10_en_lista(coalesce(c.diagnostico_cie10,
                                     (select e.diagnostico_cie10 from public.estancias e where e.id = c.estancia_id)),
                            app.config_censo(c.servicio_id) -> 'hb_control_cie10'))
$function$
;

create function pg_temp.programar_condicion_viva(p pendientes, e estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  with r as materialized (select pg_temp.protocolo_para_programar(e) as r),
  f as (select exists (select from public.pendientes x
                        where x.estancia_id = e.id and x.estado = 'abierto'
                          and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text) as faltan)
  select jsonb_build_object(
    'condicion', case when (r.r ->> 'cumple')::boolean and not f.faltan then 'listo' else 'condicionado' end,
    'motivos', coalesce(r.r -> 'motivos', '[]'::jsonb))
    from r, f
$function$
;

create function pg_temp.programacion_servicio()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la programación del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'programar', coalesce((
      select jsonb_agg(fila order by fila ->> 'nacio_en', fila ->> 'pendiente_id')
        from (
          select jsonb_build_object(
                   'pendiente_id', p.id, 'estancia_id', e.id, 'cama', e.cama, 'cama_ajena', e.cama_ajena,
                   'nombre', pa.nombre_completo,
                   'diagnostico', jsonb_build_object(
                     'cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto, 'lado', e.lado,
                     'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10)),
                   'nacio_en', p.nacio_en,
                   'condicion', viva ->> 'condicion',
                   'motivos', viva -> 'motivos',
                   'confirmado_en', p.datos ->> 'confirmado_en',
                   -- Desde cuándo está listo: el último "nace"/"listo" del linaje (si la base aún lo
                   -- tiene condicionado y ya cumple, desde ahora).
                   'listo_desde', case when viva ->> 'condicion' = 'listo' then
                     case when coalesce(p.datos ->> 'condicion', 'listo') = 'listo' then coalesce(ev.ultimo_listo, p.nacio_en)
                          else now() end end,
                   -- Desde cuándo está condicionado: el primer condicionamiento (no deshecho) después
                   -- del último "listo"; si solo lo sabe la lectura (vencieron los labs y aún no
                   -- corre la sincronización), desde que vencieron.
                   'condicionado_desde', case when viva ->> 'condicion' = 'condicionado' then
                     coalesce(ev.condicionado_desde,
                              case when jsonb_array_length(vig -> 'vencidos') > 0 then
                                ((select min((x.value ->> 'vence_el')::date) from jsonb_each(vig -> 'labs') x
                                   where (x.value ->> 'restantes')::integer < 0) + 1)::timestamp
                                  at time zone 'America/Merida' end,
                              now()) end,
                   'pidio', ev.pidio, 'pidio_otro', ev.pidio_otro,
                   'faltantes', coalesce((
                     select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                                         'faltante', x.datos ->> 'faltante', 'nacio_en', x.nacio_en,
                                                         'pidio', x.datos ->> 'pidio', 'pidio_otro', x.datos ->> 'pidio_otro')
                                      order by x.nacio_en, x.id)
                       from public.pendientes x
                      where x.estancia_id = e.id and x.estado = 'abierto'
                        and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb)) as fila
            from public.pendientes p
            join public.estancias e on e.id = p.estancia_id
            join public.pacientes pa on pa.id = e.paciente_id
            -- offset 0: cada cálculo una sola vez por renglón (sin él, el planificador sustituye
            -- la expresión en cada uso y la repite).
            cross join lateral (select pg_temp.programar_condicion_viva(p, e) as viva, pg_temp.vigencia_labs(e) as vig
                                offset 0) c
            cross join lateral (
              with linaje as (
                select v.* from public.programar_eventos v
                 where v.pendiente_id in (select y.id from public.pendientes y
                                           where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                             and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
                   and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
              ), ul as (select max(l.creado_en) as en from linaje l where l.tipo in ('nace', 'listo'))
              select (select en from ul) as ultimo_listo,
                     (select min(l.creado_en) from linaje l
                       where l.tipo = 'condicionado' and l.creado_en >= coalesce((select en from ul), '-infinity')) as condicionado_desde,
                     (select l.pidio from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio,
                     (select l.pidio_otro from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio_otro
            ) ev
           where p.servicio_id = v_servicio and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
             and e.egreso_en is null and e.invalidada_en is null
        ) t), '[]'::jsonb));
end $function$
;

create function pg_temp.pendientes_antiguos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
begin
  -- 0370 abrió SOLO la puerta al personal del piso (el cuerpo no cambió): la copia lleva la
  -- puerta vigente para que se siga comparando el cuerpo, renglón por renglón, como cada sesión.
  if v_servicio is null or not (app.es_jefe() or app.ambito() = 'personal') then
    raise exception 'Solo el personal del piso ve los pendientes antiguos del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
               'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo), 'descripcion', x.descripcion,
               'origen', x.origen, 'del_jefe', x.del_jefe,
               'creado_en', x.creado_en, 'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
               'proceso_desde', x.proceso_desde,
               'condicion', case when x.tipo = 'programar_cirugia'
                                 then pg_temp.programar_condicion_viva(x, e) ->> 'condicion' end,
               'creado_por', case when x.creado_por is not null then jsonb_build_object(
                 'id', x.creado_por,
                 'nombre', (select m.nombre_completo from public.personal m where m.id = x.creado_por)) end)
             order by x.nacio_en, x.id)
        from public.pendientes x
        join public.estancias e on e.id = x.estancia_id
        join public.pacientes pa on pa.id = e.paciente_id
       where x.servicio_id = v_servicio and x.estado = 'abierto'
         and e.egreso_en is null and e.invalidada_en is null
         -- "A cargo de otro servicio" es un estado del paciente con su actualización diaria, no un
         -- trabajo por hacer: no entra.
         and x.tipo <> 'a_cargo_otro_servicio'), '[]'::jsonb));
end $function$
;

create function pg_temp.puede_anular_ingreso(e estancias)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select coalesce(app.es_jefe(), false)
      or case when e.ingresado_por is not null then e.ingresado_por = app.personal_actual()
              else e.ingresado_sesion is not null and e.ingresado_sesion = auth.uid() end
$function$
;

create function pg_temp.puede_anular_pendiente(x pendientes)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select x.estado = 'abierto'
     and x.tipo not in ('a_cargo_otro_servicio', 'envio_tercer_nivel')
     and (app.es_jefe()
          or (not pg_temp.pendiente_nace_solo(x) and x.nacio_de is null
              and x.creado_por is not null and x.creado_por = app.personal_actual()
              and now() < x.creado_en + interval '10 minutes'))
$function$
;

create function pg_temp.pendiente_anulable_hasta(x pendientes)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select case when not app.es_jefe() and pg_temp.puede_anular_pendiente(x)
              then x.creado_en + interval '10 minutes' end
$function$
;

create function pg_temp.pendiente_nuevo(x pendientes)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select x.origen = 'manual' and x.estado = 'abierto' and x.visto_en is null
     and app.personal_actual() is not null
     and x.creado_por is distinct from app.personal_actual()
     and not exists (select from public.pendientes_vistos v
                      where v.pendiente_id = x.id and v.personal_id = app.personal_actual())
$function$
;

create function pg_temp.pendiente_nace_solo(x pendientes)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select x.origen <> 'manual'
      or x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
                    'tomar_tsh', 'rx_control', 'hb_posquirurgica', 'codigo_cie10', 'complemento_diagnostico',
                    'preguntar_cronicas', 'preguntar_alergias', 'preguntar_anticoagulante',
                    'a_cargo_otro_servicio', 'envio_tercer_nivel')
$function$
;

create function pg_temp.normalizar_cie10(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE STRICT
AS $function$
  select case when length(c) > 3 then left(c, 3) || '.' || substr(c, 4) else nullif(c, '') end
    from (select upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')) as c) x
$function$
;

create function pg_temp.cie10_empieza_con(codigo text, prefijo text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE STRICT
AS $function$
  select replace(pg_temp.normalizar_cie10(codigo), '.', '')
         like replace(pg_temp.normalizar_cie10(prefijo), '.', '') || '%'
$function$
;


set local check_function_bodies = on;

-- ── Ayudantes ─────────────────────────────────────────────────────────────────────
create function pg_temp.como(usuario uuid, sesion uuid default null) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', case when usuario is null then '' else
           jsonb_build_object('sub', usuario, 'session_id', sesion)::text end, true) $$;

create function pg_temp.ingresar(nombre text, nss text, cama text, cie10 text, cronicas text[],
                                 protocolo boolean, hace interval) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_cie10 => cie10,
    p_diagnostico_texto => 'Fractura de prueba', p_lado => 'derecho', p_cama => cama, p_requiere_protocolo => protocolo,
    p_ingreso_en => now() - hace, p_edad_al_ingreso => 64, p_comorbilidades => cronicas,
    p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;

-- Un dispositivo del servicio (sesión vigente) con el ámbito dado y, si se da, la persona declarada.
create function pg_temp.dispositivo(servicio uuid, ambito public.ambito_acceso, persona uuid) returns uuid
language plpgsql as $$
declare
  v_disp uuid := gen_random_uuid();
  v_enlace uuid := gen_random_uuid();
  v_unidad uuid := (select s.unidad_id from public.servicios s where s.id = servicio);
begin
  insert into auth.users (id, is_anonymous) values (v_disp, true);
  -- Un enlace vigente por servicio y ámbito: se usa el que haya.
  select x.id into v_enlace from privado.enlaces_acceso x
   where x.servicio_id = servicio and x.ambito = dispositivo.ambito order by x.id limit 1;
  if not found then
    v_enlace := gen_random_uuid();
    insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash)
      values (v_enlace, servicio, v_unidad, ambito, sha256(convert_to(v_enlace::text, 'UTF8')));
  end if;
  insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, personal_declarado_id, nombre_fijo)
    values (v_disp, servicio, v_unidad, ambito, v_enlace, persona, persona is not null);
  return v_disp;
end $$;

create temp table resultados (caso text, que text, iguales boolean, detalle text);
create temp table ajenas (servicio uuid, estancias uuid[]);

-- Compara, en la sesión actual, lo de antes contra lo de ahora. Devuelve lo que se comparó.
create function pg_temp.comparar(caso text, por_renglon boolean) returns int language plpgsql as $$
declare
  q text; a text; b text; ea text; eb text; n int := 0;
  e public.estancias; c public.cirugias; x public.pendientes;
begin
  -- entrega_de_guardia ya no se compara: 0330 la cambió a propósito (graves primero y sin
  -- repetir, «vigilar» por paciente); su forma nueva se prueba en 330_entrega_clinica.sql.
  foreach q in array array['censo_del_dia', 'hoy_en_el_piso', 'programacion_servicio', 'pendientes_antiguos'] loop
    a := null; b := null; ea := null; eb := null;
    begin execute format('select pg_temp.%I()::text', q) into a; exception when others then ea := sqlstate || ' ' || sqlerrm; end;
    begin execute format('select app.%I()::text', q) into b; exception when others then eb := sqlstate || ' ' || sqlerrm; end;
    insert into resultados values (caso, q, a is not distinct from b and ea is not distinct from eb,
                                   coalesce(ea, length(a)::text) || ' / ' || coalesce(eb, length(b)::text));
    n := n + 1;
  end loop;
  if not por_renglon then
    return n;
  end if;
  for e in select * from public.estancias loop
    insert into resultados values
      (caso, 'censo_fila ' || e.id, pg_temp.censo_fila(e)::text is not distinct from app.censo_fila(e)::text, null),
      (caso, 'semaforo ' || e.id, pg_temp.semaforo_prequirurgico(e)::text is not distinct from app.semaforo_prequirurgico(e)::text, null),
      (caso, 'vigencia ' || e.id, pg_temp.vigencia_labs(e)::text is not distinct from app.vigencia_labs(e)::text
                                  and pg_temp.vigencia_aplica(e) is not distinct from app.vigencia_aplica(e), null),
      (caso, 'protocolo ' || e.id, pg_temp.protocolo_para_programar(e)::text is not distinct from app.protocolo_para_programar(e)::text, null),
      (caso, 'avisos ' || e.id, pg_temp.avisos_programacion(e)::text is not distinct from app.avisos_programacion(e)::text, null),
      (caso, 'programar ' || e.id, pg_temp.programar_json(e)::text is not distinct from app.programar_json(e)::text, null),
      (caso, 'anular ingreso ' || e.id, pg_temp.puede_anular_ingreso(e) is not distinct from app.puede_anular_ingreso(e), null);
    n := n + 7;
  end loop;
  for c in select * from public.cirugias loop
    insert into resultados values
      (caso, 'hb_control ' || c.id, pg_temp.cirugia_hb_control(c) is not distinct from app.cirugia_hb_control(c), null);
    n := n + 1;
  end loop;
  for x in select * from public.pendientes loop
    insert into resultados values
      (caso, 'pendiente ' || x.id,
       pg_temp.puede_anular_pendiente(x) is not distinct from app.puede_anular_pendiente(x)
       and pg_temp.pendiente_anulable_hasta(x) is not distinct from app.pendiente_anulable_hasta(x)
       and pg_temp.pendiente_nuevo(x) is not distinct from app.pendiente_nuevo(x)
       and pg_temp.pendiente_nace_solo(x) is not distinct from app.pendiente_nace_solo(x), null);
    if x.tipo = 'programar_cirugia' then
      insert into resultados
        select caso, 'condicion viva ' || x.id,
               pg_temp.programar_condicion_viva(x, s)::text is not distinct from app.programar_condicion_viva(x, s)::text, null
          from public.estancias s where s.id = x.estancia_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

grant execute on all functions in schema pg_temp to public;
grant select, insert on resultados, ajenas to authenticated;

-- ── Estructura ────────────────────────────────────────────────────────────────────
do $$
begin
  assert (select bool_and(not p.prosecdef and p.provolatile = 's')
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('censo_filas', 'censo_reglas', 'censo_del_dia', 'entrega_de_guardia')),
         'las lecturas siguen siendo SECURITY INVOKER (la RLS decide) y STABLE';
  assert has_function_privilege('authenticated', 'app.censo_filas(uuid[])', 'EXECUTE')
     and not has_function_privilege('anon', 'app.censo_filas(uuid[])', 'EXECUTE')
     and has_function_privilege('authenticated', 'app.censo_reglas(uuid[])', 'EXECUTE')
     and not has_function_privilege('anon', 'app.censo_reglas(uuid[])', 'EXECUTE')
     and not has_function_privilege('anon', 'app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])', 'EXECUTE')
     and not has_function_privilege('anon', 'app.personal_actual()', 'EXECUTE'), 'grants';
  -- Las que se incrustan en la lectura no llevan SET ni SECURITY DEFINER (si no, no se incrustan).
  assert (select bool_and(p.proconfig is null and not p.prosecdef and p.proretset)
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('programar_json_de', 'pendiente_nuevo_de', 'cirugia_hb_control_de')),
         'incrustables (conjuntos)';
  assert (select bool_and(p.proconfig is null and not p.prosecdef and not p.proretset)
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('puede_anular_pendiente_de', 'pendiente_anulable_hasta_de',
                                                     'puede_anular_ingreso_de', 'vigencia_aplica_de', 'pendiente_nace_solo')),
         'incrustables (expresiones)';
  assert (select bool_and(p.proconfig is null and not p.proisstrict and p.provolatile = 'i')
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('normalizar_cie10', 'cie10_empieza_con')), 'cie10 incrustables';
end $$;

-- CIE-10: mismas respuestas que antes, también con nulos, vacíos y basura.
do $$
declare v_malos int;
begin
  with t (x) as (
    select unnest(array[null, '', '  ', 's72', 'S72', 'S72.0', 's72.01x', 'S-72_01', 'ñS7 2', 'S7', 'M16', 'T84.6',
                        'a', 'abcdefg', '12345', 'S72.', '.S72', 'S82.1'])
    union select d.cie10 from public.cat_diagnosticos d
  )
  select count(*) into v_malos from t a cross join (select x from t limit 40) b
   where app.normalizar_cie10(a.x) is distinct from pg_temp.normalizar_cie10(a.x)
      or app.cie10_empieza_con(a.x, b.x) is distinct from pg_temp.cie10_empieza_con(a.x, b.x);
  assert v_malos = 0, 'cie10 distinto en ' || v_malos || ' casos';
end $$;

-- ── Datos: dos unidades propias ───────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000230a1', 'Hospital censo A'),
  ('00000000-0000-0000-0000-0000000230a2', 'Hospital censo B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000230b1', '00000000-0000-0000-0000-0000000230a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000230b2', '00000000-0000-0000-0000-0000000230a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000230b1', '00000000-0000-0000-0000-0000000230a1', 3, '{}'),
  ('00000000-0000-0000-0000-0000000230b2', '00000000-0000-0000-0000-0000000230a2', 2,
   '{"censo": {"vigencia_labs_dias": 20, "hb_baja": 11}}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000230a1'::uuid, '00000000-0000-0000-0000-0000000230b1'::uuid, 'A' || n, n
    from generate_series(1, 3) n
  union all
  select '00000000-0000-0000-0000-0000000230a2'::uuid, '00000000-0000-0000-0000-0000000230b2'::uuid, 'B' || n, n
    from generate_series(1, 2) n;
insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad, hb_control) values
  ('00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', 'Osteosíntesis de prueba', 'cadera', 'mayor', true);
insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo) values
  ('00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', 'Cadera de prueba', '{S72}', 24, 48);
insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias) values
  ('00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', 'S72', 5),
  ('00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', 'S72.0', 6);
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000230f1', false), ('00000000-0000-0000-0000-0000000230f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000230e1', '00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1',
   'jefe', 'Jefe Censo A', '00000000-0000-0000-0000-0000000230f1', true),
  ('00000000-0000-0000-0000-0000000230e2', '00000000-0000-0000-0000-0000000230a2', '00000000-0000-0000-0000-0000000230b2',
   'jefe', 'Jefe Censo B', '00000000-0000-0000-0000-0000000230f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000230c1', '00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', 'residente', 'Residente Censo A'),
  ('00000000-0000-0000-0000-0000000230c2', '00000000-0000-0000-0000-0000000230a2', '00000000-0000-0000-0000-0000000230b2', 'residente', 'Residente Censo B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000230c1', '00000000-0000-0000-0000-0000000230a1', '00000000-0000-0000-0000-0000000230b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000230c2', '00000000-0000-0000-0000-0000000230a2', '00000000-0000-0000-0000-0000000230b2', null, 'R3');
insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values
  ('00000000-0000-0000-0000-0000000230aa', '00000000-0000-0000-0000-0000000230f1');

do $$
declare
  e1 uuid; e2 uuid; e3 uuid; e4 uuid; e5 uuid; e6 uuid; e7 uuid; b1 uuid; b2 uuid;
  v_p uuid; v_res uuid;
begin
  -- Unidad A, como su jefe (con segundo factor verificado).
  perform pg_temp.como('00000000-0000-0000-0000-0000000230f1', '00000000-0000-0000-0000-0000000230aa');
  e1 := pg_temp.ingresar('Uno A', '9930700001', 'A1', 'S72.0', '{diabetes,tiroides}', true, interval '30 hours');
  perform app.fn_capturar_laboratorios(p_estancia => e1, p_hb => 9.1, p_tp_seg => 16, p_plaquetas => 120000,
    p_glucosa => 250, p_tsh => 6, p_tomado_en => now() - interval '20 hours', p_contexto => 'prequirurgico');
  perform app.fn_capturar_valoracion(e1, 'vpo', 'no_apto', p_riesgo => 'Goldman III', p_nota => 'Soplo sin estudiar');
  perform app.fn_capturar_valoracion(e1, 'vpa', 'condicionada', p_riesgo => 'ASA III');
  perform app.fn_crear_pendiente(e1, 'otro', 'Pendiente que pidió el jefe');
  perform app.fn_marcar_grave(e1, true, 'Inestable');

  e2 := pg_temp.ingresar('Dos A', '9930700002', null, 'S82.1', '{}', true, interval '3 hours');

  e3 := pg_temp.ingresar('Tres A', '9930700003', 'A2', 'S82.1', '{}', true, interval '50 hours');
  perform app.fn_capturar_laboratorios(p_estancia => e3, p_hb => 13.2, p_tp_seg => 12, p_plaquetas => 230000,
    p_glucosa => 92, p_tomado_en => now() - interval '40 hours', p_contexto => 'prequirurgico');
  perform app.fn_capturar_valoracion(e3, 'vpo', 'apto', p_nota => 'Continuar antihipertensivo');
  perform app.fn_capturar_valoracion(e3, 'vpa', 'apto');
  for v_p in select x.id from public.pendientes x where x.estancia_id = e3 and x.estado = 'abierto'
                and x.tipo in ('ecg', 'rx_torax', 'rx_lesion') loop
    perform app.fn_resolver_pendiente(v_p);
  end loop;
  v_p := (select x.id from public.pendientes x where x.estancia_id = e3 and x.estado = 'abierto' and x.tipo = 'programar_cirugia');
  if v_p is not null then
    perform app.fn_condicionar_programar(v_p, array['material'], p_pidio => 'cirujano');
  end if;

  e4 := pg_temp.ingresar('Cuatro A', '9930700004', 'A3', 'S52.5', '{}', false, interval '20 hours');
  perform app.fn_sale_de_unidad(e4, 'Tomografía', 'estudio', p_salio_en => now() - interval '2 hours', p_guarda_cama => true);

  e5 := pg_temp.ingresar('Cinco A', '9930700005', null, 'S12.2', '{}', false, interval '60 hours');
  perform app.fn_a_cargo_otro_servicio(e5, 'Manejo por Medicina Interna', 'Medicina Interna');
  perform app.fn_actualizacion_diaria(e5, 'sigue_igual', 'Sin cambios');

  e6 := pg_temp.ingresar('Seis A', '9930700006', null, 'S72.1', '{}', true, interval '70 hours');
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, diagnostico_cie10,
                               procedimiento_planeado_id, procedimiento_realizado_id, estado, cerrada_en, cerrada_por,
                               fue_la_planeada, sangrado, sangrado_ml, paciente_estable, entrada_quirofano, salida_quirofano,
                               modalidad)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', now() - interval '60 hours', e.diagnostico_cie10,
         p.id, p.id, 'realizada', now() - interval '20 hours', '00000000-0000-0000-0000-0000000230e1',
         true, 'moderado', 300, true, now() - interval '23 hours', now() - interval '21 hours', 'hospitalizacion'
    from public.estancias e cross join public.cat_procedimientos p
   where e.id = e6 and p.servicio_id = e.servicio_id;

  e7 := pg_temp.ingresar('Siete A', '9930700007', null, 'S93.0', '{}', false, interval '10 hours');
  perform app.fn_egresar_censo(e7, 'alta', 'propios_medios');

  -- Lo que hace el residente desde su dispositivo: un pendiente suyo (nuevo para el jefe) y ver
  -- los del paciente Uno (ya no son nuevos para él).
  v_res := pg_temp.dispositivo('00000000-0000-0000-0000-0000000230b1', 'personal', '00000000-0000-0000-0000-0000000230c1');
  perform pg_temp.como(v_res);
  perform app.fn_crear_pendiente(e3, 'otro', 'Pendiente que pidió el residente');
  perform app.fn_marcar_pendientes_vistos(e1);

  -- Unidad B, como su jefe (sin segundo factor).
  perform pg_temp.como('00000000-0000-0000-0000-0000000230f2');
  b1 := pg_temp.ingresar('Uno B', '9930700011', 'B1', 'S72.0', '{diabetes}', true, interval '12 hours');
  perform app.fn_capturar_laboratorios(p_estancia => b1, p_hb => 10.5, p_tp_seg => 13, p_plaquetas => 180000,
    p_glucosa => 140, p_tomado_en => now() - interval '10 hours', p_contexto => 'prequirurgico');
  perform app.fn_crear_pendiente(b1, 'otro', 'Pendiente de la unidad B');
  b2 := pg_temp.ingresar('Dos B', '9930700012', null, 'S42.2', '{}', true, interval '5 hours');
  perform pg_temp.como(null);
end $$;

-- ── Casos: cada servicio con jefe que haya en la base, cada tipo de sesión ─────────
do $$
declare
  s record;
  v_disp uuid;
  v_sesion uuid;
  v_n int;
  v_res uuid;
  v_ajenas uuid[];
begin
  for s in select sv.id, j.auth_user_id as jefe, j.requiere_segundo_factor as factor
             from public.servicios sv
             join public.personal j on j.servicio_id = sv.id and j.tipo = 'jefe' and j.activo and j.auth_user_id is not null
            order by sv.creado_en, sv.id loop
    v_ajenas := array(select e.id from public.estancias e where e.servicio_id <> s.id);
    v_res := (select r.id from public.personal r where r.servicio_id = s.id and r.tipo = 'residente' and r.activo
               order by r.nombre_completo, r.id limit 1);

    -- Jefe (con su segundo factor, si lo pide).
    v_sesion := gen_random_uuid();
    if s.factor then
      insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (v_sesion, s.jefe);
    end if;
    perform pg_temp.como(s.jefe, v_sesion);
    set local role authenticated;
    assert app.servicio_id() = s.id and app.ambito() = 'jefe', 'sesión de jefe ' || s.id;
    v_n := pg_temp.comparar('jefe ' || s.id, true);
    assert not exists (select from app.censo_filas(v_ajenas)) and not exists (select from app.censo_reglas(v_ajenas)),
           'el jefe de ' || s.id || ' no ve estancias de otro servicio';
    assert not exists (select from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
                        where (f ->> 'estancia_id')::uuid = any (v_ajenas)), 'censo sin pacientes ajenos';
    reset role;

    -- Dispositivo del personal con nombre declarado (residente), sin nombre, y de quirófano.
    v_disp := pg_temp.dispositivo(s.id, 'personal', v_res);
    perform pg_temp.como(v_disp);
    set local role authenticated;
    assert app.servicio_id() = s.id and app.ambito() = 'personal', 'dispositivo con nombre ' || s.id;
    v_n := pg_temp.comparar('personal con nombre ' || s.id, true);
    assert not exists (select from app.censo_filas(v_ajenas)), 'el residente no ve estancias de otro servicio';
    reset role;

    v_disp := pg_temp.dispositivo(s.id, 'personal', null);
    perform pg_temp.como(v_disp);
    set local role authenticated;
    v_n := pg_temp.comparar('personal sin nombre ' || s.id, false);
    reset role;

    v_disp := pg_temp.dispositivo(s.id, 'quirofano', null);
    perform pg_temp.como(v_disp);
    set local role authenticated;
    assert app.ambito() = 'quirofano', 'quirófano ' || s.id;
    v_n := pg_temp.comparar('quirofano ' || s.id, true);
    assert not exists (select from app.censo_filas(v_ajenas)), 'quirófano no ve estancias de otro servicio';
    reset role;
  end loop;

  perform pg_temp.como(null);
  set local role authenticated;
  v_n := pg_temp.comparar('sin sesion', false);
  reset role;
end $$;

-- ── Resultado ─────────────────────────────────────────────────────────────────────
do $$
declare
  v_malos text;
  v_total int := (select count(*) from resultados);
  v_casos int := (select count(distinct caso) from resultados);
begin
  select string_agg(caso || ': ' || que || coalesce(' (' || detalle || ')', ''), E'\n') into v_malos
    from resultados where not iguales;
  assert v_malos is null, E'Distinto de antes:\n' || v_malos;
  -- Se comparó de verdad: ambas unidades, todos los tipos de sesión, renglones con pacientes.
  assert v_casos >= 9, 'casos: ' || v_casos;
  assert (select count(*) from resultados where que like 'censo_fila %' and caso like 'jefe %') >= 9, 'renglones del jefe';
  assert (select count(*) from resultados where que like 'condicion viva %') >= 1, 'hay «Programar»';
  assert (select count(*) from resultados where que like 'hb_control %') >= 1, 'hay cirugía';
  raise notice '230: % comparaciones en % casos, todas iguales', v_total, v_casos;
end $$;

rollback;
