-- 0969 · Egresos y entrega de guardia (v1; lo encontró Ángel en staging, 12 dic).
--
-- 1. «Cómo va la guardia» no contaba egresos: app.hoy_en_el_piso() y app.guardia_anterior_del_piso()
--    traían ingresos y cirugías, nunca egresos. El egreso directo («Egresar» desde el censo) sí se
--    escribe (estancias.egreso_en), pero solo se veía en el filtro «Egresos» del censo (día natural).
--    Ahora ambas lecturas traen 'egresos' {total, lista}: cada egreso cuenta en la guardia en turno
--    cuando ocurrió (egreso_en entre las 07:00 y las 07:00 siguientes); los retirados por error no.
-- 2. La entrega de guardia (app.entrega_de_guardia) armaba ingresos, posoperados y prealtas solo con
--    los internados de ahora (egreso_en is null): el paciente de la guardia que egresó después
--    desaparecía de todas las secciones. Ahora:
--    · Ingresos, posoperados y prealtas leen también a los que egresaron durante o después de la
--      guardia; su renglón trae 'egreso' {egreso_en, egreso_tipo} para decir «ya egresó».
--    · Posoperados: la cirugía realizada en la guardia, la urgencia de Quirófano (0950) que entró en
--      ella aunque no se haya cerrado, y el ingreso posquirúrgico de la guardia. Uno por paciente.
--    · Prealtas: además de las vigentes, las que estuvieron en prealta durante la guardia y ya
--      egresaron (app: historial public.estancia_estados).
--    Los egresos de la entrega siguen siendo los de app.egresos_de_la_guardia (los de su periodo).
-- 3. «Cirugías» de «Cómo va la guardia» cuentan la urgencia de Quirófano que entró en la guardia
--    (programada hasta que se cierra, como en Quirófano).
--
-- Sin tablas nuevas ni funciones nuevas. Las lecturas siguen filtrando por el servicio de la sesión
-- (app.servicio_id()); las urgencias se leen con su servicio. No redefine nada de Quirófano.

