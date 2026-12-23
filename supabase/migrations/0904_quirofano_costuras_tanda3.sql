-- 0904 · Quirófano, integración de la tercera tanda (I3): costuras entre Q2B (0890, solicitud de
-- consulta externa) y Q2A (0900–0903, programación). Ninguna migración anterior se edita.
--
-- 1. app.mis_solicitudes(): lee la fecha de public.programaciones_quirofano DIRECTO (0890 la leía con
--    SQL dinámico «si la tabla existe», porque Q2B se escribió antes que Q2A). Los nombres del plan
--    coinciden con la tabla real (cirugia_id, servicio_id, liberada_en, fecha, turno, inicio,
--    estado). Misma firma y salida; filtra además por la unidad y toma la programación viva (la que
--    vale), sea cual sea el estado de la cirugía.
-- 2. app.cola_externa(): agrega `posicion`, el acomodo a mano de la jefatura (public.cola_orden, cola
--    'externa', 0900), como app.cola_piso: el tablero lo usa para el orden guardado. Cambia la forma
--    de la salida, así que se quita y se vuelve a crear con sus permisos (misma firma).
-- 3. app.quirofano_aviso_vigencia(cirugía, fecha): además del de Piso (laboratorios, 30 días), avisa
--    en consulta externa, con las vigencias CONFIGURADAS del servicio (app.config_externa, 0890), qué
--    estudio vence el día de la cirugía o antes. Mismo texto y borde que el tablero (vigencias.ts,
--    vencenAntesDeLaCirugia). Programar y mover lo devuelven en sus avisos (clave `vence_antes`).
-- 4. En vivo: public.solicitudes_externa lleva el disparador `quirofano` y entra en la huella
--    app.quirofano_version (lo del servicio de la sesión). Antes, una solicitud nueva solo avisaba
--    por el en vivo de Piso (cirugias, 0690), cuya huella solo cuenta cirugías con internamiento: la
--    cola de consulta externa del tablero no se ponía al día sola. La señal lleva solo la unidad (sin
--    sala ni fecha) y nunca datos del paciente; la guarda 22 de 999 exige la tabla en la huella.
--
-- Varias unidades: todo filtra por el servicio y la unidad de la sesión (nunca del cliente).

