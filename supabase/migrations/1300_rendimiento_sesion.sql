-- 1300 · El estado de la sesión lee la configuración una sola vez.
--
-- app.estado_de_sesion corre en cada lectura (app.servicio_id, app.ambito y las políticas pasan por
-- ella) y buscaba la fila de configuracion_servicio una vez por cada plazo. Ahora la lee una vez y
-- saca de ahí los plazos con app.parametro_de, que aplica los mismos topes que app.parametro_acceso.
-- El fin de la rotación se toma directo de residentes (una fila por persona, llave personal_id): es lo
-- mismo que devolvía app.fin_de_acceso.
--
-- Mismas reglas, mismo orden y misma respuesta en todos los casos. No toca el PIN ni sus frenos.
-- app.parametro_acceso y app.fin_de_acceso siguen: las usan otras funciones.

create function app.parametro_de(b jsonb, clave text, defecto integer)
returns integer
language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v integer;
begin
  -- Los mismos topes que app.parametro_acceso: si cambian, cambian en las dos.
  if jsonb_typeof(b -> clave) = 'number' and (b ->> clave) ~ '^[1-9][0-9]{0,4}$' then
    v := (b ->> clave)::integer;
    if v <= (case clave
              when 'sesion_inactiva_dias' then 365
              when 'bloqueo_personal_min' then 1440
              when 'bloqueo_piso_min' then 240
              when 'dispositivos_por_persona' then 100
              when 'rafaga_minutos' then 1440
              when 'rafaga_cambios' then 10000
              else 99999 end) then
      return v;
    end if;
  end if;
  return defecto;
end $$;
revoke all on function app.parametro_de(jsonb, text, integer) from public, anon, authenticated, service_role;

create or replace function app.estado_de_sesion(s public.sesiones_dispositivo)
returns text
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  hasta date;
  -- Los plazos del servicio, leídos una vez.
  b jsonb;
  -- Equipo de una persona del acceso nuevo (no un enlace sin migrar ni la computadora del piso).
  v_por_persona boolean := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
begin
  if s.id is null or s.revocada_en is not null then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  select c.banderas into b from public.configuracion_servicio c where c.servicio_id = s.servicio_id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if v_por_persona and s.recordado then
    if ultima < now() - make_interval(days => app.parametro_de(b, 'equipo_cierre_dias', 180)) then
      return 'cerrada';
    end if;
  elsif ultima < now() - make_interval(days => app.parametro_de(b, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.nombre_fijo then
    select r.fin_rotacion into hasta from public.residentes r where r.personal_id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'cerrada';
      end if;
    end if;
    if v_por_persona and not s.recordado
       and s.creado_en < now() - make_interval(hours => app.parametro_de(b, 'solo_esta_vez_horas', 12)) then
      return 'cerrada';
    end if;
    if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_de(b, 'requiere_pin_dias', 30)) then
      return 'requiere_pin';
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
    select r.fin_rotacion into hasta from public.residentes r where r.personal_id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'bloqueada';
      end if;
    end if;
  end if;
  return 'vigente';
end $$;
