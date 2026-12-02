-- 0340 · «Sigue igual» de un toque y «Deshacer» de la actualización diaria (entrevista del
-- 2 de diciembre, puntos 7 y 8: docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md;
-- docs/estado/reportes/e3-embudos-cortos.md).
--
-- Antes: pendiente_actualizaciones era inmutable (ni update ni delete) y la actualización diaria no
-- tenía vuelta: la pantalla «Actualizado» no traía «Deshacer». Ahora el último toque guarda y el
-- aviso ofrece «Deshacer», y la lista «Sin actualizar hoy» trae «Sigue igual» de un toque.
--
-- 1. pendiente_actualizaciones gana tres columnas:
--      origen       'embudo' (Actualizar hoy) o 'un_toque' («Sigue igual» desde la lista). Lo
--                   pone la base desde el parámetro de la función; las filas de antes quedan en
--                   null. Sirve para medir sin pedir nada a nadie (regla de la casa 10).
--      anulada_en / anulada_por   «Deshacer»: la fila NO se borra; queda anulada, con quién y
--                   cuándo, y la auditoría (disparador auditar) guarda el cambio.
--    El disparador «inmutable» se cambia por uno que solo deja ANULAR una vez (de null a fecha,
--    con quién), sin tocar ninguna otra columna. Delete sigue prohibido. Nadie de la app escribe
--    directo: authenticated solo tiene select; todo pasa por las funciones.
-- 2. app.fn_actualizacion_diaria gana p_origen ('embudo' por omisión). Con 'un_toque', si ya hay
--    una actualización vigente de hoy (otra persona se adelantó, o el doble toque), no se duplica:
--    devuelve la que había con repetida = true. La clave de idempotencia se busca dentro del
--    servicio de la sesión.
-- 3. app.fn_anular_actualizacion(p_actualizacion): el «Deshacer». Solo quien la registró (o el
--    jefe), solo la de hoy (fecha de bitácora), dentro de 10 minutos y solo «sigue igual»,
--    «mejoró» o «empeoró» («ya puede irse» se deshace regresando el estado, como antes; «regresa a
--    Ortopedia» tiene su propio deshacer). Idempotente.
-- 4. Lo anulado no cuenta: app.hoy_en_el_piso (lista «Sin actualizar hoy») y app.censo_filas
--    (última actualización y «actualizado hoy») ignoran las filas anuladas. Se cambia solo esa
--    condición, sobre la definición vigente, y la migración falla si la definición ya no es la
--    esperada (mismo método que 0151).
-- 5. app.uso_actualizaciones(p_desde, p_hasta): medición para el jefe, por persona y día de
--    guardia: cuántas actualizaciones, cuántas «sigue igual», cuántas de un toque, cuántas
--    deshechas y el máximo de un toque en dos minutos (cinco o más = palomear de corrido, choque
--    C7 de la síntesis de la mesa). Solo lectura, solo su servicio.
--
-- Reglas del repo: servicio de la sesión en la primera línea (app.exigir_captura / app.servicio_id),
-- búsquedas filtradas por él, sin delete, sin escrituras directas, revoke a public y anon.

-- ── 1. Columnas y disparador ───────────────────────────────────────────────────
alter table public.pendiente_actualizaciones
  add column origen text,
  add column anulada_en timestamptz,
  add column anulada_por uuid;

alter table public.pendiente_actualizaciones
  add constraint pendiente_actualizaciones_origen check (origen is null or origen in ('embudo', 'un_toque')),
  add constraint pendiente_actualizaciones_anulada check ((anulada_en is null) = (anulada_por is null)),
  add constraint pendiente_actualizaciones_anulada_por_servicio_id_fkey
    foreign key (anulada_por, servicio_id) references public.personal (id, servicio_id);

create or replace function app.actualizacion_solo_anular() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'La tabla % es inmutable', tg_table_name using errcode = 'P0001';
  end if;
  if old.anulada_en is not null
     or new.anulada_en is null
     or (to_jsonb(new) - array['anulada_en', 'anulada_por']) is distinct from
        (to_jsonb(old) - array['anulada_en', 'anulada_por']) then
    raise exception 'Una actualización diaria solo se anula, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.actualizacion_solo_anular() from public, anon;

drop trigger inmutable on public.pendiente_actualizaciones;
create trigger inmutable before update or delete on public.pendiente_actualizaciones
  for each row execute function app.actualizacion_solo_anular();

create index pendiente_actualizaciones_persona
  on public.pendiente_actualizaciones (servicio_id, fecha_bitacora, creado_por);

