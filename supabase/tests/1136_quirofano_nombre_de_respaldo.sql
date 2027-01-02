-- Pruebas de 1136 (Quirófano: el nombre es SIEMPRE el oficial; decisión de Ángel, 18-dic-2026).
-- Sin complemento, lo que se muestra junto al código es el nombre OFICIAL CIE-9-MC, en TODAS las
-- lecturas de Quirófano; la lista de procedimientos del servicio solo sirve para encontrar el código
-- y su nombre no aparece nunca. Dos unidades: A (Ortopedia A, la que se prueba) y B (Ortopedia B, la
-- vecina, en otra zona horaria).
-- Tres cirugías de A con el código 79.32: «cat» (sin complemento, elegida de la lista de A), «ofi»
-- (sin complemento ni lista) y «com» (con complemento y elegida de la lista). Y una urgencia sin
-- complemento con el id de la lista.
-- 0. Forma: la regla única es interna; el envoltorio de 1136 anterior ya no existe; «Mis
--    solicitudes» devuelve los códigos y conserva permisos; ninguna lectura recreada mira la lista
--    del servicio ni la auxiliar de Piso.
-- 1. Lecturas de la sesión del servicio: mis_solicitudes, cola_externa, solicitudes_del_servicio,
--    tablero_servicio (quirofano_cirugia_vista), cierre_de_cirugia, cola_suspendidas,
--    sin_cierre_registrado, urgencia_json (urgencias de la guardia), cola_piso y
--    cirugia_ligable_json.
-- 2. Lecturas sin la sesión del dueño (colegiada, enlace público): colegiada_cirugia_vista,
--    colegiada_cirugia_json, panel_colegiada y colegiada_acta_datos: también el oficial.
-- 3. Normalización: una cirugía con id de la lista y sin código recibe el código de la entrada
--    (disparador); con una entrada sin código, se queda sin; un código puesto no se cambia.
-- 4. La vecina no ve nada de A.
-- 5. El complemento es obligatorio al capturar (externa, urgencia, cierre «no fue la planeada»,
--    formulario corto de la colegiada); lo que no captura no lo pide; el nombre común de la lista
--    y el oficial (1408) son complementos válidos; las comunes de nombre oficial.
-- Sin depender de la hora: se programa a una semana (día de la unidad) y lo demás es relativo a now().
begin;
-- Desde la 1463 no se llaman con sesión: aquí se comprueban por dentro, con la sesión de quien mira.
create function pg_temp.panel(p uuid) returns jsonb language sql security definer as $$ select app.panel_colegiada(p) $$;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001136' || n)::uuid $$;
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
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create temp table ids (k text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from ids where k = n $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.cat9(c text) returns text
language sql stable security definer as $$ select descripcion from public.cat_cie9 where codigo = c $$;
create or replace function pg_temp.ligable(cirugia uuid) returns jsonb
language sql security definer as $$ select app.cirugia_ligable_json(c) from public.cirugias c where c.id = cirugia $$;
create or replace function pg_temp.cat10(c text) returns text
language sql stable security definer as $$ select descripcion from public.cat_diagnosticos where cie10 = c $$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.prog_de(cirugia uuid) returns public.programaciones_quirofano
language sql security definer as $$
  select * from public.programaciones_quirofano p where p.cirugia_id = cirugia and p.liberada_en is null
$$;
-- Una cirugía «de antes», sin complemento de la operación (desde 1136 no se captura así).
create or replace function pg_temp.vaciar_op(cirugia uuid) returns void
language sql security definer as $$
  update public.cirugias set procedimiento_planeado_texto = null where id = cirugia
$$;
-- Una solicitud de consulta externa completa y vigente, con la carga de la operación dada.
create or replace function pg_temp.externa_con(nss text, dx_texto text, op_texto text, op_id uuid) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Respaldo ' || nss, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', dx_texto,
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', op_texto, 'procedimiento_id', op_id,
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
-- Con op_texto vacío: se captura con complemento y luego se vacía (dato de antes).
create or replace function pg_temp.externa(nss text, op_texto text, op_id uuid) returns uuid
language plpgsql as $$
declare s uuid;
begin
  s := pg_temp.externa_con(nss, 'Fractura de radio de prueba', coalesce(nullif(op_texto, ''), 'Provisional 1136'), op_id);
  if op_texto = '' then
    perform pg_temp.vaciar_op(pg_temp.cirugia_de(s));
  end if;
  return s;
end $$;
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
  execute consulta;
  return null;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1); médico de base c5 (equipo d5).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2); médico de base c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1136', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1136', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d5', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91136005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '91136008');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
