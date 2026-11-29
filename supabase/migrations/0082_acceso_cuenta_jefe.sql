-- Acceso del personal, parte 3: la cuenta del jefe (y del jefe suplente).
--
-- 1. Alta inicial con un enlace de instalación de un solo uso (privado.instalaciones_cuenta): lo
--    genera el operador con la clave de servicio (scripts/instalar-cuenta.mjs) o el jefe titular
--    para su suplente. Quien lo abre pone su correo y contraseña; la cuenta queda ligada a su fila
--    de personal y con segundo factor obligatorio. El mismo enlace sirve para RESTABLECER la
--    contraseña de una cuenta ya ligada (procedimiento de operador mientras no hay correo).
-- 2. Segundo factor con passkey (huella o cara) además de la contraseña. Cierra E-19. Cuando la
--    fila de personal tiene requiere_segundo_factor, app.jefe() (y con ella app.es_jefe() y toda
--    la RLS del jefe) solo reconoce la cuenta si ESTA sesión de Auth (claim session_id del JWT) se
--    verificó con su passkey en las últimas 12 h. La verificación la registra el servidor tras
--    comprobar la firma (service_role). Las cuentas que ya existían (y las de las pruebas) no
--    tienen la marca: el procedimiento de staging las reinstala (ver el reporte).
-- 3. Jefe suplente: un médico de base nombrado por fechas (public.suplencias_jefatura) con su
--    propia cuenta. Dentro del periodo app.jefe() devuelve SU fila: tiene los permisos del jefe y
--    todo queda a su nombre. Solo el titular nombra o anula suplencias.

-- ── Personal: la cuenta puede ser del jefe o de un médico de base (suplente) ───
do $$
declare v_nombre text;
begin
  select conname into v_nombre from pg_constraint
   where conrelid = 'public.personal'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%auth_user_id IS NULL%';
  if v_nombre is not null then
    execute format('alter table public.personal drop constraint %I', v_nombre);
  end if;
end $$;
alter table public.personal
  add constraint personal_cuenta_jefe_o_suplente check (auth_user_id is null or tipo in ('jefe', 'medico_base')),
  add column requiere_segundo_factor boolean not null default false;
grant select (requiere_segundo_factor) on public.personal to authenticated;

-- ── Suplencias ─────────────────────────────────────────────────────────────────
create table public.suplencias_jefatura (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  desde date not null,
  hasta date not null,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  check (hasta >= desde)
);
create index suplencias_jefatura_persona on public.suplencias_jefatura (personal_id) where anulado_en is null;
create trigger tocar before update on public.suplencias_jefatura
  for each row execute function app.tocar_fila();

-- Solo médicos de base activos; una suplencia anulada no revive ni cambia de persona.
create or replace function app.validar_suplencia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if old.anulado_en is not null then
      raise exception 'Una suplencia anulada no se modifica' using errcode = 'P0001';
    end if;
    if new.personal_id is distinct from old.personal_id then
      raise exception 'La persona de una suplencia no cambia' using errcode = 'P0001';
    end if;
    if new.anulado_en is not null then
      new.anulado_en := now();
    end if;
  end if;
  if not exists (select from public.personal p
                  where p.id = new.personal_id and p.tipo = 'medico_base' and p.activo) then
    raise exception 'El suplente debe ser un médico de base activo' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger validar before insert or update on public.suplencias_jefatura
  for each row execute function app.validar_suplencia();

alter table public.suplencias_jefatura enable row level security;
alter table public.suplencias_jefatura force row level security;
revoke all on public.suplencias_jefatura from anon, authenticated;
grant select on public.suplencias_jefatura to authenticated;
grant insert (unidad_id, servicio_id, personal_id, desde, hasta) on public.suplencias_jefatura to authenticated;
grant update (desde, hasta, anulado_en) on public.suplencias_jefatura to authenticated;
create policy suplencias_leer_jefe on public.suplencias_jefatura for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
-- Solo el TITULAR (tipo jefe) nombra, cambia o anula: un suplente no se extiende a sí mismo.
create policy suplencias_alta_titular on public.suplencias_jefatura for insert to authenticated
  with check (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
              and (select (app.jefe()).tipo) = 'jefe');
