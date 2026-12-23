-- 1003 · Acceso: registro con un enlace o un QR (primera entrega), las tablas.
-- Plan: docs/propuestas/acceso-registro-plan.md; maqueta aprobada el 17 dic 2026
-- (docs/especificacion/origen/maquetas/acceso-registro.html); decisiones de Ángel en
-- docs/especificacion/origen/acceso.md «Registro con un enlace o QR y bandeja de autorización».
--
-- Primera entrega: solo residentes y médicos de base del servicio (la colegiada va después,
-- coordinada con Quirófano). El enlace no caduca (decisión 4A): se apaga o se cambia a mano.
--
-- 1. privado.invitaciones_registro: el enlace (/r/<código>) de cada servicio. Código al azar de 12
--    símbolos (app.codigo_hospital_al_azar, 0822), único para siempre (nunca se reasigna: es lo que
--    lleva de la URL al servicio, como la dirección del hospital). Una vigente por servicio.
--    `recibe` es el interruptor «Recibir solicitudes». Nace sola con cada servicio, en la misma
--    transacción (disparador after insert on public.servicios), y nunca queda un servicio sin una
--    vigente (constraint trigger diferido, como codigo_hospital_siempre de 0822). Se siembra aquí
--    para los servicios que ya existen.
-- 2. privado.solicitudes_acceso: lo que manda quien abre el enlace. Su `id` será el de
--    public.personal al autorizar (el PIN se ata a la persona: hmacPin(pimienta, id, PIN)). El
--    servicio y la unidad salen SIEMPRE de la invitación, nunca del cliente. El PIN se guarda ya
--    con bcrypt (como privado.pines), con la versión de su pimienta, y no sirve para nada hasta
--    que Jefatura autoriza: no hay persona con ese id. `equipo` es el SHA-256 de la cookie del
--    teléfono (gd_equipo): una solicitud pendiente por teléfono y servicio.
-- 3. Tipos de evento de acceso nuevos.
--
-- Las dos tablas viven en privado, con RLS activo y forzado y sin privilegios para nadie: solo
-- las leen y escriben las funciones de 1004 (security definer), que filtran por el servicio de la
-- sesión (jefatura) o por el de la invitación (el formulario público, desde el servidor).

-- ── 3. Tipos de evento ─────────────────────────────────────────────────────────
do $$ begin
  perform app.agregar_tipos_evento_acceso(array[
    'invitacion_creada', 'invitacion_cambiada', 'invitacion_apagada', 'invitacion_encendida',
    'solicitud_recibida', 'solicitud_autorizada', 'solicitud_rechazada', 'solicitud_retirada',
    'solicitud_vencida']);
end $$;

-- ── 1. Invitaciones ────────────────────────────────────────────────────────────
create table privado.invitaciones_registro (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  -- Único en todo el sistema a propósito: el código de la URL tiene que llevar a un solo servicio
  -- (igual que privado.codigos_hospital). Nunca se reasigna ni se reusa.
  codigo text not null unique
    check (codigo ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$'),
  recibe boolean not null default true,
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now(),
  revocado_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint invitaciones_registro_id_servicio unique (id, servicio_id, unidad_id)
);
create unique index invitaciones_registro_vigente
  on privado.invitaciones_registro (servicio_id) where revocado_en is null;
alter table privado.invitaciones_registro enable row level security;
alter table privado.invitaciones_registro force row level security;
revoke all on privado.invitaciones_registro from public, anon, authenticated, service_role;

-- Interna: la invitación vigente de un servicio (la crea si no tiene). La llaman el disparador de
-- servicios, la siembra y app.fn_cambiar_invitacion (que antes revoca la vigente).
create or replace function app.crear_invitacion_registro(p_servicio uuid, p_por uuid default null)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_unidad uuid;
  v_codigo text;
  v_intento integer := 0;
begin
  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio;
  if v_unidad is null then
    raise exception 'Servicio requerido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitacion_registro:' || p_servicio::text, 0));
  select i.codigo into v_codigo from privado.invitaciones_registro i
   where i.servicio_id = p_servicio and i.revocado_en is null;
  if v_codigo is not null then
    return v_codigo;
  end if;
  loop
    v_intento := v_intento + 1;
    v_codigo := app.codigo_hospital_al_azar();
    begin
      insert into privado.invitaciones_registro (unidad_id, servicio_id, codigo, creado_por)
      values (v_unidad, p_servicio, v_codigo, p_por);
      return v_codigo;
    exception when unique_violation then
      if v_intento >= 10 then
        raise exception 'No se pudo crear el enlace de invitación' using errcode = 'P0001';
      end if;
    end;
  end loop;
