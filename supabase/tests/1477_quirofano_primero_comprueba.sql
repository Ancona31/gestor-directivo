-- 1477 · En Quirófano, primero se comprueba de quién es la cirugía y después se aparta. Dos hospitales y dos servicios
-- (lib/quirofano_mover.sql). Una internada de Ortopedia, programada en su sala. Dani, de Cirugía del mismo hospital, y Carla, la
-- vecina, prueban cada guardado con su id: contesta que no la encuentra y no queda apartada. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h))) y (l);
do $$
declare e uuid; p record; r jsonb;
begin
  perform pg_temp.soy('ana');
  -- La sala propia de Cirugía, para que Dani llegue hasta la cirugía ajena.
  perform pg_temp.guardar('propia-c', app.fn_guardar_sala(null, '{"nombre": "Propia de Cirugía"}', null));
  perform app.fn_mesa_guardar_permitidos(pg_temp.t('propia-c'), false,
    (select jsonb_build_array(x.id) from public.servicios_hospital x where x.unidad_id = pg_temp.k('ua') and x.servicio_argus_id = pg_temp.k('sc')));
  e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Internada Ficticia', 'urgencias', p_nss => '9801578001', p_agregado => '1M1990OR',
         p_diagnostico_cie10 => 'S52.5', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo', p_sin_alergias_conocidas => true,
         p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  perform app.fn_capturar_laboratorios(p_estancia => e, p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now());
  perform app.fn_capturar_valoracion(p_estancia => e, p_tipo => 'vpa', p_resultado => 'apto');
  for p in select id from public.pendientes where estancia_id = e and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
    perform app.fn_decidir_pendiente(p.id, 'hecho');
  end loop;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    select x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', '47.09', 'De prueba' from public.estancias x where x.id = e;
  r := app.fn_ms_programar('estancia', e, pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, p_festivo_ok => true);
  insert into t select 'e', e union all select 'p', (r ->> 'programacion_id')::uuid
    union all select 'c', x.cirugia_id from public.programaciones_quirofano x where x.id = (r ->> 'programacion_id')::uuid;
end $$;

-- Quién apartó por última vez cada renglón: cambia aunque el guardado se deshaga.
create function pg_temp.apartada() returns text language sql security definer as $$
  select concat_ws('|', (select xmax from public.estancias where id = pg_temp.t('e')), (select xmax from public.cirugias where id = pg_temp.t('c')),
                   (select xmax from public.programaciones_quirofano where id = pg_temp.t('p'))) $$;
-- Una petición de otro servicio por ese lugar y su propuesta sin contestar.
create function pg_temp.pide() returns uuid language sql security definer as $$
  insert into public.mesa_peticiones (unidad_id, servicio_id, ciclo_id, programacion_id, pide_servicio_hospital_id, ref_tipo, ref_id, duracion_min, pedida_por)
    select x.unidad_id, x.servicio_id, pg_temp.k('ciclo-a'), x.id, y.id, 'cirugia', x.cirugia_id, 60, pg_temp.k('p-dani')
      from public.programaciones_quirofano x join public.servicios_hospital y on y.servicio_argus_id = pg_temp.k('sc')
     where x.id = pg_temp.t('p') returning id $$;
create function pg_temp.guardados(p_sala uuid, p_mesa uuid, p_dia date) returns text[] language sql security definer as $$
  select array[
    format('select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 2::smallint, p_festivo_ok => true)', pg_temp.t('e'), p_sala, p_dia),
    format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, ''matutino'', 2::smallint, p_festivo_ok => true)', pg_temp.t('c'), p_sala, p_dia),
    format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 2::smallint, p_festivo_ok => true)', pg_temp.t('c'), p_sala, p_dia),
    format('select app.fn_ms_mover(%L, null, %L, %L, ''matutino'', 2::smallint, p_festivo_ok => true)', pg_temp.t('p'), p_sala, p_dia),
    format('select app.fn_ms_ordenar_turno(%L, %L, ''matutino'', ''[{"id": "%s", "arrastrada": true}]'')', p_sala, p_dia, pg_temp.t('p')),
    format('select app.fn_ms_duracion(%L, null, 45)', pg_temp.t('p')),
    format('select app.fn_ms_desprogramar(%L)', pg_temp.t('p')),
    format('select app.fn_reprogramar(%L, %L, %L, 60)', pg_temp.t('c'), p_sala, now() + interval '3 days'),
    format('select app.fn_suspender(%L, ''suspendida'', ''falta_insumos'')', pg_temp.t('c')),
    format('select app.fn_mesa_mover(%L, null, %L, %L, ''matutino'', 2::smallint)', pg_temp.t('p'), p_mesa, p_dia),
    format('select app.fn_mesa_duracion(%L, null, 45)', pg_temp.t('p')),
    format('select app.fn_mesa_liberar(%L)', pg_temp.t('p')),
    format('select app.fn_mesa_no_listo(%L, ''se_queda'')', pg_temp.t('p')),
    format('select app.fn_mesa_responder_propuesta(%L, true)', pg_temp.t('p')),
    format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, ''matutino'', 2::smallint)', pg_temp.t('c'), p_mesa, p_dia),
    format('select app.fn_mesa_apartar(''estancia'', %L, %L, %L, ''matutino'', 2::smallint)', pg_temp.t('e'), p_mesa, p_dia),
    format('select app.fn_pedir_material(%L, null, ''[]'')', pg_temp.t('c'))] $$;
