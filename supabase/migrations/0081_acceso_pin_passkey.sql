-- Acceso del personal, parte 2: PIN personal y passkeys (WebAuthn) de los dispositivos.
--
-- PIN personal de 4 dígitos (privado.pines): lo crea o cambia la persona desde SU dispositivo
-- desbloqueado (app.fn_definir_pin). Se guarda solo como bcrypt con sal (pgcrypto crypt/bf, costo
-- 10); nunca en claro, nunca en la bitácora (privado no se audita y la función no lo registra).
-- Se comprueba SIEMPRE junto con la persona elegida; dos personas pueden tener el mismo; nada
-- dice si un PIN "ya existe". 5 intentos fallidos de una persona en un mismo equipo → esa
-- persona queda bloqueada 10 min en ese equipo y se avisa al jefe. El candado de la fila de
-- intentos forma en fila los intentos simultáneos (el conteo es exacto).
-- El jefe, desde la ficha: desbloquear el PIN (al instante) y restablecerlo (se borra la huella;
-- la persona crea otro). Todo queda en eventos_acceso.
--
-- Usos del PIN:
--   · computadora del piso: nombre + PIN desbloquea la sesión compartida a nombre de esa persona
--     (app.fn_desbloquear_piso). Sin PIN creado, no puede capturar ahí ('sin_pin').
--   · respaldo del dispositivo personal que no admite passkey (app.fn_desbloquear_con_pin): solo
--     si ESE dispositivo no tiene passkey registrada.
--
-- Passkeys (privado.credenciales_webauthn): de un dispositivo personal (sesion_id) o de la cuenta
-- del jefe (auth_user_id, 0082). La verificación criptográfica la hace el servidor de la app con
-- @simplewebauthn/server; por eso las funciones que registran o usan una passkey son solo de
-- service_role (src/lib/servidor/privilegiado/): un dispositivo no puede "desbloquearse" llamando
-- a la API por su cuenta. Los retos (challenge) se guardan aquí y se consumen una sola vez.
-- Nada biométrico llega al servidor: solo la llave pública y el contador.

create table privado.pines (
  personal_id uuid primary key references public.personal (id),
  hash text,                       -- nulo = restablecido por el jefe (sin PIN)
  actualizado_en timestamptz not null default now()
);

create table privado.pin_intentos (
  personal_id uuid not null references public.personal (id),
  sesion_id uuid not null references public.sesiones_dispositivo (id),
  fallos integer not null default 0 check (fallos >= 0),
  bloqueado_hasta timestamptz,
  primary key (personal_id, sesion_id)
);

create table privado.credenciales_webauthn (
  id text primary key check (id ~ '^[A-Za-z0-9_-]+$' and length(id) between 16 and 1400),
  personal_id uuid references public.personal (id),
  sesion_id uuid references public.sesiones_dispositivo (id),
  auth_user_id uuid references auth.users (id),
  llave_publica bytea not null,
  contador bigint not null default 0 check (contador >= 0),
  transportes text[] not null default '{}',
  creado_en timestamptz not null default now(),
  usado_en timestamptz,
  revocada_en timestamptz,
  check (num_nonnulls(sesion_id, auth_user_id) = 1)
);
create index credenciales_webauthn_sesion on privado.credenciales_webauthn (sesion_id) where revocada_en is null;
create index credenciales_webauthn_usuario on privado.credenciales_webauthn (auth_user_id) where revocada_en is null;

create table privado.retos_webauthn (
  id uuid primary key default gen_random_uuid(),
  sujeto uuid not null,             -- sesión de dispositivo o usuario de Auth del jefe
  proposito text not null check (proposito in
    ('registro_dispositivo', 'desbloqueo_dispositivo', 'registro_cuenta', 'verificacion_cuenta')),
  reto text not null check (length(reto) between 16 and 200),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '5 minutes',
  usado_en timestamptz
);
create index retos_webauthn_sujeto on privado.retos_webauthn (sujeto, proposito) where usado_en is null;

alter table privado.pines enable row level security;
alter table privado.pin_intentos enable row level security;
alter table privado.credenciales_webauthn enable row level security;
alter table privado.retos_webauthn enable row level security;
revoke all on privado.pines, privado.pin_intentos, privado.credenciales_webauthn, privado.retos_webauthn
  from public, anon, authenticated;