-- La lista de procedimientos de A: «ee» con el código 79.32 (su nombre común no es el oficial) y
-- «e0» sin código CIE-9.
insert into public.cat_procedimientos (id, unidad_id, servicio_id, nombre, cie9mc, region_anatomica, complejidad)
values (pg_temp.u('ee'), pg_temp.u('a1'), pg_temp.u('b1'), 'RAFI de radio ficticia 1136', '79.32', 'antebrazo', 'mayor'),
       (pg_temp.u('e0'), pg_temp.u('a1'), pg_temp.u('b1'), 'Sin código ficticia 1136', null, 'otro', 'menor');
grant select on dias to authenticated;
grant select, insert, update on ids to authenticated;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  -- La regla única es interna: solo la llaman las lecturas security definer (como su dueño).
  foreach f in array array['anon', 'authenticated', 'service_role'] loop
    assert not has_function_privilege(f, 'app.quirofano_nombre_cie9(text, text)', 'EXECUTE'), f;
    assert not has_function_privilege(f, 'app.codigo_desde_la_lista()', 'EXECUTE'), f;
  end loop;
  assert to_regprocedure('app.quirofano_procedimiento_de(uuid, text, uuid, text)') is null;
  -- La regla en sí: el complemento; si no, el oficial por código. Ni la lista ni la sesión.
  assert app.quirofano_nombre_cie9(' Complemento ', '79.32') = 'Complemento';
  assert app.quirofano_nombre_cie9('', '79.32') = pg_temp.cat9('79.32');
  assert app.quirofano_nombre_cie9(null, null) is null;
  -- Las de Piso no cambiaron de permisos.
  assert has_function_privilege('authenticated', 'app.procedimiento_de_cirugia(text, uuid, text)', 'EXECUTE');
  -- «Mis solicitudes»: ahora con los códigos; los mismos permisos.
  assert pg_get_function_result('app.mis_solicitudes()'::regprocedure) like '%diagnostico_cie10 text%procedimiento_cie9 text%';
  assert has_function_privilege('authenticated', 'app.mis_solicitudes()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.mis_solicitudes()', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.mis_solicitudes()'::regprocedure);
  -- Ninguna lectura recreada mira la lista del servicio ni la auxiliar de Piso: todas pasan por la
  -- regla común.
  foreach f in array array['app.cola_externa()', 'app.mis_solicitudes()', 'app.urgencia_json(cirugia_urgencias)',
                           'app.cierre_de_cirugia(uuid)', 'app.sin_cierre_registrado()',
                           -- 1455: el cuerpo de app.cola_suspendidas vive aquí.
                           'app.suspendidas_de(uuid, uuid, uuid[])',
                           -- 1298: el cuerpo de app.solicitudes_del_servicio vive aquí. 1579: y el de app.cola_piso, en app.cola_piso_de.
                           'app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', 'app.cola_piso_de(uuid[])',
                           'app.quirofano_cirugia_vista(programaciones_quirofano, uuid)',
                           'app.colegiada_cirugia_vista(programaciones_quirofano, boolean, uuid, uuid, uuid)',
                           'app.panel_colegiada(uuid)', 'app.colegiada_acta_datos(uuid)',
                           'app.cirugia_ligable_json(cirugias)'] loop
    assert pg_get_functiondef(f::regprocedure) not like '%cat_procedimientos%', f;
    assert pg_get_functiondef(f::regprocedure) not like '%procedimiento_de_cirugia%', f;
    assert pg_get_functiondef(f::regprocedure) like '%quirofano_nombre_cie9%', f;
  end loop;
end $$;

-- ── Siembra con las funciones de la app ────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  -- El jefe estrena el quirófano con una sala fija del servicio.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  insert into ids values ('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  -- El médico de base manda tres solicitudes.
  perform pg_temp.como(pg_temp.u('d5'));
  insert into ids values ('cat', pg_temp.externa('4316211361', '', pg_temp.u('ee'))),
                         ('ofi', pg_temp.externa('4316211362', '', null)),
                         ('com', pg_temp.externa('4316211363', 'RAFI con placa volar 2.4', pg_temp.u('ee')));
  insert into ids select 'cx_' || k, pg_temp.cirugia_de(id) from ids where k in ('cat', 'ofi', 'com');
end $$;

-- ── 1. Lecturas de la sesión del servicio ──────────────────────────────────────────────────────
do $$
declare
  r record;
  esperado text;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  for r in select * from app.mis_solicitudes() m where m.solicitud_id in (select id from ids) loop
    esperado := case r.solicitud_id when pg_temp.k('cat') then pg_temp.cat9('79.32')
                                    when pg_temp.k('ofi') then pg_temp.cat9('79.32')
                                    else 'RAFI con placa volar 2.4' end;
    assert r.procedimiento = esperado, row('mis_solicitudes', r.procedimiento, esperado)::text;
    assert r.procedimiento_cie9 = '79.32' and r.diagnostico_cie10 = 'S52.3', row(r.procedimiento_cie9, r.diagnostico_cie10)::text;
  end loop;
  assert (select count(*) from app.mis_solicitudes() m where m.solicitud_id in (select id from ids)) = 3;

  perform pg_temp.cuenta(pg_temp.u('f1'));
  for r in select * from app.cola_externa() c where c.solicitud_id in (select id from ids) loop
    esperado := case r.solicitud_id when pg_temp.k('cat') then pg_temp.cat9('79.32')
                                    when pg_temp.k('ofi') then pg_temp.cat9('79.32')
                                    else 'RAFI con placa volar 2.4' end;
    assert r.procedimiento = esperado, row('cola_externa', r.procedimiento, esperado)::text;
  end loop;
  -- El concentrado: el complemento aparte y, como nombre del catálogo, el oficial.
  for r in select * from app.solicitudes_del_servicio() x where x.solicitud_id in (select id from ids) loop
    assert r.procedimiento_catalogo = pg_temp.cat9('79.32'), row('solicitudes_del_servicio', r.procedimiento_catalogo)::text;
    assert r.procedimiento = case when r.solicitud_id = pg_temp.k('com') then 'RAFI con placa volar 2.4' else '' end;
  end loop;
end $$;

-- Se programan a una semana (día de la unidad) y se leen en el tablero y en el cierre.
do $$
declare
  h date := pg_temp.hoy('a1') + 7;
  t jsonb;
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('cx_cat'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 480), 90);
  perform pg_temp.programar_por_hora(pg_temp.k('cx_ofi'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 600), 90);
  perform pg_temp.programar_por_hora(pg_temp.k('cx_com'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 720), 90);
  t := app.tablero_servicio(h, h);
  for c in select x from jsonb_array_elements(t -> 'cirugias') x
            where (x ->> 'cirugia_id')::uuid in (pg_temp.k('cx_cat'), pg_temp.k('cx_ofi'), pg_temp.k('cx_com')) loop
    assert c ->> 'procedimiento' = case (c ->> 'cirugia_id')::uuid
                                     when pg_temp.k('cx_com') then 'RAFI con placa volar 2.4'
                                     else pg_temp.cat9('79.32') end, c::text;
    assert c ->> 'procedimiento_catalogo' = pg_temp.cat9('79.32'), c::text;
    assert c::text not like '%ficticia 1136%', c::text;
  end loop;
  assert (select count(*) from jsonb_array_elements(t -> 'cirugias') x
           where (x ->> 'cirugia_id')::uuid in (pg_temp.k('cx_cat'), pg_temp.k('cx_ofi'), pg_temp.k('cx_com'))) = 3, t::text;
  assert app.cierre_de_cirugia(pg_temp.k('cx_cat')) ->> 'procedimiento' = pg_temp.cat9('79.32');
  assert app.cierre_de_cirugia(pg_temp.k('cx_ofi')) ->> 'procedimiento' = pg_temp.cat9('79.32');
  assert app.cierre_de_cirugia(pg_temp.k('cx_com')) ->> 'procedimiento' = 'RAFI con placa volar 2.4';
  -- Se suspende «cat»: la cola de suspendidas dice el oficial.
  perform app.fn_suspender(pg_temp.k('cx_cat'), 'suspendida', 'falta_insumos');
  c := (select x from jsonb_array_elements(app.cola_suspendidas()) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('cx_cat'));
  assert c ->> 'procedimiento' = pg_temp.cat9('79.32'), c::text;
end $$;
reset role;

-- Urgencia sin complemento con el id de la lista del servicio (aquí se fija como superusuario) y
-- vencida sin cierre.
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  insert into ids values ('urg', app.fn_solicitar_urgencia(
    '{"nombre": "Paciente Urgencia Respaldo", "edad": "30", "sexo": "M"}'::jsonb,
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio de prueba',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'Provisional 1136',
                       'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c5'),
                       'entrada_en', now() - interval '10 hours'),
    gen_random_uuid()));
