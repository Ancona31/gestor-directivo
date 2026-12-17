-- 0989 · Quirófano, etapa 4 (Q4B): lo que leen las pantallas de la colegiada
-- (docs/especificacion/quirofano-colegiada.md §2, §6.1, §6.3, §6.4 y §7; plan técnico §2.3).
--
--  · app.tablero_colegiado(desde, hasta): TODAS las salas de la unidad con su dueño de cada tramo y
--    todas las cirugías de todos los servicios (todos ven todo de cada cirugía: paciente, NSS,
--    diagnóstico, operación y cirujano; ocultarlo entre servicios está «Descartado», origen §4).
--    NUNCA la lista de listos de ningún servicio (esa la lee el jefe en su cola, §7). Lo lee quien
--    ve la colegiada (app.ve_colegiada(): moderadores, jefes y suplentes, gente de la colegiada);
--    médicos de base, residentes, proveedor, kiosko y la vecina no.
--  · app.panel_colegiada(ciclo): el panel de la junta (asistentes, compromisos, revisión de la
--    sesión pasada, suspendidas de la semana pasada, solicitudes y el resumen para cerrar). Lo ven
--    todos los de la colegiada (como consulta); solo el moderador escribe (0988).
--  · app.buscar_cie9 (0880, parche en sitio): la operación del formulario corto con el buscador de
--    siempre, abierto también a quien ve la colegiada (el moderador sin servicio, su gente).
--  · app.quirofano_cirugia_vista (misma firma; la última, 0965): el renglón «En sala colegiada» de
--    «Mi servicio» suma «autorizada», el último cambio que hizo la colegiada y sus compromisos; y el
--    programado de Piso con laboratorios alterados (0960), su letrero rojo (`labs_alterados`). La
--    hoja del día (app.hoja_del_dia_entrada, 0965) los quita: no mueven la huella de lo publicado.
--  · app.quirofano_version (misma firma; la última, 0984) suma las cuatro tablas de la junta.
--
-- Varias unidades: la unidad sale de la sesión (app.colegiada_sesion()) en la primera línea.

-- ── 1. Una cirugía para el tablero colegiado (interna) ─────────────────────────
create or replace function app.colegiada_cirugia_vista(p public.programaciones_quirofano, p_moderador boolean,
                                                       p_servicio_hospital uuid, p_servicio_argus uuid,
                                                       p_personal uuid)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  o public.cirugias_otros_servicios;
  m public.solicitudes_material;
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
  v_tramo text := app.colegiada_tramo_de(p);
  v_piso boolean;
  v_movible boolean;
