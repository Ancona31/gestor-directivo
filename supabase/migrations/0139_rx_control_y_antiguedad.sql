-- Radiografía de control posquirúrgica automática y antigüedad de los pendientes
-- (docs/decisiones/2026-11-30-historial-de-pendientes.md, "Radiografías y antigüedad").
--
-- 1. Al quedar una cirugía REALIZADA con su estancia (ingreso posquirúrgico que la liga, salida
--    del operado, o cualquier operación que la marque realizada), nace sola la radiografía de
--    control de esa estancia: pendiente 'rx_control', de regla, con regla_clave propia de la
--    cirugía ('rxc_' + id sin guiones) y datos {cirugia_id}. Idempotente y una por cirugía (índice
--    único estancia + regla_clave); si ya hay una Rx de control ABIERTA en la estancia (índice "uno
--    abierto por tipo"), no se duplica. Solo en estancias activas (sin egreso ni invalidación).
--    Hoy ningún flujo creaba rx_control solo: se pedía a mano ("Agregar pendiente").
--    Disparador AFTER INSERT/UPDATE (estado, estancia_id) en public.cirugias.
-- 2. Cirugías ya realizadas de estancias activas sin ninguna Rx de control: se les crea ahora.
-- 3. Antigüedad: public.pendientes.creado_en ya es fiable para todos los orígenes (default now(),
--    ninguna operación lo escribe y app.censo_fila_fija impide cambiarlo). "Hoy en el piso" ahora
--    lo devuelve en cada renglón (app.hoy_en_el_piso, mismo cuerpo de 0090 + creado_en) para
--    mostrar cuánto lleva sin completarse.
-- Sin privilegios nuevos de tabla. La función del disparador no se ejecuta directo (sin grant).

create or replace function app.rx_control_al_operar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e public.estancias;
begin
  if new.estado <> 'realizada' or new.estancia_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.estado = 'realizada' and old.estancia_id is not distinct from new.estancia_id then
    return new;
  end if;
  select * into e from public.estancias x where x.id = new.estancia_id;
  if e.id is null or e.egreso_en is not null or e.invalidada_en is not null then
    return new;
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'rx_control', 'regla', 'rxc_' || replace(new.id::text, '-', ''),
          jsonb_build_object('cirugia_id', new.id))
  on conflict do nothing;
  return new;
end $$;
revoke all on function app.rx_control_al_operar() from public;

create trigger rx_control_al_operar after insert or update of estado, estancia_id on public.cirugias
  for each row execute function app.rx_control_al_operar();

-- Cirugías ya realizadas de estancias activas que no tienen ninguna Rx de control.
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
select e.unidad_id, e.servicio_id, e.id, 'rx_control', 'regla', 'rxc_' || replace(c.id::text, '-', ''),
       jsonb_build_object('cirugia_id', c.id)
  from public.cirugias c join public.estancias e on e.id = c.estancia_id
 where c.estado = 'realizada' and e.egreso_en is null and e.invalidada_en is null
   and not exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo = 'rx_control')
on conflict do nothing;

create or replace function app.hoy_en_el_piso() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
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
  select e.id, pa.nombre_completo as nombre, e.cama, e.via_ingreso, e.ingreso_en, e.egreso_en,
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
         app.pendiente_nuevo(x) as nuevo, x.del_jefe, x.creado_en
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
         a.id, a.nombre, a.cama, false, false, null::timestamptz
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
    'sin_cama', (select count(*) from ingresos where cama is null and via_ingreso <> 'otro_servicio' and egreso_en is null),
    'lista', coalesce((select jsonb_agg(jsonb_build_object('estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                                           'via_ingreso', i.via_ingreso, 'ingreso_en', i.ingreso_en,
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
                                                'nuevo', nuevo, 'del_jefe', del_jefe, 'creado_en', creado_en)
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
                              where a.estado = 'listo_para_alta' or (a.estado = 'prealta' and a.prealta_hasta <= now())),
                            '[]'::jsonb),
    'altas_detenidas', coalesce((select jsonb_agg(jsonb_build_object(
                                   'estancia_id', a.id, 'nombre', a.nombre, 'cama', a.cama, 'causa', a.estado_motivo,
                                   'dias_cama_perdidos', round((extract(epoch from (
                                      select sum(coalesce(h.hasta, now()) - h.desde) from public.estancia_estados h
                                       where h.estancia_id = a.id and h.estado = 'alta_demorada')) / 86400)::numeric, 1))
                                   order by a.estado_desde)
                                   from act a where a.estado = 'alta_demorada'), '[]'::jsonb),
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
$$;

