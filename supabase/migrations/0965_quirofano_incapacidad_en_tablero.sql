-- 0965 · Quirófano (QZ, el jefe al probar en staging, 15-dic): las etiquetas RT / EG también en las
-- cirugías YA programadas. La tarjeta del tablero pinta la incapacidad (RT, EG; roja si es prolongada)
-- cuando el dato llega, pero app.quirofano_cirugia_vista (0903) no lo mandaba: solo se veía en la
-- cola. Ninguna migración anterior se edita; las dos funciones se vuelven a crear completas (cuerpo de
-- 0903 y 0931 más lo marcado «0965»).
--
-- · app.quirofano_cirugia_vista manda `incapacidad_tipo` ('RT' | 'EG' | null), `incapacidad_inicio`
--   y `prolongada` con la MISMA regla que la cola externa (0904): la incapacidad abierta ligada a la
--   cirugía (incapacidades.cirugia_id) y prolongada = más de `incapacidad_prolongada_dias` (100 de
--   fábrica) desde su inicio, contados con el día de la unidad. Para la de Piso, si la cirugía no
--   tiene una ligada, la abierta del paciente en el servicio (sin cirugía).
-- · app.hoja_del_dia_entrada la quita del renglón de la hoja del día (como los días de estancia):
--   cambia con los días y no es de la programación; así no cambia la huella de lo publicado.
--
-- Varias unidades: la incapacidad se busca dentro del servicio de la programación (que viene de la
-- sesión de quien lee el tablero).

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
                     order by x.orden desc limit 1));
end $$;
revoke all on function app.quirofano_cirugia_vista(public.programaciones_quirofano, uuid) from public, anon, authenticated, service_role;

-- ── Piezas internas ───────────────────────────────────────────────────────────────────────────
-- Un renglón de la hoja: lo del tablero (0903) sin lo que cambia solo con los días (días de
-- estancia) ni lo de la pantalla (versión, último lote), más lo que lleva el papel. Las horas en UTC
-- (texto fijo: la huella no depende de la zona de la sesión) y en la hora local de la unidad.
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
  return (v - array['version', 'ultimo_lote', 'dias_estancia', 'sala_propia',
                    'incapacidad_tipo', 'incapacidad_inicio', 'prolongada'])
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
