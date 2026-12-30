-- Pruebas de 0593 (5 dic, noche).
-- 1. Capturar laboratorios cierra el pendiente que se recaba: la Hb posquirúrgica de un operado de
--    urgencia sin registro (sin fila en cirugias), con o sin el pendiente en la llamada; la toma
--    anterior a la salida de quirófano; lo que falta cuando el pendiente sigue abierto; tomar_tsh,
--    actualizar_labs y labs_prequirurgicos; el pendiente que ya cerró otra persona.
-- 2. Con un prioritario del jefe activo no se sale del censo por alta ni cambio de servicio (0602:
--    alta voluntaria y traslado sí salen; los prueba 602); defunción sí y lo limpia; retirar por error y anular también lo limpian y
--    «Devolver al censo» lo reabre; ningún egreso deja pendientes sin decidir; la banda no muestra
--    egresados.
-- 3. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora: las tomas son relativas a now() y nada cruza el corte del día.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.rechazo(consulta text) returns jsonb
language plpgsql as $$
declare v_estado text; v_msj text; v_hint text; v_det text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate, v_msj = message_text,
                            v_hint = pg_exception_hint, v_det = pg_exception_detail;
    return jsonb_build_object('estado', v_estado, 'mensaje', v_msj, 'hint', v_hint,
                              'detail', case when v_det like '{%' then v_det::jsonb end);
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso default 'urgencias')
returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => false,
    p_cirujano_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000593e1'::uuid end,
    -- 1242: opera el jefe, que no puede ser tratante: se elige a un médico de base.
    p_medico_tratante_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000593e2'::uuid end,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- El pendiente abierto de ese tipo (el que nació solo) o uno nuevo.
