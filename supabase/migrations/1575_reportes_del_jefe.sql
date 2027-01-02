-- 1575 · Reportes del jefe (Ángel, 30-dic y 2-ene): estancia prolongada, en espera de cirugía y qué les falta, procedimientos
-- del mes y suspendidas con su causa. Una sola lectura de lo que ya está capturado; no guarda nada.
--
--  · Solo el jefe y su suplente, y solo lo de su servicio: lo decide app.jefatura_de_la_sesion().
--  · Estancia prolongada: más días que `estancia_prolongada_dias` de Configuración.
--  · En espera: de piso y de consulta externa, sin fecha. Son las de las colas de Quirófano más quien todavía junta su protocolo.
--  · Suspendidas: las que cuentan en la estadística (1529), en el mes del día en que se iban a operar.
--  · Lo que le falta a cada quien sale del mismo juez que usa el censo (app.censo_reglas). El texto lo arma la app.

create function app.reportes_del_jefe(p_mes date default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := (app.jefatura_de_la_sesion()).servicio_id;
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_unidad(v_unidad);
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_mes date := date_trunc('month', coalesce(p_mes, v_hoy))::date;
  v_fin date := (v_mes + interval '1 month')::date;
  v_censo jsonb := app.config_censo(v_servicio);
  v_dias integer := (v_censo ->> 'estancia_prolongada_dias')::integer;
  c record;
  v_largos uuid[];
  v_esperan uuid[];
begin
  if v_mes > v_hoy or v_mes < date '2000-01-01' then
    raise exception 'Mes no válido' using errcode = '22023';
  end if;
  select * into c from app.config_externa(v_servicio);

  select coalesce(array_agg(e.id) filter (where app.dias_estancia_en(e, v_zona) > v_dias), '{}'),
         coalesce(array_agg(e.id) filter (where
           (e.requiere_protocolo and e.estado in ('recien_ingresado', 'listo_para_programar')
            or exists (select from app.programar_directo_fila(e))
            or exists (select from public.cirugia_suspensiones s join public.cirugias x on x.id = s.cirugia_id and x.servicio_id = v_servicio
                        where s.servicio_id = v_servicio and x.estancia_id = e.id and s.tipo = 'suspendida' and x.estado = 'suspendida'
                          and s.resuelta_en is null and s.anulada_en is null and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is null))
           and not exists (select from public.cirugias x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'programada')), '{}')
    into v_largos, v_esperan
    from public.estancias e
   where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null and e.invalidada_en is null;

  return jsonb_build_object(
    'hoy', v_hoy, 'mes', v_mes, 'prolongada_dias', v_dias, 'zona', v_zona,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio and s.unidad_id = v_unidad),

    'piso', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'cama', e.cama, 'paciente', pa.nombre_completo, 'nss', pa.nss,
        -- Sin fecha de nacimiento, como en el censo: la de su ingreso más los años que pasaron.
        'edad', app.quirofano_edad(pa.id, v_hoy, (e.edad_al_ingreso + extract(year from v_hoy) - extract(year from app.fecha_local(e.ingreso_en, v_zona)))::smallint),
        'diagnostico', jsonb_build_object('texto', e.diagnostico_texto, 'lado', e.lado,
          'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10)),
        'ingreso', app.fecha_local(e.ingreso_en, v_zona), 'dias', app.dias_estancia_en(e, v_zona),
        'medico', (select m.nombre_completo from public.personal m where m.id = e.medico_tratante_id and m.servicio_id = v_servicio),
        'prolongada', e.id = any (v_largos), 'espera', e.id = any (v_esperan),
        'estado', e.estado, 'estado_motivo', e.estado_motivo, 'prealta_hasta', e.prealta_hasta,
        'demorada', e.estado = 'alta_demorada' or app.alta_demorada_desde(e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(v_censo), now()) is not null,
        'con_servicio', (select m.servicio_conjunto from public.manejos_conjuntos m
                          where m.estancia_id = e.id and m.servicio_id = v_servicio and m.concluido_en is null),
        'fecha_cirugia', (select p.fecha from public.cirugias x
                            join public.programaciones_quirofano p on p.cirugia_id = x.id and p.servicio_id = v_servicio and p.liberada_en is null
                           where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'programada' order by p.fecha < v_hoy, p.fecha limit 1),
        'pendientes', (select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'descripcion', x.descripcion, 'datos', x.datos)
                                                 order by x.creado_en, x.id), '[]')
                         from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto'))
      || case when e.id = any (v_esperan) then jsonb_build_object(
        -- La espera de quien ya se operó en este internamiento corre desde esa cirugía.
        'espera_desde', app.fecha_local(greatest(e.ingreso_en, op.en), v_zona),
        'procedimiento', coalesce(app.procedimiento_de_cirugia(cx.procedimiento_planeado_texto, cx.procedimiento_planeado_id, cx.procedimiento_planeado_cie9),
                                  nullif(btrim(e.tratamiento_requerido), '')),
        -- «No requiere protocolo» y «ya no está en protocolo» no son algo que falte.
        'faltan', (select coalesce(jsonb_agg(m order by o), '[]') from jsonb_array_elements(k.juicio -> 'motivos') with ordinality y (m, o)
                    where case when dir.id is null then m ->> 'clave' not in ('sin_protocolo', 'estado') else m ->> 'clave' = 'detencion' end),
        'directo', dir.id is not null, 'grave', e.grave,
        'material', (select jsonb_build_object('requiere', y.m -> 'requiere', 'elegido', y.m -> 'solicitado', 'estado', y.m -> 'estado')
                       from (select app.material_de_estancia(e) as m offset 0) y),
        'suspendida', (select s.que_falta from public.cirugia_suspensiones s
                        where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.resuelta_en is null and s.anulada_en is null limit 1))
      else '{}' end
      order by app.dias_estancia_en(e, v_zona) desc, pa.nombre_completo, e.id), '[]')
      from public.estancias e
      join public.pacientes pa on pa.id = e.paciente_id and pa.unidad_id = v_unidad
      left join app.censo_reglas(v_esperan) k on k.estancia_id = e.id
      left join lateral app.programar_directo_fila(e) dir on true
      left join lateral (select max(coalesce(x.salida_quirofano, x.entrada_quirofano, x.cerrada_en)) as en from public.cirugias x
                          where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'realizada') op on true
      left join lateral (select x.* from public.cirugias x
                          where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado in ('en_cola', 'suspendida')
                          order by x.estado = 'suspendida' desc, x.creado_en, x.id limit 1) cx on true
     where e.id = any (v_largos || v_esperan) and e.servicio_id = v_servicio),

    'externa', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'paciente', pa.nombre_completo, 'nss', pa.nss, 'edad', coalesce(se.edad, app.quirofano_edad(pa.id, v_hoy, ur.edad)), 'urgencia', x.origen = 'urgencia',
        'diagnostico', jsonb_build_object('texto', app.diagnostico_de_cirugia(x.diagnostico_texto, x.diagnostico_cie10), 'lado', x.lado),
        'procedimiento', app.procedimiento_de_cirugia(x.procedimiento_planeado_texto, x.procedimiento_planeado_id, x.procedimiento_planeado_cie9),
        'espera_desde', coalesce(se.enviada_el, app.fecha_local(x.solicitada_en, v_zona)), 'internado', en.id is not null, 'cama', en.cama,
        'vencidos', (select coalesce(jsonb_agg(v.punto order by v.o), '[]') from (values
                       (1, 'laboratorios', app.vence_protocolo(se.labs_fecha, c.laboratorios)),
                       (2, 'vpo', app.vence_protocolo(se.vpo_fecha, c.vpo)),
                       (3, 'vpa', app.vence_protocolo(se.vpa_fecha, c.vpa))) v (o, punto, el) where app.estado_vigencia(v.el, v_hoy) = 'vencida'),
        'material', case when x.requiere_material or sm.id is not null then jsonb_build_object(
                      'requiere', true, 'elegido', sm.id is not null, 'estado', coalesce(sm.estado::text, 'solicitado')) end,
        'suspendida', su.que_falta, 'estudios_faltan', to_jsonb(app.faltan_de_externa(se.id)),
        'incapacidad_dias', (select app.dias_de_incapacidad(i.inicio, v_hoy) from public.incapacidades i
                              where i.cirugia_id = x.id and i.servicio_id = v_servicio and i.cerrada_en is null
                              order by i.creado_en desc limit 1))
      order by coalesce(se.enviada_el, app.fecha_local(x.solicitada_en, v_zona)), x.id), '[]')
      from public.cirugias x
      left join public.cirugia_urgencias ur on ur.cirugia_id = x.id and ur.servicio_id = v_servicio
      left join public.solicitudes_externa se on se.cirugia_id = x.id and se.servicio_id = v_servicio
      join public.pacientes pa on pa.id = x.paciente_id and pa.unidad_id = v_unidad
      left join public.solicitudes_material sm on sm.cirugia_id = x.id and sm.servicio_id = v_servicio and sm.anulada_en is null
      left join lateral (select s.* from public.cirugia_suspensiones s
                          where s.cirugia_id = x.id and s.servicio_id = v_servicio and s.resuelta_en is null and s.anulada_en is null limit 1) su on true
      left join public.estancias en on en.paciente_id = x.paciente_id and en.servicio_id = v_servicio and en.egreso_en is null and en.invalidada_en is null and en.requiere_protocolo
     where x.servicio_id = v_servicio
       -- La urgencia que se suspendió sin estar internado también espera.
       and (x.origen = 'externa' and se.id is not null and se.retirada_en is null or x.origen = 'urgencia' and x.estancia_id is null and x.estado = 'suspendida')
       and (x.estado = 'en_cola' or x.estado = 'suspendida' and su.tipo = 'suspendida' and coalesce(su.egreso_estancia_id, su.salida_estancia_id) is null)
       -- El que ya está en piso sale una vez, con su cama.
       and not coalesce(x.estancia_id = any (v_esperan) or en.id = any (v_esperan), false)),

    'hechas', (select coalesce(jsonb_agg(h.fila order by h.fecha desc, h.entrada desc nulls last, h.id), '[]') from (
      select x.id, f.fecha, x.entrada_quirofano as entrada, jsonb_build_object(
        'id', x.id, 'fecha', f.fecha, 'paciente', pa.nombre_completo, 'nss', pa.nss,
        'edad', app.quirofano_edad(pa.id, f.fecha, coalesce(e.edad_al_ingreso, se.edad, ur.edad)),
        'diagnostico', jsonb_build_object('texto', coalesce(app.diagnostico_de_cirugia(x.diagnostico_texto, x.diagnostico_cie10), e.diagnostico_texto),
                                          'lado', coalesce(x.lado, e.lado)),
        'procedimiento', coalesce(
          app.procedimiento_de_cirugia(x.procedimiento_realizado_texto, x.procedimiento_realizado_id, x.procedimiento_realizado_cie9),
          app.procedimiento_de_cirugia(x.procedimiento_planeado_texto, x.procedimiento_planeado_id, x.procedimiento_planeado_cie9)),
        'cirujano', (select m.nombre_completo from public.personal m where m.id = x.cirujano_id and m.servicio_id = v_servicio),
        'sala', (select sa.nombre from public.salas sa where sa.id = p.sala_id and sa.unidad_id = v_unidad),
        'turno', coalesce(p.turno, (select q.turno from app.quirofano_ubicar(v_unidad, x.entrada_quirofano) q)),
        'urgencia', x.origen = 'urgencia') as fila
        from public.cirugias x
        join public.pacientes pa on pa.id = x.paciente_id and pa.unidad_id = v_unidad
        left join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio
        left join public.solicitudes_externa se on se.cirugia_id = x.id and se.servicio_id = v_servicio
        left join public.cirugia_urgencias ur on ur.cirugia_id = x.id and ur.servicio_id = v_servicio
        left join public.programaciones_quirofano p on p.cirugia_id = x.id and p.servicio_id = v_servicio and p.liberada_en is null
        cross join lateral (select coalesce(app.fecha_local(x.entrada_quirofano, v_zona), p.fecha, app.fecha_local(x.cerrada_en, v_zona)) as fecha) f
       where x.servicio_id = v_servicio and x.estado = 'realizada' and f.fecha >= v_mes and f.fecha < v_fin) h),

    'suspendidas', (select coalesce(jsonb_agg(h.fila order by h.fecha desc, h.en desc, h.id), '[]') from (
      select s.id, p.fecha, s.registrada_en as en, jsonb_build_object(
        'id', s.id, 'fecha', p.fecha, 'paciente', pa.nombre_completo, 'nss', pa.nss,
        'edad', app.quirofano_edad(pa.id, p.fecha, coalesce(e.edad_al_ingreso, se.edad, ur.edad)),
        'procedimiento', app.procedimiento_de_cirugia(x.procedimiento_planeado_texto, x.procedimiento_planeado_id, x.procedimiento_planeado_cie9),
        'cirujano', (select m.nombre_completo from public.personal m where m.id = x.cirujano_id and m.servicio_id = v_servicio),
        'causa', s.causa, 'causa_texto', (select o.texto from app.causas_oficiales() o where o.clave = s.causa),
        'que_falta', s.que_falta, 'estudios_faltan', to_jsonb(s.faltan),
        'cancelada', s.tipo = 'cancelada' or (x.estado = 'cancelada' and s.operada_en_id is null),
        -- La que se le dio al reprogramarla; si esa ya no vale, la que tiene hoy.
        'nueva_fecha', coalesce(app.suspension_operada_el(s),
          (select n.fecha from public.programaciones_quirofano n where n.id = s.reprogramada_en_id and n.servicio_id = v_servicio
              and (n.liberada_en is null or n.liberada_motivo = 'suspendida')),
          (select n.fecha from public.programaciones_quirofano n
            where n.cirugia_id = x.id and n.servicio_id = v_servicio and n.liberada_en is null and x.estado in ('programada', 'realizada')))) as fila
        from public.cirugia_suspensiones s
        join public.programaciones_quirofano p on p.id = s.programacion_id and p.servicio_id = v_servicio
        join public.cirugias x on x.id = s.cirugia_id and x.servicio_id = v_servicio
        join public.pacientes pa on pa.id = x.paciente_id and pa.unidad_id = v_unidad
        left join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio
        left join public.solicitudes_externa se on se.cirugia_id = x.id and se.servicio_id = v_servicio
        left join public.cirugia_urgencias ur on ur.cirugia_id = x.id and ur.servicio_id = v_servicio
       where s.servicio_id = v_servicio and s.cuenta_en_estadistica and s.anulada_en is null and p.fecha >= v_mes and p.fecha < v_fin) h));
end $$;
comment on function app.reportes_del_jefe(date) is
  'Los cuatro reportes del jefe, de su servicio: estancia prolongada, en espera de cirugía, procedimientos del mes y suspendidas. Solo lectura; solo el jefe o su suplente (1575).';
revoke all on function app.reportes_del_jefe(date) from public, anon;
grant execute on function app.reportes_del_jefe(date) to authenticated;
