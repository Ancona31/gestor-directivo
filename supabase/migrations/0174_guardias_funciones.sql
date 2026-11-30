-- Sistema de guardias, parte 2: la respuesta única de "quién cubre" y las operaciones del jefe.
-- Espejo de dominio: src/lib/dominio/guardias.ts (mismas reglas; pruebas en los dos lados).
--
-- Reglas:
--   · Día de guardia: de 07:00 a 07:00 (Mérida); se nombra por la fecha en que empieza
--     (app.dia_de_guardia(instante)). Mismo corte que app.guardia_desde() (0075).
--   · Guardia del día: la de la rotación vigente (la de fecha de arranque más reciente que no
--     sea posterior al día), en orden fijo y sin saltar: orden[(día − arranque) mod n + 1]. Sin
--     rotación: nadie. (Sin ajustes a mano por fecha: decisión del dueño, 30 nov.)
--   · Quién la cubre: los residentes activos asignados a esa guardia ese día, con acceso vigente
--     (un rotante después de su fecha de fin ya no). Quien tiene una ausencia
--     (public.ausentismos) ese día no cubre: aparece en "faltan" con su motivo.
--   · Relevo (entrega de guardia): el cambio de las 07:00 más cercano al instante (de 19:00 a
--     19:00). Entrega la guardia del día anterior a ese corte; recibe la del día del corte.
--
-- Lecturas: app.guardia_en(instante) para jefe, personal y quirófano de su servicio;
-- app.calendario_guardias(desde, hasta) para el jefe. Escritura: funciones del jefe, todas
-- security definer con app.es_jefe(); cada fila queda en la auditoría (0172).

-- ── Día de guardia ─────────────────────────────────────────────────────────────
create or replace function app.dia_de_guardia(instante timestamptz) returns date
language sql stable set search_path = pg_catalog, pg_temp as $$
  select ((instante at time zone 'America/Merida') - interval '7 hours')::date
$$;
revoke all on function app.dia_de_guardia(timestamptz) from public, anon, authenticated, service_role;
grant execute on function app.dia_de_guardia(timestamptz) to authenticated, service_role;

-- ── Guardia de un día ──────────────────────────────────────────────────────────
create or replace function app.guardia_del_dia(servicio uuid, dia date)
returns table (guardia_id uuid, nombre text, origen text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_rot public.guardia_rotaciones;
  v_id uuid;
begin
  select * into v_rot from public.guardia_rotaciones r
   where r.servicio_id = servicio and r.desde <= dia and r.anulado_en is null
   order by r.desde desc limit 1;
  if v_rot.id is null then
    return;
  end if;
  v_id := v_rot.orden[((dia - v_rot.desde) % cardinality(v_rot.orden)) + 1];
  return query select g.id, g.nombre, 'rotacion'::text from public.guardias g where g.id = v_id;
end $$;
revoke all on function app.guardia_del_dia(uuid, date) from public, anon, authenticated, service_role;

-- ── Quién cubre un día ─────────────────────────────────────────────────────────
create or replace function app.cobertura_guardia(servicio uuid, dia date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  g record;
begin
  select * into g from app.guardia_del_dia(servicio, dia);
  return jsonb_build_object(
    'dia', dia,
    'guardia', case when g.guardia_id is not null
                 then jsonb_build_object('id', g.guardia_id, 'nombre', g.nombre, 'origen', g.origen) end,
    'cubren', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', x.id, 'nombre', x.nombre, 'grado', x.grado)
                          order by x.grado desc nulls last, x.nombre)
                          from app.cobertura_personas(servicio, dia, g.guardia_id) x where not x.ausente), '[]'),
    'faltan', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', x.id, 'nombre', x.nombre, 'grado', x.grado, 'motivo', x.motivo,
                          'hasta', x.ausente_hasta)
                          order by x.grado desc nulls last, x.nombre)
                          from app.cobertura_personas(servicio, dia, g.guardia_id) x where x.ausente), '[]'));
end $$;
revoke all on function app.cobertura_guardia(uuid, date) from public, anon, authenticated, service_role;

-- Residentes de la guardia ese día, con su ausencia si la tienen.
create or replace function app.cobertura_personas(servicio uuid, dia date, guardia uuid)
returns table (id uuid, nombre text, grado text, ausente boolean, motivo text, ausente_hasta date)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.nombre_completo, r.grado, au.desde is not null, au.tipo::text, au.hasta
    from public.guardia_asignaciones a
    join public.personal p on p.id = a.residente_id and p.activo
    join public.residentes r on r.personal_id = p.id
    left join lateral (
      select x.desde, x.hasta, x.tipo from public.ausentismos x
       where x.personal_id = p.id and x.anulado_en is null and dia between x.desde and x.hasta
       limit 1) au on true
   where guardia is not null and a.guardia_id = guardia and a.servicio_id = servicio
     and a.anulado_en is null and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
     and (r.fin_rotacion is null or r.fin_rotacion >= dia)