-- ── 1. Cómo va la guardia (guardia en curso) ──
create or replace function app.hoy_en_el_piso()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id, app.config_censo(app.servicio_id()) as cfg
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta,
         app.fecha_local(app.guardia_desde(), app.zona_horaria_sesion()) as hoy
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
), egr as (
  -- Egresos de la guardia en curso: los cuenta la guardia en turno cuando ocurrió el egreso (0969).
  select e.id, pa.nombre_completo as nombre, e.cama, e.egreso_tipo, e.egreso_en
    from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and e.egreso_en >= (select desde from g) and e.egreso_en < (select hasta from g)
), cx as (
  select c.*, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre,
         (u.id is not null) as urgencia
    from public.cirugias c
    join public.pacientes pa on pa.id = c.paciente_id
    left join public.estancias e on e.id = c.estancia_id
    left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
    -- Urgencia de Quirófano (0950) que entró en esta guardia: cuenta aunque no tenga fecha programada.
    left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
          and u.entrada_en >= (select desde from g) and u.entrada_en < (select hasta from g)
   where c.servicio_id = (select id from s)
     and ((c.estado in ('programada', 'realizada') and u.id is not null)
          or (c.estado = 'programada' and cp.fecha_cirugia = (select hoy from g))
          or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano)
                >= (select desde from g) and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado = 'suspendida' and c.actualizado_en >= (select desde from g)))
), pend as (
  select app.grupo_pendiente(x.tipo) as grupo, x.id, x.tipo, x.descripcion, a.id as estancia_id, a.nombre, a.cama,
         app.pendiente_nuevo(x) as nuevo, x.del_jefe, x.creado_en, x.nacio_en, x.proceso_desde
    from public.pendientes x join act a on a.id = x.estancia_id
   where x.estado = 'abierto'
  union all
  -- "Sin actualizar hoy": a cargo de otro servicio, o en evolución desde antes de esta guardia,
  -- sin la actualización de la guardia. Un renglón por paciente: si está a cargo de otro
  -- servicio, el de ese pendiente; si solo está en evolución, pendiente_id = la estancia (no hay
  -- pendiente) con tipo "otro" y el texto "En evolución: <motivo>" (así lo pintan las pantallas
  -- sin cambiar; no se resuelve aquí sino con la actualización diaria).
  select 'sin_actualizar_hoy', a.id, 'otro'::public.tipo_pendiente,
         coalesce((select left('Manejo conjunto con ' || m.servicio_conjunto, 300) from public.manejos_conjuntos m
                    where m.estancia_id = a.id and m.concluido_en is null),
                  'En evolución' || coalesce(': ' || a.estado_motivo, '')),
         a.id, a.nombre, a.cama, false, false, null::timestamptz, null::timestamptz, null::timestamptz
    from act a
   where (a.estado = 'en_evolucion' and a.estado_desde < (select desde from g)
          or exists (select from public.manejos_conjuntos m where m.estancia_id = a.id and m.concluido_en is null))
     and not exists (select from public.pendiente_actualizaciones u
                      where u.anulada_en is null and u.estancia_id = a.id and u.fecha_bitacora = (select hoy from g))
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', hoy, 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'guardia_anterior', app.guardia_anterior_del_piso(),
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
  'egresos', jsonb_build_object(
    'total', (select count(*) from egr),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                           'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                        order by x.egreso_en) from egr x), '[]'::jsonb)),
  'cirugias_hoy', jsonb_build_object(
    'programadas', (select count(*) from cx where fecha_cirugia = (select hoy from g) or urgencia),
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
                              where app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now()) = 'listo_para_alta'),
                            '[]'::jsonb),
    'altas_detenidas', coalesce((select jsonb_agg(jsonb_build_object(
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
$function$;

-- ── 1b. La guardia anterior (mientras no se entrega) ──
create or replace function app.guardia_anterior_del_piso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v jsonb;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    return null;
  end if;
  v_dia := app.dia_de_guardia_de(v_servicio, now()) - 1;
  v_desde := app.inicio_de_guardia(v_servicio, v_dia);
  v_hasta := app.inicio_de_guardia(v_servicio, v_dia + 1);
  with ingresos as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,
           (select count(*) from public.pendientes x
             where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto') as pendientes
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.ingreso_en >= v_desde and e.ingreso_en < v_hasta
  ), egr as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.egreso_tipo, e.egreso_en
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.egreso_tipo is distinct from 'registro_invalido'
       and e.egreso_en >= v_desde and e.egreso_en < v_hasta
  ), cx as (
    select c.id, c.estancia_id, c.estado, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre,
           (u.id is not null) as urgencia,
           coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto,
                    (select p.nombre from public.cat_procedimientos p
                      where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id))) as procedimiento
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
      left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = v_servicio
            and u.entrada_en >= v_desde and u.entrada_en < v_hasta
     where c.servicio_id = v_servicio
       and ((c.estado in ('programada', 'realizada') and u.id is not null)
            or (c.estado = 'programada' and cp.fecha_cirugia = v_dia)
            or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano) >= v_desde
                and coalesce(c.entrada_quirofano, c.salida_quirofano) < v_hasta)
            or (c.estado = 'suspendida' and c.actualizado_en >= v_desde and c.actualizado_en < v_hasta))
  )
  select jsonb_build_object(
    'fecha', v_dia,
    'desde', v_desde,
    'hasta', v_hasta,
    'ingresos', jsonb_build_object(
      'total', (select count(*) from ingresos),
      'con_pendientes', (select count(*) from ingresos where pendientes > 0),
      'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                     and not exists (select from public.salidas_de_unidad x
                                      where x.estancia_id = i.id and x.cierre is null)),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                 'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena,
                                 'ingreso_en', i.ingreso_en, 'pendientes', i.pendientes,
                                 'egresado', i.egreso_en is not null)
                               order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
    'egresos', jsonb_build_object(
      'total', (select count(*) from egr),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                             'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                          order by x.egreso_en) from egr x), '[]'::jsonb)),
    'cirugias', jsonb_build_object(
      'programadas', (select count(*) from cx where fecha_cirugia = v_dia or urgencia),
      'realizadas', (select count(*) from cx where estado = 'realizada'),
      'suspendidas', (select count(*) from cx where estado = 'suspendida'),
      'por_operar', (select count(*) from cx where estado = 'programada'),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre,
                                 'cama', c.cama, 'estado', c.estado, 'procedimiento', c.procedimiento)
                               order by c.estado, c.nombre) from cx c), '[]'::jsonb)))
    into v;
  return v;
end $function$;