create or replace function pg_temp.pendiente(e uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select coalesce((select id from public.pendientes where estancia_id = e and tipo = t and estado = 'abierto'
                    order by nacio_en limit 1),
                  (app.fn_crear_pendiente(e, t)).id)
$$;
create or replace function pg_temp.estado(p uuid) returns text
language sql as $$ select estado::text from public.pendientes where id = p $$;
create or replace function pg_temp.abiertos(e uuid) returns bigint
language sql as $$ select count(*) from public.pendientes where estancia_id = e and estado = 'abierto' $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2). Unidad B: Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000593a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000593a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000593b1', '00000000-0000-0000-0000-0000000593a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000593b2', '00000000-0000-0000-0000-0000000593a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000593b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000593f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000593d' || n)::uuid, true from unnest(array[1, 2, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000593e1', '00000000-0000-0000-0000-0000000593a1',
   '00000000-0000-0000-0000-0000000593b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000593f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000593e2', '00000000-0000-0000-0000-0000000593a1', '00000000-0000-0000-0000-0000000593b1', 'medico_base', 'Base Prueba A'),
  ('00000000-0000-0000-0000-0000000593c1', '00000000-0000-0000-0000-0000000593a1', '00000000-0000-0000-0000-0000000593b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000593c2', '00000000-0000-0000-0000-0000000593a1', '00000000-0000-0000-0000-0000000593b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000593c9', '00000000-0000-0000-0000-0000000593a2', '00000000-0000-0000-0000-0000000593b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, case right(p.id::text, 1) when '2' then 'R2' else 'R1' end
  from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000593c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000593b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000593b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000593d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000593d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
  sig constant text := 'app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid, jsonb)';
begin
  assert has_function_privilege('authenticated', sig, 'EXECUTE');
  assert not has_function_privilege('anon', sig, 'EXECUTE');
  foreach f in array array[
    'app.tipos_que_cierra_la_bateria()', 'app.lab_pendiente_falta(public.estancias, public.pendientes)',
    'app.labs_abiertos(public.estancias, uuid)', 'app.lab_pendiente_respuesta(public.estancias, uuid, jsonb)',
    'app.texto_breve_pendiente(public.pendientes)', 'app.prioritarios_activos_de(public.estancias)',
    'app.cerrar_prioritarios_al_salir(public.estancias, text)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  -- La vieja firma de 8 argumentos ya no existe (la app manda el pendiente).
  assert to_regprocedure('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid)') is null;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000593d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000593c9');
select pg_temp.como('00000000-0000-0000-0000-0000000593d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000593c2');
select pg_temp.como('00000000-0000-0000-0000-0000000593d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000593c1');

-- ── 1. Laboratorios ────────────────────────────────────────────────────────────
do $$
declare r jsonb; p uuid; b public.baterias_laboratorio; clave uuid := gen_random_uuid();
begin
  -- a) Operado de urgencia sin registro (vía posquirúrgica, sin cirugía): la captura del piso SIN
  --    pendiente ya es posquirúrgica y cierra la Hb posquirúrgica (el caso de staging).
  perform pg_temp.guardar('q1', pg_temp.ingresar('Urgencia Uno', '5930000001', 'posquirurgico'));
  assert not exists (select from public.cirugias where estancia_id = pg_temp.k('q1'));
  p := pg_temp.pendiente(pg_temp.k('q1'), 'hb_posquirurgica');
  r := app.fn_capturar_bateria(pg_temp.k('q1'), now() - interval '20 minutes', gen_random_uuid(),
                               '{"hb": 10.1, "tp_seg": 12, "plaquetas": 200000, "glucosa": 100}');
  assert r ->> 'contexto' = 'posquirurgico', r::text;
  assert pg_temp.estado(p) = 'resuelto', 'la Hb cierra la Hb posquirúrgica sin cirugía registrada';
  assert r -> 'pendiente' = 'null'::jsonb and r -> 'labs_abiertos' = '[]'::jsonb, r::text;

  -- b) Con el pendiente en la llamada: cierra ESE pendiente y la toma queda posquirúrgica. (0640: la
  --    Hb posquirúrgica solo existe en un operado; aquí, el de urgencia sin registro.)
  perform pg_temp.guardar('q2', pg_temp.ingresar('Urgencia Dos', '5930000002', 'posquirurgico'));
  p := pg_temp.pendiente(pg_temp.k('q2'), 'hb_posquirurgica');
  r := app.fn_capturar_bateria(pg_temp.k('q2'), now() - interval '20 minutes', clave, '{"hb": 9.4}',
                               p_pendiente => p);
  assert r ->> 'contexto' = 'posquirurgico' and pg_temp.estado(p) = 'resuelto', r::text;
  assert (r #>> '{pendiente,cerrado}')::boolean and r #> '{pendiente,falta}' = '[]'::jsonb
     and r #> '{pendiente,ya}' = 'null'::jsonb, r::text;
  assert (select cierre_nota = 'Resultados capturados'
                 and cerrado_por = '00000000-0000-0000-0000-0000000593c1' from public.pendientes where id = p);
  -- Doble toque: lo mismo, sin batería nueva.
  r := app.fn_capturar_bateria(pg_temp.k('q2'), now() - interval '20 minutes', clave, '{"hb": 9.4}',
                               p_pendiente => p);
  assert (r ->> 'repetido')::boolean and (r #>> '{pendiente,cerrado}')::boolean, r::text;
  assert (select count(*) from public.baterias_laboratorio where estancia_id = pg_temp.k('q2')) = 1;

  -- c) Sin Hb no se cierra: la respuesta dice qué falta (la pantalla no dice «guardados» en verde).
  perform pg_temp.guardar('q3', pg_temp.ingresar('Urgencia Tres', '5930000003', 'posquirurgico'));
  p := pg_temp.guardar('q3hb', pg_temp.pendiente(pg_temp.k('q3'), 'hb_posquirurgica'));
  r := app.fn_capturar_bateria(pg_temp.k('q3'), now() - interval '20 minutes', gen_random_uuid(), '{"glucosa": 130}',
                               p_pendiente => p);
  assert pg_temp.estado(p) = 'abierto' and not (r #>> '{pendiente,cerrado}')::boolean
     and r #> '{pendiente,falta}' = '["Hb"]'::jsonb, r::text;

  -- d) Hora de toma anterior a la salida de quirófano registrada: la Hb es de esa cirugía.
  perform pg_temp.guardar('q4', pg_temp.ingresar('Urgencia Cuatro', '5930000004', 'posquirurgico'));
  p := pg_temp.pendiente(pg_temp.k('q4'), 'hb_posquirurgica');
end $$;
reset role;
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             entrada_quirofano, salida_quirofano)
select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada', now() - interval '3 hours',
       now() - interval '30 minutes'
  from public.estancias e where e.id = pg_temp.k('q4')