-- ── PIN ────────────────────────────────────────────────────────────────────────
-- La persona, desde su dispositivo personal desbloqueado.
create or replace function app.fn_definir_pin(pin text)
returns void
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
begin
  if yo.id is null or not yo.nombre_fijo then
    raise exception 'El PIN se crea desde tu propio dispositivo' using errcode = '42501';
  end if;
  if coalesce(pin, '') !~ '^[0-9]{4}$' then
    raise exception 'El PIN son 4 números' using errcode = '22023';
  end if;
  insert into privado.pines as x (personal_id, hash, actualizado_en)
  values (yo.personal_declarado_id, crypt(pin, gen_salt('bf', 10)), now())
  on conflict (personal_id) do update set hash = excluded.hash, actualizado_en = now();
  -- PIN nuevo: se olvidan los intentos fallidos con el anterior.
  update privado.pin_intentos set fallos = 0, bloqueado_hasta = null
   where personal_id = yo.personal_declarado_id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'pin_definido', yo.personal_declarado_id, yo.id);
end $$;

-- Comprobación con candado y conteo de intentos: 'ok' | 'incorrecto' | 'bloqueado' | 'sin_pin'.
-- Interna (sin EXECUTE para nadie).
create or replace function app.verificar_pin(persona uuid, sesion uuid, pin text)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  i privado.pin_intentos;
  v_hash text;
  p public.personal;
begin
  insert into privado.pin_intentos (personal_id, sesion_id) values (persona, sesion)
  on conflict do nothing;
  select * into i from privado.pin_intentos x
   where x.personal_id = persona and x.sesion_id = sesion
     for update;
  if i.bloqueado_hasta is not null and i.bloqueado_hasta > now() then
    return 'bloqueado';
  end if;
  select x.hash into v_hash from privado.pines x where x.personal_id = persona;
  if v_hash is null then
    return 'sin_pin';
  end if;
  if coalesce(pin, '') ~ '^[0-9]{4}$' and crypt(pin, v_hash) = v_hash then
    update privado.pin_intentos set fallos = 0, bloqueado_hasta = null
     where personal_id = persona and sesion_id = sesion;
    return 'ok';
  end if;

  select * into p from public.personal x where x.id = persona;
  if i.fallos + 1 >= 5 then
    update privado.pin_intentos set fallos = 0, bloqueado_hasta = now() + interval '10 minutes'
     where personal_id = persona and sesion_id = sesion;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_bloqueado', persona, sesion);
    perform app.fn_notificar(p.servicio_id, 'pin_bloqueado', 'atencion',
      format('PIN de %s bloqueado por intentos fallidos', p.nombre_completo),
      'pin_bloqueado:' || persona::text || ':' || sesion::text || ':' ||
        to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MI'),
      'Cinco intentos fallidos en un equipo. Puedes desbloquearlo en su ficha.', null, 'personal', persona);
    return 'bloqueado';
  end if;
  update privado.pin_intentos set fallos = fallos + 1
   where personal_id = persona and sesion_id = sesion;
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_fallido', persona, sesion);
  return 'incorrecto';
end $$;