-- ── 2. Entrega de guardia ──
create or replace function app.entrega_de_guardia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), g as (
  select p.desde, p.hasta, p.corte from app.periodo_de_la_entrega() p
), vig as (
  select app.vigilar_del_relevo() as m
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), rel as materialized (
  -- Los de la guardia aunque ya hayan egresado (0969): egresó durante o después de la guardia.
  select e.* from public.estancias e
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and (e.egreso_en is null or e.egreso_en >= (select desde from g))
), graves as materialized (
  -- Todos los graves del servicio, caigan o no en otra sección (entrevista del 2 dic, punto 10).
  select e.* from act e where e.grave
), ingresos as materialized (
  select e.* from rel e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  -- Uno por paciente: la cirugía realizada en la guardia, la urgencia de Quirófano (0950) que entró
  -- en ella aunque no se haya cerrado, o el ingreso posquirúrgico de la guardia (0969).
  select distinct on (x.id) x.id, x.entrada_quirofano, x.extra
    from (
      select e.id, coalesce(c.entrada_quirofano, c.salida_quirofano, u.entrada_en) as entrada_quirofano,
             jsonb_build_object('cirugia_guardia', jsonb_build_object(
               'cirugia_id', c.id,
               'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                         c.procedimiento_planeado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
               'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
               'paciente_estable', c.paciente_estable,
               'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por))) as extra,
             0 as prioridad
        from public.cirugias c
        join rel e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
        left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
              and u.entrada_en >= (select desde from g) and u.entrada_en < (select hasta from g)
       where (c.estado = 'realizada'
              and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
              and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado in ('programada', 'realizada') and u.id is not null)
      union all
      select e.id, e.ingreso_en, '{}'::jsonb, 1
        from rel e
       where e.via_ingreso = 'posquirurgico'
         and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
    ) x
   order by x.id, x.prioridad, x.entrada_quirofano desc nulls last
), altas as materialized (
  select e.* from act e
   where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'listo_para_alta'
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
  union all
  -- Estuvo en prealta durante la guardia y ya egresó (0969): sale aunque se haya ido de día.
  select e.* from rel e
   where e.egreso_en is not null
     and exists (select from public.estancia_estados h
                  where h.estancia_id = e.id and h.servicio_id = e.servicio_id and h.estado = 'prealta'
                    and h.desde < least(e.egreso_en, (select hasta from g))
                    and coalesce(h.hasta, 'infinity') > (select desde from g))
), detenidos as materialized (
  select e.* from act e where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'alta_demorada' or e.envio_tercer_nivel
), fuera as materialized (
  select e.id, e.cama, e.ingreso_en, fa.salio_en, fg.lista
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
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), programados as materialized (
  -- Todos los que se operan el día que empieza (la fecha del corte); las recomendaciones llegan
  -- ya escritas, como «qué vigilar» (0452, 0466).
  select e.* from act e
   where exists (select from public.cirugias c
                   join public.cirugia_preparacion cp on cp.cirugia_id = c.id
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada'
                    and cp.fecha_cirugia = (select corte from g))
), filas as materialized (
  select f.estancia_id,
         f.fila || jsonb_build_object('vigilar', (select m from vig) -> f.estancia_id::text,
                                      'egreso', case when e.egreso_en is not null then
                                        jsonb_build_object('egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo) end) as fila
    from app.censo_filas(array(select id from graves union select id from ingresos
                               union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios union select id from programados)) f
    join public.estancias e on e.id = f.estancia_id
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_local(desde, app.zona_horaria_sesion()),
                                        'desde', desde, 'hasta', hasta, 'corte', corte) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'graves', 'titulo', 'Graves', 'pacientes', coalesce((
      select jsonb_agg(
               (select f.fila from filas f where f.estancia_id = e.id)
               || coalesce((select p.extra from posoperados p where p.id = e.id
                             order by p.entrada_quirofano desc nulls last limit 1), '{}'::jsonb)
               || coalesce((select jsonb_build_object('salidas_guardia', x.lista) from fuera x where x.id = e.id), '{}'::jsonb)
               || coalesce((select jsonb_build_object('laboratorios_guardia', x.lista) from laboratorios x where x.id = e.id), '{}'::jsonb)
               || jsonb_build_object('tambien', to_jsonb(array_remove(array[
                    case when exists (select from ingresos x where x.id = e.id) then 'ingresos' end,
                    case when exists (select from posoperados x where x.id = e.id) then 'posoperados' end,
                    case when exists (select from altas x where x.id = e.id) then 'altas' end,
                    case when exists (select from prealtas x where x.id = e.id) then 'prealtas' end,
                    case when exists (select from detenidos x where x.id = e.id) then 'detenidos' end,
                    case when exists (select from fuera x where x.id = e.id) then 'fuera' end,
                    case when exists (select from laboratorios x where x.id = e.id) then 'laboratorios' end,
                    case when exists (select from programados x where x.id = e.id) then 'programados' end
                  ], null)))
               order by e.cama nulls last, e.ingreso_en)
        from graves e), '[]'::jsonb)),
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.ingreso_en)
        from ingresos e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'programados', 'titulo', 'Se operan hoy', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id)
                       || jsonb_build_object('otras_recomendaciones', coalesce((
                            select jsonb_agg(jsonb_build_object('quien', u.quien, 'texto', u.motivo)
                                             order by u.orden)
                              from public.valoracion_vueltas u
                             where u.estancia_id = e.id and u.servicio_id = e.servicio_id
                               and u.anulada_en is null
                               and (u.respuesta = 'sin_pendientes'
                                    or (u.respuesta = 'pidio_y_no_vuelve' and u.motivo is not null))), '[]'::jsonb))
                       order by e.cama nulls last, e.ingreso_en)
        from programados e), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from detenidos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('salidas_guardia', e.lista)
                       order by e.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from fuera e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('laboratorios_guardia', e.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from laboratorios e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)))
)
$function$;