$$;
revoke all on function app.cobertura_personas(uuid, date, uuid) from public, anon, authenticated, service_role;

-- ── La respuesta única: guardia del instante y relevo ──────────────────────────
create or replace function app.guardia_en(instante timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_t timestamptz := coalesce(instante, now());
  v_dia date := app.dia_de_guardia(v_t);
  -- El corte de las 07:00 más cercano: de 19:00 a 19:00 de Mérida.
  v_corte date := ((v_t at time zone 'America/Merida') + interval '5 hours')::date;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'instante', v_t,
    'configurada', exists (select from public.guardia_rotaciones r
                            where r.servicio_id = v_servicio and r.anulado_en is null),
    'actual', app.cobertura_guardia(v_servicio, v_dia)
              || jsonb_build_object('desde', ((v_dia + time '07:00') at time zone 'America/Merida'),
                                    'hasta', ((v_dia + 1 + time '07:00') at time zone 'America/Merida')),
    'relevo', jsonb_build_object(
      'corte', ((v_corte + time '07:00') at time zone 'America/Merida'),
      'entrega', app.cobertura_guardia(v_servicio, v_corte - 1),
      'recibe', app.cobertura_guardia(v_servicio, v_corte)));
end $$;
revoke all on function app.guardia_en(timestamptz) from public, anon, authenticated, service_role;
grant execute on function app.guardia_en(timestamptz) to authenticated;

-- Calendario del rol para el jefe (hasta 62 días): un renglón por día con su cobertura.
create or replace function app.calendario_guardias(desde date, hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  if desde is null or hasta is null or hasta < desde or hasta - desde > 62 then
    raise exception 'Periodo no válido (hasta 62 días)' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(app.cobertura_guardia(v_servicio, d::date)
           order by d)
      from generate_series(desde, hasta, interval '1 day') d), '[]');
end $$;
revoke all on function app.calendario_guardias(date, date) from public, anon, authenticated, service_role;
grant execute on function app.calendario_guardias(date, date) to authenticated;

-- ── Operaciones del jefe ───────────────────────────────────────────────────────
create or replace function app.exigir_jefe_guardias() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe configura las guardias' using errcode = '42501';
  end if;
  return app.servicio_id();
end $$;
revoke all on function app.exigir_jefe_guardias() from public, anon, authenticated, service_role;

-- Guarda una rotación a partir de un día (reemplaza la que empiece ese mismo día).
create or replace function app.guardar_rotacion(servicio uuid, p_desde date, p_orden uuid[]) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
begin
  -- Las rotaciones que arrancaban después quedan sustituidas por esta.
  update public.guardia_rotaciones set anulado_en = now()
   where servicio_id = servicio and desde > p_desde and anulado_en is null;
  update public.guardia_rotaciones set orden = p_orden
   where servicio_id = servicio and desde = p_desde and anulado_en is null
  returning id into v_id;
  if v_id is null then
    insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
    select s.unidad_id, s.id, p_desde, p_orden from public.servicios s where s.id = servicio
    returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function app.guardar_rotacion(uuid, date, uuid[]) from public, anon, authenticated, service_role;

