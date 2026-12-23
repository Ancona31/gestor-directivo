-- 0993 · Quirófano, etapa 4 (E4C): enlace público de la programación (especificación §6.7 y §6.6
-- «enlace público»; origen §12: «el enlace público no debe llevar clave… se renueve cada
-- colegiada… antes del cierre efectivamente no muestra nada»; plan técnico §1.6, §2.3 y §8.3).
--
-- 1. privado.colegiada_enlaces: uno vigente por ciclo. La base guarda SOLO el sha256 del token.
--    El token no es aleatorio puro: el servidor lo deriva con su secreto (HMAC del id del enlace;
--    src/lib/servidor/privilegiado/enlace-colegiada.ts), así el moderador puede volver a copiarlo
--    sin que la base lo sepa nunca; `version_clave` dice con qué secreto se derivó. Caduca solo al
--    terminar el último día que cubre la colegiada (00:00 del día siguiente en la zona de la
--    unidad). «Apagar» y «Cambiar» no borran: apagan.
-- 2. public.quirofano_unidad.enlace_envio_automatico: «Enviar solo al cerrar la colegiada»
--    (encendido de fábrica). El envío lo hace la sesión de Telegram (encargo); aquí solo el dato y
--    los destinatarios (app.colegiada_destinatarios_enlace, 0991).
--
-- Firmas:
--   app.enlace_publico_de(p_ciclo uuid) → jsonb                                 [moderador]
--     {ciclo_id, cerrada, envio_automatico, destinatarios, enlace: {id, version_clave, creado_en,
--      caduca_en} | null, caducado}
--   app.fn_enlace_publico(p_accion text, p_ciclo uuid, p_id uuid default null, p_hash bytea default null,
--                         p_version integer default null) → jsonb                [moderador]
--     'crear' (si ya hay uno vigente, ese), 'cambiar' (apaga el vigente y crea otro), 'apagar'.
--     Devuelve lo mismo que app.enlace_publico_de.
--   app.fn_enlace_envio_automatico(p_encendido boolean) → boolean               [moderador]
--   app.programacion_publica(p_hash bytea, p_ip text) → jsonb                   [SOLO service_role]
--     {estado: 'no_disponible' | 'espera' | 'sin_autorizar' | 'publicada', …}. Inexistente, apagado
--     y caducado responden IGUAL (no se puede saber cuál). Antes del cierre, nada más el estado.
--     Publicada: {unidad, desde, hasta, zona, autorizada_en, autorizada_por, caduca_en, turnos,
--     salas [nombre], cirugias, cambios}. Cada cirugía: clave opaca, paciente, NSS, agregado, edad,
--     diagnóstico y su CIE-10, operación y su CIE-9, cirujano, sangre, servicio (abreviatura,
--     nombre, color), sala (nombre), fecha, turno, horas, duración y si se canceló después del
--     cierre. Cada cambio posterior: clave de su cirugía, tipo, cuándo, motivo, antes y después
--     (sala, fecha y horas), paciente y servicio. Nada más: ni ids internos, ni cama, ni material,
--     ni teléfonos, ni quién hizo el cambio. Freno por origen: 120 lecturas por minuto y 20 enlaces
--     que no sirven cada 10 minutos. Anota cada lectura publicada.

-- ── 1. Tablas ──────────────────────────────────────────────────────────────────────────────────
alter table public.quirofano_unidad add column enlace_envio_automatico boolean not null default true;

