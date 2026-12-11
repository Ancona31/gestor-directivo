-- 0980 · Quirófano, etapa 4 (Q4B): lo que se anota en la junta de la colegiada, su modelo
-- (docs/propuestas/quirofano-plan-tecnico.md §1.6 y §7.5; docs/especificacion/quirofano-colegiada.md
-- §5, §5.1, §6.3 y §6.4; origen: docs/especificacion/origen/colegiada.md §3, §6 y §10).
--
--  · colegiada_compromisos: lo que un servicio o una persona se comprometió a tener listo (quién, a
--    qué, para cuándo y, opcional, de qué cirugía). Los anota el moderador; nadie más los marca: al
--    iniciar la junta siguiente el moderador revisa los de la sesión pasada (cumplido / no cumplido).
--  · colegiada_asistencias: quién estuvo en cada junta (palomita del moderador). Las personas se dan
--    de alta una vez (directorio, Q4C) y se reutilizan cada semana.
--  · colegiada_suspendidas_mano: suspendidas de la semana pasada de servicios que NO usan la app (las
--    del servicio dueño salen solas de cirugia_suspensiones); las anota el moderador.
--  · colegiada_solicitudes_cambio: después del cierre, un servicio pide mover, cancelar o agregar en
--    sala colegiada; el moderador aprueba o rechaza con un toque (el rechazo lleva motivo).
--
-- Todo es de la UNIDAD (servicio_id = el anfitrión, como Q1 y Q4A) con llaves compuestas a servicios,
-- al ciclo y a la programación. RLS activa y forzada; lectura de la unidad solo para quien ve la
-- colegiada (app.ve_colegiada(): moderadores, jefes y suplentes, gente de la colegiada; NO médicos de
-- base ni residentes, decisión del 11-dic). Nadie escribe directo (funciones de 0982–0984). Nada se
-- borra: se anula (anulado_en) o se resuelve.
--
-- Además, el directorio de la colegiada para la junta: app.colegiada_directorio(p_unidad). COSTURA
-- con Q4C: hasta que exista su colegiada_personas, el directorio son la gente de la colegiada
-- (Acceso, 0810), los moderadores y los jefes de los servicios de Argus de la unidad que operan. Q4C
-- la reemplaza con la misma firma.