grant execute on all functions in schema pg_temp to public;
insert into t values ('pet', pg_temp.pide());
set local session_replication_role = replica;
-- El turno: se pasa a otra fecha, porque programarla ya apartó el suyo. Con el servicio de otro no se aparta; con el propio, sí.
create function pg_temp.turnos() returns bigint language sql as
  $$ select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() $$;
do $$
declare n bigint; f date := (select fecha from public.programaciones_quirofano where id = pg_temp.t('p'));
begin
  update public.programaciones_quirofano set fecha = f + 40 where id = pg_temp.t('p');
  n := pg_temp.turnos();
  perform app.programacion_formar(pg_temp.k('ua'), pg_temp.t('p'), pg_temp.k('sc'));
  perform app.programacion_formar(pg_temp.k('ub'), pg_temp.t('p'), pg_temp.k('sb'));
  assert pg_temp.turnos() = n, 'apartó el turno de la ajena';
  begin
    perform app.programacion_formar(pg_temp.k('ua'), pg_temp.t('p'), pg_temp.k('sa'));
    assert pg_temp.turnos() > n, 'la propia sí aparta su turno';
    raise exception 'se deshace' using errcode = 'QX009';
  exception when sqlstate 'QX009' then null;
  end;
  update public.programaciones_quirofano set fecha = f where id = pg_temp.t('p');
end $$;
set local session_replication_role = origin;
-- Los tres renglones se vuelven a escribir para que queden sin apartar, como si todo lo anterior fuera de otro momento: así, apartar uno
-- en esta misma transacción sí deja rastro.
set local session_replication_role = replica;
do $$
declare x record; cols text;
begin
  for x in select * from (values ('estancias', 'e'), ('cirugias', 'c'), ('programaciones_quirofano', 'p')) v (tabla, k) loop
    select string_agg(quote_ident(attname), ', ') into cols from pg_attribute
     where attrelid = ('public.' || x.tabla)::regclass and attnum > 0 and not attisdropped and attgenerated = '';
    execute format('create temp table renglon on commit drop as select * from public.%I where id = %L', x.tabla, pg_temp.t(x.k));
    execute format('delete from public.%I where id = %L', x.tabla, pg_temp.t(x.k));
    execute format('insert into public.%I (%s) overriding system value select %s from renglon', x.tabla, cols, cols);
    drop table renglon;
  end loop;
end $$;
set local session_replication_role = origin;
do $$ begin assert pg_temp.apartada() = '0|0|0', pg_temp.apartada(); end $$;

set local role authenticated;
do $$
declare
  antes text := pg_temp.apartada(); q text; n text; f jsonb; dice text;
begin
  foreach n in array array['dani', 'carla'] loop
    perform pg_temp.soy(n);
    foreach q in array pg_temp.guardados(pg_temp.t(case n when 'dani' then 'propia-c' else 'propia-b' end), pg_temp.t(case n when 'dani' then 'sala-a' else 'sala-b' end), pg_temp.dia(case n when 'dani' then 'ua' else 'ub' end))
                       || format('select app.fn_mesa_responder_peticion(%L, false)', pg_temp.t('pet')) loop
      f := pg_temp.falla(q);
      assert f is not null, n || ' guardó: ' || q;
      -- Al ordenar, el turno no tiene esa cirugía; lo que ya no está listo lo decide quien modera, y Dani no; en lo demás, no la encuentra.
      assert f ->> 'codigo' = case when q like '%ordenar_turno%' then 'PT409' when q like '%no_listo%' and n = 'dani' then '42501' else 'P0002' end, format('%s: %s · %s', n, f, q);
      -- Lo mismo que contesta con un id que no existe.
      dice := pg_temp.falla(regexp_replace(regexp_replace(regexp_replace(regexp_replace(q, pg_temp.t('e')::text, gen_random_uuid()::text),
        pg_temp.t('c')::text, gen_random_uuid()::text), pg_temp.t('p')::text, gen_random_uuid()::text), pg_temp.t('pet')::text, gen_random_uuid()::text)) - 'detalle';
      assert f - 'detalle' = dice::jsonb, format('%s: %s / %s · %s', n, f, dice, q);
      assert pg_temp.apartada() = antes, format('%s la apartó: %s', n, q);
    end loop;
  end loop;
  -- Su jefa sí: la mueve de duración y la quita.
  perform pg_temp.soy('ana');
  perform app.fn_ms_duracion(pg_temp.t('p'), null, 45);
  assert pg_temp.min(pg_temp.t('p')) = 45 and pg_temp.apartada() <> antes, 'su jefa';
  perform app.fn_ms_desprogramar(pg_temp.t('p'));
  assert pg_temp.vivas(pg_temp.t('c')) = 0, 'la quitó';
end $$;
reset role;

-- Si el servicio de esa cirugía no está en el quirófano del hospital, solo su jefa lo sabe: a Dani se le contesta que no la encuentra.
update public.servicios_hospital set servicio_argus_id = null where unidad_id = pg_temp.k('ua') and servicio_argus_id = pg_temp.k('sa');
set local role authenticated;
do $$
declare q text := format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, ''matutino'', 2::smallint)', pg_temp.t('c'), pg_temp.t('sala-a'), pg_temp.dia('ua'));
begin
  perform pg_temp.soy('dani');
  assert pg_temp.falla(q) ->> 'codigo' = 'P0002', 'dani, sin servicio en el quirófano: ' || coalesce(pg_temp.falla(q)::text, 'guardó');
end $$;
reset role;

do $$
begin
  assert (select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('apartar_internamiento', 'programacion_formar', 'mesa_alcance')
            and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) = 3, 'permiso';
end $$;
rollback;
