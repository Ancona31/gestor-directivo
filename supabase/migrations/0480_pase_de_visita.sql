-- 0480 · Pase de visita: «Visto» por persona y lectura del pase (propuesta
-- docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md §2.8 y §2.12; decisiones del 3 dic,
-- docs/decisiones/2026-12-03-cierre-de-piso.md: lo marca con un toque quien lleva el teléfono; pase
-- personal, camino A de §2.10).
--
-- 1. public.pase_vistos: un renglón por «Visto en pase de visita por… a tal hora». Servicio y unidad
--    obligatorios con sus llaves compuestas; estancia, persona, día de guardia del servicio (con la
--    zona de su unidad: app.zona_horaria_servicio), hora, cuántos pendientes abiertos tenía el
--    paciente en ese momento (para medir el palomeo sin preguntar) y desde qué aparato. Solo se
--    inserta: «Deshacer» lo ANULA (con quién y cuándo), nunca lo borra. Uno vigente por persona,
--    paciente y día; la clave de idempotencia es por servicio. RLS activo y forzado; la app solo lee
--    lo de su servicio y escribe por las funciones.
-- 2. app.fn_pase_visto(p_estancia, p_aparato, p_clave): toma el servicio de la sesión en su primera
--    línea (app.exigir_captura), busca la estancia dentro de él (app.censo_tomar_estancia) y deja el
--    visto. Si ya lo vio hoy (doble toque u otro aparato), devuelve el que había (repetida).
-- 3. app.fn_pase_anular_visto(p_visto): el «Deshacer». Quien lo marcó (o el jefe), el mismo día y
--    dentro de 10 minutos. Idempotente.
-- 4. app.pase_de_visita(): lo que la pantalla necesita además del censo, en una llamada: los vistos
--    de hoy del servicio (de todos: la tarjeta dice quién más lo vio), dónde va quien mira (su primer
--    y último visto de hoy), cuántos pendientes agregó desde que empezó, «Lo último» de cada paciente
--    (los dos hechos más recientes: pendientes cerrados y vistos, con quién) y quiénes no se vieron
--    ayer. Solo lectura, solo su servicio.
-- 5. app.pase_vistos_de(p_estancia): los vistos de un paciente para el «Registro» de la ficha.
--
-- Reglas del repo: sin delete, sin escrituras directas, revoke a public y anon, sin zona fija (la
-- zona es la de la unidad del servicio), sin tareas programadas.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table public.pase_vistos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  persona_id uuid not null,
  -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
  fecha date not null,
  visto_en timestamptz not null default now(),
  -- Pendientes abiertos del paciente al marcarlo (medición del palomeo, §2.11).
  pendientes_abiertos integer not null check (pendientes_abiertos >= 0),
  aparato text check (aparato in ('telefono', 'computadora')),
  clave_idempotencia uuid,
  anulado_en timestamptz,
  anulado_por uuid,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id),
  foreign key (anulado_por, servicio_id) references public.personal (id, servicio_id),
  check ((anulado_en is null) = (anulado_por is null))
);
comment on table public.pase_vistos is
  '«Visto en pase de visita» (0480): por persona, paciente y día de guardia. Solo se inserta; «Deshacer» lo anula.';
create unique index pase_vistos_vigente on public.pase_vistos (servicio_id, estancia_id, persona_id, fecha)
  where anulado_en is null;