create table privado.colegiada_enlaces (
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  ciclo_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  apagado_en timestamptz,
  apagado_por uuid references public.personal (id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  check (caduca_en > creado_en - interval '1 day')
);
create unique index colegiada_enlaces_vigente on privado.colegiada_enlaces (unidad_id, ciclo_id)
  where apagado_en is null;
alter table privado.colegiada_enlaces enable row level security;
alter table privado.colegiada_enlaces force row level security;
revoke all on privado.colegiada_enlaces from public, anon, authenticated, service_role;

-- ── 2. Piezas internas ─────────────────────────────────────────────────────────────────────────
-- Cuándo caduca el enlace de un ciclo: 00:00 del día siguiente al último que cubre.
create or replace function app.colegiada_enlace_caduca(c public.colegiada_ciclos) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.instante_en_unidad(c.unidad_id, upper(c.rango), 0)
$$;
revoke all on function app.colegiada_enlace_caduca(public.colegiada_ciclos) from public, anon, authenticated, service_role;

create or replace function app.colegiada_enlace_json(p_unidad uuid, c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'ciclo_id', c.id, 'cerrada', c.cerrada_en is not null,
    'caducado', app.colegiada_enlace_caduca(c) <= now(),
    'caduca_en', app.colegiada_enlace_caduca(c),
    'envio_automatico', coalesce((select q.enlace_envio_automatico from public.quirofano_unidad q
                                   where q.unidad_id = p_unidad), true),
    'destinatarios', jsonb_array_length(app.colegiada_destinatarios_enlace(p_unidad)),
    'enlace', (select jsonb_build_object('id', e.id, 'version_clave', e.version_clave, 'creado_en', e.creado_en,
                                         'caduca_en', e.caduca_en)
                 from privado.colegiada_enlaces e
                where e.unidad_id = p_unidad and e.ciclo_id = c.id and e.apagado_en is null
                  and e.caduca_en > now()))
$$;
revoke all on function app.colegiada_enlace_json(uuid, public.colegiada_ciclos) from public, anon, authenticated, service_role;

-- ── 3. Del moderador ───────────────────────────────────────────────────────────────────────────
create or replace function app.enlace_publico_de(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  c public.colegiada_ciclos;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = m.unidad_id;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  return app.colegiada_enlace_json(m.unidad_id, c);
end $$;
revoke all on function app.enlace_publico_de(uuid) from public, anon, authenticated, service_role;
grant execute on function app.enlace_publico_de(uuid) to authenticated;

create or replace function app.fn_enlace_publico(p_accion text, p_ciclo uuid, p_id uuid default null,
                                                 p_hash bytea default null, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  c public.colegiada_ciclos;
  v_vigente uuid;
begin
  if p_accion is null or p_accion not in ('crear', 'cambiar', 'apagar') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = m.unidad_id for update;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  select e.id into v_vigente from privado.colegiada_enlaces e
   where e.unidad_id = m.unidad_id and e.ciclo_id = c.id and e.apagado_en is null
     for update;
  if p_accion in ('apagar', 'cambiar') and v_vigente is not null then
    update privado.colegiada_enlaces set apagado_en = now(), apagado_por = m.id
     where id = v_vigente and unidad_id = m.unidad_id;
  end if;
  if p_accion = 'cambiar' or (p_accion = 'crear' and v_vigente is null) then
    if app.colegiada_enlace_caduca(c) <= now() then
      raise exception 'La semana de esa colegiada ya terminó' using errcode = 'P0001';
    end if;
    if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null
       or p_version not between 1 and 32767 then
      raise exception 'Enlace inválido' using errcode = '22023';
    end if;
    insert into privado.colegiada_enlaces (id, unidad_id, servicio_id, ciclo_id, token_hash, version_clave,
                                           creado_por, caduca_en)
    values (p_id, m.unidad_id, c.servicio_id, c.id, p_hash, p_version, m.id, app.colegiada_enlace_caduca(c));
  end if;
  return app.colegiada_enlace_json(m.unidad_id, c);
end $$;
revoke all on function app.fn_enlace_publico(text, uuid, uuid, bytea, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_enlace_publico(text, uuid, uuid, bytea, integer) to authenticated;

create or replace function app.fn_enlace_envio_automatico(p_encendido boolean) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
begin
  if p_encendido is null then
    raise exception 'Falta si se envía o no' using errcode = '22023';
  end if;
  update public.quirofano_unidad q set enlace_envio_automatico = p_encendido
   where q.unidad_id = m.unidad_id and q.enlace_envio_automatico is distinct from p_encendido;
  if not exists (select from public.quirofano_unidad q where q.unidad_id = m.unidad_id) then
    raise exception 'El quirófano del hospital aún no se estrena' using errcode = 'P0001';
  end if;
  return p_encendido;
end $$;
revoke all on function app.fn_enlace_envio_automatico(boolean) from public, anon, authenticated, service_role;
grant execute on function app.fn_enlace_envio_automatico(boolean) to authenticated;

-- La clave opaca de una cirugía en un enlace. Interna.
create or replace function app.colegiada_clave_publica(p_token_hash bytea, p_programacion uuid) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select left(encode(sha256(p_token_hash || uuid_send(p_programacion)), 'hex'), 16)
$$;
revoke all on function app.colegiada_clave_publica(bytea, uuid) from public, anon, authenticated, service_role;

-- ── 4. La página pública (solo el servidor, después de validar la forma del token) ─────────────
create or replace function app.programacion_publica(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_origen text := coalesce(app.origen_de_ip(case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end), 'sin_ip');
  e privado.colegiada_enlaces;
  c public.colegiada_ciclos;
  v_tablero jsonb;
begin
  -- Primero el freno: lecturas por origen.
  if not app.registrar_intento('programacion_publica:' || v_origen, 120, interval '1 minute') then
    return jsonb_build_object('estado', 'espera');
  end if;
  if app.cuenta_reciente('programacion_publica_fallo:' || v_origen, interval '10 minutes') >= 20 then
    return jsonb_build_object('estado', 'espera');
  end if;
  if p_hash is not null and length(p_hash) = 32 then
    select * into e from privado.colegiada_enlaces x where x.token_hash = p_hash;
  end if;
  if e.id is not null then
    select * into c from public.colegiada_ciclos x where x.id = e.ciclo_id and x.unidad_id = e.unidad_id;
  end if;
  if e.id is null or e.apagado_en is not null or e.caduca_en <= now() or c.id is null then
    perform app.sumar_al_minuto('programacion_publica_fallo:' || v_origen);
    return jsonb_build_object('estado', 'no_disponible');
  end if;
  if c.cerrada_en is null then
    return jsonb_build_object('estado', 'sin_autorizar');
  end if;
  v_tablero := app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, c.cerrada_en);
  insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, ambito, ip, contexto_origen)
  values (c.unidad_id, c.servicio_id, 'colegiada_enlace', e.id, 'ver', 'enlace_publico',
          case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end, 'programacion_publica');
  -- Nada de ids internos: cada cirugía lleva una `clave` opaca y estable solo para ESTE enlace
  -- (sha256 del hash del token y del id), con la que la página guarda su palomita y resalta sus
  -- cambios. La sala va por su nombre.
  return jsonb_build_object(
    'estado', 'publicada',
    'unidad', (select u.nombre from public.unidades u where u.id = c.unidad_id),
    'desde', lower(c.rango), 'hasta', upper(c.rango) - 1, 'zona', app.zona_horaria_unidad(c.unidad_id),
    'autorizada_en', c.cerrada_en,
    'autorizada_por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
    'caduca_en', e.caduca_en,
    'turnos', v_tablero -> 'turnos',
    'salas', (select coalesce(jsonb_agg(s ->> 'nombre' order by (s ->> 'orden')::integer, s ->> 'nombre'), '[]')
                from jsonb_array_elements(v_tablero -> 'salas') s),
    'cirugias', (select coalesce(jsonb_agg(jsonb_build_object(
                     'clave', app.colegiada_clave_publica(e.token_hash, (x ->> 'id')::uuid),
                     'paciente', x -> 'paciente', 'nss', x -> 'nss', 'agregado', x -> 'agregado',
                     'edad', x -> 'edad', 'diagnostico', x -> 'diagnostico',
                     'diagnostico_cie10', x -> 'diagnostico_cie10', 'procedimiento', x -> 'procedimiento',
                     'procedimiento_cie9', x -> 'procedimiento_cie9', 'cirujano', x -> 'cirujano',
                     'sangre', x -> 'sangre', 'sala', s.nombre, 'fecha', x -> 'fecha', 'turno', x -> 'turno',
                     'hora_inicio', x -> 'hora_inicio', 'hora_fin', x -> 'hora_fin',
                     'duracion_min', x -> 'duracion_min', 'cancelada', x -> 'cancelada',
                     'servicio', (x -> 'servicio') - 'id')
                   order by x ->> 'fecha', x ->> 'hora_inicio', s.nombre), '[]')
                   from jsonb_array_elements(v_tablero -> 'cirugias') x
                   join public.salas s on s.id = (x ->> 'sala_id')::uuid and s.unidad_id = c.unidad_id
                  where x ->> 'estado' = 'programada' or (x ->> 'cancelada')::boolean),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'clave', app.colegiada_clave_publica(e.token_hash, (k ->> 'programacion_id')::uuid),
                    'tipo', k -> 'tipo', 'en', k -> 'en', 'motivo', k -> 'motivo',
                    'antes', k -> 'antes', 'despues', k -> 'despues', 'paciente', k -> 'paciente',
                    'servicio', k -> 'servicio') order by k ->> 'en'), '[]')
                  from jsonb_array_elements(app.colegiada_cambios_posteriores(c.unidad_id, c.id, c.cerrada_en, null)) k));
end $$;
revoke all on function app.programacion_publica(bytea, text) from public, anon, authenticated, service_role;
grant execute on function app.programacion_publica(bytea, text) to service_role;