-- ── 2. Actualización diaria con su origen ──────────────────────────────────────
drop function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid);
create function app.fn_actualizacion_diaria(
  p_estancia uuid, p_valor public.valor_actualizacion, p_nota text default null,
  p_clave_idempotencia uuid default null, p_origen text default 'embudo'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nota text := left(nullif(trim(p_nota), ''), 1000);
  v_origen text := coalesce(p_origen, 'embudo');
  -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  p public.pendientes;
  a public.pendiente_actualizaciones;
begin
  if p_valor is null then
    raise exception 'Indica cómo sigue el paciente' using errcode = '22023';
  end if;
  if v_origen not in ('embudo', 'un_toque') then
    raise exception 'Origen desconocido (embudo, un_toque)' using errcode = '22023';
  end if;
  if v_origen = 'un_toque' and p_valor <> 'sigue_igual' then
    raise exception 'De un toque solo se marca «Sigue igual»' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into a from public.pendiente_actualizaciones
     where clave_idempotencia = p_clave_idempotencia and servicio_id = v_servicio;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio'
     and x.estado = 'abierto' for update;
  if p.id is null and e.estado <> 'en_evolucion' then
    raise exception 'La actualización diaria es para pacientes en evolución o a cargo de otro servicio'
      using errcode = 'P0001';
  end if;
  if p_valor = 'regresa_ortopedia' then
    raise exception 'Para regresar a Ortopedia indica la cama («Regresa a Ortopedia»)' using errcode = '22023';
  end if;
  -- De un toque: si ya está actualizado hoy (y no se deshizo), no se duplica.
  if v_origen = 'un_toque' then
    select * into a from public.pendiente_actualizaciones u
     where u.estancia_id = e.id and u.servicio_id = v_servicio and u.anulada_en is null
       and u.fecha_bitacora = v_hoy
     order by u.secuencia desc limit 1;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia,
     creado_por, origen)
  values (e.unidad_id, e.servicio_id, p.id, e.id, v_hoy, p_valor, v_nota,
          p_clave_idempotencia, app.personal_actual(), v_origen)
  returning * into a;
  if p_valor = 'puede_irse' and p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya puede irse'
     where id = p.id;
  end if;
  if p_valor = 'puede_irse' then
    update public.estancias
       set estado = 'listo_para_alta', estado_manual = true, estado_motivo = 'Ya puede irse (actualización diaria)'
     where id = e.id returning * into e;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', false);
end $$;
revoke all on function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text) from public, anon;
grant execute on function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text) to authenticated;

-- ── 3. «Deshacer»: anular la actualización ─────────────────────────────────────
create function app.fn_anular_actualizacion(p_actualizacion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  v_estancia uuid;
  e public.estancias;
  a public.pendiente_actualizaciones;
begin
  select u.estancia_id into v_estancia from public.pendiente_actualizaciones u
   where u.id = p_actualizacion and u.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Actualización no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into a from public.pendiente_actualizaciones
   where id = p_actualizacion and servicio_id = v_servicio for update;
  if a.anulada_en is not null then
    return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'repetida', true);
  end if;
  if a.valor is null or a.valor not in ('sigue_igual', 'mejoro', 'empeoro') then
    raise exception 'Esa actualización no se deshace aquí' using errcode = 'P0001';
  end if;
  if a.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la registró (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if a.fecha_bitacora <> v_hoy or a.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacerla' using errcode = 'P0001';
  end if;
  update public.pendiente_actualizaciones
     set anulada_en = now(), anulada_por = app.personal_actual()
   where id = a.id and servicio_id = v_servicio
  returning * into a;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'repetida', false);
end $$;
revoke all on function app.fn_anular_actualizacion(uuid) from public, anon;
grant execute on function app.fn_anular_actualizacion(uuid) to authenticated;

-- ── 4. Lo anulado no cuenta en Hoy en el piso ni en el censo ───────────────────
-- Solo se agrega «<alias>.anulada_en is null» a cada búsqueda de actualizaciones por estancia.
do $$
declare
  patron constant text := 'public\.pendiente_actualizaciones (\w+)(\s+)where (\w+)\.estancia_id = ';
  reemplazo constant text := 'public.pendiente_actualizaciones \1\2where \3.anulada_en is null and \3.estancia_id = ';
  f record;
  def text;
  n integer;
begin
  for f in select * from (values ('app.hoy_en_el_piso()', 1), ('app.censo_filas(uuid[])', 3)) v (firma, esperadas) loop
    def := pg_get_functiondef(f.firma::regprocedure);
    n := (select count(*) from regexp_matches(def, patron, 'g'));
    if n <> f.esperadas then
      raise exception '% cambió: se esperaban % búsquedas de actualizaciones y hay %', f.firma, f.esperadas, n;
    end if;
    execute regexp_replace(def, patron, reemplazo, 'g');
  end loop;
end $$;

-- ── 5. Medición de uso (solo el jefe, solo su servicio) ────────────────────────
create function app.uso_actualizaciones(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la medición de uso' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'Indica un periodo de hasta 92 días' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'fecha_bitacora', x.fecha_bitacora, 'personal_id', x.creado_por, 'nombre', pe.nombre_completo,
             'total', x.total, 'sigue_igual', x.sigue_igual, 'un_toque', x.un_toque,
             'deshechas', x.deshechas, 'max_un_toque_2_min', x.max_2min)
           order by x.fecha_bitacora, pe.nombre_completo)
      from (select u.fecha_bitacora, u.creado_por,
                   count(*) filter (where u.anulada_en is null) as total,
                   count(*) filter (where u.anulada_en is null and u.valor = 'sigue_igual') as sigue_igual,
                   count(*) filter (where u.anulada_en is null and u.origen = 'un_toque') as un_toque,
                   count(*) filter (where u.anulada_en is not null) as deshechas,
                   coalesce(max(r.en_2min), 0) as max_2min
              from public.pendiente_actualizaciones u
              left join lateral (
                select count(*) as en_2min from public.pendiente_actualizaciones v
                 where u.origen = 'un_toque' and v.servicio_id = v_servicio and v.origen = 'un_toque'
                   and v.creado_por = u.creado_por and v.anulada_en is null
                   and v.creado_en between u.creado_en - interval '2 minutes' and u.creado_en) r on true
             where u.servicio_id = v_servicio and u.valor is not null
               and u.fecha_bitacora between p_desde and p_hasta
             group by u.fecha_bitacora, u.creado_por) x
      left join public.personal pe on pe.id = x.creado_por and pe.servicio_id = v_servicio), '[]'::jsonb);
end $$;
revoke all on function app.uso_actualizaciones(date, date) from public, anon;
grant execute on function app.uso_actualizaciones(date, date) to authenticated;