begin
  if p.cirugia_id is not null then
    select * into c from public.cirugias where id = p.cirugia_id;
    select * into e from public.estancias x where x.id = c.estancia_id and x.egreso_en is null and x.invalidada_en is null;
    select * into pa from public.pacientes where id = c.paciente_id;
    select * into m from public.solicitudes_material x
     where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  else
    select * into o from public.cirugias_otros_servicios where id = p.cirugia_otro_id;
    select * into m from public.solicitudes_material x
     where x.unidad_id = p.unidad_id and x.cirugia_otro_id = o.id and x.anulada_en is null;
  end if;
  v_piso := c.estancia_id is not null;
  v_movible := coalesce(c.estado, 'programada') = 'programada' and p.fecha > app.hoy_de_la_unidad(p.unidad_id)
    and (coalesce(p_moderador, false)
         or (p.servicio_hospital_id = p_servicio_hospital
             and (p.cirugia_id is null or p.servicio_id = p_servicio_argus)
             and (v_tramo = 'propio' or v_piso
                  or coalesce((app.colegiada_regla_carga(p.unidad_id, p.fecha, false) ->> 'puede')::boolean, false))));
  return jsonb_build_object(
    'id', p.id, 'version', p.version, 'sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno,
    'inicio', p.inicio, 'fin', p.fin,
    'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'autorizada', p.estado = 'programada' and v_tramo <> 'propio' and not v_piso and p.ciclo_id is not null
                  and exists (select from public.colegiada_ciclos k
                               where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
    'tramo', v_tramo,
    'servicio_hospital_id', p.servicio_hospital_id,
    'tipo', case when p.cirugia_id is not null then 'argus' else 'otro' end,
    'paciente', coalesce(pa.nombre_completo, o.paciente_nombre, ''),
    'nss', coalesce(pa.nss, o.nss, ''), 'agregado', coalesce(pa.agregado, o.agregado, ''),
    'edad', case when c.id is not null then app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso) else o.edad end,
    'diagnostico', coalesce(nullif(btrim(coalesce(c.diagnostico_texto, o.diagnostico_texto)), ''),
                            (select d.descripcion from public.cat_diagnosticos d
                              where d.cie10 = coalesce(c.diagnostico_cie10, o.diagnostico_cie10)), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, o.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(coalesce(c.procedimiento_planeado_texto, o.procedimiento_texto)), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x
                                where x.codigo = coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9)), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9, ''),
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), o.cirujano_nombre, ''),
    'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                     when coalesce(o.requiere_material, c.requiere_material, false)
                       then jsonb_build_object('nombre', coalesce(o.material_texto, 'Material'), 'estado', 'solicitado') end,
    'sangre', case when coalesce(c.sangre_paquetes, o.sangre_paquetes) is not null
                   then jsonb_build_object('paquetes', coalesce(c.sangre_paquetes, o.sangre_paquetes),
                                           'tipo', coalesce(c.sangre_tipo, o.sangre_tipo)) end,
    -- Hospitalizado (Piso): para el aviso del moderador antes de moverlo.
    'hospitalizado', case when e.id is not null then jsonb_build_object('cama', e.cama, 'dias', app.dias_estancia(e)) end,
    -- Piso 0960: letrero rojo de laboratorios alterados (los textos) del programado hospitalizado.
    'labs_alterados', app.colegiada_labs_de(c, e),
    'cambio_posterior', exists (select from public.programacion_cambios x
                                 where x.programacion_id = p.id and x.servicio_id = p.servicio_id and x.tras_cierre_colegiada),
    'compromisos', (select count(*) from public.colegiada_compromisos k
                     where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                       and k.estado = 'pendiente'),
    'mis_compromisos', p_personal is not null
                       and exists (select from public.colegiada_compromisos k
                                    where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                      and k.responsable_personal_id = p_personal),
    'solicitud', (select jsonb_build_object('id', s.id, 'tipo', s.tipo) from public.colegiada_solicitudes_cambio s
                   where s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente'),
    'movible', v_movible);
