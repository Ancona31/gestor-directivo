-- 1313 · Entrega de guardia: cada cirugía, una sola vez. Y «Deshacer egreso» reabre solo lo que cerró el egreso.
-- NÚMERO PROVISIONAL: se cambia por el definitivo al unirse.
-- Origen: pedido 2026-12-26-16. Regla: la cirugía pertenece a la guardia en la que entró a quirófano y se cuenta una
-- sola vez (docs/especificacion/quirurgico.md §7, punto 6).
--
-- Lo que fallaba en app.entrega_de_guardia:
--   · la urgencia ya cerrada seguía contando por la hora con que se registró: registrada 06:30 y cerrada con entrada
--     07:30, salía operada en las dos entregas. Lo mismo la cerrada sin hora de entrada (urgencia y salida en dos guardias);
--   · la urgencia que se suspendió salía «operada» en la guardia en que se registró, y otra vez al operarse;
--   · el ingreso posquirúrgico salía operado por la hora de su INGRESO: operado 06:30 e ingresado 08:32, salía en la
--     entrega de su cirugía y otra vez, sin datos, en la siguiente.
-- Ahora cada cirugía tiene una sola hora de entrada, la que decide su guardia. El ingreso posquirúrgico solo sale como
-- operado por su ingreso si su cirugía no está registrada.
--
-- Lo que fallaba en «Deshacer egreso»: reabría lo cerrado desde un minuto antes si la nota empezaba con «Al egreso:»,
-- aunque la hubiera escrito una persona. Ahora el cierre del egreso deja su marca en la fila
-- (pendientes.cerrado_al_egreso), que ninguna función pone por una persona. También «Solicitar ambulancia», que el
-- egreso cierra con otra nota y no se reabría. La marca de operación
-- argus.cierre_al_egreso (0670) no cambia: sirve a los disparadores durante el egreso.
--
-- Varias unidades: la entrega lee con la sesión (políticas y app.servicio_id()); las 07:00 son las de cada unidad.
-- También las del plazo de «Deshacer egreso» (pasadas, solo el jefe), que usaba las de Mérida en todos los hospitales.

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
  -- 1313 · Cada cirugía con UNA hora de entrada, la que decide su guardia: la realizada, la de su cierre (sin ella,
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
  select distinct on (x.id) x.id, x.entrada_quirofano, x.extra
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
         -- 1313 · Si la cirugía por la que ingresó está registrada, sale en la guardia en que entró, no en la del ingreso.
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

-- ── «Deshacer egreso» ───────────────────────────────────────────────────────────

alter table public.pendientes add column cerrado_al_egreso boolean not null default false;
comment on column public.pendientes.cerrado_al_egreso is
  '1313 · Lo cerró el egreso, no una persona. La ponen solo las funciones que cierran al egresar; «Deshacer egreso» reabre esto.';

-- ¿Lo cerró el egreso que se capturó en ese instante? (1313)
create function app.lo_cerro_el_egreso(p public.pendientes, p_captura timestamptz) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p.estado <> 'abierto'
     and case when p.cerrado_al_egreso then p.cerrado_en >= p_captura - interval '1 minute'
              -- Los egresos de antes de 1313 no dejaron marca: cerraron en su misma transacción, así que la hora es
              -- idéntica a la de la captura. Lo que cerró una persona es de otra transacción, con otra hora.
              else (p.cierre_nota like 'Al egreso:%' or p.cierre_nota = 'Ambulancia disponible al egreso')
                   and p.cerrado_en = p_captura end
$$;
revoke all on function app.lo_cerro_el_egreso(public.pendientes, timestamptz) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app.censo_fila_fija()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  libres text[] := case tg_table_name
    when 'pendientes' then array['estado', 'cerrado_en', 'cerrado_por', 'cierre_nota', 'cierre_decision', 'cerrado_al_egreso', 'datos',
                                 'visto_en', 'visto_por', 'version', 'actualizado_en']
    when 'cirugia_preparacion' then array['ayuno_en', 'ayuno_por', 'indicaciones_en', 'indicaciones_por',
                                          'suspender_anticoagulante_en', 'suspender_anticoagulante_por',
                                          'antibiotico_en', 'antibiotico_por', 'fecha_cirugia', 'version',
                                          'actualizado_en']
    else array['anulado_en', 'anulado_motivo', 'version', 'actualizado_en'] end;
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Lo capturado en % no se edita: se anula y se captura de nuevo', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_table_name = 'pendientes' then
    if to_jsonb(old) ->> 'estado' <> 'abierto' and to_jsonb(new) -> 'estado' is distinct from to_jsonb(old) -> 'estado' then
      raise exception 'Un pendiente cerrado no se reabre' using errcode = 'P0001';
    end if;
    -- 1313 · La marca del egreso solo se pone al cerrar.
    if to_jsonb(new) -> 'cerrado_al_egreso' is distinct from to_jsonb(old) -> 'cerrado_al_egreso'
       and (to_jsonb(old) ->> 'estado' <> 'abierto' or to_jsonb(new) ->> 'estado' = 'abierto') then
      raise exception 'La marca del egreso solo se pone al cerrar el pendiente' using errcode = 'P0001';
    end if;
  elsif tg_table_name <> 'cirugia_preparacion' and to_jsonb(old) -> 'anulado_en' <> 'null'::jsonb
     and (to_jsonb(new) -> 'anulado_en', to_jsonb(new) -> 'anulado_motivo')
         is distinct from (to_jsonb(old) -> 'anulado_en', to_jsonb(old) -> 'anulado_motivo') then
    raise exception 'Una anulación no se deshace' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION app.cerrar_prioritarios_al_salir(e estancias, p_nota text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_yo uuid := app.personal_actual();
  r record;
  n integer := 0;
begin
  for r in select pr.id as prioridad_id, pr.pendiente_id, pr.marcada_por
             from public.pendiente_prioridades pr
             join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = pr.servicio_id
                                     and x.estado = 'abierto'
            where pr.servicio_id = e.servicio_id and pr.estancia_id = e.id and pr.retirada_en is null
            for update of pr loop
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'no_aplica',
           cierre_nota = left(p_nota, 300), cerrado_al_egreso = true
     where id = r.pendiente_id and estado = 'abierto';
    update public.pendiente_tomas set soltada_en = now(), soltada_motivo = 'retirada'
     where servicio_id = e.servicio_id and pendiente_id = r.pendiente_id and soltada_en is null;
    update public.prioridad_no_se_pudo
       set atendido_en = now(), atendido_por = coalesce(v_yo, r.marcada_por), decision = 'quitar'
     where servicio_id = e.servicio_id and prioridad_id = r.prioridad_id and atendido_en is null;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION app.serie_cerrar_vuelta(v pendiente_serie_vueltas, p_resultado text, p_motivo text, p_por uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  update public.pendiente_serie_vueltas
     set resultado = p_resultado, motivo = p_motivo, cerrada_en = now()
   where id = v.id and servicio_id = v.servicio_id and resultado is null;
  if v.pendiente_id is not null then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = p_por, cierre_decision = 'no_aplica',
           cierre_nota = app.serie_nota_de_cierre(p_resultado, p_motivo),
           cerrado_al_egreso = coalesce(p_resultado = 'terminada' and p_motivo = 'egreso', false)
     where id = v.pendiente_id and servicio_id = v.servicio_id and estado = 'abierto';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_egresar_censo(p_estancia uuid, p_tipo tipo_egreso, p_medio medio_egreso DEFAULT NULL::medio_egreso, p_ambulancia text DEFAULT NULL::text, p_pendientes text DEFAULT NULL::text, p_decisiones jsonb DEFAULT '[]'::jsonb, p_destino text DEFAULT NULL::text, p_egreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
  v_destino text := app.texto_destino(p_destino);
  v_prio jsonb;
  v_quedan jsonb;
  v_n integer;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  if p_tipo = 'registro_invalido' then
    raise exception 'Un registro inválido se retira o se anula, no se egresa' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null and e.egreso_tipo = p_tipo then
    return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', true, 'estado', e.estado,
                              'pendientes_cerrados', 0, 'egreso_en', e.egreso_en,
                              'egreso_capturado_en', e.egreso_capturado_en);
  end if;
  if p_egreso_en is not null and p_egreso_en > now() then
    raise exception 'La hora del egreso no puede ser futura' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < now() - interval '72 hours' then
    raise exception 'La hora del egreso no puede ser de hace más de 72 horas' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then
    raise exception 'La hora del egreso no puede ser anterior al ingreso' using errcode = '22023';
  end if;
  if p_tipo = 'defuncion' and p_medio is not null then
    raise exception 'El medio de egreso no aplica en defunción' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and p_medio is not null then
    raise exception 'El medio de egreso no aplica al cambio de servicio: sigue en el hospital' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if p_tipo not in ('defuncion', 'cambio_servicio') and p_medio is null then
    raise exception 'Indica el medio de egreso (por sus medios o ambulancia)' using errcode = '22023';
  end if;
  if v_destino is not null and p_tipo not in ('traslado', 'cambio_servicio') then
    raise exception 'La unidad de destino solo aplica al traslado' using errcode = '22023';
  end if;
  if v_ambulancia not in ('disponible', 'solicitada', 'no_solicitada') then
    raise exception 'Ambulancia: disponible, solicitada o no_solicitada' using errcode = '22023';
  end if;
  if p_pendientes is not null and p_pendientes not in ('resueltos', 'no_aplican', 'uno_por_uno') then
    raise exception 'Pendientes: resueltos, no_aplican o uno_por_uno' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    -- 1126 · «No, hay que pedirla»: un solo «Solicitar ambulancia» abierto. «Ya se pidió»: lo cierra.
    if v_ambulancia = 'no_solicitada' then
      if not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio
                        and x.tipo = 'solicitar_ambulancia' and x.estado = 'abierto') then
        perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
      end if;
    else
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Ya se pidió la ambulancia'
       where estancia_id = e.id and servicio_id = v_servicio
         and tipo = 'solicitar_ambulancia' and estado = 'abierto';
    end if;
    -- 1126 · Ya demorada por lo mismo: no se toca (ni intervalo ni sello nuevo).
    if e.estado <> 'alta_demorada' or not app.es_sin_ambulancia(e.estado_motivo) then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
    -- 1126 · Quién pidió la ambulancia y cuándo (la primera vez); «hay que pedirla» lo borra.
    update public.estancia_estados h
       set ambulancia_pedida_en = case when v_ambulancia = 'solicitada'
                                       then coalesce(h.ambulancia_pedida_en, now()) end,
           ambulancia_pedida_por = case when v_ambulancia <> 'solicitada' then null
                                        when h.ambulancia_pedida_en is not null then h.ambulancia_pedida_por
                                        else (select m.id from public.personal m
                                               where m.id = app.personal_actual() and m.servicio_id = v_servicio) end
     where h.estancia_id = e.id and h.servicio_id = v_servicio and h.hasta is null
       and h.estado = 'alta_demorada'
       and (h.ambulancia_pedida_en is null) = (v_ambulancia = 'solicitada');
    return jsonb_build_object('estancia_id', e.id, 'egresado', false, 'repetido', false, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;

  -- 0593 · Con un prioritario del jefe activo no sale del censo, salvo por defunción (Ángel, 5 dic).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x)))
    into v_prio from app.prioritarios_activos_de(e) x;
  -- 0602 · Bloquea alta y cambio de servicio; defunción, alta voluntaria y traslado salen (Ángel, 6 dic).
  if v_prio is not null and p_tipo not in ('defuncion', 'alta_voluntaria', 'traslado') then
    raise exception 'No puede salir del censo: el jefe marcó como prioritario «%». Hay que resolverlo, o que el jefe le quite la prioridad.',
      (select string_agg(z ->> 'texto', '», «') from jsonb_array_elements(v_prio) z)
      using errcode = 'P0001', hint = 'prioritario_abierto', detail = jsonb_build_object('prioritarios', v_prio)::text;
  end if;
  if v_prio is not null then
    n := n + app.cerrar_prioritarios_al_salir(e, case p_tipo
      when 'alta_voluntaria' then 'Al egreso: no se completó (alta voluntaria)'
      when 'traslado' then 'Al egreso: no se completó (traslado a otra unidad)'
      else 'Al egreso: ya no aplica (defunción)' end);
  end if;

  -- 0599 · Las series terminan con el egreso; su vuelta abierta se cierra sin pedir decisión.
  perform app.series_terminar(e.id, v_servicio, 'egreso', app.personal_actual());

  if p_medio = 'ambulancia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ambulancia disponible al egreso', cerrado_al_egreso = true
     where estancia_id = e.id and tipo = 'solicitar_ambulancia' and estado = 'abierto';
  end if;
  -- 0670 · El egreso cierra todo, también la VPA sin resultado (app.vpa_pide_resultado).
  perform set_config('argus.cierre_al_egreso', e.id::text || '@' || statement_timestamp()::text, true);
  if p_pendientes in ('resueltos', 'no_aplican') then
    update public.pendientes
       set estado = case p_pendientes when 'resueltos' then 'resuelto' else 'cancelado' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = case p_pendientes when 'resueltos' then 'hecho' else 'no_aplica' end::public.decision_pendiente,
           cierre_nota = 'Al egreso: ' || case p_pendientes when 'resueltos' then 'ya se resolvieron' else 'ya no aplican' end,
           cerrado_al_egreso = true
     where estancia_id = e.id and estado = 'abierto';
    get diagnostics v_n = row_count;
    n := n + v_n;
  elsif p_pendientes = 'uno_por_uno' then
    if jsonb_typeof(coalesce(p_decisiones, '[]'::jsonb)) <> 'array' then
      raise exception 'Decisiones inválidas' using errcode = '22023';
    end if;
    for d in select (x ->> 'pendiente_id')::uuid as id, (x ->> 'decision')::public.decision_pendiente as decision
               from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) x loop
      update public.pendientes
         set estado = case d.decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
             cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = d.decision,
             cierre_nota = 'Al egreso: ' || case d.decision when 'hecho' then 'hecho' when 'no_aplica' then 'ya no aplica'
                                                            else 'se resuelve en consulta externa' end,
             cerrado_al_egreso = true
       where id = d.id and estancia_id = e.id and estado = 'abierto';
      n := n + (case when found then 1 else 0 end);
    end loop;
  end if;

  -- 0593 · Ningún egreso deja pendientes sin decidir (p. ej. uno nuevo que la pantalla no conocía).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x))
                   order by x.nacio_en, x.id)
    into v_quedan
    from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto';
  if v_quedan is not null then
    raise exception 'Todavía tiene pendientes abiertos: %. Di qué pasa con cada uno antes de egresar.',
      (select string_agg(z ->> 'texto', ' · ') from jsonb_array_elements(v_quedan) z)
      using errcode = 'P0001', hint = 'pendientes_abiertos', detail = jsonb_build_object('pendientes', v_quedan)::text;
  end if;

  -- Como app.fn_egresar, con la hora declarada si la hay (la captura la sella el disparador).
  update public.estancias
     set egreso_en = coalesce(p_egreso_en, greatest(now(), e.ingreso_en)), egreso_tipo = p_tipo,
         egreso_medio = p_medio, egreso_destino = v_destino
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'egreso_capturado_en', e.egreso_capturado_en,
                            'registrado_despues', e.egreso_registrado_despues,
                            'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $function$;

