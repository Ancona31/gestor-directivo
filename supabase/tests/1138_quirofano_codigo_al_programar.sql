-- Pruebas de 1138 (Quirófano: el código se pide al programar a un paciente de Piso).
-- Dos unidades: A (a1): Ortopedia A (b1); B (a2): Ortopedia B (b2), la vecina.
-- 0. Forma: la firma nueva (sin unidad ni servicio), security definer, permisos.
-- 1. Programar desde la cola sin código de la operación: rechazado y no se crea nada. Código que
--    no existe, que no es una cirugía (terapéutico, título, 81.98), complemento vacío:
--    rechazado; igual al nombre oficial, se acepta (1408).
-- 2. Con código y complemento: crea la cirugía con los dos; el diagnóstico de la estancia (que ya
--    trae código) no se vuelve a pedir y lo que llegue de más se ignora.
-- 3. Estancia sin código de diagnóstico (de antes): pide CIE-10 + complemento.
-- 4. Ya trae código (la que volvió a la cola con su código): no exige nada. La que volvió a la cola
--    SIN código: se completa la misma cirugía, sin crear otra.
-- 5. Lo ya programado sin código: se lista, se mueve sin bloqueo y se completa (jefe o suplente).
-- 6. La vecina no ve ni toca nada de A con ids reales; el residente no completa.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad y son futuras.
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

-- 1408: lo que ahora sí se acepta, sin dejarlo guardado: 'sirve' o el error.
create or replace function pg_temp.sirve(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
    raise exception 'sirve' using errcode = 'ZZ999';
  exception when others then
    return case when sqlstate = 'ZZ999' then 'sirve' else sqlstate || ': ' || sqlerrm end;
  end;
end $$;
create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001138' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Ingreso con diagnóstico CIE-10 y su complemento, y lo que necesita (texto de Piso).
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura de cadera derecha Garden IV', p_tratamiento_requerido => 'Hemiartroplastia de cadera', p_lado => 'derecho',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
-- Protocolo completo y apto (como 900).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto',
    (select d.hoy from dias d where pg_temp.u(d.unidad) = (select e.unidad_id from public.estancias e where e.id = est)),
    null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.cirugias_de(estancia uuid) returns integer
language sql security definer as $$ select count(*)::integer from public.cirugias where estancia_id = estancia $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.en_cola(estancia uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = estancia
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A: jefe e1 (cuenta f1), suplente c4 (cuenta f4), residente c6 (equipo d6). B: jefe e2 (cuenta
-- f2), residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '11380004');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), pg_temp.hoy('a1') - 2, pg_temp.hoy('a1') + 60);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid, text, text, text, text)';
begin
  -- Una sola fn_programar (sin sobrecarga que haga ambiguas las llamadas de siempre).
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname = 'fn_programar') = 1;
  assert (select pronargdefaults from pg_proc where oid = f) = 9;
  foreach f in array array[f, 'app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid)'::regprocedure,
                           'app.cirugias_sin_codigo()'::regprocedure] loop
    assert (select prosecdef from pg_proc where oid = f), f::text;
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f::text;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f::text;
    assert not exists (select from pg_proc p where p.oid = f
                          and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio'))), f::text;
  end loop;
  foreach f in array array['app.cie9_quirurgico(text)'::regprocedure, 'app.operacion_capturada(text, text)',
                           'app.diagnostico_capturado(text, text)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f::text;
  end loop;
  -- La regla de cirugía (la del buscador de Quirófano).
  assert app.cie9_quirurgico('81.54') and app.cie9_quirurgico('79.35') and app.cie9_quirurgico('77.40');
  assert not app.cie9_quirurgico('93.11') and not app.cie9_quirurgico('79') and not app.cie9_quirurgico('81.98')
         and not app.cie9_quirurgico('81.5Z') and not app.cie9_quirurgico(null);
end $$;

-- ── Hospital: A y B estrenan su quirófano con su sala fija; pacientes de Piso listos ─────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));

  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1138000011'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1138000029'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '1138000037'));
  perform pg_temp.guardar('p4', pg_temp.ingresar('Cuatro', '1138000045'));
  perform pg_temp.guardar('p5', pg_temp.ingresar('Cinco', '1138000052'));
  perform pg_temp.guardar('p6', pg_temp.ingresar('Seis', '1138000060'));
  perform pg_temp.completar(x) from unnest(array[pg_temp.k('p1'), pg_temp.k('p2'), pg_temp.k('p3'),
                                                 pg_temp.k('p4'), pg_temp.k('p5'), pg_temp.k('p6')]) x;
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('pb', pg_temp.ingresar('Vecino', '1138000078'));
  perform pg_temp.completar(pg_temp.k('pb'));
