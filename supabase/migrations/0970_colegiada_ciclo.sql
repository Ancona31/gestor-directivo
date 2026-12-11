-- 0970 · Quirófano, etapa 4 (Q4A): el ciclo semanal de la colegiada, su modelo
-- (docs/propuestas/quirofano-plan-tecnico.md §1.6, §7.5; docs/especificacion/quirofano-colegiada.md §5
-- y §6.6 «Colegiada»; origen: docs/especificacion/origen/colegiada.md §5, §10 y §11).
--
-- La colegiada es un ciclo semanal: carga preliminar → en sesión → cerrada (autorizado). Si el
-- moderador no cierra a la hora límite, la carga se congela y se avisa; nada se autoriza solo.
--
-- Modelo (todo es de la UNIDAD; servicio_id = el anfitrión, como en Q1):
--  · colegiada_juntas: cada junta de la semana (lo normal es una; puede haber más). Día (lunes a
--    viernes; de fábrica jueves), hora (a esa hora empieza «En sesión» y se corta la carga: la
--    maqueta aprobada junta la hora de corte con la de la junta), días de la SEMANA SIGUIENTE que
--    reparte (0 = lunes … 6 = domingo; de fábrica la semana completa; contiguos), apertura de la
--    carga (un día y hora de la semana de la junta, o «al cerrar la junta anterior») y hora límite
--    para cerrar (el mismo día de la junta). Quitar = quitada_en. Dos juntas vivas no cubren el
--    mismo día (lo revisa la función que guarda).
--  · colegiada_pausas: «pausar por tiempo indefinido» con su historia (desde, hasta). A lo más una
--    abierta por unidad. Las semanas en pausa no abren ciclo.
--  · colegiada_ciclos: una fila por junta y semana cubierta, creada al ABRIR la carga (la tarea
--    programada a su hora, o el moderador con «Abrir la carga antes»). Guarda las horas ya
--    calculadas en la zona de la unidad (carga_desde, junta_en, limite_en): el moderador las
--    mueve (adelantar, retrasar, iniciar ahora). Cerrar marca cerrada_en (no se reabre).
--    `rango` es lo que cubre; dos ciclos de la unidad nunca se enciman (exclusión).
--  · La FASE no se guarda: se deriva al leer (app.fase_ciclo), como app.estado_vigente:
--    por_abrir · carga · en_sesion · congelada (pasó la hora límite sin cerrar) · cerrada · pausada.
--
-- Seguridad: RLS activa y forzada; lectura de la unidad de Quirófano solo para quien ve la
-- colegiada (app.ve_colegiada(): moderadores, jefes y suplentes de los servicios de la unidad y la
-- gente de la colegiada; los médicos de base y residentes no la ven, decisión del 11-dic en
-- docs/especificacion/quirofano.md). Nadie escribe directo: funciones de 0971. Nada se borra.
--
-- Varias unidades: unidad y servicio obligatorios con llave compuesta; los ciclos con llave
-- compuesta a su junta; todos los únicos llevan la unidad. Horas en la zona de la unidad
-- (app.instante_en_unidad, 0901); ninguna zona escrita a mano.

