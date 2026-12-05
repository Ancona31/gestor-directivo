-- 0597 · PIN del jefe (5 dic 2026). Origen: docs/especificacion/origen/pin-del-jefe.md.
--
-- Ángel: «para cuando estoy en la computadora, necesito el PIN del jefe» y «si bloqueo el PIN, debe
-- haber alguna forma de restablecerlo para mí. No me vas a dejar fuera nomás porque un pendejo se
-- quiere entrar a mi computadora y me bloquee».
--
-- 1. El PIN de 4 números de la cuenta (jefe titular o suplente) es OTRA forma de dar el segundo
--    factor de ESTA sesión de Auth, igual que la passkey (0082): mismas 12 h y misma tabla
--    privado.segundo_factor_sesiones, que ahora guarda con qué se verificó (metodo).
--    Solo lo pide quien ya entró con su contraseña: el servidor (src/lib/servidor/privilegiado/
--    pin-cuenta.ts) comprueba el JWT de la sesión (no anónima, amr «password», session_id) y solo
--    entonces llama estas funciones con la clave de servicio; nunca reciben ids del cliente.
-- 2. El PIN se crea, cambia o quita solo desde una sesión verificada CON PASSKEY (no con PIN).
--    Va en privado.pines_cuenta, aparte de privado.pines: el PIN de dispositivo de un médico de
--    base (que puede ser suplente) se crea desde su teléfono sin passkey, se usa en la computadora
--    del piso y el titular lo restablece; no puede valer como segundo factor de su cuenta.
--    Solo bcrypt (pgcrypto bf, costo 10); nunca en claro ni en la bitácora.
-- 3. Bloqueo que no deja fuera: 5 fallos en un equipo (cookie httpOnly propia del navegador,
--    guardada solo como SHA-256) → el PIN de esa cuenta queda bloqueado 10 min en ese equipo.
--    Tope de toda la cuenta contra fuerza bruta repartida en muchos equipos: 15 fallos sin
--    perdonar en 24 h → el PIN se apaga en todos lados hasta que el jefe entre con su passkey y
--    lo desbloquee (o pasen las 24 h). El bloqueo del PIN NUNCA toca la passkey.
--    Con la passkey el jefe ve los intentos (en qué equipo y a qué hora), los desbloquea al
--    instante y puede cambiar el PIN. Con el código de recuperación (0091) el PIN se borra.
-- 4. Lo que solo se hace con passkey (el servidor pregunta app.fn_verificada_con()): crear o
--    cambiar el PIN, registrar otra passkey y crear la cuenta del suplente.

-- ── 1. Con qué se verificó cada sesión ─────────────────────────────────────────
alter table privado.segundo_factor_sesiones
  add column metodo text not null default 'passkey' check (metodo in ('passkey', 'pin'));

-- ── Eventos de acceso nuevos ───────────────────────────────────────────────────
alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo in (
  'dispositivo_nuevo', 'enlace_agotado', 'dispositivo_cerrado_por_persona',
  'bloqueo_manual', 'desbloqueo_passkey', 'desbloqueo_pin', 'desbloqueo_piso', 'terminar_piso',
  'pin_definido', 'pin_fallido', 'pin_bloqueado', 'pin_desbloqueado_por_jefe',
  'pin_restablecido_por_jefe', 'passkey_registrada', 'acceso_vencido', 'sesion_inactiva_cerrada',
  'cuenta_instalada', 'segundo_factor', 'instalacion_creada', 'primer_arranque',
  'recuperacion_jefe',
  'segundo_factor_pin', 'pin_cuenta_definido', 'pin_cuenta_quitado', 'pin_cuenta_fallido',
  'pin_cuenta_bloqueado', 'pin_cuenta_desbloqueado'));

-- ── 2. Tablas (privado: sin acceso de ningún rol de la app) ────────────────────
create table privado.pines_cuenta (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  hash text,                        -- nulo = quitado (o borrado por la recuperación)
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);

