-- 0850 · Quirófano, etapa 0: el contrato del que dependen los demás paquetes
-- (docs/propuestas/quirofano-plan-tecnico.md §1.1, §1.2, §1.4 «solicitudes_material», §2.1, §7.1).
--
-- 1. Enums nuevos de §1.1 (turnos, tramos, salas, programación, herida, material, ciclo).
-- 2. Cambios aditivos a lo existente (§1.2): columnas nuevas de public.cirugias, todas nulas
--    (Piso no las usa ni las ve cambiar), `unique (id, servicio_id)` para las llaves compuestas de las
--    tablas nuevas; servicio y unidad en privado.tokens_recurso (nulos en lo viejo, obligatorios por
--    check en los `cierre_cirugia` nuevos).
-- 3. Zona y «hoy» de una UNIDAD (Quirófano es de la unidad, no del servicio): internas, reciben la
--    unidad que ya tomó de la sesión la función que las llama.
-- 4. Funciones de contexto (§2.1): la unidad de Quirófano de la sesión (nula para proveedor, kiosko,
--    pantalla y sin sesión), el servicio anfitrión, quién configura y «tomar» una cirugía.
--    `app.servicio_hospital_propio()` y `app.programar_tomar()` no se crean aquí: dependen de tablas
--    de Q1 (`servicios_hospital`) y Q2A (`programaciones_quirofano`); cada uno las crea con la firma
--    del contrato (docs/estado/reportes/q0-contrato.md).
-- 5. public.solicitudes_material (§1.4, etapa 0; la etapa 5 la amplía): lectura del propio
--    servicio; nadie escribe directo (todo por funciones de los paquetes que siguen).
--
-- Varias unidades: la tabla nueva lleva unidad y servicio obligatorios con llave compuesta; su
-- política filtra por el servicio de la sesión; sus únicos incluyen el servicio. Ninguna función
-- recibe unidad ni servicio del cliente: las que los reciben son internas (sin grant). Sin zona
-- horaria fija: la de la unidad (`unidades.zona_horaria`).

-- ── 1. Enums ───────────────────────────────────────────────────────────────────
create type public.turno_quirurgico as enum ('matutino', 'vespertino', 'nocturno');
-- 'cerrada' solo en excepciones de un tramo (Q1 lo impone en sala_semana_tipo).
create type public.asignacion_tramo as enum ('servicio', 'colegiada', 'sin_turno', 'cerrada');
create type public.admite_sala as enum ('todos', 'lista');
create type public.estado_programacion as enum ('propuesta', 'programada');
create type public.fin_programacion as enum ('desprogramada', 'suspendida', 'cancelada', 'anulada');
create type public.tipo_herida as enum ('limpia', 'limpia_contaminada', 'contaminada', 'sucia_infectada');
create type public.estado_material as enum ('solicitado', 'confirmado', 'sin_existencia');
create type public.origen_material as enum ('piso', 'externa', 'colegiada', 'urgencia');
-- Etapa 4: no se guarda, se deriva al leer (como app.estado_vigente).
create type public.fase_ciclo as enum ('por_abrir', 'carga', 'en_sesion', 'congelada', 'cerrada', 'pausada');

