-- Enlace de acceso por persona (decisión de Ángel, entrevista del 29-nov-2026,
-- docs/decisiones/2026-11-29-embudos.md): cada persona de la plantilla tiene su propio enlace;
-- quien lo canjea queda ligado a ESA persona (desaparece "elige tu nombre"); dar de baja,
-- revocar o regenerar el enlace de alguien cierra solo sus dispositivos.
--
-- 1. privado.enlaces_acceso.personal_id: enlace de una persona (solo ámbito 'personal'). Los
--    enlaces de dispositivos compartidos (quirófano, kiosko, pantalla) siguen siendo por
--    servicio y ámbito. Un enlace vigente por persona y uno por servicio y ámbito compartido.
-- 2. El enlace de personal POR SERVICIO deja de emitirse desde la app. Esta migración revoca los
--    vigentes (y, por el disparador de 0004, sus sesiones): en staging y en la semilla nadie
--    queda entrando con un enlace compartido. app.crear_enlace(servicio, 'personal') se conserva
--    solo por compatibilidad de las pruebas SQL de otros equipos; ninguna ruta lo llama.
-- 3. sesiones_dispositivo.nombre_fijo: la sesión de un enlace personal nace con su persona y
--    no la puede cambiar (ni con app.declarar_personal ni por update).
-- 4. Funciones del jefe (con su sesión, sin la clave de servicio, auditadas a su nombre):
--    app.fn_crear_enlace_persona (crear o regenerar: revoca el anterior y sus dispositivos;
--    el enlace en claro se devuelve una sola vez), app.fn_revocar_enlace_persona y
--    app.enlaces_del_personal (quién tiene enlace vigente, desde cuándo y con cuántos
--    dispositivos). "Cerrar sus dispositivos" sigue siendo el update de sesiones de 0005.
-- 5. Baja lógica (personal.activo = false): revoca su enlace y cierra todos sus dispositivos.
-- 6. privado.enlaces_acceso entra a la auditoría (sin token_hash, columna reservada).
-- 7. Caducidad del enlace personal: parámetro apagado (banderas.enlace_caducidad_dias).
--
-- Carreras (concurrencia_acceso.sh): el canje sigue tomando "for share" del enlace (0004), la
-- creación toma el candado de la fila de la persona y la baja revoca por update del enlace, así
-- que canje, regeneración y baja simultáneos se forman en fila y nunca queda una sesión vigente
-- colgando de un enlace revocado ni de una persona inactiva.

-- ── 1. Enlace de una persona ───────────────────────────────────────────────────
alter table privado.enlaces_acceso add column personal_id uuid;
alter table privado.enlaces_acceso
  add constraint enlaces_acceso_persona_fk foreign key (personal_id, servicio_id)
    references public.personal (id, servicio_id),
  add constraint enlaces_acceso_persona_solo_personal check (personal_id is null or ambito = 'personal');

drop index privado.enlaces_acceso_vigente;
create unique index enlaces_acceso_vigente_servicio
  on privado.enlaces_acceso (servicio_id, ambito) where revocado_en is null and personal_id is null;
create unique index enlaces_acceso_vigente_persona
  on privado.enlaces_acceso (personal_id) where revocado_en is null and personal_id is not null;

-- ── 2. Enlaces de personal por servicio: se revocan (sus sesiones caen en cascada) ──────────
update privado.enlaces_acceso
   set revocado_en = now()
 where ambito = 'personal' and personal_id is null and revocado_en is null;

-- La regeneración de un enlace compartido no toca los enlaces personales.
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
     and e.personal_id is null and e.revocado_en is null;

  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash)
  values (servicio, unidad, crear_enlace.ambito, pg_catalog.sha256(convert_to(token, 'UTF8')));
  return token;
end $$;

-- ── 3. Sesión ligada a su persona ──────────────────────────────────────────────
alter table public.sesiones_dispositivo add column nombre_fijo boolean not null default false;
alter table public.sesiones_dispositivo
  add constraint sesiones_nombre_fijo_con_persona check (not nombre_fijo or personal_declarado_id is not null);

create or replace function app.sesion_nombre_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.nombre_fijo is distinct from old.nombre_fijo
     or (old.nombre_fijo and new.personal_declarado_id is distinct from old.personal_declarado_id) then
    raise exception 'El dispositivo está ligado a su persona; su nombre no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger nombre_fijo before update on public.sesiones_dispositivo
  for each row execute function app.sesion_nombre_fijo();

-- Caducidad del enlace personal: APAGADA por omisión (decisión del dueño, 29-nov: el enlace vive
-- hasta que el jefe lo regenera o le quita el acceso). Se enciende con la bandera
-- configuracion_servicio.banderas.enlace_caducidad_dias (entero de 1 a 9999, p. ej. 30). Sin
-- bandera o con otro valor: sin caducidad. Solo afecta al canje (las sesiones abiertas siguen).
create or replace function app.caducidad_enlace(servicio uuid) returns interval
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select make_interval(days => (c.banderas ->> 'enlace_caducidad_dias')::integer)
      from public.configuracion_servicio c
     where c.servicio_id = servicio
       and jsonb_typeof(c.banderas -> 'enlace_caducidad_dias') = 'number'
       and (c.banderas ->> 'enlace_caducidad_dias') ~ '^[1-9][0-9]{0,3}$'
  ), interval '1000 years')
$$;

