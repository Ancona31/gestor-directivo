-- 1139 · Quirófano: las cirugías suspendidas y canceladas se ven en su lugar, atenuadas
-- (decisión de Ángel, 18-dic-2026: «Atenuadas en su hueco»).
--
-- Hasta hoy, suspender o cancelar (app.fn_suspender, 0953) libera la programación (`liberada_en`,
-- `liberada_motivo`) y la cirugía sale de los tableros: su hueco queda libre de inmediato. Ángel
-- decidió que se sigan viendo, ATENUADAS, en el lugar que tenían, solo HOY y en días PASADOS (en un
-- día futuro el hueco solo queda libre para reprogramar), y sin bloquear el hueco.
--
-- De dónde sale el lugar original: la programación liberada NO se borra ni se modifica al
-- liberarse; conserva sala, fecha, turno, inicio, fin y duración. `cirugia_suspensiones`
-- (0940) la nombra en `programacion_id`, con su tipo, causa oficial, detalle, qué falta, quién y
-- cuándo. No hace falta guardar ninguna foto nueva: toda suspensión o cancelación registrada con
-- su programación ya tiene su lugar. Las que no tienen programación (urgencias, que no ocupan
-- sala, o una cirugía que no estaba programada al registrarse) no tienen lugar y no se muestran.
-- Las anuladas tampoco.
--
-- Qué cambia (misma firma, seguridad, search_path y permisos; cuerpo copiado de su última
-- definición: app.tablero_servicio de 0903 y app.tablero_colegiado de 0989):
--  · app.tablero_servicio: campo NUEVO 'no_realizadas', con la forma de 'cirugias'
--    (app.quirofano_cirugia_vista) más 'estado' = 'suspendida' | 'cancelada' y 'no_realizada'
--    {tipo, causa, causa_texto, detalle, que_falta, quien, cuando, cirugia_id, reprogramable}.
--    Solo las del servicio de la sesión y de su unidad.
--  · app.tablero_colegiado: campo NUEVO 'no_realizadas', con la forma de 'cirugias'
--    (app.colegiada_cirugia_vista: lo mismo que cualquier persona de la colegiada ve de una
--    cirugía) más 'estado', 'movible' = false y 'no_realizada' (lo de arriba y 'del_servicio':
--    es del servicio de Argus de la sesión). Solo las de la unidad de la sesión.
--  Ningún campo existente cambia (Piso lee 'cirugias' de app.tablero_servicio).
--
-- Regla de oro intacta: son solo informativas. No están en 'cirugias', así que nada de lo que
-- cuenta la ocupación (nada se encima, «No alcanza el tiempo quirúrgico», arrastre, hoja del día,
-- publicación, mes) las ve; la exclusión de la base ya las ignoraba (liberadas).
--
-- «Hoy» es el de la unidad (app.hoy_de_la_unidad): ninguna zona fija.

