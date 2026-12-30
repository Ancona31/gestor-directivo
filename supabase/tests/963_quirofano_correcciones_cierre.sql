-- Pruebas de 0963–0965 (Quirófano, QZ: correcciones del jefe al probar en staging, 15-dic). Dos
-- unidades: A (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina, en otra zona horaria). La
-- siembra es la de 940 (todo programado HOY de la unidad).
-- 1. Cerrar una cirugía de un día publicado (aunque cambie quién operó) NO es «cambió después de
--    publicar»; suspender o cancelar tampoco marcan la programación ni su historial, y la lista lo
--    dice como «quitada» con su motivo; mover sí sigue marcado.
-- 2. (El «¿Cómo sale?» del cierre se prueba en 940, con su siembra.)
-- 3. El tablero manda la incapacidad (RT/EG y prolongada) de las cirugías ya programadas, de consulta
--    externa (ligada a la cirugía) y de Piso (la abierta del paciente); la hoja del día no la lleva.
-- 4. La vecina no ve nada de A (tablero, publicaciones, cierre).
-- Sin depender de la hora: lo «de hoy» se programa hoy (de la unidad); lo demás, relativo a now().
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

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
-- Un token de cierre como lo emiten la hoja quirúrgica y el paquete de urgencia (0952: la pieza
-- común app.token_cierre_nuevo, interna; aquí como superusuario).
create or replace function pg_temp.token_de(p_cirugia uuid) returns text
language sql as $$
  select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = p_cirugia
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000963' || n)::uuid $$;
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
create temp table k (nombre text primary key, id uuid, texto text);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.kt(n text) returns text language sql as $$ select texto from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid, t text default null) returns uuid
language sql as $$
  insert into k values (n, v, t) on conflict (nombre) do update set id = excluded.id, texto = excluded.texto
  returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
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
-- Una solicitud de consulta externa completa (Q2B), como en 904.
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.estado(est uuid) returns text
language sql security definer as $$ select estado::text from public.estancias where id = est $$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano p where p.id = prog.id $$;
create or replace function pg_temp.pendiente(est uuid, clave text) returns text
language sql security definer as $$
  select string_agg(p.tipo::text || ':' || p.estado::text, ',') from public.pendientes p
   where p.estancia_id = est and p.regla_clave = clave
$$;
-- Un cierre completo con lo mínimo (el caso normal: «fue la planeada», sin complicaciones).
-- 0964: el internado dice cómo sale (de fábrica aquí, alta; la consulta externa no lo usa).
create or replace function pg_temp.cierre(sangrado integer, herida text default 'limpia',
                                          material jsonb default '[]', sale text default 'alta') returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', sangrado,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', herida, 'material', material, 'sale', sale, 'destino', 'casa'))
$$;
create or replace function pg_temp.hash(token text) returns bytea
language sql immutable as $$ select pg_catalog.sha256(convert_to(token, 'UTF8')) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8 (equipo d8).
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
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '90940005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
-- Desde 1247 nadie publica a mano (lo hace liberar la programación oficial): aquí se prueba la
-- función de siempre con el dueño de la base y la sesión de quien se diga.
create or replace function pg_temp.publicar(f date) returns jsonb
language sql security definer as $$ select app.fn_publicar_dia(f) $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── Hospitales: cada jefe estrena el suyo; A con dos salas fijas, B con una. ──
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 2', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;