-- Canje: un enlace personal crea la sesión ya con su persona (que debe estar activa).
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
  -- Candado compartido (0004): regeneración, revocación y baja esperan a que el canje termine,
  -- y el canje que llega después ve el enlace ya revocado.
     for share of e;
  if enlace.id is null
     or (enlace.personal_id is not null and not exists (
           select from public.personal p where p.id = enlace.personal_id and p.activo))
     or (enlace.personal_id is not null
         and enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id)) then
    raise exception 'Enlace no válido' using errcode = '28000';
  end if;

  if not exists (select from auth.users u where u.id = usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id, nombre_fijo)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip, enlace.personal_id, enlace.personal_id is not null)
  returning * into sesion;

  return sesion;
end $$;

-- Declarar nombre: solo en dispositivos compartidos (o sesiones heredadas sin persona fija).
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
  if actual.nombre_fijo then
    raise exception 'Este dispositivo es de una persona: su nombre no se cambia' using errcode = '42501';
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

-- ── 4. Funciones del jefe ──────────────────────────────────────────────────────
-- Núcleo: crea (o regenera) el enlace de una persona activa. Revoca el anterior (sus
-- dispositivos quedan fuera). Devuelve el token en claro una sola vez. Solo service_role (como
-- app.crear_enlace): lo usan el jefe a través de app.fn_crear_enlace_persona, la semilla local y
-- las pruebas.
create or replace function app.crear_enlace_persona(persona uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  -- Candado de la persona: dos regeneraciones simultáneas se forman en fila, y una baja
  -- simultánea espera (o la creación ve a la persona ya inactiva).
  select * into p from public.personal x where x.id = persona for no key update;
  if p.id is null or not p.activo then
    raise exception 'Persona no disponible en este servicio' using errcode = 'P0002';
  end if;
  if p.tipo = 'jefe' then
    raise exception 'El jefe entra con su cuenta, no con enlace' using errcode = '22023';
  end if;
  if not exists (select from public.servicios s where s.id = p.servicio_id and s.activo) then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;

  update privado.enlaces_acceso e
     set revocado_en = now()
   where e.personal_id = persona and e.revocado_en is null;

  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
  values (p.servicio_id, p.unidad_id, 'personal', pg_catalog.sha256(convert_to(token, 'UTF8')), p.id);
  return token;
end $$;

-- El jefe, con su sesión: solo personas de su servicio (la bitácora lo registra a su nombre).
create or replace function app.fn_crear_enlace_persona(persona uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe crea enlaces' using errcode = '42501';
  end if;
  if not exists (select from public.personal p where p.id = persona and p.servicio_id = app.servicio_id()) then
    raise exception 'Persona no disponible en este servicio' using errcode = 'P0002';
  end if;
  return app.crear_enlace_persona(persona);
end $$;

-- Revoca el enlace de una persona (sus dispositivos de ese enlace quedan fuera). Devuelve
-- cuántos dispositivos se cerraron.
create or replace function app.fn_revocar_enlace_persona(persona uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_enlace uuid;
  v_cerradas integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe revoca enlaces' using errcode = '42501';
  end if;
  select e.id into v_enlace from privado.enlaces_acceso e
   where e.personal_id = persona and e.servicio_id = v_servicio and e.revocado_en is null
     for update;
  if v_enlace is null then
    return 0;
  end if;
  select count(*) into v_cerradas from public.sesiones_dispositivo s
   where s.enlace_id = v_enlace and s.revocada_en is null;
  update privado.enlaces_acceso set revocado_en = now() where id = v_enlace;
  return v_cerradas;
end $$;

-- Enlaces personales vigentes del servicio (sin la huella): para la ficha de cada persona.
create or replace function app.enlaces_del_personal()
returns table (personal_id uuid, creado_en timestamptz, dispositivos integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select e.personal_id, e.creado_en,
           (select count(*)::integer from public.sesiones_dispositivo s
             where s.enlace_id = e.id and s.revocada_en is null)
      from privado.enlaces_acceso e
     where e.servicio_id = app.servicio_id() and e.personal_id is not null and e.revocado_en is null;
end $$;

-- ── 5. Baja lógica: fuera su enlace y todos sus dispositivos ───────────────────
create or replace function app.baja_cierra_accesos() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update privado.enlaces_acceso set revocado_en = now()
   where personal_id = new.id and revocado_en is null;
  update public.sesiones_dispositivo set revocada_en = now()
   where personal_declarado_id = new.id and revocada_en is null;
  return null;
end $$;

create trigger baja_cierra_accesos after update of activo on public.personal
  for each row when (old.activo and not new.activo)
  execute function app.baja_cierra_accesos();

-- ── 6. Auditoría de los enlaces (token_hash es columna reservada: nunca se guarda) ──────
call auditoria.activar('privado.enlaces_acceso');

-- Ejecución (0015; misma lista en 999).
revoke all on function app.sesion_nombre_fijo() from public, anon, authenticated;
revoke all on function app.caducidad_enlace(uuid) from public, anon, authenticated;
revoke all on function app.baja_cierra_accesos() from public, anon, authenticated;
revoke all on function app.crear_enlace_persona(uuid) from public, anon, authenticated;
revoke all on function app.fn_crear_enlace_persona(uuid) from public, anon;
revoke all on function app.fn_revocar_enlace_persona(uuid) from public, anon;
revoke all on function app.enlaces_del_personal() from public, anon;
grant execute on function app.crear_enlace_persona(uuid) to service_role;
grant execute on function app.fn_crear_enlace_persona(uuid) to authenticated;
grant execute on function app.fn_revocar_enlace_persona(uuid) to authenticated;
grant execute on function app.enlaces_del_personal() to authenticated;
-- crear_enlace, canjear_enlace y declarar_personal conservan sus permisos de 0004/0015
-- (create or replace no los cambia).
