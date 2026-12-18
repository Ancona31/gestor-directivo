-- Pruebas de 1136 (Quirófano: un solo nombre de respaldo; decisión de Ángel, 18-dic-2026). Sin
-- complemento, lo que se muestra junto al código es «el del catálogo de mi servicio y, si no, el
-- oficial» (la regla de Piso, 1133), en TODAS las lecturas de Quirófano. Dos unidades: A (Ortopedia
-- A, la que se prueba) y B (Ortopedia B, la vecina, en otra zona horaria).
-- Tres cirugías de A con el código 79.32: «cat» (sin complemento, con el procedimiento del catálogo
-- de A), «ofi» (sin complemento ni procedimiento del catálogo) y «com» (con complemento y con el
-- procedimiento del catálogo). Y una urgencia sin complemento con el procedimiento del catálogo.
-- 0. Forma: el envoltorio es interno; «Mis solicitudes» devuelve los códigos y conserva permisos;
--    ninguna lectura recreada cae directo al CIE-9.
-- 1. Lecturas de la sesión del servicio: mis_solicitudes, cola_externa, solicitudes_del_servicio,
--    tablero_servicio (quirofano_cirugia_vista), cierre_de_cirugia, cola_suspendidas,
--    sin_cierre_registrado, urgencia_json (urgencias de la guardia), cola_piso (con un internado
--    de Piso sembrado con las funciones de Piso).
-- 2. Lecturas sin la sesión del dueño (colegiada, enlace público): colegiada_cirugia_vista,
--    colegiada_cirugia_json, panel_colegiada y colegiada_acta_datos usan el catálogo del servicio
--    dueño de la cirugía.
-- 3. La vecina no ve nada de A ni el nombre del catálogo de A.
-- Sin depender de la hora: se programa a una semana (día de la unidad) y lo demás es relativo a now().
begin;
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
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.prog_de(cirugia uuid) returns public.programaciones_quirofano
language sql security definer as $$
  select * from public.programaciones_quirofano p where p.cirugia_id = cirugia and p.liberada_en is null