-- Pacientes: P1–P4 de Piso en A; X1 y X2 de consulta externa en A (los manda el médico de base);
-- PB de Piso en B.
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '9000000101'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '9000000102'));
  perform pg_temp.completar(pg_temp.k('p2'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '9000000103'));
  perform pg_temp.completar(pg_temp.k('p3'));
  perform pg_temp.guardar('p4', pg_temp.ingresar('Cuatro', '9000000104'));
  perform pg_temp.completar(pg_temp.k('p4'));
  perform pg_temp.guardar('p5', pg_temp.ingresar('Cinco', '9000000108'));
  perform pg_temp.completar(pg_temp.k('p5'));
  perform pg_temp.guardar('p6', pg_temp.ingresar('Seis', '9000000109'));
  perform pg_temp.completar(pg_temp.k('p6'));
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sx1', pg_temp.solicitar('a1', '9000000105', 'Externa Uno'));
  perform pg_temp.guardar('sx2', pg_temp.solicitar('a1', '9000000106', 'Externa Dos'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('pb', pg_temp.ingresar('Vecino', '9000000107'));
  perform pg_temp.completar(pg_temp.k('pb'));
end $$;
reset role;
do $$
begin
  perform pg_temp.guardar('x1', pg_temp.cirugia_de(pg_temp.k('sx1')));
  perform pg_temp.guardar('x2', pg_temp.cirugia_de(pg_temp.k('sx2')));
  assert pg_temp.estado(pg_temp.k('p1')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p1'));
  assert pg_temp.estado(pg_temp.k('pb')) = 'listo_para_programar';
end $$;

-- El jefe de A programa todo HOY (Sala 1: 08:00, 10:30, 13:00, 15:00, 17:00; Sala 2: 08:00); el de B,
-- su paciente hoy.
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', h, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c1', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr1', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.t('a1', h, 630), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c2', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr2', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(pg_temp.k('x1'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 780), 90);
  perform pg_temp.guardar('prx1', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', h, 900), 90,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c3', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr3', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(pg_temp.k('x2'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 1020), 90);
  perform pg_temp.guardar('prx2', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p4'), pg_temp.k('s2'), pg_temp.t('a1', h, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c4', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr4', (r ->> 'programacion_id')::uuid);
  -- P5 y P6, mañana en la Sala 2 (no se operan por causas del paciente).
  r := pg_temp.programar_por_hora(null, pg_temp.k('p5'), pg_temp.k('s2'), pg_temp.t('a1', h + 1, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c5', (r ->> 'cirugia_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p6'), pg_temp.k('s2'), pg_temp.t('a1', h + 1, 630), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c6', (r ->> 'cirugia_id')::uuid);
  assert pg_temp.estado(pg_temp.k('p1')) = 'programado';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('pb'), pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2'), 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('cb', (r ->> 'cirugia_id')::uuid);
end $$;
reset role;
-- P1 pidió material (el vale ya confirmado); el QR de las hojas de P1 y de PB (los imprime Q3A).
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado,
                                         confirmada_en, confirmada_via)
  values (pg_temp.u('a1'), pg_temp.u('b1'), 'piso', pg_temp.k('c1'), pg_temp.k('p1'), 'DHS', 'confirmado', now(), 'jefe');
do $$
begin
  perform pg_temp.guardar('tok1', null, pg_temp.token_de(pg_temp.k('c1')));
  perform pg_temp.guardar('tok1b', null, pg_temp.token_de(pg_temp.k('c1')));
  perform pg_temp.guardar('tokb', null, pg_temp.token_de(pg_temp.k('cb')));
  -- Sin cierre (P4): su programación se pasa a hace dos días (como si nadie la hubiera cerrado).
  update public.programaciones_quirofano
     set inicio = now() - interval '2 days', fin = now() - interval '2 days' + interval '2 hours',
         fecha = pg_temp.hoy('a1') - 2
   where id = pg_temp.k('pr4');
  -- P2 terminó hace una hora (dentro del tope): en la Sala 2, para no encimarse con nada.
  update public.programaciones_quirofano
     set sala_id = pg_temp.k('s2'), inicio = now() - interval '3 hours', fin = now() - interval '1 hour',
         fecha = app.fecha_local(now() - interval '3 hours', (select d.zona from dias d where d.unidad = 'a1'))
   where id = pg_temp.k('pr2');
end $$;


-- Para leer como superusuario.
create or replace function pg_temp.cambios(unidad text) returns jsonb
language sql as $$
  select app.publicaciones_rango(pg_temp.hoy(unidad), pg_temp.hoy(unidad)) -> 'dias' -> pg_temp.hoy(unidad)::text -> 'cambios'
$$;
create or replace function pg_temp.cambio_de(unidad text, cirugia uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(pg_temp.cambios(unidad)) x where (x ->> 'cirugia_id')::uuid = cirugia
$$;
create or replace function pg_temp.vista(cirugia uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.tablero_servicio(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3) -> 'cirugias') x
   where (x ->> 'cirugia_id')::uuid = cirugia
$$;
create or replace function pg_temp.marcada(p uuid) returns boolean
language sql security definer as $$ select cambio_tras_publicar_en is not null from public.programaciones_quirofano where id = p $$;
create or replace function pg_temp.historial(p uuid) returns text
language sql security definer as $$
  select string_agg(tipo || ':' || tras_publicar, ',' order by orden) from public.programacion_cambios where programacion_id = p
$$;
grant execute on all functions in schema pg_temp to public;

-- Incapacidades: X1 (consulta externa) RT ligada a su cirugía desde hace 130 días (prolongada); P3
-- (Piso) EG del paciente, sin cirugía, desde hace 10 días; la de PB en B (EG, 200 días).
insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio)
select c.unidad_id, c.servicio_id, c.paciente_id, c.id, 'riesgo_trabajo', pg_temp.hoy('a1') - 130
  from public.cirugias c where c.id = pg_temp.k('x1');
insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
select c.unidad_id, c.servicio_id, c.paciente_id, 'enfermedad_general', pg_temp.hoy('a1') - 10
  from public.cirugias c where c.id = pg_temp.k('c3');
insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
select c.unidad_id, c.servicio_id, c.paciente_id, 'enfermedad_general', pg_temp.hoy('a2') - 200
  from public.cirugias c where c.id = pg_temp.k('cb');

-- ── 3. La incapacidad en el tablero ────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  v jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := pg_temp.vista(pg_temp.k('x1'));
  assert v ->> 'incapacidad_tipo' = 'RT' and (v ->> 'incapacidad_inicio')::date = pg_temp.hoy('a1') - 130
         and (v ->> 'prolongada')::boolean, v::text;
  v := pg_temp.vista(pg_temp.k('c3'));
  assert v ->> 'incapacidad_tipo' = 'EG' and not (v ->> 'prolongada')::boolean, v::text;
  v := pg_temp.vista(pg_temp.k('c1'));
  assert v ->> 'incapacidad_tipo' is null and not (v ->> 'prolongada')::boolean, v::text;
  -- La vecina: su tablero no trae nada de A; la suya sí (EG prolongada).
  perform pg_temp.cuenta(pg_temp.u('f2'));
  v := app.tablero_servicio(pg_temp.hoy('a2') - 3, pg_temp.hoy('a2') + 3);
  assert jsonb_array_length(v -> 'cirugias') = 1, v::text;
  assert v -> 'cirugias' -> 0 ->> 'cirugia_id' = pg_temp.k('cb')::text
         and v -> 'cirugias' -> 0 ->> 'incapacidad_tipo' = 'EG' and (v -> 'cirugias' -> 0 ->> 'prolongada')::boolean, v::text;
end $$;
reset role;
-- La hoja del día no la lleva (cambia con los días: no mueve la huella de lo publicado).
do $$
begin
  assert not exists (select from jsonb_array_elements(app.hoja_del_dia_contenido(pg_temp.u('b1'), pg_temp.u('a1'),
                                                                                   pg_temp.hoy('a1')) -> 'cirugias') e
                      where e ? 'incapacidad_tipo' or e ? 'prolongada');
end $$;

-- ── 1. Publicar hoy y cerrar, suspender, cancelar y mover ───────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.publicar(pg_temp.hoy('a1'));
  assert (r ->> 'version')::integer = 1, r::text;
  assert jsonb_array_length(pg_temp.cambios('a1')) = 0;
  -- El residente cierra P1 por QR y dice que operó el médico de base (no había cirujano programado):
  -- la cirugía cambia de datos, pero ya se operó: no hay nada que reimprimir.
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_cerrar_cirugia(pg_temp.k('c1'),
         pg_temp.cierre(200, 'limpia', '[{"descripcion": "DHS", "cantidad": 1, "de_solicitud": true}]')
           || jsonb_build_object('cirujano_id', pg_temp.u('c5')), 'qr');
  assert r ->> 'estado' = 'realizada', r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.cambio_de('a1', pg_temp.k('c1')) is null, pg_temp.cambios('a1')::text;
  -- Suspender P3 y cancelar X2 (de un día publicado): salen como quitadas con su motivo, sin
  -- «reimprimir» (la app no reimprime quitadas) ni marca en la programación o su historial.
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_suspender(pg_temp.k('c3'), 'suspendida', 'falta_insumos');
  perform app.fn_suspender(pg_temp.k('x2'), 'cancelada', 'negativa_paciente');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.cambio_de('a1', pg_temp.k('c3'));
  assert r ->> 'tipo' = 'quitada' and r ->> 'motivo' = 'suspendida', r::text;
  r := pg_temp.cambio_de('a1', pg_temp.k('x2'));
  assert r ->> 'tipo' = 'quitada' and r ->> 'motivo' = 'cancelada', r::text;
  assert jsonb_array_length(pg_temp.cambios('a1')) = 2, pg_temp.cambios('a1')::text;
end $$;
reset role;
do $$
declare
  r jsonb;
begin
  assert not pg_temp.marcada(pg_temp.k('pr3')) and not pg_temp.marcada(pg_temp.k('prx2'))
         and not pg_temp.marcada(pg_temp.k('pr1'));
  assert pg_temp.historial(pg_temp.k('pr3')) = 'programada:false,suspendida:false', pg_temp.historial(pg_temp.k('pr3'));
  assert pg_temp.historial(pg_temp.k('prx2')) = 'programada:false,cancelada:false', pg_temp.historial(pg_temp.k('prx2'));
  -- Mover X1 diez minutos (un cambio de la programación) sí queda marcado y sale «movida».
  update public.programaciones_quirofano set inicio = inicio + interval '10 minutes', fin = fin + interval '10 minutes'
   where id = pg_temp.k('prx1');
  assert pg_temp.marcada(pg_temp.k('prx1'));
  r := pg_temp.cambio_de('a1', pg_temp.k('x1'));
  assert r ->> 'tipo' = 'movida' and r ->> 'motivo' is null, r::text;
end $$;

-- ── 4. La vecina ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.publicaciones_rango(pg_temp.hoy('a2') - 3, pg_temp.hoy('a2') + 3) -> 'dias' = '{}'::jsonb;
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.cierre_de_cirugia(%L)', pg_temp.k('x1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L)', pg_temp.k('x1'), pg_temp.cierre(50)))
    like 'P0002:%';
end $$;
reset role;

rollback;
