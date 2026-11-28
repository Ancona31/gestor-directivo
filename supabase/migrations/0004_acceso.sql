-- Acceso sin login: enlaces secretos por servicio, sesiones de dispositivo,
-- tokens de un solo recurso y freno de intentos.
-- El enlace no es la llave: el servidor lo canjea (service_role) por una sesión
-- anónima de Supabase registrada aquí; RLS se apoya en esa sesión (0005).

create type public.ambito_acceso as enum ('personal', 'quirofano', 'kiosko', 'pantalla');
create type privado.tipo_token_recurso as enum ('cierre_cirugia', 'confirmacion_proveedor');

-- Para que una sesión solo pueda declarar personal de su propio servicio (FK compuesta).
alter table public.personal add constraint personal_id_servicio_unico unique (id, servicio_id);

-- Enlace secreto por servicio y ámbito. Solo se guarda el SHA-256 del token.
create table privado.enlaces_acceso (
  id uuid primary key default gen_random_uuid(),
  servicio_id uuid not null references public.servicios (id),
  unidad_id uuid not null references public.unidades (id),
  ambito public.ambito_acceso not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  creado_en timestamptz not null default now(),
  revocado_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (id, servicio_id, unidad_id, ambito)
);

create unique index enlaces_acceso_vigente
  on privado.enlaces_acceso (servicio_id, ambito) where revocado_en is null;

-- Una fila por dispositivo que canjeó un enlace; id = auth.users.id de la sesión anónima.
create table public.sesiones_dispositivo (
  id uuid primary key references auth.users (id),
  servicio_id uuid not null references public.servicios (id),
  unidad_id uuid not null references public.unidades (id),
  ambito public.ambito_acceso not null,
  enlace_id uuid not null references privado.enlaces_acceso (id),
  personal_declarado_id uuid references public.personal (id),
  navegador text check (length(navegador) <= 512),
  ip inet,
  etiqueta text check (length(etiqueta) <= 80),
  creado_en timestamptz not null default now(),
  ultimo_uso_en timestamptz not null default now(),
  revocada_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  -- La sesión hereda servicio, unidad y ámbito de su enlace; no pueden divergir.
  foreign key (enlace_id, servicio_id, unidad_id, ambito)
    references privado.enlaces_acceso (id, servicio_id, unidad_id, ambito),
  foreign key (personal_declarado_id, servicio_id) references public.personal (id, servicio_id)
);

create index sesiones_dispositivo_vigentes
  on public.sesiones_dispositivo (servicio_id) where revocada_en is null;
create index sesiones_dispositivo_enlace
  on public.sesiones_dispositivo (enlace_id) where revocada_en is null;

alter table public.sesiones_dispositivo enable row level security;
alter table public.sesiones_dispositivo force row level security;

-- Una revocación es definitiva: no se puede deshacer ni cambiar su hora, y siempre
-- lleva la hora del servidor (nadie puede "revocar" con fecha futura).
-- Servicio, unidad, ámbito, enlace e id de una sesión no cambian nunca.
create or replace function app.revocacion_definitiva() returns trigger
language plpgsql as $$
begin
  if old.revocada_en is not null and new.revocada_en is distinct from old.revocada_en then
    raise exception 'Una sesión revocada no puede reactivarse' using errcode = 'P0001';
  end if;
  if old.revocada_en is null and new.revocada_en is not null then
    new.revocada_en := now();
  end if;
  if (new.id, new.servicio_id, new.unidad_id, new.ambito, new.enlace_id)
     is distinct from (old.id, old.servicio_id, old.unidad_id, old.ambito, old.enlace_id) then
    raise exception 'La identidad de una sesión no puede cambiar' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger revocacion_definitiva before update on public.sesiones_dispositivo
  for each row execute function app.revocacion_definitiva();

-- Revocar (o regenerar) un enlace revoca en cascada todas sus sesiones.
create or replace function app.revocar_sesiones_de_enlace() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.sesiones_dispositivo
     set revocada_en = now()
   where enlace_id = new.id and revocada_en is null;
  return null;
end $$;

create trigger revocar_sesiones after update of revocado_en on privado.enlaces_acceso
  for each row when (old.revocado_en is null and new.revocado_en is not null)
  execute function app.revocar_sesiones_de_enlace();

-- QR de cirugía y enlace de proveedor: un token por recurso, guardado como hash.
create table privado.tokens_recurso (
  id uuid primary key default gen_random_uuid(),
  tipo privado.tipo_token_recurso not null,
  recurso_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  creado_en timestamptz not null default now(),
  expira_en timestamptz,
  consumido_en timestamptz,
  intentos integer not null default 0 check (intentos >= 0)
);

create index tokens_recurso_recurso on privado.tokens_recurso (tipo, recurso_id);

-- Freno de fuerza bruta por ventana fija. La clave la arma quien llama
-- (p. ej. hash de IP + nombre de la función); nunca la IP en claro.
create table privado.limites_intentos (
  clave text not null check (length(clave) between 1 and 200),
  ventana timestamptz not null,
  conteo integer not null default 0 check (conteo >= 0),
  primary key (clave, ventana)
);

-- Defensa adicional: privado no se expone, pero tampoco se concede nada en sus tablas.
alter table privado.enlaces_acceso enable row level security;
alter table privado.tokens_recurso enable row level security;
alter table privado.limites_intentos enable row level security;
revoke all on all tables in schema privado from public, anon, authenticated;