end $$;
revoke all on function app.colegiada_cirugia_vista(public.programaciones_quirofano, boolean, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- ── 2. El tablero colegiado ────────────────────────────────────────────────────
-- ≤ 31 días. {hoy, zona, desde, hasta, estrenado, sesion {grupo, moderador, servicio_hospital_id,
-- listos, personal_id}, preparacion_min, turnos[], servicios[{id, nombre, abreviatura, color, opera,
-- argus}], salas[{id, nombre, orden, turnos, fin_de_semana, admite, permitidos[], ofrece_huecos,
-- fija}], tramos[{sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido}],
-- cerrados{fecha: motivo}, festivos{fecha: nombre}, pausada, ciclos[{id, desde, hasta, fase,
-- junta_en, version}], cirugias[app.colegiada_cirugia_vista]}
create or replace function app.tablero_colegiado(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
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
    'cirugias', (select coalesce(jsonb_agg(app.colegiada_cirugia_vista(p, ses.moderador, ses.servicio_hospital,
                                                                         ses.servicio_argus, ses.personal_id)
                                           order by p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                  where p.unidad_id = ses.unidad and p.liberada_en is null
                    and p.fecha between p_desde - 1 and p_hasta + 1));
end $$;
revoke all on function app.tablero_colegiado(date, date) from public, anon, authenticated, service_role;
grant execute on function app.tablero_colegiado(date, date) to authenticated;

-- ── 3. El panel de la junta ────────────────────────────────────────────────────
create or replace function app.colegiada_compromiso_json(k public.colegiada_compromisos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', k.id, 'version', k.version, 'ciclo_id', k.ciclo_id, 'texto', k.texto, 'para_fecha', k.para_fecha,
    'estado', k.estado, 'anotado_en', k.anotado_en, 'revisado_en', k.revisado_en,
    'responsable_personal_id', k.responsable_personal_id,
    'responsable', coalesce((select x.nombre_completo from public.personal x where x.id = k.responsable_personal_id),
                            (select h.nombre from public.servicios_hospital h where h.id = k.responsable_servicio_hospital_id)),
    'servicio_hospital_id', coalesce(k.responsable_servicio_hospital_id,
                                     (select d.servicio_hospital_id from app.colegiada_directorio(k.unidad_id) d
                                       where d.personal_id = k.responsable_personal_id)),
    'programacion', (select jsonb_build_object(
                        'id', p.id, 'fecha', p.fecha, 'sala', (select s.nombre from public.salas s where s.id = p.sala_id),
                        'inicio_min', (extract(epoch from (p.inicio at time zone app.zona_horaria_unidad(p.unidad_id))
                                                         - p.fecha::timestamp) / 60)::integer,
                        'servicio_hospital_id', p.servicio_hospital_id,
                        'paciente', coalesce((select pa.nombre_completo from public.cirugias c
                                               join public.pacientes pa on pa.id = c.paciente_id where c.id = p.cirugia_id),
                                             (select o.paciente_nombre from public.cirugias_otros_servicios o
                                               where o.id = p.cirugia_otro_id)))
                       from public.programaciones_quirofano p
                      where p.id = k.programacion_id and p.unidad_id = k.unidad_id))
$$;
revoke all on function app.colegiada_compromiso_json(public.colegiada_compromisos) from public, anon, authenticated, service_role;

create or replace function app.colegiada_lugar_json(p_unidad uuid, p_sala uuid, p_inicio timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('sala_id', p_sala, 'sala', (select s.nombre from public.salas s where s.id = p_sala and s.unidad_id = p_unidad),
                            'fecha', u.fecha, 'inicio_min',
                            (extract(epoch from (p_inicio at time zone app.zona_horaria_unidad(p_unidad)) - u.fecha::timestamp) / 60)::integer)
    from app.quirofano_ubicar(p_unidad, p_inicio) u
   where p_sala is not null and p_inicio is not null
$$;
revoke all on function app.colegiada_lugar_json(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- {ciclo, anterior, directorio[{personal_id, nombre, cargo, servicio_hospital_id, servicio_nombre,
-- grupo, moderador, presente}], compromisos[], revision[] (los de la junta anterior), suspendidas
-- {app[], mano[]} (de la semana que repartió la junta anterior), solicitudes[], resumen}
create or replace function app.panel_colegiada(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_pausada boolean;
begin
  select * into ses from app.colegiada_sesion();
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = ses.unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  v_pausada := app.colegiada_pausada(ses.unidad);
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = ses.unidad and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;
  return jsonb_build_object(
    'ciclo', app.colegiada_ciclo_json(c, v_pausada, now(), ses.moderador, ses.grupo, ses.servicio_hospital),
    'anterior', case when a.id is not null then jsonb_build_object(
                  'id', a.id, 'semana', a.semana, 'desde', lower(a.rango), 'hasta', upper(a.rango) - 1,
                  'junta_en', a.junta_en, 'cerrada', a.cerrada_en is not null) end,
    'directorio', coalesce((select jsonb_agg(jsonb_build_object(
                     'personal_id', d.personal_id, 'nombre', d.nombre, 'cargo', d.cargo,
                     'servicio_hospital_id', d.servicio_hospital_id, 'servicio_nombre', d.servicio_nombre,
                     'grupo', d.grupo, 'moderador', d.moderador,
                     'presente', coalesce((select s.presente from public.colegiada_asistencias s
                                            where s.unidad_id = ses.unidad and s.ciclo_id = c.id
                                              and s.personal_id = d.personal_id), false))
                     order by d.moderador desc, d.nombre)
                     from app.colegiada_directorio(ses.unidad) d), '[]'::jsonb),
    'compromisos', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                               from public.colegiada_compromisos k
                              where k.unidad_id = ses.unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'revision', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                            from public.colegiada_compromisos k
                           where a.id is not null and k.unidad_id = ses.unidad and k.ciclo_id = a.id
                             and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', jsonb_build_object(
      -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
      'app', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', x.id, 'servicio_hospital_id', p.servicio_hospital_id, 'fecha', p.fecha,
                 'paciente', pa.nombre_completo,
                 'procedimiento', coalesce(nullif(btrim(ci.procedimiento_planeado_texto), ''), ''),
                 'causa', x.causa, 'detalle', x.detalle, 'reprogramada', x.resuelta_en is not null)
                 order by p.fecha, p.inicio)
                 from public.cirugia_suspensiones x
                 join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
                 join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
                 join public.pacientes pa on pa.id = ci.paciente_id
                where x.unidad_id = ses.unidad and x.anulada_en is null and x.tipo = 'suspendida'
                  and p.fecha >= c.semana - 7 and p.fecha < c.semana), '[]'::jsonb),
      'mano', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', x.id, 'servicio_hospital_id', x.servicio_hospital_id, 'paciente', x.paciente_texto,
                  'procedimiento', x.operacion_texto, 'causa', x.causa, 'anotada_en', x.anotada_en)
                  order by x.anotada_en)
                  from public.colegiada_suspendidas_mano x
                 where x.unidad_id = ses.unidad and x.ciclo_id = c.id and x.anulada_en is null), '[]'::jsonb)),
    'solicitudes', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', s.id, 'version', s.version, 'tipo', s.tipo, 'estado', s.estado, 'motivo', s.motivo,
                       'rechazo', s.rechazo, 'rechazo_texto', s.rechazo_texto, 'solicitada_en', s.solicitada_en,
                       'resuelta_en', s.resuelta_en, 'servicio_hospital_id', s.servicio_hospital_id,
                       'solicitante', (select x.nombre_completo from public.personal x where x.id = s.solicitada_por),
                       'mia', s.solicitada_por = ses.personal_id,
                       'programacion_id', s.programacion_id,
                       'antes', (select app.colegiada_lugar_json(ses.unidad, p.sala_id, p.inicio)
                                         || jsonb_build_object('paciente',
                                              coalesce((select pa.nombre_completo from public.cirugias ci
                                                         join public.pacientes pa on pa.id = ci.paciente_id
                                                        where ci.id = p.cirugia_id),
                                                       (select o.paciente_nombre from public.cirugias_otros_servicios o
                                                         where o.id = p.cirugia_otro_id)),
                                              'duracion_min', p.duracion_min)
                                   from public.programaciones_quirofano p
                                  where p.id = s.programacion_id and p.unidad_id = s.unidad_id),
                       'propuesta', app.colegiada_lugar_json(ses.unidad, (s.propuesta ->> 'sala_id')::uuid,
                                                             (s.propuesta ->> 'inicio')::timestamptz)
                                    || jsonb_build_object(
                                         'paciente', coalesce(s.propuesta -> 'cirugia' ->> 'paciente',
                                                              (select pa.nombre_completo from public.cirugias ci
                                                                 join public.pacientes pa on pa.id = ci.paciente_id
                                                                where ci.id = (s.propuesta ->> 'cirugia_id')::uuid
                                                                  and ci.unidad_id = s.unidad_id)),
                                         'procedimiento', s.propuesta -> 'cirugia' ->> 'procedimiento',
                                         'duracion_min', coalesce((s.propuesta -> 'cirugia' ->> 'duracion_min')::integer,
                                                                  (s.propuesta ->> 'duracion_min')::integer)))
                       order by (s.estado = 'pendiente') desc, s.solicitada_en)
                       from public.colegiada_solicitudes_cambio s
                      where s.unidad_id = ses.unidad and s.ciclo_id = c.id), '[]'::jsonb),
    'resumen', app.colegiada_resumen_cierre(c));