end $$;
reset role;
update public.cirugias set procedimiento_planeado_id = pg_temp.u('ee'), procedimiento_planeado_texto = null
 where id = pg_temp.k('urg');
set local role authenticated;
do $$
declare
  j jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  j := (select x from app.urgencias_de_la_guardia() g,
                      jsonb_array_elements((g -> 'urgencias') || (g -> 'sin_cerrar')) x
         where (x ->> 'cirugia_id')::uuid = pg_temp.k('urg'));
  assert j #>> '{procedimiento,texto}' = pg_temp.cat9('79.32')
         and j #>> '{procedimiento,catalogo}' = pg_temp.cat9('79.32')
         and j #> '{procedimiento,complemento}' = 'null', j::text;
  j := (select x from jsonb_array_elements(app.sin_cierre_registrado()) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('urg'));
  assert j ->> 'procedimiento' = pg_temp.cat9('79.32'), app.sin_cierre_registrado()::text;
end $$;
reset role;

-- Piso: un internado listo para programar cuya cirugía en cola se eligió de la lista del servicio.
set local role authenticated;
do $$
declare
  est uuid;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  est := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Piso Respaldo',
    p_via_ingreso => 'urgencias', p_nss => '4316211365', p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de radio de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  insert into ids values ('est', est);
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', pg_temp.hoy('a1'), null, null, gen_random_uuid(), null);
end $$;
reset role;
-- Su cirugía en cola, sin complemento, con el id de la lista y SIN código (como la dejaban las
-- semillas): el disparador le pone el código de la entrada.
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                             diagnostico_cie10, procedimiento_planeado_id)
select pg_temp.u('a9'), e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', pg_temp.u('c5'), 'S52.3', pg_temp.u('ee')
  from public.estancias e where e.id = pg_temp.k('est');
