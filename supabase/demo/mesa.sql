-- Demo de STAGING · SOLO la mesa de la colegiada (`accion=mesa` en supabase/demo/EJECUTAR), con
-- DATOS FICTICIOS, sin volver a sembrar los pacientes de Piso (útil después de vaciar). Lo corre
-- scripts/demo.sh en UNA transacción, con las mismas guardas y la misma sesión del jefe que
-- supabase/demo/sembrar.sql (bloques 0, 1 y 8, aquí abreviados); el contenido está en
-- supabase/demo/mesa-colegiada.sql. Con `accion=solicitudes`, SOLO la cola de consulta externa
-- (solicitudes-externa.sql). Idempotente.

-- ── 0. Guardas ─────────────────────────────────────────────────────────────────
select set_config('gestor.demo', :'demo_entorno', true) as demo_entorno_fijado,
       set_config('gestor.demo_corrida', :'demo_corrida', true) as demo_corrida_fijada,
       set_config('statement_timeout', '180s', true) as demo_tiempo,
       set_config('lock_timeout', '15s', true) as demo_candado,
       set_config('client_min_messages', 'warning', true) as demo_mensajes \gset

do $$
begin
  if coalesce(current_setting('gestor.demo', true), '') not in ('local', 'staging') then
    raise exception 'La demo solo corre con scripts/demo.sh (falta gestor.demo=local|staging)' using errcode = '42501';
  end if;
  if coalesce(current_setting('gestor.demo_corrida', true), '') !~ '^[1-9][0-9]?$' then
    raise exception 'Número de corrida inválido (1 a 99)' using errcode = '22023';
  end if;
  if (select count(*) from public.unidades) <> 1 or (select count(*) from public.servicios) <> 1 then
    raise exception 'La demo exige exactamente una unidad y un servicio' using errcode = '42501';
  end if;
  if (select count(*) from public.personal p
       where p.tipo = 'jefe' and p.activo and p.auth_user_id is not null) <> 1 then
    raise exception 'La demo exige exactamente un jefe activo con cuenta' using errcode = '42501';
  end if;
end $$;

-- ── 1. Contexto: el jefe del servicio con una verificación de segundo factor inventada ─────────
drop table if exists pg_temp.demo_ctx;
create temp table demo_ctx as
select s.id as servicio, s.unidad_id as unidad, u.zona_horaria as zona, j.id as jefe, j.auth_user_id as usuario,
       current_setting('gestor.demo_corrida')::int as corrida,
       md5('demo:sesion:' || now()::text || random()::text)::uuid as sesion
  from public.servicios s
  join public.unidades u on u.id = s.unidad_id
  join public.personal j on j.servicio_id = s.id and j.tipo = 'jefe' and j.activo and j.auth_user_id is not null;

insert into privado.segundo_factor_sesiones (sesion_auth, user_id)
select sesion, usuario from demo_ctx;
select set_config('request.jwt.claim.sub', usuario::text, true) as demo_sub,
       set_config('request.jwt.claims', jsonb_build_object('sub', usuario, 'session_id', sesion)::text, true) as demo_claims,
       set_config('app.navegador', 'Siembra demo (supabase/demo/mesa.sql) corrida ' || corrida, true) as demo_nav
  from demo_ctx \gset

create or replace function pg_temp.demo_c() returns demo_ctx language sql stable as $$ select * from demo_ctx $$;
create or replace function pg_temp.demo_clave(que text) returns uuid language sql stable as
$$ select md5('demo:' || (select corrida from demo_ctx) || ':' || que)::uuid $$;

-- ── 7f. La mesa ────────────────────────────────────────────────────────────────
\if :solo_solicitudes
  \ir solicitudes-externa.sql
\else
  \ir mesa-colegiada.sql
\endif

-- ── 8. Cierre ──────────────────────────────────────────────────────────────────
delete from privado.segundo_factor_sesiones where sesion_auth = (select sesion from demo_ctx);
select set_config('request.jwt.claim.sub', '', true) as demo_sub,
       set_config('request.jwt.claims', '', true) as demo_claims,
       set_config('app.navegador', '', true) as demo_nav \gset
