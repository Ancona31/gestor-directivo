-- 0452 · La entrega de guardia trae las recomendaciones (entrega 1 de
-- docs/propuestas/flujo-valoraciones-preoperatorias.md §3.7: «En los programados para el día
-- siguiente, el texto como "qué vigilar" ya escrito»).
--
-- Sección nueva «Se operan hoy · con recomendaciones»: los pacientes del servicio con cirugía
-- programada para la fecha del corte (el día que empieza al recibir la guardia) cuya valoración
-- vigente (VPO o VPA) es «Apto con recomendaciones». La tarjeta pinta el texto con la fila que ya
-- trae (valoraciones vigentes de app.censo_filas). Los graves siguen solo en «Graves», con
-- 'programados' en «también». Va después de «Posoperados». Lo demás de la función queda igual
-- (se reescribe completa porque es LANGUAGE sql). El servicio sale de la sesión
-- (app.servicio_id()), como antes.

create or replace function app.entrega_de_guardia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $function$
with s as (
  select app.servicio_id() as id
), g as (
  select p.desde, p.hasta, p.corte from app.periodo_de_la_entrega() p
), vig as (
  select app.vigilar_del_relevo() as m
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), graves as materialized (
  -- Todos los graves del servicio, caigan o no en otra sección (entrevista del 2 dic, punto 10).
  select e.* from act e where e.grave
), ingresos as materialized (
  select e.* from act e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  select e.id, c.entrada_quirofano, jsonb_build_object('cirugia_guardia', jsonb_build_object(
           'cirugia_id', c.id,
           'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                     (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                     c.procedimiento_planeado_texto),
           'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
           'paciente_estable', c.paciente_estable,
           'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por))) as extra
    from public.cirugias c join act e on e.id = c.estancia_id
   where c.estado = 'realizada'
     and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
     and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g)
), altas as materialized (
  select e.* from act e
   where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'listo_para_alta'
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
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
  -- Se operan el día que empieza (la fecha del corte) y su valoración vigente dejó recomendaciones:
  -- el texto llega ya escrito, como «qué vigilar» (0452).
  select e.* from act e
   where exists (select from public.cirugias c
                   join public.cirugia_preparacion cp on cp.cirugia_id = c.id
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada'
                    and cp.fecha_cirugia = (select corte from g))
     and exists (select from unnest(array['vpo', 'vpa']::public.tipo_valoracion[]) t
                  where app.censo_valoracion_vigente(e.id, t) ->> 'resultado' = 'apto_con_recomendaciones')
), filas as materialized (
  select f.estancia_id,
         f.fila || jsonb_build_object('vigilar', (select m from vig) -> f.estancia_id::text) as fila
    from app.censo_filas(array(select id from graves union select id from ingresos
                               union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios union select id from programados)) f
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
        from ingresos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'programados', 'titulo', 'Se operan hoy · con recomendaciones', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.cama nulls last, e.ingreso_en)
        from programados e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e where not e.grave), '[]'::jsonb)),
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