$$;
-- Una solicitud de consulta externa completa y vigente.
create or replace function pg_temp.externa(nss text, op_texto text, op_id uuid) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Respaldo ' || nss, 'edad', 41),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', '',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', op_texto, 'procedimiento_id', op_id,
                       'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;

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
-- El procedimiento del catálogo de A con el código 79.32 (su nombre no es el del CIE-9-MC).
insert into public.cat_procedimientos (id, unidad_id, servicio_id, nombre, cie9mc, region_anatomica, complejidad)
values (pg_temp.u('ee'), pg_temp.u('a1'), pg_temp.u('b1'), 'RAFI de radio ficticia 1136', '79.32', 'antebrazo', 'mayor');
grant select on dias to authenticated;
grant select, insert, update on ids to authenticated;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  -- El envoltorio es interno: solo lo llaman las lecturas security definer (como su dueño).
  foreach f in array array['anon', 'authenticated', 'service_role'] loop
    assert not has_function_privilege(f, 'app.quirofano_procedimiento_de(uuid, text, uuid, text)', 'EXECUTE'), f;
  end loop;
  -- Las de Piso no cambiaron de permisos.
  assert has_function_privilege('authenticated', 'app.procedimiento_de_cirugia(text, uuid, text)', 'EXECUTE');
  -- «Mis solicitudes»: ahora con los códigos; los mismos permisos.
  assert pg_get_function_result('app.mis_solicitudes()'::regprocedure) like '%diagnostico_cie10 text%procedimiento_cie9 text%';
  assert has_function_privilege('authenticated', 'app.mis_solicitudes()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.mis_solicitudes()', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.mis_solicitudes()'::regprocedure);
  -- Ninguna lectura recreada cae directo al CIE-9 (todas pasan por la regla común).
  foreach f in array array['app.cola_externa()', 'app.mis_solicitudes()', 'app.urgencia_json(cirugia_urgencias)',
                           'app.cierre_de_cirugia(uuid)', 'app.cola_suspendidas()', 'app.sin_cierre_registrado()',
                           'app.solicitudes_del_servicio(date, date)', 'app.cola_piso()',
                           'app.quirofano_cirugia_vista(programaciones_quirofano, uuid)',
                           'app.colegiada_cirugia_vista(programaciones_quirofano, boolean, uuid, uuid, uuid)',
                           'app.panel_colegiada(uuid)', 'app.colegiada_acta_datos(uuid)'] loop
    assert pg_get_functiondef(f::regprocedure) not like '%cat_procedimientos%', f;
    assert pg_get_functiondef(f::regprocedure) like '%procedimiento_de%', f;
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
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'ORT')), null));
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
    esperado := case r.solicitud_id when pg_temp.k('cat') then 'RAFI de radio ficticia 1136'
                                    when pg_temp.k('ofi') then pg_temp.cat9('79.32')
                                    else 'RAFI con placa volar 2.4' end;
    assert r.procedimiento = esperado, row('mis_solicitudes', r.procedimiento, esperado)::text;
    assert r.procedimiento_cie9 = '79.32' and r.diagnostico_cie10 = 'S52.3', row(r.procedimiento_cie9, r.diagnostico_cie10)::text;
  end loop;
  assert (select count(*) from app.mis_solicitudes() m where m.solicitud_id in (select id from ids)) = 3;

  perform pg_temp.cuenta(pg_temp.u('f1'));
  for r in select * from app.cola_externa() c where c.solicitud_id in (select id from ids) loop
    esperado := case r.solicitud_id when pg_temp.k('cat') then 'RAFI de radio ficticia 1136'
                                    when pg_temp.k('ofi') then pg_temp.cat9('79.32')
                                    else 'RAFI con placa volar 2.4' end;
    assert r.procedimiento = esperado, row('cola_externa', r.procedimiento, esperado)::text;
  end loop;
  -- El concentrado: el complemento aparte y, como nombre del catálogo, el de respaldo.
  for r in select * from app.solicitudes_del_servicio() x where x.solicitud_id in (select id from ids) loop
    assert r.procedimiento_catalogo = case when r.solicitud_id = pg_temp.k('ofi') then pg_temp.cat9('79.32')
                                           else 'RAFI de radio ficticia 1136' end,
           row('solicitudes_del_servicio', r.procedimiento_catalogo)::text;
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
  perform app.fn_programar(pg_temp.k('cx_cat'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 480), 90);
  perform app.fn_programar(pg_temp.k('cx_ofi'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 600), 90);
  perform app.fn_programar(pg_temp.k('cx_com'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 720), 90);
  t := app.tablero_servicio(h, h);
  for c in select x from jsonb_array_elements(t -> 'cirugias') x
            where (x ->> 'cirugia_id')::uuid in (pg_temp.k('cx_cat'), pg_temp.k('cx_ofi'), pg_temp.k('cx_com')) loop
    assert c ->> 'procedimiento' = case (c ->> 'cirugia_id')::uuid
                                     when pg_temp.k('cx_cat') then 'RAFI de radio ficticia 1136'
                                     when pg_temp.k('cx_ofi') then pg_temp.cat9('79.32')
                                     else 'RAFI con placa volar 2.4' end, c::text;
    assert c ->> 'procedimiento_catalogo' = case (c ->> 'cirugia_id')::uuid
                                              when pg_temp.k('cx_ofi') then pg_temp.cat9('79.32')
                                              else 'RAFI de radio ficticia 1136' end, c::text;
  end loop;
  assert (select count(*) from jsonb_array_elements(t -> 'cirugias') x
           where (x ->> 'cirugia_id')::uuid in (pg_temp.k('cx_cat'), pg_temp.k('cx_ofi'), pg_temp.k('cx_com'))) = 3, t::text;
  assert app.cierre_de_cirugia(pg_temp.k('cx_cat')) ->> 'procedimiento' = 'RAFI de radio ficticia 1136';
  assert app.cierre_de_cirugia(pg_temp.k('cx_ofi')) ->> 'procedimiento' = pg_temp.cat9('79.32');
  assert app.cierre_de_cirugia(pg_temp.k('cx_com')) ->> 'procedimiento' = 'RAFI con placa volar 2.4';
  -- Se suspende «cat»: la cola de suspendidas dice el nombre del catálogo del servicio.
  perform app.fn_suspender(pg_temp.k('cx_cat'), 'suspendida', 'falta_insumos');
  c := (select x from jsonb_array_elements(app.cola_suspendidas()) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('cx_cat'));
  assert c ->> 'procedimiento' = 'RAFI de radio ficticia 1136', c::text;
