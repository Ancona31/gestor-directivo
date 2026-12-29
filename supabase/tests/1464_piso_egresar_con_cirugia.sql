-- 1464 · Egresar a quien tiene cirugía programada, con las funciones que llama la pantalla de Piso. Dos hospitales (A: Ana, jefa, y
-- Beto, suplente; B: Carla, la vecina). Todo ficticio.
--  1. Permisos y lectura. 2. La prueba clave: egresar, programar a otra en ese lugar y deshacer. 3. Cada motivo, y qué egreso es.
--  4. Lo que no se guarda: sin motivo, cambió mientras tanto, por cerrar. Todo o nada. 5. En ambulancia, con el motivo guardado. 6. Repetido.
--  7. Otro servicio, el protocolo abierto y la que ya estaba suspendida. 8. Cualquier «Deshacer». 9. La vecina.
begin;
\ir lib/quirofano_dos_personas.sql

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
-- Lo que manda la pantalla: el motivo y lo que se veía.
create function pg_temp.visto(n text, motivo text default null, detalle text default null) returns jsonb language sql as $$
  select jsonb_build_object('motivo', motivo, 'detalle', detalle, 'vistas',
    (select coalesce(jsonb_agg(jsonb_build_object('cirugia_id', x -> 'cirugia_id', 'sala', x -> 'sala', 'fecha', x -> 'fecha', 'hora', x -> 'hora')), '[]')
       from jsonb_array_elements(app.cirugias_para_egreso(pg_temp.t('e-' || n)) -> 'cirugias') x)) $$;
create function pg_temp.egresa(n text, tipo text, motivo text default null, detalle text default null, clave uuid default gen_random_uuid(),
                               p_cirugia jsonb default null) returns jsonb language sql as $$
  select app.fn_egresar_censo(pg_temp.t('e-' || n), tipo::public.tipo_egreso,
    case when tipo not in ('defuncion', 'cambio_servicio') then 'propios_medios'::public.medio_egreso end, p_pendientes => 'no_aplican',
    p_destino => case when tipo in ('traslado', 'cambio_servicio') then 'Destino ficticio' end, p_clave => clave,
    p_cirugia => coalesce(p_cirugia, pg_temp.visto(n, motivo, detalle))) $$;
create function pg_temp.deshace(n text) returns jsonb language sql as $$
  select app.fn_regresar_al_censo(pg_temp.t('e-' || n), 'Prueba', (select egreso_capturado_en from public.estancias where id = pg_temp.t('e-' || n)), true) $$;
