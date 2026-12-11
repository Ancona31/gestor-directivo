-- 0800 · Acceso, base (docs/especificacion/acceso.md; plan técnico docs/propuestas/
-- acceso-plan-tecnico.md §1, §2, §5 y §8).
--
-- 1. Valores nuevos de enum: ambito_acceso.colegiada; tipo_personal.colegiada_medico,
--    colegiada_asistente y moderador. Postgres no deja USAR un valor de enum en la misma
--    transacción que lo agrega (Supabase aplica cada migración en una transacción): nada en esta
--    migración ni en 0801 los menciona. Los usa 0810.
-- 2. app.hoy_del_servicio(servicio): la fecha de hoy en la zona horaria de la unidad del servicio
--    (app.zona_horaria_servicio, 0191; respaldo: la zona de fábrica de la columna, 0245). Sustituye
--    a app.fecha_merida en las funciones del acceso (0801). Ningún literal de zona nuevo.
-- 3. privado.codigos_hospital: el código público de cada hospital (dirección fija /h/<código>).
--    app.unidad_de_codigo(texto) lo canjea por la unidad; solo el servidor (service_role). La unidad
--    nunca viaja en la URL ni en una cookie: solo el código.
-- 4. Tipos nuevos de public.eventos_acceso (lista del plan §1 «Transición»).
-- 5. Contrato con Quirófano (plan §8), adelantado como stubs con sus firmas definitivas para que
--    Quirófano programe contra ellas (0810 los completa):
--      · app.contexto_acceso(): la persona, su unidad, su grupo y por dónde entró. v1: médico de base
--        y residente (sesión de dispositivo con nombre) y jefe o suplente (cuenta). Sin colegiada ni
--        moderador todavía: es_moderador = false; servicio_anfitrion_id y servicio_origen_nombre
--        nulos.
--      · app.unidad_de_acceso(): la unidad del contexto (nula solo sin acceso vigente).
--      · app.servicio_colegiada(): el servicio anfitrión de la colegiada. v1: nulo.
--      · app.es_moderador(): v1: false.
--      · app.fn_alta_colegiada_en_bloque(jsonb): v1 rechaza con 42501.

-- ── 1. Enums ───────────────────────────────────────────────────────────────────
alter type public.ambito_acceso add value if not exists 'colegiada';
alter type public.tipo_personal add value if not exists 'colegiada_medico';
alter type public.tipo_personal add value if not exists 'colegiada_asistente';
alter type public.tipo_personal add value if not exists 'moderador';

-- ── 2. Hoy en la zona de la unidad del servicio ────────────────────────────────
-- Interna: la llaman funciones security definer (dueño). Recibe el servicio que esas funciones ya
-- tomaron de la sesión, del enlace o de la fila que procesan; nunca del cliente.
create or replace function app.hoy_del_servicio(p_servicio uuid) returns date
language sql stable set search_path = pg_catalog, pg_temp as $$
  select app.fecha_local(now(), coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica()))
$$;
revoke all on function app.hoy_del_servicio(uuid) from public, anon, authenticated, service_role;

-- ── 3. Código del hospital ─────────────────────────────────────────────────────
-- Un código vigente por unidad; un código nunca se reasigna a otra unidad (único aunque se revoque).
create table privado.codigos_hospital (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  codigo text not null unique
    check (length(codigo) between 3 and 40 and codigo ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  creado_en timestamptz not null default now(),
  revocado_en timestamptz
);
create unique index codigos_hospital_vigente on privado.codigos_hospital (unidad_id) where revocado_en is null;
alter table privado.codigos_hospital enable row level security;
alter table privado.codigos_hospital force row level security;
revoke all on privado.codigos_hospital from public, anon, authenticated, service_role;

-- El servidor canjea el código de la dirección o de la cookie gd_hospital por la unidad. Código
-- inexistente, revocado o mal escrito: nulo (misma respuesta para los tres).
create or replace function app.unidad_de_codigo(p_hospital text) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_codigo text := lower(btrim(coalesce(p_hospital, '')));
  v_unidad uuid;
begin
  if length(v_codigo) not between 3 and 40 or v_codigo !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    return null;
  end if;
  select c.unidad_id into v_unidad
    from privado.codigos_hospital c
    join public.unidades u on u.id = c.unidad_id
   where c.codigo = v_codigo and c.revocado_en is null;
  return v_unidad;
end $$;
revoke all on function app.unidad_de_codigo(text) from public, anon, authenticated, service_role;
grant execute on function app.unidad_de_codigo(text) to service_role;

-- ── 4. Tipos de evento de acceso ───────────────────────────────────────────────
-- Los de 0597 más los del plan §1 «Transición».
alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo in (
  'dispositivo_nuevo', 'enlace_agotado', 'dispositivo_cerrado_por_persona',
  'bloqueo_manual', 'desbloqueo_passkey', 'desbloqueo_pin', 'desbloqueo_piso', 'terminar_piso',
  'pin_definido', 'pin_fallido', 'pin_bloqueado', 'pin_desbloqueado_por_jefe',
  'pin_restablecido_por_jefe', 'passkey_registrada', 'acceso_vencido', 'sesion_inactiva_cerrada',
  'cuenta_instalada', 'segundo_factor', 'instalacion_creada', 'primer_arranque', 'recuperacion_jefe',
  'segundo_factor_pin', 'pin_cuenta_definido', 'pin_cuenta_quitado', 'pin_cuenta_fallido',
  'pin_cuenta_bloqueado', 'pin_cuenta_desbloqueado',
  -- Acceso (0800+).
  'entrada_pin', 'entrada_passkey', 'equipo_nuevo', 'pin_pausado', 'pin_apagado',
  'codigo_alta_creado', 'codigo_pin_dado', 'codigo_usado', 'foto_cambiada', 'foto_quitada',
  'accesos_cerrados_por_persona', 'tope_hospital', 'enlace_migrado'));

