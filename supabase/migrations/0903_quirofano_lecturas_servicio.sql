-- 0903 · Quirófano (Q2A): lecturas de «Mi servicio» (docs/propuestas/quirofano-plan-tecnico.md §2.3
-- y §7.3; docs/especificacion/quirofano-servicio.md §3 y §5).
--
--  · app.cola_piso(): la cola «Por programar · Piso». Entran solos los «Listo para programar» sin
--    cirugía programada, con sus avisos que no detienen (analíticas anormales) y «Sin protocolo
--    completo» (camino 2) con lo que falta. «Detenidos», con su motivo: listos que requieren
--    material sin pedir («Falta pedir el material») y los que solo detiene una detención de
--    «Programar» (piel o infección, otro). Lo que sigue en «Completar protocolo» no entra.
--  · app.tablero_servicio(desde, hasta): las salas del servicio (las que tienen algún tramo suyo en
--    el rango, o son fijas suyas), sus tramos, y SOLO sus cirugías; las que están en una sala que no
--    es suya ese turno van aparte («En sala colegiada»). Más lo que el tablero necesita: hoy y zona
--    de la unidad, turnos, preparación, festivos, cirujanos y ausencias del servicio.
--  · app.quirofano_mes(mes): por día, cuántas del servicio (piso y externa) y cuánto queda libre en
--    sus tramos; festivos marcados.
--
-- Varias unidades: el servicio y la unidad salen de la sesión en la primera línea; nunca devuelven
-- pacientes de otro servicio (de las salas compartidas solo se cuenta el tiempo ocupado).

create or replace function app.quirofano_edad(p_paciente uuid, p_fecha date, p_respaldo smallint) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select extract(year from age(p_fecha, pa.fecha_nacimiento))::integer
                     from public.pacientes pa where pa.id = p_paciente and pa.fecha_nacimiento is not null),
                  p_respaldo::integer)
$$;
revoke all on function app.quirofano_edad(uuid, date, smallint) from public, anon, authenticated, service_role;

-- Exige una sesión del servicio (jefe, suplente, médico de base, residente) con Quirófano.
create or replace function app.quirofano_exigir_servicio() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_servicio is null or app.unidad_quirofano() is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  return v_servicio;
end $$;
revoke all on function app.quirofano_exigir_servicio() from public, anon, authenticated, service_role;

-- ── Cola de Piso ───────────────────────────────────────────────────────────────────────────────
create or replace function app.cola_piso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  e public.estancias;
  j jsonb;
  m jsonb;
  c public.cirugias;
  pa public.pacientes;
  v_det jsonb;
  v_meta public.metas_tiempo;
  v_sin jsonb;
  out jsonb := '[]'::jsonb;
