-- Extensiones y esquemas base.
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists unaccent;
create extension if not exists btree_gist;

-- app: funciones auxiliares · privado: tokens (no expuesto por la API) · auditoria: solo inserción
create schema if not exists app;
create schema if not exists privado;
create schema if not exists auditoria;

revoke all on schema privado from public, anon, authenticated;
revoke all on schema auditoria from public, anon, authenticated;
grant usage on schema app to anon, authenticated, service_role;

-- Fecha de calendario en Mérida (UTC−6 fijo, sin horario de verano).
create or replace function app.fecha_merida(instante timestamptz)
returns date language sql immutable parallel safe
as $$ select (instante at time zone 'America/Merida')::date $$;

-- Día de bitácora: "del día X al X+1" cubre 07:00 de X a 06:59 de X+1.
create or replace function app.fecha_bitacora(instante timestamptz)
returns date language sql immutable parallel safe
as $$ select ((instante at time zone 'America/Merida') - interval '7 hours')::date $$;

-- Sello de modificación y control de versión para concurrencia optimista.
create or replace function app.tocar_fila() returns trigger
language plpgsql as $$
begin
  new.actualizado_en := now();
  if to_jsonb(new) ? 'version' then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
