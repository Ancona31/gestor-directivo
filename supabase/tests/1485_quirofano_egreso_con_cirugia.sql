-- 1485 · Egresar a un paciente con cirugía programada, y deshacerlo. Dos hospitales y, en A, dos servicios: Ana (jefa) y Beto
-- (suplente) de Ortopedia, Rosa (residente, sin jefatura), Dani (jefe de Cirugía) y Carla (jefa del hospital B). Piso todavía no
-- llama estas piezas: pg_temp.egresa y pg_temp.deshace hacen su guardado (egreso_en y la pieza, juntos). Todo ficticio.
--  1. Permisos y forma. 2. Leer. 3. Cada motivo. 4. Quitar y que otra persona programe ahí: nunca se quita a la otra.
--  5. Regresar: libre, recorrido, ocupado, cerrado, prestado, ya pasó, otra persona. 6. Hoy, hora pasada, urgencia, externa,
--  realizada y dos cirugías. 7. Colegiada: por autorizar y heredada. 8. Ya liberada: oficial, versión y enlace del día.
--  6 bis. La que ya estaba suspendida. 6 ter. Mientras siga egresado no se programa. 11 bis. Con las piezas de Material.
--  9. El aviso. 10. Vecinos. 11. Todo o nada. 12. Material: cuándo se llama a sus piezas.
--  13. Dentro del egreso y del «Deshacer» de verdad de Piso (1376).
begin;
\ir lib/quirofano_dos_personas.sql

-- Las piezas de Material, vacías si esta base todavía no las tiene.
do $$
begin
  if to_regprocedure('app.material_al_quitar_cirugia(uuid)') is null then
    create function app.material_al_quitar_cirugia(p_cirugia uuid) returns uuid language sql as 'select null::uuid';
    create function app.material_al_regresar_cirugia(p_cirugia uuid) returns text language sql as 'select null::text';
  end if;
end $$;

insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('sc'), pg_temp.k('ua'), 'Cirugía', 'qx-dos-c');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('sc'), pg_temp.k('ua'));
update public.servicios_hospital set servicio_argus_id = pg_temp.k('sc')
 where unidad_id = pg_temp.k('ua') and upper(abreviatura) = 'CG' and quitado_en is null;