-- Cambia el orden desde mañana (día de guardia siguiente al de hoy) sin romper el ciclo: mañana
-- cubre la guardia que sigue a la de hoy en el orden nuevo (si la de hoy ya no está, la que le
-- seguía en el orden anterior y sigue en el nuevo). Sin rotación previa, arranca hoy.
create or replace function app.continuar_rotacion(servicio uuid, p_orden uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.dia_de_guardia(now());
  v_rot public.guardia_rotaciones;
  v_actual uuid;
  v_sigue uuid;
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
    perform app.guardar_rotacion(servicio, v_hoy, p_orden);
    return;
  end if;
  n := cardinality(v_rot.orden);
  v_i := ((v_hoy - v_rot.desde) % n) + 1;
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
  v_i := array_position(p_orden, v_sigue);
  perform app.guardar_rotacion(servicio, v_hoy + 1, p_orden[v_i:] || p_orden[:v_i - 1]);
end $$;
revoke all on function app.continuar_rotacion(uuid, uuid[]) from public, anon, authenticated, service_role;

-- Orden de la rotación vigente desde mañana (o el de hoy si no hay cambios programados).
create or replace function app.orden_vigente(servicio uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.orden from public.guardia_rotaciones r
   where r.servicio_id = servicio and r.anulado_en is null and r.desde <= app.dia_de_guardia(now()) + 1
   order by r.desde desc limit 1
$$;
revoke all on function app.orden_vigente(uuid) from public, anon, authenticated, service_role;

-- Primera configuración: crea las guardias con esos nombres (las que ya existan se reutilizan)
-- y arranca la rotación hoy con la primera.
create or replace function app.fn_guardias_iniciar(nombres text[]) returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_orden uuid[] := '{}';
  v_id uuid;
  v_nombre text;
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
  perform app.guardar_rotacion(v_servicio, app.dia_de_guardia(now()), v_orden);
  return v_orden;
end $$;
revoke all on function app.fn_guardias_iniciar(text[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardias_iniciar(text[]) to authenticated;

-- Agrega una guardia al catálogo; entra al final de la rotación desde mañana.
create or replace function app.fn_guardia_crear(p_nombre text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_id uuid;
begin
  insert into public.guardias (unidad_id, servicio_id, nombre)
  values (app.unidad_id(), v_servicio, btrim(p_nombre)) returning id into v_id;
  perform app.continuar_rotacion(v_servicio, coalesce(app.orden_vigente(v_servicio), '{}') || v_id);
  return v_id;
end $$;
revoke all on function app.fn_guardia_crear(text) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_crear(text) to authenticated;

create or replace function app.fn_guardia_renombrar(p_guardia uuid, p_nombre text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
begin
  update public.guardias set nombre = btrim(p_nombre) where id = p_guardia and servicio_id = v_servicio;
  if not found then
    raise exception 'Guardia inexistente' using errcode = 'P0002';
  end if;
end $$;
revoke all on function app.fn_guardia_renombrar(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_renombrar(uuid, text) to authenticated;

-- Desactiva (sale de la rotación desde mañana; sus residentes conservan la asignación) o
-- reactiva (vuelve al final de la rotación desde mañana). Nada se borra.
create or replace function app.fn_guardia_activa(p_guardia uuid, p_activa boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_orden uuid[];
begin
  update public.guardias set activa = p_activa
   where id = p_guardia and servicio_id = v_servicio and activa is distinct from p_activa;
  if not found then
    return;
  end if;
  v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
  if p_activa then
    if array_position(v_orden, p_guardia) is null then
      perform app.continuar_rotacion(v_servicio, v_orden || p_guardia);
    end if;
  elsif array_position(v_orden, p_guardia) is not null then
    perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
  end if;
end $$;
revoke all on function app.fn_guardia_activa(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_activa(uuid, boolean) to authenticated;

-- Fecha de arranque y orden explícitos: ese día cubre orden[1] y sigue en ese orden.
create or replace function app.fn_fijar_rotacion(p_desde date, p_orden uuid[]) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
begin
  if p_desde is null or abs(p_desde - app.dia_de_guardia(now())) > 400 then
    raise exception 'Elige una fecha de arranque de este año' using errcode = '22023';
  end if;
  if exists (select from public.guardias g where g.id = any (p_orden) and not g.activa) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  return app.guardar_rotacion(v_servicio, p_desde, p_orden);
end $$;
revoke all on function app.fn_fijar_rotacion(date, uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_fijar_rotacion(date, uuid[]) to authenticated;

-- Pertenencia: el residente pasa a esa guardia desde ese día de guardia (por omisión, hoy). La
-- asignación anterior se cierra el día previo (o se anula si empezaba ese mismo día o después):
-- queda la historia. Todo residente pertenece a una guardia: se cambia, no se quita.
create or replace function app.fn_asignar_guardia(p_residente uuid, p_guardia uuid, p_desde date default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_desde date := coalesce(p_desde, app.dia_de_guardia(now()));
  v_id uuid;
begin
  if not exists (select from public.residentes r where r.personal_id = p_residente and r.servicio_id = v_servicio) then
    raise exception 'Solo residentes del servicio' using errcode = '22023';
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023';
  end if;
  perform from public.residentes r where r.personal_id = p_residente for no key update;
  update public.guardia_asignaciones set anulado_en = now()
   where residente_id = p_residente and anulado_en is null and desde >= v_desde;
  update public.guardia_asignaciones set hasta = v_desde - 1
   where residente_id = p_residente and anulado_en is null and desde < v_desde
     and (hasta is null or hasta >= v_desde);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (app.unidad_id(), v_servicio, p_residente, p_guardia, v_desde) returning id into v_id;
  return v_id;
end $$;
revoke all on function app.fn_asignar_guardia(uuid, uuid, date) from public, anon, authenticated, service_role;
grant execute on function app.fn_asignar_guardia(uuid, uuid, date) to authenticated;