-- «sala|+día|hora|estado», «libre» si no tiene lugar; y si el paciente sigue en el censo.
create function pg_temp.esta(n text) returns text language sql as $$
  select coalesce(s.nombre || '|+' || p.fecha - pg_temp.dia('ua') || '|' || to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'), 'libre')
         || '|' || c.estado || case when e.egreso_en is null then '|en el censo' else '|egresado' end
    from public.cirugias c join public.estancias e on e.id = c.estancia_id
    left join public.programaciones_quirofano p on p.cirugia_id = c.id and p.liberada_en is null
    left join public.salas s on s.id = p.sala_id where c.id = pg_temp.t('c-' || n) $$;
grant execute on all functions in schema pg_temp to public;
insert into t select 'c-otra' || x, pg_temp.externa('a', x, '47.09', 'De prueba') from generate_series(1, 3) x;

-- ── 1. Permisos y lectura ────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  assert has_function_privilege('authenticated', 'app.cirugias_para_egreso(uuid)', 'execute')
     and has_function_privilege('authenticated', 'app.fn_regresar_al_censo(uuid, text, timestamptz, boolean)', 'execute');
  assert not has_function_privilege('anon', 'app.cirugias_para_egreso(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.egreso_motivo_cirugia(public.estancias, public.tipo_egreso, jsonb)', 'execute');
  perform pg_temp.interna('sin');
  assert app.cirugias_para_egreso(pg_temp.t('e-sin')) = '{"cirugias": [], "por_cerrar": false, "previsto": null}';
  -- Sin cirugía programada, el egreso de siempre: ni motivo ni nada de más, aunque llegue de una versión anterior.
  r := app.fn_egresar_censo(pg_temp.t('e-sin'), 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_clave => gen_random_uuid());
  assert (r ->> 'egresado')::boolean and r #> '{quirofano,quitadas}' = '[]', r::text;
  r := pg_temp.deshace('sin');
  assert r #> '{quirofano,cirugias}' = '[]' and r ->> 'cama' is null, r::text;
end $$;

-- ── 2. La prueba clave ───────────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb; antes text;
begin
  perform pg_temp.interna('clave', 'propia-a', 0);
  perform pg_temp.pide_material('clave', true);
  antes := pg_temp.esta('clave');
  r := app.cirugias_para_egreso(pg_temp.t('e-clave')) #> '{cirugias,0}';
  assert r ->> 'sala' = 'Propia' and r ->> 'hora' = '08:00' and r ->> 'fecha' = pg_temp.dia('ua')::text
     and r -> 'material' = '{"que": "Placa clave", "confirmado": true}', r::text;
  -- Mirar la alerta y cancelar no cambia nada.
  assert pg_temp.esta('clave') = antes and antes = 'Propia|+0|08:00|programada|en el censo', antes;

  -- Egresar y deshacer con el lugar libre: todo como estaba.
  r := pg_temp.egresa('clave', 'alta', 'no_quiere');
  assert r #>> '{quirofano,quitadas,0,motivo}' = 'Egresó: ya no se quiere operar' and pg_temp.esta('clave') = 'libre|suspendida|egresado', r::text;
  assert r #> '{quirofano,quitadas,0,material}' = '{"que": "Placa clave", "cancelado": true}', r::text;
  r := pg_temp.deshace('clave');
  assert r #>> '{quirofano,cirugias,0,resultado}' = 'en_su_lugar' and pg_temp.esta('clave') = antes, r::text;
  assert r #> '{quirofano,cirugias,0,material}' = '{"que": "Placa clave", "resultado": "igual"}', r::text;

  -- Otra vez, y ahora Beto programa a otra en ese lugar: al deshacer, la otra se queda y esta espera fecha.
  perform pg_temp.egresa('clave', 'alta', 'no_quiere');
  perform pg_temp.soy('beto');
  perform app.fn_ms_programar('cirugia', pg_temp.t('c-otra1'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, false, 90,
                              null, null, null, true, true);
  perform pg_temp.soy('ana');
  r := pg_temp.deshace('clave');
  assert r #>> '{quirofano,cirugias,0,resultado}' = 'por_programar' and r #>> '{quirofano,cirugias,0,motivo}' = 'ocupado'
     and r #>> '{quirofano,cirugias,0,material,resultado}' = 'solicitado', r::text;
  assert pg_temp.esta('clave') = 'libre|en_cola|en el censo', pg_temp.esta('clave');
  assert (select count(*) from public.programaciones_quirofano p where p.sala_id = pg_temp.t('propia-a') and p.fecha = pg_temp.dia('ua')
             and p.liberada_en is null and p.cirugia_id = pg_temp.t('c-otra1')) = 1, 'se quitó a la otra';
end $$;

-- ── 3. Cada motivo dice qué egreso es ────────────────────────────────────────────────────────────
do $$
declare m record; r jsonb; n text; d integer := 0; s public.cirugia_suspensiones;
begin
  for m in select * from (values ('alta', 'no_quiere', null, 'egreso_no_quiere'), ('alta', 'no_necesita', null, 'egreso_no_necesita'),
             ('alta', 'otra', 'Se va a su pueblo', 'egreso_otra'), ('alta_voluntaria', 'alta_voluntaria', null, 'egreso_alta_voluntaria'),
             ('traslado', 'traslado', null, 'egreso_traslado'), ('defuncion', 'defuncion', null, 'defuncion')) x (tipo, motivo, detalle, causa) loop
    d := d + 1;
    n := 'm-' || m.motivo;
    perform pg_temp.interna(n, 'propia-a', d);
    r := pg_temp.egresa(n, m.tipo, m.motivo, m.detalle);
    select * into s from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-' || n);
    assert (s.causa, s.detalle, s.tipo) is not distinct from
           (m.causa, m.detalle, case m.motivo when 'defuncion' then 'cancelada' else 'suspendida' end), s::text;
    assert (select egreso_tipo::text from public.estancias where id = pg_temp.t('e-' || n)) = m.tipo;
    assert pg_temp.deshace(n) #>> '{quirofano,cirugias,0,resultado}' = 'en_su_lugar';
  end loop;
end $$;

-- ── 3 bis. En lista de espera, sin fecha: también pide motivo, sale de la lista y al deshacer vuelve ──
create function pg_temp.a_la_espera(n text) returns void language plpgsql as $$
begin
  perform pg_temp.interna(n, 'propia-a', 12);
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where cirugia_id = pg_temp.t('c-' || n);
  perform set_config('app.mesa_escribe', '', true);
  update public.cirugias set estado = 'en_cola', programacion_actual_id = null where id = pg_temp.t('c-' || n);
end $$;
do $$
declare f jsonb; r jsonb; m record;
begin
  perform pg_temp.a_la_espera('espera');
  perform pg_temp.pide_material('espera', true);
  r := app.cirugias_para_egreso(pg_temp.t('e-espera'));
  assert r #>> '{cirugias,0,que}' = 'Clavo espera' and r #> '{cirugias,0,fecha}' = 'null' and r #> '{cirugias,0,sala}' = 'null'
     and not (r ->> 'por_cerrar')::boolean and jsonb_array_length(r -> 'cirugias') = 1, r::text;
  -- La base lo exige, también a quien no pasa por la pantalla.
  f := pg_temp.falla($q$select pg_temp.egresa('espera', 'alta')$q$);
  assert f ->> 'pista' = 'falta_motivo_cirugia', f::text;
  f := pg_temp.falla($q$select pg_temp.egresa('espera', 'alta', p_cirugia => '{"motivo": "no_quiere", "vistas": []}')$q$);
  assert f ->> 'pista' = 'cirugia_cambio', f::text;
  assert pg_temp.esta('espera') = 'libre|en_cola|en el censo', pg_temp.esta('espera');
  for m in select * from (values ('alta', 'no_quiere'), ('traslado', null), ('defuncion', null)) x (tipo, motivo) loop
    r := pg_temp.egresa('espera', m.tipo, m.motivo);
    assert r #>> '{quirofano,quitadas,0,que}' = 'Clavo espera' and (r #>> '{quirofano,quitadas,0,material,cancelado}')::boolean
       and pg_temp.esta('espera') = 'libre|cancelada|egresado', m.tipo || r::text;
    assert (select c.veces_suspendida = 0 from public.cirugias c where c.id = pg_temp.t('c-espera'))
       and (select (x.tipo, x.causa) = ('cancelada', case m.tipo when 'defuncion' then 'defuncion' else 'egreso_' || coalesce(m.motivo, m.tipo) end)
              from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-espera') and x.anulada_en is null), m.tipo;
    assert app.ms_cola()::text not like '%' || pg_temp.t('c-espera') || '%', 'sigue en la lista';
    r := pg_temp.deshace('espera');
    assert r #>> '{quirofano,cirugias,0,resultado}' = 'por_programar' and r #>> '{quirofano,cirugias,0,motivo}' = 'sin_lugar'
       and pg_temp.esta('espera') = 'libre|en_cola|en el censo', m.tipo || r::text;
  end loop;
  -- Con dos en el mismo egreso, una con lugar y otra de consulta externa sin él: cada una queda como le toca.
  perform pg_temp.interna('dos', 'propia-a', 26);
  insert into t values ('c-ext', pg_temp.externa('a', 4, '47.09', 'De prueba'));
  set local session_replication_role = replica;
  update public.cirugias set paciente_id = (select paciente_id from public.estancias where id = pg_temp.t('e-dos')), estancia_id = pg_temp.t('e-dos')
   where id = pg_temp.t('c-ext');
  set local session_replication_role = origin;
  perform pg_temp.soy('ana');
  assert (select x.estado = 'en_cola' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-ext'));
  r := app.cirugias_para_egreso(pg_temp.t('e-dos'));
  assert jsonb_array_length(r -> 'cirugias') = 2 and not (r ->> 'por_cerrar')::boolean, r::text;
  r := pg_temp.egresa('dos', 'alta', 'no_quiere');
  assert (select string_agg(x ->> 'tipo' || (x -> 'fecha' = 'null')::text, ' ' order by x ->> 'tipo') from jsonb_array_elements(r #> '{quirofano,quitadas}') x)
         = 'canceladatrue suspendidafalse', r::text;
  assert (select string_agg(c.estado || '|' || c.veces_suspendida, ' ' order by c.origen::text) from public.cirugias c
           where c.id in (pg_temp.t('c-dos'), pg_temp.t('c-ext'))) = 'cancelada|0 suspendida|1';
  assert app.cola_suspendidas()::text not like '%' || pg_temp.t('c-ext') || '%' and app.ms_cola()::text not like '%' || pg_temp.t('c-ext') || '%';
  -- El aviso al jefe habla solo de la que dejó un lugar.
  assert (select string_agg(x.cuerpo, ' ') from public.notificaciones x where x.recurso_id = pg_temp.t('e-dos') and x.tipo = 'cirugia_egreso') like 'Clavo dos. %Quedó libre: %'
     and (select count(*) = 1 from public.notificaciones x where x.recurso_id = pg_temp.t('e-dos') and x.tipo = 'cirugia_egreso' and x.cuerpo not like '%De prueba%');
  assert (select x.estado = 'cancelada' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-ext'));
  assert (select not x.abierta and x.cerrada_el = app.hoy_de_la_unidad(pg_temp.k('ua')) from app.solicitudes_servicio_cierres() x
           join public.solicitudes_externa y on y.id = x.solicitud_id where y.cirugia_id = pg_temp.t('c-ext'));
  -- Mientras siga egresado no toma fecha ni vuelve a la lista.
  assert pg_temp.falla(format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint, p_sin_protocolo => true, p_festivo_ok => true)',
                              pg_temp.t('c-ext'), pg_temp.t('propia-a'), pg_temp.dia('ua') + 27)) is not null;
  assert pg_temp.falla(format('update public.cirugias set estado = ''en_cola'' where id = %L', pg_temp.t('c-ext'))) ->> 'pista' = 'paciente_egresado';
  r := pg_temp.deshace('dos');
  assert (select string_agg(c.estado || '|' || c.veces_suspendida, ' ' order by c.origen::text) from public.cirugias c
           where c.id in (pg_temp.t('c-dos'), pg_temp.t('c-ext'))) = 'en_cola|0 programada|0', r::text;
  assert (select x.estado = 'en_cola' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-ext'));

  -- La vecina no la ve ni la quita.
  perform pg_temp.soy('carla');
  assert pg_temp.falla(format('select app.cirugias_para_egreso(%L)', pg_temp.t('e-espera'))) ->> 'codigo' = 'P0002';
  assert pg_temp.falla(format('select app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', p_pendientes => ''no_aplican'')', pg_temp.t('e-espera'))) ->> 'codigo' = 'P0002';
  perform pg_temp.soy('ana');
  assert pg_temp.esta('espera') = 'libre|en_cola|en el censo', pg_temp.esta('espera');
end $$;

-- ── 4. Lo que no se guarda: el paciente sigue en el censo y su cirugía en su lugar ───────────────
do $$
declare
  f jsonb; v jsonb; antes text; abiertos bigint;
begin
  perform pg_temp.interna('no', 'propia-a', 10, p_protocolo => true);
  antes := pg_temp.esta('no');
  select count(*) into abiertos from public.pendientes where estancia_id = pg_temp.t('e-no') and estado = 'abierto';
  assert abiertos > 0;
  -- De alta sin motivo; de una versión anterior; con un motivo que no existe; «otra causa» sin escribirla.
  f := pg_temp.falla($q$select pg_temp.egresa('no', 'alta')$q$);
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'falta_motivo_cirugia', f::text;
  f := pg_temp.falla($q$select pg_temp.egresa('no', 'alta', p_cirugia => '{}')$q$);
  assert f ->> 'pista' = 'falta_motivo_cirugia', f::text;
  assert pg_temp.falla($q$select pg_temp.egresa('no', 'alta', 'traslado')$q$) ->> 'codigo' = '22023';
  assert pg_temp.falla($q$select pg_temp.egresa('no', 'alta', 'otra', '  ')$q$) ->> 'pista' = 'detalle';
  -- La programaron o la movieron mientras tanto: también en los egresos que ya dicen su motivo.
  f := pg_temp.falla($q$select pg_temp.egresa('no', 'traslado', p_cirugia => '{"vistas": []}')$q$);
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'cirugia_cambio' and f #>> '{detalle,cirugias,0,que}' = 'Clavo no', f::text;
  v := pg_temp.visto('no', 'no_quiere');
  assert pg_temp.falla(format($q$select pg_temp.egresa('no', 'alta', p_cirugia => %L)$q$, jsonb_set(v, '{vistas,0,hora}', '"07:15"'))) ->> 'pista' = 'cirugia_cambio';
  assert pg_temp.falla(format($q$select pg_temp.egresa('no', 'alta', p_cirugia => %L)$q$, jsonb_set(v, '{vistas,0,sala}', '"Otra"'))) ->> 'pista' = 'cirugia_cambio';
  assert pg_temp.falla(format($q$select pg_temp.egresa('no', 'alta', p_cirugia => %L)$q$, jsonb_set(v, '{vistas,0,fecha}', '"2020-01-01"'))) ->> 'pista' = 'cirugia_cambio';
  assert pg_temp.esta('no') = antes and abiertos = (select count(*) from public.pendientes where estancia_id = pg_temp.t('e-no') and estado = 'abierto'),
    'algo se quedó guardado: ' || pg_temp.esta('no');

  -- La que se veía ya no está: la suspendió otra persona. Tampoco se egresa sin decirlo, aunque el egreso ya diga su motivo.
  perform pg_temp.interna('quitada', 'propia-a', 21);
  v := pg_temp.visto('quitada', 'no_quiere');
  perform pg_temp.soy('beto');
  perform app.fn_suspender(pg_temp.t('c-quitada'), 'suspendida', 'falta_insumos');
  perform pg_temp.soy('ana');
  for f in select pg_temp.falla(format($q$select pg_temp.egresa('quitada', %L, p_cirugia => %L)$q$, x, v)) from unnest(array['alta', 'traslado']) x loop
    assert f ->> 'pista' = 'cirugia_cambio' and f #> '{detalle,cirugias}' = '[]', f::text;
  end loop;
  assert pg_temp.esta('quitada') = 'libre|suspendida|en el censo', pg_temp.esta('quitada');
  assert (pg_temp.egresa('quitada', 'alta', p_cirugia => '{"vistas": []}') ->> 'egresado')::boolean;

  -- Hoy, con la hora pasada y sin cerrar: primero se cierra. Nada se egresa.
  perform pg_temp.interna('paso', 'propia-a', p_inicio => now() - interval '1 minute');
  assert (app.cirugias_para_egreso(pg_temp.t('e-paso')) ->> 'por_cerrar')::boolean;
  f := pg_temp.falla($q$select pg_temp.egresa('paso', 'alta', 'no_quiere')$q$);
  assert f ->> 'pista' = 'cirugia_por_cerrar', f::text;
  assert (select egreso_en is null from public.estancias where id = pg_temp.t('e-paso'));

  -- Todo o nada: si el pedido de material no se puede apartar, tampoco se egresa.
  execute $f$create function pg_temp.truena() returns trigger language plpgsql as 'begin raise exception ''truena'' using errcode = ''P0001''; end'$f$;
  execute 'create trigger zz_truena before insert on public.cirugia_suspensiones for each row execute function pg_temp.truena()';
  assert pg_temp.falla($q$select pg_temp.egresa('no', 'alta', 'no_quiere')$q$) ->> 'codigo' = 'P0001' and pg_temp.esta('no') = antes, pg_temp.esta('no');
  execute 'drop trigger zz_truena on public.cirugia_suspensiones';
end $$;

-- ── 5. En ambulancia: se quita cuando se va, no al pedirla ───────────────────────────────────────
do $$
declare r jsonb; antes text; v_amb text;
begin
  perform pg_temp.interna('amb', 'propia-a', 11);
  antes := pg_temp.esta('amb');
  foreach v_amb in array array['no_solicitada', 'solicitada'] loop
    r := app.fn_egresar_censo(pg_temp.t('e-amb'), 'alta', 'ambulancia', v_amb, 'no_aplican', p_clave => gen_random_uuid(), p_cirugia => pg_temp.visto('amb', 'no_quiere'));
    assert not (r ->> 'egresado')::boolean and r -> 'quirofano' is null and pg_temp.esta('amb') = antes, r::text || pg_temp.esta('amb');
  end loop;
  r := app.fn_egresar_censo(pg_temp.t('e-amb'), 'alta', 'ambulancia', 'disponible', 'no_aplican', p_clave => gen_random_uuid(), p_cirugia => pg_temp.visto('amb', 'no_quiere'));
  assert (r ->> 'egresado')::boolean and pg_temp.esta('amb') = 'libre|suspendida|egresado', r::text;
end $$;

-- El motivo dicho cuando la ambulancia todavía no está.
create function pg_temp.sin_ambulancia(n text, tipo text, motivo text, detalle text default null, p_previsto text default null) returns jsonb language sql as $$
  select app.fn_egresar_censo(pg_temp.t('e-' || n), tipo::public.tipo_egreso, 'ambulancia', 'solicitada', p_destino => case when tipo = 'traslado' then 'Unidad ficticia' end,
    p_clave => gen_random_uuid(), p_cirugia => pg_temp.visto(n, motivo, detalle) || jsonb_build_object('previsto', p_previsto)) $$;
create function pg_temp.previsto(n text) returns jsonb language sql as $$ select nullif(app.cirugias_para_egreso(pg_temp.t('e-' || n)) -> 'previsto', 'null') $$;
grant execute on all functions in schema pg_temp to public;
do $$
declare v jsonb; f jsonb; en text;
begin
  perform pg_temp.interna('prev', 'propia-a', 15);
  assert pg_temp.previsto('prev') is null;
  -- Sin motivo, o con una causa sin escribir, tampoco se guarda la demora.
  assert pg_temp.falla($q$select pg_temp.sin_ambulancia('prev', 'alta', null)$q$) ->> 'pista' = 'falta_motivo_cirugia';
  assert pg_temp.falla($q$select pg_temp.sin_ambulancia('prev', 'alta', 'otra', ' ')$q$) ->> 'pista' = 'detalle';
  assert (select estado <> 'alta_demorada' from public.estancias where id = pg_temp.t('e-prev'));
  perform pg_temp.sin_ambulancia('prev', 'alta', 'otra', ' Se va a su pueblo ');
  v := pg_temp.previsto('prev');
  assert v - 'en' = '{"motivo": "otra", "detalle": "Se va a su pueblo", "destino": null, "igual": true}', v::text;
  en := v ->> 'en';
  -- Repetirlo no lo cambia, aunque la pantalla no supiera que ya se había guardado.
  perform pg_temp.sin_ambulancia('prev', 'alta', 'otra', 'Se va a su pueblo');
  assert pg_temp.previsto('prev') ->> 'en' = en;

  -- Se corrige; quien no vio la corrección no pone otro motivo encima, ni al volver a pedir la ambulancia ni al irse.
  perform pg_temp.sin_ambulancia('prev', 'traslado', 'traslado', p_previsto => en);
  v := pg_temp.previsto('prev');
  assert v ->> 'motivo' = 'traslado' and v ->> 'destino' = 'Unidad ficticia' and v -> 'detalle' = 'null' and v ->> 'en' <> en, v::text;
  f := pg_temp.falla(format($q$select pg_temp.sin_ambulancia('prev', 'alta', 'no_quiere', p_previsto => %L)$q$, en));
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'motivo_cambio', f::text;
  f := pg_temp.falla(format($q$select pg_temp.egresa('prev', 'alta', p_cirugia => pg_temp.visto('prev', 'no_quiere') || '{"previsto": null}')$q$));
  assert f ->> 'pista' = 'motivo_cambio' and pg_temp.previsto('prev') = v, f::text;

  -- La mueven: el motivo sigue ahí, y se sabe que ya no es la misma.
  perform pg_temp.soy('beto');
  perform app.fn_ms_mover((select programacion_actual_id from public.cirugias where id = pg_temp.t('c-prev')), null, pg_temp.t('propia-a'), pg_temp.dia('ua') + 16, 'matutino', 1::smallint);
  perform pg_temp.soy('ana');
  assert pg_temp.previsto('prev') = v || '{"igual": false}', pg_temp.previsto('prev')::text;
  perform pg_temp.sin_ambulancia('prev', 'traslado', 'traslado', p_previsto => v ->> 'en');
  v := pg_temp.previsto('prev');
  assert (v ->> 'igual')::boolean;

  -- Se va, y se deshace: vuelve a su alta demorada con el motivo que tenía.
  perform app.fn_egresar_censo(pg_temp.t('e-prev'), 'traslado', 'ambulancia', 'disponible', 'no_aplican', p_destino => 'Unidad ficticia',
    p_clave => gen_random_uuid(), p_cirugia => pg_temp.visto('prev', 'traslado') || jsonb_build_object('previsto', v ->> 'en'));
  assert pg_temp.esta('prev') = 'libre|suspendida|egresado', pg_temp.esta('prev');
  perform pg_temp.deshace('prev');
  assert pg_temp.previsto('prev') = v, pg_temp.previsto('prev')::text;

  -- «Deshacer» la demora lo quita, y no vuelve con la siguiente.
  perform app.fn_cambiar_estado(pg_temp.t('e-prev'), 'en_evolucion', 'Prueba');
  assert pg_temp.previsto('prev') is null;
  perform app.fn_cambiar_estado(pg_temp.t('e-prev'), 'alta_demorada', 'Sin ambulancia');
  assert pg_temp.previsto('prev') is null;

  -- Sin cirugía ya no hay motivo que guardar: se quita el que hubiera.
  perform pg_temp.sin_ambulancia('prev', 'alta', 'no_necesita');
  assert pg_temp.previsto('prev') ->> 'motivo' = 'no_necesita';
  perform app.fn_suspender(pg_temp.t('c-prev'), 'suspendida', 'falta_insumos');
  assert not (pg_temp.previsto('prev') ->> 'igual')::boolean;
  perform pg_temp.sin_ambulancia('prev', 'alta', null, p_previsto => pg_temp.previsto('prev') ->> 'en');
  assert pg_temp.previsto('prev') is null;
end $$;
-- Cancelar el alta iniciada también lo quita.
do $$
declare v_alta uuid; v_prog uuid;
begin
  perform pg_temp.interna('canc', 'propia-a', 17);
  update public.pendientes set estado = 'cancelado', cierre_decision = 'no_aplica', cerrado_en = now() where estancia_id = pg_temp.t('e-canc') and estado = 'abierto';
  -- El alta se inició antes de que lo programaran: con cirugía no se inicia.
  execute 'alter table public.cirugias disable trigger user';
  select programacion_actual_id into v_prog from public.cirugias where id = pg_temp.t('c-canc');
  update public.cirugias set estado = 'cancelada', programacion_actual_id = null where id = pg_temp.t('c-canc');
  v_alta := (app.fn_dar_de_alta(pg_temp.t('e-canc'), 0) ->> 'alta_id')::uuid;
  update public.cirugias set estado = 'programada', programacion_actual_id = v_prog where id = pg_temp.t('c-canc');
  execute 'alter table public.cirugias enable trigger user';
  perform pg_temp.sin_ambulancia('canc', 'alta', 'no_quiere');
  assert pg_temp.previsto('canc') ->> 'motivo' = 'no_quiere';
  perform app.fn_cancelar_alta(v_alta);
  assert pg_temp.previsto('canc') is null and pg_temp.esta('canc') = 'Propia|+17|08:00|programada|en el censo';
  perform pg_temp.sin_ambulancia('canc', 'alta', 'no_quiere');
end $$;

-- ── 6. Repetido: no vuelve a quitar ni a preguntar ───────────────────────────────────────────────
do $$
declare r jsonb; v uuid := gen_random_uuid(); lo_visto jsonb; d jsonb; v_egreso timestamptz;
begin
  perform pg_temp.interna('rep', 'propia-a', 12);
  lo_visto := pg_temp.visto('rep', 'no_necesita');
  perform pg_temp.egresa('rep', 'alta', clave => v, p_cirugia => lo_visto);
  r := pg_temp.egresa('rep', 'alta', clave => v, p_cirugia => lo_visto);
  assert (r ->> 'repetido')::boolean and r -> 'quirofano' is null, r::text;
  assert (select count(*) from public.cirugia_suspensiones where cirugia_id = pg_temp.t('c-rep')) = 1;
  -- «Deshacer» dos veces: la segunda contesta que ya regresó, sin tocar la cirugía.
  select egreso_capturado_en into v_egreso from public.estancias where id = pg_temp.t('e-rep');
  perform app.fn_regresar_al_censo(pg_temp.t('e-rep'), 'Prueba', v_egreso);
  d := app.fn_regresar_al_censo(pg_temp.t('e-rep'), 'Prueba', v_egreso);
  assert d ->> 'estancia_id' = pg_temp.t('e-rep')::text and d -> 'quirofano' is null and pg_temp.esta('rep') = 'Propia|+12|08:00|programada|en el censo', d::text;
end $$;

-- ── 6b. Con lo visto (1459) y la cirugía a la vez: cada comprobación avisa por su lado y nada cambia ──
do $$
declare v jsonb; c jsonb; f jsonb; q text; m text;
begin
  perform pg_temp.interna('par', 'propia-a', 15);
  c := pg_temp.visto('par', 'no_necesita');
  select jsonb_build_object('cama', jsonb_build_object('cama', e.cama, 'ajena', e.cama_ajena), 'estado', jsonb_build_object('estado', e.estado, 'motivo', e.estado_motivo),
           'pendientes', (select coalesce(jsonb_agg(p.id), '[]') from public.pendientes p where p.estancia_id = e.id))
    into v from public.estancias e where e.id = pg_temp.t('e-par');
  perform pg_temp.soy('beto');
  perform app.fn_crear_pendiente(pg_temp.t('e-par'), 'otro', 'Avisar resultado');
  perform pg_temp.soy('ana');
  foreach m in array array['app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', null, ''no_aplican'', p_visto => %L, p_cirugia => %L)',
                           'app.fn_egresar_cambio_servicio(%L, ''Medicina Interna'', p_pendientes => ''no_aplican'', p_visto => %L, p_cirugia => %L)'] loop
    q := 'select ' || m;
    -- Beto agregó un pendiente que Ana no vio.
    f := pg_temp.falla(format(q, pg_temp.t('e-par'), v, c));
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
    -- Con el pendiente ya visto, pero otra hora de la cirugía.
    f := pg_temp.falla(format(q, pg_temp.t('e-par'), v - 'pendientes', jsonb_set(c, '{vistas,0,hora}', '"07:15"')));
    assert f ->> 'pista' = 'cirugia_cambio', f::text;
    assert pg_temp.esta('par') = 'Propia|+15|08:00|programada|en el censo', pg_temp.esta('par');
  end loop;
  perform app.fn_egresar_censo(pg_temp.t('e-par'), 'alta', 'propios_medios', null, 'no_aplican', p_visto => v - 'pendientes', p_cirugia => c);
  assert pg_temp.esta('par') = 'libre|suspendida|egresado', pg_temp.esta('par');
end $$;

-- ── 6c. Cambia solo su material: no se guarda con el que se veía; sin decirlo (una pantalla de antes), como antes ──
do $$
declare c jsonb; f jsonb;
begin
  perform pg_temp.interna('mat', 'propia-a', 16);
  perform pg_temp.pide_material('mat', false);
  c := pg_temp.visto('mat', 'no_necesita');
  c := jsonb_set(c, '{vistas,0,material}', app.cirugias_para_egreso(pg_temp.t('e-mat')) #> '{cirugias,0,material}');
  assert c #>> '{vistas,0,material,confirmado}' = 'false', c::text;
  perform pg_temp.soy('beto');
  update public.solicitudes_material set estado = 'confirmado', confirmada_en = now(), confirmada_por = pg_temp.k('p-beto'), confirmada_via = 'jefe'
   where cirugia_id = pg_temp.t('c-mat');
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format('select pg_temp.egresa(''mat'', ''alta'', p_cirugia => %L)', c));
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'cirugia_cambio', f::text;
  f := pg_temp.falla(format('select pg_temp.egresa(''mat'', ''alta'', p_cirugia => %L)', jsonb_set(c, '{vistas,0,material}', 'null')));
  assert f ->> 'pista' = 'cirugia_cambio', f::text;
  assert pg_temp.esta('mat') = 'Propia|+16|08:00|programada|en el censo', pg_temp.esta('mat');
  perform pg_temp.egresa('mat', 'alta', p_cirugia => jsonb_set(c, '{vistas,0,material,confirmado}', 'true'));
  assert pg_temp.esta('mat') = 'libre|suspendida|egresado', pg_temp.esta('mat');
end $$;

-- ── 7. Otro servicio, el protocolo abierto y la que ya estaba suspendida ─────────────────────────
do $$
declare r jsonb; m record;
begin
  perform pg_temp.interna('otro', 'propia-a', 13);
  r := app.fn_egresar_cambio_servicio(pg_temp.t('e-otro'), 'Medicina Interna', 'MI-1', 'no_aplican', p_clave => gen_random_uuid(),
                                      p_cirugia => pg_temp.visto('otro', 'cambio_servicio'));
  assert r #>> '{quirofano,quitadas,0,motivo}' = 'Egresó: pasa a otro servicio' and r ->> 'cama_destino' = 'MI-1', r::text;

  -- El motivo de la alerta también cierra su protocolo, en palabras; al deshacer vuelve abierto.
  for m in select * from (values ('no_quiere', 'no_quiere', 'Ya no se quiere operar'), ('otra', 'otra_causa', 'Otra causa')) x (motivo, clave, texto) loop
    perform pg_temp.interna('prot-' || m.motivo, 'propia-a', 14, p_protocolo => true);
    assert app.protocolo_pendiente(e) from public.estancias e where e.id = pg_temp.t('e-prot-' || m.motivo);
    perform app.fn_egresar_censo(pg_temp.t('e-prot-' || m.motivo), 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => m.clave,
      p_clave => gen_random_uuid(), p_cirugia => pg_temp.visto('prot-' || m.motivo, m.motivo, 'Causa ficticia'));
    assert exists (select from public.pendientes x where x.estancia_id = pg_temp.t('e-prot-' || m.motivo) and x.cierre_nota = 'Se va sin operarse: ' || m.texto);
    assert (select bool_and((x ->> 'resultado') = 'en_su_lugar') from jsonb_array_elements(pg_temp.deshace('prot-' || m.motivo) #> '{quirofano,cirugias}') x);
    assert app.protocolo_pendiente(e) from public.estancias e where e.id = pg_temp.t('e-prot-' || m.motivo);
    perform app.fn_suspender(pg_temp.t('c-prot-' || m.motivo), 'suspendida', 'falta_insumos');
  end loop;

  -- La que ya estaba suspendida no abre la alerta, pero sale de «Suspendidas» al egresar y vuelve al deshacer.
  assert app.cirugias_para_egreso(pg_temp.t('e-prot-otra')) -> 'cirugias' = '[]';
  r := app.fn_egresar_censo(pg_temp.t('e-prot-otra'), 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => 'manejo_conservador',
                            p_clave => gen_random_uuid(), p_cirugia => '{"vistas": []}');
  assert r #>> '{quirofano,ya_suspendidas,0,resultado}' = 'fuera' and r #> '{quirofano,quitadas}' = '[]', r::text;
  r := pg_temp.deshace('prot-otra');
  assert r #>> '{quirofano,ya_suspendidas,0,resultado}' = 'en_suspendidas' and r #> '{quirofano,cirugias}' = '[]', r::text;
end $$;

-- ── 8. Cualquier «Deshacer» la regresa, también el que contesta la estancia; y si no se puede, no se deshace nada ─
do $$
declare v public.estancias;
begin
  perform pg_temp.interna('viejo', 'propia-a', 20);
  perform pg_temp.egresa('viejo', 'alta', 'no_quiere');
  v := app.fn_deshacer_egreso(pg_temp.t('e-viejo'), 'Prueba');
  assert v.id = pg_temp.t('e-viejo') and v.egreso_en is null and pg_temp.esta('viejo') = 'Propia|+20|08:00|programada|en el censo', pg_temp.esta('viejo');

  perform pg_temp.egresa('viejo', 'alta', 'no_quiere');
  execute 'create trigger zz_truena before update on public.cirugia_suspensiones for each row execute function pg_temp.truena()';
  assert pg_temp.falla($q$select pg_temp.deshace('viejo')$q$) ->> 'codigo' = 'P0001' and pg_temp.esta('viejo') = 'libre|suspendida|egresado', pg_temp.esta('viejo');
  execute 'drop trigger zz_truena on public.cirugia_suspensiones';
  perform pg_temp.deshace('viejo');
end $$;

-- ── 9. La vecina no lee, no egresa ni deshace lo de A ────────────────────────────────────────────
do $$
declare antes text := pg_temp.esta('viejo'); v text; lo_visto text := pg_temp.visto('viejo', 'no_quiere')::text;
begin
  perform pg_temp.soy('carla');
  assert app.egreso_previsto(pg_temp.t('e-canc')) is null;
  foreach v in array array[
    format('select app.cirugias_para_egreso(%L)', pg_temp.t('e-viejo')),
    format('select app.fn_egresar_censo(%L, ''alta'', ''propios_medios'', p_pendientes => ''no_aplican'', p_cirugia => %L)', pg_temp.t('e-viejo'), lo_visto),
    format('select app.fn_egresar_cambio_servicio(%L, ''Otro'', p_pendientes => ''no_aplican'', p_cirugia => %L)', pg_temp.t('e-viejo'), lo_visto),
    format('select app.fn_regresar_al_censo(%L, ''Prueba'')', pg_temp.t('e-otro'))] loop
    assert pg_temp.no_la_ve(v), v;
  end loop;
  perform pg_temp.soy('ana');
  assert pg_temp.previsto('canc') ->> 'motivo' = 'no_quiere' and pg_temp.esta('viejo') = antes and pg_temp.esta('otro') = 'libre|suspendida|egresado';
end $$;
rollback;
