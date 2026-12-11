-- 0860 · Quirófano, etapa 1: el hospital (docs/propuestas/quirofano-plan-tecnico.md §1.3, §2.2, §7.2;
-- docs/especificacion/quirofano-colegiada.md §3 y §6.6 «Salas y turnos» y «Servicios»; decisiones del
-- 11-dic en docs/especificacion/quirofano.md).
--
-- Modelo (todo es de la UNIDAD; servicio_id = el servicio anfitrión del Quirófano, el de la colegiada):
--  · servicios_hospital: catálogo de servicios del hospital en dos grupos (opera / solo asiste), con
--    abreviatura única por unidad (2 a 4 letras), color de una paleta de 12 y, si usa Argus, su
--    servicio (servicio_argus_id: así «Mi servicio» sabe qué salas y tramos son suyos). De fábrica
--    la lista de la maqueta, toda marcada; desmarcar = quitado_en (se puede volver a marcar).
--  · quirofano_unidad: una fila por unidad: preparación de sala (45 min de fábrica; admite 0).
--  · quirofano_turnos: los tres turnos con su horario (matutino 08:00–14:00, vespertino 14:00–20:30,
--    nocturno 20:30–07:00 del día siguiente). Sábado y domingo llevan los mismos tres: la «jornada
--    acumulada» no es un turno.
--  · salas: nombre, orden, «¿fija de un solo servicio?» (fija_servicio_hospital_id), qué servicios la
--    usan (admite todos = colegiada, o lista), «ofrecer los huecos libres» (ofrece_huecos), qué turnos
--    opera y si opera sábado y domingo. Quitar = quitada_en (desaparece de toda configuración y vista;
--    el historial conserva el nombre por la llave).
--  · sala_servicios_permitidos: la lista de una sala de varios servicios (anulado_en al quitar).
--  · sala_semana_tipo: día (1–7, ISO) × turno → servicio, colegiada o sin turno.
--  · sala_excepciones: fecha (y turno, o los tres) → servicio, colegiada o cerrada (día sin quirófano
--    de esa sala), con motivo; anulada_en.
--
-- Seguridad: RLS activa y forzada; lectura de toda la unidad (L-U del plan, §2.2) para quien tiene
-- Quirófano (app.unidad_quirofano(): jefe, suplente, médico de base, residente, colegiada,
-- moderador); nadie escribe directo: todo por las funciones de 0861 (solo el jefe y su suplente del
-- servicio anfitrión, app.puede_configurar_quirofano()). Nada se borra.
--
-- Varias unidades: unidad y servicio obligatorios con llave compuesta a servicios; las hijas con
-- llave compuesta a su padre por (id, unidad_id); todos los únicos llevan la unidad.

-- ── 1. Servicios del hospital ──────────────────────────────────────────────────
create table public.servicios_hospital (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El servicio anfitrión del Quirófano de la unidad (dueño del registro).
  servicio_id uuid not null,
  nombre text not null check (length(btrim(nombre)) between 1 and 80 and nombre = btrim(nombre)),
  -- Identifica (única en el hospital); el color solo ayuda.
  abreviatura text not null check (abreviatura ~ '^[A-Z]{2,4}$'),
  -- Índice de la paleta de 12 (src/lib/dominio/quirofano/colores.ts).
  color smallint not null check (color between 0 and 11),
  -- Especialidad que opera (true) o servicio de apoyo que asiste (false).
  opera boolean not null,
  -- El servicio de Argus que es este servicio del hospital (si usa la plataforma).
  servicio_argus_id uuid,
  de_fabrica boolean not null default false,
  -- Orden dentro de su grupo (los de fábrica, el de la maqueta; los nuevos, al final).
  orden smallint not null default 0,
  quitado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_argus_id, unidad_id) references public.servicios (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.servicios_hospital is
  'Catálogo de servicios del hospital para Quirófano (0860): especialidades que operan y servicios de apoyo. Es de la unidad; nunca se borra (se quita con quitado_en).';
create unique index servicios_hospital_abreviatura on public.servicios_hospital (unidad_id, abreviatura)
  where quitado_en is null;
create unique index servicios_hospital_nombre on public.servicios_hospital (unidad_id, lower(nombre))
  where quitado_en is null;
create unique index servicios_hospital_argus on public.servicios_hospital (unidad_id, servicio_argus_id)
  where servicio_argus_id is not null and quitado_en is null;

-- ── 2. El quirófano de la unidad y sus turnos ──────────────────────────────────
create table public.quirofano_unidad (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  -- Preparación de sala entre cirugías (min). 0 se admite (la pantalla avisa que no se recomienda).
  preparacion_min smallint not null default 45 check (preparacion_min between 0 and 240),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  -- Una por unidad (no es una configuración global de una sola fila).
  unique (unidad_id)
);
comment on table public.quirofano_unidad is
  'El Quirófano de cada unidad (0860): preparación de sala. Una fila por unidad.';

create table public.quirofano_turnos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  turno public.turno_quirurgico not null,
  inicio time not null check (inicio = date_trunc('minute', inicio)),
  -- fin < inicio: termina al día siguiente (el nocturno).
  fin time not null check (fin = date_trunc('minute', fin)),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (inicio <> fin),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (unidad_id, turno)
);
comment on table public.quirofano_turnos is
  'Horario de los tres turnos quirúrgicos de la unidad (0860). Sábado y domingo llevan los mismos.';

