-- 1464: el suplente de fuera (1446) en Piso.
-- Solo en sus fechas se ofrece y se acepta como médico tratante: del primer al último día de la ausencia
-- que suple, contados con el día de su servicio. Al terminar recibe el mismo trato que una baja: sus pacientes
-- siguen siendo suyos, con su nombre, hasta que el jefe los reasigne. «Carga por médico» los enseña aparte.
-- Si hoy suple lo dice app.opera_ese_dia (1448), la misma regla con la que se ofrece como cirujano.

CREATE OR REPLACE FUNCTION app.medico_tratante_valido(medico uuid, servicio uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select exists (select from public.personal p
                  where p.id = medico and p.servicio_id = servicio and p.tipo = 'medico_base' and p.activo
                    and app.opera_ese_dia(servicio, p.id, app.hoy_del_servicio(servicio)))
$function$;

CREATE OR REPLACE FUNCTION app.datos_para_ingreso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_fecha date := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  v_cfg jsonb := app.config_censo(v_servicio);
  v_ultimo_orden smallint;
  v_siguiente jsonb;
  v_yo uuid := app.personal_actual();
begin
  select r.ultimo_orden into v_ultimo_orden from public.rol_tratante r where r.servicio_id = v_servicio;
  -- Misma regla que app.asignar_medico_rol (0016) y app.rol_del_servicio (0030), sin mover el puntero.
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and app.orden_rol(p.id) is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (app.orden_rol(p.id) <= coalesce(v_ultimo_orden, 0)), app.orden_rol(p.id)
   limit 1;

  return jsonb_build_object(
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'siguiente_rol', v_siguiente,
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'en_rol', app.orden_rol(p.id) is not null,
                                          'ausente', app.personal_ausente(p.id, v_fecha))
                       order by app.orden_rol(p.id) nulls last, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo
         and app.opera_ese_dia(v_servicio, p.id, app.hoy_del_servicio(v_servicio))), '[]'::jsonb),
    -- Del catálogo de camas cuando existe; si no, las usadas en 120 días (app.camas_libres).
    'camas_libres', app.camas_libres(v_servicio),
    'camas_catalogo', exists (select from public.camas c where c.servicio_id = v_servicio and c.activa),
    'tratante_modo', app.tratante_modo(v_servicio),
    -- Apartadas por una salida de la unidad (0191): se ven y se pueden liberar para usarlas.
    'camas_apartadas', app.camas_apartadas(v_servicio),
    'camas_ocupadas', coalesce((
      select jsonb_agg(e.cama order by e.cama) from public.estancias e
       where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null
         and not e.cama_ajena), '[]'::jsonb),
    -- Cirugías realizadas en las últimas 36 h que aún no tienen internamiento: el posquirúrgico
    -- las elige y su cirujano queda como tratante. Antecedentes: los de la última estancia del
    -- paciente en el servicio, si la hubo (si no, el embudo los pregunta).
    'cirugias', coalesce((
      select jsonb_agg(x.j order by x.fin desc nulls last) from (
        select coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) as fin,
          jsonb_build_object(
            'id', c.id,
            'paciente', jsonb_build_object('nombre', pa.nombre_completo, 'nss', pa.nss,
                                           'agregado', pa.agregado, 'alergias', to_jsonb(pa.alergias),
                                           'sin_alergias_conocidas', pa.sin_alergias_conocidas),
            'diagnostico', jsonb_build_object(
              'cie10', c.diagnostico_cie10,
              'descripcion', d.descripcion,
              'texto', c.diagnostico_texto,
              'admite_lado', coalesce(d.admite_lado, false)),
            'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                      'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                        c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
            'lado', app.lado_de_texto(coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9))),
            'fin', coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en),
            'sangrado_ml', c.sangrado_ml,
            'mayor', app.cirugia_hb_control(c),
            'cirujano', case when cx.id is not null
                          then jsonb_build_object('id', cx.id, 'nombre', cx.nombre_completo) end,
            'antecedentes', case when prev.id is not null then jsonb_build_object(
                'comorbilidades', prev.cronicas,
                'anticoagulante', prev.toma,
                'anticoagulante_detalle', prev.anticoagulante_detalle) end) as j
          from public.cirugias c
          join public.pacientes pa on pa.id = c.paciente_id
          left join public.cat_diagnosticos d on d.cie10 = c.diagnostico_cie10
          left join public.personal cx on cx.id = c.cirujano_id and cx.servicio_id = v_servicio
          left join lateral (
            select e.id, app.antecedente_anotado(e, 'cronicas') as cronicas, e.anticoagulante_detalle,
                   jsonb_array_length(app.antecedente_anotado(e, 'anticoagulante')) > 0 as toma
              from public.estancias e
             where e.paciente_id = c.paciente_id and e.servicio_id = v_servicio and e.egreso_en is not null
             order by e.egreso_en desc limit 1) prev on true
         where c.servicio_id = v_servicio and c.estado = 'realizada' and c.estancia_id is null
           and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) > now() - interval '36 hours'
           and not exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null)
         order by fin desc nulls last
         limit 12) x), '[]'::jsonb),
    -- Frecuentes: los más usados por el servicio en 180 días, completados con los de fábrica.
    'diagnosticos_frecuentes', coalesce((
      select jsonb_agg(jsonb_build_object('cie10', d.cie10, 'descripcion', d.descripcion,
                                          'admite_lado', d.admite_lado,
                                          'mayor', app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10'))
                       order by f.orden)
        from app.lista_diagnosticos_frecuentes(v_servicio) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb),
    'config', v_cfg
  );
end $function$;

CREATE OR REPLACE FUNCTION app.carga_por_medico()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'modo', app.tratante_modo(v_servicio),
    'sin_tratante', (select count(*) from public.estancias e
                      where e.servicio_id = v_servicio and e.egreso_en is null and e.medico_tratante_id is null),
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'nombre', p.nombre_completo, 'orden_rol', app.orden_rol(p.id),
               'ausente', app.personal_ausente(p.id, app.hoy_del_servicio(v_servicio)),
               'pacientes', coalesce(c.n, 0), 'graves', coalesce(c.graves, 0),
               'en_evolucion', coalesce(c.evolucion, 0), 'temporales', coalesce(c.temporales, 0))
             order by app.orden_rol(p.id) nulls last, p.nombre_completo)
        from public.personal p
        left join lateral (
          select count(*) as n, count(*) filter (where e.grave) as graves,
                 count(*) filter (where e.estado = 'en_evolucion') as evolucion,
                 count(*) filter (where e.tratante_temporal) as temporales
            from public.estancias e
           where e.servicio_id = v_servicio and e.egreso_en is null and e.medico_tratante_id = p.id) c on true
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo
         and app.opera_ese_dia(v_servicio, p.id, app.hoy_del_servicio(v_servicio))), '[]'::jsonb),
    -- Ya no se ofrecen (de baja, o de fuera sin fechas hoy), pero llevan pacientes internados.
    'ya_no_estan', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'nombre', x.nombre, 'pacientes', x.n, 'graves', x.graves,
               'en_evolucion', x.evolucion, 'temporales', x.temporales) order by x.nombre, x.id)
        from (select p.id, p.nombre_completo as nombre, count(*) as n,
                     count(*) filter (where e.grave) as graves,
                     count(*) filter (where e.estado = 'en_evolucion') as evolucion,
                     count(*) filter (where e.tratante_temporal) as temporales
                from public.estancias e
                join public.personal p on p.id = e.medico_tratante_id and p.servicio_id = v_servicio
               where e.servicio_id = v_servicio and e.egreso_en is null and p.tipo = 'medico_base'
                 and not (p.activo and app.opera_ese_dia(v_servicio, p.id, app.hoy_del_servicio(v_servicio)))
               group by p.id, p.nombre_completo) x), '[]'::jsonb),
    -- Tratantes temporales que no son médicos de base (residentes que ingresaron sin cama).
    'temporales_sin_base', (select count(*) from public.estancias e
                             join public.personal p on p.id = e.medico_tratante_id
                            where e.servicio_id = v_servicio and e.egreso_en is null and e.tratante_temporal
                              and p.tipo <> 'medico_base'));
end $function$;

-- Los médicos que elige el paciente (1440), con la misma regla que app.medico_tratante_valido: lo que se ofrece es lo que se acepta.
-- Solo esa condición, sobre la versión vigente.
do $$
declare
  v text := pg_get_functiondef('app.atencion_inicio(bytea, uuid)'::regprocedure);
  v_antes text := $x$m.servicio_id = p.servicio_id and m.tipo = 'medico_base' and m.activo$x$;
begin
  if length(v) - length(replace(v, v_antes, '')) <> length(v_antes) then
    raise exception 'app.atencion_inicio ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, v_antes || $x$
                    and app.opera_ese_dia(p.servicio_id, m.id, app.hoy_del_servicio(p.servicio_id))$x$);
end $$;