-- Intentos por cuenta y equipo (el contador de los 5 y el bloqueo de 10 min).
create table privado.pin_cuenta_equipos (
  personal_id uuid not null,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  equipo bytea not null check (length(equipo) = 32),
  descripcion text check (length(descripcion) <= 80),
  fallos integer not null default 0 check (fallos >= 0),
  bloqueado_hasta timestamptz,
  primary key (personal_id, equipo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);

-- Cada fallo: para el tope de la cuenta y para el aviso que el jefe ve con su passkey.
create table privado.pin_cuenta_fallos (
  id bigint generated always as identity primary key,
  personal_id uuid not null,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  equipo bytea not null check (length(equipo) = 32),
  descripcion text check (length(descripcion) <= 80),
  ocurrido_en timestamptz not null default clock_timestamp(),
  visto_en timestamptz,             -- el jefe ya vio el aviso
  perdonado_en timestamptz,         -- desbloqueó o cambió el PIN: ya no cuenta para el tope
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);
create index pin_cuenta_fallos_persona on privado.pin_cuenta_fallos (personal_id, ocurrido_en desc);

alter table privado.pines_cuenta enable row level security;
alter table privado.pin_cuenta_equipos enable row level security;
alter table privado.pin_cuenta_fallos enable row level security;
revoke all on privado.pines_cuenta, privado.pin_cuenta_equipos, privado.pin_cuenta_fallos
  from public, anon, authenticated;

-- ── 3. Ayudantes internos (sin EXECUTE para nadie) ─────────────────────────────
-- La persona de una cuenta con contraseña: ligada (0082), activa, jefe o médico de base, y no
-- anónima. Un dispositivo (usuario anónimo) nunca tiene fila aquí.
create or replace function app.cuenta_con_contrasena(usuario uuid) returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p join auth.users u on u.id = p.auth_user_id
   where p.auth_user_id = usuario and p.activo and p.tipo in ('jefe', 'medico_base')
     and not coalesce(u.is_anonymous, false);
  if not found then
    return null;
  end if;
  return r;
end $$;

-- Con qué se verificó esa sesión de Auth en las últimas 12 h: 'passkey', 'pin' o nulo.
create or replace function app.verificada_con(usuario uuid, sesion_auth uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select v.metodo from privado.segundo_factor_sesiones v
   where v.sesion_auth = verificada_con.sesion_auth and v.user_id = verificada_con.usuario
     and v.verificado_en > now() - interval '12 hours'
$$;

-- Fallos de la cuenta que cuentan para el tope (24 h, sin perdonar).
create or replace function app.pin_cuenta_fallos_vigentes(persona uuid) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer from privado.pin_cuenta_fallos f
   where f.personal_id = persona and f.perdonado_en is null
     and f.ocurrido_en > now() - interval '24 hours'
$$;

-- La persona de la cuenta, exigiendo que ESTA sesión se haya verificado con passkey.
create or replace function app.cuenta_con_passkey(usuario uuid, sesion_auth uuid) returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_contrasena(usuario);
begin
  if p.id is null or sesion_auth is null then
    raise exception 'Sin cuenta con contraseña' using errcode = '42501';
  end if;
  if app.verificada_con(usuario, sesion_auth) is distinct from 'passkey' then
    raise exception 'Confirma con tu huella o tu cara para hacer esto' using errcode = '42501';
  end if;
  return p;
end $$;

-- Perdona los fallos (dejan de contar y de avisar) y quita los bloqueos de todos los equipos.
create or replace function app.pin_cuenta_perdonar(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update privado.pin_cuenta_fallos set perdonado_en = now(), visto_en = coalesce(visto_en, now())
   where personal_id = persona and perdonado_en is null;
  update privado.pin_cuenta_equipos set fallos = 0, bloqueado_hasta = null
   where personal_id = persona and (fallos > 0 or bloqueado_hasta is not null);
$$;

-- ── 4. La passkey marca su método ──────────────────────────────────────────────
-- Mismo cuerpo que 0082, más metodo = 'passkey' (una sesión verificada con PIN que luego se
-- confirma con passkey sube a passkey).
create or replace function app.marcar_segundo_factor(usuario uuid, sesion_auth uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x where x.auth_user_id = usuario;
  if p.id is null or marcar_segundo_factor.sesion_auth is null then
    raise exception 'Cuenta no ligada' using errcode = '42501';
  end if;
  insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en, metodo)
  values (marcar_segundo_factor.sesion_auth, usuario, now(), 'passkey')
  on conflict on constraint segundo_factor_sesiones_pkey do update
    set verificado_en = now(), metodo = 'passkey'
   where v.user_id = excluded.user_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor', p.id, null, null, usuario);
end $$;

-- ── 5. Funciones del PIN de la cuenta (solo service_role) ──────────────────────
-- Estado para pintar la pantalla de confirmación. Sin cuenta con contraseña, nada.
create or replace function app.pin_cuenta_estado(usuario uuid, sesion_auth uuid, equipo bytea)
returns table (tiene_pin boolean, bloqueado_hasta timestamptz, bloqueo_total boolean,
               verificada_con text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_contrasena(usuario);
begin
  if p.id is null or pin_cuenta_estado.sesion_auth is null then
    return;
  end if;
  return query
    select exists (select from privado.pines_cuenta k where k.personal_id = p.id and k.hash is not null),
           (select e.bloqueado_hasta from privado.pin_cuenta_equipos e
             where e.personal_id = p.id and e.equipo = pin_cuenta_estado.equipo
               and e.bloqueado_hasta > now()),
           app.pin_cuenta_fallos_vigentes(p.id) >= 15,
           app.verificada_con(usuario, pin_cuenta_estado.sesion_auth);
end $$;

-- Comprueba el PIN y, si es correcto, da el segundo factor a ESTA sesión de Auth con metodo
-- 'pin'. resultado: 'ok' | 'incorrecto' | 'bloqueado' (este equipo, hasta bloqueado_hasta) |
-- 'bloqueo_total' (tope de la cuenta) | 'sin_pin'. restantes: intentos antes del bloqueo.
create or replace function app.pin_cuenta_verificar(
  usuario uuid, sesion_auth uuid, equipo bytea, descripcion text, pin text
) returns table (resultado text, restantes integer, bloqueado_hasta timestamptz)
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_contrasena(usuario);
  k privado.pines_cuenta;
  e privado.pin_cuenta_equipos;
  v_desc text := nullif(left(btrim(coalesce(descripcion, '')), 80), '');
  n integer;
begin
  if p.id is null or pin_cuenta_verificar.sesion_auth is null
     or pin_cuenta_verificar.equipo is null or length(pin_cuenta_verificar.equipo) <> 32 then
    raise exception 'Sin cuenta con contraseña' using errcode = '42501';
  end if;
  -- El candado de la fila del PIN forma en fila los intentos simultáneos de la cuenta: el conteo
  -- (del equipo y de la cuenta) es exacto.
  select * into k from privado.pines_cuenta x where x.personal_id = p.id for update;
  if k.personal_id is null or k.hash is null then
    return query select 'sin_pin'::text, null::integer, null::timestamptz;
    return;
  end if;
  -- Ya verificada (con lo que sea): no se toca nada; con passkey no se baja a PIN.
  if app.verificada_con(usuario, pin_cuenta_verificar.sesion_auth) is not null then
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;

  insert into privado.pin_cuenta_equipos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, pin_cuenta_verificar.equipo, v_desc)
  on conflict do nothing;
  select * into e from privado.pin_cuenta_equipos x
   where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo
     for update;
  if e.bloqueado_hasta is not null and e.bloqueado_hasta > now() then
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;

  if coalesce(pin, '') ~ '^[0-9]{4}$' and crypt(pin, k.hash) = k.hash then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = null, descripcion = coalesce(v_desc, x.descripcion)
     where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo;
    insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en, metodo)
    values (pin_cuenta_verificar.sesion_auth, usuario, now(), 'pin')
    on conflict on constraint segundo_factor_sesiones_pkey do update
      set verificado_en = now(), metodo = 'pin'
     where v.user_id = excluded.user_id;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'Sesión ajena' using errcode = '42501';
    end if;
    perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor_pin', p.id, null, v_desc, usuario);
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;

  -- Fallo: cuenta en el equipo y en la cuenta, y queda para el aviso.
  insert into privado.pin_cuenta_fallos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, pin_cuenta_verificar.equipo, coalesce(v_desc, e.descripcion));
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_fallido', p.id, null, v_desc, usuario);
  if e.fallos + 1 >= 5 then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = now() + interval '10 minutes'
     where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo
    returning x.bloqueado_hasta into e.bloqueado_hasta;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null, v_desc, usuario);
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  update privado.pin_cuenta_equipos x set fallos = x.fallos + 1
   where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null,
                                        'Tope de la cuenta', usuario);
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  return query select 'incorrecto'::text, 4 - e.fallos, null::timestamptz;
end $$;