CREATE OR REPLACE FUNCTION app.series_vuelven_al_deshacer(e estancias, p_captura timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_yo uuid := app.personal_actual();
  s public.pendiente_series;
  ult public.pendiente_serie_vueltas;
  p public.pendientes;
  nuevo public.pendientes;
  v_estado text;
  n integer := 0;
begin
  for s in select * from public.pendiente_series x
            where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'terminada'
              and x.terminada_motivo = 'egreso' and x.terminada_en >= p_captura - interval '1 minute'
            order by x.creada_en, x.id
              for update loop
    -- Como estaba antes de terminar (la constancia de «terminar» guarda el estado de antes).
    select coalesce(c.antes ->> 'estado', 'activa') into v_estado
      from public.pendiente_serie_cambios c
     where c.servicio_id = e.servicio_id and c.serie_id = s.id and c.accion = 'terminar'
     order by c.en desc, c.id desc limit 1;
    v_estado := case when v_estado = 'pausada' then 'pausada' else 'activa' end;
    -- Ya hay otra serie viva igual (se pidió de nuevo mientras tanto): esta no vuelve.
    if exists (select from public.pendiente_series o
                where o.servicio_id = e.servicio_id and o.estancia_id = e.id and o.estado <> 'terminada'
                  and o.tipo = s.tipo
                  and coalesce(lower(trim(o.descripcion)), '') = coalesce(lower(trim(s.descripcion)), '')) then
      continue;
    end if;
    update public.pendiente_series
       set estado = v_estado, terminada_en = null, terminada_por = null, terminada_motivo = null,
           -- Corre desde ahora: el tiempo fuera no cuenta como omisión (en pausa no corre).
           vigente_desde = case when v_estado = 'activa' then now() else vigente_desde end
     where id = s.id and servicio_id = e.servicio_id;
    insert into public.pendiente_serie_cambios
      (unidad_id, servicio_id, estancia_id, serie_id, accion, antes, despues, por)
    values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, 'reanudar',
            jsonb_build_object('estado', 'terminada', 'frecuencia', s.frecuencia),
            jsonb_build_object('estado', v_estado, 'frecuencia', s.frecuencia, 'motivo', 'egreso_deshecho'), v_yo);
    -- Su última vuelta, cerrada por ese egreso y con el periodo en curso: vuelve a estar vigente con
    -- su pendiente reabierto en cadena (la de un periodo ya pasado se queda como está).
    select * into ult from public.pendiente_serie_vueltas x
     where x.servicio_id = e.servicio_id and x.serie_id = s.id
     order by x.periodo_desde desc limit 1;
    if v_estado = 'activa' and ult.id is not null and ult.resultado is not null and ult.pendiente_id is not null
       and ult.periodo_hasta > now() then
      select * into p from public.pendientes x
       where x.id = ult.pendiente_id and x.servicio_id = e.servicio_id and x.estado <> 'abierto'
         and app.lo_cerro_el_egreso(x, p_captura);
      if p.id is not null then
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                       datos, creado_por, del_jefe)
        values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
                p.datos || jsonb_build_object('reabre', 'egreso_deshecho'), v_yo, p.del_jefe)
        on conflict do nothing
        returning * into nuevo;
        if nuevo.id is not null then
          update public.pendiente_serie_vueltas
             set pendiente_id = nuevo.id, resultado = null, motivo = null, cerrada_en = null
           where id = ult.id and servicio_id = e.servicio_id and resultado is not null;
        end if;
      end if;
    end if;
    if v_estado = 'activa' then
      perform app.serie_poner_al_dia(s.id, e.servicio_id, now());
    end if;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_deshacer_egreso(p_estancia uuid, p_motivo text DEFAULT NULL::text)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
  v_captura timestamptz;
  n integer;