do $$
declare x public.cirugias;
begin
  select * into x from public.cirugias where id = pg_temp.u('a9');
  assert x.procedimiento_planeado_cie9 = '79.32', row(x.procedimiento_planeado_id, x.procedimiento_planeado_cie9)::text;
end $$;
set local role authenticated;
do $$
declare j jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  j := (select x from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = pg_temp.k('est'));
  assert j ->> 'procedimiento' = pg_temp.cat9('79.32') and j ->> 'procedimiento_cie9' = '79.32',
         app.cola_piso()::text;
  -- La vecina no lo ve.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.cola_piso()::text not like '%Piso Respaldo%';
end $$;
reset role;

-- ── 2. Sin la sesión del dueño (colegiada, enlace público): también el oficial ─────────────────
do $$
declare
  p public.programaciones_quirofano;
  q public.programaciones_quirofano := pg_temp.prog_de(pg_temp.k('cx_com'));
  v jsonb;
begin
  perform pg_temp.como(null);
  -- «cat» quedó suspendida (sin programación viva): se lee la de su suspensión.
  select * into p from public.programaciones_quirofano x
   where x.cirugia_id = pg_temp.k('cx_cat') order by x.creado_en desc limit 1;
  v := app.colegiada_cirugia_vista(p, true, null, null, null);
  assert v ->> 'procedimiento' = pg_temp.cat9('79.32') and v ->> 'procedimiento_catalogo' = pg_temp.cat9('79.32'), v::text;
  assert app.colegiada_cirugia_json(p) ->> 'procedimiento' = pg_temp.cat9('79.32');
  assert app.quirofano_cirugia_vista(p, null) ->> 'procedimiento' = pg_temp.cat9('79.32');
  v := app.colegiada_cirugia_vista(pg_temp.prog_de(pg_temp.k('cx_ofi')), true, null, null, null);
  assert v ->> 'procedimiento' = pg_temp.cat9('79.32'), v::text;
  v := app.colegiada_cirugia_vista(q, true, null, null, null);
  assert v ->> 'procedimiento' = 'RAFI con placa volar 2.4' and v ->> 'procedimiento_catalogo' = pg_temp.cat9('79.32'), v::text;
  -- Con la sesión del dueño o de otro servicio, lo mismo.
  foreach v in array array[to_jsonb(pg_temp.u('d5')), to_jsonb(pg_temp.u('d8'))] loop
    perform pg_temp.como((v #>> '{}')::uuid);
    assert app.colegiada_cirugia_vista(p, true, null, null, null) ->> 'procedimiento' = pg_temp.cat9('79.32');
  end loop;
end $$;

-- El paso de Quirófano a Piso (cirugia_ligable_json): el oficial, nunca el de la lista.
do $$
declare j jsonb;
begin
  j := pg_temp.ligable(pg_temp.k('cx_cat'));
  assert j #>> '{procedimiento,texto}' = pg_temp.cat9('79.32') and j #>> '{procedimiento,catalogo}' = pg_temp.cat9('79.32')
         and j #> '{procedimiento,complemento}' = 'null', j::text;
  j := pg_temp.ligable(pg_temp.k('cx_com'));
  assert j #>> '{procedimiento,texto}' = 'RAFI con placa volar 2.4' and j #>> '{procedimiento,catalogo}' = pg_temp.cat9('79.32'), j::text;
  assert pg_temp.ligable(pg_temp.u('a9')) #>> '{procedimiento,texto}' = pg_temp.cat9('79.32');
end $$;

-- La junta que revisa la semana de la suspendida: su panel y el acta dicen el oficial.
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, s.semana, daterange(s.semana, s.semana + 7),
       now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
  from public.colegiada_juntas j,
       (select date_trunc('week', (pg_temp.hoy('a1') + 7)::timestamp)::date + 7 as semana) s
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
-- La junta enseña la que cuenta: se cayó en su día (1529).
set local session_replication_role = replica;
update public.cirugia_suspensiones set cuenta_en_estadistica = true where cirugia_id = pg_temp.k('cx_cat');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare v jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := (select x from jsonb_array_elements(pg_temp.panel(pg_temp.u('c1')) -> 'suspendidas' -> 'app') x
         where x ->> 'paciente' = 'Paciente Respaldo 4316211361');
  assert v ->> 'procedimiento' = pg_temp.cat9('79.32'), v::text;
  assert pg_temp.panel(pg_temp.u('c1'))::text not like '%ficticia 1136%';
end $$;
reset role;
do $$
declare v jsonb;
begin
  v := (select x from jsonb_array_elements(app.colegiada_acta_datos(pg_temp.u('c1')) -> 'suspendidas') x
         where x ->> 'paciente' = 'Paciente Respaldo 4316211361');
  assert v ->> 'operacion' = '79.32 · ' || pg_temp.cat9('79.32'), v::text;
  assert app.colegiada_acta_datos(pg_temp.u('c1'))::text not like '%ficticia 1136%';
end $$;

-- En ninguna lectura del servicio aparece el nombre de la lista.
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert coalesce((select string_agg(m::text, '') from app.mis_solicitudes() m), '') not like '%ficticia 1136%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert coalesce((select string_agg(c::text, '') from app.cola_externa() c), '') not like '%ficticia 1136%';
  assert coalesce((select string_agg(x::text, '') from app.solicitudes_del_servicio() x), '') not like '%ficticia 1136%';
  assert app.tablero_servicio(pg_temp.hoy('a1') + 6, pg_temp.hoy('a1') + 8)::text not like '%ficticia 1136%';
  assert app.cola_suspendidas()::text not like '%ficticia 1136%';
  assert app.sin_cierre_registrado()::text not like '%ficticia 1136%';
  assert app.cola_piso()::text not like '%ficticia 1136%';
  assert coalesce(app.urgencias_de_la_guardia()::text, '') not like '%ficticia 1136%';
  assert app.cierre_de_cirugia(pg_temp.k('cx_cat'))::text not like '%ficticia 1136%';
end $$;
reset role;

-- ── 3. Normalización: id de la lista sin código ───────────────────────────────────────────────
do $$
declare x public.cirugias;
begin
  -- Entrada sin código CIE-9: se queda sin código (no hay de dónde sacarlo).
  update public.cirugias set procedimiento_planeado_cie9 = null, procedimiento_planeado_id = pg_temp.u('e0')
   where id = pg_temp.u('a9') returning * into x;
  assert x.procedimiento_planeado_cie9 is null and x.procedimiento_planeado_id = pg_temp.u('e0'), x::text;
  -- Vuelve a la entrada con código: lo recibe.
  update public.cirugias set procedimiento_planeado_id = pg_temp.u('ee') where id = pg_temp.u('a9') returning * into x;
  assert x.procedimiento_planeado_cie9 = '79.32', x::text;
  -- Un código ya puesto no se cambia.
  update public.cirugias set procedimiento_planeado_cie9 = '79.35' where id = pg_temp.u('a9') returning * into x;
  assert x.procedimiento_planeado_cie9 = '79.35', x::text;
  -- El realizado, igual.
  update public.cirugias set procedimiento_realizado_id = pg_temp.u('ee') where id = pg_temp.u('a9') returning * into x;
  assert x.procedimiento_realizado_cie9 = '79.32', x::text;
end $$;

-- ── 5. El complemento es obligatorio al capturar ──────────────────────────────────────────────
set local role authenticated;
do $$
declare e text;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  -- Consulta externa: vacío, rechazado; igual al nombre oficial, se acepta (1408).
  e := pg_temp.error_de(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', '', 'RAFI de radio'));
  assert e like '22023: Falta el complemento del diagnóstico%', e;
  e := pg_temp.sirve(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', upper(pg_temp.cat10('S52.3')),
                            'RAFI de radio'));
  assert e = 'sirve', e;
  e := pg_temp.error_de(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', 'Fx radio', '  '));
  assert e like '22023: Falta el complemento de la operación%', e;
  e := pg_temp.sirve(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', 'Fx radio',
                            translate(pg_temp.cat9('79.32'), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')));
  assert e = 'sirve', e;
  -- De 3 a 300 letras.
  e := pg_temp.error_de(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', 'Fx', 'RAFI de radio'));
  assert e like '22023: El complemento del diagnóstico es muy corto%', e;
  -- (la operación ya tiene tope de 300 en su función; el diagnóstico, 500: aquí manda el de 300)
  e := pg_temp.error_de(format('select pg_temp.externa_con(%L, %L, %L, null)', '4316211366', repeat('x', 301), 'RAFI de radio'));
  assert e like '22023: El complemento del diagnóstico es muy largo%', e;
  -- El nombre común de la lista del servicio SÍ es un complemento (como lo dice el médico).
  insert into ids values ('lista', pg_temp.externa_con('4316211366', 'Fx radio', 'RAFI de radio ficticia 1136', pg_temp.u('ee')));
  -- Urgencia: igual.
  e := pg_temp.error_de($q$select app.fn_solicitar_urgencia('{"nombre": "Paciente Urgencia Sin", "edad": "30", "sexo": "M"}',
         jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fx radio', 'procedimiento_cie9', '79.32',
                            'procedimiento_texto', '', 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c5'),
                            'entrada_en', now() - interval '1 hour'), gen_random_uuid())$q$);
  assert e like '22023: Falta el complemento de la operación%', e;
  e := pg_temp.sirve($q$select app.fn_solicitar_urgencia('{"nombre": "Paciente Urgencia Sin", "edad": "30", "sexo": "M"}',
         jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', pg_temp.cat10('S52.3'), 'procedimiento_cie9', '79.32',
                            'procedimiento_texto', 'RAFI', 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c5'),
                            'entrada_en', now() - interval '1 hour'), gen_random_uuid())$q$);
  assert e = 'sirve', e;
  -- Cierre: «no fue la planeada» exige el complemento de lo que se hizo; «sí» no pide nada.
  e := pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L, null)', pg_temp.k('urg'),
         jsonb_build_object('fue_la_planeada', false, 'procedimiento_cie9', '79.35', 'procedimiento_texto', ''), 'mano'));
  assert e like '22023: Falta el complemento de la operación%', e;
  e := pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L, null)', pg_temp.k('urg'),
         jsonb_build_object('fue_la_planeada', false, 'procedimiento_cie9', '79.35',
                            'procedimiento_texto', upper(pg_temp.cat9('79.35'))), 'mano'));
  assert e not like '%complemento%', e;
  e := pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L, null)', pg_temp.k('urg'),
         jsonb_build_object('fue_la_planeada', true), 'mano'));
  assert e not like '%complemento%', e;
  e := pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L, null)', pg_temp.k('urg'),
         jsonb_build_object('fue_la_planeada', false, 'procedimiento_cie9', '79.35',
                            'procedimiento_texto', 'Clavo bloqueado de prueba'), 'mano'));
  assert e not like '%complemento%', e;