-- ── 1. Juntas ──────────────────────────────────────────────────────────────────
-- Los días de la semana siguiente que reparte una junta: de 1 a 7, sin repetir, en orden y
-- contiguos (un rango). Pura.
create or replace function app.rango_dias_valido(p smallint[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p is not null and cardinality(p) between 1 and 7 and array_position(p, null) is null
     and p[1] between 0 and 6
     and p = array(select g::smallint from generate_series(p[1]::int, p[1]::int + cardinality(p) - 1) g)
     and p[cardinality(p)] <= 6
$$;
revoke all on function app.rango_dias_valido(smallint[]) from public, anon, authenticated, service_role;
-- La usa una restricción CHECK (guarda 13): quien escribe debe poder ejecutarla.
grant execute on function app.rango_dias_valido(smallint[]) to authenticated, service_role;

create table public.colegiada_juntas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El servicio anfitrión del Quirófano de la unidad (dueño del registro).
  servicio_id uuid not null,
  -- 1 = lunes … 5 = viernes (ISO).
  dia_semana smallint not null check (dia_semana between 1 and 5),
  hora time not null check (extract(second from hora) = 0),
  -- Días de la semana siguiente que reparte (0 = lunes … 6 = domingo).
  rango_dias smallint[] not null check (app.rango_dias_valido(rango_dias)),
  -- 'dia': la carga abre un día y hora de la semana de la junta; 'al_cerrar': al cerrar la junta
  -- anterior de esta misma junta (si no se cerró, el lunes de su semana a las 00:00).
  apertura text not null check (apertura in ('dia', 'al_cerrar')),
  apertura_dia smallint check (apertura_dia between 1 and 5),
  apertura_hora time check (extract(second from apertura_hora) = 0),
  -- Hora límite para cerrar, el mismo día de la junta.
  limite_hora time not null check (extract(second from limite_hora) = 0),
  orden smallint not null default 1,
  quitada_en timestamptz,
  quitada_por uuid references public.personal (id),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check ((apertura = 'dia') = (apertura_dia is not null and apertura_hora is not null)),
  check (apertura <> 'dia' or (apertura_dia, apertura_hora) < (dia_semana, hora)),
  check (limite_hora > hora),
  check ((quitada_en is null) = (quitada_por is null)),
  unique (id, unidad_id)
);
comment on table public.colegiada_juntas is
  'Juntas de la colegiada de cada semana (0970): día, hora, días de la semana siguiente que reparte, apertura de la carga y hora límite. Es de la unidad; nunca se borra (se quita con quitada_en).';
create index colegiada_juntas_unidad on public.colegiada_juntas (unidad_id) where quitada_en is null;

-- ── 2. Pausas ──────────────────────────────────────────────────────────────────
create table public.colegiada_pausas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  desde timestamptz not null default now(),
  hasta timestamptz,
  pausada_por uuid references public.personal (id),
  reanudada_por uuid references public.personal (id),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (hasta is null or hasta >= desde),
  unique (id, unidad_id)
);
comment on table public.colegiada_pausas is
  'Pausas por tiempo indefinido de la colegiada (0970): mientras una está abierta no se abren ciclos. Historia; nunca se borra.';
create unique index colegiada_pausas_abierta on public.colegiada_pausas (unidad_id) where hasta is null;

-- ── 3. Ciclos ──────────────────────────────────────────────────────────────────
create table public.colegiada_ciclos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  junta_id uuid not null,
  -- Lunes de la semana que cubre (la siguiente a la de la junta).
  semana date not null check (extract(isodow from semana) = 1),
  -- Días que reparte, dentro de esa semana.
  rango daterange not null check (not isempty(rango) and lower_inc(rango) and not upper_inc(rango)
                                  and lower(rango) >= semana and upper(rango) <= semana + 7),
  carga_desde timestamptz not null,
  junta_en timestamptz not null,
  limite_en timestamptz not null,
  -- Quién la abrió: nulo = la tarea programada, a su hora.
  abierta_por uuid references public.personal (id),
  abierta_manual boolean not null default false,
  -- El último que adelantó, retrasó o inició la junta.
  junta_movida_por uuid references public.personal (id),
  junta_movida_en timestamptz,
  cerrada_en timestamptz,
  cerrada_por uuid references public.personal (id),
  -- Cuándo se avisó a los moderadores que pasó la hora límite sin cerrar.
  aviso_sin_cerrar_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (junta_id, unidad_id) references public.colegiada_juntas (id, unidad_id),
  check (carga_desde <= junta_en and junta_en < limite_en and limite_en - junta_en <= interval '24 hours'),
  check (abierta_manual = (abierta_por is not null)),
  check ((cerrada_en is null) = (cerrada_por is null)),
  check ((junta_movida_en is null) = (junta_movida_por is null)),
  unique (id, unidad_id),
  unique (unidad_id, junta_id, semana),
  -- Cada día lo reparte un solo ciclo de la unidad.
  constraint colegiada_ciclos_sin_encimarse exclude using gist (unidad_id with =, rango with &&)
);
comment on table public.colegiada_ciclos is
  'Ciclos semanales de la colegiada (0970): uno por junta y semana cubierta, creado al abrir la carga. La fase se deriva al leer (app.fase_ciclo). Nunca se borra; cerrado no se reabre.';
create index colegiada_ciclos_abiertos on public.colegiada_ciclos (unidad_id, junta_en) where cerrada_en is null;

-- La llave que Q2A dejó pendiente (0900: «Etapa 4 le pone su llave»).
alter table public.programaciones_quirofano
  add constraint programaciones_ciclo_de_la_unidad
    foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id);
create index programaciones_ciclo on public.programaciones_quirofano (ciclo_id) where ciclo_id is not null;

