-- 0821 · Acceso, PIN del jefe de 4 o de 6 números (10 dic 2026). Origen:
-- docs/especificacion/origen/acceso.md «PIN del jefe (10 dic 2026, tarde)».
--
-- Ángel: «Mi pin de jefe se queda en 4, así, o sea, con opción de cambiar a 6 si después yo lo
-- cambio.» El PIN de la cuenta del jefe (Jefatura › Mi PIN) acepta 4 o 6 números: el de 4 que ya
-- existe sigue sirviendo y nadie lo obliga a cambiarlo; al crearlo o cambiarlo elige 4 o 6.
-- No toca el PIN del personal (6, 0802) ni los códigos de un solo uso (4).
--
-- 1. privado.pines_cuenta.largo: cuántos números tiene el PIN guardado (4 o 6). Solo sirve para
--    que la pantalla de confirmación envíe sola al último número (menos toques) sin un selector.
--    Las filas anteriores (y las que se siembren sin él) son de 4: hasta hoy solo se aceptaban 4.
-- 2. app.pin_cuenta_estado devuelve además `largo` (nulo sin PIN). Mismos argumentos; cambia el
--    tipo de salida, así que se quita y se vuelve a crear con los mismos permisos (0597; 999).
--    Solo lo llama el servidor después de comprobar la sesión con contraseña (pin-cuenta.ts).
-- 3. Aceptan ^([0-9]{4}|[0-9]{6})$ en lugar de ^[0-9]{4}$ (mismo cuerpo y misma firma que su
--    última definición; `create or replace` conserva los permisos):
--      app.pin_cuenta_definir   (0603) · guarda también el largo.
--      app.pin_cuenta_verificar (0603)
--      app.pin_cuenta_comprobar (0691) · la depuración de censos.
-- 4. app.pin_es_obvio (0603) también rechaza los de 6 obvios: seis iguales (000000), seis
--    seguidos hacia arriba o hacia abajo (123456, 654321) y dos o tres que se repiten (121212,
--    123123). Los de 4 siguen igual (408 de 10 000). La misma regla en src/lib/acceso/pin-jefe.ts.
--
-- Ninguna recibe la unidad ni el servicio del cliente: la persona sale del usuario de la sesión
-- comprobada (app.cuenta_con_contrasena / app.cuenta_con_passkey) o de app.jefe(), y cada
-- búsqueda filtra por su personal_id, que ya trae su servicio y su unidad.

-- ── 1. Largo del PIN guardado ──────────────────────────────────────────────────
alter table privado.pines_cuenta add column largo smallint check (largo in (4, 6));
comment on column privado.pines_cuenta.largo is
  'Cuántos números tiene el PIN (0821: 4 o 6). Nulo = 4 (los creados antes de 0821).';