end $$;
reset role;

-- Colegiada (formulario corto): las que capturan exigen el complemento; las que no capturan
-- (programar una pendiente ya anotada, aprobar o solicitar con lo ya anotado), no.
do $$
declare
  base jsonb := jsonb_build_object('paciente', 'Paciente Corto 1136', 'nss', '9800011366', 'agregado', '1F1980OR',
                                   'diagnostico_cie10', 'N20.0', 'procedimiento_cie9', '55.04',
                                   'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', 90);
  e text;
  f text;
begin
  e := pg_temp.error_de(format('select app.colegiada_cirugia_capturada(%L)', base));
  assert e like '22023: Falta el complemento del diagnóstico%', e;
  e := pg_temp.sirve(format('select app.colegiada_cirugia_capturada(%L)',
                            base || jsonb_build_object('diagnostico', 'Lito izquierdo', 'procedimiento', pg_temp.cat9('55.04'))));
  assert e = 'sirve', e;
  assert app.colegiada_cirugia_capturada(base || jsonb_build_object('diagnostico', 'Lito izquierdo',
                                                                    'procedimiento', 'NLPC izquierda')) ->> 'procedimiento'
         = 'NLPC izquierda';
  -- Sin capturar (la marca de la función que llama): pasa como se anotó.
  perform set_config('app.complemento_heredado', 'si', true);
  assert app.colegiada_cirugia_capturada(base) ->> 'diagnostico_cie10' = 'N20.0';
  perform set_config('app.complemento_heredado', '', true);
  -- Quién valida con qué.
  foreach f in array array['app.fn_cargar_colegiada(jsonb, uuid, timestamp with time zone, text, uuid)',
                           'app.fn_anotar_pendiente(jsonb, uuid)', 'app.fn_editar_pendiente(uuid, jsonb, integer, jsonb, uuid)'] loop
    assert pg_get_functiondef(f::regprocedure) like '%colegiada_cirugia_capturada(%', f;
  end loop;
  assert (select bool_and(pg_get_functiondef(p.oid) like '%colegiada_cirugia_capturada(%')
            from pg_proc p where p.proname = 'fn_solicitar_cambio' and p.pronamespace = 'app'::regnamespace);
  assert (select bool_and(pg_get_functiondef(p.oid) not like '%colegiada_cirugia_capturada(%'
                          and pg_get_functiondef(p.oid) like '%colegiada_cirugia_corta(%')
            from pg_proc p where p.proname = 'fn_programar_pendiente' and p.pronamespace = 'app'::regnamespace);
  assert (select bool_and(pg_get_functiondef(p.oid) like '%complemento_heredado%')
            from pg_proc p where p.proname in ('fn_resolver_cambio', 'fn_solicitar_pendiente')
             and p.pronamespace = 'app'::regnamespace);
  -- El disparador ya no vacía el nombre común de la lista: es un complemento de verdad.
  assert (select procedimiento_planeado_texto from public.cirugias where id = pg_temp.cirugia_de(pg_temp.k('lista')))
         = 'RAFI de radio ficticia 1136';
  -- Comunes: nombre oficial por código, para authenticated (Piso puede usarlas).
  assert app.nombre_oficial_cie9('79.32') = pg_temp.cat9('79.32');
  assert app.nombre_oficial_cie10('S52.3') = (select descripcion from public.cat_diagnosticos where cie10 = 'S52.3');
  assert app.nombre_oficial_cie9('00.00') is null;
  foreach f in array array['app.nombre_oficial_cie9(text)', 'app.nombre_oficial_cie10(text)',
                           'app.exigir_complemento(text, text, text, text)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  assert not has_function_privilege('authenticated', 'app.colegiada_cirugia_capturada(jsonb)', 'EXECUTE');
end $$;

-- ── 4. La vecina no ve nada de A ───────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from app.mis_solicitudes() m where m.solicitud_id in (select id from ids));
  -- Lo suyo, con el mismo código: el oficial; el id de la lista de A no le da el nombre de A.
  perform app.fn_solicitar_externa(
    jsonb_build_object('nss', '4316211364', 'agregado', '1M1985OR', 'nombre', 'Paciente Vecino 1136', 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura vecina',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI vecina',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid());
  assert (select bool_and(m.procedimiento = 'RAFI vecina') from app.mis_solicitudes() m);
  assert app.procedimiento_de_cirugia(null, pg_temp.u('ee'), '79.32') = pg_temp.cat9('79.32');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not exists (select from app.cola_externa() c where c.solicitud_id in (select id from ids));
  assert not exists (select from app.solicitudes_del_servicio() x where x.solicitud_id in (select id from ids));
  assert app.tablero_servicio(pg_temp.hoy('a2') + 6, pg_temp.hoy('a2') + 8)::text not like '%Respaldo%';
  assert app.cola_suspendidas()::text not like '%ficticia 1136%';
  assert app.sin_cierre_registrado()::text not like '%ficticia 1136%';
  assert coalesce(app.urgencias_de_la_guardia()::text, '') not like '%ficticia 1136%';
  assert not exists (select from public.cirugias where id in (select id from ids));
  assert not exists (select from public.cat_procedimientos where id = pg_temp.u('ee'));
end $$;
reset role;

-- Una cirugía de B no puede llevar el id de la lista de A (llave compuesta): el código de la lista
-- de A nunca le llega.
do $$
begin
  begin
    update public.cirugias set procedimiento_planeado_id = pg_temp.u('ee'), procedimiento_planeado_cie9 = null
     where servicio_id = pg_temp.u('b2');
    assert not found, 'B no tiene cirugías o tomó la lista de A';
  exception when foreign_key_violation then null;
  end;
end $$;

rollback;
