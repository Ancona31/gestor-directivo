-- 0804 · Acceso, passkeys por persona y reconocibles; olvido del PIN con huella (plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §1 «Passkeys por persona», §2 y §3.2, §3.3 y §3.6;
-- especificación docs/especificacion/acceso.md §2.2, §2.3 y §4.4).
--
-- 1. privado.credenciales_webauthn: la passkey es de su persona (personal_id), no de la sesión;
--    sesion_id queda solo como «dónde se registró». Check num_nonnulls(personal_id, auth_user_id)
--    = 1 (persona o cuenta del jefe). Cerrar un equipo no revoca la passkey; la baja sí (aquí) y
--    «Cerrar todos mis accesos» también (0806).
-- 2. privado.manejadores_webauthn: el userHandle opaco de cada persona (32 bytes aleatorios) para
--    registrar passkeys reconocibles (residentKey: 'required', userID = manejador). Único por
--    unidad.
-- 3. privado.retos_webauthn: propósitos nuevos 'entrada_passkey' (equipo nuevo, sin sesión: el
--    sujeto es un uuid aleatorio que el servidor guarda en una cookie httpOnly) y 'olvido_pin'.
-- 4. privado.actividad_sesiones.olvido_pin_hasta: la huella se verificó para cambiar el PIN
--    olvidado (5 min, un solo uso).
--
-- Funciones (firmas para la tanda 2b):
--
--   app.manejador_webauthn(p_sesion uuid) → bytea                          [solo service_role]
--     El userHandle de la persona de esa sesión personal vigente (lo crea la primera vez). Para
--     generateRegistrationOptions({ userID: manejador, residentKey: 'required' }). Sesión que no
--     es personal o no está vigente: 42501.
--
--   app.passkey_registrar(credencial, sesion, auth_user, llave, contador, transportes) → void
--     (misma firma de 0081)                                                [solo service_role]
--     Con sesión: la passkey queda de la persona de esa sesión, que no puede estar cerrada ni en
--     'requiere_pin'; si no, 42501. Desbloquea la sesión (registrarla exigió la huella).
--
--   app.passkeys_de(sesion, auth_user) → (id, llave_publica, contador, transportes)
--     (misma firma)                                                       [solo service_role]
--     Con sesión: TODAS las passkeys vigentes de la persona de esa sesión (no solo las registradas
--     en ella): allowCredentials para desbloquear y excludeCredentials para registrar.
--
--   app.passkey_usada(credencial text, sesion uuid, contador bigint) → boolean
--                                                                          [solo service_role]
--     Tras verificar la firma: guarda el contador y desbloquea la sesión si la passkey es de su
--     persona. false si no es suya, el contador no sube, la sesión está cerrada o en
--     'requiere_pin' (a los 30 días sin entrar solo abre el PIN). Sustituye a
--     app.passkey_usada_dispositivo (se retira).
--
--   app.persona_de_credencial(p_hospital text, p_credencial text)
--     → (personal_id uuid, llave_publica bytea, contador bigint, transportes text[], manejador bytea)
--                                                                          [solo service_role]
--     Entrada con passkey reconocible en un equipo nuevo: opciones SIN allowCredentials → la
--     respuesta trae el id de la credencial → esta función da la llave para verificar la firma (y
--     el manejador para compararlo con response.userHandle). Solo médicos de base y residentes de
--     un servicio activo de la unidad del código del hospital; si no, ninguna fila.
--
--   app.entrar_con_passkey(p_hospital text, p_credencial text, p_contador bigint, p_equipo bytea,
--                          p_navegador text, p_ip inet) → (resultado text, boleto text)
--                                                                          [solo service_role]
--     Tras verificar la firma con lo de persona_de_credencial. resultado:
--       'ok'         boleto de un solo uso (60 s) para app.canjear_boleto (origen 'passkey').
--       'no_valida'  credencial inexistente, revocada, de otra unidad o contador que no sube.
--       'terminado'  passkey válida pero el acceso de la persona terminó (baja o fin de rotación).
--     El tope del hospital no la frena (no hay PIN que adivinar). Error 22023: equipo inválido.
--
--   app.passkey_para_olvido(credencial text, sesion uuid, contador bigint) → boolean
--                                                                          [solo service_role]
--     «Olvidé mi PIN» en el propio teléfono: tras verificar la firma (reto con propósito
--     'olvido_pin'), autoriza a ESA sesión a crear un PIN nuevo durante 5 min, aunque esté
--     bloqueada o en 'requiere_pin'. false si la passkey no es de su persona, el contador no sube o
--     la sesión está cerrada.
--
--   app.fn_olvide_con_passkey(prehash text) → void                         [authenticated]
--     Con la autorización anterior vigente en la sesión que llama: PIN nuevo (v2), limpia fallos y
--     apagado, desbloquea la sesión, registra pin_definido («olvido con huella») y avisa a la
--     persona («¿No fuiste tú? Cerrar mis accesos», tipo de aviso 'pin_cambiado'). Sin
--     autorización (o ya usada o vencida): 42501. Prehash inválido: 22023.

