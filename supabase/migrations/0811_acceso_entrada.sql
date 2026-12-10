-- 0811 · Acceso, lo que la entrada en equipo nuevo necesita de la base (tanda 2b; plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §3.1, §3.5 y §4; especificación
-- docs/especificacion/acceso.md §2 y §3.4).
--
-- 1. app.hospital_de_codigo(p_hospital text) → text                       [solo service_role]
--    El nombre del hospital (public.unidades.nombre) del código de la dirección fija
--    /h/<código>, para el encabezado de /entrada. Código inválido o revocado: nulo. La unidad
--    sale SOLO del código (app.unidad_de_codigo); nunca viaja un id de unidad.
--
-- 2. app.fn_estado_sesion(p_marcar) agrega tres columnas al final (las anteriores no cambian):
--    · por_persona: sesión del acceso nuevo (origen pin, passkey o código, o enlace ya migrado).
--      El proxy manda a /bienvenida a la que aún no tiene PIN de 6 (primer ingreso con código).
--    · recordado: equipo recordado (false = «Entrar solo esta vez»).
--    · tiene_pin_6: la persona tiene PIN de 6 encendido (tiene_pin sigue contando el de 4).
--    Y tiene_passkey, en una sesión que entró con huella o cara (origen 'passkey'), cuenta las
--    passkeys de su persona: ese equipo ya tiene una (sincronizada en su cuenta de Apple o
--    Google). En las demás, como antes: la que se registró en esa sesión.

-- ── 1. Nombre del hospital ─────────────────────────────────────────────────────
create or replace function app.hospital_de_codigo(p_hospital text)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
begin
  if v_unidad is null then
    return null;
  end if;
  return (select u.nombre from public.unidades u where u.id = v_unidad);
end $$;

-- ── 2. Estado de la sesión (parte de 0802) ─────────────────────────────────────
drop function app.fn_estado_sesion(boolean);
create function app.fn_estado_sesion(p_marcar boolean default true)
returns table (estado text, ambito text, compartida boolean, nombre_fijo boolean, personal_id uuid,
               personal_nombre text, tiene_passkey boolean, tiene_pin boolean, bloqueo_min integer,
               por_persona boolean, recordado boolean, tiene_pin_6 boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  e text;
  v_por_persona boolean;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return;
  end if;
  e := case when coalesce(p_marcar, true) then app.fn_marcar_actividad() else app.estado_de_sesion(s) end;
  v_por_persona := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
  return query
    select e, s.ambito::text, s.compartida, s.nombre_fijo,
           case when s.nombre_fijo then s.personal_declarado_id end,
           case when s.nombre_fijo then (select p.nombre_completo from public.personal p where p.id = s.personal_declarado_id) end,
           exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null)
             or (v_por_persona and s.origen = 'passkey'
                 and exists (select from privado.credenciales_webauthn c
                              where c.personal_id = s.personal_declarado_id and c.auth_user_id is null
                                and c.revocada_en is null)),
           -- Solo de la propia persona y solo en su dispositivo: nunca de otros.
           s.nombre_fijo and exists (select from privado.pines k
                                      where k.personal_id = s.personal_declarado_id and k.hash is not null
                                        and k.apagado_en is null),
           case when s.compartida then app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)
                when s.nombre_fijo then app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15) end,
           v_por_persona,
           s.recordado,
           s.nombre_fijo and exists (select from privado.pines k
                                      where k.personal_id = s.personal_declarado_id and k.hash is not null
                                        and k.version = 2 and k.apagado_en is null);
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.hospital_de_codigo(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_estado_sesion(boolean) from public, anon, authenticated, service_role;
grant execute on function app.hospital_de_codigo(text) to service_role;
grant execute on function app.fn_estado_sesion(boolean) to authenticated;