create unique index pase_vistos_clave on public.pase_vistos (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pase_vistos_dia on public.pase_vistos (servicio_id, fecha, persona_id) where anulado_en is null;
create index pase_vistos_estancia on public.pase_vistos (servicio_id, estancia_id, visto_en);

-- Solo se anula, una vez, con quién: ninguna otra columna cambia y no se borra.
create or replace function app.pase_visto_solo_anular() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un visto del pase no se borra; se anula' using errcode = 'P0001';
  end if;
  if old.anulado_en is not null
     or new.anulado_en is null
     or (to_jsonb(new) - array['anulado_en', 'anulado_por']) is distinct from
        (to_jsonb(old) - array['anulado_en', 'anulado_por']) then
    raise exception 'Un visto del pase solo se anula, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pase_visto_solo_anular() from public, anon, authenticated, service_role;
create trigger inmutable before update or delete on public.pase_vistos
  for each row execute function app.pase_visto_solo_anular();

alter table public.pase_vistos enable row level security;
alter table public.pase_vistos force row level security;
revoke all on public.pase_vistos from anon, authenticated, service_role;
grant select on public.pase_vistos to authenticated;
create policy pase_vistos_leer on public.pase_vistos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pase_vistos');

-- ── 2. Visto ───────────────────────────────────────────────────────────────────
create function app.fn_pase_visto(
  p_estancia uuid, p_aparato text default null, p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  e public.estancias;
  v public.pase_vistos;
  v_abiertos integer;
begin
  if p_aparato is not null and p_aparato not in ('telefono', 'computadora') then
    raise exception 'Aparato desconocido (telefono, computadora)' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into v from public.pase_vistos
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if found then
      return jsonb_build_object('visto', to_jsonb(v), 'repetida', true);
    end if;
  end if;
  -- Dentro del servicio de la sesión y en el censo (no egresado); toma su candado.
  e := app.censo_tomar_estancia(p_estancia);
  select * into v from public.pase_vistos
   where servicio_id = v_servicio and estancia_id = e.id and persona_id = v_yo and fecha = v_hoy
     and anulado_en is null;
  if found then
    return jsonb_build_object('visto', to_jsonb(v), 'repetida', true);
  end if;
  select count(*) into v_abiertos from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = e.id and x.estado = 'abierto';
  insert into public.pase_vistos
    (unidad_id, servicio_id, estancia_id, persona_id, fecha, pendientes_abiertos, aparato, clave_idempotencia)
  values (e.unidad_id, e.servicio_id, e.id, v_yo, v_hoy, v_abiertos, p_aparato, p_clave_idempotencia)
  returning * into v;
  return jsonb_build_object('visto', to_jsonb(v), 'repetida', false);
end $$;
revoke all on function app.fn_pase_visto(uuid, text, uuid) from public, anon, service_role;
grant execute on function app.fn_pase_visto(uuid, text, uuid) to authenticated;

-- ── 3. «Deshacer» ──────────────────────────────────────────────────────────────
create function app.fn_pase_anular_visto(p_visto uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  v public.pase_vistos;
begin
  select * into v from public.pase_vistos
   where id = p_visto and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Visto no encontrado' using errcode = 'P0002';
  end if;
  if v.anulado_en is not null then
    return jsonb_build_object('visto', to_jsonb(v), 'repetida', true);
  end if;
  if v.persona_id is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo marcó (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if v.fecha <> v_hoy or v.visto_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacerlo' using errcode = 'P0001';
  end if;
  update public.pase_vistos set anulado_en = now(), anulado_por = app.personal_actual()
   where id = v.id and servicio_id = v_servicio
  returning * into v;
  return jsonb_build_object('visto', to_jsonb(v), 'repetida', false);
end $$;
revoke all on function app.fn_pase_anular_visto(uuid) from public, anon, service_role;
grant execute on function app.fn_pase_anular_visto(uuid) to authenticated;

-- ── 4. Lectura del pase ────────────────────────────────────────────────────────
-- p_ahora solo para las pruebas (no se concede a la app: nadie de la app elige qué hora es).
create function app.pase_de_visita_en(p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_zona text;
  v_hoy date;
  v_inicio timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  select min(v.visto_en) into v_inicio from public.pase_vistos v
   where v.servicio_id = v_servicio and v.fecha = v_hoy and v.persona_id = v_yo and v.anulado_en is null;

  with
  activos as materialized (
    select e.id, e.ingreso_en from public.estancias e
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
  ),
  hoy as materialized (
    select v.* from public.pase_vistos v
     where v.servicio_id = v_servicio and v.fecha = v_hoy and v.anulado_en is null
  ),
  hechos as (
    -- Pendientes cerrados (no anulados) de los últimos 14 días y vistos del pase (cualquier día).
    select x.estancia_id, x.cerrado_en as en, 'pendiente' as clase, x.tipo::text as tipo, x.descripcion,
           x.cierre_decision::text as decision, p.nombre_completo as por
      from public.pendientes x
      join activos a on a.id = x.estancia_id
      left join public.personal p on p.id = x.cerrado_por and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.estado <> 'abierto'
       and x.cierre_decision is distinct from 'anulado'
       and x.cerrado_en > p_ahora - interval '14 days'
    union all
    select v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo
      from public.pase_vistos v
      join activos a on a.id = v.estancia_id
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio
     where v.servicio_id = v_servicio and v.anulado_en is null and v.visto_en > p_ahora - interval '14 days'
  ),
  ultimos as (
    select h.*, row_number() over (partition by h.estancia_id order by h.en desc) as n from hechos h
  ),
  ayer as (
    -- Los que ya estaban internados ayer (ingresaron antes del fin de ese día de guardia) y nadie
    -- marcó en el pase de ayer.
    select a.id from activos a
     where app.fecha_local(a.ingreso_en - interval '7 hours', v_zona) < v_hoy
       and not exists (select from public.pase_vistos v
                        where v.servicio_id = v_servicio and v.estancia_id = a.id
                          and v.fecha = v_hoy - 1 and v.anulado_en is null)
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    -- Zona de la unidad: la pantalla dice «Hoy 08:12» con la hora de pared de la unidad.
    'zona', v_zona,
    'yo', v_yo,
    'vistos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'estancia_id', h.estancia_id, 'persona_id', h.persona_id,
               'nombre', p.nombre_completo, 'visto_en', h.visto_en, 'mio', h.persona_id = v_yo)
             order by h.visto_en)
        from hoy h
        join activos a on a.id = h.estancia_id
        left join public.personal p on p.id = h.persona_id and p.servicio_id = v_servicio), '[]'::jsonb),
    'mi_inicio', v_inicio,
    -- Pendientes que agregó a mano quien mira desde su primer visto de hoy (aproximación de «nació
    -- en el pase» mientras el pendiente no traiga su origen; ver el reporte p2).
    'agregados', case when v_inicio is null then 0 else (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.creado_por = v_yo and x.origen = 'manual'
         and x.creado_en >= v_inicio) end,
    -- Del servicio, para la línea del jefe: pacientes vistos hoy por alguien y pendientes agregados a
    -- mano hoy (desde el inicio del día de guardia).
    'vistos_servicio', (select count(distinct h.estancia_id) from hoy h join activos a on a.id = h.estancia_id),
    'agregados_servicio', (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.origen = 'manual'
         and app.fecha_local(x.creado_en - interval '7 hours', v_zona) = v_hoy),
    'ultimos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', u.estancia_id, 'en', u.en, 'clase', u.clase, 'tipo', u.tipo,
               'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por)
             order by u.estancia_id, u.en desc)
        from ultimos u where u.n <= 2), '[]'::jsonb),
    'ayer_sin_ver', coalesce((select jsonb_agg(y.id) from ayer y), '[]'::jsonb),
    'hubo_pase_ayer', exists (select from public.pase_vistos v
                               where v.servicio_id = v_servicio and v.fecha = v_hoy - 1 and v.anulado_en is null)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function app.pase_de_visita_en(timestamptz) from public, anon, authenticated, service_role;

create function app.pase_de_visita() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.pase_de_visita_en(now())
$$;
revoke all on function app.pase_de_visita() from public, anon, service_role;
grant execute on function app.pase_de_visita() to authenticated;

-- ── 5. Vistos de un paciente (Registro de la ficha) ────────────────────────────
create function app.pase_vistos_de(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('visto_en', v.visto_en, 'por', p.nombre_completo)
                     order by v.visto_en desc)
      from (select * from public.pase_vistos v
             where v.servicio_id = v_servicio and v.estancia_id = p_estancia and v.anulado_en is null
             order by v.visto_en desc limit 30) v
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio), '[]'::jsonb);
end $$;
revoke all on function app.pase_vistos_de(uuid) from public, anon, service_role;
grant execute on function app.pase_vistos_de(uuid) to authenticated;