CREATE OR REPLACE FUNCTION app.tablero_servicio(p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_propio uuid := app.servicio_hospital_propio();
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', v_zona,
    'desde', p_desde, 'hasta', p_hasta,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'servicio_hospital', (select jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura, 'color', h.color)
                            from public.servicios_hospital h where h.id = v_propio),
    'estrenado', exists (select from public.quirofano_unidad q where q.unidad_id = v_unidad),
    'puede_programar', coalesce(app.es_jefe(), false) and v_propio is not null,
    'preparacion_min', coalesce((select q.preparacion_min from public.quirofano_unidad q where q.unidad_id = v_unidad), 45),
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'turno', t.turno,
                  'inicio', lpad((t.ini / 60)::text, 2, '0') || ':' || lpad((t.ini % 60)::text, 2, '0'),
                  'fin', lpad(((t.fin % 1440) / 60)::text, 2, '0') || ':' || lpad((t.fin % 60)::text, 2, '0'))
                  order by t.turno), '[]') from app.quirofano_turnos_minutos(v_unidad) t),
    'salas', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'turnos', to_jsonb(s.turnos),
                  'fin_de_semana', s.opera_fin_de_semana) order by s.orden, s.nombre, s.id), '[]')
                from public.salas s
               where s.unidad_id = v_unidad and s.quitada_en is null and v_propio is not null
                 and (s.fija_servicio_hospital_id = v_propio
                      or exists (select from app.tramos_de_la_unidad(v_unidad, p_desde, p_hasta, s.id) t
                                  where t.asignacion = 'servicio' and t.servicio_hospital_id = v_propio))),
    'tramos', (select coalesce(jsonb_agg(jsonb_build_object('sala_id', t.sala_id, 'fecha', t.fecha, 'turno', t.turno)
                                         order by t.fecha, t.sala_id, t.turno), '[]')
                 from app.tramos_de_la_unidad(v_unidad, p_desde, p_hasta) t
                where v_propio is not null and t.asignacion = 'servicio' and t.servicio_hospital_id = v_propio),
    'cerrados', (select coalesce(jsonb_object_agg(x.fecha, x.motivo), '{}')
                   from (select e.fecha, min(coalesce(e.motivo, 'Sin quirófano')) as motivo
                           from public.sala_excepciones e
                          where e.unidad_id = v_unidad and e.anulada_en is null and e.asignacion = 'cerrada'
                            and e.turno is null and e.fecha between p_desde and p_hasta
                          group by e.fecha) x),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}')
                   from app.festivos_de_unidad(v_unidad, p_desde, p_hasta) f),
    -- 1139: las suspendidas y canceladas de hoy y de días pasados, en el lugar que tenían
    -- (la programación liberada guarda sala, fecha, inicio y duración). Solo informativas: aparte
    -- de 'cirugias', no ocupan el hueco y la app no las cuenta para nada.
    'no_realizadas', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) || jsonb_build_object(
                        'estado', x.tipo, 'no_realizada', jsonb_build_object(
                        'tipo', x.tipo, 'causa', x.causa, 'causa_texto', app.causa_con_grupo(x.causa),
                        'detalle', x.detalle, 'que_falta', x.que_falta,
                        'quien', (select y.nombre_completo from public.personal y where y.id = x.registrada_por),
                        'cuando', x.registrada_en, 'cirugia_id', x.cirugia_id,
                        'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null))
                        order by p.inicio, p.id), '[]')
                        from public.cirugia_suspensiones x
                        join public.programaciones_quirofano p on p.id = x.programacion_id and p.servicio_id = x.servicio_id
                       where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulada_en is null
                         and p.unidad_id = v_unidad and p.liberada_en is not null and p.cirugia_id is not null
                         and p.fecha between p_desde - 1 and p_hasta + 1
                         and p.fecha <= app.hoy_de_la_unidad(v_unidad)),
    'cirugias', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) order by p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                  where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                    and p.cirugia_id is not null and p.fecha between p_desde - 1 and p_hasta + 1),
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('personal_id', a.personal_id, 'desde', a.desde,
                                                               'hasta', a.hasta, 'tipo', a.tipo)), '[]')
                    from public.ausentismos a
                   where a.servicio_id = v_servicio and a.anulado_en is null
                     and a.desde <= p_hasta and a.hasta >= p_desde));
end $function$;