-- ── 4. Quién ve la colegiada ────────────────────────────────────────────────────
-- Moderadores (con su segundo factor), jefes y suplentes de cualquier servicio de la unidad y la
-- gente de la colegiada (médicos y asistentes). Los médicos de base y residentes NO (decisión del
-- 11-dic: «la colegiada no la ven ellos»); proveedor, kiosko y sin sesión tampoco.
create or replace function app.ve_colegiada() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.unidad_quirofano() is null then
    return false;
  end if;
  return exists (select from app.contexto_acceso() c
                  where c.es_moderador
                     or c.grupo in ('jefe', 'suplente', 'moderador', 'colegiada_medico', 'colegiada_asistente'));
end $$;
revoke all on function app.ve_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.ve_colegiada() to authenticated;

-- ── 5. Disparadores, RLS y auditoría ───────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['colegiada_juntas', 'colegiada_pausas', 'colegiada_ciclos'] loop
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    -- Señal al tema quirofano:<unidad> (0851): una por transacción.
    execute format('create trigger quirofano after insert or update on public.%I
                      for each row execute function app.quirofano_avisar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated
                      using (unidad_id = (select app.unidad_quirofano()) and (select app.ve_colegiada()))',
                   t || '_leer', t);
    execute format('call auditoria.activar(%L)', 'public.' || t);
  end loop;
end $$;

-- Unidad, servicio, junta, semana y rango no cambian; lo cerrado no se reabre ni lo reanudado se
-- vuelve a pausar (se abre otra pausa); lo quitado no vuelve.
create or replace function app.colegiada_fila_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  if (n -> 'unidad_id', n -> 'servicio_id', n -> 'junta_id', n -> 'semana', n -> 'rango', n -> 'creado_en',
      n -> 'desde')
     is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'junta_id', o -> 'semana', o -> 'rango',
                       o -> 'creado_en', o -> 'desde') then
    raise exception 'La colegiada no cambia de hospital, de junta ni de semana' using errcode = 'P0001';
  end if;
  if (o ->> 'cerrada_en') is not null and (n -> 'cerrada_en', n -> 'cerrada_por') is distinct from (o -> 'cerrada_en', o -> 'cerrada_por') then
    raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
  end if;
  if (o ->> 'hasta') is not null and n -> 'hasta' is distinct from o -> 'hasta' then
    raise exception 'Esa pausa ya terminó' using errcode = 'P0001';
  end if;
  if (o ->> 'quitada_en') is not null and n -> 'quitada_en' is distinct from o -> 'quitada_en' then
    raise exception 'Esa junta ya se quitó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.colegiada_fila_fija() from public, anon, authenticated, service_role;
do $$
declare
  t text;
begin
  foreach t in array array['colegiada_juntas', 'colegiada_pausas', 'colegiada_ciclos'] loop
    execute format('create trigger fija before update on public.%I for each row execute function app.colegiada_fila_fija()', t);
  end loop;
end $$;

