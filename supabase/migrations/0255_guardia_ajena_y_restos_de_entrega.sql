-- 0255 · Bajos de la auditoría de cierre de Piso que tocan la base (f1-endurecer-piso, hallazgos
-- 13 y 15 de docs/auditoria/2026-12-01-cierre-piso.md).
--
-- 13. app.fn_guardia_activa con el id de una guardia de otro servicio (u otra unidad) respondía
--     bien sin hacer nada: el jefe creía haberla activado. Ahora, como las demás funciones con
--     ids, P0002 «Guardia no encontrada». Activar o desactivar una guardia que ya está así sigue
--     siendo un no-op sin error (idempotente).
-- 15. Restos de la entrega anterior: se documentan, no se borran (las columnas tienen datos de
--     las entregas de 0185–0186). entregas_guardia.recibe_id ya no se llena desde 0185 (entrega de
--     guardia a guardia) y cierre_fuera_del_relevo es siempre falso desde 0187 (la restricción
--     entregas_guardia_cierra_la_guardia lo impide en filas nuevas). Los parámetros p_entrega y
--     p_recibe de app.fn_entregar_guardia ya no eligen a nadie: solo detectan que el relevo cambió
--     mientras se llenaba la entrega.

create or replace function app.fn_guardia_activa(p_guardia uuid, p_activa boolean)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_orden uuid[];
begin
  perform from public.guardias where id = p_guardia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia no encontrada' using errcode = 'P0002';
  end if;
  update public.guardias set activa = p_activa
   where id = p_guardia and servicio_id = v_servicio and activa is distinct from p_activa;
  if not found then
    return;  -- ya estaba así
  end if;
  v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
  if p_activa then
    if array_position(v_orden, p_guardia) is null then
      perform app.continuar_rotacion(v_servicio, v_orden || p_guardia);
    end if;
  elsif array_position(v_orden, p_guardia) is not null then
    perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
  end if;
end $$;

comment on column public.entregas_guardia.recibe_id is
  'Obsoleta desde 0185: persona que recibía en las entregas anteriores. Las nuevas reciben de guardia '
  'a guardia (guardia_recibe_id) y la dejan nula. No se borra: las entregas de antes la tienen (0255).';
comment on column public.entregas_guardia.cierre_fuera_del_relevo is
  'Histórico (0185–0186): true si quien cerró no era de la guardia que entrega ni de la que recibe. '
  'Desde 0187 solo cierra la guardia que entrega: siempre false en las nuevas (restricción '
  'entregas_guardia_cierra_la_guardia). No se borra: las entregas de antes la tienen (0255).';
comment on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid) is
  'Cierra la entrega de guardia a guardia del relevo (0219–0220). p_entrega y p_recibe son las '
  'guardias que la pantalla mostraba: no eligen a nadie, solo detectan que el relevo cambió '
  'mientras se llenaba (P0001, pista relevo_cambio).';
