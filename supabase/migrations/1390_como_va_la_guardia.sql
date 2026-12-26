-- 1390 · «Cómo va la guardia»: un solo conjunto de cirugías por guardia, de 07:00 a 07:00.
-- Origen: Ángel, 25-dic («Confirmar y repartir»). NÚMERO PROVISIONAL: el definitivo lo da el Project Manager.
--
-- Lo que fallaba. «Programadas» y «realizadas» salían de dos conjuntos distintos: programadas contaba las de fecha
-- de hoy en cirugia_preparacion (más la urgencia de la guardia) y realizadas, las que entraron en la guardia. Una
-- cirugía hecha sin esa fecha (adelantada, atrasada, externa o de urgencia sin su registro) daba «1 de 0». Además:
--   · la urgencia se buscaba por su hora de solicitud O por la de su cierre: si cruzaban las 07:00, contaba en dos guardias;
--   · la externa no tiene internamiento ni fila en cirugia_preparacion: programada, no salía en ninguna;
--   · la suspendida se fechaba con actualizado_en: cualquier cambio posterior la movía de guardia, y al reprogramarla
--     desaparecía de la guardia en que se suspendió.
--
-- Ahora app.cirugias_de_la_guardia(dia) pone cada cirugía en UNA guardia y la usan las dos lecturas:
--   · realizada: la guardia en que entró a quirófano (regla 1 del 30-nov); sin entrada, la de la urgencia, la salida o el cierre;
--   · por operar: por la hora de su lugar vivo en quirófano; sin lugar, la urgencia por su entrada y la programada por su
--     fecha. La urgencia que se suspendió ya no cuenta por su entrada (revisión de Quirófano, 26-dic);
--   · total = realizadas + por operar;
--   · suspendidas, aparte: por cuándo se registró la suspensión. La que se volvió a operar o programar en esa misma
--     guardia ya está en el total y no se repite.
-- «programadas» se conserva con el mismo valor que «total» para las pantallas abiertas durante la publicación.
--
-- También: «sin cama» de los ingresos y su lista salen de la misma cuenta (la lista enseñaba al que está fuera de la unidad).
-- Y «pendientes nuevos» del pase de hoy ya no cuenta los que se anularon por error.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea y filtra cada búsqueda; las 07:00 son las de la
-- zona de su unidad (app.inicio_de_guardia, app.dia_de_guardia_de).

