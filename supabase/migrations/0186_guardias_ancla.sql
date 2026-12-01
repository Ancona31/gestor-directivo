-- El arranque de la rotación es un ANCLA (decisión del dueño, 1 dic):
--
--   «Las guardias en Argus arrancan el [fecha] con la [guardia]» (p. ej. martes 1 dic, Guardia B):
--   el hospital ya va a media rotación cuando se instala Argus.
--
-- La fecha no es "desde cuándo hay guardias": fija la fase del ciclo. La rotación es cíclica y se
-- calcula hacia adelante y hacia atrás, así que el mismo día del arranque ya se sabe qué guardia
-- entregó a las 07:00 (la anterior en el orden) y la entrega se puede cerrar.
--
-- 1. public.guardia_rotaciones.ancla: el día que cubre orden[1]. Nula en las filas de antes
--    (entonces el ancla es "desde", como siempre). "desde" sigue diciendo desde qué día rige la
--    fila (historia); el ancla, la fase.
-- 2. app.guardia_del_dia: la fila que rige ese día (la de "desde" más reciente que no sea
--    posterior); si el día es anterior a todas, la primera, extendida hacia atrás. Índice:
--    orden[mod(día − ancla, n) + 1], con módulo positivo.
-- 3. Fijar el ancla (app.fn_fijar_rotacion(fecha, orden), orden[1] = la guardia de esa fecha)
--    rige desde el relevo de hoy: la fila nueva arranca el día de guardia de AYER (la guardia que
--    entregó hoy a las 07:00 es la anterior en el orden) y sustituye a las posteriores. Las
--    entregas ya registradas no cambian: guardan sus guardias (0177).
-- 4. Cambiar el orden (app.fn_ordenar_rotacion, nueva) rige desde mañana sin mover la de hoy (lo
--    que ya hacía app.continuar_rotacion al agregar o desactivar guardias), y conserva la fecha
--    del ancla para que la pantalla siga diciendo «arrancan el 1 dic…».
--
-- Sin zona horaria escrita (usa app.dia_de_guardia). Idempotente.

alter table public.guardia_rotaciones add column if not exists ancla date;
comment on column public.guardia_rotaciones.ancla is
  'Día que cubre orden[1] (fase del ciclo; la rotación se calcula hacia adelante y hacia atrás). Nula: el ancla es desde.';
comment on column public.guardia_rotaciones.desde is
  'Día de guardia desde el que rige esta fila (las anteriores rigen su pasado).';
call auditoria.activar('public.guardia_rotaciones');