begin
  for e in select * from public.estancias x
            where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
              and x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
              and not exists (select from public.cirugias c2 where c2.estancia_id = x.id and c2.servicio_id = v_servicio
                                                               and c2.estado = 'programada')
            order by x.ingreso_en, x.id loop
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    v_det := null;
    if e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false) then
      m := app.material_de_estancia(e);
      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean then
        v_det := jsonb_build_object('titulo', 'Falta pedir el material',
                                    'detalle', 'Pide el material en su ficha (vale de material) para poder programarlo.',
                                    'por_material', true);
      end if;
    elsif jsonb_array_length(coalesce(j -> 'motivos', '[]')) > 0
          and not exists (select from jsonb_array_elements(j -> 'motivos') x where x ->> 'clave' <> 'detencion') then
      m := app.material_de_estancia(e);
      v_det := jsonb_build_object('titulo', 'Detenido',
                                  'detalle', (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                                  'por_material', false);
    else
      continue;
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
     order by x.creado_en, x.id limit 1;
    select * into pa from public.pacientes x where x.id = e.paciente_id;
    v_meta := app.meta_tiempo_para(v_servicio, e.diagnostico_cie10);
    v_sin := j -> 'sin_protocolo_completo';
    out := out || jsonb_build_object(
      'estancia_id', e.id, 'cirugia_id', c.id, 'version', e.version,
      'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
      'edad', app.quirofano_edad(pa.id, app.hoy_de_la_unidad(e.unidad_id), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', app.dias_estancia(e), 'ingreso_en', e.ingreso_en,
      'reloj', case when v_meta.id is not null then jsonb_build_object(
                 'nombre', v_meta.nombre, 'horas', round((extract(epoch from now() - e.ingreso_en) / 3600)::numeric, 1),
                 'horas_amarillo', v_meta.horas_amarillo, 'horas_rojo', v_meta.horas_rojo) end,
      'diagnostico', coalesce(nullif(btrim(e.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(e.diagnostico_cie10, ''),
      'procedimiento', coalesce(c.procedimiento_planeado_texto, nullif(btrim(e.tratamiento_requerido), ''), ''),
      'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
      'tratante_id', e.medico_tratante_id,
      'tratante', (select x.nombre_completo from public.personal x where x.id = e.medico_tratante_id and x.servicio_id = v_servicio),
      'material', case when (m ->> 'requiere')::boolean then m end,
      'sangre', case when c.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
      'tipo_sangre', pa.tipo_sangre,
      'avisos', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'avisos') x), '[]'),
      'sin_protocolo', case when v_sin is not null then jsonb_build_object(
                         'motivo', v_sin ->> 'motivo_texto', 'quien', v_sin ->> 'por', 'cuando', v_sin -> 'en',
                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       end,
      'detenido', v_det,
      'posicion', (select o.posicion from public.cola_orden o
                    where o.servicio_id = v_servicio and o.estancia_id = e.id and o.anulado_en is null));
    m := null;
  end loop;
  return out;
end $$;
revoke all on function app.cola_piso() from public, anon, authenticated, service_role;
grant execute on function app.cola_piso() to authenticated;

-- ── Una cirugía programada del servicio para el tablero (interna) ──────────────────────────────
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
    'nombre', app.nombre_de_programacion(p) ->> 'texto',
    -- El último cambio del servicio (para «Deshacer» del aviso).
    'ultimo_lote', (select x.lote from public.programacion_cambios x
                     where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                     order by x.orden desc limit 1));
end $$;
revoke all on function app.quirofano_cirugia_vista(public.programaciones_quirofano, uuid) from public, anon, authenticated, service_role;

-- ── Tablero del servicio ───────────────────────────────────────────────────────────────────────
create or replace function app.tablero_servicio(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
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
end $$;
revoke all on function app.tablero_servicio(date, date) from public, anon, authenticated, service_role;
grant execute on function app.tablero_servicio(date, date) to authenticated;

-- ── Mes ────────────────────────────────────────────────────────────────────────────────────────
create or replace function app.quirofano_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_propio uuid := app.servicio_hospital_propio();
  v_desde date;
  v_hasta date;
begin
  if p_mes is null then
    raise exception 'Falta el mes' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_mes)::date;
  v_hasta := (v_desde + interval '1 month' - interval '1 day')::date;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'fecha', d.fecha, 'piso', d.piso, 'externa', d.externa, 'tramo_min', d.tramo_min,
             'ocupado_min', d.ocupado_min, 'libre_min', greatest(d.tramo_min - d.ocupado_min, 0),
             'festivo', d.festivo) order by d.fecha), '[]')
      from (
        select g::date as fecha,
               (select count(*) from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
                 where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                   and p.fecha = g::date and c.estancia_id is not null) as piso,
               (select count(*) from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
                 where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                   and p.fecha = g::date and c.estancia_id is null) as externa,
               coalesce((select sum(tm.fin - tm.ini)
                           from app.tramos_de_la_unidad(v_unidad, g::date, g::date) t
                           join app.quirofano_turnos_minutos(v_unidad) tm on tm.turno = t.turno
                          where v_propio is not null and t.asignacion = 'servicio'
                            and t.servicio_hospital_id = v_propio), 0)::integer as tramo_min,
               coalesce((select sum(p.duracion_min) from public.programaciones_quirofano p
                          where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                            and p.fecha = g::date), 0)::integer as ocupado_min,
               (select f.nombre from app.festivos_de_unidad(v_unidad, g::date, g::date) f) as festivo
          from generate_series(v_desde, v_hasta, interval '1 day') g
      ) d);
end $$;
revoke all on function app.quirofano_mes(date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_mes(date) to authenticated;