end $$;
revoke all on function app.panel_colegiada(uuid) from public, anon, authenticated, service_role;
grant execute on function app.panel_colegiada(uuid) to authenticated;

-- ── 4. La operación del formulario corto: el buscador CIE-9 de siempre ─────────
-- app.buscar_cie9 (0880, parche en sitio) solo buscaba con un ámbito de servicio; el moderador sin
-- servicio y la gente de la colegiada también capturan la operación del formulario corto. Se abre a
-- quien ve la colegiada (app.ve_colegiada()); lo demás no cambia (lo del servicio solo con servicio).
-- La función trae la cláusula «set pg_trgm.word_similarity_threshold». Si la biblioteca de pg_trgm
-- aún no está cargada en la sesión, ese parámetro es un marcador sin definir y fijarlo exige
-- superusuario (en el Supabase alojado: «permission denied to set parameter», 42501); cargada, es
-- un parámetro de usuario común. Por eso primero se llama una función de pg_trgm (en su esquema,
-- public en local y extensions en Supabase). 0880 no lo necesitó: antes creaba un índice trigrama.
do $$
declare
  d text;
  viejo text := $v$if q = '' or v_ambito is null or v_ambito not in ('jefe', 'personal', 'quirofano', 'colegiada') then$v$;
begin
  execute format('select %I.word_similarity(%L, %L)',
                 (select n.nspname from pg_extension x join pg_namespace n on n.oid = x.extnamespace
                   where x.extname = 'pg_trgm'), 'a', 'a');
  d := pg_get_functiondef('app.buscar_cie9(text, integer)'::regprocedure);
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0989: app.buscar_cie9 cambió; revisa el parche de la colegiada';
  end if;
  execute replace(d, viejo,
    $v$if q = '' or ((v_ambito is null or v_ambito not in ('jefe', 'personal', 'quirofano', 'colegiada'))
                 and not coalesce(app.ve_colegiada(), false)) then$v$);