-- ── 1. Passkeys de la persona ──────────────────────────────────────────────────
update privado.credenciales_webauthn c set personal_id = s.personal_declarado_id
  from public.sesiones_dispositivo s
 where c.sesion_id = s.id and c.personal_id is null and c.auth_user_id is null;
-- Una passkey de un equipo ya cerrado hoy no abre nada (solo servía en esa sesión); al volverse de
-- la persona abriría cualquier equipo nuevo: se revoca.
update privado.credenciales_webauthn c set revocada_en = now()
  from public.sesiones_dispositivo s
 where c.sesion_id = s.id and s.revocada_en is not null and c.revocada_en is null and c.auth_user_id is null;
alter table privado.credenciales_webauthn drop constraint credenciales_webauthn_check;
alter table privado.credenciales_webauthn
  add constraint credenciales_webauthn_dueno check (num_nonnulls(personal_id, auth_user_id) = 1);
create index credenciales_webauthn_persona on privado.credenciales_webauthn (personal_id) where revocada_en is null;

-- ── 2. userHandle por persona ──────────────────────────────────────────────────
create table privado.manejadores_webauthn (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  manejador bytea not null check (octet_length(manejador) = 32),
  creado_en timestamptz not null default now(),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index manejadores_webauthn_unidad on privado.manejadores_webauthn (unidad_id, manejador);
alter table privado.manejadores_webauthn enable row level security;
alter table privado.manejadores_webauthn force row level security;
revoke all on privado.manejadores_webauthn from public, anon, authenticated, service_role;

-- ── 3. Retos ───────────────────────────────────────────────────────────────────
alter table privado.retos_webauthn drop constraint retos_webauthn_proposito_check;
alter table privado.retos_webauthn add constraint retos_webauthn_proposito_check check (proposito in (
  'registro_dispositivo', 'desbloqueo_dispositivo', 'registro_cuenta', 'verificacion_cuenta',
  'entrada_passkey', 'olvido_pin'));

-- ── 4. Autorización de olvido ──────────────────────────────────────────────────
alter table privado.actividad_sesiones add column olvido_pin_hasta timestamptz;

-- ── Funciones ──────────────────────────────────────────────────────────────────
create or replace function app.manejador_webauthn(p_sesion uuid)
returns bytea
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  v_manejador bytea;
begin
  select * into s from public.sesiones_dispositivo x where x.id = p_sesion and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) <> 'vigente' then
    raise exception 'Solo desde tu propio equipo, desbloqueado' using errcode = '42501';
  end if;
  insert into privado.manejadores_webauthn (personal_id, unidad_id, servicio_id, manejador)
  values (s.personal_declarado_id, s.unidad_id, s.servicio_id, gen_random_bytes(32))
  on conflict (personal_id) do nothing;
  select m.manejador into v_manejador from privado.manejadores_webauthn m
   where m.personal_id = s.personal_declarado_id and m.unidad_id = s.unidad_id;
  return v_manejador;
end $$;

-- Parte de 0081: la sesión no puede estar cerrada ni en 'requiere_pin' (30 días sin entrar) para
-- registrar una passkey de su persona: la passkey abre cualquier equipo de esa persona. (Las
-- opciones de registro ya exigen el equipo desbloqueado: app.manejador_webauthn.)
create or replace function app.passkey_registrar(
  credencial text, sesion uuid, auth_user uuid, llave bytea, contador bigint, transportes text[]
) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  if sesion is not null then
    select * into s from public.sesiones_dispositivo x where x.id = sesion and x.revocada_en is null;
    if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) not in ('vigente', 'bloqueada') then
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