create policy suplencias_editar_titular on public.suplencias_jefatura for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select (app.jefe()).tipo) = 'jefe')
  with check (servicio_id = (select app.servicio_id()));
call auditoria.activar('public.suplencias_jefatura', '{version}');

-- ── Segundo factor ─────────────────────────────────────────────────────────────
create table privado.segundo_factor_sesiones (
  sesion_auth uuid primary key,
  user_id uuid not null references auth.users (id),
  verificado_en timestamptz not null default now()
);
alter table privado.segundo_factor_sesiones enable row level security;
revoke all on privado.segundo_factor_sesiones from public, anon, authenticated;

-- Sesión de Auth de la petición (claim session_id del JWT que PostgREST deja en request.jwt.claims).
create or replace function app.sesion_auth_id() returns uuid
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  claims jsonb;
begin
  begin
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    return null;
  end;
  if coalesce(claims ->> 'session_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    return null;
  end if;
  return (claims ->> 'session_id')::uuid;
end $$;

-- El jefe autenticado: titular o suplente en su periodo, y con su segundo factor si lo requiere.
create or replace function app.jefe() returns public.personal
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.*
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_merida(now()) between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'))
$$;

-- Estado de la cuenta de quien llama (aunque aún no tenga el segundo factor): qué pantalla toca.
create or replace function app.fn_estado_cuenta()
returns table (personal_id uuid, nombre text, titular boolean, suplencia_vigente boolean,
               requiere_segundo_factor boolean, tiene_passkey boolean, verificada boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return query
    select p.id, p.nombre_completo, p.tipo = 'jefe',
           exists (select from public.suplencias_jefatura s
                    where s.personal_id = p.id and s.anulado_en is null
                      and app.fecha_merida(now()) between s.desde and s.hasta),
           p.requiere_segundo_factor,
           exists (select from privado.credenciales_webauthn c
                    where c.auth_user_id = auth.uid() and c.revocada_en is null),
           exists (select from privado.segundo_factor_sesiones v
                    where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                      and v.verificado_en > now() - interval '12 hours')
      from public.personal p
     where p.auth_user_id = auth.uid() and p.activo;
end $$;

-- Tras verificar la firma de la passkey (servidor, service_role).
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
  insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en)
  values (marcar_segundo_factor.sesion_auth, usuario, now())
  on conflict on constraint segundo_factor_sesiones_pkey do update set verificado_en = now()
   where v.user_id = excluded.user_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor', p.id, null, null, usuario);
end $$;

-- Uso de la passkey de la cuenta: misma regla del contador que la del dispositivo (0081).
create or replace function app.passkey_usada_cuenta(credencial text, usuario uuid, contador bigint)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  update privado.credenciales_webauthn c set contador = passkey_usada_cuenta.contador, usado_en = now()
   where c.id = credencial and c.auth_user_id = usuario and c.revocada_en is null
     and (passkey_usada_cuenta.contador > c.contador
          or (passkey_usada_cuenta.contador = 0 and c.contador = 0));
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- ── Enlace de instalación (un solo uso) ────────────────────────────────────────
create table privado.instalaciones_cuenta (
  id uuid primary key default gen_random_uuid(),
  personal_id uuid not null references public.personal (id),
  token_hash bytea not null unique check (length(token_hash) = 32),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '72 hours',
  usado_en timestamptz,
  anulado_en timestamptz
);
alter table privado.instalaciones_cuenta enable row level security;
revoke all on privado.instalaciones_cuenta from public, anon, authenticated;

-- Crea el enlace (anula los anteriores sin usar de esa persona). Solo jefe titular o médico de base.
create or replace function app.crear_instalacion_cuenta(persona uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  select * into p from public.personal x where x.id = persona and x.activo for no key update;
  if p.id is null or p.tipo not in ('jefe', 'medico_base') then
    raise exception 'Solo el jefe o un médico de base tienen cuenta' using errcode = '22023';
  end if;
  update privado.instalaciones_cuenta set anulado_en = now()
   where personal_id = persona and usado_en is null and anulado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.instalaciones_cuenta (personal_id, token_hash)
  values (persona, pg_catalog.sha256(convert_to(token, 'UTF8')));
  perform app.registrar_evento_acceso(p.servicio_id, 'instalacion_creada', persona);
  return token;
end $$;

-- Lo consume (una vez). Devuelve la persona y si ya tenía cuenta (entonces es un restablecimiento).
create or replace function app.consumir_instalacion_cuenta(token text)
returns table (personal_id uuid, nombre text, auth_user_id uuid)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i privado.instalaciones_cuenta;
begin
  update privado.instalaciones_cuenta x set usado_en = now()
   where x.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and x.usado_en is null and x.anulado_en is null and x.expira_en > now()
  returning * into i;
  if i.id is null then
    return;
  end if;
  return query select p.id, p.nombre_completo, p.auth_user_id from public.personal p
                where p.id = i.personal_id and p.activo;
end $$;

-- Sin consumir: ¿sirve todavía? (para pintar la pantalla antes de pedir la contraseña).
create or replace function app.instalacion_vigente(token text)
returns table (nombre text, restablecer boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.nombre_completo, p.auth_user_id is not null
    from privado.instalaciones_cuenta x join public.personal p on p.id = x.personal_id and p.activo
   where x.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and x.usado_en is null and x.anulado_en is null and x.expira_en > now()
$$;

-- Liga la cuenta de Auth recién creada a su persona, con segundo factor obligatorio.
create or replace function app.ligar_cuenta(persona uuid, usuario uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  update public.personal set auth_user_id = usuario, requiere_segundo_factor = true
   where id = persona and (auth_user_id is null or auth_user_id = usuario)
  returning * into p;
  if p.id is null then
    raise exception 'La persona ya tiene otra cuenta' using errcode = '23505';
  end if;
  perform app.registrar_evento_acceso(p.servicio_id, 'cuenta_instalada', persona, null, null, usuario);
end $$;

-- El titular crea la cuenta de su suplente (el servidor la pide con service_role tras verificar).
create or replace function app.fn_puede_instalar_suplente(persona uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (app.jefe()).tipo = 'jefe'
     and exists (select from public.personal p
                  where p.id = persona and p.servicio_id = app.servicio_id()
                    and p.tipo = 'medico_base' and p.activo)
$$;

-- Ejecución (0015; misma lista en 999).
revoke all on function app.validar_suplencia() from public, anon, authenticated;
revoke all on function app.sesion_auth_id() from public, anon;
revoke all on function app.fn_estado_cuenta() from public, anon;
revoke all on function app.marcar_segundo_factor(uuid, uuid) from public, anon, authenticated;
revoke all on function app.passkey_usada_cuenta(text, uuid, bigint) from public, anon, authenticated;
revoke all on function app.crear_instalacion_cuenta(uuid) from public, anon, authenticated;
revoke all on function app.consumir_instalacion_cuenta(text) from public, anon, authenticated;
revoke all on function app.instalacion_vigente(text) from public, anon, authenticated;
revoke all on function app.ligar_cuenta(uuid, uuid) from public, anon, authenticated;
revoke all on function app.fn_puede_instalar_suplente(uuid) from public, anon;
grant execute on function app.sesion_auth_id() to authenticated, service_role;
grant execute on function app.fn_estado_cuenta() to authenticated;
grant execute on function app.marcar_segundo_factor(uuid, uuid) to service_role;
grant execute on function app.passkey_usada_cuenta(text, uuid, bigint) to service_role;
grant execute on function app.crear_instalacion_cuenta(uuid) to service_role;
grant execute on function app.consumir_instalacion_cuenta(text) to service_role;
grant execute on function app.instalacion_vigente(text) to service_role;
grant execute on function app.ligar_cuenta(uuid, uuid) to service_role;
grant execute on function app.fn_puede_instalar_suplente(uuid) to authenticated;
