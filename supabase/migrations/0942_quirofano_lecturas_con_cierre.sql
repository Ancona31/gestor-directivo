-- 0942 · Quirófano (Q3B): lo que cambia en las lecturas de Q2A y Q2B con el cierre y la suspensión.
-- Ninguna migración anterior se edita; cada función se vuelve a crear completa (mismo cuerpo de su
-- última versión, 0903 o 0904, más lo marcado «0942»).
--
-- 1. app.cola_piso(): el paciente de Piso con una cirugía SUSPENDIDA por reprogramar no entra a la cola
--    de Piso: está en «Suspendidas» (app.cola_suspendidas, 0941) y se reprograma sin recapturar con la
--    misma cirugía (app.fn_reprogramar). La cancelada no vuelve a «Suspendidas»; su paciente queda en
--    el estado que diga su protocolo y Piso decide (plan §8.7, pendiente de confirmar con Ángel).
-- 2. app.mis_solicitudes(): «Mis solicitudes» (Q2B) muestra la causa de la suspensión o cancelación
--    (columna nueva `suspension`). Cambia la forma de la salida: se quita y se vuelve a crear con sus
--    permisos (misma firma).
-- 3. app.quirofano_version(): la huella suma las cirugías del servicio con programación en el rango
--    (cerrar no cambia la programación viva) y las suspensiones. Las tablas nuevas de 0940 no llevan
--    el disparador `quirofano`: cerrar avisa con app.quirofano_enviar y suspender libera la
--    programación, que ya avisa.
--
-- Varias unidades: igual que antes, todo filtra por el servicio y la unidad de la sesión.

-- ── 1. Cola de Piso sin las suspendidas por reprogramar ─────────────────────────────────────────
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
              -- 0942: la suspendida por reprogramar está en «Suspendidas», no aquí (se reprograma
              -- sin recapturar: la misma cirugía).
              and not exists (select from public.cirugia_suspensiones s2
                               join public.cirugias c3 on c3.id = s2.cirugia_id and c3.servicio_id = v_servicio
                              where s2.servicio_id = v_servicio and c3.estancia_id = x.id and s2.tipo = 'suspendida'
                                and s2.resuelta_en is null and s2.anulada_en is null and c3.estado = 'suspendida')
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

-- ── 2. Mis solicitudes con la causa ─────────────────────────────────────────────────────────────
drop function app.mis_solicitudes();
create function app.mis_solicitudes()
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
  archivos integer,
  suspension jsonb                 -- 0942: {tipo, causa, causa_texto, que_falta, en} o null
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
    -- 0942: la causa de la suspensión o cancelación (la última que no se anuló).
    suspension := case when r.estado in ('suspendida', 'cancelada') then (
      select jsonb_build_object('tipo', s.tipo, 'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa),
                                'que_falta', s.que_falta, 'en', s.registrada_en)
        from public.cirugia_suspensiones s
       where s.cirugia_id = r.cirugia_id and s.servicio_id = v_servicio and s.anulada_en is null
       order by s.registrada_en desc limit 1) end;
    return next;
  end loop;
end $$;
revoke all on function app.mis_solicitudes() from public, anon, authenticated, service_role;
grant execute on function app.mis_solicitudes() to authenticated;

-- ── 3. Huella con el cierre y las suspensiones ──────────────────────────────────────────────────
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
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