-- Crear o cambiar el PIN: solo con la sesión verificada con passkey. Perdona los fallos.
create or replace function app.pin_cuenta_definir(usuario uuid, sesion_auth uuid, pin text)
returns void
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  if coalesce(pin, '') !~ '^[0-9]{4}$' then
    raise exception 'El PIN son 4 números' using errcode = '22023';
  end if;
  insert into privado.pines_cuenta as x (personal_id, unidad_id, servicio_id, hash, actualizado_en)
  values (p.id, p.unidad_id, p.servicio_id, crypt(pin, gen_salt('bf', 10)), now())
  on conflict (personal_id) do update set hash = excluded.hash, actualizado_en = now();
  perform app.pin_cuenta_perdonar(p.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_definido', p.id, null, null, usuario);
end $$;

-- Quitar el PIN (solo con passkey).
create or replace function app.pin_cuenta_quitar(usuario uuid, sesion_auth uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  update privado.pines_cuenta set hash = null, actualizado_en = now()
   where personal_id = p.id and hash is not null;
  perform app.pin_cuenta_perdonar(p.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_quitado', p.id, null, null, usuario);
end $$;

-- Desbloquear al instante (solo con passkey): todos los equipos y el tope de la cuenta.
create or replace function app.pin_cuenta_desbloquear(usuario uuid, sesion_auth uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  perform app.pin_cuenta_perdonar(p.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_desbloqueado', p.id, null, null, usuario);
end $$;

-- Intentos fallidos de los últimos 30 días por equipo (solo con passkey): cuántos, el último,
-- cuántos sin ver y si el equipo sigue bloqueado. bloqueo_total: el tope de la cuenta está lleno.
-- zona: la de la unidad, para decir «a las HH:MM» en su hora.
create or replace function app.pin_cuenta_intentos(usuario uuid, sesion_auth uuid)
returns table (descripcion text, veces integer, sin_ver integer, ultimo timestamptz,
               bloqueado_hasta timestamptz, bloqueo_total boolean, zona text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
  total boolean := app.pin_cuenta_fallos_vigentes(p.id) >= 15;
  v_zona text := (select u.zona_horaria from public.unidades u where u.id = p.unidad_id);
begin
  return query
    select coalesce(max(f.descripcion), 'Equipo sin nombre'),
           count(*)::integer,
           (count(*) filter (where f.visto_en is null))::integer,
           max(f.ocurrido_en),
           (select e.bloqueado_hasta from privado.pin_cuenta_equipos e
             where e.personal_id = p.id and e.equipo = f.equipo and e.bloqueado_hasta > now()),
           total, v_zona
      from privado.pin_cuenta_fallos f
     where f.personal_id = p.id and f.ocurrido_en > now() - interval '30 days'
     group by f.equipo
     order by max(f.ocurrido_en) desc;
end $$;

-- El jefe ya vio el aviso (solo con passkey). El bloqueo sigue hasta que desbloquee o venza.
create or replace function app.pin_cuenta_visto(usuario uuid, sesion_auth uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  update privado.pin_cuenta_fallos set visto_en = now()
   where personal_id = p.id and visto_en is null;
end $$;

-- Con qué se verificó la sesión de quien llama (para que el servidor exija passkey).
create or replace function app.fn_verificada_con() returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.verificada_con(auth.uid(), app.sesion_auth_id())
$$;

-- ── 6. La recuperación de emergencia (0091) borra el PIN ───────────────────────
-- Quien recupera la cuenta con el código pone contraseña y passkey nuevas; un PIN anterior
-- (que alguien pudo ver) no debe sobrevivir.
create or replace function app.pin_cuenta_tras_recuperacion() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update privado.pines_cuenta set hash = null, actualizado_en = now()
   where personal_id = new.personal_id and hash is not null;
  perform app.pin_cuenta_perdonar(new.personal_id);
  return new;
end $$;
create trigger borrar_pin_cuenta after insert on privado.recuperaciones_usadas
  for each row execute function app.pin_cuenta_tras_recuperacion();

-- ── Ejecución (0015; misma lista en 999) ───────────────────────────────────────
revoke all on function app.cuenta_con_contrasena(uuid) from public, anon, authenticated;
revoke all on function app.verificada_con(uuid, uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_fallos_vigentes(uuid) from public, anon, authenticated;
revoke all on function app.cuenta_con_passkey(uuid, uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_perdonar(uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_estado(uuid, uuid, bytea) from public, anon, authenticated;
revoke all on function app.pin_cuenta_verificar(uuid, uuid, bytea, text, text) from public, anon, authenticated;
revoke all on function app.pin_cuenta_definir(uuid, uuid, text) from public, anon, authenticated;
revoke all on function app.pin_cuenta_quitar(uuid, uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_desbloquear(uuid, uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_intentos(uuid, uuid) from public, anon, authenticated;
revoke all on function app.pin_cuenta_visto(uuid, uuid) from public, anon, authenticated;
revoke all on function app.fn_verificada_con() from public, anon;
revoke all on function app.pin_cuenta_tras_recuperacion() from public, anon, authenticated;
grant execute on function app.pin_cuenta_estado(uuid, uuid, bytea) to service_role;
grant execute on function app.pin_cuenta_verificar(uuid, uuid, bytea, text, text) to service_role;
grant execute on function app.pin_cuenta_definir(uuid, uuid, text) to service_role;
grant execute on function app.pin_cuenta_quitar(uuid, uuid) to service_role;
grant execute on function app.pin_cuenta_desbloquear(uuid, uuid) to service_role;
grant execute on function app.pin_cuenta_intentos(uuid, uuid) to service_role;
grant execute on function app.pin_cuenta_visto(uuid, uuid) to service_role;
grant execute on function app.fn_verificada_con() to authenticated;