-- ── 6. Lo de fábrica ───────────────────────────────────────────────────────────
-- Una junta los jueves a las 12:00, que reparte la semana siguiente de lunes a domingo; la carga
-- abre el lunes a las 08:00 y la hora límite es las 15:00 (maqueta quirofano-colegiada.html, «S»).
create or replace function app.colegiada_sembrar(p_unidad uuid, p_anfitrion uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_unidad is null or p_anfitrion is null then
    return;
  end if;
  if not exists (select from public.colegiada_juntas j where j.unidad_id = p_unidad) then
    insert into public.colegiada_juntas (unidad_id, servicio_id, dia_semana, hora, rango_dias, apertura,
                                         apertura_dia, apertura_hora, limite_hora, orden)
    values (p_unidad, p_anfitrion, 4, '12:00', '{0,1,2,3,4,5,6}', 'dia', 1, '08:00', '15:00', 1);
  end if;
end $$;
revoke all on function app.colegiada_sembrar(uuid, uuid) from public, anon, authenticated, service_role;

-- Al estrenar el quirófano de una unidad (Q1 crea su quirofano_unidad), nace su junta de fábrica.
create or replace function app.colegiada_al_estrenar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.colegiada_sembrar(new.unidad_id, new.servicio_id);
  return null;
end $$;
revoke all on function app.colegiada_al_estrenar() from public, anon, authenticated, service_role;
create trigger colegiada_de_fabrica after insert on public.quirofano_unidad
  for each row execute function app.colegiada_al_estrenar();

-- Las unidades ya estrenadas.
do $$
declare
  q record;
begin
  for q in select unidad_id, servicio_id from public.quirofano_unidad loop
    perform app.colegiada_sembrar(q.unidad_id, q.servicio_id);
  end loop;
end $$;

-- ── 7. Piezas internas del ciclo ───────────────────────────────────────────────
-- Lunes de la semana (ISO) de una fecha. Pura.
create or replace function app.lunes_de(p_fecha date) returns date
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p_fecha - (extract(isodow from p_fecha)::integer - 1)
$$;
revoke all on function app.lunes_de(date) from public, anon, authenticated, service_role;

-- Minutos desde la medianoche de una hora. Pura.
create or replace function app.minutos_de(p_hora time) returns integer
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select (extract(hour from p_hora) * 60 + extract(minute from p_hora))::integer
$$;
revoke all on function app.minutos_de(time) from public, anon, authenticated, service_role;

-- ¿Hay una pausa abierta en la unidad? Interna.
create or replace function app.colegiada_pausada(p_unidad uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.colegiada_pausas p where p.unidad_id = p_unidad and p.hasta is null)
$$;
revoke all on function app.colegiada_pausada(uuid) from public, anon, authenticated, service_role;

-- La fase de un ciclo en un instante (espejo: faseCiclo de src/lib/dominio/quirofano/ciclo.ts).
-- Cerrada manda; la pausa congela todo lo que no se ha cerrado. Pura.
create or replace function app.fase_ciclo(p_carga_desde timestamptz, p_junta_en timestamptz,
                                          p_limite_en timestamptz, p_cerrada_en timestamptz,
                                          p_pausada boolean, p_ahora timestamptz)
returns public.fase_ciclo
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_cerrada_en is not null then 'cerrada'
    when p_pausada then 'pausada'
    when p_ahora < p_carga_desde then 'por_abrir'
    when p_ahora < p_junta_en then 'carga'
    when p_ahora < p_limite_en then 'en_sesion'
    else 'congelada'
  end::public.fase_ciclo
$$;
revoke all on function app.fase_ciclo(timestamptz, timestamptz, timestamptz, timestamptz, boolean, timestamptz)
  from public, anon, authenticated, service_role;

-- Las horas del ciclo de una junta cuya JUNTA cae en la semana del lunes p_lunes (cubre la semana
-- siguiente), en la zona de la unidad. Con apertura «al cerrar la junta anterior», la carga abre
-- cuando se cerró el ciclo anterior de esa junta (el que cubre p_lunes); si no se cerró, el lunes
-- p_lunes a las 00:00. Interna (la unidad la toma quien llama de la sesión o de la fila).
create or replace function app.colegiada_horario(p_unidad uuid, p_junta public.colegiada_juntas, p_lunes date)
returns table (semana date, rango daterange, carga_desde timestamptz, junta_en timestamptz, limite_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_dia_junta date := p_lunes + (p_junta.dia_semana - 1);
  v_carga timestamptz;
  v_junta timestamptz := app.instante_en_unidad(p_unidad, v_dia_junta, app.minutos_de(p_junta.hora));
begin
  if p_junta.apertura = 'dia' then
    v_carga := app.instante_en_unidad(p_unidad, p_lunes + (p_junta.apertura_dia - 1),
                                      app.minutos_de(p_junta.apertura_hora));
  else
    select c.cerrada_en into v_carga
      from public.colegiada_ciclos c
     where c.unidad_id = p_unidad and c.junta_id = p_junta.id and c.semana = p_lunes;
    v_carga := least(coalesce(v_carga, app.instante_en_unidad(p_unidad, p_lunes, 0)), v_junta);
  end if;
  semana := p_lunes + 7;
  rango := daterange(semana + p_junta.rango_dias[1], semana + p_junta.rango_dias[cardinality(p_junta.rango_dias)] + 1, '[)');
  carga_desde := v_carga;
  junta_en := v_junta;
  limite_en := app.instante_en_unidad(p_unidad, v_dia_junta, app.minutos_de(p_junta.limite_hora));
  return next;
end $$;
revoke all on function app.colegiada_horario(uuid, public.colegiada_juntas, date) from public, anon, authenticated, service_role;

-- El servicio del hospital de una persona de la colegiada (médico de la colegiada). COSTURA con
-- Q4C: el directorio (colegiada_personas, con servicio_hospital_id) es suyo; hasta que llegue, no
-- se sabe y el médico de la colegiada solo ve. Q4C la reemplaza con la misma firma. Interna.
create or replace function app.colegiada_servicio_de_persona(p_unidad uuid, p_personal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select null::uuid where p_unidad is not null and p_personal is not null
$$;
revoke all on function app.colegiada_servicio_de_persona(uuid, uuid) from public, anon, authenticated, service_role;