-- ── 1. Mis solicitudes: la fecha, directa de la programación ────────────────────────────────────
create or replace function app.mis_solicitudes()
returns table (
  solicitud_id uuid,
  cirugia_id uuid,
  paciente text,
  edad integer,
  nss text,
  agregado text,
  diagnostico text,
  procedimiento text,
  estado public.estado_cirugia,
  enviada_el date,
  espera_dias_habiles integer,     -- solo en cola
  incapacidad_tipo text,
  incapacidad_inicio date,
  prolongada boolean,
  prioritaria boolean,
  ruta text,
  programada jsonb,                -- {fecha, turno, inicio, estado} o null
  archivos integer
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_hoy date;
  c record;
  r record;
  v_prog jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  for r in
    select se.id as solicitud_id, cx.id as cirugia_id, pa.nombre_completo as paciente, se.edad::integer as edad,
           pa.nss, pa.agregado, cx.diagnostico_texto as diagnostico,
           cx.procedimiento_planeado_texto as procedimiento, cx.estado, se.enviada_el,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
     where se.servicio_id = v_servicio and se.declarado_por = v_yo
     order by se.declarado_en desc
     limit 200
  loop
    v_prog := null;
    -- La programación viva de la cirugía (una sola por cirugía: programaciones_cirugia_viva).
    select jsonb_build_object('fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'estado', p.estado)
      into v_prog
      from public.programaciones_quirofano p
     where p.cirugia_id = r.cirugia_id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
       and p.liberada_en is null;
    solicitud_id := r.solicitud_id;
    cirugia_id := r.cirugia_id;
    paciente := r.paciente;
    edad := r.edad;
    nss := r.nss;
    agregado := r.agregado;
    diagnostico := r.diagnostico;
    procedimiento := r.procedimiento;
    estado := r.estado;
    enviada_el := r.enviada_el;
    espera_dias_habiles := case when r.estado = 'en_cola'
                                then app.dias_habiles_entre_unidad(v_unidad, r.enviada_el, v_hoy) end;
    incapacidad_tipo := r.incapacidad_tipo;
    incapacidad_inicio := r.incapacidad_inicio;
    prolongada := r.incapacidad_inicio is not null
                  and app.dias_de_incapacidad(r.incapacidad_inicio, v_hoy) > c.prolongada;
    prioritaria := r.prioritaria;
    ruta := r.ruta;
    programada := v_prog;
    archivos := r.archivos;
    return next;
  end loop;
end $$;
revoke all on function app.mis_solicitudes() from public, anon, authenticated, service_role;
grant execute on function app.mis_solicitudes() to authenticated;

-- ── 2. Cola de consulta externa con el acomodo a mano ───────────────────────────────────────────
drop function app.cola_externa();
create function app.cola_externa()
returns table (
  id uuid,                         -- la cirugía (lo que recibe fn_programar)
  solicitud_id uuid,
  version integer,                 -- de la cirugía
  paciente_id uuid,
  paciente text,
  edad integer,
  nss text,                        -- 10 dígitos
  agregado text,
  diagnostico text,
  diagnostico_cie10 text,
  procedimiento text,
  procedimiento_cie9 text,
  procedimiento_id uuid,
  mandada_por_id uuid,
  mandada_por text,                -- también el cirujano propuesto
  enviada_el date,
  enviada_en timestamptz,
  prioritaria boolean,
  ruta text,                       -- ambulatoria · con_ingreso
  incapacidad_tipo text,           -- RT · EG · null
  incapacidad_inicio date,
  dias_incapacidad integer,
  prolongada boolean,
  laboratorios_fecha date,
  vpo_fecha date,
  vpa_fecha date,
  vence_punto text,                -- laboratorios · vpo · vpa (el que vence primero)
  vence_el date,
  vence_en_dias integer,           -- de hoy al vencimiento (0 o menos: vencida)
  vigencia text,                   -- vigente · por_vencer · vencida
  archivos integer,
  requiere_material boolean,
  material_nombre text,
  material_estado public.estado_material,
  sangre_paquetes smallint,
  sangre_tipo text,
  espera_dias_habiles integer,
  espera_semaforo text,            -- verde · naranja · rojo
  orden_sugerido integer,
  posicion numeric                 -- acomodo a mano (cola_orden, 0900); null = el sugerido
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_hoy date;
  c record;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select cx.id, se.id as solicitud_id, cx.version, pa.id as paciente_id, pa.nombre_completo as paciente,
           se.edad::integer as edad, pa.nss, pa.agregado,
           cx.diagnostico_texto as diagnostico, cx.diagnostico_cie10,
           cx.procedimiento_planeado_texto as procedimiento, cx.procedimiento_planeado_cie9 as procedimiento_cie9,
           cx.procedimiento_planeado_id as procedimiento_id,
           se.declarado_por as mandada_por_id, pe.nombre_completo as mandada_por,
           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio,
           case when inc.inicio is not null then app.dias_de_incapacidad(inc.inicio, v_hoy) end as dias_incapacidad,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha,
           app.vence_protocolo(se.labs_fecha, c.laboratorios) as vence_labs,
           app.vence_protocolo(se.vpo_fecha, c.vpo) as vence_vpo,
           app.vence_protocolo(se.vpa_fecha, c.vpa) as vence_vpa,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           cx.requiere_material, sm.nombre as material_nombre, sm.estado as material_estado,
           cx.sangre_paquetes, cx.sangre_tipo,
           app.dias_habiles_entre_unidad(v_unidad, se.enviada_el, v_hoy) as espera
      from public.cirugias cx
      join public.solicitudes_externa se on se.cirugia_id = cx.id and se.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pe on pe.id = se.declarado_por and pe.servicio_id = v_servicio
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
      left join public.solicitudes_material sm
        on sm.cirugia_id = cx.id and sm.servicio_id = v_servicio and sm.anulada_en is null
     where cx.servicio_id = v_servicio and cx.origen = 'externa' and cx.estado = 'en_cola'
  ), calc as (
    select b.*,
           b.dias_incapacidad is not null and b.dias_incapacidad > c.prolongada as prolongada,
           -- El que vence primero; empate: el orden del protocolo (laboratorios, vpo, vpa).
           case when b.vence_labs <= b.vence_vpo and b.vence_labs <= b.vence_vpa then 'laboratorios'
                when b.vence_vpo <= b.vence_vpa then 'vpo' else 'vpa' end as vence_punto,
           least(b.vence_labs, b.vence_vpo, b.vence_vpa) as vence_el
      from base b
  )
  select k.id, k.solicitud_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.diagnostico, k.diagnostico_cie10, k.procedimiento, k.procedimiento_cie9, k.procedimiento_id,
         k.mandada_por_id, k.mandada_por, k.enviada_el, k.enviada_en, k.prioritaria, k.ruta,
         k.incapacidad_tipo, k.incapacidad_inicio, k.dias_incapacidad, k.prolongada,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha, k.vence_punto, k.vence_el, k.vence_el - v_hoy,
         app.estado_vigencia(k.vence_el, v_hoy), k.archivos, k.requiere_material, k.material_nombre,
         k.material_estado, k.sangre_paquetes, k.sangre_tipo, k.espera,
         app.semaforo_espera(k.espera, c.espera),
         (row_number() over (order by
            case when k.incapacidad_tipo = 'RT' or k.prolongada then 0
                 when k.incapacidad_tipo = 'EG' then 1 else 2 end,
            k.prioritaria desc, k.espera desc, k.id))::integer,
         (select o.posicion from public.cola_orden o
           where o.servicio_id = v_servicio and o.unidad_id = v_unidad and o.cola = 'externa'
             and o.cirugia_id = k.id and o.anulado_en is null)
    from calc k
   order by 39;
end $$;
revoke all on function app.cola_externa() from public, anon, authenticated, service_role;
grant execute on function app.cola_externa() to authenticated;

-- ── 3. Aviso de vigencias al programar: Piso y consulta externa ─────────────────────────────────
create or replace function app.quirofano_aviso_vigencia(p_cirugia uuid, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
  se public.solicitudes_externa;
  c record;
  v_dias integer;
  v_viejo timestamptz;
  v_vence date;
  l jsonb;
begin
  if p_fecha is null or v_servicio is null then
    return '[]'::jsonb;
  end if;
  -- Consulta externa: los tres puntos del protocolo con las vigencias del servicio. Un estudio vale
  -- hasta el día anterior a su vencimiento (vigencias.ts): el día de la cirugía ya no vale.
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = p_cirugia and x.servicio_id = v_servicio;
  if se.id is not null then
    select * into c from app.config_externa(v_servicio);
    return coalesce((
      select jsonb_agg(jsonb_build_object('clave', 'vence_antes', 'texto',
               t.sujeto || ' el ' || app.fecha_dia_mes(t.vence) || ', antes de la cirugía.') order by t.orden)
        from (values (1, 'Los laboratorios vencen', app.vence_protocolo(se.labs_fecha, c.laboratorios)),
                     (2, 'La valoración preoperatoria vence', app.vence_protocolo(se.vpo_fecha, c.vpo)),
                     (3, 'La valoración preanestésica vence', app.vence_protocolo(se.vpa_fecha, c.vpa)))
             t (orden, sujeto, vence)
       where t.vence <= p_fecha), '[]'::jsonb);
  end if;
  -- Piso (como 0902): vigencia del servicio (banderas.censo.vigencia_labs_dias, 30 de fábrica)
  -- sobre el más viejo de Hb, TP y plaquetas.
  select x.* into e
    from public.cirugias cx
    join public.estancias x on x.id = cx.estancia_id and x.servicio_id = cx.servicio_id
   where cx.id = p_cirugia and cx.servicio_id = v_servicio;
  if e.id is null or not e.requiere_protocolo then
    return '[]'::jsonb;
  end if;
  v_dias := greatest(coalesce((app.config_censo(e.servicio_id) ->> 'vigencia_labs_dias')::integer, 30), 1);
  l := app.censo_labs_vigentes(e.id);
  select min((l -> k ->> 'tomado_en')::timestamptz) into v_viejo
    from unnest(array['hb', 'tp', 'plaquetas']) k where l -> k is not null;
  if v_viejo is null then
    return '[]'::jsonb;
  end if;
  v_vence := app.fecha_local(v_viejo, app.zona_horaria_unidad(e.unidad_id)) + v_dias;
  if v_vence >= p_fecha then
    return '[]'::jsonb;
  end if;
  return jsonb_build_array(jsonb_build_object('clave', 'vence_antes', 'texto',
    'Los laboratorios vencen el ' || app.fecha_dia_mes(v_vence) || ', antes de la cirugía.'));
end $$;
revoke all on function app.quirofano_aviso_vigencia(uuid, date) from public, anon, authenticated, service_role;

-- ── 4. En vivo: la solicitud nueva avisa al tablero (disparador y huella) ───────────────────────
create trigger quirofano after insert or update on public.solicitudes_externa
  for each row execute function app.quirofano_avisar();

-- La de 0900 (material, hospital, festivos y programación) más las solicitudes de consulta externa.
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
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
