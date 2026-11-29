-- Acceso del personal, parte 1: dispositivos (decisiones de Ángel del 30-nov-2026,
-- docs/decisiones/2026-11-30-acceso.md). Sobre el enlace por persona de 0050.
--
-- 1. Parámetros por servicio en configuracion_servicio.banderas (enteros; sin la clave valen los
--    de fábrica): dispositivos_por_persona (2), bloqueo_personal_min (15), bloqueo_piso_min (3),
--    sesion_inactiva_dias (30), rafaga_cambios (60) y rafaga_minutos (10).
-- 2. Máximo de dispositivos por persona: al canjear, si la persona llega al máximo, el enlace se
--    "agota" (agotado_en) y ya no canjea; solo vuelve a servir uno nuevo (el jefe regenera). El
--    canje toma ahora "for no key update" del enlace: dos canjes simultáneos del mismo enlace se
--    forman en fila y nunca pasan del máximo (regeneración, revocación y baja siguen esperando
--    igual que con el candado compartido de 0004). Volver a abrir el enlace en el MISMO
--    dispositivo (p_reemplaza) cierra la sesión anterior antes de contar.
-- 3. Dispositivo nuevo: entra y avisa al jefe y a la persona ("¿No fuiste tú? Cerrar").
-- 4. Bloqueo de verdad en el servidor: app.sesion() (la base de toda la RLS y de
--    app.exigir_captura) solo devuelve la sesión si está VIGENTE:
--      · cerrada: revocada, 30 días sin entrar, o persona con acceso vencido (rotante);
--      · bloqueada: dispositivo personal 15 min sin uso (o "Bloquear ahora"); computadora del
--        piso sin desbloqueo con PIN o 3 min sin uso (o "Terminar").
--    Una sesión bloqueada no lee ni escribe nada; para desbloquearse usa funciones propias que
--    leen la sesión por auth.uid() (0081). La actividad se marca con app.fn_marcar_actividad
--    (el proxy en cada petición y el cliente al interactuar), solo si la sesión está vigente.
-- 5. Computadora compartida del piso: enlace del servicio (ámbito personal, para_piso) cuya
--    sesión es "compartida": no tiene nombre hasta que alguien la desbloquea con nombre + PIN
--    (0081); lo capturado queda a nombre de quien desbloqueó (personal_declarado_id).
-- 6. Residentes rotantes: personal.acceso_hasta (opcional). Desde el día siguiente el acceso se
--    apaga: el canje lo rechaza, su sesión deja de valer y la tarea diaria revoca su enlace y
--    sus sesiones (y avisa al jefe una semana antes).
-- 7. eventos_acceso: registro de solo inserción de lo que pasa con el acceso (desbloqueos, PIN,
--    passkeys, dispositivos nuevos). Nunca guarda PIN ni llaves.
-- La actividad vive en privado.actividad_sesiones (no expuesto, sin bitácora: es un sello técnico
-- que cambia cada minuto; los desbloqueos y bloqueos quedan en eventos_acceso).

-- ── 1. Parámetros ──────────────────────────────────────────────────────────────
create or replace function app.parametro_acceso(servicio uuid, clave text, defecto integer)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select (c.banderas ->> clave)::integer
      from public.configuracion_servicio c
     where c.servicio_id = servicio
       and jsonb_typeof(c.banderas -> clave) = 'number'
       and (c.banderas ->> clave) ~ '^[1-9][0-9]{0,4}$'
  ), defecto)
$$;

-- ── Columnas nuevas ────────────────────────────────────────────────────────────
alter table privado.enlaces_acceso
  add column agotado_en timestamptz,
  add column para_piso boolean not null default false,
  add constraint enlaces_acceso_piso check (not para_piso or (ambito = 'personal' and personal_id is null));
drop index privado.enlaces_acceso_vigente_servicio;
create unique index enlaces_acceso_vigente_servicio
  on privado.enlaces_acceso (servicio_id, ambito, para_piso) where revocado_en is null and personal_id is null;

alter table public.sesiones_dispositivo add column compartida boolean not null default false;
alter table public.sesiones_dispositivo
  add constraint sesiones_compartida_sin_nombre_fijo check (not (compartida and nombre_fijo));