-- ── 1. Compromisos ─────────────────────────────────────────────────────────────
create table public.colegiada_compromisos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad (dueño del registro).
  servicio_id uuid not null,
  -- La junta (ciclo) en que se anotó.
  ciclo_id uuid not null,
  -- Quién: una persona del directorio o un servicio del hospital (al menos uno).
  responsable_personal_id uuid references public.personal (id),
  responsable_servicio_hospital_id uuid,
  texto text not null check (length(btrim(texto)) between 1 and 200),
  para_fecha date not null,
  -- De qué cirugía (opcional: puede ser general).
  programacion_id uuid,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'cumplido', 'no_cumplido')),
  -- Lo revisa el moderador al iniciar una junta siguiente (ese ciclo).
  revisado_en_ciclo_id uuid,
  revisado_por uuid references public.personal (id),
  revisado_en timestamptz,
  anotado_por uuid references public.personal (id),
  anotado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por uuid references public.personal (id),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (revisado_en_ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (responsable_servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  check (num_nonnulls(responsable_personal_id, responsable_servicio_hospital_id) >= 1),
  check ((estado = 'pendiente') = (revisado_en is null)),
  check ((revisado_en is null) = (revisado_por is null) and (revisado_en is null) = (revisado_en_ciclo_id is null)),
  check ((anulado_en is null) = (anulado_por is null)),
  unique (id, unidad_id)
);
comment on table public.colegiada_compromisos is
  'Compromisos de la junta de la colegiada (0980): quién, a qué, para cuándo y de qué cirugía. Los anota y los revisa solo el moderador. Es de la unidad; nunca se borra (se anula).';
create index colegiada_compromisos_ciclo on public.colegiada_compromisos (unidad_id, ciclo_id) where anulado_en is null;
create index colegiada_compromisos_programacion on public.colegiada_compromisos (programacion_id)
  where programacion_id is not null and anulado_en is null;
create unique index colegiada_compromisos_clave on public.colegiada_compromisos (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;

-- ── 2. Asistencias ─────────────────────────────────────────────────────────────
create table public.colegiada_asistencias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  ciclo_id uuid not null,
  personal_id uuid not null references public.personal (id),
  presente boolean not null,
  marcada_por uuid references public.personal (id),
  marcada_en timestamptz not null default now(),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  unique (unidad_id, ciclo_id, personal_id),
  unique (id, unidad_id)
);
comment on table public.colegiada_asistencias is
  'Asistentes de cada junta de la colegiada (0980): la palomita del moderador sobre el directorio. Es de la unidad; nunca se borra (se desmarca).';

-- ── 3. Suspendidas anotadas a mano ─────────────────────────────────────────────
create table public.colegiada_suspendidas_mano (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  ciclo_id uuid not null,
  -- Un servicio del hospital que no usa la app (los de Argus registran las suyas en la app).
  servicio_hospital_id uuid not null,
  paciente_texto text not null check (length(btrim(paciente_texto)) between 3 and 120),
  operacion_texto text check (operacion_texto is null or length(btrim(operacion_texto)) between 1 and 200),
  causa text not null check (length(btrim(causa)) between 1 and 120),
  anotada_por uuid references public.personal (id),
  anotada_en timestamptz not null default now(),
  anulada_en timestamptz,
  anulada_por uuid references public.personal (id),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  check ((anulada_en is null) = (anulada_por is null)),
  unique (id, unidad_id)
);
comment on table public.colegiada_suspendidas_mano is
  'Suspendidas de la semana pasada de servicios que no usan la app (0980), anotadas a mano por el moderador. Es de la unidad; nunca se borra (se anula).';
create index colegiada_suspendidas_mano_ciclo on public.colegiada_suspendidas_mano (unidad_id, ciclo_id)
  where anulada_en is null;
create unique index colegiada_suspendidas_mano_clave on public.colegiada_suspendidas_mano (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;

-- ── 4. Solicitudes de cambio después del cierre ────────────────────────────────
create table public.colegiada_solicitudes_cambio (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  -- El ciclo (cerrado) que reparte la fecha.
  ciclo_id uuid not null,
  tipo text not null check (tipo in ('mover', 'cancelar', 'agregar')),
  -- La cirugía que se mueve o se cancela (agregar: nula).
  programacion_id uuid,
  -- Quién la pide: su servicio del hospital.
  servicio_hospital_id uuid not null,
  -- mover: {sala_id, inicio}; agregar: {sala_id, inicio, cirugia {…el formulario corto…}}; cancelar: {}.
  propuesta jsonb not null default '{}' check (jsonb_typeof(propuesta) = 'object'),
  motivo text not null check (length(btrim(motivo)) between 1 and 300),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  rechazo text check (rechazo in ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro')),
  rechazo_texto text check (rechazo_texto is null or length(btrim(rechazo_texto)) between 1 and 300),
  solicitada_por uuid not null references public.personal (id),
  solicitada_en timestamptz not null default now(),
  resuelta_por uuid references public.personal (id),
  resuelta_en timestamptz,
  -- La programación que quedó al aprobar (movida o nueva).
  resultado_programacion_id uuid,
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (resultado_programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  check ((tipo = 'agregar') = (programacion_id is null)),
  check ((estado = 'rechazada') = (rechazo is not null)),
  check (rechazo_texto is null or rechazo is not null),
  check ((estado = 'pendiente') = (resuelta_en is null) and (resuelta_en is null) = (resuelta_por is null)),
  unique (id, unidad_id)
);
comment on table public.colegiada_solicitudes_cambio is
  'Solicitudes de cambio después del cierre de la colegiada (0980): mover, cancelar o agregar en sala colegiada, con motivo; el moderador aprueba o rechaza. Es de la unidad; nunca se borra.';
-- Una solicitud pendiente por cirugía; idempotencia por unidad.
create unique index colegiada_solicitudes_pendiente on public.colegiada_solicitudes_cambio (unidad_id, programacion_id)
  where estado = 'pendiente' and programacion_id is not null;
create unique index colegiada_solicitudes_clave on public.colegiada_solicitudes_cambio (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index colegiada_solicitudes_ciclo on public.colegiada_solicitudes_cambio (unidad_id, ciclo_id, estado);

-- ── 5. Disparadores, RLS y auditoría ───────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['colegiada_compromisos', 'colegiada_asistencias', 'colegiada_suspendidas_mano',
                           'colegiada_solicitudes_cambio'] loop
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    -- Señal al tema quirofano:<unidad> (0851): una por transacción; nunca el paciente.
    execute format('create trigger quirofano after insert or update on public.%I
                      for each row execute function app.quirofano_avisar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated
                      using (unidad_id = (select app.unidad_quirofano()) and (select app.ve_colegiada()))',
                   t || '_leer', t);
    execute format('call auditoria.activar(%L, %L)', 'public.' || t, '{version}');
  end loop;
end $$;

-- Unidad, servicio, ciclo y de qué se trata no cambian; lo anulado no revive; lo resuelto no se
-- vuelve a resolver.
create or replace function app.colegiada_junta_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  if (n -> 'unidad_id', n -> 'servicio_id', n -> 'ciclo_id', n -> 'creado_en', n -> 'programacion_id',
      n -> 'personal_id', n -> 'tipo', n -> 'solicitada_por', n -> 'servicio_hospital_id')
     is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'ciclo_id', o -> 'creado_en', o -> 'programacion_id',
                       o -> 'personal_id', o -> 'tipo', o -> 'solicitada_por', o -> 'servicio_hospital_id') then
    raise exception 'Lo anotado en la colegiada no cambia de junta ni de hospital' using errcode = 'P0001';
  end if;
  if (o ->> 'anulado_en') is not null or (o ->> 'anulada_en') is not null then
    raise exception 'Eso ya se quitó' using errcode = 'P0001';
  end if;
  if (o ->> 'estado') in ('aprobada', 'rechazada') then
    raise exception 'Esa solicitud ya se resolvió' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.colegiada_junta_fija() from public, anon, authenticated, service_role;
do $$
declare
  t text;
begin
  foreach t in array array['colegiada_compromisos', 'colegiada_asistencias', 'colegiada_suspendidas_mano',
                           'colegiada_solicitudes_cambio'] loop
    execute format('create trigger fija before update on public.%I for each row execute function app.colegiada_junta_fija()', t);
  end loop;
end $$;

-- ── 6. El directorio de la junta (COSTURA con Q4C) ─────────────────────────────
-- Quiénes pueden estar en la junta de la colegiada de una unidad: la gente de la colegiada (médicos
-- y asistentes, 0810), los moderadores (el jefe titular del anfitrión de fábrica y los nombrados) y
-- los jefes titulares de los servicios de Argus de la unidad que tienen su servicio en el catálogo
-- del hospital. `servicio_hospital_id`: el del catálogo si se sabe (colegiada: lo dirá Q4C). Interna:
-- la unidad la toma quien llama de la sesión.
create or replace function app.colegiada_directorio(p_unidad uuid)
returns table (personal_id uuid, nombre text, cargo text, servicio_hospital_id uuid, servicio_nombre text,
               grupo text, moderador boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with anf as (select app.anfitrion_de(p_unidad) as servicio_id),
  gente as (
    select x.id as personal_id, x.nombre_completo as nombre,
           case x.tipo when 'colegiada_medico' then 'Médico de la colegiada' else 'Asistente' end as cargo,
           app.colegiada_servicio_de_persona(p_unidad, x.id) as servicio_hospital_id,
           cm.servicio_origen_nombre as servicio_nombre, x.tipo::text as grupo,
           exists (select from public.moderadores_colegiada m
                    where m.unidad_id = p_unidad and m.personal_id = x.id and m.anulado_en is null) as moderador
      from public.colegiada_miembros cm
      join public.personal x on x.id = cm.personal_id and x.servicio_id = cm.servicio_id and x.activo
      join anf on anf.servicio_id = cm.servicio_id
     where cm.unidad_id = p_unidad
    union all
    -- Moderadores nombrados (con o sin cuenta en su servicio).
    select x.id, x.nombre_completo, 'Moderador',
           (select h.id from public.servicios_hospital h
             where h.unidad_id = p_unidad and h.servicio_argus_id = x.servicio_id and h.quitado_en is null),
           (select s.nombre from public.servicios s where s.id = x.servicio_id), 'moderador', true
      from public.moderadores_colegiada m
      join anf on anf.servicio_id = m.servicio_id
      join public.personal x on x.id = m.personal_id and x.servicio_id = m.personal_servicio_id and x.activo
     where m.unidad_id = p_unidad and m.anulado_en is null
       and x.tipo not in ('colegiada_medico', 'colegiada_asistente')
    union all
    -- Jefes titulares de los servicios de Argus de la unidad que operan (el del anfitrión, moderador de fábrica).
    select x.id, x.nombre_completo, 'Jefe de servicio', h.id, h.nombre, 'jefe',
           x.servicio_id = (select anf.servicio_id from anf)
      from public.servicios_hospital h
      join public.personal x on x.servicio_id = h.servicio_argus_id and x.tipo = 'jefe' and x.activo
     where h.unidad_id = p_unidad and h.servicio_argus_id is not null and h.quitado_en is null and h.opera
       and x.unidad_id = p_unidad
       and not exists (select from public.moderadores_colegiada m
                        where m.unidad_id = p_unidad and m.personal_id = x.id and m.anulado_en is null)
  )
  select distinct on (g.personal_id) g.personal_id, g.nombre, g.cargo, g.servicio_hospital_id, g.servicio_nombre,
         g.grupo, g.moderador
    from gente g
   where p_unidad is not null
   order by g.personal_id, g.moderador desc
$$;
revoke all on function app.colegiada_directorio(uuid) from public, anon, authenticated, service_role;
