-- 0990 · Quirófano, etapa 4 (Q4C): el directorio de personas de la colegiada
-- (docs/propuestas/quirofano-plan-tecnico.md §1.6, §2.2, §2.3 y §7.5; especificación
-- docs/especificacion/quirofano-colegiada.md §2 y §6.6 «Personas»; origen §3, §12 y §15).
--
-- 1. public.colegiada_personas: la ficha de cada persona de la colegiada para Quirófano, encima de
--    Acceso (que la crea con app.fn_alta_colegiada_en_bloque y le da nombre y PIN). Su `id` es la
--    `referencia` que se le pasa a Acceso. Lleva lo que Acceso no sabe: cargo, servicio DEL
--    HOSPITAL (servicios_hospital), correo, usuario de Telegram y por dónde recibe el enlace
--    público. También los moderadores (jefe dueño de fábrica y los nombrados) tienen ficha: su
--    cuenta y su nombre siguen siendo de Acceso. El teléfono vive en Acceso
--    (privado.telefonos_personal), no aquí.
-- 2. app.colegiada_servicio_de_persona (stub de 0970) y app.personas_de_servicio_hospital (0861):
--    misma firma, ya leyendo el directorio. Con eso el médico de la colegiada carga lo de SU
--    servicio del hospital (app.estado_colegiada → permisos).
-- 3. Buscadores CIE abiertos a la gente de la colegiada (sesión de ámbito 'colegiada') y al
--    moderador sin jefatura: una política MÁS en cat_diagnosticos y cat_cie9 (las de Piso no se
--    tocan) y app.buscar_cie9 admite al moderador.
--
-- Varias unidades: unidad_id y servicio_id (el anfitrión) obligatorios con llave compuesta a
-- servicios; servicio del hospital y persona con llave compuesta a sus padres; RLS activa y
-- forzada SIN política de lectura (todo por funciones: la colegiada no tiene app.servicio_id());
-- nadie escribe directo; nada se borra (baja_en).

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
  correo text check (correo is null or (correo ~ '^[^@\s]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$'
                                        and length(correo) <= 254)),
  -- «@usuario» de Telegram (lo que muestra el directorio). El envío lo hace la sesión de
  -- Telegram por el vínculo de la persona (public.telegram_vinculos), no por este texto.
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
  if (new.id, new.unidad_id, new.servicio_id, new.personal_id, new.creado_en)
     is distinct from (old.id, old.unidad_id, old.servicio_id, old.personal_id, old.creado_en) then
    raise exception 'La ficha de la colegiada no cambia de persona ni de hospital' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.colegiada_persona_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.colegiada_personas
  for each row execute function app.colegiada_persona_fija();
create trigger tocar before update on public.colegiada_personas
  for each row execute function app.tocar_fila();
alter table public.colegiada_personas enable row level security;
alter table public.colegiada_personas force row level security;
revoke all on public.colegiada_personas from public, anon, authenticated, service_role;
-- Correo y Telegram no van en claro a la bitácora.
call auditoria.activar('public.colegiada_personas', '{correo,telegram_usuario}');

-- ── 2. Costuras con Q1 y Q4A (misma firma) ──────────────────────────────────────────────────────
-- El servicio del hospital de una persona de la colegiada (o de un moderador con ficha). Interna.
create or replace function app.colegiada_servicio_de_persona(p_unidad uuid, p_personal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.servicio_hospital_id
    from public.colegiada_personas p
    join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id
   where p.unidad_id = p_unidad and p.personal_id = p_personal and p.baja_en is null
     and h.quitado_en is null
$$;
revoke all on function app.colegiada_servicio_de_persona(uuid, uuid) from public, anon, authenticated, service_role;

-- Personas vigentes de la colegiada de ese servicio del hospital (no se quita un servicio con
-- gente). Interna.
create or replace function app.personas_de_servicio_hospital(p_unidad uuid, p_servicio_hospital uuid)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer from public.colegiada_personas p
   where p.unidad_id = p_unidad and p.servicio_hospital_id = p_servicio_hospital and p.baja_en is null
$$;
revoke all on function app.personas_de_servicio_hospital(uuid, uuid) from public, anon, authenticated, service_role;

-- ── 3. Buscadores CIE para la colegiada y el moderador ─────────────────────────────────────────
-- ¿La sesión es de la colegiada (ámbito 'colegiada') o de un moderador? Para los catálogos
-- globales (sin pacientes). Interna con grant: la usan las políticas.
create or replace function app.lee_catalogos_colegiada() returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.ambito() = 'colegiada', false) or coalesce(app.es_moderador(), false)
$$;
revoke all on function app.lee_catalogos_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.lee_catalogos_colegiada() to authenticated;