end $$;

-- ── 5. «Mi servicio»: el renglón «En sala colegiada» y el letrero de laboratorios ─────────────
-- app.quirofano_cirugia_vista (misma firma; la última es la de 0965, completa) suma «autorizada», el
-- último cambio que hizo la colegiada, sus compromisos y el letrero rojo de laboratorios alterados.
-- app.hoja_del_dia_entrada (misma firma, la de 0965) los quita: no son de la hoja ni de su huella.
-- El letrero rojo de laboratorios alterados (Piso 0960) de una cirugía programada de un
-- hospitalizado: los textos («Hb 9.9, menor de 10») o null. Con la estancia ya leída. Interna.
create or replace function app.colegiada_labs_de(c public.cirugias, e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  l jsonb;
begin
  if c.id is null or e.id is null or e.egreso_en is not null or e.invalidada_en is not null
     or c.estado <> 'programada' then
    return null;
  end if;
  l := app.labs_alterados_con(e);
  if not coalesce((l ->> 'alterado')::boolean, false) then
    return null;
  end if;
  return coalesce((select jsonb_agg(m ->> 'texto') from jsonb_array_elements(l -> 'motivos') m), '[]'::jsonb);
end $$;
revoke all on function app.colegiada_labs_de(public.cirugias, public.estancias) from public, anon, authenticated, service_role;

create or replace function app.quirofano_cirugia_vista(p public.programaciones_quirofano, p_propio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  s public.salas;
  m public.solicitudes_material;
  u record;
  v_dueno public.turno_quirurgico;
  v_propia boolean;
  -- 0965: la incapacidad (RT/EG) y si es prolongada.
  inc record;
  v_prolongada integer;
begin
  select * into c from public.cirugias where id = p.cirugia_id;
  select * into e from public.estancias where id = c.estancia_id;
  select * into pa from public.pacientes where id = c.paciente_id;
  select * into s from public.salas where id = p.sala_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_dueno := app.quirofano_turno_dueno(p.unidad_id, u.turno, u.minuto);
  v_propia := exists (select from app.tramos_de_la_unidad(p.unidad_id, p.fecha, p.fecha, p.sala_id) t
                       where t.turno = v_dueno and t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio);
  -- 0965: como la cola externa (0904): la abierta ligada a la cirugía; si no hay, la abierta del
  -- paciente en el servicio sin cirugía (la de Piso).
  select i.tipo, i.inicio into inc from public.incapacidades i
   where i.servicio_id = p.servicio_id and i.cerrada_en is null
     and (i.cirugia_id = c.id or (i.cirugia_id is null and i.paciente_id = c.paciente_id))
   order by (i.cirugia_id is not null) desc, i.creado_en desc
   limit 1;
  if inc.inicio is not null then
    select x.prolongada into v_prolongada from app.config_externa(p.servicio_id) x;
  end if;
  return jsonb_build_object(
    'id', p.id, 'cirugia_id', c.id, 'version', p.version, 'sala_id', p.sala_id, 'sala', s.nombre,
    'sala_propia', v_propia, 'fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'fin', p.fin,
    -- Minuto dentro de su día quirúrgico (el de madrugada del nocturno, ≥ 1440).
    'inicio_min', (extract(epoch from (p.inicio at time zone app.zona_horaria_unidad(p.unidad_id)) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'origen', case when c.estancia_id is not null then 'piso' else c.origen::text end,
    'estancia_id', c.estancia_id,
    'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
    'edad', app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso),
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), ''),
    'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
    'mandada_por', case when c.estancia_id is null
                        then (select x.nombre_completo from public.personal x where x.id = c.solicitante_id) end,
    'material', case when m.id is not null then jsonb_build_object(
                  'nombre', m.nombre, 'estado', m.estado,
                  'detalle', case when m.estado = 'confirmado' then 'Confirmado el ' || to_char(m.confirmada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI')
                                  else 'Solicitado el ' || to_char(m.solicitada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI') end) end,
    'sangre', case when c.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'notas', c.notas,
    -- 0965: RT / EG y prolongada (más de los días configurados desde su inicio, hoy de la unidad).
    'incapacidad_tipo', case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
    'incapacidad_inicio', inc.inicio,
    'prolongada', inc.inicio is not null
                  and app.dias_de_incapacidad(inc.inicio, app.hoy_de_la_unidad(p.unidad_id)) > v_prolongada,
    'nombre', app.nombre_de_programacion(p) ->> 'texto',
    -- El último cambio del servicio (para «Deshacer» del aviso).
    'ultimo_lote', (select x.lote from public.programacion_cambios x
                     where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                     order by x.orden desc limit 1))
    -- E4B (0989): lo de la colegiada que el servicio ve en su renglón «En sala colegiada».
    || jsonb_build_object(
      -- Propuesta que la junta ya autorizó (sala que no es del servicio, con su ciclo cerrado).
      'autorizada', p.estado = 'programada' and not v_propia and c.estancia_id is null and p.ciclo_id is not null
                    and exists (select from public.colegiada_ciclos k
                                 where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
      -- El último movimiento que hizo alguien que no es del servicio (el moderador en la junta).
      'cambio_colegiada', (select jsonb_build_object(
                                    'de', app.fecha_dia_mes((x.antes ->> 'fecha')::date) || ' ' ||
                                          to_char((x.antes ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'a', app.fecha_dia_mes((x.despues ->> 'fecha')::date) || ' ' ||
                                         to_char((x.despues ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'quien', (select y.nombre_completo from public.personal y where y.id = x.por),
                                    'cuando', x.en, 'posterior', x.tras_cierre_colegiada)
                             from public.programacion_cambios x
                            where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                              and x.tipo in ('movida', 'intercambiada', 'recorrida') and x.antes is not null
                              and x.despues is not null
                              and not exists (select from public.personal y where y.id = x.por and y.servicio_id = p.servicio_id)
                            order by x.orden desc limit 1),
      -- Sus compromisos pendientes de la colegiada.
      'compromisos', coalesce((select jsonb_agg(jsonb_build_object(
                                 'texto', k.texto, 'para_fecha', k.para_fecha,
                                 'responsable', coalesce((select y.nombre_completo from public.personal y where y.id = k.responsable_personal_id),
                                                         (select h.nombre from public.servicios_hospital h where h.id = k.responsable_servicio_hospital_id)))
                                 order by k.para_fecha, k.creado_en)
                                 from public.colegiada_compromisos k
                                where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                  and k.estado = 'pendiente'), '[]'::jsonb),
      -- Piso 0960: el programado con laboratorios alterados lleva su letrero rojo (los textos).
      'labs_alterados', app.colegiada_labs_de(c, e));
end $$;
revoke all on function app.quirofano_cirugia_vista(public.programaciones_quirofano, uuid) from public, anon, authenticated, service_role;

create or replace function app.hoja_del_dia_entrada(p public.programaciones_quirofano, p_propio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.quirofano_cirugia_vista(p, p_propio);
  c public.cirugias;
  pa public.pacientes;
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
begin
  select * into c from public.cirugias x where x.id = p.cirugia_id and x.servicio_id = p.servicio_id;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  -- 0965: sin la incapacidad (cambia con los días; no es de la programación).
  -- 0989: tampoco lo de la colegiada ni el letrero de laboratorios (no son de la hoja).
  return (v - array['version', 'ultimo_lote', 'dias_estancia', 'sala_propia',
                    'incapacidad_tipo', 'incapacidad_inicio', 'prolongada',
                    'autorizada', 'cambio_colegiada', 'compromisos', 'labs_alterados'])
    || jsonb_build_object(
      'inicio', to_char(p.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'fin', to_char(p.fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'hora_inicio', to_char(p.inicio at time zone v_zona, 'HH24:MI'),
      'hora_fin', to_char(p.fin at time zone v_zona, 'HH24:MI'),
      'sala_orden', (select s.orden from public.salas s where s.id = p.sala_id and s.unidad_id = p.unidad_id),
      'sexo', pa.sexo,
      'alergias', to_jsonb(coalesce(pa.alergias, '{}'::text[])),
      'folio', c.folio,
      'folio_texto', case when c.folio is not null then
                       coalesce((select h.abreviatura from public.servicios_hospital h
                                  where h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id), 'QX')
                       || '-' || lpad(c.folio::text, 6, '0') end,
      'cirujano_matricula', (select m.matricula from public.medicos_base m
                              where m.personal_id = c.cirujano_id and m.servicio_id = p.servicio_id));
end $$;
revoke all on function app.hoja_del_dia_entrada(public.programaciones_quirofano, uuid)
  from public, anon, authenticated, service_role;

-- ── 6. La huella de Quirófano en vivo suma lo de la junta ───────────────────────
--
-- app.quirofano_version (misma firma): UNA definición final, la de 0984 completa (etapas 1–3 y el
-- ciclo de Q4A) más las cuatro tablas de 0985 con el disparador `quirofano` (guarda 22). Sin datos de
-- pacientes: solo cuántas filas y la suma del hash de su versión.

create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material (0850): lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- El hospital (0860): configuración de la unidad.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_unidad x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_turnos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.servicios_hospital x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.salas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_servicios_permitidos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_semana_tipo x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_excepciones x
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    -- Festivos (0870): todos los cambios de la unidad (ver 0871).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad),
    -- Programación (0900).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.programaciones_quirofano x
      where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cola_orden x where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad),
    -- Consulta externa (0890, 0904): las solicitudes del servicio de la sesión (la cola externa).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_externa x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Cierre y suspensión (0942): las cirugías del servicio con programación en el rango (cerrar no
    -- cambia la programación viva) y sus suspensiones (la pestaña «Suspendidas»).
    (select count(*) || '.' || coalesce(sum(hashtext(c.xmin::text)::bigint), 0)
       from public.cirugias c
      where c.servicio_id = v_servicio and c.unidad_id = v_unidad
        and exists (select from public.programaciones_quirofano p
                     where p.cirugia_id = c.id and p.servicio_id = v_servicio
                       and p.fecha between p_desde - 1 and p_hasta + 1)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugia_suspensiones x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Publicar (0930, Q3A; 0942 lo había dejado fuera): lo publicado y las hojas quirúrgicas impresas
    -- del servicio en el rango.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.publicaciones_dia x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.impresos_quirofano x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'hoja_quirurgica'
        and x.fecha between p_desde and p_hasta),
    -- Urgencias (0950, Q3C; 0954): las de la última semana y las que siguen sin cerrar, con el
    -- estado de su cirugía (cerrar o suspender una urgencia cambia la cirugía, no la urgencia).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text || '/' || coalesce(
              (select c.xmin::text || c.estado::text from public.cirugias c
                where c.id = x.cirugia_id and c.servicio_id = v_servicio), ''))::bigint), 0)
       from public.cirugia_urgencias x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad
        and (x.guardia >= app.hoy_de_la_unidad(v_unidad) - 8
             or exists (select from public.cirugias c
                         where c.id = x.cirugia_id and c.servicio_id = v_servicio and c.estado = 'programada'))),
    -- Colegiada (0981, Q4A; 0984): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad),
    -- La junta (0985, Q4B): compromisos, asistentes, suspendidas a mano y solicitudes de cambio de la
    -- unidad (tablas chicas; se ven en el panel y en el tablero colegiado).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_compromisos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_asistencias x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_suspendidas_mano x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_solicitudes_cambio x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