alter table public.personal add column acceso_hasta date;
grant select (acceso_hasta) on public.personal to authenticated;
grant insert (acceso_hasta), update (acceso_hasta) on public.personal to authenticated;

create table privado.actividad_sesiones (
  sesion_id uuid primary key references public.sesiones_dispositivo (id),
  actividad_en timestamptz not null default now(),
  bloqueada_en timestamptz,
  desbloqueada_en timestamptz
);
alter table privado.actividad_sesiones enable row level security;
revoke all on privado.actividad_sesiones from public, anon, authenticated;

-- ── 7. Eventos de acceso ───────────────────────────────────────────────────────
create table public.eventos_acceso (
  id bigint generated always as identity primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid references public.personal (id),
  sesion_id uuid,
  auth_user_id uuid,
  tipo text not null check (tipo in (
    'dispositivo_nuevo', 'enlace_agotado', 'dispositivo_cerrado_por_persona',
    'bloqueo_manual', 'desbloqueo_passkey', 'desbloqueo_pin', 'desbloqueo_piso', 'terminar_piso',
    'pin_definido', 'pin_fallido', 'pin_bloqueado', 'pin_desbloqueado_por_jefe',
    'pin_restablecido_por_jefe', 'passkey_registrada', 'acceso_vencido', 'sesion_inactiva_cerrada',
    'cuenta_instalada', 'segundo_factor', 'instalacion_creada')),
  detalle text check (length(detalle) <= 300),
  ocurrido_en timestamptz not null default clock_timestamp(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index eventos_acceso_servicio on public.eventos_acceso (servicio_id, ocurrido_en desc);
create index eventos_acceso_persona on public.eventos_acceso (personal_id, ocurrido_en desc);
create trigger inmutable before update or delete on public.eventos_acceso
  for each row execute function app.impedir_cambios();
alter table public.eventos_acceso enable row level security;
alter table public.eventos_acceso force row level security;
revoke all on public.eventos_acceso from anon, authenticated;
grant select on public.eventos_acceso to authenticated;
create policy eventos_acceso_jefe on public.eventos_acceso for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

create or replace function app.registrar_evento_acceso(
  p_servicio uuid, p_tipo text, p_personal uuid default null, p_sesion uuid default null,
  p_detalle text default null, p_auth_user uuid default null
) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, sesion_id, auth_user_id, tipo, detalle)
  select s.unidad_id, s.id, p_personal, p_sesion, p_auth_user, p_tipo, left(p_detalle, 300)
    from public.servicios s where s.id = p_servicio
$$;

-- ── 4. Estado de una sesión ────────────────────────────────────────────────────
-- 'vigente' | 'bloqueada' | 'cerrada'. Es la única regla: la usan app.sesion(), el proxy (a
-- través de app.fn_estado_sesion) y la tarea diaria.
create or replace function app.estado_de_sesion(s public.sesiones_dispositivo)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  hasta date;
begin
  if s.id is null or s.revocada_en is not null then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if ultima < now() - make_interval(days => app.parametro_acceso(s.servicio_id, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.nombre_fijo then
    select p.acceso_hasta into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null and hasta < app.fecha_merida(now()) then
      return 'cerrada';
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
    select p.acceso_hasta into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null and hasta < app.fecha_merida(now()) then
      return 'bloqueada';
    end if;
  end if;
  return 'vigente';
end $$;

-- La sesión de quien llama, solo si está vigente (cerrada o bloqueada = sin acceso a nada).
create or replace function app.sesion() returns public.sesiones_dispositivo
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.*
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
     and app.estado_de_sesion(s) = 'vigente'
$$;

-- Marca actividad (sin escribir más de una vez cada 15 s). No despierta una sesión bloqueada.
create or replace function app.fn_marcar_actividad()
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  estado text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return 'sin_sesion';
  end if;
  estado := app.estado_de_sesion(s);
  if estado = 'vigente' then
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en) values (s.id, now())
    on conflict (sesion_id) do update set actividad_en = now()
     where a.actividad_en < now() - interval '15 seconds';
  end if;
  return estado;
end $$;

-- Bloquear ahora ("Bloquear" en el teléfono, "Terminar" en la computadora del piso).
create or replace function app.fn_bloquear_ahora()
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null then
    return;
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
  on conflict (sesion_id) do update set bloqueada_en = now();
  if s.compartida then
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
    perform app.registrar_evento_acceso(s.servicio_id, 'terminar_piso', s.personal_declarado_id, s.id);
  else
    perform app.registrar_evento_acceso(s.servicio_id, 'bloqueo_manual', s.personal_declarado_id, s.id);
  end if;
end $$;

-- ── 2–3. Canje con máximo de dispositivos y aviso de dispositivo nuevo ─────────
drop function app.canjear_enlace(text, uuid, text, inet);
create or replace function app.canjear_enlace(
  token text, usuario uuid, navegador text, ip inet, reemplaza uuid default null
) returns public.sesiones_dispositivo
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  enlace privado.enlaces_acceso;
  sesion public.sesiones_dispositivo;
  persona public.personal;
  v_max integer;
  v_vigentes integer;
begin
  select e.* into enlace
    from privado.enlaces_acceso e
    join public.servicios s on s.id = e.servicio_id and s.activo
   where e.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and e.revocado_en is null
  -- Candado exclusivo del enlace: canjes simultáneos del mismo enlace se forman en fila (el
  -- máximo de dispositivos no se rebasa); regeneración, revocación y baja esperan a que termine.
     for no key update of e;
  if enlace.personal_id is not null then
    select * into persona from public.personal p where p.id = enlace.personal_id;
  end if;
  if enlace.id is null or enlace.agotado_en is not null
     or (enlace.personal_id is not null and (
           not persona.activo
           or (persona.acceso_hasta is not null and persona.acceso_hasta < app.fecha_merida(now()))
           or enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id))) then
    raise exception 'Enlace no válido' using errcode = '28000';
  end if;

  if not exists (select from auth.users u where u.id = usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;

  -- El mismo dispositivo que vuelve a abrir su enlace: la sesión anterior no cuenta.
  if reemplaza is not null then
    update public.sesiones_dispositivo
       set revocada_en = now()
     where id = reemplaza and enlace_id = enlace.id and revocada_en is null;
  end if;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id,
     nombre_fijo, compartida)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip, enlace.personal_id, enlace.personal_id is not null, enlace.para_piso)
  returning * into sesion;

  if enlace.personal_id is not null then
    v_max := app.parametro_acceso(enlace.servicio_id, 'dispositivos_por_persona', 2);
    select count(*) into v_vigentes from public.sesiones_dispositivo x
     where x.enlace_id = enlace.id and x.revocada_en is null;
    if v_vigentes >= v_max then
      update privado.enlaces_acceso set agotado_en = now() where id = enlace.id;
      perform app.registrar_evento_acceso(enlace.servicio_id, 'enlace_agotado', persona.id, sesion.id);
    end if;
    if reemplaza is null then
      perform app.registrar_evento_acceso(enlace.servicio_id, 'dispositivo_nuevo', persona.id, sesion.id,
                                          left(navegador, 200));
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        format('%s registró un dispositivo nuevo', persona.nombre_completo),
        'dispositivo_nuevo:' || sesion.id::text,
        format('Dispositivo %s de %s.', v_vigentes, v_max), null, 'sesion_dispositivo', sesion.id);
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        'Se registró un dispositivo nuevo con tu enlace',
        'dispositivo_nuevo_persona:' || sesion.id::text,
        '¿No fuiste tú? Cierra ese dispositivo.', persona.id, 'sesion_dispositivo', sesion.id);
    end if;
  end if;

  return sesion;
