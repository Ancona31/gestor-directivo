-- Acceso del personal, parte 4: avisos automáticos al jefe (notificaciones de 0010) y la tarea
-- diaria del acceso.
--
-- Ya avisan por su cuenta (0080–0081): dispositivo nuevo, PIN bloqueado y rotante por vencer.
-- Aquí:
-- 1. Ráfaga de cambios: cuando una MISMA sesión de dispositivo (personal o quirófano; no el jefe
--    ni el sistema) deja rafaga_cambios filas en la bitácora dentro de rafaga_minutos (de fábrica
--    60 en 10 minutos: alto a propósito, un ingreso completo deja una docena), se avisa una vez
--    por ventana. Se mide sobre auditoria.cambios, que ya registra todo cambio con su sesión.
-- 2. Paciente egresado por alta: aviso con el dato mínimo (cama y fecha; sin nombre ni
--    diagnóstico). Nada sale por canales externos.
-- 3. app.mantener_accesos() a diario a las 00:05 de Mérida (06:05 UTC) si hay pg_cron.

-- ── 1. Ráfaga de cambios ───────────────────────────────────────────────────────
create index if not exists cambios_sesion on auditoria.cambios (sesion_id, ocurrido_en) where sesion_id is not null;

create or replace function app.vigilar_rafaga() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_umbral integer;
  v_minutos integer;
  v_n integer;
  v_nombre text;
begin
  if new.sesion_id is null or new.servicio_id is null or coalesce(new.ambito, '') not in ('personal', 'quirofano')
     or new.tabla in ('public.notificaciones', 'public.sesiones_dispositivo', 'privado.enlaces_acceso') then
    return null;
  end if;
  v_umbral := app.parametro_acceso(new.servicio_id, 'rafaga_cambios', 60);
  v_minutos := app.parametro_acceso(new.servicio_id, 'rafaga_minutos', 10);
  select count(*) into v_n from auditoria.cambios c
   where c.sesion_id = new.sesion_id and c.ocurrido_en > now() - make_interval(mins => v_minutos)
     and c.tabla not in ('public.notificaciones', 'public.sesiones_dispositivo', 'privado.enlaces_acceso');
  if v_n >= v_umbral then
    select p.nombre_completo into v_nombre from public.personal p where p.id = new.personal_declarado_id;
    perform app.fn_notificar(new.servicio_id, 'rafaga_cambios', 'atencion',
      format('Muchos cambios seguidos desde un dispositivo de %s', coalesce(v_nombre, 'alguien sin nombre')),
      'rafaga:' || new.sesion_id::text || ':' ||
        floor(extract(epoch from now()) / (v_minutos * 60))::bigint::text,
      format('%s cambios en menos de %s minutos. Revisa la actividad o cierra el dispositivo.', v_n, v_minutos),
      null, 'sesion_dispositivo', new.sesion_id);
  end if;
  return null;
end $$;

create trigger vigilar_rafaga after insert on auditoria.cambios
  for each row execute function app.vigilar_rafaga();

-- ── 2. Egreso por alta ─────────────────────────────────────────────────────────
create or replace function app.avisar_alta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.fn_notificar(new.servicio_id, 'egreso_alta', 'info',
    case when coalesce(trim(new.cama), '') <> '' then format('Alta del paciente de la cama %s', new.cama)
         else 'Alta de un paciente' end,
    'egreso_alta:' || new.id::text || ':' || floor(extract(epoch from new.egreso_en))::bigint::text,
    format('Egresó por alta el %s.', to_char(new.egreso_en at time zone 'America/Merida', 'DD/MM/YYYY HH24:MI')),
    null, 'estancia', new.id);
  return null;
end $$;

create trigger avisar_alta after update of egreso_en on public.estancias
  for each row when (old.egreso_en is null and new.egreso_en is not null and new.egreso_tipo = 'alta')
  execute function app.avisar_alta();

-- ── 3. Tarea diaria ────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa mantener_accesos (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('mantener_accesos', '5 6 * * *', 'select app.mantener_accesos()');
end $$;

revoke all on function app.vigilar_rafaga() from public, anon, authenticated;
revoke all on function app.avisar_alta() from public, anon, authenticated;