-- ── 2. Estado, con el largo ────────────────────────────────────────────────────
drop function app.pin_cuenta_estado(uuid, uuid, bytea);
create function app.pin_cuenta_estado(usuario uuid, sesion_auth uuid, equipo bytea)
returns table (tiene_pin boolean, bloqueado_hasta timestamptz, bloqueo_total boolean,
               verificada_con text, largo integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Primero la cuenta de la sesión (y con ella su servicio); sin ella, nada.
  p public.personal := app.cuenta_con_contrasena(usuario);
begin
  if p.id is null or pin_cuenta_estado.sesion_auth is null then
    return;
  end if;
  return query
    select exists (select from privado.pines_cuenta k where k.personal_id = p.id and k.hash is not null),
           (select e.bloqueado_hasta from privado.pin_cuenta_equipos e
             where e.personal_id = p.id and e.servicio_id = p.servicio_id
               and e.equipo = pin_cuenta_estado.equipo and e.bloqueado_hasta > now()),
           app.pin_cuenta_fallos_vigentes(p.id) >= 15,
           app.verificada_con(usuario, pin_cuenta_estado.sesion_auth),
           (select coalesce(k.largo, 4)::integer from privado.pines_cuenta k
             where k.personal_id = p.id and k.servicio_id = p.servicio_id and k.hash is not null);
end $$;
revoke all on function app.pin_cuenta_estado(uuid, uuid, bytea) from public, anon, authenticated;
grant execute on function app.pin_cuenta_estado(uuid, uuid, bytea) to service_role;

-- ── 4. PIN obvios (4 o 6) ──────────────────────────────────────────────────────
create or replace function app.pin_es_obvio(pin text) returns boolean
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  a integer;
  b integer;
  c integer;
  d integer;
begin
  if coalesce(pin, '') ~ '^[0-9]{6}$' then
    return pin ~ '^(.)\1{5}$'                                    -- 000000 … 999999
        or position(pin in '0123456789') > 0                     -- 012345 … 456789
        or position(pin in '9876543210') > 0                     -- 987654 … 543210
        or pin ~ '^(..)\1\1$'                                    -- 121212, 202020
        or pin ~ '^(...)\1$';                                    -- 123123, 007007
  end if;
  if coalesce(pin, '') !~ '^[0-9]{4}$' then
    return false;
  end if;
  a := substr(pin, 1, 1)::integer;
  b := substr(pin, 2, 1)::integer;
  c := substr(pin, 3, 1)::integer;
  d := substr(pin, 4, 1)::integer;
  return (a = b and b = c and c = d)                             -- 0000 … 9999
      or (b - a = 1 and c - b = 1 and d - c = 1)                 -- 0123 … 6789
      or (a - b = 1 and b - c = 1 and c - d = 1)                 -- 9876 … 3210
      or (a = c and b = d)                                       -- 1212, 2020, 6969
      or (a = b and c = d)                                       -- 1122, 7788
      or pin in ('2580', '0852', '1470', '0741', '3690', '0963') -- columnas del teclado
      or substr(pin, 1, 2) in ('19', '20');                      -- años 1900–2099
end $$;

-- ── 3. Crear o cambiar (4 o 6), guardando el largo ─────────────────────────────
create or replace function app.pin_cuenta_definir(usuario uuid, sesion_auth uuid, pin text)
returns void
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  -- Primero la cuenta de la sesión verificada con passkey (y con ella su servicio).
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  if coalesce(pin, '') !~ '^([0-9]{4}|[0-9]{6})$' then
    raise exception 'El PIN son 4 o 6 números' using errcode = '22023';
  end if;
  if app.pin_es_obvio(pin) then
    raise exception 'PIN obvio: elige uno que no sea fácil de adivinar' using errcode = '22023';
  end if;
  insert into privado.pines_cuenta as x (personal_id, unidad_id, servicio_id, hash, largo, actualizado_en)
  values (p.id, p.unidad_id, p.servicio_id, crypt(pin, gen_salt('bf', 10)), length(pin), now())
  on conflict (personal_id) do update
    set hash = excluded.hash, largo = excluded.largo, actualizado_en = now();
  perform app.pin_cuenta_perdonar(p.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_definido', p.id, null, null, usuario);
end $$;

-- ── 3. Comprobar para entrar (4 o 6) ───────────────────────────────────────────
create or replace function app.pin_cuenta_verificar(
  usuario uuid, sesion_auth uuid, equipo bytea, descripcion text, pin text
) returns table (resultado text, restantes integer, bloqueado_hasta timestamptz)
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  -- Primero la cuenta de la sesión (y con ella su servicio).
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
  select * into k from privado.pines_cuenta x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id for update;
  if k.personal_id is null or k.hash is null then
    return query select 'sin_pin'::text, null::integer, null::timestamptz;
    return;
  end if;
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

  if coalesce(pin, '') ~ '^([0-9]{4}|[0-9]{6})$' and crypt(pin, k.hash) = k.hash then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = null, descripcion = coalesce(v_desc, x.descripcion)
     where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo;
    insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en, confirmado_en, metodo)
    values (pin_cuenta_verificar.sesion_auth, usuario, now(), now(), 'pin')
    on conflict on constraint segundo_factor_sesiones_pkey do update
      set verificado_en = now(), confirmado_en = now(), metodo = 'pin'
     where v.user_id = excluded.user_id;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'Sesión ajena' using errcode = '42501';
    end if;
    perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor_pin', p.id, null, v_desc, usuario);
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;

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

-- ── 3. Comprobar para una acción (depurar censos, 0691), 4 o 6 ────────────────
create or replace function app.pin_cuenta_comprobar(p public.personal, p_equipo bytea, p_descripcion text, p_pin text)
returns table (resultado text, restantes integer, bloqueado_hasta timestamptz)
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  -- p viene de app.jefe() del que llama (la sesión): nunca del cliente.
  k privado.pines_cuenta;
  e privado.pin_cuenta_equipos;
  v_desc text := nullif(left(btrim(coalesce(p_descripcion, '')), 80), '');
begin
  if p.id is null or p_equipo is null or length(p_equipo) <> 32 then
    raise exception 'Sin cuenta' using errcode = '42501';
  end if;
  select * into k from privado.pines_cuenta x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id for update;
  if k.personal_id is null or k.hash is null then
    return query select 'sin_pin'::text, null::integer, null::timestamptz;
    return;
  end if;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  insert into privado.pin_cuenta_equipos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, p_equipo, v_desc)
  on conflict do nothing;
  select * into e from privado.pin_cuenta_equipos x
   where x.personal_id = p.id and x.equipo = p_equipo for update;
  if e.bloqueado_hasta is not null and e.bloqueado_hasta > now() then
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  if coalesce(p_pin, '') ~ '^([0-9]{4}|[0-9]{6})$' and crypt(p_pin, k.hash) = k.hash then
    update privado.pin_cuenta_equipos x set fallos = 0, bloqueado_hasta = null
     where x.personal_id = p.id and x.equipo = p_equipo;
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;
  insert into privado.pin_cuenta_fallos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, p_equipo, coalesce(v_desc, e.descripcion));
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_fallido', p.id, null, v_desc, p.auth_user_id);
  if e.fallos + 1 >= 5 then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = now() + interval '10 minutes'
     where x.personal_id = p.id and x.equipo = p_equipo
    returning x.bloqueado_hasta into e.bloqueado_hasta;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null, v_desc, p.auth_user_id);
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  update privado.pin_cuenta_equipos x set fallos = x.fallos + 1
   where x.personal_id = p.id and x.equipo = p_equipo;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null,
                                        'Tope de la cuenta', p.auth_user_id);
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  return query select 'incorrecto'::text, 4 - e.fallos, null::timestamptz;
end $$;