end $$;
reset role;
-- De antes: P3 sin código de diagnóstico; P4 de vuelta en la cola SIN código; P5 de vuelta en la
-- cola CON su código (como las deja fn_desprogramar).
update public.estancias set diagnostico_cie10 = null where id = pg_temp.k('p3');
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_cie10,
                             diagnostico_texto, procedimiento_planeado_texto)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola', e.diagnostico_cie10,
         e.diagnostico_texto, 'Hemiartroplastia de cadera'
    from public.estancias e where e.id = pg_temp.k('p4');
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_cie10,
                             diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola', e.diagnostico_cie10,
         e.diagnostico_texto, '81.52', 'Hemiartroplastia bipolar cadera derecha'
    from public.estancias e where e.id = pg_temp.k('p5');
do $$
begin
  perform app.recalcular_estado(x) from unnest(array[pg_temp.k('p1'), pg_temp.k('p2'), pg_temp.k('p3'),
                                                     pg_temp.k('p4'), pg_temp.k('p5'), pg_temp.k('p6'),
                                                     pg_temp.k('pb')]) x;
  assert (select bool_and(e.estado = 'listo_para_programar') from public.estancias e
           where e.id in (pg_temp.k('p1'), pg_temp.k('p2'), pg_temp.k('p3'), pg_temp.k('p4'), pg_temp.k('p5'),
                          pg_temp.k('p6'), pg_temp.k('pb')));
end $$;

