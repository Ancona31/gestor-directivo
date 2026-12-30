-- Programar y mover a una hora exacta, solo para sembrar casos: la app programa por turno y espacio, y las funciones que lo hacían
-- por hora se retiraron (1519). Viven en pg_temp, así que se van al cerrar la conexión y la base nunca las tiene. Usan las mismas
-- piezas que las de turno: el paciente, el lugar, los candados y los efectos.
create or replace function pg_temp.programar_por_hora(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamp with time zone, p_duracion_min integer, p_cirujano uuid DEFAULT NULL::uuid, p_sangre jsonb DEFAULT NULL::jsonb, p_notas text DEFAULT NULL::text, p_sin_protocolo boolean DEFAULT false, p_clave uuid DEFAULT NULL::uuid, p_procedimiento_cie9 text DEFAULT NULL::text, p_procedimiento_texto text DEFAULT NULL::text, p_diagnostico_cie10 text DEFAULT NULL::text, p_diagnostico_texto text DEFAULT NULL::text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  d jsonb;
  v_lugar jsonb;
  v_fin timestamptz;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  v_avisos jsonb;
  v_lote uuid := gen_random_uuid();
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'repetido', true,
                                'estado', p.estado, 'fecha', p.fecha, 'version', p.version, 'avisos', '[]'::jsonb,
                                'nombre', app.nombre_de_programacion(p));
    end if;
  end if;
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige al paciente' using errcode = '22023';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  v_fin := p_inicio + make_interval(mins => p_duracion_min);

  -- 1202: el paciente, las reglas de Piso, el código, el cirujano y la sangre (núcleo común).
  d := app.programar_paciente(v_servicio, v_unidad, v_quien, p_cirugia, p_estancia, p_cirujano, p_sangre,
                              p_sin_protocolo, p_estancia is not null, p_procedimiento_cie9, p_procedimiento_texto,
                              p_diagnostico_cie10, p_diagnostico_texto);

  -- El lugar y la regla de oro.
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, d ->> 'estancia_id' is not null);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  -- 1138: sin código no se programa (la hoja lo pide antes de dar fecha).
  perform app.programar_exigir_codigo(d ->> 'falta');
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, programada_por, clave_idempotencia,
                                                 ciclo_id)
    values (v_unidad, v_servicio, v_propio, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, (d ->> 'cirugia_id')::uuid,
            (v_lugar ->> 'estado')::public.estado_programacion, v_quien, p_clave,
            (v_lugar ->> 'ciclo_id')::uuid)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  -- 1202: los efectos (cirugía programada, material, preparar en Piso, historial).
  m := app.programar_efectos(p, d, v_notas, v_quien, v_lote);

  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
              || app.quirofano_aviso_cirujano(v_servicio, (d ->> 'cirujano')::uuid, p.fecha)
              || app.quirofano_aviso_vigencia((d ->> 'cirugia_id')::uuid, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', (d ->> 'cirugia_id')::uuid, 'repetido', false,
                            'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version, 'lote', v_lote,
                            'avisos', v_avisos, 'nombre', app.nombre_de_programacion(p),
                            'estado_paciente', (select x.estado from public.estancias x
                                                 where x.id = (d ->> 'estancia_id')::uuid));
end $$
;
create or replace function pg_temp.mover_por_hora(p_programacion uuid, p_sala uuid, p_inicio timestamp with time zone, p_version integer DEFAULT NULL::integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  v_lugar jsonb;
  v_fin timestamptz;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, app.quirofano_es_piso(antes));
  perform app.quirofano_puede_mover(v_unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  if antes.sala_id = p_sala and antes.inicio = p_inicio then
    return jsonb_build_object('programacion_id', antes.id, 'lote', null, 'version', antes.version, 'avisos', '[]'::jsonb,
                              'fecha', antes.fecha, 'nombre', app.nombre_de_programacion(antes));
  end if;
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, array[antes.id]) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion,
           ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
     where id = antes.id
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  v_avisos := app.quirofano_cambio_de_dia(p, antes.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id]) || v_avisos
              || app.quirofano_aviso_cirujano(v_servicio, (select c.cirujano_id from public.cirugias c where c.id = p.cirugia_id), p.fecha)
              || app.quirofano_aviso_vigencia(p.cirugia_id, p.fecha);
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote, 'version', p.version, 'fecha', p.fecha,
                            'turno', p.turno, 'estado', p.estado, 'avisos', v_avisos,
                            'nombre', app.nombre_de_programacion(p));
end $$
;
