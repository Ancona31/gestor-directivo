-- 0972 · Quirófano, etapa 4 (Q4A): la tarea programada del ciclo de la colegiada y la huella.
--
-- «El ciclo de la colegiada debe de ser automático… se le puede olvidar» (Ángel,
-- docs/especificacion/origen/colegiada.md §5). La tarea corre cada minuto y va UNIDAD POR UNIDAD,
-- cada una en su propio bloque (el error de una se avisa y no detiene a las demás), con la hora de
-- su zona (unidades.zona_horaria):
--  · abre (crea) el ciclo de cada junta viva cuando llega su apertura de la carga y aún no pasa su
--    hora límite (no abre semanas en pausa, ni retroactivas: si la ventana entera pasó, no la abre);
--  · cuando un ciclo pasa su hora límite sin cerrarse y tiene cirugías propuestas, avisa UNA vez a
--    los moderadores (al jefe del anfitrión en su bandeja y a cada moderador nombrado en la de su
--    servicio). Nada se autoriza solo: la fase «congelada» se deriva al leer.
-- La fase cambia con la hora sin escribir nada; las pantallas vuelven a leer a la hora que dice
-- app.estado_colegiada (siguiente_cambio_en). Lo que sí se escribe avisa por quirofano:<unidad>.
--
-- Huella (app.quirofano_version): suma las tres tablas de la colegiada. COSTURA con la etapa 3:
-- esta versión parte de la de 0904 (la vigente en la base de Q4A); al integrar con 0954 se
-- conservan las tres líneas «Colegiada (0970)» sobre la huella final de 0954.

-- ── 1. La tarea de una unidad ──────────────────────────────────────────────────
-- Devuelve cuántos ciclos abrió. Interna: la unidad viene de la fila que recorre la tarea (o de la
-- prueba), nunca del cliente.
create or replace function app.colegiada_al_dia(p_unidad uuid, p_ahora timestamptz) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_lunes date := app.lunes_de(app.fecha_local(p_ahora, app.zona_horaria_unidad(p_unidad)));
  v_dias text[] := array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  j public.colegiada_juntas;
  h record;
  c public.colegiada_ciclos;
  k integer;
  n integer := 0;
  v_titulo text;
  v_cuerpo text;
begin
  if v_anfitrion is null or not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:' || p_unidad::text, 0));
  if not app.colegiada_pausada(p_unidad) then
    for j in select x.* from public.colegiada_juntas x
              where x.unidad_id = p_unidad and x.quitada_en is null
              order by x.orden, x.id loop
      for k in -1 .. 1 loop
        select * into h from app.colegiada_horario(p_unidad, j, v_lunes + 7 * k);
        if p_ahora >= h.carga_desde and p_ahora < h.limite_en
           and not exists (select from public.colegiada_ciclos x
                            where x.unidad_id = p_unidad and x.junta_id = j.id and x.semana = h.semana) then
          c := app.colegiada_abrir_interna(p_unidad, j, v_lunes + 7 * k, null, null);
          if c.id is not null then
            n := n + 1;
          end if;
        end if;
      end loop;
    end loop;

    -- Sin cerrar a la hora límite y con algo que autorizar: se avisa una vez.
    for c in select x.* from public.colegiada_ciclos x
              where x.unidad_id = p_unidad and x.cerrada_en is null and x.aviso_sin_cerrar_en is null
                and x.limite_en <= p_ahora
                and exists (select from public.programaciones_quirofano p
                             where p.unidad_id = p_unidad and p.estado = 'propuesta' and p.liberada_en is null
                               and p.fecha >= lower(x.rango) and p.fecha < upper(x.rango))
              order by x.junta_en
                for update loop
      v_titulo := 'La colegiada no se ha cerrado';
      v_cuerpo := format('La junta del %s %s pasó de las %s sin cerrarse. La carga está congelada y nada se autorizó solo: ciérrala para autorizar.',
                         v_dias[extract(isodow from app.fecha_local(c.junta_en, v_zona))::integer],
                         app.fecha_dia_mes(app.fecha_local(c.junta_en, v_zona)),
                         to_char(c.limite_en at time zone v_zona, 'HH24:MI'));
      -- El jefe del anfitrión (moderador de fábrica): su bandeja.
      insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo,
                                         cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (p_unidad, v_anfitrion, null, 'colegiada_sin_cerrar', 'atencion', v_titulo, v_cuerpo,
              'colegiada_ciclo', c.id, 'colegiada_sin_cerrar:' || c.id)
      on conflict (servicio_id, clave_dedupe) do nothing;
      -- Cada moderador nombrado, en la bandeja de su servicio.
      insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo,
                                         cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      select p_unidad, m.personal_servicio_id, m.personal_id, 'colegiada_sin_cerrar', 'atencion', v_titulo,
             v_cuerpo, 'colegiada_ciclo', c.id, 'colegiada_sin_cerrar:' || c.id || ':' || m.personal_id
        from public.moderadores_colegiada m
       where m.unidad_id = p_unidad and m.servicio_id = v_anfitrion and m.anulado_en is null
      on conflict (servicio_id, clave_dedupe) do nothing;
      update public.colegiada_ciclos set aviso_sin_cerrar_en = p_ahora
       where id = c.id and unidad_id = p_unidad;
    end loop;
  end if;
  return n;
end $$;
revoke all on function app.colegiada_al_dia(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ── 2. La tarea: unidad por unidad ─────────────────────────────────────────────
create or replace function app.colegiada_al_dia_todas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  n integer := 0;
begin
  for u in select q.unidad_id from public.quirofano_unidad q order by q.unidad_id loop
    begin
      n := n + app.colegiada_al_dia(u.unidad_id, now());
    exception when others then
      raise warning 'Colegiada de la unidad %: % (%)', u.unidad_id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.colegiada_al_dia_todas() from public, anon, authenticated, service_role;

-- ── 3. Huella (sondeo de respaldo) ─────────────────────────────────────────────
-- La de 0904 más la colegiada (0970): juntas, pausas y ciclos de la unidad.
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
    -- Colegiada (0970): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;

-- ── 4. Programación: cada minuto ───────────────────────────────────────────────
-- Cada unidad tiene su zona y sus juntas: la tarea corre seguido y cada unidad decide si ya es su
-- hora. Fuera de ella, unas pocas consultas por unidad.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa colegiada_al_dia (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('colegiada_al_dia', '* * * * *', 'select app.colegiada_al_dia_todas()');
end $$;
