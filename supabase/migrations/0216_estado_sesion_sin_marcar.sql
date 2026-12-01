-- 0216 · Lo que pide el navegador por su cuenta no cuenta como actividad (f1-cierre-piso, punto 7b)
--
-- app.fn_estado_sesion() marcaba actividad en CADA petición de las pantallas del personal (el proxy
-- la llama siempre), también en las precargas que Next hace solo (Next-Router-Prefetch) y en la
-- lectura de estado de /api/actividad al cambiar de pantalla. Eso no es uso: un teléfono dejado
-- en el piso podía no bloquearse a tiempo, y una precarga en vuelo cuando la sesión ya había
-- vencido la rejuvenecía (causa de la intermitencia de e2e/acceso-seguridad: «esperaba
-- /desbloquear y se quedó en /hoy»).
--
-- Cambio: p_marcar (por omisión true, como antes). El proxy pasa false en las precargas y
-- /api/actividad en su lectura (GET); el latido (POST, tras un toque o una tecla) y las
-- navegaciones y acciones de la persona siguen marcando. Mismo resultado, mismo dueño, mismos
-- grants (solo authenticated).

drop function if exists app.fn_estado_sesion();
create or replace function app.fn_estado_sesion(p_marcar boolean default true)
returns table (estado text, ambito text, compartida boolean, nombre_fijo boolean,
               personal_id uuid, personal_nombre text, tiene_passkey boolean, tiene_pin boolean,
               bloqueo_min integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  e text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return;
  end if;
  e := case when coalesce(p_marcar, true) then app.fn_marcar_actividad() else app.estado_de_sesion(s) end;
  return query
    select e, s.ambito::text, s.compartida, s.nombre_fijo,
           case when s.nombre_fijo then s.personal_declarado_id end,
           case when s.nombre_fijo then (select p.nombre_completo from public.personal p where p.id = s.personal_declarado_id) end,
           exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null),
           -- Solo de la propia persona y solo en su dispositivo: nunca de otros.
           s.nombre_fijo and exists (select from privado.pines k where k.personal_id = s.personal_declarado_id and k.hash is not null),
           case when s.compartida then app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)
                when s.nombre_fijo then app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15) end;
end $$;
revoke all on function app.fn_estado_sesion(boolean) from public, anon, authenticated, service_role;
grant execute on function app.fn_estado_sesion(boolean) to authenticated;
