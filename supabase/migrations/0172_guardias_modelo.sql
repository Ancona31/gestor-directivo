-- Sistema de guardias de residentes, configurable por el jefe (docs/decisiones/
-- 2026-11-30-residentes-y-guardias.md). Un "día de guardia" va de 07:00 a 07:00 del día
-- siguiente (hora de Mérida; app.guardia_desde, 0075) y se nombra por la fecha en que empieza.
--
--   guardias               catálogo del servicio (A, B, C, D, E…). Se agregan, renombran,
--                          desactivan y reactivan; nunca se borran.
--   guardia_asignaciones   a qué guardia pertenece cada residente, con vigencia desde/hasta
--                          (historia). Una vigente a la vez.
--   guardia_rotaciones     orden fijo a partir de una fecha de arranque, una guardia por día y sin
--                          saltar (A, B, C, D, A…): el día "desde" cubre orden[1], el siguiente
--                          orden[2]… Cada cambio es una fila nueva con su fecha (las anteriores
--                          siguen rigiendo su pasado).
--
-- Decisión del dueño (30 nov): sin ajustes a mano por fecha ni intercambios entre residentes.
-- Si se piden después, caben como una tabla nueva que app.guardia_del_dia y
-- app.cobertura_personas (0174) consulten antes de la rotación, sin tocar estas.
--
-- Todo residente pertenece a una guardia (de planta y rotantes): el alta la exige (0173) y la
-- asignación vigente solo se cambia, no se quita (0174). Los que ya existían sin guardia no se
-- inventan: quedan "sin guardia asignada" a la vista del jefe hasta que la asigne.
--
-- Las ausencias (vacaciones, etc.) NO se duplican: son public.ausentismos (0016), las mismas de
-- los médicos de base. Un residente ausente ese día no cubre su guardia (app.cobertura_guardia,
-- 0174, lo lista como "falta").
--
-- Escritura solo por funciones del jefe (0174): sin insert ni update directo desde la app.
-- Idempotente: "if not exists" y reinstalación de políticas y disparadores.

-- ── Catálogo ───────────────────────────────────────────────────────────────────
create table if not exists public.guardias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (nombre = btrim(nombre) and length(nombre) between 1 and 20),
  activa boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint guardias_id_servicio unique (id, servicio_id)
);
create unique index if not exists guardias_nombre_unico on public.guardias (servicio_id, lower(nombre));

-- ── Pertenencia de cada residente ──────────────────────────────────────────────
create table if not exists public.guardia_asignaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  residente_id uuid not null,
  guardia_id uuid not null,
  desde date not null,
  -- Nulo: sigue vigente.
  hasta date,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint guardia_asignaciones_residente foreign key (residente_id, servicio_id)
    references public.residentes (personal_id, servicio_id),
  constraint guardia_asignaciones_guardia foreign key (guardia_id, servicio_id)
    references public.guardias (id, servicio_id),
  check (hasta is null or hasta >= desde),
  -- Una asignación vigente a la vez por residente.
  constraint guardia_asignaciones_sin_traslape exclude using gist
    (residente_id with =, daterange(desde, hasta, '[]') with &&) where (anulado_en is null)
);
create index if not exists guardia_asignaciones_guardia
  on public.guardia_asignaciones (guardia_id, desde) where anulado_en is null;

-- ── Rotación ───────────────────────────────────────────────────────────────────
create table if not exists public.guardia_rotaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  -- Día de guardia de arranque: ese día cubre orden[1].
  desde date not null,
  orden uuid[] not null check (cardinality(orden) between 1 and 12 and array_position(orden, null) is null),
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index if not exists guardia_rotaciones_desde
  on public.guardia_rotaciones (servicio_id, desde) where anulado_en is null;

-- ── Reglas de las filas ────────────────────────────────────────────────────────
-- Lo anulado ya no cambia ni revive; la identidad de una fila no cambia; la marca de anulación
-- la pone la base.
create or replace function app.guardia_fila_antes() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (to_jsonb(new) - array['anulado_en', 'hasta', 'nombre', 'activa', 'orden', 'version', 'actualizado_en'])
     is distinct from
     (to_jsonb(old) - array['anulado_en', 'hasta', 'nombre', 'activa', 'orden', 'version', 'actualizado_en']) then
    raise exception 'La identidad de esta fila no cambia' using errcode = 'P0001';
  end if;
  if to_jsonb(old) ? 'anulado_en' then
    if old.anulado_en is not null then
      raise exception 'Lo anulado ya no cambia' using errcode = 'P0001';
    end if;
    if new.anulado_en is not null then
      new.anulado_en := now();
    end if;
  end if;
  return new;
end $$;
revoke all on function app.guardia_fila_antes() from public, anon, authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['guardias', 'guardia_asignaciones', 'guardia_rotaciones'] loop
    execute format('drop trigger if exists antes on public.%I', t);
    execute format('create trigger antes before update on public.%I for each row execute function app.guardia_fila_antes()', t);
    execute format('drop trigger if exists tocar on public.%I', t);
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    -- Sin privilegios implícitos (guarda 16): solo lectura; se escribe por funciones (0174).
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    -- Leen el jefe y los dispositivos del personal y de quirófano de su servicio (la guardia de
    -- hoy se ve en Hoy en el piso y en la entrega).
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (servicio_id = (select app.servicio_id())
             and (select app.ambito()) in ('jefe', 'personal', 'quirofano'))$p$, t || '_leer', t);
    execute format('call auditoria.activar(%L)', 'public.' || t);
  end loop;
end $$;

-- El orden de una rotación son guardias del mismo servicio, sin repetir.
create or replace function app.validar_rotacion() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if cardinality(new.orden) <> (select count(distinct x) from unnest(new.orden) x)
     or cardinality(new.orden) <> (select count(*) from public.guardias g
                                    where g.id = any (new.orden) and g.servicio_id = new.servicio_id) then
    raise exception 'La rotación lleva guardias del servicio, sin repetir' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function app.validar_rotacion() from public, anon, authenticated, service_role;
drop trigger if exists validar on public.guardia_rotaciones;
create trigger validar before insert or update of orden on public.guardia_rotaciones
  for each row execute function app.validar_rotacion();