end $$;
revoke all on function app.crear_invitacion_registro(uuid, uuid) from public, anon, authenticated, service_role;

-- Todo servicio nace con su enlace (nada que alguien tenga que acordarse de hacer).
create or replace function app.invitacion_de_servicio_nuevo()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.crear_invitacion_registro(new.id);
  return null;
end $$;
revoke all on function app.invitacion_de_servicio_nuevo() from public, anon, authenticated, service_role;
create trigger invitacion_registro_nueva
  after insert on public.servicios
  for each row execute function app.invitacion_de_servicio_nuevo();

-- Nunca sin enlace vigente: revocar y crear en la misma transacción (cambiar el enlace) pasa;
-- revocar el último y terminar así, no. Un servicio que ya no existe no cuenta.
create or replace function app.invitacion_registro_siempre()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select from public.servicios s where s.id = old.servicio_id)
     and not exists (select from privado.invitaciones_registro i
                      where i.servicio_id = old.servicio_id and i.revocado_en is null) then
    raise exception 'El servicio se quedaría sin enlace de invitación: crea otro en la misma operación'
      using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function app.invitacion_registro_siempre() from public, anon, authenticated, service_role;
create constraint trigger invitacion_registro_siempre
  after update or delete on privado.invitaciones_registro
  deferrable initially deferred
  for each row execute function app.invitacion_registro_siempre();

-- Siembra: cada servicio que ya existe, con su enlace.
do $$
declare
  s record;
begin
  for s in select x.id from public.servicios x order by x.id loop
    perform app.crear_invitacion_registro(s.id);
  end loop;
end $$;

-- ── 2. Solicitudes ─────────────────────────────────────────────────────────────
create table privado.solicitudes_acceso (
  -- Lo genera el servidor; al autorizar es el id de public.personal (el PIN ya está atado a él).
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  invitacion_id uuid not null,
  -- Nulos tras la limpieza de los 30 días (nunca se borra la fila).
  nombre text check (nombre is null or length(nombre) between 3 and 200),
  nombre_buscable text,
  categoria text not null check (categoria in ('residente', 'medico_base')),
  grado text check (grado in ('R1', 'R2', 'R3', 'R4')),
  rotante boolean not null default false,
  -- bcrypt del prehash del PIN (como privado.pines) y la versión de su pimienta. Nulo al no
  -- autorizar, al vencer, al retirarla y al autorizar (pasa a privado.pines).
  pin_hash text,
  pimienta_version smallint check (pimienta_version between 1 and 32767),
  -- SHA-256 de la cookie gd_equipo del teléfono que la mandó.
  equipo bytea check (equipo is null or octet_length(equipo) = 32),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'autorizada', 'rechazada', 'vencida', 'retirada')),
  creada_en timestamptz not null default now(),
  resuelta_en timestamptz,
  resuelta_por uuid references public.personal (id),
  personal_id uuid references public.personal (id),
  limpiada_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (invitacion_id, servicio_id, unidad_id)
    references privado.invitaciones_registro (id, servicio_id, unidad_id),
  -- Residente: su año (R1–R4) o «Rotante», uno de los dos. Médico de base: ninguno.
  constraint solicitudes_acceso_dato_extra check (
    (categoria = 'residente' and ((grado is not null) <> rotante))
    or (categoria = 'medico_base' and grado is null and not rotante)),
  constraint solicitudes_acceso_pendiente_completa check (
    estado <> 'pendiente' or (nombre is not null and equipo is not null)),
  constraint solicitudes_acceso_pin_version check (pin_hash is null or pimienta_version is not null),
  constraint solicitudes_acceso_resuelta check ((estado = 'pendiente') = (resuelta_en is null)),
  constraint solicitudes_acceso_autorizada check (estado <> 'autorizada' or personal_id is not null)
);
-- Un teléfono, una solicitud esperando por servicio.
create unique index solicitudes_acceso_una_por_equipo
  on privado.solicitudes_acceso (servicio_id, equipo) where estado = 'pendiente';
create index solicitudes_acceso_servicio
  on privado.solicitudes_acceso (servicio_id, estado, creada_en);
create index solicitudes_acceso_equipo
  on privado.solicitudes_acceso (equipo, creada_en desc) where equipo is not null;
alter table privado.solicitudes_acceso enable row level security;
alter table privado.solicitudes_acceso force row level security;
revoke all on privado.solicitudes_acceso from public, anon, authenticated, service_role;