create policy diagnosticos_leer_colegiada on public.cat_diagnosticos for select to authenticated
  using ((select app.lee_catalogos_colegiada()));
create policy cie9_leer_colegiada on public.cat_cie9 for select to authenticated
  using ((select app.lee_catalogos_colegiada()));

-- Parte de 0880: igual, y también el moderador sin jefatura (ámbito nulo) busca en el catálogo
-- global (sin servicio de la sesión no hay «del servicio»).
create or replace function app.buscar_cie9(texto text, limite integer default 8)
returns table (codigo text, descripcion text, procedimiento_id uuid, del_servicio boolean,
               relevancia real)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ambito text := app.ambito();
  q text := app.normalizar_busqueda(left(texto, 200));
  tsq tsquery := app.tsquery_prefijos(q);
  v_codigo text := case when trim(coalesce(texto, '')) ~ '^[0-9]{2}' then
                     app.normalizar_cie9(split_part(trim(texto), ' ', 1)) end;
  v_limite integer := greatest(1, least(coalesce(limite, 8), 50));
begin
  if q = '' or not (coalesce(v_ambito in ('jefe', 'personal', 'quirofano', 'colegiada'), false)
                    or coalesce(app.es_moderador(), false)) then
    return;
  end if;
  return query
    with propios as (
      select p.cie9mc as codigo, p.nombre as descripcion, p.id as procedimiento_id, true as del_servicio,
             (case when v_codigo is not null and p.cie9mc like v_codigo || '%' then 2
              else strict_word_similarity(q, p.busqueda_texto)
                 + case when p.busqueda @@ tsq then 0.5 else 0 end
                 + 0.2 * similarity(q, lower(app.sin_acentos(p.nombre))) end)::real as relevancia,
             p.busqueda @@ tsq as completas, true as valido
        from public.cat_procedimientos p
       where p.servicio_id = v_servicio and p.activo and p.cie9mc is not null
         and p.id in (
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and c.busqueda @@ tsq
               union
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and q <% c.busqueda_texto
               union
               select c.id from public.cat_procedimientos c
                where c.servicio_id = v_servicio and c.activo and v_codigo is not null
                  and c.cie9mc like v_codigo || '%')
       ),
    globales as (
      select g.codigo, g.descripcion, null::uuid as procedimiento_id, false as del_servicio,
             (case when v_codigo is not null and g.codigo like v_codigo || '%' then 2
              else strict_word_similarity(q, g.busqueda_texto)
                 + case when g.busqueda @@ tsq then 0.5 else 0 end
                 + 0.2 * similarity(q, lower(app.sin_acentos(g.descripcion))) end)::real as relevancia,
             g.busqueda @@ tsq as completas, g.valido
        from public.cat_cie9 g
       where g.codigo in (
               select c.codigo from public.cat_cie9 c where c.valido and c.busqueda @@ tsq
               union
               select c.codigo from public.cat_cie9 c where c.valido and q <% c.busqueda_texto
               union
               select c.codigo from public.cat_cie9 c
                where v_codigo is not null and c.codigo like v_codigo || '%'))
    select t.codigo, t.descripcion, t.procedimiento_id, t.del_servicio, t.relevancia
      from (select * from propios union all select * from globales) t
     order by t.del_servicio desc,
              (v_codigo is not null and t.codigo like v_codigo || '%') desc,
              t.valido desc, t.completas desc, t.relevancia desc, t.codigo, t.descripcion
     limit v_limite;
end $$;
revoke all on function app.buscar_cie9(text, integer) from public, anon;
grant execute on function app.buscar_cie9(text, integer) to authenticated;