end $$;

-- Una sesión compartida no declara nombre: se desbloquea con nombre + PIN (0081).
create or replace function app.declarar_personal(personal uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actual public.sesiones_dispositivo;
begin
  select * into actual
    from public.sesiones_dispositivo s
   where s.id = auth.uid() and s.revocada_en is null;
  if actual.id is null or actual.ambito not in ('personal', 'quirofano')
     or app.estado_de_sesion(actual) <> 'vigente' then
    raise exception 'Sin sesión de dispositivo vigente' using errcode = '42501';
  end if;
  if actual.nombre_fijo then
    raise exception 'Este dispositivo es de una persona: su nombre no se cambia' using errcode = '42501';
  end if;
  if actual.compartida then
    raise exception 'En la computadora del piso se entra con nombre y PIN' using errcode = '42501';
  end if;
  if not exists (
    select from public.personal p
     where p.id = declarar_personal.personal and p.servicio_id = actual.servicio_id and p.activo
  ) then
    raise exception 'Personal no disponible en este servicio' using errcode = '42501';
  end if;
  update public.sesiones_dispositivo
     set personal_declarado_id = declarar_personal.personal, ultimo_uso_en = now()
   where id = actual.id and revocada_en is null;
end $$;

-- ── 5. Enlace de la computadora del piso ───────────────────────────────────────
create or replace function app.crear_enlace_piso(servicio uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  unidad uuid;
  token text;
begin
  select s.unidad_id into unidad from public.servicios s where s.id = servicio and s.activo
     for no key update;
  if unidad is null then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  update privado.enlaces_acceso e set revocado_en = now()
   where e.servicio_id = servicio and e.para_piso and e.revocado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, para_piso)
  values (servicio, unidad, 'personal', pg_catalog.sha256(convert_to(token, 'UTF8')), true);
  return token;
end $$;

create or replace function app.fn_crear_enlace_piso()
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe crea enlaces' using errcode = '42501';
  end if;
  return app.crear_enlace_piso(app.servicio_id());
end $$;

-- La regeneración de los enlaces compartidos (0050) no toca el de la computadora del piso.
create or replace function app.crear_enlace(servicio uuid, ambito public.ambito_acceso)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  unidad uuid;
  token text;
begin
  select s.unidad_id into unidad
    from public.servicios s where s.id = servicio and s.activo
     for no key update;
  if unidad is null then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  update privado.enlaces_acceso e
     set revocado_en = now()
   where e.servicio_id = servicio and e.ambito = crear_enlace.ambito
     and e.personal_id is null and not e.para_piso and e.revocado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash)
  values (servicio, unidad, crear_enlace.ambito, pg_catalog.sha256(convert_to(token, 'UTF8')));
  return token;