returning pg_temp.guardar('cx4', id);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000593d1');
do $$
declare r jsonb; p uuid;
begin
  p := pg_temp.pendiente(pg_temp.k('q4'), 'hb_posquirurgica');
  r := app.fn_capturar_bateria(pg_temp.k('q4'), now() - interval '50 minutes', gen_random_uuid(), '{"hb": 8.8}',
                               p_pendiente => p);
  assert r ->> 'contexto' = 'posquirurgico' and (r ->> 'cirugia_id')::uuid = pg_temp.k('cx4'), r::text;
  assert pg_temp.estado(p) = 'resuelto';

  -- e) Prequirúrgicos: se cierran con Hb, TP y plaquetas; con una parte, dice cuáles faltan.
  perform pg_temp.guardar('l1', pg_temp.ingresar('Labs Uno', '5930000005'));
  p := pg_temp.guardar('l1pre', pg_temp.pendiente(pg_temp.k('l1'), 'labs_prequirurgicos'));
  r := app.fn_capturar_bateria(pg_temp.k('l1'), now() - interval '20 minutes', gen_random_uuid(), '{"hb": 13}',
                               p_pendiente => p);
  assert pg_temp.estado(p) = 'abierto' and r #> '{pendiente,falta}' = '["TP", "plaquetas"]'::jsonb, r::text;
  r := app.fn_capturar_bateria(pg_temp.k('l1'), now() - interval '10 minutes', gen_random_uuid(),
                               '{"tp_seg": 12, "plaquetas": 250000}', p_pendiente => p);
  assert pg_temp.estado(p) = 'resuelto' and (r #>> '{pendiente,cerrado}')::boolean, r::text;

  -- f) Tomar TSH con la TSH; Actualizar laboratorios con cualquier valor; la TSH no cierra la Hb.
  p := pg_temp.pendiente(pg_temp.k('l1'), 'tomar_tsh');
  r := app.fn_capturar_bateria(pg_temp.k('l1'), now() - interval '5 minutes', gen_random_uuid(), '{"glucosa": 99}',
                               p_pendiente => p);
  assert pg_temp.estado(p) = 'abierto' and r #> '{pendiente,falta}' = '["TSH"]'::jsonb, r::text;
  r := app.fn_capturar_bateria(pg_temp.k('l1'), now() - interval '5 minutes', gen_random_uuid(), '{"tsh": 2.1}',
                               p_pendiente => p);
  assert pg_temp.estado(p) = 'resuelto', r::text;
  p := pg_temp.pendiente(pg_temp.k('l1'), 'actualizar_labs');
  r := app.fn_capturar_bateria(pg_temp.k('l1'), now() - interval '4 minutes', gen_random_uuid(), '{"glucosa": 105}',
                               p_pendiente => p);
  assert pg_temp.estado(p) = 'resuelto', r::text;

  -- g) Captura suelta: dice qué pendientes de laboratorio siguen abiertos y qué les falta.
  r := app.fn_capturar_bateria(pg_temp.k('q3'), now() - interval '15 minutes', gen_random_uuid(), '{"glucosa": 120}');
  assert r -> 'labs_abiertos' @> jsonb_build_array(jsonb_build_object('id', pg_temp.k('q3hb'), 'tipo', 'hb_posquirurgica',
                                                                      'falta', jsonb_build_array('Hb'))), r::text;

  -- h) Un pendiente que no es de laboratorio, o de otro paciente, no se acepta.
  r := pg_temp.rechazo(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}', p_pendiente => %L)$q$,
                              pg_temp.k('q3'), pg_temp.pendiente(pg_temp.k('q3'), 'curacion')));
  assert r ->> 'estado' = '22023', r::text;
  r := pg_temp.rechazo(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}', p_pendiente => %L)$q$,
                              pg_temp.k('q4'), pg_temp.k('q3hb')));
  assert r ->> 'estado' = 'P0002' and r ->> 'mensaje' = 'Pendiente no encontrado', r::text;
