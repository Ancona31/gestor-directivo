-- 0990 · Quirófano, etapa 4 (E4C): el directorio de personas de la colegiada
-- (docs/propuestas/quirofano-plan-tecnico.md §1.6, §2.2, §2.3 y §7.5; especificación
-- docs/especificacion/quirofano-colegiada.md §2 y §6.6 «Personas»; origen §3, §12 y §15).
--
-- 1. public.colegiada_personas: la ficha de cada persona de la colegiada para Quirófano, encima de
--    Acceso (que la crea con app.fn_alta_colegiada_en_bloque y le da nombre y PIN). Su `id` es la
--    `referencia` que se le pasa a Acceso. Lleva lo que Acceso no sabe: cargo, servicio DEL
--    HOSPITAL (servicios_hospital), correo, usuario de Telegram y por dónde recibe el enlace
--    público. También los moderadores (jefe dueño de fábrica y los nombrados) pueden tener ficha:
--    su cuenta y su nombre siguen siendo de Acceso. El teléfono vive en Acceso
--    (privado.telefonos_personal), no aquí.
-- 2. app.colegiada_servicio_de_persona (stub de 0981) y app.personas_de_servicio_hospital (0861):
--    misma firma, ya leyendo el directorio. Con eso el médico de la colegiada carga lo de SU
--    servicio del hospital (app.estado_colegiada → permisos). Quien se dio de alta en la pantalla
--    de Acceso y aún no tiene ficha: su «servicio de origen» de Acceso, si coincide con un servicio
--    vivo del hospital.
--
-- Varias unidades: unidad_id y servicio_id (el anfitrión) obligatorios con llave compuesta a
-- servicios; servicio del hospital y persona con llave compuesta a sus padres; RLS activa y
-- forzada; lectura directa solo del moderador de la unidad (como cirugias_otros_servicios, 0900);
-- los demás, por funciones; nadie escribe directo; nada se borra (baja_en).

-- ── 1. La tabla ────────────────────────────────────────────────────────────────────────────────
create table public.colegiada_personas (
  -- La `referencia` del alta en bloque de Acceso (idempotencia por anfitrión y referencia).
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión de la colegiada de la unidad.
  servicio_id uuid not null,
  personal_id uuid not null,
  -- Servicio de la fila de personal: el anfitrión (colegiada y moderador sin cuenta en otro
  -- servicio) o el servicio de Argus del moderador nombrado, de la misma unidad.
  personal_servicio_id uuid not null,
  cargo text check (cargo is null or (length(cargo) between 1 and 120 and cargo = btrim(cargo))),
  servicio_hospital_id uuid not null,
  correo text check (correo is null or (correo ~ '^[^@\s]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$'
                                        and length(correo) <= 254)),
  -- «@usuario» de Telegram (lo que muestra el directorio). El envío lo hará la sesión de Telegram
  -- por el vínculo de la persona (public.telegram_vinculos), no por este texto.
  telegram_usuario text check (telegram_usuario is null or telegram_usuario ~ '^@[A-Za-z0-9_]{5,32}$'),
  envio_enlace text not null default 'ninguno'
    check (envio_enlace in ('correo', 'telegram', 'ambos', 'ninguno')),
  baja_en timestamptz,
  baja_por uuid references public.personal (id),
  creado_por uuid references public.personal (id),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, personal_servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  unique (id, unidad_id),
  unique (unidad_id, personal_id),
  check (baja_por is null or baja_en is not null)
);
comment on table public.colegiada_personas is
  'Directorio de la colegiada (Quirófano, 0990): cargo, servicio del hospital, correo, Telegram y envío del enlace público de cada persona. Su id es la referencia del alta en bloque de Acceso. Nunca se borra (baja_en).';
create index colegiada_personas_servicio_hospital on public.colegiada_personas (unidad_id, servicio_hospital_id)
  where baja_en is null;

-- La unidad, el anfitrión, la persona y su id no cambian.
create or replace function app.colegiada_persona_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'La ficha de la colegiada no se borra: se da de baja' using errcode = 'P0001';
  end if;
  if (new.id, new.unidad_id, new.servicio_id, new.personal_id, new.creado_en)
     is distinct from (old.id, old.unidad_id, old.servicio_id, old.personal_id, old.creado_en) then
    raise exception 'La ficha de la colegiada no cambia de persona ni de hospital' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.colegiada_persona_fija() from public, anon, authenticated, service_role;
create trigger fija before update or delete on public.colegiada_personas
  for each row execute function app.colegiada_persona_fija();
create trigger tocar before update on public.colegiada_personas
  for each row execute function app.tocar_fila();
alter table public.colegiada_personas enable row level security;
alter table public.colegiada_personas force row level security;
revoke all on public.colegiada_personas from public, anon, authenticated, service_role;
grant select on public.colegiada_personas to authenticated;
-- Lectura directa solo del moderador de la unidad; los demás, por funciones.
create policy colegiada_personas_leer on public.colegiada_personas for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()) and coalesce((select app.es_moderador()), false));
-- Correo y Telegram no van en claro a la bitácora.
call auditoria.activar('public.colegiada_personas', '{correo,telegram_usuario}');

-- ── 2. Costuras con Q1 y Q4A (misma firma) ──────────────────────────────────────────────────────
-- Un servicio vivo del hospital por lo que se escribió («Ginecología y obstetricia», «gin»): su
-- nombre sin acentos ni mayúsculas o su abreviatura. Nulo si no hay. Interna.
create or replace function app.colegiada_servicio_por_texto(p_unidad uuid, p_texto text) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = p_unidad and h.quitado_en is null and coalesce(btrim(p_texto), '') <> ''
     and (app.texto_comparable(h.nombre) = app.texto_comparable(p_texto)
          or h.abreviatura = upper(btrim(p_texto)))
   order by (app.texto_comparable(h.nombre) = app.texto_comparable(p_texto)) desc, h.orden, h.id
   limit 1
$$;
revoke all on function app.colegiada_servicio_por_texto(uuid, text) from public, anon, authenticated, service_role;

-- El servicio del hospital de una persona de la colegiada (o de un moderador con ficha): el de su
-- ficha; sin ficha, el de Acceso («servicio de origen») si coincide con un servicio vivo del
-- hospital. Interna.
create or replace function app.colegiada_servicio_de_persona(p_unidad uuid, p_personal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select p.servicio_hospital_id
       from public.colegiada_personas p
       join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id
      where p.unidad_id = p_unidad and p.personal_id = p_personal and p.baja_en is null
        and h.quitado_en is null),
    (select app.colegiada_servicio_por_texto(p_unidad, c.servicio_origen_nombre)
       from public.colegiada_miembros c
      where c.unidad_id = p_unidad and c.personal_id = p_personal
        and c.servicio_id = app.anfitrion_de(p_unidad)
        and not exists (select from public.colegiada_personas f
                         where f.unidad_id = p_unidad and f.personal_id = p_personal)))
$$;
revoke all on function app.colegiada_servicio_de_persona(uuid, uuid) from public, anon, authenticated, service_role;

-- Personas vigentes del directorio de ese servicio del hospital (no se quita un servicio con
-- gente). Interna.
create or replace function app.personas_de_servicio_hospital(p_unidad uuid, p_servicio_hospital uuid)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer
    from public.colegiada_personas p
    join public.personal x on x.id = p.personal_id and x.servicio_id = p.personal_servicio_id
   where p.unidad_id = p_unidad and p.servicio_hospital_id = p_servicio_hospital and p.baja_en is null
     and x.activo
$$;
revoke all on function app.personas_de_servicio_hospital(uuid, uuid) from public, anon, authenticated, service_role;
