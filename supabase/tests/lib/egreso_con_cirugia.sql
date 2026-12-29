-- Lo común de las pruebas del egreso con cirugía (1424) y del registro por error (1475): un internado con su cirugía, lo que hace
-- Piso en su guardado y cómo queda cada una. Después de quirofano_dos_personas.sql. Todo ficticio.

-- ── Lo que hará Piso ─────────────────────────────────────────────────────────────────────────────
create function pg_temp.egresa(est uuid, motivo text, detalle text default null) returns jsonb language plpgsql as $$
begin
  update public.estancias set egreso_en = now(), egreso_tipo = case motivo when 'defuncion' then 'defuncion' when 'traslado' then 'traslado'
           when 'alta_voluntaria' then 'alta_voluntaria' when 'cambio_servicio' then 'cambio_servicio' else 'alta' end::public.tipo_egreso,
         egreso_medio = case when motivo not in ('defuncion', 'cambio_servicio') then 'propios_medios'::public.medio_egreso end,
         egreso_destino = case when motivo in ('traslado', 'cambio_servicio') then 'Destino ficticio' end
   where id = est;
  return app.egreso_quitar_cirugias(est, motivo, detalle);
end $$;
create function pg_temp.deshace(est uuid) returns jsonb language plpgsql as $$
begin
  update public.estancias set egreso_en = null, egreso_tipo = null where id = est;
  return app.egreso_regresar_cirugias(est);
end $$;

-- ── Un internado con su cirugía en ese lugar (d: días desde pg_temp.dia) ─────────────────────────
create sequence pg_temp.n;
create function pg_temp.interna(n text, h text default 'a') returns uuid language plpgsql as $$
declare v integer := nextval('pg_temp.n'); e uuid;
begin
  perform pg_temp.soy(case h when 'a' then 'ana' when 'c' then 'dani' else 'carla' end);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias',
    p_nss => (9801369000 + v)::text, p_agregado => '1M1990OR', p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura ficticia',
    p_ingreso_en => now() - interval '2 days', p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  return pg_temp.guardar('e-' || n, e);
end $$;
create function pg_temp.cirugia(n text, est uuid, sala text, d integer, turno text, espacio integer, minutos integer default 90,
                                inicio timestamptz default null, origen text default 'piso') returns uuid language plpgsql as $$
declare e public.estancias; c uuid; p uuid; v_dia date; v_ini timestamptz; v_h jsonb;
begin
  select * into e from public.estancias where id = est;
  v_dia := pg_temp.dia('u' || split_part(sala, '-', 2)) + d;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                               diagnostico_cie10, diagnostico_texto)
    values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, origen::public.origen_cirugia, '79.35', 'Clavo ' || n, 'S72.0', 'Fractura ficticia')
    returning id into c;
  v_h := app.mesa_horas(e.unidad_id, pg_temp.t(sala), v_dia, turno::public.turno_quirurgico,
                        jsonb_build_object('espacio', espacio, 'duracion_min', minutos));
  v_ini := coalesce(inicio, app.instante_en_unidad(e.unidad_id, v_dia, (select (x ->> 'inicio_min')::integer
                                                                           from jsonb_array_elements(v_h -> 'filas') x where (x ->> 'nueva')::boolean)));
  perform set_config('app.mesa_escribe', '1', true);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, inicio, fin,
                                               cirugia_id, estado, hora_fija, programada_por)
    values (e.unidad_id, e.servicio_id, (select h.id from public.servicios_hospital h where h.unidad_id = e.unidad_id
                                            and h.servicio_argus_id = e.servicio_id and h.quitado_en is null), pg_temp.t(sala),
            case when inicio is null then v_dia else app.hoy_de_la_unidad(e.unidad_id) end, case when inicio is null then turno end::public.turno_quirurgico,
            case when inicio is null then espacio end, v_ini, v_ini + make_interval(mins => minutos), c, 'programada', inicio is not null,
            app.personal_actual()) returning id into p;
  perform set_config('app.mesa_escribe', '', true);
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = c;
  perform app.preparar_cirugia_interna(c, (select fecha from public.programaciones_quirofano where id = p));
  perform pg_temp.guardar('c-' || n, c);
  return pg_temp.guardar('p-' || n, p);
end $$;
create function pg_temp.programado(n text, sala text, d integer, turno text, espacio integer, h text default 'a', minutos integer default 90)
returns uuid language plpgsql as $$
begin
  perform pg_temp.interna(n, h);
  perform pg_temp.cirugia(n, pg_temp.t('e-' || n), sala, d, turno, espacio, minutos);
  return pg_temp.t('e-' || n);
end $$;
-- Otra persona pone a una de consulta externa ahí, con la función de la pantalla.
create function pg_temp.ocupa(n text, sala text, d integer, turno text, espacio integer, minutos integer default 90) returns uuid language plpgsql as $$
begin
  perform pg_temp.soy('beto');
  return pg_temp.guardar('p-' || n, (app.fn_ms_programar('cirugia', pg_temp.t('c-' || n), pg_temp.t(sala), pg_temp.dia('ua') + d,
    turno::public.turno_quirurgico, espacio::smallint, false, minutos, null, null, null, true, true) ->> 'programacion_id')::uuid);
end $$;
insert into t select 'c-otra' || x, pg_temp.externa('a', x, '47.09', 'De prueba') from generate_series(1, 6) x;

-- «sala|+día|turno|espacio|hora|estado de la cirugía»; «libre» si no tiene lugar.
create function pg_temp.esta(n text) returns text language sql as $$
  select case when p.id is null then 'libre' else concat_ws('|', s.nombre, '+' || p.fecha - pg_temp.dia('ua'), p.turno, p.espacio,
           to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI')) end || '|' || c.estado || '|' || c.veces_suspendida
    from public.cirugias c left join public.programaciones_quirofano p on p.cirugia_id = c.id and p.liberada_en is null
    left join public.salas s on s.id = p.sala_id where c.id = pg_temp.t('c-' || n) $$;
create function pg_temp.paciente(n text) returns text language sql as $$
  select e.estado || '|' || (select count(*) from public.pendientes x where x.estancia_id = e.id and x.tipo = 'programar_cirugia' and x.estado = 'abierto')
    from public.estancias e where e.id = pg_temp.t('e-' || n) $$;
create function pg_temp.aviso(n text) returns text language sql as $$
  select coalesce(string_agg(x.titulo || ' / ' || x.cuerpo, ' # ' order by x.creado_en, x.clave_dedupe), '-') from public.notificaciones x
   where x.tipo = 'cirugia_egreso' and x.recurso_id = pg_temp.t('e-' || n) and x.resuelta_en is null and x.leida_en is null $$;
create function pg_temp.resultado(r jsonb) returns text language sql as $$
  select coalesce(string_agg(concat_ws('|', x ->> 'resultado', x ->> 'motivo', x ->> 'texto'), ' # '), '-') from jsonb_array_elements(r -> 'cirugias') x $$;
grant execute on all functions in schema pg_temp to public;
grant all on t to public;
