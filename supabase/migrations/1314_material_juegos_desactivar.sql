-- 1314 · Material de osteosíntesis: desactivar un juego completo desde la pantalla.
-- Origen: docs/especificacion/material-de-osteosintesis.md §2 («Juego completo… definida una vez
-- con sus claves»; nada se borra) y §6; plan técnico docs/propuestas/material-plan-tecnico.md §6
-- («los juegos no se desactivan desde la pantalla: la columna activo queda lista») y §10.
--
-- ═══ Regla ═════════════════════════════════════════════════════════════════════════════════════
-- · Un juego desactivado deja de ofrecerse para sistemas nuevos (app.juegos_material ya lo esconde
--   a quien no es jefatura; la pantalla lo esconde del selector) pero NO rompe los sistemas que ya
--   lo llevan: el médico y el quirófano lo siguen viendo en el sistema (app.sistema_material, 1312) y
--   la jefatura puede seguir guardando ese sistema con él (app.fn_guardar_sistema_material, 1312).
--   Agregarlo a un sistema que no lo llevaba: 22023. Nada se borra.
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
--   app.fn_activar_juego_material(p_id uuid, p_activo boolean, p_version integer) → integer
--     Solo el jefe o el suplente vigente del servicio de la sesión (42501 si no, o si el juego es de
--     otro servicio); 40001 (hint conflicto_version) si la versión no es la vigente. Devuelve la
--     versión nueva.
--
-- Varias unidades: servicio y unidad de la SESIÓN en la primera línea de cada función; cada id se
-- busca solo dentro de ellos.

-- ── Desactivar o reactivar ────────────────────────────────────────────────────────────────────
create or replace function app.fn_activar_juego_material(p_id uuid, p_activo boolean, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  g public.juegos_material;
  v_version integer;
begin
  if p_activo is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into g from public.juegos_material x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if g.id is null then
    raise exception 'Ese juego no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or g.version <> p_version then
    raise exception 'Alguien cambió este juego' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if g.activo = p_activo then
    return g.version;
  end if;
  update public.juegos_material x set activo = p_activo, actualizado_por = j.id
   where x.id = g.id
  returning x.version into v_version;
  return v_version;
end $$;

revoke all on function app.fn_activar_juego_material(uuid, boolean, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_activar_juego_material(uuid, boolean, integer) to authenticated;