insert into auth.users (id, is_anonymous) values (pg_temp.k('dani'), false), (pg_temp.k('rosa'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-dani'), pg_temp.k('ua'), pg_temp.k('sc'), 'jefe', 'Dani', pg_temp.k('dani')),
  (pg_temp.k('p-rosa'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Rosa', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.k('p-rosa'), pg_temp.k('ua'), pg_temp.k('sa'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  values (pg_temp.k('rosa'), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('p-rosa'), true, false, 'pin', true);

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

-- ── 1. Forma ─────────────────────────────────────────────────────────────────────────────────────
do $$
declare f text; quien text;
begin
  foreach f in array array['app.egreso_cirugias(uuid)', 'app.egreso_quitar_cirugias(uuid, text, text)', 'app.egreso_regresar_cirugias(uuid)',
      'app.egreso_volver_al_lugar(public.programaciones_quirofano, uuid)', 'app.egreso_aviso_texto(uuid, uuid)', 'app.egreso_aviso_al_dia()',
      'app.egreso_no_se_reprograma()', 'app.egreso_material(public.cirugias)', 'app.apartar_internamiento(uuid, text, uuid)', 'app.oficial_quitadas_por_egreso(uuid, jsonb, jsonb)'] loop
    foreach quien in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(quien, f, 'execute'), quien || ' ' || f;
    end loop;
  end loop;
  -- Los motivos no ensucian la lista oficial, y la base no acepta mezclarlos.
  assert cardinality(app.causas_de('suspendida')) = 19 and cardinality(app.causas_de('cancelada')) = 5;
  assert not exists (select from app.causas_oficiales() x where x.clave like 'egreso%');
  assert app.causa_con_grupo('egreso_traslado') = 'Egresó: traslado a otra unidad' and app.causa_texto('falta_insumos') = 'Falta de insumos';
  perform pg_temp.programado('forma', 'propia-a', 0, 'nocturno', 1);
  assert pg_temp.falla(format('select app.fn_suspender(%L, ''suspendida'', ''egreso_traslado'')', pg_temp.t('c-forma'))) ->> 'codigo' = '22023';
end $$;

-- ── 2 y 3. Leer y quitar, con cada motivo; lo hace una residente, en sala propia y en la colegiada ─
do $$
declare
  r jsonb; m record; n text; sala text; i integer := 0; e uuid; antes text; s public.cirugia_suspensiones;
begin
  for m in select * from (values ('no_quiere', 'Egresó: ya no se quiere operar', null), ('alta_voluntaria', 'Egresó: alta voluntaria', null),
             ('no_necesita', 'Egresó: ya no necesita cirugía', null), ('traslado', 'Egresó: traslado a otra unidad', null),
             ('cambio_servicio', 'Egresó: pasa a otro servicio', null), ('otra', 'Egresó: otra causa', 'Se va a su pueblo'),
             ('defuncion', 'Defunción', null)) v (motivo, texto, detalle) loop
    foreach sala in array array['propia-a', 'sala-a'] loop
      n := m.motivo || '-' || sala;
      e := pg_temp.programado(n, sala, i % 4 + 1, case when i % 8 < 4 then 'matutino' else 'vespertino' end, 1);
      i := i + (sala = 'sala-a')::integer;
      antes := pg_temp.esta(n);
      assert pg_temp.paciente(n) = 'programado|0', pg_temp.paciente(n);
      perform pg_temp.soy('rosa');
      r := app.egreso_cirugias(e);
      assert jsonb_array_length(r -> 'cirugias') = 1 and not (r ->> 'por_cerrar')::boolean, r::text;
      r := r -> 'cirugias' -> 0;
      assert r ->> 'que' = 'Clavo ' || n and r ->> 'sala' = split_part(antes, '|', 1) and r ->> 'hora' = split_part(antes, '|', 5)
         and r ->> 'turno' = split_part(antes, '|', 3) and not (r ->> 'es_hoy')::boolean and not (r ->> 'oficial')::boolean
         and not (r ->> 'urgencia')::boolean and (r ->> 'colegiada')::boolean = (sala = 'sala-a') and r ->> 'estado' = 'programada'
         and r -> 'material' = 'null', r::text;

      r := pg_temp.egresa(e, m.motivo, m.detalle);
      assert not (r ->> 'repetido')::boolean and r -> 'quitadas' -> 0 ->> 'motivo' = m.texto
         and r -> 'quitadas' -> 0 ->> 'tipo' = case when m.motivo = 'defuncion' then 'cancelada' else 'suspendida' end, r::text;
      assert pg_temp.esta(n) = case when m.motivo = 'defuncion' then 'libre|cancelada|0' else 'libre|suspendida|1' end, pg_temp.esta(n);
      select * into s from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-' || n) and x.anulada_en is null;
      assert app.causa_con_grupo(s.causa) = m.texto and s.grupo is null and s.detalle is not distinct from m.detalle
         and s.registrada_por = pg_temp.k('p-rosa') and s.programacion_id = pg_temp.t('p-' || n), to_jsonb(s)::text;
      -- No renace «Programar», no espera en «Suspendidas» y no se ofrece reprogramarla.
      assert pg_temp.paciente(n) like '%|0', pg_temp.paciente(n);
      assert not app.cola_suspendidas() @> jsonb_build_array(jsonb_build_object('cirugia_id', pg_temp.t('c-' || n)));
      -- Repetir no cambia nada.
      r := app.egreso_quitar_cirugias(e, 'no_quiere');
      assert (r ->> 'repetido')::boolean and r -> 'quitadas' -> 0 ->> 'motivo' = m.texto, r::text;
      assert (select count(*) from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-' || n)) = 1;
      assert (select count(*) from public.notificaciones x where x.tipo = 'cirugia_egreso' and x.recurso_id = e) = 1;

      -- Deshacer: a su mismo lugar, y otra vez egresar.
      r := pg_temp.deshace(e);
      assert pg_temp.resultado(r) = 'en_su_lugar|Regresó a su lugar', r::text;
      assert pg_temp.esta(n) = antes and pg_temp.paciente(n) = 'programado|0', pg_temp.esta(n) || pg_temp.paciente(n);
      assert app.egreso_regresar_cirugias(e) = '{"cirugias": [], "ya_suspendidas": []}', 'nada más que regresar';
      assert pg_temp.aviso(n) = '-', pg_temp.aviso(n);
      perform pg_temp.egresa(e, m.motivo, m.detalle);
      assert pg_temp.esta(n) like 'libre|%' and pg_temp.aviso(n) like '%Quedó libre: %', pg_temp.aviso(n);
    end loop;
  end loop;
  -- Lo que se pide mal.
  e := pg_temp.programado('mal', 'propia-a', 5, 'matutino', 1);
  assert pg_temp.falla(format('select app.egreso_quitar_cirugias(%L, ''traslado'')', e)) ->> 'pista' = 'sin_egreso';
  assert pg_temp.falla(format('select pg_temp.egresa(%L, ''otra'')', e)) ->> 'pista' = 'detalle';
  assert pg_temp.falla(format('select pg_temp.egresa(%L, ''cualquiera'')', e)) ->> 'pista' = 'motivo';
  assert pg_temp.falla(format('select pg_temp.egresa(%L, null)', e)) ->> 'pista' = 'motivo';
  assert pg_temp.esta('mal') like 'Propia|+5|matutino|1|%|programada|0', pg_temp.esta('mal');
  perform pg_temp.egresa(e, 'traslado');
  assert pg_temp.falla(format('select app.egreso_regresar_cirugias(%L)', e)) ->> 'pista' = 'sigue_egresado';
  -- Sin cirugía: no hay alerta ni nada que quitar.
  e := pg_temp.interna('nada');
  assert app.egreso_cirugias(e) = '{"cirugias": [], "por_cerrar": false}';
  assert pg_temp.egresa(e, 'no_necesita') = '{"quitadas": [], "repetido": false, "ya_suspendidas": []}' and pg_temp.aviso('nada') = '-';
  assert pg_temp.deshace(e) = '{"cirugias": [], "ya_suspendidas": []}';
end $$;

-- ── 4 y 5. Otra persona programa ahí; regresar nunca encima de otra ──────────────────────────────
do $$
declare e uuid; r jsonb; v_otra text; v_dia date := pg_temp.dia('ua');
begin
  -- La prueba clave: egresar, programar a OTRO en ese mismo lugar y deshacer.
  e := pg_temp.programado('A', 'propia-a', 7, 'matutino', 1);
  perform pg_temp.egresa(e, 'no_quiere');
  assert pg_temp.aviso('A') = 'Cirugía suspendida: Paciente A / Clavo A. Egresó: ya no se quiere operar. Quedó libre: '
         || app.mesa_lugar_texto(pg_temp.k('ua'), pg_temp.t('propia-a'), v_dia + 7, 'matutino') || ', 08:00.', pg_temp.aviso('A');
  perform pg_temp.ocupa('otra1', 'propia-a', 7, 'matutino', 1);
  v_otra := pg_temp.esta('otra1');
  assert v_otra like 'Propia|+7|matutino|1|%|programada|0', v_otra;
  assert pg_temp.aviso('A') like '%Su lugar ya se ocupó: %', pg_temp.aviso('A');
  r := pg_temp.deshace(e);
  assert pg_temp.resultado(r) = 'por_programar|ocupado|Su lugar ya se ocupó: quedó por programar', r::text;
  assert pg_temp.esta('otra1') = v_otra and pg_temp.esta('A') = 'libre|en_cola|0', pg_temp.esta('A');
  assert pg_temp.paciente('A') like '%recien_ingresado|_' or pg_temp.paciente('A') like 'listo%', pg_temp.paciente('A');
  assert pg_temp.aviso('A') = 'Egreso deshecho: Paciente A / Clavo A. Su lugar ya se ocupó: quedó por programar.', pg_temp.aviso('A');
  -- Al volver a egresarlo ya no tiene cirugía con lugar.
  assert app.egreso_cirugias(e) -> 'cirugias' = '[]';

  -- Dos en el turno: se va la primera y otra se mueve; la segunda se recorrió y al regresar se acomoda detrás.
  perform pg_temp.programado('B1', 'propia-a', 8, 'matutino', 1);
  perform pg_temp.programado('B2', 'propia-a', 8, 'matutino', 2);
  v_otra := pg_temp.esta('B1') || pg_temp.esta('B2');
  perform pg_temp.egresa(pg_temp.t('e-B1'), 'traslado');
  assert pg_temp.esta('B2') = substr(v_otra, length(pg_temp.esta('B2')) + 1), 'las demás conservan su hora';
  perform app.fn_ms_duracion(pg_temp.t('p-B2'), null, 100);
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set inicio = inicio - interval '60 minutes', fin = fin - interval '60 minutes' where id = pg_temp.t('p-B2');
  perform set_config('app.mesa_escribe', '', true);
  r := pg_temp.deshace(pg_temp.t('e-B1'));
  assert pg_temp.resultado(r) like 'en_su_lugar|%' and pg_temp.esta('B1') = 'Propia|+8|matutino|1|08:00|programada|0'
     and pg_temp.esta('B2') = 'Propia|+8|matutino|2|09:30|programada|0', r::text || pg_temp.esta('B2');
  assert not exists (select from public.programaciones_quirofano x join public.programaciones_quirofano y on y.sala_id = x.sala_id and y.id <> x.id
                      where x.liberada_en is null and y.liberada_en is null and x.sala_id = pg_temp.t('propia-a')
                        and tstzrange(x.inicio, x.fin, '[)') && tstzrange(y.inicio, y.fin, '[)')), 'nadie encima de nadie';

  -- El turno se llenó con otra más larga: ya no cabe.
  e := pg_temp.programado('C', 'propia-a', 9, 'matutino', 2);
  perform pg_temp.egresa(e, 'no_necesita');
  perform pg_temp.ocupa('otra2', 'propia-a', 9, 'matutino', 1, 300);
  r := pg_temp.deshace(e);
  assert pg_temp.resultado(r) = 'por_programar|no_cabe|Ya no cabe en ese turno: quedó por programar', r::text || pg_temp.esta('otra2');

  -- El turno se cerró, la sala se prestó, la fecha pasó.
  e := pg_temp.programado('D', 'propia-a', 10, 'matutino', 1);
  perform pg_temp.egresa(e, 'traslado');
  perform pg_temp.soy('ana');
  perform app.fn_ms_cerrar_fecha(pg_temp.t('propia-a'), v_dia + 10, 'matutino', 'Mantenimiento ficticio');
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|cerrado|%', pg_temp.esta('D');
  e := pg_temp.programado('E', 'propia-a', 7, 'vespertino', 1);
  perform pg_temp.egresa(e, 'traslado');
  perform app.fn_ms_prestar(pg_temp.t('propia-a'), v_dia + 7, 'vespertino', false, gen_random_uuid(), 1);
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|ocupado|%', pg_temp.esta('E');
  assert (select count(*) from public.mesa_prestamos x where x.sala_id = pg_temp.t('propia-a') and x.recuperado_en is null and x.tomado_en is null) = 1;

  -- Hora fija: solo a su hora.
  e := pg_temp.programado('F', 'propia-a', 8, 'vespertino', 1);
  update public.programaciones_quirofano set hora_fija = true where id = pg_temp.t('p-F');
  perform pg_temp.egresa(e, 'traslado');
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%' and (select hora_fija from public.programaciones_quirofano where id = pg_temp.t('p-F'));

  -- Otra persona ya hizo algo con ella: no se pisa.
  perform pg_temp.egresa(e, 'traslado');
  update public.cirugias set estado = 'cancelada' where id = pg_temp.t('c-F');
  r := pg_temp.deshace(e);
  assert pg_temp.resultado(r) = 'sin_cambio|otra_persona|Otra persona ya la cambió: se quedó como está' and pg_temp.esta('F') like 'libre|cancelada|%', r::text;
end $$;

-- ── 6. Hoy, hora pasada, urgencia, externa ligada, realizada y dos cirugías ──────────────────────
do $$
declare e uuid; r jsonb; f jsonb; c uuid;
begin
  -- Hoy, más tarde: se quita y vuelve; si al deshacer su hora ya pasó, queda por programar.
  e := pg_temp.interna('hoy');
  perform pg_temp.cirugia('hoy', e, 'propia-a', 0, 'nocturno', 1, 60, now() + interval '2 minutes');
  r := app.egreso_cirugias(e) -> 'cirugias' -> 0;
  assert (r ->> 'es_hoy')::boolean and not (r ->> 'por_cerrar')::boolean, r::text;
  assert pg_temp.egresa(e, 'alta_voluntaria') -> 'quitadas' -> 0 ->> 'tipo' = 'suspendida';
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%';
  perform pg_temp.egresa(e, 'alta_voluntaria');
  set local session_replication_role = replica;
  update public.programaciones_quirofano set inicio = now() - interval '1 minute' where id = pg_temp.t('p-hoy');
  set local session_replication_role = origin;
  assert pg_temp.resultado(pg_temp.deshace(e)) = 'por_programar|ya_paso|Su hora ya pasó: quedó por programar', pg_temp.esta('hoy');

  -- Su hora ya pasó y no se ha cerrado: no se quita sola; se detiene todo, también por defunción y aunque tenga otra.
  e := pg_temp.interna('tarde');
  perform pg_temp.cirugia('tarde', e, 'propia-a', 0, 'nocturno', 1, 60, now() - interval '3 hours');
  assert (app.egreso_cirugias(e) ->> 'por_cerrar')::boolean;
  f := pg_temp.falla(format('select pg_temp.egresa(%L, ''defuncion'')', e));
  assert f ->> 'codigo' = 'P0001' and f ->> 'pista' = 'cirugia_por_cerrar'
     and f #>> '{detalle,cirugias,0,cirugia_id}' = pg_temp.t('c-tarde')::text, f::text;
  assert (select egreso_en is null from public.estancias where id = e) and pg_temp.esta('tarde') like '%|programada|0';
  update public.cirugias set estado = 'realizada', entrada_quirofano = now() - interval '3 hours', salida_quirofano = now() - interval '2 hours',
         cerrada_en = now() where id = pg_temp.t('c-tarde');
  -- Realizada: no se toca. La otra, con fecha, sí.
  perform pg_temp.cirugia('tarde2', e, 'propia-a', 9, 'vespertino', 1);
  r := pg_temp.egresa(e, 'traslado');
  assert jsonb_array_length(r -> 'quitadas') = 1 and pg_temp.esta('tarde') like '%|realizada|0' and pg_temp.esta('tarde2') = 'libre|suspendida|1', r::text;

  -- La urgencia que entró y sigue abierta pide cierre; con fecha, se quita como las demás; las dos juntas, un solo aviso.
  e := pg_temp.interna('dos');
  perform pg_temp.cirugia('dos1', e, 'propia-a', 11, 'matutino', 1);
  perform pg_temp.cirugia('dos2', e, 'sala-a', 11, 'matutino', 1, 90, null, 'urgencia');
  assert (select string_agg(x ->> 'urgencia', ',' order by x ->> 'que') from jsonb_array_elements(app.egreso_cirugias(e) -> 'cirugias') x) = 'false,true';
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado)
    select unidad_id, servicio_id, paciente_id, id, 'urgencia', 'programada' from public.estancias where id = e returning id into c;
  assert pg_temp.falla(format('select pg_temp.egresa(%L, ''traslado'')', e)) ->> 'pista' = 'cirugia_por_cerrar' and pg_temp.esta('dos1') like '%programada|0';
  update public.cirugias set estado = 'realizada', cerrada_en = now(), entrada_quirofano = now() - interval '2 hours',
         salida_quirofano = now() - interval '1 hour' where id = c;
  r := pg_temp.egresa(e, 'cambio_servicio');
  assert jsonb_array_length(r -> 'quitadas') = 2 and pg_temp.aviso('dos') like '2 cirugías suspendidas: Paciente dos / %Quedó libre%Quedó libre%', pg_temp.aviso('dos');
  assert (select count(*) from public.notificaciones where recurso_id = e and tipo = 'cirugia_egreso') = 1;
  perform pg_temp.ocupa('otra3', 'propia-a', 11, 'matutino', 1);
  assert pg_temp.aviso('dos') like '%ya se ocupó%Quedó libre%' or pg_temp.aviso('dos') like '%Quedó libre%ya se ocupó%', pg_temp.aviso('dos');
  r := pg_temp.deshace(e);
  assert (select string_agg(x ->> 'resultado', ',' order by x ->> 'que') from jsonb_array_elements(r -> 'cirugias') x) = 'por_programar,en_su_lugar', r::text;

  -- De consulta externa, ligada a su internamiento: su solicitud deja de esperar y al deshacer sigue programada.
  e := pg_temp.interna('ext');
  c := pg_temp.t('c-otra4');
  set local session_replication_role = replica;
  update public.cirugias set paciente_id = (select paciente_id from public.estancias where id = e), estancia_id = e where id = c;
  set local session_replication_role = origin;
  perform pg_temp.ocupa('otra5', 'propia-a', 12, 'matutino', 1);
  set local session_replication_role = replica;
  update public.programaciones_quirofano set cirugia_id = c where id = pg_temp.t('p-otra5');
  set local session_replication_role = origin;
  update public.cirugias set estado = 'en_cola', programacion_actual_id = null where id = pg_temp.t('c-otra5');
  update public.cirugias set estado = 'programada', programacion_actual_id = pg_temp.t('p-otra5') where id = c;
  perform pg_temp.soy('ana');
  perform pg_temp.egresa(e, 'traslado');
  assert (select x.estado || '|' || x.motivo || '|' || x.espera_corre from app.solicitudes_servicio_detalle(null, null,
            array(select id from public.solicitudes_externa where cirugia_id = c)) x) = 'cancelada|Egresó: traslado a otra unidad|false';
  assert (select not x.abierta and x.cerrada_el is not null from app.solicitudes_servicio_cierres() x
           join public.solicitudes_externa y on y.id = x.solicitud_id where y.cirugia_id = c);
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%' and pg_temp.esta('otra4') like 'Propia|+12|matutino|1|%|programada|0', pg_temp.esta('otra4');
  assert (select x.abierta from app.solicitudes_servicio_cierres() x join public.solicitudes_externa y on y.id = x.solicitud_id where y.cirugia_id = c);
end $$;

-- ── 6 bis. Ya estaba suspendida: sale de la lista con el egreso, contada una vez, y vuelve al deshacer ─
create function pg_temp.en_lista(n text) returns boolean language sql as $$
  select app.cola_suspendidas() @> jsonb_build_array(jsonb_build_object('cirugia_id', pg_temp.t('c-' || n))) $$;
create function pg_temp.registro(n text) returns jsonb language sql as $$
  select jsonb_agg(to_jsonb(s) - '{salida_estancia_id,version,actualizado_en}'::text[] order by s.registrada_en) from public.cirugia_suspensiones s
   where s.cirugia_id = pg_temp.t('c-' || n) $$;
do $$
declare e uuid; r jsonb; antes jsonb; m text; c uuid;
begin
  -- Con cada tipo de motivo, defunción incluida; y sin motivo, porque no hubo alerta.
  foreach m in array array['alta_voluntaria', 'defuncion', null] loop
    e := pg_temp.programado('S' || coalesce(m, ''), 'propia-a', 19, 'matutino', 1);
    perform pg_temp.soy('beto');
    perform app.fn_suspender(pg_temp.t('c-S' || coalesce(m, '')), 'suspendida', 'falta_insumos', 'Nota ficticia', 'Clavos');
    m := coalesce(m, '');
    antes := pg_temp.registro('S' || m);
    perform pg_temp.soy('ana');
    assert pg_temp.en_lista('S' || m) and app.egreso_cirugias(e) = '{"cirugias": [], "por_cerrar": false}', 'no enseña alerta';
    for i in 1..2 loop
      r := pg_temp.egresa(e, nullif(m, ''));
      assert r = jsonb_build_object('quitadas', '[]'::jsonb, 'repetido', false, 'ya_suspendidas', jsonb_build_array(jsonb_build_object(
        'cirugia_id', pg_temp.t('c-S' || m), 'que', 'Clavo S' || m, 'motivo', 'Material · falta de insumos', 'material', null, 'resultado', 'fuera'))), r::text;
      assert not pg_temp.en_lista('S' || m) and pg_temp.registro('S' || m) = antes and jsonb_array_length(antes) = 1
         and pg_temp.esta('S' || m) = 'libre|suspendida|1', pg_temp.esta('S' || m);
      assert app.cierre_de_cirugia(pg_temp.t('c-S' || m)) #>> '{suspension,salio_en}' is not null
         and app.cierre_de_cirugia(pg_temp.t('c-S' || m)) #>> '{suspension,causa_texto}' = 'Material · falta de insumos';
      -- Repetir: lo mismo. Sin lugar que liberar, no se avisa a nadie.
      assert app.egreso_quitar_cirugias(e, null) = r and not exists (select from public.notificaciones x where x.recurso_id = e and x.tipo = 'cirugia_egreso');
      r := pg_temp.deshace(e);
      assert r -> 'cirugias' = '[]' and r #>> '{ya_suspendidas,0,resultado}' = 'en_suspendidas', r::text;
      assert pg_temp.en_lista('S' || m) and pg_temp.registro('S' || m) = antes and pg_temp.esta('S' || m) = 'libre|suspendida|1';
      assert app.egreso_regresar_cirugias(e) = '{"cirugias": [], "ya_suspendidas": []}'
         and app.cierre_de_cirugia(pg_temp.t('c-S' || m)) #> '{suspension,salio_en}' = 'null'
         and not exists (select from public.notificaciones x where x.recurso_id = e and x.tipo = 'cirugia_egreso');
    end loop;
  end loop;

  -- Junto con otra programada: cada una en su lista; el aviso habla solo de la que tenía lugar.
  e := pg_temp.t('e-S');
  perform pg_temp.cirugia('S2', e, 'propia-a', 19, 'matutino', 1);
  assert pg_temp.falla(format('select pg_temp.egresa(%L, null)', e)) ->> 'pista' = 'motivo', 'con una programada sí se pide';
  r := pg_temp.egresa(e, 'no_necesita');
  assert jsonb_array_length(r -> 'quitadas') = 1 and r #>> '{quitadas,0,que}' = 'Clavo S2' and jsonb_array_length(r -> 'ya_suspendidas') = 1
     and r #>> '{ya_suspendidas,0,que}' = 'Clavo S', r::text;
  assert pg_temp.aviso('S') like 'Cirugía suspendida: Paciente S / Clavo S2. Egresó: ya no necesita cirugía. Quedó libre: %'
     and pg_temp.aviso('S') not like '%Clavo S.%', pg_temp.aviso('S');
  r := pg_temp.deshace(e);
  assert pg_temp.resultado(r) like 'en_su_lugar|%' and jsonb_array_length(r -> 'ya_suspendidas') = 1 and pg_temp.en_lista('S'), r::text;

  -- Después de egresar, otra persona la canceló, la anuló o la resolvió: no se pisa.
  perform pg_temp.egresa(e, 'no_necesita');
  update public.cirugias set estado = 'cancelada' where id = pg_temp.t('c-S');
  r := pg_temp.deshace(e);
  assert r #>> '{ya_suspendidas,0,resultado}' = 'sin_cambio' and pg_temp.esta('S') = 'libre|cancelada|1' and not pg_temp.en_lista('S'), r::text;
  e := pg_temp.t('e-Sdefuncion');
  perform pg_temp.egresa(e, 'traslado');
  update public.cirugia_suspensiones set resuelta_en = now() where cirugia_id = pg_temp.t('c-Sdefuncion');
  assert pg_temp.deshace(e) = '{"cirugias": [], "ya_suspendidas": []}' and not pg_temp.en_lista('Sdefuncion');
  e := pg_temp.t('e-Salta_voluntaria');
  perform pg_temp.egresa(e, 'traslado');
  update public.cirugia_suspensiones set anulada_en = now(), anulada_motivo = 'Ficticio' where cirugia_id = pg_temp.t('c-Salta_voluntaria');
  assert pg_temp.deshace(e) = '{"cirugias": [], "ya_suspendidas": []}';

  -- Una urgencia que perdió su fecha tampoco tiene lugar: se quita sin avisar, ni al deshacer.
  e := pg_temp.interna('SU');
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado)
    select unidad_id, servicio_id, paciente_id, id, 'urgencia', 'en_cola' from public.estancias where id = e returning id into c;
  assert jsonb_array_length(pg_temp.egresa(e, 'traslado') -> 'quitadas') = 1;
  assert pg_temp.deshace(e) #>> '{cirugias,0,motivo}' = 'sin_lugar'
     and not exists (select from public.notificaciones x where x.recurso_id = e and x.tipo = 'cirugia_egreso');

  -- De consulta externa: su solicitud se cierra el día del egreso, y la historia dice las dos cosas.
  e := pg_temp.interna('SX');
  insert into t values ('c-SX', pg_temp.externa('a', 8, '47.09', 'De prueba'));
  set local session_replication_role = replica;
  update public.cirugias set paciente_id = (select paciente_id from public.estancias where id = e), estancia_id = e, estado = 'suspendida',
         veces_suspendida = 1 where id = pg_temp.t('c-SX');
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, grupo, causa, registrada_por, via, registrada_en)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.t('c-SX'), 'suspendida', 'material', 'falta_insumos', pg_temp.k('p-beto'), 'mano', now() - interval '9 days');
  set local session_replication_role = origin;
  perform pg_temp.soy('ana');
  assert (select x.estado = 'suspendida' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-SX')) and pg_temp.en_lista('SX');
  perform pg_temp.egresa(e, null);
  assert (select x.estado || '|' || x.motivo || '|' || x.espera_corre || '|' || (x.cerrada_el = app.hoy_de_la_unidad(pg_temp.k('ua'))) || '|' || x.veces_suspendida
            from app.solicitudes_servicio_detalle(null, null, array(select id from public.solicitudes_externa where cirugia_id = pg_temp.t('c-SX'))) x)
         = 'cancelada|Material · falta de insumos|false|true|1';
  assert (select x.historial::text like '%Material · falta de insumos. Dejó de esperar fecha: el paciente egresó%'
            from app.solicitudes_servicio_detalle(null, null, array(select id from public.solicitudes_externa where cirugia_id = pg_temp.t('c-SX'))) x);
  assert (select not x.abierta and x.cerrada_el = app.hoy_de_la_unidad(pg_temp.k('ua')) from app.solicitudes_servicio_cierres() x
           join public.solicitudes_externa y on y.id = x.solicitud_id where y.cirugia_id = pg_temp.t('c-SX'));
  assert (select x.estado = 'cancelada' and x.suspension ->> 'causa' = 'falta_insumos' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-SX'));
  perform pg_temp.deshace(e);
  assert pg_temp.en_lista('SX') and (select x.estado = 'suspendida' from app.mis_solicitudes() x where x.cirugia_id = pg_temp.t('c-SX'));
end $$;

-- ── 6 ter. Mientras siga egresado, la base no la deja volver a la cola ni tomar fecha por ningún camino ─
create function pg_temp.caminos(n text, h text, quien text, sala text) returns text language plpgsql as $$
declare
  c uuid := pg_temp.t('c-' || n); e uuid := pg_temp.t('e-' || n); s uuid := pg_temp.t(sala); d date := pg_temp.dia('u' || h) + 25;
  q text; f jsonb; v text := ''; antes text := pg_temp.esta(n) || pg_temp.registro(n);
begin
  perform pg_temp.soy(quien);
  foreach q in array array[
    format('ms_reprogramar$select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_sin_protocolo => true, p_festivo_ok => true)', c, s, d),
    format('reprogramar$select app.fn_reprogramar(%L, %L, %L, 60, true)', c, s, d + time '14:00' at time zone 'UTC'),
    format('cola$select app.fn_ms_programar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint, p_sin_protocolo => true, p_festivo_ok => true)', c, s, d),
    format('cola_paciente$select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint, p_sin_protocolo => true, p_festivo_ok => true)', e, s, d),
    format('programar$select app.fn_programar(%L, null, %L, %L, 60, p_sin_protocolo => true)', c, s, d + time '14:00' at time zone 'UTC'),
    format('mesa$select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint)', c, s, d),
    format('mesa_paciente$select app.fn_mesa_apartar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint)', e, s, d),
    format('mesa_lote$select app.fn_mesa_apartar_lote(jsonb_build_array(jsonb_build_object(''ref_tipo'', ''cirugia'', ''ref_id'', %L, ''sala_id'', %L, ''fecha'', %L, ''turno'', ''matutino'', ''espacio'', 1)))', c, s, d),
    format('colegiada$select app.colegiada_programar_cirugia(%L, %L, %L, %L, 60, app.personal_actual(), ''Ficticio'')', pg_temp.k('u' || h), c, s, d + time '14:00' at time zone 'UTC'),
    -- La mesa contesta antes que la semana no está abierta: por eso, además, lo que hay detrás de todas sus rutas.
    format('mesa_dentro$select app.mesa_crear_programacion(%L, ''cirugia'', %L, %L, %L, %L, ''matutino'', 1, false, %L, %L, ''programada'', ''mesa'', null, null, false, app.personal_actual(), null, null)',
           pg_temp.k('u' || h), c, app.sala_propia_de(pg_temp.k('u' || h), s), s, d, d + time '14:00' at time zone 'UTC', d + time '15:00' at time zone 'UTC'),
    format('mesa_dentro_paciente$select app.mesa_crear_programacion(%L, ''estancia'', %L, %L, %L, %L, ''matutino'', 1, false, %L, %L, ''programada'', ''mesa'', null, null, false, app.personal_actual(), null, null)',
           pg_temp.k('u' || h), e, app.sala_propia_de(pg_temp.k('u' || h), s), s, d, d + time '14:00' at time zone 'UTC', d + time '15:00' at time zone 'UTC'),
    -- Y si un camino nuevo la quisiera poner en la cola o darle fecha a mano.
    format('a_la_cola$update public.cirugias set estado = ''en_cola'' where id = %L', c),
    format('con_fecha$update public.cirugias set estado = ''programada'' where id = %L', c)] loop
    f := pg_temp.falla(split_part(q, '$', 2));
    v := concat_ws(' ', nullif(v, ''), split_part(q, '$', 1) || ':' || coalesce(f ->> 'codigo', 'PASÓ') || coalesce(',' || nullif(f ->> 'pista', ''), ''));
  end loop;
  assert pg_temp.esta(n) || pg_temp.registro(n) = antes, 'algo cambió: ' || n;
  return v;
end $$;
do $$
declare
  e uuid; v text; h text; quien text; sala text; n text; cierre record;
begin
  perform pg_temp.soy('ana');
  for h, quien, sala in select * from (values ('a', 'ana', 'propia-a'), ('b', 'carla', 'propia-b')) x loop
    -- Quitada por el egreso; cancelada por defunción; y la que ya estaba suspendida.
    for cierre in select * from (values ('X', 'traslado'), ('Y', 'defuncion'), ('W', 'traslado')) x (letra, motivo) loop
      n := cierre.letra || cierre.letra || h;
      e := pg_temp.interna(n, h);
      perform pg_temp.cirugia(n, e, sala, 24, 'matutino', ascii(cierre.letra) - 86);
      if cierre.letra = 'W' then
        perform app.fn_suspender(pg_temp.t('c-' || n), 'suspendida', 'falta_insumos');
      end if;
      perform pg_temp.egresa(e, cierre.motivo);
      v := pg_temp.caminos(n, h, quien, sala);
      assert v not like '%PASÓ%' and v like '%mesa_dentro:P0001,estado mesa_dentro_paciente:P0002 a_la_cola:P0001,paciente_egresado con_fecha:P0001,paciente_egresado', n || ' ' || v;
      if cierre.letra <> 'Y' then
        assert v like 'ms_reprogramar:P0001,paciente_egresado reprogramar:P0001,paciente_egresado %', n || ' ' || v;
      end if;
      -- El otro hospital ni la encuentra.
      v := pg_temp.caminos(n, case h when 'a' then 'b' else 'a' end, case h when 'a' then 'carla' else 'ana' end, case h when 'a' then 'propia-b' else 'propia-a' end);
      assert v not like '%PASÓ%' and v like 'ms_reprogramar:P0002 reprogramar:P0002 %', n || ' vecino ' || v;
      -- Deshecho el egreso, otra vez se puede (la ya suspendida se reprograma como siempre).
      perform pg_temp.soy(quien);
      perform pg_temp.deshace(e);
      assert pg_temp.falla(format('update public.cirugias set estado = ''en_cola'', programacion_actual_id = null where id = %L', pg_temp.t('c-' || n))) is null, n;
    end loop;
  end loop;
end $$;

-- ── 7. Colegiada: lo que esperaba autorización y lo heredado en la sala de otro servicio ─────────
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo'), pg_temp.k('ua'), pg_temp.k('sa'),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('ua') and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from (select app.lunes_de(pg_temp.dia('ua'))) y (l);
create function pg_temp.pide(n text, p_tipo text) returns void language sql as $$
  update public.programaciones_quirofano set autorizacion = 'por_autorizar' where id = pg_temp.t('p-' || n);
  insert into public.colegiada_solicitudes_cambio (id, unidad_id, servicio_id, ciclo_id, tipo, programacion_id, servicio_hospital_id,
                                                   propuesta, solicitada_por, mesa)
    select pg_temp.k('s-' || n), p.unidad_id, pg_temp.k('sa'), pg_temp.k('ciclo'), p_tipo, p.id, p.servicio_hospital_id,
           '{"autorizacion_antes": "autorizada"}', pg_temp.k('p-ana'), true
      from public.programaciones_quirofano p where p.id = pg_temp.t('p-' || n) $$;
do $$
declare e uuid; r jsonb; k public.mesa_prestamos;
begin
  e := pg_temp.programado('H', 'sala-a', 7, 'matutino', 1);
  perform pg_temp.pide('H', 'mover');
  insert into public.mesa_bloqueos (unidad_id, servicio_id, sala_id, fecha, turno, espacio, duracion_min, programacion_id, solicitud_id)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.t('sala-a'), pg_temp.dia('ua') + 7, 'vespertino', 1, 90, pg_temp.t('p-H'), pg_temp.k('s-H'));
  perform pg_temp.egresa(e, 'traslado');
  assert not exists (select from public.mesa_bloqueos x where x.programacion_id = pg_temp.t('p-H') and x.liberado_en is null), 'el lugar viejo también se suelta';
  assert (select estado || '|' || rechazo_texto from public.colegiada_solicitudes_cambio where id = pg_temp.k('s-H')) = 'rechazada|La cirugía se suspendió';
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|sin_autorizar|%';
  -- Solo esperaba que la dejaran quitar: su lugar era suyo.
  perform pg_temp.soy('ana');
  perform pg_temp.guardar('sala2-a', app.fn_guardar_sala(null, '{"nombre": "Colegiada 2"}', null));
  e := pg_temp.programado('L', 'sala2-a', 8, 'matutino', 1);
  perform pg_temp.pide('L', 'liberar');
  perform pg_temp.egresa(e, 'traslado');
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%'
     and (select autorizacion = 'autorizada' from public.programaciones_quirofano where id = pg_temp.t('p-L'));
  -- La sala deja de admitir a su servicio.
  perform pg_temp.egresa(e, 'traslado');
  perform pg_temp.soy('beto');
  perform app.fn_mesa_guardar_permitidos(pg_temp.t('sala2-a'), false, (select jsonb_agg(x.id) from public.servicios_hospital x
    where x.unidad_id = pg_temp.k('ua') and x.quitado_en is null and x.opera and upper(x.abreviatura) = 'URO'));
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|cerrado|%', pg_temp.esta('L');

  -- De Cirugía, en la sala propia de Ortopedia (heredada): al quitarla regresa a su dueño; al deshacer, se le presta otra vez.
  e := pg_temp.programado('G', 'propia-a', 13, 'matutino', 1, 'c');
  insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, prestado_por, heredado,
                                     tomado_en, tomado_programacion_id)
    select pg_temp.k('ua'), pg_temp.k('sa'), h.id, pg_temp.t('propia-a'), pg_temp.dia('ua') + 13, 'matutino', 1, pg_temp.k('p-ana'), true, now(), pg_temp.t('p-G')
      from public.servicios_hospital h where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id = pg_temp.k('sa') and h.quitado_en is null;
  perform pg_temp.egresa(e, 'traslado');
  assert not exists (select from public.mesa_prestamos x where x.sala_id = pg_temp.t('propia-a') and x.fecha = pg_temp.dia('ua') + 13 and x.recuperado_en is null);
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%', pg_temp.esta('G');
  select * into k from public.mesa_prestamos x where x.sala_id = pg_temp.t('propia-a') and x.fecha = pg_temp.dia('ua') + 13 and x.recuperado_en is null;
  assert k.heredado and k.tomado_programacion_id = pg_temp.t('p-G'), to_jsonb(k)::text;
  -- Si el dueño la ocupa mientras tanto, no se le quita.
  perform pg_temp.egresa(e, 'traslado');
  perform pg_temp.ocupa('otra6', 'propia-a', 13, 'matutino', 1);
  perform pg_temp.soy('dani');
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|ocupado|%', pg_temp.esta('G');
end $$;

-- ── 8. Con la programación ya liberada: oficial, versión guardada, hoja y enlace del día ─────────
do $$
declare
  e uuid; r jsonb; v_dia date := pg_temp.dia('ua') + 14; v_huella text; v_enlace jsonb; h bytea := sha256('enlace-ficticio'::bytea); v_otra jsonb;
begin
  e := pg_temp.programado('O', 'propia-a', 14, 'matutino', 1);
  perform pg_temp.programado('O2', 'propia-a', 14, 'matutino', 2);
  update public.estancias set cama = '301' where id = e;
  update public.programaciones_quirofano set cambio_tras_publicar_en = null where id = pg_temp.t('p-O');
  perform app.oficial_guardar((select x from public.personal x where x.id = pg_temp.k('p-beto')), v_dia, now());
  insert into privado.oficial_enlaces (id, unidad_id, servicio_id, dias, token_hash, version_clave, caduca_en, creado_por)
    values (pg_temp.k('enlace'), pg_temp.k('ua'), pg_temp.k('sa'), array[v_dia], h, 1, now() + interval '60 days', pg_temp.k('p-beto'));
  perform pg_temp.soy('rosa');
  assert (app.egreso_cirugias(e) #>> '{cirugias,0,oficial}')::boolean;
  v_enlace := app.programacion_del_dia(h, '198.51.100.7');
  v_huella := app.programacion_del_dia_huella(h, '198.51.100.7');
  assert v_enlace ->> 'huella' = v_huella and v_enlace #>> '{dias,0,filas,0,procedencia}' = 'Cama 301', v_enlace::text;
  v_otra := v_enlace #> '{dias,0,filas,1}';

  perform pg_temp.egresa(e, 'otra', 'Causa ficticia secreta');
  r := app.programacion_del_dia(h, '198.51.100.7');
  assert r #> '{dias,0,filas,0}' = (v_enlace #> '{dias,0,filas,0}') || '{"marca": {"tipo": "quitada"}}' and r #> '{dias,0,filas,1}' = v_otra
     and r #>> '{dias,0,version}' = '1', r::text;
  assert r::text !~* 'egres|suspend|cancel|secreta|externo', r::text;
  assert app.programacion_del_dia_huella(h, '198.51.100.7') <> v_huella, 'la página abierta se entera';
  assert (select count(*) = 1 and not bool_or(contenido::text like '%quitada%') from public.mesa_liberaciones where unidad_id = pg_temp.k('ua') and fecha = v_dia);
  perform pg_temp.soy('beto');
  r := (select x from jsonb_array_elements(app.mesa_oficial(v_dia) -> 'dias') x where x ->> 'fecha' = v_dia::text);
  assert jsonb_array_length(r -> 'cambios') = 1 and r #>> '{cambios,0,tipo}' = 'quitada' and jsonb_array_length(r -> 'filas') = 1, r::text;

  -- De regreso: normal otra vez, sin marca de cambio.
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'en_su_lugar|%';
  assert app.programacion_del_dia(h, '198.51.100.7') -> 'dias' = v_enlace -> 'dias' and app.programacion_del_dia_huella(h, '198.51.100.7') = v_huella;
  assert (select cambio_tras_publicar_en is null from public.programaciones_quirofano where id = pg_temp.t('p-O'));

  -- Otra persona ocupa el lugar: la nueva sale hasta la siguiente versión, como siempre; ya con ella, la quitada sigue sin decir por qué.
  perform pg_temp.egresa(e, 'defuncion');
  insert into t values ('c-otra7', pg_temp.externa('a', 7, '47.09', 'De prueba'));
  perform pg_temp.ocupa('otra7', 'propia-a', 14, 'matutino', 1);
  r := app.programacion_del_dia(h, '198.51.100.7');
  assert jsonb_array_length(r #> '{dias,0,filas}') = 2 and r #>> '{dias,0,filas,0,marca,tipo}' = 'quitada', r::text;
  perform app.oficial_guardar((select x from public.personal x where x.id = pg_temp.k('p-beto')), v_dia, now());
  r := app.programacion_del_dia(h, '198.51.100.7') #> '{dias,0,filas}';
  assert jsonb_array_length(r) = 3 and r::text !~* 'egres|suspend|cancel|defunc'
     and (select x ->> 'procedencia' = 'Cama 301' from jsonb_array_elements(r) x where x #>> '{marca,tipo}' = 'quitada'), r::text;
  assert pg_temp.resultado(pg_temp.deshace(e)) like 'por_programar|ocupado|%' and pg_temp.esta('otra7') like 'Propia|+14|matutino|1|%';
end $$;

-- ── 9 y 10. El aviso es del jefe y su suplente; el hospital y el servicio vecinos no ven ni tocan ─
do $$
declare e uuid := pg_temp.programado('V', 'propia-a', 15, 'matutino', 1); q text; v uuid; r jsonb;
begin
  -- La suspendida del hospital vecino no se mueve con lo de aquí, y la suya funciona igual.
  v := pg_temp.programado('W', 'propia-b', 1, 'matutino', 1, 'b');
  perform app.fn_suspender(pg_temp.t('c-W'), 'suspendida', 'falta_insumos');
  perform pg_temp.soy('ana');
  assert pg_temp.no_la_ve(format('select app.egreso_quitar_cirugias(%L, null)', v));
  perform pg_temp.soy('carla');
  assert pg_temp.en_lista('W');
  r := pg_temp.egresa(v, null);
  assert jsonb_array_length(r -> 'ya_suspendidas') = 1 and not pg_temp.en_lista('W'), r::text;
  r := pg_temp.deshace(v);
  assert r #>> '{ya_suspendidas,0,resultado}' = 'en_suspendidas' and pg_temp.en_lista('W'), r::text;
  perform pg_temp.soy('ana');
  perform pg_temp.egresa(e, 'traslado');
  foreach q in array array['dani', 'carla'] loop
    perform pg_temp.soy(q);
    assert pg_temp.no_la_ve(format('select app.egreso_cirugias(%L)', e)) and pg_temp.no_la_ve(format('select app.egreso_quitar_cirugias(%L, ''traslado'')', e))
       and pg_temp.no_la_ve(format('select app.egreso_regresar_cirugias(%L)', e)), q;
  end loop;
  assert pg_temp.esta('V') = 'libre|suspendida|1';
end $$;
create function pg_temp.ve(q text) returns text language plpgsql as $$
begin
  perform pg_temp.soy(q);
  return (select count(*) from public.notificaciones x where x.tipo = 'cirugia_egreso' and x.titulo = 'Cirugía suspendida: Paciente V')
         || '|' || (select count(*) from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-V'));
end $$;
grant execute on function pg_temp.ve(text) to public;
set local role authenticated;
do $$ begin
  assert pg_temp.ve('ana') = '1|1' and pg_temp.ve('beto') = '1|1', 'jefa y suplente';
  assert pg_temp.ve('rosa') = '0|1' and pg_temp.ve('dani') = '0|0' and pg_temp.ve('carla') = '0|0', 'nadie más';
end $$;
reset role;
do $$
declare e uuid := pg_temp.t('e-V');
begin
  -- Ya lo leyó: al deshacer se le dice en qué quedó. Y al volver a egresar, solo queda lo de ahora.
  perform pg_temp.soy('ana');
  update public.notificaciones set leida_en = now() where recurso_id = e and tipo = 'cirugia_egreso';
  perform pg_temp.deshace(e);
  assert pg_temp.aviso('V') = 'Egreso deshecho: Paciente V / Clavo V. Regresó a su lugar.', pg_temp.aviso('V');
  perform pg_temp.egresa(e, 'defuncion');
  assert pg_temp.aviso('V') like 'Cirugía cancelada: Paciente V / Clavo V. Defunción. Quedó libre: %' and pg_temp.aviso('V') not like '%#%', pg_temp.aviso('V');
  perform pg_temp.deshace(e);
end $$;

-- ── 11. El egreso falla después: no queda nada a medias ──────────────────────────────────────────
do $$
declare e uuid := pg_temp.t('e-V'); antes text := pg_temp.esta('V') || pg_temp.aviso('V');
begin
  begin
    perform pg_temp.egresa(e, 'traslado');
    assert pg_temp.esta('V') like 'libre|%';
    raise exception 'Falló lo de Piso' using errcode = 'QX999';
  exception when sqlstate 'QX999' then null;
  end;
  assert pg_temp.esta('V') || pg_temp.aviso('V') = antes and antes like 'Propia|+15|%-', pg_temp.esta('V') || pg_temp.aviso('V');
  assert (select egreso_en is null from public.estancias where id = e);
end $$;

-- ── 11 bis. Con las piezas de verdad de Material, si esta base las tiene: el pedido de la programada y el de la que ya estaba
--    suspendida se apartan y regresan como estaban, y siguen al pendiente que Piso volvió a abrir.
\ir lib/egreso_de_piso.sql
create function pg_temp.pedido(n text) returns text language sql as $$
  select concat_ws('|', m.nombre, m.estado, m.anulada_en is null, to_jsonb(m) ->> 'apartada_en' is null, x.estado, x.tipo)
    from public.solicitudes_material m left join public.pendientes x on x.id = m.pendiente_id where m.cirugia_id = pg_temp.t('c-' || n) $$;
do $$
declare
  e uuid; r jsonb; antes text; antes2 text; v_captura timestamptz;
begin
  if not exists (select from pg_attribute where attrelid = 'public.solicitudes_material'::regclass and attname = 'apartada_en') then
    raise notice 'Esta base todavía no tiene las piezas de Material: no se probó con las de verdad';
    return;
  end if;
  e := pg_temp.programado('R1', 'propia-a', 23, 'matutino', 1);
  perform pg_temp.cirugia('R2', e, 'propia-a', 23, 'matutino', 2);
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por, confirmada_en, confirmada_por, confirmada_via)
    select c.unidad_id, c.servicio_id, 'piso', c.id, e, c.procedimiento_planeado_texto, 'confirmado', pg_temp.k('p-ana'), now(), pg_temp.k('p-ana'), 'jefe'
      from public.cirugias c where c.id in (pg_temp.t('c-R1'), pg_temp.t('c-R2'));
  perform app.fn_suspender(pg_temp.t('c-R2'), 'suspendida', 'falta_insumos');
  antes := pg_temp.pedido('R1');
  antes2 := pg_temp.pedido('R2');
  assert antes like 'Clavo R1|confirmado|t|t%' and antes2 like 'Clavo R2|%|t|t%', antes || ' ' || antes2;
  for i in 1..2 loop
    r := app.prueba_egresar(e, 'traslado', 'propios_medios', p_pendientes => 'no_aplican', p_destino => 'Unidad ficticia', p_clave => gen_random_uuid()) -> 'quirofano';
    assert r #> '{quitadas,0,material}' = '{"que": "Clavo R1", "cancelado": true}' and r #> '{ya_suspendidas,0,material}' = '{"que": "Clavo R2", "cancelado": true}', r::text;
    assert pg_temp.pedido('R1') like 'Clavo R1|confirmado|f|f%' and pg_temp.pedido('R2') like 'Clavo R2|%|f|f%', pg_temp.pedido('R1') || ' ' || pg_temp.pedido('R2');
    perform app.prueba_deshacer(e);
    r := current_setting('prueba.regreso')::jsonb;
    assert r #> '{cirugias,0,material}' = '{"que": "Clavo R1", "resultado": "igual"}' and pg_temp.pedido('R1') = antes, r::text || pg_temp.pedido('R1');
    assert r #> '{ya_suspendidas,0,material}' = '{"que": "Clavo R2", "resultado": "igual"}' and pg_temp.pedido('R2') = antes2,
      'el pedido de la ya suspendida no regresó: ' || r::text || pg_temp.pedido('R2');
  end loop;
end $$;

-- ── 12. Material: aparta su pedido antes de soltar la fecha y lo regresa ya con la cirugía en su sitio ─
create temp table momentos (n serial, que text, fecha boolean, estado text, pedido text);
create or replace function app.material_al_quitar_cirugia(p_cirugia uuid) returns uuid language sql as $$
  insert into momentos (que, fecha, estado, pedido)
    select 'quitar', exists (select from public.programaciones_quirofano p where p.cirugia_id = c.id and p.liberada_en is null), c.estado,
           (select m.estado || '|' || (m.anulada_en is null) from public.solicitudes_material m where m.cirugia_id = c.id)
      from public.cirugias c where c.id = p_cirugia;
  select m.id from public.solicitudes_material m where m.cirugia_id = p_cirugia and m.anulada_en is null $$;
create or replace function app.material_al_regresar_cirugia(p_cirugia uuid) returns text language sql as $$
  insert into momentos (que, fecha, estado, pedido)
    select 'regresar', exists (select from public.programaciones_quirofano p where p.cirugia_id = c.id and p.liberada_en is null), c.estado,
           (select m.estado || '|' || (m.anulada_en is null) from public.solicitudes_material m where m.cirugia_id = c.id)
      from public.cirugias c where c.id = p_cirugia;
  select case when c.programacion_actual_id is not null or c.estado = 'suspendida' then 'igual' else 'solicitado' end from public.cirugias c
   where c.id = p_cirugia and exists (select from public.solicitudes_material m where m.cirugia_id = c.id and m.anulada_en is null) $$;
-- Ligada a esta cirugía o a ninguna: el que espera a otra del mismo paciente no es suyo, y sin pedido no hay material.
do $$
declare e uuid := pg_temp.programado('N', 'propia-a', 17, 'matutino', 1); r jsonb;
begin
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, nombre, estado, solicitada_por)
    select x.unidad_id, x.servicio_id, 'piso', x.id, 'De otra cirugía', 'solicitado', pg_temp.k('p-ana') from public.estancias x where x.id = e;
  assert app.egreso_cirugias(e) #> '{cirugias,0,material}' = 'null';
  r := pg_temp.egresa(e, 'traslado');
  assert r #> '{quitadas,0,material}' = 'null', r::text;
  r := pg_temp.deshace(e);
  assert r #> '{cirugias,0,material}' = 'null', r::text;
  delete from momentos;
end $$;
do $$
declare e uuid := pg_temp.programado('M', 'propia-a', 16, 'matutino', 1); r jsonb; v_estado text;
begin
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    select c.unidad_id, c.servicio_id, 'piso', c.id, e, 'Placa ficticia', 'solicitado', pg_temp.k('p-ana') from public.cirugias c where c.id = pg_temp.t('c-M');
  assert app.egreso_cirugias(e) #> '{cirugias,0,material}' = '{"que": "Placa ficticia", "confirmado": false}', app.egreso_cirugias(e)::text;
  update public.solicitudes_material set estado = 'confirmado', confirmada_en = now(), confirmada_por = pg_temp.k('p-ana'), confirmada_via = 'jefe'
   where cirugia_id = pg_temp.t('c-M');
  assert app.egreso_cirugias(e) #> '{cirugias,0,material}' = '{"que": "Placa ficticia", "confirmado": true}', app.egreso_cirugias(e)::text;
  r := pg_temp.egresa(e, 'traslado');
  assert r #> '{quitadas,0,material}' = '{"que": "Placa ficticia", "cancelado": true}', r::text;
  -- Quirófano no lo toca: ni lo anula ni lo baja a «Solicitado».
  assert (select estado || '|' || (anulada_en is null) from public.solicitudes_material where cirugia_id = pg_temp.t('c-M')) = 'confirmado|true';
  r := pg_temp.deshace(e);
  assert r #> '{cirugias,0,material}' = '{"que": "Placa ficticia", "resultado": "igual"}', r::text;
  -- Y si queda por programar.
  perform pg_temp.egresa(e, 'defuncion');
  perform pg_temp.soy('ana');
  perform app.fn_ms_cerrar_fecha(pg_temp.t('propia-a'), pg_temp.dia('ua') + 16, 'matutino', 'Ficticio');
  r := pg_temp.deshace(e);
  assert r #>> '{cirugias,0,motivo}' = 'cerrado' and r #> '{cirugias,0,material}' = '{"que": "Placa ficticia", "resultado": "solicitado"}', r::text;
  select string_agg(concat_ws(',', que, fecha, estado, pedido), ' ' order by n) into v_estado from momentos;
  assert v_estado = 'quitar,t,programada,confirmado|true regresar,t,programada,confirmado|true quitar,t,programada,confirmado|true regresar,f,en_cola,confirmado|true', v_estado;
end $$;

-- La que ya estaba suspendida también lo aparta y lo regresa, una sola vez y sin avisar al jefe; sin pedido vivo no se llama a nadie.
do $$
declare e uuid := pg_temp.programado('Z', 'propia-a', 20, 'matutino', 1); r jsonb; v_estado text;
begin
  perform app.fn_suspender(pg_temp.t('c-Z'), 'suspendida', 'falta_insumos');
  delete from momentos;
  assert pg_temp.egresa(e, null) #> '{ya_suspendidas,0,material}' = 'null'
     and pg_temp.deshace(e) #> '{ya_suspendidas,0,material}' = 'null'
     and not exists (select from momentos where que = 'quitar');
  delete from momentos;
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    select c.unidad_id, c.servicio_id, 'piso', c.id, e, 'Clavos ficticios', 'solicitado', pg_temp.k('p-ana') from public.cirugias c where c.id = pg_temp.t('c-Z');
  r := pg_temp.egresa(e, null);
  assert r #> '{ya_suspendidas,0,material}' = '{"que": "Clavos ficticios", "cancelado": true}', r::text;
  r := app.egreso_quitar_cirugias(e, null);
  assert r #>> '{ya_suspendidas,0,resultado}' = 'fuera' and r #> '{ya_suspendidas,0,material}' = 'null', r::text;
  r := pg_temp.deshace(e);
  assert r #> '{ya_suspendidas,0,material}' = '{"que": "Clavos ficticios", "resultado": "igual"}', r::text;
  perform app.egreso_regresar_cirugias(e);
  assert not exists (select from public.notificaciones x where x.recurso_id = e and x.tipo = 'cirugia_egreso');
  select string_agg(concat_ws(',', que, estado), ' ' order by n) into v_estado from momentos;
  assert v_estado = 'quitar,suspendida regresar,suspendida', v_estado;
  -- Otra persona la canceló mientras tanto: su pedido no se regresa.
  perform pg_temp.egresa(e, null);
  update public.cirugias set estado = 'cancelada' where id = pg_temp.t('c-Z');
  delete from momentos;
  assert pg_temp.deshace(e) #>> '{ya_suspendidas,0,resultado}' = 'sin_cambio' and not exists (select from momentos);
end $$;

-- ── 13. Dentro del egreso y del «Deshacer» de verdad de Piso (1376) ──────────────────────────────
create function pg_temp.abiertos(e uuid) returns text language sql as $$
  select coalesce(string_agg(concat_ws(',', tipo, descripcion), ' / ' order by tipo::text collate "C", descripcion collate "C"), '') from public.pendientes where estancia_id = e and estado = 'abierto' $$;
do $$
declare
  e uuid := pg_temp.programado('Q', 'propia-a', 21, 'matutino', 1);
  clave uuid := gen_random_uuid(); r jsonb; antes text; lugar text; v_estado text; v_captura timestamptz; m text;
begin
  -- Trae otra suspendida de antes, con su pedido.
  perform pg_temp.cirugia('Q2', e, 'propia-a', 22, 'matutino', 1);
  perform app.fn_suspender(pg_temp.t('c-Q2'), 'suspendida', 'falta_insumos');
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    select c.unidad_id, c.servicio_id, 'piso', c.id, e, 'Placa Q2', 'solicitado', pg_temp.k('p-ana') from public.cirugias c where c.id = pg_temp.t('c-Q2');
  antes := pg_temp.abiertos(e);
  lugar := pg_temp.esta('Q');
  select estado into v_estado from public.estancias where id = e;
  assert antes <> '' and lugar like 'Propia|+21|%';
  delete from momentos;
  for i in 1..2 loop
    perform pg_temp.soy('ana');
    clave := gen_random_uuid();
    r := app.prueba_egresar(e, 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican', p_clave => clave);
    assert jsonb_array_length(r #> '{quirofano,quitadas}') = 1 and r #>> '{quirofano,ya_suspendidas,0,material,que}' = 'Placa Q2', r::text;
    assert pg_temp.abiertos(e) = '' and pg_temp.esta('Q') = 'libre|suspendida|1' and not pg_temp.en_lista('Q2'), pg_temp.abiertos(e);
    -- Repetido: contesta el mismo egreso y no vuelve a quitar nada.
    m := (select count(*) from momentos);
    r := app.prueba_egresar(e, 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican', p_clave => clave);
    assert (r ->> 'repetido')::boolean and not r ? 'quirofano' and m = (select count(*)::text from momentos);
    -- Beto quiere egresarlo de otro modo, o lo deshace sin decir que es de otra persona: nada cambia.
    perform pg_temp.soy('beto');
    assert pg_temp.falla(format('select app.prueba_egresar(%L, ''defuncion'')', e)) is not null
       and pg_temp.falla(format('select app.prueba_deshacer(%L)', e)) ->> 'pista' = 'egreso_de_otra_persona'
       and pg_temp.esta('Q') = 'libre|suspendida|1';
    -- Lo regresa él, a propósito: todo como estaba, sin pendientes de más ni de menos.
    v_captura := (select egreso_capturado_en from public.estancias where id = e);
    perform app.prueba_deshacer(e, null, v_captura, true);
    r := current_setting('prueba.regreso')::jsonb;
    assert pg_temp.resultado(r) like 'en_su_lugar|%' and r #>> '{ya_suspendidas,0,material,resultado}' = 'igual', r::text;
    assert pg_temp.esta('Q') = lugar and pg_temp.en_lista('Q2'), pg_temp.esta('Q');
    assert pg_temp.abiertos(e) = antes, pg_temp.abiertos(e) || E'\nantes: ' || antes;
    assert (select estado::text from public.estancias where id = e) = v_estado, (select estado::text from public.estancias where id = e);
    -- Repetir el «Deshacer» y repetir el egreso cuando otra persona ya lo regresó: no vuelven a quitar ni a regresar nada.
    m := (select count(*) from momentos);
    perform set_config('prueba.regreso', '', true);
    perform app.prueba_deshacer(e, null, v_captura, true);
    perform pg_temp.soy('ana');
    assert pg_temp.falla(format('select app.prueba_egresar(%L, ''alta_voluntaria'', ''propios_medios'', p_pendientes => ''no_aplican'', p_clave => %L)', e, clave)) is not null;
    assert current_setting('prueba.regreso') = '' and pg_temp.esta('Q') = lugar and pg_temp.en_lista('Q2') and m = (select count(*)::text from momentos);
  end loop;
  -- Por defunción y con su lugar ya cerrado: queda por programar, con los mismos pendientes que tenía.
  r := app.prueba_egresar(e, 'defuncion', p_pendientes => 'no_aplican', p_clave => gen_random_uuid());
  assert r #>> '{quirofano,quitadas,0,tipo}' = 'cancelada' and r #>> '{quirofano,ya_suspendidas,0,resultado}' = 'fuera', r::text;
  perform app.fn_ms_cerrar_fecha(pg_temp.t('propia-a'), pg_temp.dia('ua') + 21, 'matutino', 'Ficticio');
  perform app.prueba_deshacer(e, null, (select egreso_capturado_en from public.estancias where id = e));
  assert pg_temp.resultado(current_setting('prueba.regreso')::jsonb) like 'por_programar|cerrado|%' and pg_temp.en_lista('Q2');
  assert pg_temp.abiertos(e) = antes, pg_temp.abiertos(e);
end $$;

rollback;
