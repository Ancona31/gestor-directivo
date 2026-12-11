-- 0954 · Quirófano, integración de la etapa 3 (I4): una sola definición final de las lecturas que
-- varios paquetes volvieron a crear, y la lista de urgencias en vivo. Ninguna migración anterior se
-- edita; cada función se vuelve a crear completa (cuerpo de su última versión más lo marcado «0954»).
--
-- 1. app.mis_solicitudes(): la de 0942 (Q3B: causa de la suspensión o cancelación; con todo lo de 0904:
--    fecha programada viva, espera, incapacidad, archivos) más el RETIRO de QX (0891: cuándo, por qué
--    y si lo retiró quien la mandó o la jefatura), que la app leía aparte de la tabla. Cambia la forma
--    de la salida: se quita y se vuelve a crear con sus permisos (misma firma).
--    app.cola_piso() se queda como en 0942 (incluye la posición del acomodo a mano y deja fuera a la
--    suspendida por reprogramar; la cancelada ya no entra porque deja al paciente «Sin protocolo
--    prequirúrgico», 0953). app.cola_externa() se queda como en 0904 (la retirada y la cancelada son
--    `cancelada` y no entran).
-- 2. app.quirofano_version(): UNA huella con todo lo de la etapa 3. 0931 (Q3A) sumó lo publicado y
--    las hojas impresas; 0942 (Q3B), al volver a crearla desde 0904, las perdió y sumó cirugías y
--    suspensiones. Aquí van todas, más las urgencias (Q3C) con el estado de su cirugía.
-- 3. En vivo de «Urgencias de la guardia»: disparador `quirofano` en public.cirugia_urgencias (nueva
--    urgencia) y `quirofano_urgencia` en public.cirugias (cerrar, suspender o cancelar una urgencia, que
--    no tiene programación que avise): la señal va al tema de la unidad sin datos del paciente; la
--    pantalla relee la huella y se pone al día.
--
-- Varias unidades: todo filtra por el servicio y la unidad de la sesión.

-- ── 1. Mis solicitudes con la causa y el retiro ─────────────────────────────────────────────────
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
  suspension jsonb,                -- 0942: {tipo, causa, causa_texto, que_falta, en} o null
  retiro jsonb                     -- 0954: {en, motivo, por_mi} si se retiró de la cola (0891) o null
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
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           -- 0954: el retiro lógico (QX, 0891).
           case when se.retirada_en is not null then jsonb_build_object(
             'en', se.retirada_en, 'motivo', se.retiro_motivo, 'por_mi', se.retirada_por = se.declarado_por)
           end as retiro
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
    retiro := r.retiro;
    return next;
  end loop;
end $$;
revoke all on function app.mis_solicitudes() from public, anon, authenticated, service_role;
grant execute on function app.mis_solicitudes() to authenticated;

-- ── 2. Huella final de la etapa 3 ───────────────────────────────────────────────────────────────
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
                         where c.id = x.cirugia_id and c.servicio_id = v_servicio and c.estado = 'programada')))));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;

-- ── 3. Urgencias en vivo ────────────────────────────────────────────────────────────────────────
create trigger quirofano after insert or update on public.cirugia_urgencias
  for each row execute function app.quirofano_avisar();

-- Cerrar, suspender o cancelar una urgencia cambia su cirugía (sin programación que avise).
create or replace function app.quirofano_avisar_urgencia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.origen = 'urgencia' and new.estado is distinct from old.estado then
    perform app.quirofano_enviar(new.unidad_id, null, null, null);
  end if;
  return null;
end $$;
revoke all on function app.quirofano_avisar_urgencia() from public, anon, authenticated, service_role;
create trigger quirofano_urgencia after update of estado on public.cirugias
  for each row execute function app.quirofano_avisar_urgencia();
