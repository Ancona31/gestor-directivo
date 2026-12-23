-- 0963 · Quirófano (QZ, correcciones del jefe al probar en staging, 15-dic): cerrar una cirugía NO es
-- un «cambio después de publicar». Ninguna migración anterior se edita; cada función se vuelve a
-- crear completa (cuerpo de 0930/0931 más lo marcado «0963»).
--
-- La marca «cambió después de publicar» (y su «Reimprimir su hoja») es SOLO para cambios de la
-- programación: sala, hora, duración, día, o una cirugía que entra o sale del día.
--
-- 1. Cerrar (por QR o a mano). La lectura comparaba la hoja publicada contra la de ahora por la huella
--    de la hoja quirúrgica, y el cierre escribe en la cirugía quién operó (`cirujano_id`): si el que
--    operó no era el programado (o no había), la cirugía cerrada salía «Cambiaron sus datos: su hoja
--    impresa ya no coincide». Una cirugía ya realizada no se reimprime: app.cambios_tras_publicar la
--    deja fuera.
-- 2. Suspender o cancelar en un día publicado (quirofano-dia.md §1 manda marcar «todo cambio»; no dice
--    nada de suspender). La cirugía ya no va: eso SÍ le sirve a quien tiene la hoja del día, pero no
--    es «reimprime su hoja». Sigue saliendo en la lista como «quitada» (la banda la pinta en gris,
--    «su hoja impresa ya no aplica», sin botón de reimprimir), ahora con `motivo` ('suspendida' o
--    'cancelada') para decirlo así; y los disparadores ya no marcan `cambio_tras_publicar_en` ni
--    `programacion_cambios.tras_publicar` por liberar la programación al suspender o cancelar (el
--    candado compartido del día se sigue tomando). Desprogramar (sale del día) sí sigue marcado.
--
-- Varias unidades: sin cambios; la lectura filtra por el servicio que recibe de su llamador (que lo
-- toma de la sesión) y los disparadores trabajan sobre la fila que se escribe.

-- ── 1 y 2. La lectura ───────────────────────────────────────────────────────────────────────────
create or replace function app.cambios_tras_publicar(p_publicado jsonb, p_actual jsonb, p_servicio uuid,
                                                     p_desde timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x.cambio order by x.orden_sala, x.inicio, x.k), '[]')
    from (
      select coalesce(a.k, b.k) as k,
             coalesce((a.e ->> 'sala_orden')::integer, (b.e ->> 'sala_orden')::integer, 0) as orden_sala,
             coalesce(a.e ->> 'inicio', b.e ->> 'inicio') as inicio,
             jsonb_build_object(
               'cirugia_id', coalesce(a.k, b.k),
               'programacion_id', coalesce(a.e ->> 'id', b.e ->> 'id'),
               'paciente', coalesce(a.e ->> 'paciente', b.e ->> 'paciente'),
               'tipo', case when b.e is null then 'nueva'
                            when a.e is null then 'quitada'
                            when (a.e -> 'sala_id', a.e -> 'inicio', a.e -> 'fin')
                                 is distinct from (b.e -> 'sala_id', b.e -> 'inicio', b.e -> 'fin') then 'movida'
                            else 'datos' end,
               -- 0963: la quitada por suspenderse o cancelarse lo dice (la programación publicada se
               -- liberó con ese motivo); desprogramada o movida a otro día, null.
               'motivo', case when a.e is null then (
                           select p.liberada_motivo::text from public.programaciones_quirofano p
                            where p.id = (b.e ->> 'id')::uuid and p.servicio_id = p_servicio
                              and p.liberada_motivo in ('suspendida', 'cancelada')) end,
               'antes', case when b.e is not null then jsonb_build_object(
                          'sala', b.e -> 'sala', 'hora_inicio', b.e -> 'hora_inicio', 'hora_fin', b.e -> 'hora_fin') end,
               'ahora', case when a.e is not null then jsonb_build_object(
                          'sala', a.e -> 'sala', 'hora_inicio', a.e -> 'hora_inicio', 'hora_fin', a.e -> 'hora_fin') end,
               'reimpresa', a.e is not null and exists (
                  select from public.impresos_quirofano i
                   where i.servicio_id = p_servicio and i.tipo = 'hoja_quirurgica'
                     and i.cirugia_id = a.k::uuid and i.emitido_en >= p_desde
                     and app.huella_hoja_quirurgica(i.contenido) = app.huella_hoja_quirurgica(a.e))) as cambio
        from (select e ->> 'cirugia_id' as k, e from jsonb_array_elements(p_actual -> 'cirugias') e) a
        full join (select e ->> 'cirugia_id' as k, e from jsonb_array_elements(p_publicado -> 'cirugias') e) b
          on a.k = b.k
       where (a.e is null or b.e is null
              or app.huella_hoja_quirurgica(a.e) <> app.huella_hoja_quirurgica(b.e))
         -- 0963: la ya cerrada (realizada) no es un cambio de la programación: no se reimprime.
         and coalesce(a.e ->> 'estado', '') <> 'realizada') x
$$;
revoke all on function app.cambios_tras_publicar(jsonb, jsonb, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- ── 2. Los disparadores ─────────────────────────────────────────────────────────────────────────
create or replace function app.programacion_tras_publicar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fechas date[] := case when tg_op = 'UPDATE' then array[old.fecha, new.fecha] else array[new.fecha] end;
  f date;
begin
  if new.cirugia_id is null then
    return new;
  end if;
  for f in select distinct x from unnest(v_fechas) x order by 1 loop
    perform pg_advisory_xact_lock_shared(app.candado_publicar(new.servicio_id, f));
  end loop;
  if tg_op = 'UPDATE'
     and (new.sala_id, new.fecha, new.inicio, new.fin, new.estado, new.liberada_en)
         is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin, old.estado, old.liberada_en) then
    return new;
  end if;
  -- 0963: suspender o cancelar libera la programación, pero no es un cambio de la programación.
  if tg_op = 'UPDATE' and old.liberada_en is null and new.liberada_en is not null
     and new.liberada_motivo in ('suspendida', 'cancelada')
     and (new.sala_id, new.fecha, new.inicio, new.fin) is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin) then
    return new;
  end if;
  if exists (select from public.publicaciones_dia d
              where d.servicio_id = new.servicio_id and d.fecha = any (v_fechas)) then
    new.cambio_tras_publicar_en := now();
  end if;
  return new;
end $$;
revoke all on function app.programacion_tras_publicar() from public, anon, authenticated, service_role;

create or replace function app.cambio_tras_publicar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- 0963: la suspensión y la cancelación quedan en el historial, sin la marca.
  if new.tipo in ('suspendida', 'cancelada') then
    return new;
  end if;
  if not new.tras_publicar and exists (
       select from public.publicaciones_dia d
        where d.servicio_id = new.servicio_id
          and d.fecha in ((new.antes ->> 'fecha')::date, (new.despues ->> 'fecha')::date)) then
    new.tras_publicar := true;
  end if;
  return new;
end $$;
revoke all on function app.cambio_tras_publicar() from public, anon, authenticated, service_role;