-- ── 1–4. Programar desde la cola ──────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 3;
  r jsonb;
  c public.cirugias;
  x jsonb;
  q text := $q$select app.fn_programar(null, %L, %L, %L, 60, p_procedimiento_cie9 => %L, p_procedimiento_texto => %L)$q$;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- La cola dice qué falta: sin código de operación (P1), sin código de diagnóstico (P3).
  x := pg_temp.en_cola(pg_temp.k('p1'));
  assert x ->> 'procedimiento_cie9' = '' and x ->> 'procedimiento' = 'Hemiartroplastia de cadera'
         and x ->> 'diagnostico_cie10' = 'S72.0', x::text;
  assert pg_temp.en_cola(pg_temp.k('p3')) ->> 'diagnostico_cie10' = '';
  assert pg_temp.en_cola(pg_temp.k('p5')) ->> 'procedimiento_cie9' = '81.52';

  -- 1. Sin código: rechazado, sin cirugía nueva y el paciente sigue en la cola.
  assert pg_temp.error_de(format($q$select app.fn_programar(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) like '22023: Falta la operación%';
  assert pg_temp.cirugias_de(pg_temp.k('p1')) = 0;
  assert pg_temp.en_cola(pg_temp.k('p1')) is not null;
  -- Código que no existe, que no es cirugía (terapéutico, título, diagnóstico pese a Q).
  assert pg_temp.error_de(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '81.5Z', 'Algo'))
    like '22023: Falta la operación: búscala y elígela del catálogo%';
  assert pg_temp.error_de(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '93.11', 'Rehabilitación'))
    like '22023: El código 93.11 no es una cirugía%';
  assert pg_temp.error_de(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '79', 'Reducción'))
    like '22023:%no es una cirugía%';
  assert pg_temp.error_de(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '81.98', 'Revisión'))
    like '22023:%no es una cirugía%';
  -- Complemento vacío, rechazado; igual al nombre oficial, se acepta (1408).
  assert pg_temp.error_de(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '81.52', '  '))
    like '22023: Falta el complemento de la operación%';
  assert pg_temp.sirve(format(q, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), '81.52',
                              'SUSTITUCION parcial de cadera')) = 'sirve';
  assert pg_temp.cirugias_de(pg_temp.k('p1')) = 0;

  -- 2. Con código y complemento: la cirugía con los dos; el diagnóstico es el de la estancia (lo
  --    que llega de más se ignora).
  r := app.fn_programar(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 60,
                        p_procedimiento_cie9 => '8152', p_procedimiento_texto => '  Hemiartroplastia   bipolar derecha ',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'No se usa');
  assert r ->> 'estado' = 'programada', r::text;
  c := pg_temp.cx((r ->> 'cirugia_id')::uuid);
  assert c.procedimiento_planeado_cie9 = '81.52' and c.procedimiento_planeado_texto = 'Hemiartroplastia bipolar derecha',
         to_jsonb(c)::text;
  assert c.diagnostico_cie10 = 'S72.0' and c.diagnostico_texto = 'Fractura de cadera derecha Garden IV', to_jsonb(c)::text;
  assert c.origen = 'piso' and c.estancia_id = pg_temp.k('p1');
  -- El tablero lo pinta con su código y su complemento.
  x := (select y from jsonb_array_elements(app.tablero_servicio(d, d) -> 'cirugias') y
         where (y ->> 'cirugia_id')::uuid = c.id);
  assert x ->> 'procedimiento_cie9' = '81.52' and x ->> 'procedimiento' = 'Hemiartroplastia bipolar derecha', x::text;
  -- La estancia de Piso no se toca: su texto de Piso sigue igual.
  assert (select e.tratamiento_requerido from public.estancias e where e.id = pg_temp.k('p1')) = 'Hemiartroplastia de cadera';

  -- 3. Sin código de diagnóstico: lo pide; con CIE-10 y complemento, crea con los dos.
  assert pg_temp.error_de(format(q, pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 600), '81.52', 'Bipolar derecha'))
    like '22023: Falta el diagnóstico%';
  assert pg_temp.sirve(format(
           $q$select app.fn_programar(null, %L, %L, %L, 60, p_procedimiento_cie9 => '81.52',
                p_procedimiento_texto => 'Bipolar derecha', p_diagnostico_cie10 => 'S72.0',
                p_diagnostico_texto => 'Fractura del cuello del fémur')$q$,
           pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 600))) = 'sirve';
  assert pg_temp.error_de(format(
           $q$select app.fn_programar(null, %L, %L, %L, 60, p_procedimiento_cie9 => '81.52',
                p_procedimiento_texto => 'Bipolar derecha', p_diagnostico_cie10 => 'Z99.99',
                p_diagnostico_texto => 'Algo')$q$,
           pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 600)))
    like '22023: Falta el diagnóstico: búscalo y elígelo%';
  r := app.fn_programar(null, pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', d, 600), 60,
                        p_procedimiento_cie9 => '81.52', p_procedimiento_texto => 'Bipolar derecha',
                        p_diagnostico_cie10 => 's720', p_diagnostico_texto => 'Fractura subcapital derecha');
  c := pg_temp.cx((r ->> 'cirugia_id')::uuid);
  assert c.diagnostico_cie10 = 'S72.0' and c.diagnostico_texto = 'Fractura subcapital derecha', to_jsonb(c)::text;
  assert c.procedimiento_planeado_cie9 = '81.52';
  assert (select e.diagnostico_cie10 from public.estancias e where e.id = pg_temp.k('p3')) is null,
         'la estancia de Piso no se toca';

  -- 4. Ya trae código (de vuelta en la cola con su código): no exige nada.
  r := app.fn_programar(null, pg_temp.k('p5'), pg_temp.k('s1'), pg_temp.t('a1', d, 720), 60);
  c := pg_temp.cx((r ->> 'cirugia_id')::uuid);
  assert c.procedimiento_planeado_cie9 = '81.52' and pg_temp.cirugias_de(pg_temp.k('p5')) = 1, to_jsonb(c)::text;
  --    De vuelta en la cola SIN código: lo pide y completa la MISMA cirugía.
  assert pg_temp.error_de(format($q$select app.fn_programar(null, %L, %L, %L, 60)$q$,
           pg_temp.k('p4'), pg_temp.k('s1'), pg_temp.t('a1', d, 840))) like '22023: Falta la operación%';
  r := app.fn_programar(null, pg_temp.k('p4'), pg_temp.k('s1'), pg_temp.t('a1', d, 840), 60,
                        p_procedimiento_cie9 => '79.35', p_procedimiento_texto => 'Clavo cefalomedular derecho');
  c := pg_temp.cx((r ->> 'cirugia_id')::uuid);
  assert pg_temp.cirugias_de(pg_temp.k('p4')) = 1 and c.procedimiento_planeado_cie9 = '79.35'
         and c.procedimiento_planeado_texto = 'Clavo cefalomedular derecho', to_jsonb(c)::text;
end $$;