end $$;

-- i) Ya lo cerró otra persona: los valores se guardan y se dice quién.
select pg_temp.como('00000000-0000-0000-0000-0000000593d2');
select app.fn_decidir_pendiente(pg_temp.k('q3hb'), 'no_aplica', 'Ya no lo necesita') is not null;
select pg_temp.como('00000000-0000-0000-0000-0000000593d1');
do $$
declare r jsonb;
begin
  r := app.fn_capturar_bateria(pg_temp.k('q3'), now() - interval '5 minutes', gen_random_uuid(), '{"hb": 9.9}',
                               p_pendiente => pg_temp.k('q3hb'));
  assert (r #>> '{pendiente,cerrado}')::boolean and r #>> '{pendiente,ya,por}' like '%Res Dos%', r::text;
  assert (select count(*) from public.laboratorios where estancia_id = pg_temp.k('q3') and hb = 9.9) = 1;
end $$;

-- ── 2. Prioritarios al egreso ──────────────────────────────────────────────────
do $$
begin
  perform pg_temp.guardar('pa', pg_temp.ingresar('Prioritario A', '5930000010'));
  perform pg_temp.guardar('pa_ts', (app.fn_crear_pendiente(pg_temp.k('pa'), 'otro', 'Llamar a trabajo social')).id);
  perform pg_temp.guardar('pb', pg_temp.ingresar('Prioritario B', '5930000011'));
  perform pg_temp.guardar('pb_rx', (app.fn_crear_pendiente(pg_temp.k('pb'), 'rx_torax')).id);
  perform pg_temp.guardar('pb_cur', (app.fn_crear_pendiente(pg_temp.k('pb'), 'curacion')).id);
  perform pg_temp.guardar('pc', pg_temp.ingresar('Prioritario C', '5930000012'));
  perform pg_temp.guardar('pc_ecg', (app.fn_crear_pendiente(pg_temp.k('pc'), 'ecg')).id);
  perform pg_temp.guardar('pd', pg_temp.ingresar('Prioritario D', '5930000013'));
  perform pg_temp.guardar('pd_cur', (app.fn_crear_pendiente(pg_temp.k('pd'), 'curacion')).id);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000593f1');
do $$
begin
  perform pg_temp.guardar('pr_a', ((app.fn_prioridad_marcar(pg_temp.k('pa_ts'))) ->> 'prioridad_id')::uuid);
  perform pg_temp.guardar('pr_b', ((app.fn_prioridad_marcar(pg_temp.k('pb_rx'))) ->> 'prioridad_id')::uuid);
  perform pg_temp.guardar('pr_c', ((app.fn_prioridad_marcar(pg_temp.k('pc_ecg'))) ->> 'prioridad_id')::uuid);
  perform pg_temp.guardar('pr_d', ((app.fn_prioridad_marcar(pg_temp.k('pd_cur'))) ->> 'prioridad_id')::uuid);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000593d1');
do $$
declare r jsonb; c text;
begin
  perform app.fn_prioridad_tomar(pg_temp.k('pr_a'));
  perform app.fn_prioridad_tomar(pg_temp.k('pr_b'));
  perform app.fn_prioridad_no_se_pudo(pg_temp.k('pr_b'), 'paciente_no_disponible');

  -- a) Alta y cambio de servicio: rechazados aunque digan «ya no aplican»; nada se cierra (0602:
  --    alta voluntaria y traslado salen, ver 602_decisiones_del_piso.sql).
  foreach c in array array[
    format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_pendientes => 'no_aplican')$q$, pg_temp.k('pa')),
    format($q$select app.fn_egresar_cambio_servicio(%L, 'Medicina interna', p_pendientes => 'no_aplican')$q$, pg_temp.k('pa'))] loop
    r := pg_temp.rechazo(c);
    assert r ->> 'estado' = 'P0001' and r ->> 'hint' = 'prioritario_abierto', r::text;
    assert r ->> 'mensaje' like 'No puede salir del censo: el jefe marcó como prioritario «Llamar a trabajo social»%', r::text;
    assert r #>> '{detail,prioritarios,0,pendiente_id}' = pg_temp.k('pa_ts')::text, r::text;
  end loop;
  assert pg_temp.estado(pg_temp.k('pa_ts')) = 'abierto'
     and (select egreso_en from public.estancias where id = pg_temp.k('pa')) is null;
  assert exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                  where x ->> 'pendiente_id' = pg_temp.k('pa_ts')::text);

  -- b) Defunción: sin decidir los pendientes, tampoco (ningún egreso los deja abiertos).
  r := pg_temp.rechazo(format($q$select app.fn_egresar_censo(%L, 'defuncion')$q$, pg_temp.k('pb')));
  assert r ->> 'estado' = 'P0001' and r ->> 'hint' = 'pendientes_abiertos'
     and r ->> 'mensaje' like 'Todavía tiene pendientes abiertos: %Curación%', r::text;
  assert r -> 'detail' -> 'pendientes' @> jsonb_build_array(jsonb_build_object('pendiente_id', pg_temp.k('pb_cur'))), r::text;
  assert not (r -> 'detail' -> 'pendientes' @> jsonb_build_array(jsonb_build_object('pendiente_id', pg_temp.k('pb_rx')))),
    'el prioritario no se pregunta: la defunción lo limpia';
  -- Uno por uno incompleto: igual.
  r := pg_temp.rechazo(format($q$select app.fn_egresar_censo(%L, 'defuncion', p_pendientes => 'uno_por_uno', p_decisiones => '[]')$q$,
                              pg_temp.k('pb')));
  assert r ->> 'hint' = 'pendientes_abiertos', r::text;
  -- Con lo decidido, la defunción egresa y el prioritario deja de estar activo.
  r := app.fn_egresar_censo(pg_temp.k('pb'), 'defuncion', p_pendientes => 'uno_por_uno',
         p_decisiones => jsonb_build_array(jsonb_build_object('pendiente_id', pg_temp.k('pb_cur'), 'decision', 'no_aplica')));
  assert (r ->> 'egresado')::boolean and (r ->> 'pendientes_cerrados')::int >= 2, r::text;
  assert (select estado = 'cancelado' and cierre_decision = 'no_aplica'
                 and cierre_nota = 'Al egreso: ya no aplica (defunción)' from public.pendientes where id = pg_temp.k('pb_rx'));
  assert pg_temp.abiertos(pg_temp.k('pb')) = 0;
  assert not exists (select from public.pendiente_tomas where pendiente_id = pg_temp.k('pb_rx') and soltada_en is null),
    'la toma se suelta';
  assert not exists (select from public.prioridad_no_se_pudo where prioridad_id = pg_temp.k('pr_b') and atendido_en is null),
    'el «no se pudo» queda atendido';
  assert not exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                      where x ->> 'pendiente_id' = pg_temp.k('pb_rx')::text);

  -- c) Anular el ingreso (sus primeros minutos): limpia el prioritario.
  r := app.fn_anular_ingreso(pg_temp.k('pd'), 'Ingreso duplicado de prueba');
  assert (select estado = 'cancelado' and cierre_nota = 'Ingreso anulado' from public.pendientes where id = pg_temp.k('pd_cur'));