create or replace function app.cirugias_de_la_guardia(p_dia date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  -- Los mismos que leen las cirugías (política cirugias_leer); a los demás, en ceros.
  if v_servicio is null or p_dia is null
     or not coalesce(app.ambito() in ('jefe', 'personal', 'quirofano'), false) then
    return jsonb_build_object('total', 0, 'programadas', 0, 'realizadas', 0, 'suspendidas', 0, 'por_operar', 0,
                              'lista', '[]'::jsonb);
  end if;
  v_desde := app.inicio_de_guardia(v_servicio, p_dia);
  v_hasta := app.inicio_de_guardia(v_servicio, p_dia + 1);
  return (
    with urgencia as (
      -- La urgencia que ya se suspendió no cuenta por su entrada: la mueve su lugar nuevo y, sin él, espera fecha.
      select u.cirugia_id, u.entrada_en
        from public.cirugia_urgencias u
       where u.servicio_id = v_servicio and u.anulada_en is null
         and not exists (select from public.cirugia_suspensiones s
                          where s.servicio_id = v_servicio and s.cirugia_id = u.cirugia_id
                            and s.tipo = 'suspendida' and s.anulada_en is null)
    ), del_total as (
      -- Tres búsquedas y no una sola con «case»: así lo realizado de otros días se descarta por su hora, sin
      -- juntarlo antes con urgencias, lugares y preparación.
      select c.id, 'realizada' as situacion
        from public.cirugias c
       where c.servicio_id = v_servicio and c.estado = 'realizada'
         and c.entrada_quirofano >= v_desde and c.entrada_quirofano < v_hasta
      union all
      select c.id, 'realizada'
        from public.cirugias c
        left join urgencia u on u.cirugia_id = c.id
       where c.servicio_id = v_servicio and c.estado = 'realizada' and c.entrada_quirofano is null
         and coalesce(u.entrada_en, c.salida_quirofano, c.cerrada_en) >= v_desde
         and coalesce(u.entrada_en, c.salida_quirofano, c.cerrada_en) < v_hasta
      union all
      select c.id, 'programada'
        from public.cirugias c
        left join urgencia u on u.cirugia_id = c.id
        left join public.programaciones_quirofano p
          on p.cirugia_id = c.id and p.servicio_id = v_servicio and p.liberada_en is null
        left join public.cirugia_preparacion cp on cp.cirugia_id = c.id and cp.servicio_id = v_servicio
       where c.servicio_id = v_servicio and c.estado in ('programada', 'en_cola') and app.cirugia_abierta(c)
         and case when coalesce(p.inicio, u.entrada_en) is not null
                  then coalesce(p.inicio, u.entrada_en) >= v_desde and coalesce(p.inicio, u.entrada_en) < v_hasta
                  -- Al desprogramar, la preparación guarda la fecha que tenía: solo vale si sigue programada.
                  else c.estado = 'programada' and cp.fecha_cirugia = p_dia end
    ), cx as (
      select t.id, t.situacion from del_total t
      union all
      select distinct s.cirugia_id, 'suspendida'
        from public.cirugia_suspensiones s
       where s.servicio_id = v_servicio and s.tipo = 'suspendida' and s.anulada_en is null
         and s.registrada_en >= v_desde and s.registrada_en < v_hasta
         and not exists (select from del_total t where t.id = s.cirugia_id)
    )
    select jsonb_build_object(
      'total', count(*) filter (where cx.situacion <> 'suspendida'),
      'programadas', count(*) filter (where cx.situacion <> 'suspendida'),
      'realizadas', count(*) filter (where cx.situacion = 'realizada'),
      'suspendidas', count(*) filter (where cx.situacion = 'suspendida'),
      'por_operar', count(*) filter (where cx.situacion = 'programada'),
      'lista', coalesce(jsonb_agg(jsonb_build_object(
                 'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                 'estado', cx.situacion,
                 'procedimiento', coalesce(
                   app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                   app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                 'procedimiento_cie9', app.cie9_de_cirugia_mostrada(
                   c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                   c.procedimiento_planeado_cie9, c.procedimiento_planeado_id))
               order by cx.situacion::public.estado_cirugia, pa.nombre_completo, c.id), '[]'::jsonb))
      from cx
      join public.cirugias c on c.id = cx.id and c.servicio_id = v_servicio
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id and e.servicio_id = v_servicio);
end $$;
revoke all on function app.cirugias_de_la_guardia(date) from public, anon, authenticated, service_role;
grant execute on function app.cirugias_de_la_guardia(date) to authenticated;

-- ── Las dos lecturas, desde su versión vigente ─────────────────────────────────────────────────────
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
         (select count(*) from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto') as pendientes,
         e.cama is null and not e.cama_ajena and e.egreso_en is null
           and not exists (select from public.salidas_de_unidad x
                            where x.estancia_id = e.id and x.cierre is null) as sin_cama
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
    'sin_cama', (select count(*) from ingresos i where i.sin_cama),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                                           'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena, 'ingreso_en', i.ingreso_en,
                                                           'pendientes', i.pendientes, 'egresado', i.egreso_en is not null,
                                                           'sin_cama', i.sin_cama)
                                        order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
  'egresos', jsonb_build_object(
    'total', (select count(*) from egr),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                           'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                        order by x.egreso_en) from egr x), '[]'::jsonb)),
  'cirugias_hoy', app.cirugias_de_la_guardia((select hoy from g)),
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
             'procedimiento', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9), 'procedimiento_cie9', app.cie9_de_cirugia(c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
             'anticoagulante', a.anticoagulante, 'anticoagulante_detalle', a.anticoagulante_detalle,
             -- p3 (0974): los pendientes reales de la preparación (true hecho, false por hacer).
             'tareas', coalesce((
               select jsonb_object_agg(v.tarea, v.hecho)
                 from (select distinct on (x.datos #>> '{preparacion,tarea}')
                              x.datos #>> '{preparacion,tarea}' as tarea,
                              case x.estado when 'abierto' then false when 'resuelto' then true end as hecho
                         from public.pendientes x
                        where x.servicio_id = (select id from s) and x.estancia_id = a.id
                          and x.datos #>> '{preparacion,cirugia_id}' = cp.cirugia_id::text
                          and x.datos #>> '{preparacion,fecha}' = to_char(cp.fecha_cirugia, 'YYYY-MM-DD')
                          and not exists (select from public.pendientes y
                                           where y.anterior_id = x.id and y.servicio_id = x.servicio_id)
                        order by x.datos #>> '{preparacion,tarea}', (x.estado = 'abierto') desc, x.creado_en desc, x.id) v
                where v.hecho is not null), '{}'::jsonb))
           order by a.cama nulls last, a.nombre)
      from public.cirugia_preparacion cp
      join public.cirugias c on c.id = cp.cirugia_id and c.estado = 'programada'
      join act a on a.id = cp.estancia_id
     where cp.fecha_cirugia = (select hoy from g) + 1), '[]'::jsonb),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o)
)
$function$;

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
             where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto') as pendientes,
         e.cama is null and not e.cama_ajena and e.egreso_en is null
           and not exists (select from public.salidas_de_unidad x
                            where x.estancia_id = e.id and x.cierre is null) as sin_cama
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.ingreso_en >= v_desde and e.ingreso_en < v_hasta
  ), egr as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.egreso_tipo, e.egreso_en
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.egreso_tipo is distinct from 'registro_invalido'
       and e.egreso_en >= v_desde and e.egreso_en < v_hasta
  )
  select jsonb_build_object(
    'fecha', v_dia,
    'desde', v_desde,
    'hasta', v_hasta,
    'ingresos', jsonb_build_object(
      'total', (select count(*) from ingresos),
      'con_pendientes', (select count(*) from ingresos where pendientes > 0),
      'sin_cama', (select count(*) from ingresos i where i.sin_cama),
    'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                 'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena,
                                 'ingreso_en', i.ingreso_en, 'pendientes', i.pendientes,
                                 'egresado', i.egreso_en is not null,
                                                           'sin_cama', i.sin_cama)
                               order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
    'egresos', jsonb_build_object(
      'total', (select count(*) from egr),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', x.id, 'nombre', x.nombre, 'cama', x.cama,
                                                             'egreso_tipo', x.egreso_tipo, 'egreso_en', x.egreso_en)
                                          order by x.egreso_en) from egr x), '[]'::jsonb)),
    'cirugias', app.cirugias_de_la_guardia(v_dia))
    into v;
  return v;