-- ── 3. Salas ───────────────────────────────────────────────────────────────────
create table public.salas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  nombre text not null check (length(btrim(nombre)) between 1 and 40 and nombre = btrim(nombre)),
  orden smallint not null default 0,
  -- «¿Esta sala es fija de un solo servicio?» → ese servicio, toda la semana tipo.
  fija_servicio_hospital_id uuid,
  -- Sala de varios servicios: todos (colegiada) o solo los de sala_servicios_permitidos.
  admite public.admite_sala not null default 'todos',
  -- «Ofrecer los huecos libres a otros servicios» (lo que no llene el dueño de un tramo sale
  -- «Disponible»). En una sala fija arranca apagado.
  ofrece_huecos boolean not null default true,
  -- Qué turnos opera (un turno apagado es «Sin turno»). Sin repetidos ni nulos: la función que
  -- escribe lo deja ordenado y único.
  turnos public.turno_quirurgico[] not null default '{matutino,vespertino}'
    check (array_position(turnos, null) is null and cardinality(turnos) <= 3),
  -- Sábado y domingo (jornada acumulada), con los mismos turnos.
  opera_fin_de_semana boolean not null default true,
  quitada_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (fija_servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.salas is
  'Salas de quirófano del hospital (0860). Es de la unidad; quitar marca quitada_en y la saca de toda configuración y vista.';
create unique index salas_nombre on public.salas (unidad_id, lower(nombre)) where quitada_en is null;
create index salas_unidad on public.salas (unidad_id, orden) where quitada_en is null;

create table public.sala_servicios_permitidos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  sala_id uuid not null,
  servicio_hospital_id uuid not null,
  anulado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id)
);
comment on table public.sala_servicios_permitidos is
  'Servicios que pueden usar una sala de lista (0860). Solo cuenta con salas.admite = lista.';
create unique index sala_servicios_permitidos_vivo
  on public.sala_servicios_permitidos (unidad_id, sala_id, servicio_hospital_id) where anulado_en is null;