-- Parte de 0081: con sesión, las passkeys de su persona (de cualquier equipo).
create or replace function app.passkeys_de(sesion uuid, auth_user uuid)
returns table (id text, llave_publica bytea, contador bigint, transportes text[])
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.id, c.llave_publica, c.contador, c.transportes from privado.credenciales_webauthn c
   where c.revocada_en is null
     and ((passkeys_de.sesion is not null and c.auth_user_id is null
           and c.personal_id = (select x.personal_declarado_id from public.sesiones_dispositivo x
                                 where x.id = passkeys_de.sesion and x.nombre_fijo and x.revocada_en is null))
       or (passkeys_de.auth_user is not null and c.auth_user_id = passkeys_de.auth_user))
$$;

drop function app.passkey_usada_dispositivo(text, uuid, bigint);
create or replace function app.passkey_usada(credencial text, sesion uuid, contador bigint)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  n integer;
begin
  select * into s from public.sesiones_dispositivo x where x.id = passkey_usada.sesion and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) in ('cerrada', 'requiere_pin') then
    return false;
  end if;
  -- Contador de firmas: si el autenticador lo lleva, debe subir en cada uso (si no, la firma pudo
  -- copiarse). Con la fila tomada, dos usos simultáneos no pasan ambos. Las passkeys que siempre
  -- reportan 0 (muchas de plataforma) no tienen contador que comparar.
  update privado.credenciales_webauthn c set contador = passkey_usada.contador, usado_en = now()
   where c.id = passkey_usada.credencial and c.personal_id = s.personal_declarado_id
     and c.auth_user_id is null and c.revocada_en is null
     and (passkey_usada.contador > c.contador or (passkey_usada.contador = 0 and c.contador = 0));
  get diagnostics n = row_count;
  if n = 0 then
    return false;
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  values (s.id, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
  perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_passkey', s.personal_declarado_id, s.id);
  return true;
end $$;

create or replace function app.persona_de_credencial(p_hospital text, p_credencial text)
returns table (personal_id uuid, llave_publica bytea, contador bigint, transportes text[], manejador bytea)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
begin
  if v_unidad is null then
    return;
  end if;
  return query
    select p.id, c.llave_publica, c.contador, c.transportes, m.manejador
      from privado.credenciales_webauthn c
      join public.personal p on p.id = c.personal_id and p.unidad_id = v_unidad
                            and p.tipo in ('medico_base', 'residente')
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = v_unidad and sv.activo
      left join privado.manejadores_webauthn m on m.personal_id = p.id and m.unidad_id = v_unidad
     where c.id = p_credencial and c.auth_user_id is null and c.revocada_en is null;
end $$;

create or replace function app.entrar_con_passkey(p_hospital text, p_credencial text, p_contador bigint,
                                                  p_equipo bytea, p_navegador text, p_ip inet,
                                                  out resultado text, out boleto text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c privado.credenciales_webauthn;
  p public.personal;
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  if v_unidad is not null then
    select x.* into c
      from privado.credenciales_webauthn x
      join public.personal y on y.id = x.personal_id and y.unidad_id = v_unidad
                            and y.tipo in ('medico_base', 'residente')
      join public.servicios sv on sv.id = y.servicio_id and sv.unidad_id = v_unidad and sv.activo
     where x.id = p_credencial and x.auth_user_id is null and x.revocada_en is null
       for update of x;
  end if;
  if c.id is null or p_contador is null
     or not (p_contador > c.contador or (p_contador = 0 and c.contador = 0)) then
    resultado := 'no_valida';
    return;
  end if;
  update privado.credenciales_webauthn x set contador = p_contador, usado_en = now() where x.id = c.id;
  select * into p from public.personal x where x.id = c.personal_id;
  if not p.activo or (app.fin_de_acceso(p.id) is not null
                      and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    resultado := 'terminado';
    return;
  end if;
  resultado := 'ok';
  boleto := app.emitir_boleto(p.id, 'passkey', p_equipo, p_navegador, p_ip);
end $$;

create or replace function app.passkey_para_olvido(credencial text, sesion uuid, contador bigint)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  n integer;
begin
  select * into s from public.sesiones_dispositivo x where x.id = passkey_para_olvido.sesion and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    return false;
  end if;
  update privado.credenciales_webauthn c set contador = passkey_para_olvido.contador, usado_en = now()
   where c.id = passkey_para_olvido.credencial and c.personal_id = s.personal_declarado_id
     and c.auth_user_id is null and c.revocada_en is null
     and (passkey_para_olvido.contador > c.contador or (passkey_para_olvido.contador = 0 and c.contador = 0));
  get diagnostics n = row_count;
  if n = 0 then
    return false;
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, olvido_pin_hasta)
  values (s.id, now() + interval '5 minutes')
  on conflict (sesion_id) do update set olvido_pin_hasta = now() + interval '5 minutes';
  return true;
end $$;

create or replace function app.fn_olvide_con_passkey(prehash text)
returns void
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  n integer;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de dispositivo personal' using errcode = '42501';
  end if;
  if coalesce(prehash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PIN con formato inválido' using errcode = '22023';
  end if;
  -- Consume la autorización (un solo uso) y desbloquea el equipo.
  update privado.actividad_sesiones a
     set olvido_pin_hasta = null, actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null
   where a.sesion_id = s.id and a.olvido_pin_hasta > now();
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Primero confirma con tu huella o cara' using errcode = '42501';
  end if;
  insert into privado.pines as x (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
  values (s.personal_declarado_id, crypt(prehash, gen_salt('bf', 10)), 2, 1, null, now())
  on conflict (personal_id) do update
    set hash = excluded.hash, version = 2, pimienta_version = excluded.pimienta_version,
        apagado_en = null, actualizado_en = now();
  update privado.pin_fallos f
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = s.personal_declarado_id and f.servicio_id = s.servicio_id;
  perform app.registrar_evento_acceso(s.servicio_id, 'pin_definido', s.personal_declarado_id, s.id,
                                      'olvido con huella');
  perform app.fn_notificar(s.servicio_id, 'pin_cambiado', 'atencion', 'Cambiaste tu PIN',
    'pin_cambiado:' || s.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    '¿No fuiste tú? Cierra todos tus accesos.', s.personal_declarado_id, 'sesion_dispositivo', s.id);
end $$;

-- La baja (parte de la versión vigente) también revoca las passkeys de la persona.
create or replace function app.baja_cierra_accesos()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
begin
  update privado.enlaces_acceso set revocado_en = now()
   where personal_id = new.id and revocado_en is null;
  -- Sus dispositivos (enlace personal o nombre elegido en un dispositivo no compartido).
  update public.sesiones_dispositivo set revocada_en = now()
   where personal_declarado_id = new.id and revocada_en is null and not compartida;
  -- Sus passkeys (las de su persona; nunca la cuenta de un jefe).
  update privado.credenciales_webauthn set revocada_en = now()
   where personal_id = new.id and auth_user_id is null and revocada_en is null;
  -- La computadora del piso que tenía desbloqueada: sin su nombre y bloqueada al instante.
  for s in
    select x.id, x.servicio_id from public.sesiones_dispositivo x
     where x.personal_declarado_id = new.id and x.revocada_en is null and x.compartida
  loop
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    perform app.registrar_evento_acceso(s.servicio_id, 'terminar_piso', new.id, s.id, 'Baja de la persona');
  end loop;
  return null;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.manejador_webauthn(uuid) from public, anon, authenticated, service_role;
revoke all on function app.passkey_usada(text, uuid, bigint) from public, anon, authenticated, service_role;
revoke all on function app.persona_de_credencial(text, text) from public, anon, authenticated, service_role;
revoke all on function app.entrar_con_passkey(text, text, bigint, bytea, text, inet) from public, anon, authenticated, service_role;
revoke all on function app.passkey_para_olvido(text, uuid, bigint) from public, anon, authenticated, service_role;
revoke all on function app.fn_olvide_con_passkey(text) from public, anon, authenticated, service_role;
grant execute on function app.manejador_webauthn(uuid) to service_role;
grant execute on function app.passkey_usada(text, uuid, bigint) to service_role;
grant execute on function app.persona_de_credencial(text, text) to service_role;
grant execute on function app.entrar_con_passkey(text, text, bigint, bytea, text, inet) to service_role;
grant execute on function app.passkey_para_olvido(text, uuid, bigint) to service_role;
grant execute on function app.fn_olvide_con_passkey(text) to authenticated;