-- ── Orden girado ───────────────────────────────────────────────────────────────
-- El mismo ciclo empezando k lugares después (k en cualquier signo).
create or replace function app.rotar_orden(orden uuid[], k integer) returns uuid[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when cardinality(orden) is null or cardinality(orden) = 0 then orden
              else orden[(((k % cardinality(orden)) + cardinality(orden)) % cardinality(orden)) + 1:]
                   || orden[:(((k % cardinality(orden)) + cardinality(orden)) % cardinality(orden))] end
$$;
revoke all on function app.rotar_orden(uuid[], integer) from public, anon, authenticated, service_role;

-- ── Guardia de un día ──────────────────────────────────────────────────────────
create or replace function app.guardia_del_dia(servicio uuid, dia date)
returns table (guardia_id uuid, nombre text, origen text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_rot public.guardia_rotaciones;
  v_base date;
  n integer;
  v_id uuid;
begin
  select * into v_rot from public.guardia_rotaciones r
   where r.servicio_id = servicio and r.desde <= dia and r.anulado_en is null
   order by r.desde desc limit 1;
  if v_rot.id is null then
    -- Antes de la primera fila: la misma rotación hacia atrás (el ancla es solo la fase).
    select * into v_rot from public.guardia_rotaciones r
     where r.servicio_id = servicio and r.anulado_en is null
     order by r.desde limit 1;
  end if;
  if v_rot.id is null then
    return;
  end if;
  v_base := coalesce(v_rot.ancla, v_rot.desde);
  n := cardinality(v_rot.orden);
  v_id := v_rot.orden[((((dia - v_base) % n) + n) % n) + 1];
  return query select g.id, g.nombre, 'rotacion'::text from public.guardias g where g.id = v_id;
end $$;
revoke all on function app.guardia_del_dia(uuid, date) from public, anon, authenticated, service_role;

-- ── Guardar una fila ───────────────────────────────────────────────────────────
-- Fila que rige desde p_desde con su ancla (orden[1] cubre el ancla). Sustituye las que
-- arrancaban después y la del mismo día (lo anulado queda en la historia; el ancla de una fila
-- no cambia: si cambia, es fila nueva).
drop function if exists app.guardar_rotacion(uuid, date, uuid[]);
create or replace function app.guardar_rotacion(servicio uuid, p_desde date, p_orden uuid[], p_ancla date)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ancla date := coalesce(p_ancla, p_desde);
  v_id uuid;
begin
  update public.guardia_rotaciones set anulado_en = now()
   where servicio_id = servicio and desde > p_desde and anulado_en is null;
  update public.guardia_rotaciones set orden = p_orden
   where servicio_id = servicio and desde = p_desde and anulado_en is null
     and coalesce(ancla, desde) = v_ancla
  returning id into v_id;
  if v_id is null then
    update public.guardia_rotaciones set anulado_en = now()
     where servicio_id = servicio and desde = p_desde and anulado_en is null;
    insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
    select s.unidad_id, s.id, p_desde, v_ancla, p_orden from public.servicios s where s.id = servicio
    returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function app.guardar_rotacion(uuid, date, uuid[], date) from public, anon, authenticated, service_role;

-- ── Cambiar el orden desde mañana ──────────────────────────────────────────────
-- Mañana cubre la que sigue a la de hoy en el orden nuevo (si la de hoy ya no está, la que le
-- seguía en el orden anterior y sigue en el nuevo). Sin rotación, arranca hoy. La fila nueva
-- conserva la fecha del ancla de la vigente (girando el orden para que orden[1] la cubra).
create or replace function app.continuar_rotacion(servicio uuid, p_orden uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.dia_de_guardia(now());
  v_rot public.guardia_rotaciones;
  v_base date;
  v_actual uuid;
  v_sigue uuid;
  v_nuevo uuid[];
  v_i integer;
  n integer;
begin
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    update public.guardia_rotaciones set anulado_en = now()
     where servicio_id = servicio and desde > v_hoy and anulado_en is null;
    if exists (select from public.guardia_rotaciones where servicio_id = servicio and anulado_en is null) then
      raise exception 'La rotación necesita al menos una guardia activa' using errcode = '22023';
    end if;
    return;
  end if;
  select * into v_rot from public.guardia_rotaciones r
   where r.servicio_id = servicio and r.desde <= v_hoy and r.anulado_en is null
   order by r.desde desc limit 1;
  if v_rot.id is null then
    select * into v_rot from public.guardia_rotaciones r
     where r.servicio_id = servicio and r.anulado_en is null
     order by r.desde limit 1;
  end if;
  if v_rot.id is null then
    perform app.guardar_rotacion(servicio, v_hoy, p_orden, v_hoy);
    return;
  end if;
  v_base := coalesce(v_rot.ancla, v_rot.desde);
  n := cardinality(v_rot.orden);
  v_i := ((((v_hoy - v_base) % n) + n) % n) + 1;
  v_actual := v_rot.orden[v_i];
  if array_position(p_orden, v_actual) is not null then
    v_sigue := p_orden[(array_position(p_orden, v_actual) % cardinality(p_orden)) + 1];
  else
    for k in 1..n loop
      v_sigue := v_rot.orden[((v_i - 1 + k) % n) + 1];
      exit when array_position(p_orden, v_sigue) is not null;
      v_sigue := null;
    end loop;
    v_sigue := coalesce(v_sigue, p_orden[1]);
  end if;
  -- Orden que cubre mañana con v_sigue, girado para que orden[1] cubra el ancla de siempre.
  v_nuevo := app.rotar_orden(p_orden, array_position(p_orden, v_sigue) - 1);
  perform app.guardar_rotacion(servicio, v_hoy + 1,
                               app.rotar_orden(v_nuevo, v_base - (v_hoy + 1)), v_base);
end $$;
revoke all on function app.continuar_rotacion(uuid, uuid[]) from public, anon, authenticated, service_role;

-- ── Primera configuración ──────────────────────────────────────────────────────
-- Crea las guardias (las que ya existan se reutilizan) y ancla la rotación hoy con la primera.
-- El jefe la ajusta después con «Las guardias en Argus arrancan el … con la …».
create or replace function app.fn_guardias_iniciar(nombres text[]) returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_orden uuid[] := '{}';
  v_id uuid;
  v_nombre text;
  v_hoy date := app.dia_de_guardia(now());
begin
  if cardinality(nombres) is null or cardinality(nombres) not between 1 and 12 then
    raise exception 'De 1 a 12 guardias' using errcode = '22023';
  end if;
  foreach v_nombre in array nombres loop
    select g.id into v_id from public.guardias g
     where g.servicio_id = v_servicio and lower(g.nombre) = lower(btrim(v_nombre));
    if v_id is null then
      insert into public.guardias (unidad_id, servicio_id, nombre)
      values (app.unidad_id(), v_servicio, btrim(v_nombre)) returning id into v_id;
    elsif not (select activa from public.guardias where id = v_id) then
      update public.guardias set activa = true where id = v_id;
    end if;
    v_orden := v_orden || v_id;
    v_id := null;
  end loop;
  perform app.guardar_rotacion(v_servicio, v_hoy, v_orden, v_hoy);
  return v_orden;
end $$;
revoke all on function app.fn_guardias_iniciar(text[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardias_iniciar(text[]) to authenticated;

-- ── El ancla ───────────────────────────────────────────────────────────────────
-- «Las guardias en Argus arrancan el p_desde con orden[1]». Rige desde el relevo de hoy: la fila
-- arranca el día de guardia de ayer (así la guardia que entregó hoy a las 07:00 es la anterior en
-- el orden) y sustituye a las posteriores. El pasado anterior y las entregas registradas no
-- cambian.
create or replace function app.fn_fijar_rotacion(p_desde date, p_orden uuid[]) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_hoy date := app.dia_de_guardia(now());
begin
  if p_desde is null or abs(p_desde - v_hoy) > 400 then
    raise exception 'Elige una fecha de arranque de este año' using errcode = '22023';
  end if;
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g
                                 where g.id = x and g.servicio_id = v_servicio and g.activa)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  return app.guardar_rotacion(v_servicio, v_hoy - 1, p_orden, p_desde);
end $$;
revoke all on function app.fn_fijar_rotacion(date, uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_fijar_rotacion(date, uuid[]) to authenticated;

-- ── El orden ───────────────────────────────────────────────────────────────────
-- Orden nuevo desde mañana; hoy no cambia (la de hoy sigue cubriendo y mañana cubre la que le
-- sigue en el orden nuevo). Conserva la fecha del ancla.
create or replace function app.fn_ordenar_rotacion(p_orden uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
begin
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g
                                 where g.id = x and g.servicio_id = v_servicio and g.activa)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  perform app.continuar_rotacion(v_servicio, p_orden);
end $$;
revoke all on function app.fn_ordenar_rotacion(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_ordenar_rotacion(uuid[]) to authenticated;