end $$;
reset role;

-- Urgencia sin complemento con el procedimiento del catálogo (la pantalla elige del catálogo del
-- servicio; aquí se fija el id como superusuario) y vencida sin cierre.
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  insert into ids values ('urg', app.fn_solicitar_urgencia(
    '{"nombre": "Paciente Urgencia Respaldo", "edad": "30", "sexo": "M"}'::jsonb,
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', '',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', '',
                       'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c5'),
                       'entrada_en', now() - interval '10 hours'),
    gen_random_uuid()));
end $$;
reset role;
update public.cirugias set procedimiento_planeado_id = pg_temp.u('ee') where id = pg_temp.k('urg');
set local role authenticated;
do $$
declare
  j jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  j := (select x from app.urgencias_de_la_guardia() g,
                      jsonb_array_elements((g -> 'urgencias') || (g -> 'sin_cerrar')) x
         where (x ->> 'cirugia_id')::uuid = pg_temp.k('urg'));
  assert j #>> '{procedimiento,texto}' = 'RAFI de radio ficticia 1136'
         and j #>> '{procedimiento,catalogo}' = 'RAFI de radio ficticia 1136'
         and j #> '{procedimiento,complemento}' = 'null', j::text;
  j := (select x from jsonb_array_elements(app.sin_cierre_registrado()) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('urg'));
  assert j ->> 'procedimiento' = 'RAFI de radio ficticia 1136', app.sin_cierre_registrado()::text;
end $$;
reset role;

-- Piso: un internado listo para programar cuya cirugía en cola es del catálogo del servicio.
set local role authenticated;
do $$
declare
  est uuid;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  est := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Piso Respaldo',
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
-- Su cirugía en cola, sin complemento, con el procedimiento del catálogo (como la deja Piso).
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                             diagnostico_cie10, procedimiento_planeado_cie9, procedimiento_planeado_id)
select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', pg_temp.u('c5'), 'S52.3', '79.32', pg_temp.u('ee')
  from public.estancias e where e.id = pg_temp.k('est');
set local role authenticated;
do $$
declare j jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  j := (select x from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = pg_temp.k('est'));
  assert j ->> 'procedimiento' = 'RAFI de radio ficticia 1136' and j ->> 'procedimiento_cie9' = '79.32',
         app.cola_piso()::text;
  -- La vecina no lo ve.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.cola_piso()::text not like '%Piso Respaldo%';
end $$;
reset role;

-- ── 2. Sin la sesión del dueño (colegiada, enlace público): el catálogo del servicio dueño ────
do $$
declare
  p public.programaciones_quirofano := pg_temp.prog_de(pg_temp.k('cx_ofi'));
  q public.programaciones_quirofano := pg_temp.prog_de(pg_temp.k('cx_com'));
  v jsonb;