-- ── 5. Contrato con Quirófano (stubs con la firma definitiva, plan §8) ─────────
-- grupo ∈ medico_base | residente | colegiada_medico | colegiada_asistente | jefe | suplente |
-- moderador (texto: los valores nuevos del enum no se usan en esta transacción); via ∈ sesion |
-- cuenta. Sin acceso vigente (sin sesión, sesión bloqueada o cerrada, computadora del piso sin
-- nombre, cuenta sin su segundo factor): ninguna fila.
create or replace function app.contexto_acceso()
returns table (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid,
               servicio_anfitrion_id uuid, servicio_origen_nombre text, via text, es_moderador boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  j public.personal;
begin
  if s.id is not null then
    -- Sesión de dispositivo vigente: la persona que la usa, de ESE servicio. Solo médico de base y
    -- residente (un jefe nunca obtiene su papel desde un dispositivo).
    return query
      select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, s.servicio_id,
             null::uuid, null::text, 'sesion'::text, false
        from public.personal p
       where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
         and p.unidad_id = s.unidad_id and p.activo
         and p.tipo in ('medico_base', 'residente');
    return;
  end if;
  j := app.jefe();
  if j.id is not null then
    return query
      select j.id, j.nombre_completo, j.unidad_id,
             case when j.tipo = 'jefe' then 'jefe' else 'suplente' end, j.servicio_id,
             null::uuid, null::text, 'cuenta'::text, false;
  end if;
end $$;

create or replace function app.unidad_de_acceso() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
begin
  -- El contexto tiene a lo más una fila (una sesión o una cuenta).
  select c.unidad_id into v_unidad from app.contexto_acceso() c;
  return v_unidad;
end $$;

-- El servicio anfitrión de la colegiada (para colegiada y moderador). v1: aún no hay colegiada.
create or replace function app.servicio_colegiada() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return null;
end $$;

-- ¿La cuenta autenticada es moderador vigente de la colegiada? v1: aún no hay moderadores.
create or replace function app.es_moderador() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return false;
end $$;

-- Alta en bloque de la colegiada (Quirófano). Cada elemento: {referencia uuid, nombre text, grupo
-- 'colegiada_medico'|'colegiada_asistente', servicio_origen_nombre text}. v1: todavía no.
create or replace function app.fn_alta_colegiada_en_bloque(p_personas jsonb)
returns table (referencia uuid, personal_id uuid, codigo text, ya_existia boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  raise exception 'El alta de la colegiada todavía no está disponible' using errcode = '42501';
end $$;

revoke all on function app.contexto_acceso() from public, anon, authenticated, service_role;
revoke all on function app.unidad_de_acceso() from public, anon, authenticated, service_role;
revoke all on function app.servicio_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.es_moderador() from public, anon, authenticated, service_role;
revoke all on function app.fn_alta_colegiada_en_bloque(jsonb) from public, anon, authenticated, service_role;
grant execute on function app.contexto_acceso() to authenticated;
grant execute on function app.unidad_de_acceso() to authenticated;
grant execute on function app.servicio_colegiada() to authenticated;
grant execute on function app.es_moderador() to authenticated;
grant execute on function app.fn_alta_colegiada_en_bloque(jsonb) to authenticated;
