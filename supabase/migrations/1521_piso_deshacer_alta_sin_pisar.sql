-- 1521 · «Deshacer» de «Diferir alta» regresa solo lo que diferir cambió y sigue igual (0550).
--
--  · Grave: si después alguien lo marcó, lo quitó o corrigió su motivo, se queda como lo dejó. Lo demás se deshace, y la respuesta
--    trae `grave_de_otro` para que se le diga a quien deshizo.
--  · Estado: si después cambió, aunque haya vuelto a evolución (otra alta diferida incluida), no se deshace nada.
--  · Motivo del estado: si después se corrigió o entró a manejo conjunto, tampoco, y se dice cuál es (como 1431).
create or replace function app.fn_deshacer_diferir_alta(p_diferida uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  d public.altas_diferidas;
  a public.altas_iniciadas;
  e public.estancias;
  -- El grave de ahora es el que dejó esta alta diferida: con el mismo motivo, y marcado entonces o desde antes.
  v_lo_puso boolean;
  v_repetido boolean;
begin
  select * into d from public.altas_diferidas where id = p_diferida and servicio_id = v_servicio;
  if d.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.altas_diferidas where id = d.id and servicio_id = v_servicio for update;
  v_repetido := d.deshecha_en is not null;
  if not v_repetido then
    if not app.es_mio_o_jefe(d.diferida_por) then
      raise exception 'Solo quien la difirió (o el jefe) puede deshacerlo' using errcode = '42501';
    end if;
    if d.diferida_en < now() - interval '10 minutes' then
      raise exception 'Ya no se deshace: pasaron más de 10 minutos' using errcode = 'P0001';
    end if;
    -- Diferir lo pasó a evolución en ese momento: con otra hora, alguien lo cambió después.
    if e.estado <> 'en_evolucion' or e.estado_desde is distinct from d.diferida_en then
      raise exception 'El paciente ya cambió de estado: no se puede deshacer' using errcode = 'P0001';
    end if;
    if e.estado_motivo is distinct from 'Se difirió el alta' then
      perform app.motivo_choque(e.id, 'No se deshizo: después se corrigió el motivo.', 'Si hace falta, actualízalo otra vez');
    end if;

    v_lo_puso := d.grave and e.grave and e.grave_motivo is not distinct from d.grave_motivo
                 and coalesce(e.grave_desde <= d.diferida_en, true);
    update public.altas_diferidas set deshecha_en = now(), deshecha_por = app.personal_actual()
     where id = d.id and servicio_id = v_servicio;
    -- El reloj de la prealta vuelve tal cual (0530: app.estancia_antes lo toma de la transacción).
    perform set_config('app.prealta_hasta',
                       case when d.estado_previo = 'prealta' then coalesce(d.prealta_hasta_previo::text, '') else '' end,
                       true);
    update public.estancias
       set estado = d.estado_previo, estado_manual = d.estado_manual_previo, estado_motivo = d.estado_motivo_previo,
           grave = case when v_lo_puso then d.grave_previo else grave end,
           grave_motivo = case when v_lo_puso then d.grave_motivo_previo else grave_motivo end
     where id = e.id and servicio_id = v_servicio
    returning * into e;
    perform set_config('app.prealta_hasta', '', true);
    -- El alta iniciada vuelve (una nueva con los mismos datos: la cancelada no cambia).
    if d.alta_iniciada_id is not null then
      select * into a from public.altas_iniciadas where id = d.alta_iniciada_id and servicio_id = v_servicio;
      insert into public.altas_iniciadas
        (unidad_id, servicio_id, estancia_id, fecha, estado_previo, estado_manual_previo, estado_motivo_previo,
         iniciada_por, iniciada_en)
      values (a.unidad_id, a.servicio_id, a.estancia_id, a.fecha, a.estado_previo, a.estado_manual_previo,
              a.estado_motivo_previo, a.iniciada_por, a.iniciada_en);
    end if;
  end if;
  return jsonb_build_object('diferida_id', d.id, 'estado', e.estado, 'repetido', v_repetido, 'grave', e.grave,
    'grave_de_otro', (e.grave, e.grave_motivo) is distinct from (d.grave_previo, d.grave_motivo_previo));
end $$;
revoke all on function app.fn_deshacer_diferir_alta(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_diferir_alta(uuid) to authenticated;