-- ── 2. Cambios a lo existente ──────────────────────────────────────────────────
-- Cirugías: lo que Quirófano captura al programar y al cerrar. Todo nulo: ninguna fila de Piso cambia.
alter table public.cirugias
  add column cirujano_id uuid,
  -- La llave a cat_cie9 (codigo) la agrega Q2C; el formato ya es el canónico (79.35, 00.A1).
  add column procedimiento_planeado_cie9 text
    check (procedimiento_planeado_cie9 ~ '^[0-9]{2}(\.[0-9A-Z]{1,2})?$'),
  add column procedimiento_realizado_cie9 text
    check (procedimiento_realizado_cie9 ~ '^[0-9]{2}(\.[0-9A-Z]{1,2})?$'),
  add column sangre_paquetes smallint check (sangre_paquetes between 1 and 10),
  add column sangre_tipo text
    check (sangre_tipo in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar')),
  -- Consecutivo por servicio: código de barras y hoja quirúrgica.
  add column folio integer check (folio > 0),
  add column herida public.tipo_herida,
  add column complicaciones boolean,
  add column complicaciones_texto text check (length(complicaciones_texto) <= 300),
  add column cerrada_via text check (cerrada_via in ('qr', 'mano')),
  add constraint cirugias_cirujano_del_servicio
    foreign key (cirujano_id, servicio_id) references public.personal (id, servicio_id),
  add constraint cirugias_sangre_con_tipo check (sangre_paquetes is null or sangre_tipo is not null),
  add constraint cirugias_folio_unico unique (servicio_id, folio),
  -- Para las llaves compuestas de las tablas de Quirófano (cirugía + servicio).
  add constraint cirugias_id_servicio_unico unique (id, servicio_id);
create index cirugias_cirujano on public.cirugias (servicio_id, cirujano_id) where cirujano_id is not null;

-- Tokens de recurso (QR de la hoja quirúrgica): la búsqueda por token filtra por servicio.
alter table privado.tokens_recurso
  add column servicio_id uuid,
  add column unidad_id uuid,
  add constraint tokens_recurso_servicio_de_la_unidad
    foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  add constraint tokens_recurso_servicio_y_unidad_juntos check ((servicio_id is null) = (unidad_id is null)),
  -- Lo viejo puede no tenerlos; todo `cierre_cirugia` nuevo (o que se toque) los lleva.
  add constraint tokens_recurso_cierre_con_servicio
    check (tipo <> 'cierre_cirugia' or servicio_id is not null) not valid;
do $$
begin
  -- Nada crea tokens todavía: si no hay viejos sin servicio, la regla vale para todos.
  if not exists (select from privado.tokens_recurso where tipo = 'cierre_cirugia' and servicio_id is null) then
    alter table privado.tokens_recurso validate constraint tokens_recurso_cierre_con_servicio;
  end if;
end $$;
create index tokens_recurso_servicio on privado.tokens_recurso (servicio_id, tipo, recurso_id)
  where servicio_id is not null;

-- ── 3. Zona y «hoy» de la unidad ───────────────────────────────────────────────
-- Internas (como app.hoy_del_servicio, 0800): las llaman funciones security definer con la unidad
-- que ya tomaron de la sesión, del enlace o de la fila que procesan; nunca del cliente.
create or replace function app.zona_horaria_unidad(p_unidad uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select u.zona_horaria from public.unidades u where u.id = p_unidad),
                  app.zona_horaria_de_fabrica())
$$;
revoke all on function app.zona_horaria_unidad(uuid) from public, anon, authenticated, service_role;

create or replace function app.hoy_de_la_unidad(p_unidad uuid) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.fecha_local(now(), app.zona_horaria_unidad(p_unidad))
$$;
revoke all on function app.hoy_de_la_unidad(uuid) from public, anon, authenticated, service_role;

-- ── 4. Contexto de Quirófano ───────────────────────────────────────────────────
-- La unidad cuyo Quirófano ve la sesión:
--  · jefe, suplente (cuenta), médico de base y residente (su dispositivo o la computadora del
--    piso): la unidad de su servicio (app.unidad_id()).
--  · la colegiada (su sesión) y el moderador (su cuenta, sea o no jefe): la unidad de Acceso, solo
--    si tienen servicio anfitrión (app.servicio_colegiada()).
--  · proveedor, kiosko, pantalla, el dispositivo compartido del quirófano y sin sesión: nula.
-- Sin parámetros: la unidad nunca viene del cliente. Envolvente de la guarda 19: llama a
-- app.unidad_id().
create or replace function app.unidad_quirofano() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ambito text := app.ambito();
begin
  if v_ambito in ('jefe', 'personal') then
    return app.unidad_id();
  end if;
  if v_ambito is not null and v_ambito <> 'colegiada' then
    -- Proveedor, kiosko, pantalla y el compartido del quirófano.
    return null;
  end if;
  if app.servicio_colegiada() is not null then
    return app.unidad_de_acceso();
  end if;
  return null;
end $$;
revoke all on function app.unidad_quirofano() from public, anon, authenticated, service_role;
grant execute on function app.unidad_quirofano() to authenticated;

-- El servicio anfitrión del Quirófano de la unidad de la sesión (el de la colegiada), o nulo.
create or replace function app.anfitrion_quirofano() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.anfitrion_de(app.unidad_quirofano())
$$;
revoke all on function app.anfitrion_quirofano() from public, anon, authenticated, service_role;
grant execute on function app.anfitrion_quirofano() to authenticated;

-- Quién configura salas, turnos, servicios del hospital y festivos: un moderador, o el jefe (titular
-- o suplente) del servicio anfitrión. Sin anfitrión todavía: nadie (Q1 estrena el anfitrión desde la
-- configuración con la lógica de app.fn_estrenar_colegiada).
create or replace function app.puede_configurar_quirofano() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    return false;
  end if;
  if app.es_moderador() then
    return true;
  end if;
  return coalesce(app.es_jefe() and app.servicio_id() = app.anfitrion_de(v_unidad), false);
end $$;
revoke all on function app.puede_configurar_quirofano() from public, anon, authenticated, service_role;
grant execute on function app.puede_configurar_quirofano() to authenticated;