-- Computadora del piso: nombre + PIN. Desbloquea la sesión compartida a nombre de esa persona.
create or replace function app.fn_desbloquear_piso(persona uuid, pin text)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  p public.personal;
  r text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de computadora del piso' using errcode = '42501';
  end if;
  select * into p from public.personal x
   where x.id = persona and x.servicio_id = s.servicio_id and x.activo and x.tipo <> 'jefe'
     and (x.acceso_hasta is null or x.acceso_hasta >= app.fecha_merida(now()));
  if p.id is null then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;
  r := app.verificar_pin(persona, s.id, pin);
  if r = 'ok' then
    update public.sesiones_dispositivo set personal_declarado_id = persona, ultimo_uso_en = now()
     where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
    values (s.id, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
    perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_piso', persona, s.id);
  end if;
  return r;
end $$;

-- Dispositivo personal sin passkey: el PIN de su persona lo desbloquea.
create or replace function app.fn_desbloquear_con_pin(pin text)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  r text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de dispositivo personal' using errcode = '42501';
  end if;
  if exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null) then
    raise exception 'Este dispositivo se desbloquea con su huella, cara o código' using errcode = '42501';
  end if;
  r := app.verificar_pin(s.personal_declarado_id, s.id, pin);
  if r = 'ok' then
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
    values (s.id, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
    perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_pin', s.personal_declarado_id, s.id);
  end if;
  return r;
end $$;

-- Nombres para la computadora del piso (aunque esté bloqueada: es la pantalla de desbloqueo).
create or replace function app.personal_para_piso()
returns table (id uuid, nombre_completo text, tipo public.tipo_personal)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    return;
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo from public.personal p
     where p.servicio_id = s.servicio_id and p.activo and p.tipo <> 'jefe'
       and (p.acceso_hasta is null or p.acceso_hasta >= app.fecha_merida(now()))
     order by p.nombre_completo;
end $$;

-- Jefe: ver qué PIN están bloqueados, desbloquearlos y restablecerlos.
create or replace function app.pines_bloqueados()
returns table (personal_id uuid, bloqueado_hasta timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select i.personal_id, max(i.bloqueado_hasta)
      from privado.pin_intentos i join public.personal p on p.id = i.personal_id
     where p.servicio_id = app.servicio_id() and i.bloqueado_hasta > now()
     group by i.personal_id;
end $$;

create or replace function app.fn_desbloquear_pin(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe()
     or not exists (select from public.personal p where p.id = persona and p.servicio_id = app.servicio_id()) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  update privado.pin_intentos set fallos = 0, bloqueado_hasta = null where personal_id = persona;
  perform app.registrar_evento_acceso(app.servicio_id(), 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

create or replace function app.fn_restablecer_pin(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe()
     or not exists (select from public.personal p where p.id = persona and p.servicio_id = app.servicio_id()) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  update privado.pines set hash = null, actualizado_en = now() where personal_id = persona;
  update privado.pin_intentos set fallos = 0, bloqueado_hasta = null where personal_id = persona;
  perform app.registrar_evento_acceso(app.servicio_id(), 'pin_restablecido_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

-- ── Estado de la sesión de quien llama (aunque esté bloqueada) ─────────────────
-- Para el proxy y la pantalla de desbloqueo: qué mostrar. Marca actividad si está vigente.
create or replace function app.fn_estado_sesion()
returns table (estado text, ambito text, compartida boolean, nombre_fijo boolean,
               personal_id uuid, personal_nombre text, tiene_passkey boolean, tiene_pin boolean,
               bloqueo_min integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  e text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return;
  end if;
  e := app.fn_marcar_actividad();
  return query
    select e, s.ambito::text, s.compartida, s.nombre_fijo,
           case when s.nombre_fijo then s.personal_declarado_id end,
           case when s.nombre_fijo then (select p.nombre_completo from public.personal p where p.id = s.personal_declarado_id) end,
           exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null),
           -- Solo de la propia persona y solo en su dispositivo: nunca de otros.
           s.nombre_fijo and exists (select from privado.pines k where k.personal_id = s.personal_declarado_id and k.hash is not null),
           case when s.compartida then app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)
                when s.nombre_fijo then app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15) end;
end $$;

-- ── Passkeys (solo service_role: el servidor verifica la firma) ────────────────
create or replace function app.reto_crear(sujeto uuid, proposito text, reto text)
returns uuid
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into privado.retos_webauthn (sujeto, proposito, reto) values (sujeto, proposito, reto) returning id
$$;

-- Devuelve el reto una sola vez (y solo si no venció).
create or replace function app.reto_consumir(id uuid, sujeto uuid, proposito text)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r privado.retos_webauthn;
begin
  update privado.retos_webauthn x set usado_en = now()
   where x.id = reto_consumir.id and x.sujeto = reto_consumir.sujeto and x.proposito = reto_consumir.proposito
     and x.usado_en is null and x.expira_en > now()
  returning * into r;
  return r.reto;
end $$;

-- Registro de la passkey de un dispositivo personal (o de una cuenta, 0082). Al registrarla el
-- dispositivo queda desbloqueado: registrar exige la huella o cara en ese momento.
create or replace function app.passkey_registrar(
  credencial text, sesion uuid, auth_user uuid, llave bytea, contador bigint, transportes text[]
) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  if sesion is not null then
    select * into s from public.sesiones_dispositivo x where x.id = sesion and x.revocada_en is null;
    if s.id is null or not s.nombre_fijo then
      raise exception 'Solo dispositivos personales' using errcode = '42501';
    end if;
  end if;
  insert into privado.credenciales_webauthn (id, personal_id, sesion_id, auth_user_id, llave_publica, contador, transportes)
  values (credencial, s.personal_declarado_id, sesion, auth_user, llave, coalesce(contador, 0), coalesce(transportes, '{}'));
  if sesion is not null then
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
    values (sesion, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
    perform app.registrar_evento_acceso(s.servicio_id, 'passkey_registrada', s.personal_declarado_id, sesion);
  end if;
end $$;

create or replace function app.passkeys_de(sesion uuid, auth_user uuid)
returns table (id text, llave_publica bytea, contador bigint, transportes text[])
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.id, c.llave_publica, c.contador, c.transportes from privado.credenciales_webauthn c
   where c.revocada_en is null
     and ((passkeys_de.sesion is not null and c.sesion_id = passkeys_de.sesion)
       or (passkeys_de.auth_user is not null and c.auth_user_id = passkeys_de.auth_user))
$$;

-- Tras verificar una firma: guarda el contador nuevo y desbloquea el dispositivo.
create or replace function app.passkey_usada_dispositivo(credencial text, sesion uuid, contador bigint)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  n integer;
begin
  select * into s from public.sesiones_dispositivo x where x.id = sesion and x.revocada_en is null;
  if s.id is null or app.estado_de_sesion(s) = 'cerrada' then
    return false;
  end if;
  -- Contador de firmas: si el autenticador lo lleva, debe subir en cada uso (si no, la firma pudo
  -- copiarse). Se comprueba aquí, con la fila tomada, para que dos usos simultáneos no pasen ambos.
  -- Las passkeys que siempre reportan 0 (muchas de plataforma) no tienen contador que comparar.
  update privado.credenciales_webauthn c set contador = passkey_usada_dispositivo.contador, usado_en = now()
   where c.id = credencial and c.sesion_id = sesion and c.revocada_en is null
     and (passkey_usada_dispositivo.contador > c.contador
          or (passkey_usada_dispositivo.contador = 0 and c.contador = 0));
  get diagnostics n = row_count;
  if n = 0 then
    return false;
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  values (sesion, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
  perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_passkey', s.personal_declarado_id, sesion);
  return true;
end $$;

-- Ejecución (0015; misma lista en 999).
revoke all on function app.fn_definir_pin(text) from public, anon;
revoke all on function app.verificar_pin(uuid, uuid, text) from public, anon, authenticated;
revoke all on function app.fn_desbloquear_piso(uuid, text) from public, anon;
revoke all on function app.fn_desbloquear_con_pin(text) from public, anon;
revoke all on function app.personal_para_piso() from public, anon;
revoke all on function app.pines_bloqueados() from public, anon;
revoke all on function app.fn_desbloquear_pin(uuid) from public, anon;
revoke all on function app.fn_restablecer_pin(uuid) from public, anon;
revoke all on function app.fn_estado_sesion() from public, anon;
revoke all on function app.reto_crear(uuid, text, text) from public, anon, authenticated;
revoke all on function app.reto_consumir(uuid, uuid, text) from public, anon, authenticated;
revoke all on function app.passkey_registrar(text, uuid, uuid, bytea, bigint, text[]) from public, anon, authenticated;
revoke all on function app.passkeys_de(uuid, uuid) from public, anon, authenticated;
revoke all on function app.passkey_usada_dispositivo(text, uuid, bigint) from public, anon, authenticated;
grant execute on function app.fn_definir_pin(text) to authenticated;
grant execute on function app.fn_desbloquear_piso(uuid, text) to authenticated;
grant execute on function app.fn_desbloquear_con_pin(text) to authenticated;
grant execute on function app.personal_para_piso() to authenticated;
grant execute on function app.pines_bloqueados() to authenticated;
grant execute on function app.fn_desbloquear_pin(uuid) to authenticated;
grant execute on function app.fn_restablecer_pin(uuid) to authenticated;
grant execute on function app.fn_estado_sesion() to authenticated;
grant execute on function app.reto_crear(uuid, text, text) to service_role;
grant execute on function app.reto_consumir(uuid, uuid, text) to service_role;
grant execute on function app.passkey_registrar(text, uuid, uuid, bytea, bigint, text[]) to service_role;
grant execute on function app.passkeys_de(uuid, uuid) to service_role;
grant execute on function app.passkey_usada_dispositivo(text, uuid, bigint) to service_role;