end $$;

-- Crear o regenerar el enlace de una persona: ahora también rechaza a quien ya no tiene acceso.
create or replace function app.crear_enlace_persona(persona uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  select * into p from public.personal x where x.id = persona for no key update;
  if p.id is null or not p.activo
     or (p.acceso_hasta is not null and p.acceso_hasta < app.fecha_merida(now())) then
    raise exception 'Persona no disponible en este servicio' using errcode = 'P0002';
  end if;
  if p.tipo = 'jefe' then
    raise exception 'El jefe entra con su cuenta, no con enlace' using errcode = '22023';
  end if;
  if not exists (select from public.servicios s where s.id = p.servicio_id and s.activo) then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  update privado.enlaces_acceso e set revocado_en = now()
   where e.personal_id = persona and e.revocado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
  values (p.servicio_id, p.unidad_id, 'personal', pg_catalog.sha256(convert_to(token, 'UTF8')), p.id);
  return token;
end $$;

-- Enlaces personales vigentes: ahora dicen si ya se agotaron (llegó al máximo).
drop function app.enlaces_del_personal();
create or replace function app.enlaces_del_personal()
returns table (personal_id uuid, creado_en timestamptz, dispositivos integer, agotado boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select e.personal_id, e.creado_en,
           (select count(*)::integer from public.sesiones_dispositivo s
             where s.enlace_id = e.id and s.revocada_en is null),
           e.agotado_en is not null
      from privado.enlaces_acceso e
     where e.servicio_id = app.servicio_id() and e.personal_id is not null and e.revocado_en is null;
end $$;

-- ── Lo que ve la persona de sus dispositivos ───────────────────────────────────
create or replace function app.mis_dispositivos()
returns table (sesion_id uuid, navegador text, creado_en timestamptz, ultimo_uso timestamptz, es_este boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
begin
  if yo.id is null or not yo.nombre_fijo then
    return;
  end if;
  return query
    select s.id, s.navegador, s.creado_en,
           greatest(s.ultimo_uso_en, a.actividad_en, a.desbloqueada_en), s.id = yo.id
      from public.sesiones_dispositivo s
      left join privado.actividad_sesiones a on a.sesion_id = s.id
     where s.personal_declarado_id = yo.personal_declarado_id and s.nombre_fijo
       and s.revocada_en is null
     order by s.creado_en;
end $$;

-- "¿No fuiste tú? Cerrar": la persona cierra uno de SUS dispositivos (no otro ajeno).
create or replace function app.fn_cerrar_mi_dispositivo(sesion uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  n integer;
begin
  if yo.id is null or not yo.nombre_fijo then
    raise exception 'Solo desde tu propio dispositivo' using errcode = '42501';
  end if;
  update public.sesiones_dispositivo s set revocada_en = now()
   where s.id = fn_cerrar_mi_dispositivo.sesion and s.personal_declarado_id = yo.personal_declarado_id
     and s.nombre_fijo and s.revocada_en is null;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.registrar_evento_acceso(yo.servicio_id, 'dispositivo_cerrado_por_persona',
                                        yo.personal_declarado_id, fn_cerrar_mi_dispositivo.sesion);
  end if;
  return n > 0;
end $$;

-- ── 6. Tarea diaria del acceso ─────────────────────────────────────────────────
-- Cierra sesiones de 30 días sin entrar y de personas con acceso vencido, revoca sus enlaces y
-- avisa al jefe una semana antes del fin de una rotación. Idempotente.
create or replace function app.mantener_accesos()
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  hoy date := app.fecha_merida(now());
  r record;
  n integer := 0;
begin
  for r in
    select s.* from public.sesiones_dispositivo s
     where s.revocada_en is null and app.estado_de_sesion(s) = 'cerrada'
  loop
    update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
    perform app.registrar_evento_acceso(r.servicio_id,
      case when r.nombre_fijo and exists (select from public.personal p
                                           where p.id = r.personal_declarado_id and p.acceso_hasta < hoy)
           then 'acceso_vencido' else 'sesion_inactiva_cerrada' end,
      r.personal_declarado_id, r.id);
    n := n + 1;
  end loop;

  update privado.enlaces_acceso e set revocado_en = now()
    from public.personal p
   where e.personal_id = p.id and e.revocado_en is null and p.acceso_hasta < hoy;

  for r in
    select p.* from public.personal p
     where p.activo and p.acceso_hasta between hoy and hoy + 7
  loop
    perform app.fn_notificar(r.servicio_id, 'rotante_por_vencer', 'atencion',
      format('El acceso de %s termina el %s', r.nombre_completo, to_char(r.acceso_hasta, 'DD/MM/YYYY')),
      'rotante_por_vencer:' || r.id::text || ':' || r.acceso_hasta::text,
      'Si sigue en el servicio, cambia su fecha de fin en la plantilla.', null, 'personal', r.id);
  end loop;
  return n;
end $$;

-- ── Ejecución (0015; misma lista en 999) ───────────────────────────────────────
revoke all on function app.parametro_acceso(uuid, text, integer) from public, anon, authenticated;
revoke all on function app.registrar_evento_acceso(uuid, text, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function app.estado_de_sesion(public.sesiones_dispositivo) from public, anon, authenticated;
revoke all on function app.fn_marcar_actividad() from public, anon;
revoke all on function app.fn_bloquear_ahora() from public, anon;
revoke all on function app.canjear_enlace(text, uuid, text, inet, uuid) from public, anon, authenticated;
revoke all on function app.crear_enlace_piso(uuid) from public, anon, authenticated;
revoke all on function app.fn_crear_enlace_piso() from public, anon;
revoke all on function app.enlaces_del_personal() from public, anon;
revoke all on function app.mis_dispositivos() from public, anon;
revoke all on function app.fn_cerrar_mi_dispositivo(uuid) from public, anon;
revoke all on function app.mantener_accesos() from public, anon, authenticated;
grant execute on function app.fn_marcar_actividad() to authenticated;
grant execute on function app.fn_bloquear_ahora() to authenticated;
grant execute on function app.canjear_enlace(text, uuid, text, inet, uuid) to service_role;
grant execute on function app.crear_enlace_piso(uuid) to service_role;
grant execute on function app.fn_crear_enlace_piso() to authenticated;
grant execute on function app.enlaces_del_personal() to authenticated;
grant execute on function app.mis_dispositivos() to authenticated;
grant execute on function app.fn_cerrar_mi_dispositivo(uuid) to authenticated;
grant execute on function app.mantener_accesos() to service_role;
