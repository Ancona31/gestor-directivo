-- Registro de cambios (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): cuando solo cambiaron unos pacientes, la lectura
-- pide menos veces a la base. No cambia lo que se ve ni quién puede verlo.

-- Lo que el censo lee aparte de los renglones, en una sola consulta. Cada pieza es la función de siempre, con su permiso y el
-- servicio de la sesión. Lo que va por paciente se lee solo de la lista; lo demás, del servicio, como hasta hoy.
create function app.piezas_del_censo(p_estancias uuid[]) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.servicio_id() is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'asignaciones', app.asignaciones_de_pendientes(),
    'prioritarios', app.prioritarios(),
    'solicitudes', app.solicitudes_de_pendientes(),
    'hilos', app.hilos_de_valoracion(p_estancias),
    'altas', app.altas_iniciadas_vigentes(),
    'demoras', app.demoras_de_alta(),
    'por_completar', app.ingresos_por_completar(),
    'sin_contestar', app.antecedentes_sin_contestar(),
    'donadores', app.donadores_de_pacientes(p_estancias),
    'orden', to_jsonb(app.orden_del_censo()));
end $$;
revoke all on function app.piezas_del_censo(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.piezas_del_censo(uuid[]) to authenticated;

-- Lo nuevo desde el último pase (1001), solo de esos pacientes. Sin lista, el servicio entero, como hasta hoy.
drop function app.novedades_del_pase();
create function app.novedades_del_pase(p_estancias uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de lectura' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_object_agg(x.id::text, x.n)
      from (select e.id,
                   (select count(*)
                      from app.entradas_de_estancia(e.id, ((app.ultimo_pase_de(e.id, v_ahora)) ->> 'desde')::timestamptz,
                                                    true) t
                     where t.en <= v_ahora) as n
              from public.estancias e
             where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
               and (p_estancias is null or e.id = any (p_estancias))) x
     where x.n > 0), '{}'::jsonb);
end $$;
comment on function app.novedades_del_pase(uuid[]) is
  'Por cama (1001): cuántas entradas del historial hay desde el último pase de visita (app.ultimo_pase_de). Con lista, solo esas (1580). Solo lectura.';
revoke all on function app.novedades_del_pase(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.novedades_del_pase(uuid[]) to authenticated;

-- El censo de unos cuantos no cuenta las camas libres del servicio: nadie las usa de ahí. Lo demás, igual que en la 1542.
CREATE OR REPLACE FUNCTION app.censo_del_dia(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_local(desde, app.zona_horaria_sesion()) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg), 'config_labs', app.config_labs_con((select cs.banderas from public.configuracion_servicio cs where cs.servicio_id = (select id from s)), (select conf from cfg)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', case when p_estancias is null then app.camas_libres((select id from s)) end,
  -- 1376 · Quien está en otro servicio con una cama de aquí anotada y con quién la comparte: {estancia: [las otras]}.
  'camas_por_aclarar', coalesce((
    select jsonb_object_agg(e.id, coalesce((
             select jsonb_agg(x.id order by x.id) from public.estancias x
              where x.servicio_id = (select id from s) and x.egreso_en is null and x.id <> e.id
                and app.clave_de_cama(x.servicio_id, x.cama) = app.clave_de_cama(e.servicio_id, e.cama)
                and (not x.cama_ajena or app.cama_por_aclarar(x.id, x.servicio_id, x.cama))), '[]'::jsonb))
      from public.camas_por_aclarar c
      join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id and e.egreso_en is null
     where c.servicio_id = (select id from s) and c.aclarada_en is null), '{}'::jsonb),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en, e.id)
                           from public.estancias e
                           join app.censo_filas(p_estancias) f on f.estancia_id = e.id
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
             'planeada', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9), 'planeada_cie9', app.cie9_de_cirugia(c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9), 'realizada_cie9', app.cie9_de_cirugia(c.procedimiento_realizado_cie9, c.procedimiento_realizado_id),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id and m.servicio_id = c.servicio_id),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id and so.servicio_id = c.servicio_id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
));
end $function$;
revoke all on function app.censo_del_dia(uuid[]) from public, anon;
grant execute on function app.censo_del_dia(uuid[]) to authenticated;
