-- 0986 · Quirófano, etapa 4 (Q4B): la huella de Quirófano en vivo suma lo de la junta.
--
-- app.quirofano_version (misma firma): UNA definición final, la de 0973 completa (etapas 1–3 y el
-- ciclo de Q4A) más las cuatro tablas de 0980 con el disparador `quirofano` (guarda 22). Sin datos de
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
    -- Colegiada (0970, Q4A; 0973): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad),
    -- La junta (0980, Q4B): compromisos, asistentes, suspendidas a mano y solicitudes de cambio de la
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