-- Cuenta un intento en la ventana actual. Devuelve true si aún está dentro del máximo.
-- Debe llamarse en una sentencia propia ANTES de la operación protegida: si la operación
-- falla y aborta la transacción, un conteo hecho dentro de ella se perdería.
create or replace function app.registrar_intento(clave text, maximo integer, ventana interval)
returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  segundos double precision := extract(epoch from ventana);
  inicio timestamptz;
  total integer;
begin
  if segundos is null or segundos <= 0 or maximo is null or maximo < 0 then
    raise exception 'Parámetros de límite inválidos' using errcode = '22023';
  end if;
  inicio := to_timestamp(floor(extract(epoch from now()) / segundos) * segundos);

  delete from privado.limites_intentos l
   where l.clave = registrar_intento.clave and l.ventana < inicio;

  insert into privado.limites_intentos as l (clave, ventana, conteo)
  values (registrar_intento.clave, inicio, 1)
  -- Por nombre de restricción: (clave, ventana) chocaría con el parámetro "clave".
  on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
  returning l.conteo into total;

  return total <= maximo;
end $$;

-- Genera el enlace de un ámbito del servicio. Revoca el vigente anterior (y, por
-- disparador, todas sus sesiones). Devuelve el token en claro una única vez.
create or replace function app.crear_enlace(servicio uuid, ambito public.ambito_acceso)
returns text
language plpgsql security definer
-- extensions va antes de public: en Supabase pgcrypto vive ahí; en local, en public.
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  unidad uuid;
  token text;
begin
  -- Candado sobre el servicio: dos regeneraciones simultáneas se forman en fila en vez de
  -- chocar en el índice de "un enlace vigente" (no bloquea canjes ni lecturas).
  select s.unidad_id into unidad
    from public.servicios s where s.id = servicio and s.activo
     for no key update;
  if unidad is null then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;

  update privado.enlaces_acceso e
     set revocado_en = now()
   where e.servicio_id = servicio and e.ambito = crear_enlace.ambito and e.revocado_en is null;

  -- 32 bytes aleatorios en base64url sin relleno (43 caracteres).
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');

  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash)
  values (servicio, unidad, crear_enlace.ambito, pg_catalog.sha256(convert_to(token, 'UTF8')));

  return token;
end $$;

-- Canjea un token por una sesión de dispositivo ligada al usuario anónimo recién creado.
-- Token inexistente, revocado o de un servicio inactivo dan el mismo error.
create or replace function app.canjear_enlace(token text, usuario uuid, navegador text, ip inet)
returns public.sesiones_dispositivo
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  enlace privado.enlaces_acceso;
  sesion public.sesiones_dispositivo;
begin
  select e.* into enlace
    from privado.enlaces_acceso e
    join public.servicios s on s.id = e.servicio_id and s.activo
   where e.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and e.revocado_en is null
  -- Candado compartido sobre el enlace hasta confirmar: si se está regenerando, el canje
  -- espera y vuelve a evaluar "revocado_en is null" (y falla); si el canje llegó primero, la
  -- regeneración espera a que la sesión exista y el disparador la revoca. Sin esto quedaba
  -- una sesión vigente colgando de un enlace revocado. Varios canjes no se estorban entre sí.
     for share of e;
  if enlace.id is null then
    raise exception 'Enlace no válido' using errcode = '28000';
  end if;

  if not exists (select from auth.users u where u.id = usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip)
  returning * into sesion;

  return sesion;
end $$;

-- Revoca una sesión concreta (celular perdido, residente que rotó).
create or replace function app.revocar_sesion(sesion uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.sesiones_dispositivo
     set revocada_en = now()
   where id = sesion and revocada_en is null;
end $$;

-- El propio dispositivo declara qué persona de la lista lo usa.
-- Solo personal activo del mismo servicio y solo en ámbitos de uso personal.
create or replace function app.declarar_personal(personal uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actual public.sesiones_dispositivo;
begin
  select * into actual
    from public.sesiones_dispositivo s
   where s.id = auth.uid() and s.revocada_en is null;
  if actual.id is null or actual.ambito not in ('personal', 'quirofano') then
    raise exception 'Sin sesión de dispositivo vigente' using errcode = '42501';
  end if;

  if not exists (
    select from public.personal p
     where p.id = declarar_personal.personal
       and p.servicio_id = actual.servicio_id
       and p.activo
  ) then
    raise exception 'Personal no disponible en este servicio' using errcode = '42501';
  end if;

  update public.sesiones_dispositivo
     set personal_declarado_id = declarar_personal.personal, ultimo_uso_en = now()
   where id = actual.id and revocada_en is null;
end $$;

-- Se revoca también a anon/authenticated de forma explícita por si el proyecto
-- de Supabase tiene privilegios por defecto que concedan ejecución.
revoke all on function app.registrar_intento(text, integer, interval) from public, anon, authenticated;
revoke all on function app.crear_enlace(uuid, public.ambito_acceso) from public, anon, authenticated;
revoke all on function app.canjear_enlace(text, uuid, text, inet) from public, anon, authenticated;
revoke all on function app.revocar_sesion(uuid) from public, anon, authenticated;
revoke all on function app.declarar_personal(uuid) from public, anon, authenticated;
revoke all on function app.revocar_sesiones_de_enlace() from public, anon, authenticated;
grant execute on function app.registrar_intento(text, integer, interval) to service_role;
grant execute on function app.crear_enlace(uuid, public.ambito_acceso) to service_role;
grant execute on function app.canjear_enlace(text, uuid, text, inet) to service_role;
grant execute on function app.revocar_sesion(uuid) to service_role;
grant execute on function app.declarar_personal(uuid) to authenticated;