begin
  perform pg_temp.como(null);
  -- «cat» quedó suspendida (sin programación viva): se lee la de su suspensión.
  select * into p from public.programaciones_quirofano x
   where x.cirugia_id = pg_temp.k('cx_cat') order by x.creado_en desc limit 1;
  v := app.colegiada_cirugia_vista(p, true, null, null, null);
  assert v ->> 'procedimiento' = 'RAFI de radio ficticia 1136' and v ->> 'procedimiento_catalogo' = 'RAFI de radio ficticia 1136', v::text;
  assert app.colegiada_cirugia_json(p) ->> 'procedimiento' = 'RAFI de radio ficticia 1136';
  assert app.quirofano_cirugia_vista(p, null) ->> 'procedimiento' = 'RAFI de radio ficticia 1136';
  v := app.colegiada_cirugia_vista(pg_temp.prog_de(pg_temp.k('cx_ofi')), true, null, null, null);
  assert v ->> 'procedimiento' = pg_temp.cat9('79.32'), v::text;
  v := app.colegiada_cirugia_vista(q, true, null, null, null);
  assert v ->> 'procedimiento' = 'RAFI con placa volar 2.4' and v ->> 'procedimiento_catalogo' = 'RAFI de radio ficticia 1136', v::text;
  -- Con la sesión de OTRO servicio (la vecina) el envoltorio usa el catálogo del dueño, no el suyo.
  perform pg_temp.como(pg_temp.u('d8'));
  assert app.quirofano_procedimiento_de(pg_temp.u('b1'), null, pg_temp.u('ee'), '79.32') = 'RAFI de radio ficticia 1136';
  assert app.quirofano_procedimiento_de(pg_temp.u('b2'), null, pg_temp.u('ee'), '79.32') = pg_temp.cat9('79.32');
  assert app.quirofano_procedimiento_de(pg_temp.u('b1'), ' Complemento ', pg_temp.u('ee'), '79.32') = 'Complemento';
  -- Con la del dueño, es la de Piso.
  perform pg_temp.como(pg_temp.u('d5'));
  assert app.quirofano_procedimiento_de(pg_temp.u('b1'), null, pg_temp.u('ee'), '79.32')
         = app.procedimiento_de_cirugia(null, pg_temp.u('ee'), '79.32');
end $$;

-- La junta que revisa la semana de la suspendida: su panel y el acta dicen el nombre del dueño.
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, s.semana, daterange(s.semana, s.semana + 7),
       now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
  from public.colegiada_juntas j,
       (select date_trunc('week', (pg_temp.hoy('a1') + 7)::timestamp)::date + 7 as semana) s
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
set local role authenticated;
do $$
declare v jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := (select x from jsonb_array_elements(app.panel_colegiada(pg_temp.u('c1')) -> 'suspendidas' -> 'app') x
         where x ->> 'paciente' = 'Paciente Respaldo 4316211361');
  assert v ->> 'procedimiento' = 'RAFI de radio ficticia 1136', v::text;
end $$;
reset role;
do $$
declare v jsonb;
begin
  v := (select x from jsonb_array_elements(app.colegiada_acta_datos(pg_temp.u('c1')) -> 'suspendidas') x
         where x ->> 'paciente' = 'Paciente Respaldo 4316211361');
  assert v ->> 'operacion' = '79.32 · RAFI de radio ficticia 1136', v::text;
end $$;

-- ── 3. La vecina no ve nada de A ───────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert not exists (select from app.mis_solicitudes() m where m.solicitud_id in (select id from ids));
  -- Lo suyo, con el mismo código: el oficial (B no tiene ese procedimiento en su catálogo), y el id
  -- del catálogo de A no le da el nombre de A.
  perform app.fn_solicitar_externa(
    jsonb_build_object('nss', '4316211364', 'agregado', '1M1985OR', 'nombre', 'Paciente Vecino 1136', 'edad', 41),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'procedimiento_cie9', '79.32',
                       'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a2') - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid());
  assert (select bool_and(m.procedimiento = pg_temp.cat9('79.32')) from app.mis_solicitudes() m);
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

rollback;
