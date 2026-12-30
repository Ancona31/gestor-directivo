-- 1454 · Decisiones que se hacen una sola vez, con dos hospitales: la gana la primera persona y a la segunda se le dice quién
-- y a qué hora. «Abrir la carga» abre solo la semana que se veía; «ya no está lista» no quita del lugar nuevo la que otra
-- persona ya movió.
-- Ana, Beto y Dora moderan; Dani y su suplente, Edu, son de Cirugía
-- General, y Fer, de Urología. La vecina, Carla.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/programar_por_hora.sql
\ir lib/quirofano_mover.sql
\ir lib/quirofano_dora.sql
insert into auth.users (id, is_anonymous) values (pg_temp.k('edu'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-edu'), pg_temp.k('ua'), pg_temp.k('sc'), 'medico_base', 'Edu', pg_temp.k('edu'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-edu'), pg_temp.k('ua'), pg_temp.k('sc'), '814600010');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sc'), pg_temp.k('p-edu'), current_date - 2, current_date + 30);
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('su'), pg_temp.k('ua'), 'Urología', 'qx-dos-u');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('su'), pg_temp.k('ua'));
update public.servicios_hospital set servicio_argus_id = pg_temp.k('su')
 where unidad_id = pg_temp.k('ua') and upper(abreviatura) = 'URO' and quitado_en is null;
insert into auth.users (id, is_anonymous) values (pg_temp.k('fer'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-fer'), pg_temp.k('ua'), pg_temp.k('su'), 'jefe', 'Fer', pg_temp.k('fer'));
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h))) y (l);
insert into t select 'o' || n, pg_temp.externa('a', n, '47.09', 'De prueba') from generate_series(1, 5) n;
insert into t values ('v1', pg_temp.externa('b', 1, '47.09', 'De prueba'));
do $$
declare v_pa uuid; v_cx uuid; u uuid := pg_temp.k('ua'); s uuid;
begin
  for n in 1..4 loop
    s := pg_temp.k(case when n = 4 then 'su' else 'sc' end);
    insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
      values (u, s, '980147300' || n, '1M1990OR', 'Paciente Reservado') returning id into v_pa;
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                                 diagnostico_cie10, diagnostico_texto)
      values (u, s, v_pa, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia') returning id into v_cx;
    insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por,
        declarado_en, enviada_el, clave_idempotencia)
      values (u, s, v_cx, 40, current_date - 3, current_date - 3, current_date - 3, pg_temp.k(case when n = 4 then 'p-fer' else 'p-dani' end), now(), current_date - 2, gen_random_uuid());
    insert into t values (case when n = 4 then 'f1' else 'g' || n end, v_cx);
  end loop;
end $$;
-- «código|mensaje|pista», con la hora cambiada por HH:MM.
create function pg_temp.dice(q text) returns text language plpgsql as $$
declare h text;
begin
  execute q;
  return 'guardó';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return concat_ws('|', sqlstate, regexp_replace(sqlerrm, '\d\d:\d\d', 'HH:MM'), nullif(h, ''));
end $$;
create function pg_temp.pon(c text, d integer, e integer, h text default 'a') returns uuid language sql as $$
  select (app.fn_mesa_apartar('cirugia', pg_temp.t(c), pg_temp.t('sala-' || h), pg_temp.dia('u' || h) + d, 'matutino', e::smallint,
            false, 60, false, null, '{"lugar": null}') ->> 'programacion_id')::uuid $$;
create function pg_temp.solicitud(p uuid) returns uuid language sql security definer as
  $$ select id from public.colegiada_solicitudes_cambio where programacion_id = p order by creado_en desc, id limit 1 $$;
create function pg_temp.ciclos(u text) returns integer language sql security definer as
  $$ select count(*)::integer from public.colegiada_ciclos where unidad_id = pg_temp.k(u) $$;
create function pg_temp.version_ciclo() returns integer language sql security definer as
  $$ select version from public.colegiada_ciclos where id = pg_temp.k('ciclo-a') $$;
