-- 0977 · Piso: anular el ingreso posquirúrgico de urgencia quita también su cirugía.
--
-- «Si el ingreso posquirúrgico de urgencia se anula, la cirugía se quita también: no hubo
-- procedimiento quirúrgico, no hubo cirugía.» (Ángel)
--
-- Hasta hoy app.fn_anular_ingreso solo soltaba las cirugías de la estancia (estancia_id = null): la
-- urgencia que registró el ingreso (app.fn_urgencia_del_ingreso, 0967, en estado `programada`)
-- seguía viva sin paciente en el censo: en «Urgencias de la guardia», en «Cómo va la guardia»
-- (app.hoy_en_el_piso, 0969) y con su pendiente «Cerrar la cirugía».
--
-- Ahora, antes de soltarlas, llama a app.quirofano_anular_urgencia_de_estancia (Quirófano, 0972):
-- cada urgencia no realizada ligada a la estancia queda `cancelada` con la marca «ingreso_anulado»
-- (sin causa oficial de cancelación). La realizada no se toca: si se operó, hubo cirugía.
--
-- La función es la vigente (0094, con el cierre de prioritarios que le puso 0593) más esa llamada.
-- Servicio de la sesión en la primera línea (app.exigir_captura); la de Quirófano toma servicio y
-- unidad de la misma sesión. Sin funciones nuevas ni cambios de permisos.

create or replace function app.fn_anular_ingreso(p_estancia uuid, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  r public.rol_tratante;
  v_min integer;
  v_devuelto boolean := false;
  n integer;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'anulado' then
    return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', true, 'rol_devuelto', false);
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if not coalesce(app.puede_anular_ingreso(e), false) then
    raise exception 'Solo quien hizo el ingreso (o el jefe) puede anularlo' using errcode = '42501';
  end if;
  v_min := coalesce((app.config_censo(v_servicio) ->> 'anular_ingreso_min')::integer, 15);
  if now() > e.creado_en + make_interval(mins => v_min) then
    raise exception 'Ya pasaron % minutos del ingreso; el jefe puede retirarlo por error', v_min
      using errcode = 'P0001';
  end if;

  perform app.cerrar_prioritarios_al_salir(e, 'Ingreso anulado');
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado'
   where estancia_id = e.id and estado = 'abierto';
  get diagnostics n = row_count;

  if e.rol_consumido_orden is not null then
    select * into r from public.rol_tratante where servicio_id = v_servicio for update;
    if r.ultimo_personal_id = e.medico_tratante_id and r.ultimo_orden = e.rol_consumido_orden then
      update public.rol_tratante
         set ultimo_orden = e.rol_previo_orden, ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()
       where servicio_id = v_servicio;
      v_devuelto := true;
    end if;
  end if;

  -- 0977: no hubo cirugía. Antes de soltarlas (después ya no hay urgencia ligada que encontrar).
  perform app.quirofano_anular_urgencia_de_estancia(e.id);
  update public.cirugias set estancia_id = null where estancia_id = e.id and origen <> 'piso';

  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'anulado',
         invalidada_motivo = left(nullif(trim(p_motivo), ''), 300), invalidada_por = app.personal_actual()
   where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', false, 'rol_devuelto', v_devuelto,
                            'pendientes_cancelados', n);
end $$;