end $$;

-- d) El jefe: «del día» dice que falleció; retirar por error limpia y «Devolver al censo» reabre.
select pg_temp.como('00000000-0000-0000-0000-0000000593f1');
do $$
declare r jsonb; e public.estancias;
begin
  r := app.prioritarios_del_jefe();
  assert exists (select from jsonb_array_elements(r -> 'del_dia') x
                  where x ->> 'pendiente_id' = pg_temp.k('pb_rx')::text and x ->> 'egreso_tipo' = 'defuncion'
                    and (x ->> 'egreso')::boolean and x ->> 'estado' = 'cancelado'), r -> 'del_dia';
  e := app.fn_retirar_por_error(pg_temp.k('pc'), 'Paciente de otro servicio');
  assert e.egreso_tipo = 'registro_invalido' and pg_temp.abiertos(pg_temp.k('pc')) = 0;
  assert (select cierre_nota = 'Registro retirado por error' from public.pendientes where id = pg_temp.k('pc_ecg'));
  assert not exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                      where x ->> 'pendiente_id' = pg_temp.k('pc_ecg')::text);
  perform app.fn_restituir_estancia(pg_temp.k('pc'), 'Sí era nuestro');
  -- Lo reabre en cadena (fila nueva) y la prioridad la sigue.
  perform pg_temp.guardar('pc_ecg2', (select id from public.pendientes where anterior_id = pg_temp.k('pc_ecg')
                                        and estado = 'abierto'));
  assert pg_temp.k('pc_ecg2') is not null, 'devolver al censo reabre lo que canceló el retiro';
  assert exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                  where x ->> 'pendiente_id' = pg_temp.k('pc_ecg2')::text), 'y el prioritario vuelve';
  -- Quitar la prioridad destraba el alta.
  perform app.fn_prioridad_retirar(pg_temp.k('pr_a'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000593d1');
do $$
declare r jsonb;
begin
  r := app.fn_egresar_censo(pg_temp.k('pa'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean and pg_temp.abiertos(pg_temp.k('pa')) = 0, r::text;
end $$;

-- e) La banda no muestra egresados aunque su prioridad siga viva (datos de antes de 0593).
reset role;
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, estado, origen)
select e.unidad_id, e.servicio_id, e.id, 'otro', 'Pendiente huérfano', 'abierto', 'manual'
  from public.estancias e where e.id = pg_temp.k('pa')
returning pg_temp.guardar('pa_viejo', id);
insert into public.pendiente_prioridades (unidad_id, servicio_id, estancia_id, pendiente_id, marcada_por)
select p.unidad_id, p.servicio_id, p.estancia_id, p.id, '00000000-0000-0000-0000-0000000593e1'
  from public.pendientes p where p.id = pg_temp.k('pa_viejo');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000593f1');
do $$
begin
  assert not exists (select from jsonb_array_elements(app.prioritarios_del_jefe() -> 'activos') x
                      where x ->> 'pendiente_id' = pg_temp.k('pa_viejo')::text), 'egresado: fuera de la banda';
end $$;

-- ── 3. La vecina no ve ni toca nada ────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000593d9');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}', p_pendiente => %L)$q$,
                              pg_temp.k('q3'), pg_temp.k('q3hb')));
  assert r ->> 'estado' = 'P0002', r::text;
  r := pg_temp.rechazo(format($q$select app.fn_egresar_censo(%L, 'defuncion', p_pendientes => 'no_aplican')$q$, pg_temp.k('pc')));
  assert r ->> 'estado' = 'P0002' and r ->> 'mensaje' not like '%ECG%' and r ->> 'mensaje' not like '%Electro%', r::text;
  assert jsonb_array_length(app.prioritarios() -> 'activos') = 0;
  assert not exists (select from public.pendientes where servicio_id = '00000000-0000-0000-0000-0000000593b1');
end $$;
reset role;
do $$
begin
  assert pg_temp.estado(pg_temp.k('pc_ecg2')) = 'abierto', 'la vecina no cerró nada';
  assert (select egreso_en from public.estancias where id = pg_temp.k('pc')) is null;
end $$;

rollback;
