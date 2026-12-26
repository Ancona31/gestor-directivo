-- 1401 · Entrega de guardia: todas las cirugías del paciente en la guardia, no solo la última.
-- NÚMERO PROVISIONAL. EN ESPERA de la respuesta de Ángel: no va en el PR de la 1400.
-- La entrega sigue con un renglón por paciente. «cirugia_guardia» no cambia (la última que entró), así que la pantalla de
-- hoy funciona igual. Se agrega «cirugias_guardia»: la lista completa en orden de entrada, con los mismos datos de cada
-- una y su hora («entrada_quirofano»). También en los graves. Sin cirugía registrada, no viene ninguno de los dos.
-- Varias unidades: igual que la 1400 (la sesión decide el servicio; las 07:00 son las de cada unidad).

CREATE OR REPLACE FUNCTION app.entrega_de_guardia()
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
), operadas as materialized (
  -- 1400 · Cada cirugía con UNA hora de entrada, la que decide su guardia: la realizada, la de su cierre (sin ella,
  -- la de la urgencia o la salida); la urgencia sin cerrar, la suya. La urgencia que se suspendió no entró.
  select c.*, h.entro
    from public.cirugias c
    join rel e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
    left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.anulada_en is null
          and not exists (select from public.cirugia_suspensiones s
                           where s.servicio_id = c.servicio_id and s.cirugia_id = c.id
                             and s.tipo = 'suspendida' and s.anulada_en is null)
    cross join lateral (select case c.estado when 'realizada' then coalesce(c.entrada_quirofano, u.entrada_en, c.salida_quirofano)
                                             when 'programada' then u.entrada_en end) h (entro)
   where h.entro is not null
), posoperados as materialized (
  -- Uno por paciente: la cirugía que entró en la guardia (realizada, o urgencia de Quirófano sin cerrar, 0950)
  -- o, si no hay cirugía registrada, el ingreso posquirúrgico de la guardia (0969).
  -- 1401 · «cirugia_guardia» sigue siendo la última; «cirugias_guardia», todas las de la guardia en su orden.
  select distinct on (x.id) x.id, x.entrada_quirofano,
         x.extra || case x.prioridad when 0 then jsonb_build_object('cirugias_guardia',
           jsonb_agg(x.extra -> 'cirugia_guardia' || jsonb_build_object('entrada_quirofano', x.entrada_quirofano))
             filter (where x.prioridad = 0)
             over (partition by x.id order by x.entrada_quirofano, x.extra #>> '{cirugia_guardia,cirugia_id}'
                   rows between unbounded preceding and unbounded following)) else '{}' end as extra
    from (
      select c.estancia_id as id, c.entro as entrada_quirofano,
             jsonb_build_object('cirugia_guardia', jsonb_build_object(
               'cirugia_id', c.id,
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                         'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                           c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
               'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
               'paciente_estable', c.paciente_estable,
               'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id))) as extra,
             0 as prioridad
        from operadas c
       where c.entro >= (select desde from g) and c.entro < (select hasta from g)
      union all
      select e.id, e.ingreso_en, '{}'::jsonb, 1
        from rel e
       where e.via_ingreso = 'posquirurgico'
         and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
         -- 1400 · Si la cirugía por la que ingresó está registrada, sale en la guardia en que entró, no en la del ingreso.
         -- Es la que ya había entrado al capturar el ingreso…
         and not exists (select from operadas c
                          where c.estancia_id = e.id and (c.entro < (select desde from g) or c.entro <= e.creado_en))
         -- …o la urgencia registrada antes de ingresar, aunque su cierre diga después otra entrada o se haya suspendido.
         and not exists (select from public.cirugias c
                           join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
                          where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado <> 'cancelada'
                            and u.anulada_en is null and (u.entrada_en <= e.ingreso_en or u.solicitada_en <= e.creado_en))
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