end $function$;

-- ── «Pendientes nuevos» del pase: sin los anulados ──────────────────────────────────────────────────
create or replace function app.pase_de_visita_en(p_ahora timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_zona text;
  v_hoy date;
  v_inicio timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  select min(v.visto_en) into v_inicio from public.pase_vistos v
   where v.servicio_id = v_servicio and v.fecha = v_hoy and v.persona_id = v_yo and v.anulado_en is null;

  with
  activos as materialized (
    select e.id, e.ingreso_en from public.estancias e
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
  ),
  hoy as materialized (
    select v.* from public.pase_vistos v
     where v.servicio_id = v_servicio and v.fecha = v_hoy and v.anulado_en is null
  ),
  hechos as (
    -- Pendientes cerrados (no anulados) de los últimos 14 días y vistos del pase (cualquier día).
    select x.id, x.estancia_id, x.cerrado_en as en, 'pendiente' as clase, x.tipo::text as tipo, x.descripcion,
           x.cierre_decision::text as decision, p.nombre_completo as por,
           app.resultado_de_pendiente(x) as resultado
      from public.pendientes x
      join activos a on a.id = x.estancia_id
      left join public.personal p on p.id = x.cerrado_por and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.estado <> 'abierto'
       and x.cierre_decision is distinct from 'anulado'
       and x.cerrado_en > p_ahora - interval '14 days'
    union all
    select v.id, v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo, null::jsonb
      from public.pase_vistos v
      join activos a on a.id = v.estancia_id
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio
     where v.servicio_id = v_servicio and v.anulado_en is null and v.visto_en > p_ahora - interval '14 days'
  ),
  ultimos as (
    select h.*, row_number() over (partition by h.estancia_id order by h.en desc, h.id) as n from hechos h
  ),
  ayer as (
    -- Los que ya estaban internados ayer (ingresaron antes del fin de ese día de guardia) y nadie
    -- marcó en el pase de ayer.
    select a.id from activos a
     where app.fecha_local(a.ingreso_en - interval '7 hours', v_zona) < v_hoy
       and not exists (select from public.pase_vistos v
                        where v.servicio_id = v_servicio and v.estancia_id = a.id
                          and v.fecha = v_hoy - 1 and v.anulado_en is null)
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    -- Zona de la unidad: la pantalla dice «Hoy 08:12» con la hora de pared de la unidad.
    'zona', v_zona,
    'yo', v_yo,
    'vistos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'estancia_id', h.estancia_id, 'persona_id', h.persona_id,
               'nombre', p.nombre_completo, 'visto_en', h.visto_en, 'mio', h.persona_id = v_yo)
             order by h.visto_en, h.id)
        from hoy h
        join activos a on a.id = h.estancia_id
        left join public.personal p on p.id = h.persona_id and p.servicio_id = v_servicio), '[]'::jsonb),
    'mi_inicio', v_inicio,
    -- Pendientes que agregó a mano quien mira desde su primer visto de hoy (aproximación de «nació
    -- en el pase» mientras el pendiente no traiga su origen; ver el reporte p2).
    'agregados', case when v_inicio is null then 0 else (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.creado_por = v_yo and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and x.creado_en >= v_inicio) end,
    -- Del servicio, para la línea del jefe: pacientes vistos hoy por alguien y pendientes agregados a
    -- mano hoy (desde el inicio del día de guardia).
    'vistos_servicio', (select count(distinct h.estancia_id) from hoy h join activos a on a.id = h.estancia_id),
    'agregados_servicio', (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and app.fecha_local(x.creado_en - interval '7 hours', v_zona) = v_hoy),
    'ultimos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', u.estancia_id, 'en', u.en, 'clase', u.clase, 'tipo', u.tipo,
               'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por, 'resultado', u.resultado)
             order by u.estancia_id, u.en desc, u.id)
        from ultimos u where u.n <= 10), '[]'::jsonb),
    'ayer_sin_ver', coalesce((select jsonb_agg(y.id) from ayer y), '[]'::jsonb),
    'hubo_pase_ayer', exists (select from public.pase_vistos v
                               where v.servicio_id = v_servicio and v.fecha = v_hoy - 1 and v.anulado_en is null)
  ) into v_resultado;
  return v_resultado;
end $function$;