-- Toma una cirugía para escribirla (como app.censo_tomar_estancia): de la unidad de la sesión y de
-- su servicio (el moderador, de cualquier servicio de su unidad), bloqueada para la transacción y,
-- con versión, sin que haya cambiado. Interna: la llaman las funciones de Quirófano que ya
-- comprobaron quién llama.
create or replace function app.cirugia_tomar(p_cirugia uuid, p_version integer default null)
returns public.cirugias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
  v_moderador boolean := coalesce(app.es_moderador(), false);
  c public.cirugias;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.unidad_id = v_unidad
     and (x.servicio_id = v_servicio or v_moderador)
     for update;
  if not found then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and c.version <> p_version then
    raise exception 'La cirugía cambió mientras la editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  return c;
end $$;
revoke all on function app.cirugia_tomar(uuid, integer) from public, anon, authenticated, service_role;

-- ── 5. Solicitudes de material ─────────────────────────────────────────────────
-- Punto de enganche desde la etapa 0. Piso sigue diciendo «solicitado» con
-- app.material_solicitado_de (0642) al leer; la fila nace cuando el jefe marca «Confirmado» o al
-- programar (copia el estado). La etapa 5 le agrega opciones y respuestas del proveedor.
create table public.solicitudes_material (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  origen public.origen_material not null,
  cirugia_id uuid,
  -- Piso antes de que exista la cirugía.
  estancia_id uuid,
  -- El pendiente «material_osteosintesis» de Piso que la originó.
  pendiente_id uuid,
  -- Cirugía de otro servicio del hospital (la llave la agrega Q2A con cirugias_otros_servicios).
  cirugia_otro_id uuid,
  -- «DHS», «Material a medida» o el texto del vale de Piso.
  nombre text not null check (length(btrim(nombre)) between 1 and 200),
  estado public.estado_material not null default 'solicitado',
  -- Quien pide o confirma puede no ser del servicio (colegiada, moderador, proveedor): la función
  -- que escribe comprueba que sea de la misma unidad.
  solicitada_por uuid references public.personal (id),
  solicitada_en timestamptz not null default now(),
  confirmada_por uuid references public.personal (id),
  confirmada_en timestamptz,
  confirmada_via text check (confirmada_via in ('jefe', 'proveedor', 'compromiso')),
  opcion_confirmada smallint check (opcion_confirmada between 1 and 3),
  anulada_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  -- Las hijas (opciones, etapa 5) se atan a la solicitud y su servicio.
  unique (id, servicio_id),
  check (num_nonnulls(cirugia_id, estancia_id, cirugia_otro_id) >= 1),
  check (estado <> 'confirmado' or confirmada_en is not null),
  check ((confirmada_en is null) = (confirmada_via is null))
);
comment on table public.solicitudes_material is
  'Material de osteosíntesis pedido para una cirugía (Quirófano, 0850): estado y nombre. Una viva por cirugía. Nadie la escribe directo; nunca se borra (se anula).';
-- Una solicitud viva por cirugía (y por cirugía de otro servicio), dentro del servicio.
create unique index solicitudes_material_cirugia on public.solicitudes_material (servicio_id, cirugia_id)
  where anulada_en is null;
create unique index solicitudes_material_cirugia_otro on public.solicitudes_material (servicio_id, cirugia_otro_id)
  where anulada_en is null;
create index solicitudes_material_estancia on public.solicitudes_material (servicio_id, estancia_id)
  where estancia_id is not null;
create index solicitudes_material_unidad on public.solicitudes_material (unidad_id, estado)
  where anulada_en is null;

create trigger tocar before update on public.solicitudes_material
  for each row execute function app.tocar_fila();
-- Servicio, unidad y a qué cirugía pertenece no cambian (la estancia se completa con la cirugía).
create or replace function app.solicitud_material_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.origen, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.origen, old.creado_en)
     or (old.cirugia_id is not null and new.cirugia_id is distinct from old.cirugia_id)
     or (old.cirugia_otro_id is not null and new.cirugia_otro_id is distinct from old.cirugia_otro_id) then
    raise exception 'La solicitud de material no cambia de servicio ni de cirugía' using errcode = 'P0001';
  end if;
  if old.anulada_en is not null then
    raise exception 'La solicitud de material ya se anuló' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.solicitud_material_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.solicitudes_material
  for each row execute function app.solicitud_material_fija();

alter table public.solicitudes_material enable row level security;
alter table public.solicitudes_material force row level security;
revoke all on public.solicitudes_material from public, anon, authenticated, service_role;
grant select on public.solicitudes_material to authenticated;
-- Lo propio del servicio (L-S del plan). El proveedor lee por función (etapa 5), nunca directo.
create policy solicitudes_material_leer on public.solicitudes_material for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.solicitudes_material', '{version}');