CREATE OR REPLACE FUNCTION app.tablero_colegiado(p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  v_zona text;
  v_pausada boolean;
begin
  select * into ses from app.colegiada_sesion();
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 31 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  v_zona := app.zona_horaria_unidad(ses.unidad);
  v_pausada := app.colegiada_pausada(ses.unidad);
  return jsonb_build_object(
    'hoy', app.hoy_de_la_unidad(ses.unidad), 'zona', v_zona, 'desde', p_desde, 'hasta', p_hasta,
    'estrenado', ses.anfitrion is not null and exists (select from public.quirofano_unidad q where q.unidad_id = ses.unidad),
    'sesion', jsonb_build_object(
      'grupo', ses.grupo, 'moderador', ses.moderador, 'servicio_hospital_id', ses.servicio_hospital,
      'personal_id', ses.personal_id,
      -- Solo el jefe o su suplente programan de su lista de listos (su cola; nunca la de otro servicio).
      'listos', ses.servicio_argus is not null and ses.servicio_hospital is not null and coalesce(app.es_jefe(), false)),
    'preparacion_min', coalesce((select q.preparacion_min from public.quirofano_unidad q where q.unidad_id = ses.unidad), 45),
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'turno', t.turno,
                  'inicio', lpad((t.ini / 60)::text, 2, '0') || ':' || lpad((t.ini % 60)::text, 2, '0'),
                  'fin', lpad(((t.fin % 1440) / 60)::text, 2, '0') || ':' || lpad((t.fin % 60)::text, 2, '0'))
                  order by t.turno), '[]') from app.quirofano_turnos_minutos(ses.unidad) t),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color,
                     'opera', h.opera, 'argus', h.servicio_argus_id is not null)
                     order by h.opera desc, h.nombre), '[]')
                    from public.servicios_hospital h where h.unidad_id = ses.unidad and h.quitado_en is null),
    'salas', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'turnos', to_jsonb(s.turnos),
                  'fin_de_semana', s.opera_fin_de_semana, 'admite', s.admite, 'ofrece_huecos', s.ofrece_huecos,
                  'fija', s.fija_servicio_hospital_id,
                  'permitidos', coalesce((select jsonb_agg(x.servicio_hospital_id) from public.sala_servicios_permitidos x
                                           where x.sala_id = s.id and x.unidad_id = ses.unidad), '[]'))
                  order by s.orden, s.nombre, s.id), '[]')
                from public.salas s where s.unidad_id = ses.unidad and s.quitada_en is null),
    'tramos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'sala_id', t.sala_id, 'fecha', t.fecha, 'turno', t.turno, 'asignacion', t.asignacion,
                  'servicio_hospital_id', t.servicio_hospital_id, 'ofrecido', t.ofrecido)
                  order by t.fecha, t.sala_id, t.turno), '[]')
                 from app.tramos_de_la_unidad(ses.unidad, p_desde, p_hasta) t),
    'cerrados', (select coalesce(jsonb_object_agg(x.fecha, x.motivo), '{}')
                   from (select e.fecha, min(coalesce(e.motivo, 'Sin quirófano')) as motivo
                           from public.sala_excepciones e
                          where e.unidad_id = ses.unidad and e.anulada_en is null and e.asignacion = 'cerrada'
                            and e.turno is null and e.fecha between p_desde and p_hasta
                          group by e.fecha) x),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}')
                   from app.festivos_de_unidad(ses.unidad, p_desde, p_hasta) f),
    'pausada', v_pausada,
    'ciclos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', c.id, 'desde', lower(c.rango), 'hasta', upper(c.rango) - 1, 'junta_en', c.junta_en,
                  'fase', app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, v_pausada, now()),
                  'version', c.version) order by c.semana, c.junta_en), '[]')
                 from public.colegiada_ciclos c
                where c.unidad_id = ses.unidad and c.rango && daterange(p_desde, p_hasta + 1, '[)')),
    -- 1139: las suspendidas y canceladas de hoy y de días pasados de los servicios de Argus de la
    -- unidad, en el lugar que tenían; lo mismo que se ve de cualquier cirugía del tablero, más su
    -- causa. Solo informativas (aparte de 'cirugias'; nunca movibles).
    'no_realizadas', (select coalesce(jsonb_agg(app.colegiada_cirugia_vista(p, ses.moderador, ses.servicio_hospital,
                                                                              ses.servicio_argus, ses.personal_id)
                        || jsonb_build_object('estado', x.tipo, 'movible', false, 'no_realizada', jsonb_build_object(
                          'tipo', x.tipo, 'causa', x.causa, 'causa_texto', app.causa_con_grupo(x.causa),
                          'detalle', x.detalle, 'que_falta', x.que_falta,
                          'quien', (select y.nombre_completo from public.personal y where y.id = x.registrada_por),
                          'cuando', x.registrada_en, 'cirugia_id', x.cirugia_id,
                          'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null,
                          'del_servicio', ses.servicio_argus is not null and p.servicio_id = ses.servicio_argus))
                        order by p.inicio, p.id), '[]')
                        from public.cirugia_suspensiones x
                        join public.programaciones_quirofano p on p.id = x.programacion_id and p.servicio_id = x.servicio_id
                       where x.unidad_id = ses.unidad and x.anulada_en is null
                         and p.unidad_id = ses.unidad and p.liberada_en is not null and p.cirugia_id is not null
                         and p.fecha between p_desde - 1 and p_hasta + 1
                         and p.fecha <= app.hoy_de_la_unidad(ses.unidad)),
    'cirugias', (select coalesce(jsonb_agg(app.colegiada_cirugia_vista(p, ses.moderador, ses.servicio_hospital,
                                                                         ses.servicio_argus, ses.personal_id)
                                           order by p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                  where p.unidad_id = ses.unidad and p.liberada_en is null
                    and p.fecha between p_desde - 1 and p_hasta + 1));
end $function$;