create function pg_temp.huella(u text) returns text language sql security definer as $$
  select md5(concat((select jsonb_agg(to_jsonb(x) order by x.id) from public.programaciones_quirofano x where x.unidad_id = pg_temp.k(u)),
                    (select jsonb_agg(to_jsonb(x) order by x.id) from public.colegiada_ciclos x where x.unidad_id = pg_temp.k(u)),
                    (select jsonb_agg(to_jsonb(x) order by x.id) from public.cirugias x where x.unidad_id = pg_temp.k(u)),
                    (select jsonb_agg(to_jsonb(x) order by x.id) from public.mesa_registro x where x.unidad_id = pg_temp.k(u)))) $$;
grant execute on all functions in schema pg_temp to public;
insert into t values ('v-huella', md5(pg_temp.huella('ub'))::uuid);

-- ───────────── Las 18 sin pantalla: la app no las llama ─────────────
do $$
declare n integer; v text;
begin
  select count(*), string_agg(p.proname, ', ') filter (where has_function_privilege('authenticated', p.oid, 'execute')
                                                         or has_function_privilege('anon', p.oid, 'execute')) into n, v
    from pg_proc p where p.pronamespace = 'app'::regnamespace
     and p.proname = any (array['fn_recorrer', 'fn_intercambiar', 'fn_desprogramar',
           'fn_deshacer_cambio', 'fn_guardar_excepcion', 'fn_anular_excepcion', 'fn_guardar_semana_tipo', 'fn_guardar_turnos',
           'fn_marcar_asistencia', 'fn_anotar_suspendida', 'fn_anular_suspendida', 'fn_cancelar_colegiada', 'fn_cargar_colegiada',
           'fn_mover_colegiada', 'fn_recorrer_colegiada', 'fn_intercambiar_colegiada', 'fn_solicitar_cambio', 'fn_resolver_cambio']);
  assert n = 18 and v is null, format('%s: %s', n, v);
end $$;

-- ───────────── Suspender, dar otra fecha y cerrar ─────────────
do $$
begin
  perform pg_temp.soy('ana');  -- solo prepara
  perform pg_temp.programar_por_hora(pg_temp.t('o3'), null, pg_temp.t('propia-a'), (pg_temp.dia('ua') + time '08:00') at time zone app.zona_horaria_unidad(pg_temp.k('ua')), 60);
end $$;
set local role authenticated;
do $$
declare otra date;
begin
  otra := (select fecha from public.programaciones_quirofano where cirugia_id = pg_temp.t('o3') and liberada_en is null);
  perform pg_temp.soy('ana');
  perform app.fn_suspender(pg_temp.t('o3'), 'suspendida', 'falta_insumos');
  assert pg_temp.dice(format('select app.fn_suspender(%L, ''suspendida'', ''falta_insumos'')', pg_temp.t('o3'))) = 'P0001|Esta cirugía ya se registró como suspendida|estado';
  perform pg_temp.soy('beto');
  assert pg_temp.dice(format('select app.fn_suspender(%L, ''suspendida'', ''falta_insumos'')', pg_temp.t('o3'))) = 'P0001|Ana ya la registró como suspendida (hoy, HH:MM)|estado';
  -- Quién le dio otra fecha primero, y dónde quedó: 1452.
  perform app.fn_ms_reprogramar(pg_temp.t('o3'), pg_temp.t('propia-a'), otra, 'matutino', 1::smallint, p_festivo_ok => true);
  perform pg_temp.soy('ana');
  assert pg_temp.dice(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 2::smallint, p_festivo_ok => true)', pg_temp.t('o3'), pg_temp.t('propia-a'), otra))
    like 'P0001|Esa cirugía no está suspendida|estado%', 'reprogramar';
end $$;

-- ───────────── La mesa y la colegiada ─────────────
do $$
declare
  a uuid; b uuid; v0 jsonb; n integer; v integer; sig date; j uuid; h text;
