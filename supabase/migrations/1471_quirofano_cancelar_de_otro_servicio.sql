-- 1471 · Quirófano: mensaje claro al cancelar una de otro servicio.
--
-- Al soltar la cirugía de un paciente internado, su «Programar» renace en Piso a nombre de quien la quitó. Si esa persona
-- es de otro servicio, la base lo rechaza y salía el error crudo de una llave. Los permisos no cambian: la que hoy se
-- rechaza se sigue rechazando, con quién sí puede; la que hoy se puede (consulta externa, protocolo sin completar, servicio
-- sin Argus, moderador sin jefatura) se sigue pudiendo. Por eso se traduce justo ese rechazo, en lugar de adivinar antes
-- cuáles fallarían: nada queda a medias, porque la función entera se deshace.
--
-- Parte de las definiciones vigentes; mismas firmas y permisos. app.mesa_liberar_interno es la de «Liberar espacio» de la
-- mesa; app.fn_cancelar_colegiada ya no tiene pantalla. Varias unidades: la cirugía ya se buscó en la unidad de la sesión.

-- Contesta el rechazo de una llave: si la cirugía es de otro servicio de Argus que quien la quita, dice quién puede.
create function app.colegiada_otro_servicio(p public.programaciones_quirofano) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select from public.personal x where x.id = app.personal_actual() and x.unidad_id = p.unidad_id and x.servicio_id <> p.servicio_id) then
    raise exception 'Esta cirugía es de %: solo su jefe o su suplente puede quitarla',
      (select h.nombre from public.servicios_hospital h where h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id)
      using errcode = '42501', hint = 'otro_servicio';
  end if;
end $$;
revoke all on function app.colegiada_otro_servicio(public.programaciones_quirofano) from public, anon, authenticated, service_role;

create or replace function app.fn_cancelar_colegiada(
  p_programacion uuid, p_motivo text default null, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  c public.cirugias;
  v_tras boolean;
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
  v_lote uuid := gen_random_uuid();
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador and ses.servicio_hospital is null then
    raise exception 'Solo el moderador y los servicios que operan quitan cirugías' using errcode = '42501';
  end if;
  antes := app.colegiada_tomar(ses.unidad, p_programacion, p_version, ses.moderador, ses.servicio_hospital,
                               ses.servicio_argus);
  perform app.colegiada_puede_tocar(antes, ses.moderador);
  if antes.fecha <= app.hoy_de_la_unidad(ses.unidad) then
    raise exception 'Solo se quita de mañana en adelante; la de hoy se suspende' using errcode = 'P0001', hint = 'hoy';
  end if;
  v_tras := app.colegiada_tras_cierre(antes);
  if v_tras and v_motivo is null then
    raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if antes.cirugia_otro_id is not null then
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'cancelada'
     where id = antes.id and unidad_id = ses.unidad returning * into p;
    update public.cirugias_otros_servicios
       set cancelada_en = now(), cancelada_motivo = coalesce(v_motivo, 'Se quitó en la colegiada')
     where id = antes.cirugia_otro_id and unidad_id = ses.unidad;
    update public.solicitudes_material set anulada_en = now()
     where unidad_id = ses.unidad and cirugia_otro_id = antes.cirugia_otro_id and anulada_en is null;
  else
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada'
     where id = antes.id and unidad_id = ses.unidad returning * into p;
    begin
      update public.cirugias set estado = 'en_cola', programacion_actual_id = null
       where id = antes.cirugia_id returning * into c;
      update public.solicitudes_material
         set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
       where servicio_id = c.servicio_id and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
      if c.estancia_id is not null then
        perform app.soltar_programado(c.estancia_id);
      end if;
    exception when foreign_key_violation then
      perform app.colegiada_otro_servicio(antes);
      raise;
    end;
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (ses.unidad, p.servicio_id, p.id, case when p.cirugia_otro_id is not null then 'cancelada' else 'desprogramada' end,
          app.programacion_foto(antes), null, v_tras, v_motivo, v_lote, ses.personal_id);
  if ses.moderador then
    perform app.colegiada_avisar_cambio(p, ses.personal_id, 'El moderador quitó una cirugía de la colegiada',
      'Vuelve a la cola de su servicio' || coalesce('. Motivo: ' || v_motivo, '') || '.', v_lote);
  end if;
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote);
end $$;

create or replace function app.mesa_liberar_interno(
  p_unidad uuid, antes public.programaciones_quirofano, p_quien uuid, p_motivo text)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
  c public.cirugias;
begin
  perform set_config('app.mesa_escribe', '1', true);
  if antes.cirugia_otro_id is not null then
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'cancelada'
     where id = antes.id and unidad_id = p_unidad returning * into p;
    update public.cirugias_otros_servicios
       set cancelada_en = now(), cancelada_motivo = coalesce(left(p_motivo, 300), 'Se liberó en la mesa de la colegiada')
     where id = antes.cirugia_otro_id and unidad_id = p_unidad;
    update public.solicitudes_material set anulada_en = now()
     where unidad_id = p_unidad and cirugia_otro_id = antes.cirugia_otro_id and anulada_en is null;
    update public.colegiada_pendientes
       set estado = 'pendiente', programacion_id = null, programada_en = null, programada_por = null
     where unidad_id = p_unidad and programacion_id = antes.id;
  else
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada'
     where id = antes.id and unidad_id = p_unidad returning * into p;
    begin
      update public.cirugias set estado = 'en_cola', programacion_actual_id = null
       where id = antes.cirugia_id returning * into c;
      update public.solicitudes_material
         set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
       where servicio_id = c.servicio_id and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
      if c.estancia_id is not null then
        perform app.soltar_programado(c.estancia_id);
      end if;
    exception when foreign_key_violation then
      perform app.colegiada_otro_servicio(antes);
      raise;
    end;
  end if;
  update public.mesa_bloqueos set liberado_en = now()
   where unidad_id = p_unidad and programacion_id = antes.id and liberado_en is null;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo, lote, por)
  values (p_unidad, p.servicio_id, p.id, case when p.cirugia_otro_id is not null then 'cancelada' else 'desprogramada' end,
          app.programacion_foto(antes), null, left(p_motivo, 300), gen_random_uuid(), p_quien);
  return p;
end $$;
