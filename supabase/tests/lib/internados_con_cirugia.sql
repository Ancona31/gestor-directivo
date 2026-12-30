-- Internados con cirugía programada y su material, para egresar (1475), retirar y anular (1497). Va después de
-- quirofano_dos_personas.sql. Todo ficticio.
create sequence pg_temp.n;
-- Un internado; con sala, su cirugía ahí (d: días desde pg_temp.dia; con p_inicio, hoy a esa hora).
create function pg_temp.interna(n text, sala text default null, d integer default 0, p_inicio timestamptz default null,
                                p_protocolo boolean default false) returns uuid language plpgsql as $$
declare
  v integer := nextval('pg_temp.n'); e public.estancias; c uuid; p uuid; v_dia date; v_ini timestamptz; v_id uuid;
begin
  perform pg_temp.soy('ana');
  v_id := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => (9801446000 + v)::text, p_agregado => '1M1990OR',
    p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '2 days',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => p_protocolo)
    ->> 'estancia_id')::uuid;
  select * into e from public.estancias where id = v_id;
  perform pg_temp.guardar('e-' || n, e.id);
  if sala is null then
    return e.id;
  end if;
  v_dia := case when p_inicio is null then pg_temp.dia('ua') + d else app.hoy_de_la_unidad(e.unidad_id) end;
  v_ini := coalesce(p_inicio, app.instante_en_unidad(e.unidad_id, v_dia, 480));
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '79.35', 'Clavo ' || n, 'S72.0', 'Fractura ficticia') returning id into c;
  perform set_config('app.mesa_escribe', '1', true);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, inicio, fin,
                                               cirugia_id, estado, hora_fija, programada_por)
    values (e.unidad_id, e.servicio_id, (select h.id from public.servicios_hospital h where h.unidad_id = e.unidad_id
                                            and h.servicio_argus_id = e.servicio_id and h.quitado_en is null), pg_temp.t(sala), v_dia,
            case when p_inicio is null then 'matutino' end::public.turno_quirurgico, case when p_inicio is null then 1 end, v_ini,
            v_ini + interval '90 minutes', c, 'programada', p_inicio is not null, app.personal_actual()) returning id into p;
  perform set_config('app.mesa_escribe', '', true);
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = c;
  perform app.preparar_cirugia_interna(c, v_dia);
  perform pg_temp.guardar('c-' || n, c);
  return e.id;
end $$;
create function pg_temp.pide_material(n text, confirmado boolean) returns void language sql as $$
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por,
                                           confirmada_en, confirmada_por, confirmada_via)
    select c.unidad_id, c.servicio_id, 'piso', c.id, c.estancia_id, 'Placa ' || n, (case when confirmado then 'confirmado' else 'solicitado' end)::public.estado_material,
           pg_temp.k('p-ana'), case when confirmado then now() end, case when confirmado then pg_temp.k('p-ana') end, case when confirmado then 'jefe' end
      from public.cirugias c where c.id = pg_temp.t('c-' || n) $$;
-- «sala|+día|hora|estado», «libre» si no tiene lugar; y si el paciente sigue en el censo.
create function pg_temp.esta(n text) returns text language sql as $$
  select coalesce(s.nombre || '|+' || p.fecha - pg_temp.dia('ua') || '|' || to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'), 'libre')
         || '|' || c.estado || case when e.egreso_en is null then '|en el censo' else '|egresado' end
    from public.cirugias c join public.estancias e on e.id = c.estancia_id
    left join public.programaciones_quirofano p on p.cirugia_id = c.id and p.liberada_en is null
    left join public.salas s on s.id = p.sala_id where c.id = pg_temp.t('c-' || n) $$;