begin
  -- ── La semana que se ve ──
  perform pg_temp.soy('ana');
  select (e #>> '{proximo,junta_id}')::uuid, (e #>> '{proximo,semana}')::date into j, sig from app.estado_colegiada() e;
  assert sig is not null, 'hay otra semana por abrir';
  n := pg_temp.ciclos('ua');
  assert pg_temp.dice(format('select app.fn_abrir_ciclo(%L, %L)', j, sig + 7)) = 'P0001|La semana que sigue ya es otra: revísala antes de abrirla|otra_semana';
  perform app.fn_abrir_ciclo(j, sig);
  assert pg_temp.dice(format('select app.fn_abrir_ciclo(%L, %L)', j, sig)) = 'P0001|Esa semana ya se abrió|abierta', 'repetido: a uno mismo no se le dice su nombre';
  perform pg_temp.soy('beto');
  assert pg_temp.dice(format('select app.fn_abrir_ciclo(%L, %L)', j, sig)) = 'P0001|Ana ya abrió esa semana (hoy, HH:MM)|abierta';
  assert pg_temp.ciclos('ua') = n + 1, 'no se abrió la que sigue';

  -- ── Retirar una solicitud de consulta externa ──
  perform pg_temp.soy('ana');
  perform app.fn_retirar_externa(pg_temp.t('o1'), 'Ya no se opera');
  assert pg_temp.dice(format('select app.fn_retirar_externa(%L, ''Otra'')', pg_temp.t('o1'))) = 'P0001|Esta solicitud ya se retiró|retirada';
  perform pg_temp.soy('beto');
  assert pg_temp.dice(format('select app.fn_retirar_externa(%L, ''Otra'')', pg_temp.t('o1'))) = 'P0001|Ana ya la retiró (hoy, HH:MM)|retirada';

  -- ── «Ya no está lista»: el lugar que se veía ──
  perform pg_temp.soy('dani');
  perform app.fn_mesa_subir('cirugia', pg_temp.t('g3'), true, '{"subida": false}');
  a := pg_temp.pon('g1', 0, 1);
  v0 := pg_temp.v(a);
  perform pg_temp.soy('ana');
  perform app.fn_mesa_mover(a, null, pg_temp.t('sala-a'), pg_temp.dia('ua') + 1, 'matutino', 1::smallint, false, false, v0);
  perform pg_temp.soy('beto');
  foreach h in array array['se_queda', 'liberar'] loop
    assert pg_temp.dice(format('select app.fn_mesa_no_listo(%L, %L, p_visto => %L)', a, h, v0)) = 'P0001|Ana ya la cambió de lugar (hoy, HH:MM)|otro_lugar', h;
  end loop;
  assert pg_temp.dice(format('select app.fn_mesa_no_listo(%L, ''liberar'', p_visto => ''{"x": 1}'')', a)) like '22023|%|visto';
  assert pg_temp.esta(a) = '+1 matutino 1', 'sigue donde la puso Ana';
  perform app.fn_mesa_no_listo(a, 'se_queda', p_visto => pg_temp.v(a));

  -- ── Contestar a quien pide el lugar ──
  perform pg_temp.soy('fer');
  b := (app.fn_mesa_pedir_lugar(a, 'cirugia', pg_temp.t('f1')) ->> 'peticion_id')::uuid;
  perform pg_temp.soy('dani');
  perform app.fn_mesa_responder_peticion(b, false);
  assert pg_temp.dice(format('select app.fn_mesa_responder_peticion(%L, true)', b)) = 'P0001|Esa petición ya se respondió|respondida';
  perform pg_temp.soy('edu');
  assert pg_temp.dice(format('select app.fn_mesa_responder_peticion(%L, true)', b)) = 'P0001|Dani ya dijo que no (hoy, HH:MM)|respondida';

  -- ── Iniciar la junta y cerrar la colegiada: con la versión que se veía ──
  perform pg_temp.soy('ana');
  v := pg_temp.version_ciclo();
  perform app.fn_iniciar_junta(pg_temp.k('ciclo-a'), v);
  perform pg_temp.soy('beto');
  assert pg_temp.dice(format('select app.fn_iniciar_junta(%L, %s)', pg_temp.k('ciclo-a'), v)) = 'P0001|Ana ya inició la junta (hoy, HH:MM)';
  assert pg_temp.dice(format('select app.fn_cerrar_colegiada(%L, %s)', pg_temp.k('ciclo-a'), v)) like 'PT409|%', 'si solo cambió, lo de siempre';
  -- En la junta, Ana le aparta una a Cirugía General: contesta quien la lleva.
  perform pg_temp.soy('ana');
  b := pg_temp.pon('g3', 3, 1);
  perform pg_temp.soy('edu');
  perform app.fn_mesa_responder_propuesta(b, true);
  assert pg_temp.dice(format('select app.fn_mesa_responder_propuesta(%L, false)', b)) = 'P0001|Esa propuesta ya se respondió|respondida';
  perform pg_temp.soy('dani');
  assert pg_temp.dice(format('select app.fn_mesa_responder_propuesta(%L, false)', b)) = 'P0001|Edu ya aceptó ese lugar (hoy, HH:MM)|respondida';
  perform pg_temp.soy('beto');
  v := pg_temp.version_ciclo();
  perform app.fn_cerrar_colegiada(pg_temp.k('ciclo-a'), v);
  perform pg_temp.soy('dora');
  assert pg_temp.dice(format('select app.fn_cerrar_colegiada(%L, %s)', pg_temp.k('ciclo-a'), v)) like 'P0001|Beto ya la cerró (hoy, HH:MM)%';
  assert pg_temp.dice(format('select app.fn_iniciar_junta(%L, %s)', pg_temp.k('ciclo-a'), v)) = 'P0001|Beto ya cerró esa colegiada (hoy, HH:MM)';

  -- ── Autorizar un cambio después del cierre ──
  perform pg_temp.soy('dani');
  a := pg_temp.pon('g2', 2, 1);
  b := pg_temp.solicitud(a);
  perform pg_temp.soy('dora');
  perform app.fn_mesa_autorizar(b, true);
  assert pg_temp.dice(format('select app.fn_mesa_autorizar(%L, false)', b)) = 'P0001|Esa solicitud ya se resolvió|resuelta';
  perform pg_temp.soy('ana');
  assert pg_temp.dice(format('select app.fn_mesa_autorizar(%L, false)', b)) = 'P0001|Dora ya la autorizó (hoy, HH:MM)|resuelta';
  assert pg_temp.esta(a) = '+2 matutino 1';
end $$;

-- ───────────── La vecina ─────────────
do $$
declare p uuid; h text := pg_temp.huella('ua'); n integer := pg_temp.ciclos('ub'); q text;
begin
  assert md5(pg_temp.huella('ub'))::uuid = pg_temp.t('v-huella'), 'lo de A no tocó a B';

  perform pg_temp.soy('carla');
  foreach q in array array[
    format('select app.fn_iniciar_junta(%L)', pg_temp.k('ciclo-a')), format('select app.fn_cerrar_colegiada(%L)', pg_temp.k('ciclo-a')),
    format('select app.fn_retirar_externa(%L, ''x'')', pg_temp.t('o1'))] loop
    assert pg_temp.no_la_ve(q), q || ': ' || pg_temp.dice(q);
  end loop;
  -- La suya, con sus propios datos.
  p := pg_temp.pon('v1', 0, 1, 'b');
  perform app.fn_mesa_no_listo(p, 'liberar', p_visto => pg_temp.v(p));
  assert pg_temp.esta(p, 'ub') = 'cola' and pg_temp.ciclos('ub') = n and pg_temp.huella('ua') = h, 'A no cambió';
end $$;
rollback;