create table public.sala_semana_tipo (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  sala_id uuid not null,
  -- ISO: lunes 1 … domingo 7.
  dia_semana smallint not null check (dia_semana between 1 and 7),
  turno public.turno_quirurgico not null,
  -- 'cerrada' solo existe en excepciones.
  asignacion public.asignacion_tramo not null check (asignacion in ('servicio', 'colegiada', 'sin_turno')),
  servicio_hospital_id uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((asignacion = 'servicio') = (servicio_hospital_id is not null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  unique (unidad_id, sala_id, dia_semana, turno)
);
comment on table public.sala_semana_tipo is
  'Semana tipo de cada sala (0860): día × turno de un servicio, colegiada o sin turno.';

create table public.sala_excepciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  sala_id uuid not null,
  fecha date not null,
  -- Nulo: los tres turnos (el día completo).
  turno public.turno_quirurgico,
  -- 'cerrada': día (o turno) sin quirófano en esa sala.
  asignacion public.asignacion_tramo not null check (asignacion in ('servicio', 'colegiada', 'cerrada')),
  servicio_hospital_id uuid,
  motivo text check (motivo is null or length(btrim(motivo)) between 1 and 200),
  creada_por uuid references public.personal (id),
  anulada_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((asignacion = 'servicio') = (servicio_hospital_id is not null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id)
);
comment on table public.sala_excepciones is
  'Excepciones por fecha al reparto de una sala (0860): manda sobre la semana tipo. Nunca se borra (se anula).';
create unique index sala_excepciones_viva
  on public.sala_excepciones (unidad_id, sala_id, fecha, turno) nulls not distinct where anulada_en is null;
create index sala_excepciones_fecha on public.sala_excepciones (unidad_id, fecha) where anulada_en is null;

-- ── 4. Disparadores, RLS y auditoría ───────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['servicios_hospital', 'quirofano_unidad', 'quirofano_turnos', 'salas',
                           'sala_servicios_permitidos', 'sala_semana_tipo', 'sala_excepciones'] loop
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    -- Señal al tema quirofano:<unidad> (0851): una por transacción y clave.
    execute format('create trigger quirofano after insert or update on public.%I
                      for each row execute function app.quirofano_avisar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    -- L-U (§2.2): toda la unidad de Quirófano de la sesión. Nadie escribe directo.
    execute format('create policy %I on public.%I for select to authenticated
                      using (unidad_id = (select app.unidad_quirofano()))', t || '_leer', t);
    execute format('call auditoria.activar(%L)', 'public.' || t);
  end loop;
end $$;

-- Unidad, servicio y padre no cambian (la llave compuesta ya lo ata; esto da un mensaje claro).
create or replace function app.quirofano_fila_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  if (n -> 'unidad_id', n -> 'servicio_id', n -> 'sala_id', n -> 'creado_en')
     is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'sala_id', o -> 'creado_en') then
    raise exception 'La configuración del quirófano no cambia de hospital ni de sala' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.quirofano_fila_fija() from public, anon, authenticated, service_role;
do $$
declare
  t text;
begin
  foreach t in array array['servicios_hospital', 'quirofano_unidad', 'quirofano_turnos', 'salas',
                           'sala_servicios_permitidos', 'sala_semana_tipo', 'sala_excepciones'] loop
    execute format('create trigger fija before update on public.%I for each row execute function app.quirofano_fila_fija()', t);
  end loop;
end $$;

-- ── 5. Lo de fábrica ───────────────────────────────────────────────────────────
-- Catálogo de la maqueta (quirofano-colegiada.html, constante FAB): 15 que operan y 12 de apoyo, en
-- ese orden. `claves`: cómo se llama ese servicio en Argus (para ligarlo a su servicio de la
-- plataforma al estrenar); se comparan sin acentos ni mayúsculas, como palabra completa.
create or replace function app.servicios_hospital_de_fabrica()
returns table (orden smallint, abreviatura text, nombre text, opera boolean, claves text[])
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select o::smallint, a, n, p, c
    from (values
      (1, 'ORT', 'Traumatología y Ortopedia', true, array['traumatologia y ortopedia', 'ortopedia y traumatologia', 'ortopedia', 'traumatologia']),
      (2, 'CG', 'Cirugía general', true, array['cirugia general']),
      (3, 'GIN', 'Ginecología y obstetricia', true, array['ginecologia y obstetricia', 'ginecologia', 'ginecoobstetricia']),
      (4, 'URO', 'Urología', true, array['urologia']),
      (5, 'OFT', 'Oftalmología', true, array['oftalmologia']),
      (6, 'ORL', 'Otorrinolaringología', true, array['otorrinolaringologia', 'otorrino']),
      (7, 'ANG', 'Angiología', true, array['angiologia', 'cirugia vascular']),
      (8, 'NCX', 'Neurocirugía', true, array['neurocirugia']),
      (9, 'CPR', 'Cirugía plástica', true, array['cirugia plastica', 'cirugia plastica y reconstructiva']),
      (10, 'CPED', 'Cirugía pediátrica', true, array['cirugia pediatrica']),
      (11, 'MAX', 'Cirugía maxilofacial', true, array['cirugia maxilofacial', 'maxilofacial']),
      (12, 'ONC', 'Oncología quirúrgica', true, array['oncologia quirurgica', 'cirugia oncologica']),
      (13, 'CPX', 'Coloproctología', true, array['coloproctologia']),
      (14, 'CTX', 'Cirugía cardiotorácica', true, array['cirugia cardiotoracica', 'cardiotorax']),
      (15, 'END', 'Endoscopia', true, array['endoscopia']),
      (16, 'ANE', 'Anestesiología', false, array['anestesiologia']),
      (17, 'ENF', 'Enfermería quirúrgica', false, array['enfermeria quirurgica']),
      (18, 'CEYE', 'CEyE', false, array['ceye']),
      (19, 'BS', 'Banco de sangre', false, array['banco de sangre']),
      (20, 'ALM', 'Almacén', false, array['almacen']),
      (21, 'UTI', 'Terapia intensiva', false, array['terapia intensiva']),
      (22, 'LAB', 'Laboratorio', false, array['laboratorio']),
      (23, 'IMG', 'Imagenología', false, array['imagenologia']),
      (24, 'TS', 'Trabajo social', false, array['trabajo social']),
      (25, 'ADM', 'Admisión', false, array['admision']),
      (26, 'FAR', 'Farmacia', false, array['farmacia']),
      (27, 'CYB', 'Conservación y biomédica', false, array['conservacion y biomedica'])
    ) f (o, a, n, p, c)
$$;
revoke all on function app.servicios_hospital_de_fabrica() from public, anon, authenticated, service_role;

-- Turnos de fábrica (Ángel, 9 y 10-dic; fin del nocturno a las 07:00 por decisión del 11-dic).
create or replace function app.turnos_quirofano_de_fabrica()
returns table (turno public.turno_quirurgico, inicio time, fin time)
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  values ('matutino'::public.turno_quirurgico, '08:00'::time, '14:00'::time),
         ('vespertino', '14:00', '20:30'),
         ('nocturno', '20:30', '07:00')
$$;
revoke all on function app.turnos_quirofano_de_fabrica() from public, anon, authenticated, service_role;

-- Texto comparable: sin acentos, minúsculas, solo letras y espacios sencillos.
create or replace function app.texto_comparable(p text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(regexp_replace(lower(app.sin_acentos(coalesce(p, ''))), '[^a-z ]', ' ', 'g'),
                              '\s+', ' ', 'g'))
$$;
revoke all on function app.texto_comparable(text) from public, anon, authenticated, service_role;

-- Una abreviatura libre en la unidad para un nombre (2 a 4 letras): iniciales de las palabras con
-- significado, luego las primeras letras de la primera palabra y, al final, combinaciones. Interna.
create or replace function app.abreviatura_libre(p_unidad uuid, p_nombre text) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_palabras text[] := array(select w from unnest(string_to_array(upper(app.texto_comparable(p_nombre)), ' ')) w
                              where w <> '' and w not in ('DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'E'));
  v_primera text := coalesce(v_palabras[1], 'SERVICIO');
  v_candidatos text[] := '{}';
  v text;
  a int;
  b int;
begin
  if cardinality(v_palabras) >= 2 then
    v_candidatos := v_candidatos || left(array_to_string(array(select left(w, 1) from unnest(v_palabras) w), ''), 4);
  end if;
  v_candidatos := v_candidatos || left(v_primera, 3) || left(v_primera, 2) || left(v_primera, 4);
  foreach v in array v_candidatos loop
    if v ~ '^[A-Z]{2,4}$' and not exists (select from public.servicios_hospital s
                                           where s.unidad_id = p_unidad and s.quitado_en is null
                                             and s.abreviatura = v) then
      return v;
    end if;
  end loop;
  for a in 65..90 loop
    for b in 65..90 loop
      v := left(v_primera, 1) || chr(a) || chr(b);
      if not exists (select from public.servicios_hospital s
                      where s.unidad_id = p_unidad and s.quitado_en is null and s.abreviatura = v) then
        return v;
      end if;
    end loop;
  end loop;
  raise exception 'No hay abreviatura libre' using errcode = 'P0001';
end $$;
revoke all on function app.abreviatura_libre(uuid, text) from public, anon, authenticated, service_role;

-- El color menos usado entre los servicios vivos que operan (empate: el de menor número). Espejo:
-- colorLibre de src/lib/dominio/quirofano/colores.ts. Interna.
create or replace function app.color_libre(p_unidad uuid) returns smallint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c::smallint
    from generate_series(0, 11) c
   order by (select count(*) from public.servicios_hospital s
              where s.unidad_id = p_unidad and s.quitado_en is null and s.opera and s.color = c), c
   limit 1
$$;
revoke all on function app.color_libre(uuid) from public, anon, authenticated, service_role;

-- Liga cada servicio de Argus activo de la unidad a su renglón del catálogo (el de fábrica que se
-- llama igual, o uno nuevo con su nombre). Idempotente: los ya ligados no se tocan. Interna: la
-- llaman las funciones de configuración con la unidad y el anfitrión de la sesión.
create or replace function app.quirofano_ligar_servicios(p_unidad uuid, p_anfitrion uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  v_destino uuid;
  v_texto text;
begin
  for s in select sv.id, sv.nombre, sv.clave from public.servicios sv
            where sv.unidad_id = p_unidad and sv.activo
              and not exists (select from public.servicios_hospital h
                               where h.unidad_id = p_unidad and h.servicio_argus_id = sv.id)
            order by sv.id = p_anfitrion desc, sv.creado_en, sv.id loop
    v_texto := app.texto_comparable(s.nombre) || ' ' || app.texto_comparable(replace(s.clave, '-', ' '));
    -- El de fábrica que se llama así, aún sin servicio de Argus.
    select h.id into v_destino
      from public.servicios_hospital h
      join app.servicios_hospital_de_fabrica() f on f.abreviatura = h.abreviatura and h.de_fabrica
     where h.unidad_id = p_unidad and h.servicio_argus_id is null and h.opera
       and exists (select from unnest(f.claves) k where v_texto ~ ('(^| )' || k || '( |$)'))
     order by f.orden
     limit 1;
    if v_destino is not null then
      update public.servicios_hospital set servicio_argus_id = s.id, quitado_en = null
       where id = v_destino and unidad_id = p_unidad;
    else
      insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera,
                                             servicio_argus_id, de_fabrica, orden)
      values (p_unidad, p_anfitrion, left(btrim(s.nombre), 80), app.abreviatura_libre(p_unidad, s.nombre),
              app.color_libre(p_unidad), true, s.id, false,
              coalesce((select max(h.orden) from public.servicios_hospital h where h.unidad_id = p_unidad), 0) + 1);
    end if;
  end loop;
end $$;
revoke all on function app.quirofano_ligar_servicios(uuid, uuid) from public, anon, authenticated, service_role;

-- Siembra lo de fábrica de una unidad la primera vez (catálogo marcado, preparación 45 y los tres
-- turnos) y liga los servicios de Argus. Idempotente. Interna.
create or replace function app.quirofano_sembrar(p_unidad uuid, p_anfitrion uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_unidad is null or p_anfitrion is null then
    raise exception 'Sin quirófano en el hospital' using errcode = '42501';
  end if;
  if not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    perform pg_advisory_xact_lock(hashtextextended('quirofano_sembrar:' || p_unidad::text, 0));
  end if;
  if not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    insert into public.quirofano_unidad (unidad_id, servicio_id) values (p_unidad, p_anfitrion);
    insert into public.quirofano_turnos (unidad_id, servicio_id, turno, inicio, fin)
      select p_unidad, p_anfitrion, f.turno, f.inicio, f.fin from app.turnos_quirofano_de_fabrica() f;
    insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera,
                                           de_fabrica, orden)
      select p_unidad, p_anfitrion, f.nombre, f.abreviatura,
             ((row_number() over (partition by f.opera order by f.orden) - 1) % 12)::smallint,
             f.opera, true, f.orden
        from app.servicios_hospital_de_fabrica() f
       where not exists (select from public.servicios_hospital h
                          where h.unidad_id = p_unidad and h.quitado_en is null
                            and (h.abreviatura = f.abreviatura or lower(h.nombre) = lower(f.nombre)));
  end if;
  perform app.quirofano_ligar_servicios(p_unidad, p_anfitrion);
end $$;
revoke all on function app.quirofano_sembrar(uuid, uuid) from public, anon, authenticated, service_role;

-- ── 6. Contexto (firma reservada en el contrato de Q0) ─────────────────────────
-- El renglón del catálogo del servicio de Argus de la sesión (jefe, suplente, médico de base,
-- residente), en su unidad. Nulo para la colegiada, el moderador sin servicio y quien no tiene
-- Quirófano.
create or replace function app.servicio_hospital_propio() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select h.id
    from public.servicios_hospital h
   where h.unidad_id = app.unidad_quirofano()
     and h.servicio_argus_id = app.servicio_id()
     and coalesce(app.ambito(), '') in ('jefe', 'personal')
     and h.quitado_en is null
$$;
revoke all on function app.servicio_hospital_propio() from public, anon, authenticated, service_role;
grant execute on function app.servicio_hospital_propio() to authenticated;