begin
  perform from public.pacientes p
   where p.id = (select e.paciente_id from public.estancias e
                  where e.id = p_estancia and e.servicio_id = v_servicio)
     for update;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is null then
    raise exception 'La estancia no está egresada' using errcode = 'P0001';
  end if;
  if v_e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló; el jefe puede devolverlo al censo'
      using errcode = 'P0001';
  end if;
  v_captura := coalesce(v_e.egreso_capturado_en, v_e.egreso_en);
  v_despues := app.dia_de_guardia_de(v_servicio, now()) <> app.dia_de_guardia_de(v_servicio, v_captura);
  if v_despues and not app.es_jefe() then
    raise exception 'Pasado el corte de las 07:00 solo el jefe puede deshacer el egreso'
      using errcode = '42501';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
  if exists (select from public.estancias
              where paciente_id = v_e.paciente_id and egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;

  insert into public.estancia_egresos_deshechos
    (unidad_id, servicio_id, estancia_id, egreso_en, egreso_tipo, despues_del_corte, motivo,
     sesion_id, personal_declarado_id)
  values (v_e.unidad_id, v_e.servicio_id, v_e.id, v_e.egreso_en, v_e.egreso_tipo, v_despues,
          nullif(trim(p_motivo), ''), auth.uid(), app.personal_declarado());

  update public.estancias set egreso_en = null, egreso_tipo = null
   where id = p_estancia and servicio_id = v_servicio returning * into v_e;

  -- 0602 · Las series que terminaron solas con este egreso vuelven como estaban (Ángel, 6 dic).
  perform app.series_vuelven_al_deshacer(v_e, v_captura);

  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141). Se cerró al
  -- capturarlo, no a la hora declarada.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'egreso_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = v_e.id and x.servicio_id = v_servicio and x.estado <> 'abierto'
     and app.lo_cerro_el_egreso(x, v_captura)
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
     and not exists (select from public.pendiente_serie_vueltas v
                      where v.servicio_id = v_servicio and v.pendiente_id = x.id)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(v_e.id);
    select * into v_e from public.estancias where id = v_e.id;
  end if;
  return v_e;
end $function$;