-- ── 5. Lo ya programado sin código ─────────────────────────────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') + 4;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_programar(null, pg_temp.k('p6'), pg_temp.k('s1'), pg_temp.t('a1', d, 480), 60,
                        p_procedimiento_cie9 => '81.52', p_procedimiento_texto => 'Bipolar izquierda');
  perform pg_temp.guardar('cx6', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr6', (r ->> 'programacion_id')::uuid);
end $$;
reset role;
-- Como quedaron las de antes de 1138: sin código (el texto de Piso).
update public.cirugias set procedimiento_planeado_cie9 = null, procedimiento_planeado_texto = 'Hemiartroplastia de cadera'
 where id = pg_temp.k('cx6');
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 4;
  l jsonb;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  l := app.cirugias_sin_codigo();
  assert jsonb_array_length(l) = 1 and (l -> 0 ->> 'cirugia_id')::uuid = pg_temp.k('cx6'), l::text;
  assert l -> 0 ->> 'procedimiento' = 'Hemiartroplastia de cadera' and l -> 0 ->> 'procedimiento_cie9' = ''
         and l -> 0 ->> 'fecha' = d::text and l -> 0 ->> 'paciente' = 'Paciente Seis', l::text;
  -- Moverla no se bloquea por esto.
  r := app.fn_mover_programacion(pg_temp.k('pr6'), pg_temp.k('s1'), pg_temp.t('a1', d, 600));
  assert r ->> 'lote' is not null, r::text;
  -- Completar: sin código, rechazado; con los dos, queda (el complemento puede ser el nombre oficial, 1408).
  assert pg_temp.error_de(format($q$select app.fn_completar_codigo(%L)$q$, pg_temp.k('cx6')))
    like '22023: Falta la operación%';
  assert pg_temp.sirve(format($q$select app.fn_completar_codigo(%L, '81.52', 'Sustitución parcial de cadera')$q$,
           pg_temp.k('cx6'))) = 'sirve';
  -- El residente no completa (aunque sea de su servicio).
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format($q$select app.fn_completar_codigo(%L, '81.52', 'Bipolar izquierda')$q$,
           pg_temp.k('cx6'))) like '42501:%';
  -- La vecina: no la ve ni la toca.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert jsonb_array_length(app.cirugias_sin_codigo()) = 0;
  assert pg_temp.error_de(format($q$select app.fn_completar_codigo(%L, '81.52', 'Bipolar izquierda')$q$,
           pg_temp.k('cx6'))) like 'P0002:%';
  assert pg_temp.error_de(format(
           $q$select app.fn_programar(null, %L, %L, %L, 60, p_procedimiento_cie9 => '81.52',
                p_procedimiento_texto => 'Bipolar derecha')$q$,
           pg_temp.k('p2'), pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2') + 3, 480))) like 'P0002:%';
  -- El suplente de A sí la completa; la segunda vez no cambia nada.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  r := app.fn_completar_codigo(pg_temp.k('cx6'), '81.52', 'Bipolar izquierda cementada');
  assert (r ->> 'cambio')::boolean, r::text;
  assert (pg_temp.cx(pg_temp.k('cx6'))).procedimiento_planeado_cie9 = '81.52'
         and (pg_temp.cx(pg_temp.k('cx6'))).procedimiento_planeado_texto = 'Bipolar izquierda cementada';
  assert not (app.fn_completar_codigo(pg_temp.k('cx6'), '79.35', 'Otra') ->> 'cambio')::boolean;
  assert (pg_temp.cx(pg_temp.k('cx6'))).procedimiento_planeado_cie9 = '81.52';
  assert jsonb_array_length(app.cirugias_sin_codigo()) = 0;

  -- B programa lo suyo con su código, sin ver a A.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.en_cola(pg_temp.k('p2')) is null;
  r := app.fn_programar(null, pg_temp.k('pb'), pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2') + 3, 480), 60,
                        p_procedimiento_cie9 => '81.52', p_procedimiento_texto => 'Bipolar derecha');
  assert r ->> 'estado' = 'programada', r::text;
  assert (pg_temp.cx((r ->> 'cirugia_id')::uuid)).servicio_id = pg_temp.u('b2');
end $$;
reset role;
do $$
begin
  -- Nada de A cambió por B: P2 sigue sin cirugía.
  assert pg_temp.cirugias_de(pg_temp.k('p2')) = 0;
end $$;

rollback;
