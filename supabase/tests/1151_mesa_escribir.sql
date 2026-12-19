-- Pruebas de 1152–1156 (mesa de la colegiada, P0): apartar, mover, liberar, duración, junta,
-- cierre, extemporáneo, «Pedir este lugar», requisitos (donación), compromisos, presentes,
-- programación oficial y lecturas. Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica); Cirugía general A (b3,
--   servicio de Argus inquilino; su jefa e3). Médicos de la colegiada: ca y c2 (Urología), c3
--   (Cirugía general); asistente ce (Almacén); médico de base c5 (lector).
--   Salas: S1 y S2 colegiadas (los tres turnos); S3 fija de Ginecología.
--   Ciclo A8: cubre la semana L+14 y está en la carga (luego pasa a la junta y se cierra).
--   B (a2): Ortopedia B (b2), la vecina, con su quirófano, su sala, su ciclo y su médico de Urología cf.
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad y las fases se
-- arman alrededor de now().
begin;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001151' || n)::uuid $$;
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
create temp table dias (unidad text primary key, lunes date);
-- Día n de la semana que reparte el ciclo de la carga (lunes + 14 + n).
create or replace function pg_temp.d(n integer, unidad text default 'a1') returns date
language sql stable as $$ select x.lunes + 14 + n from dias x where x.unidad = d.unidad $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.pend(id uuid) returns public.colegiada_pendientes
language sql security definer as $$ select * from public.colegiada_pendientes where colegiada_pendientes.id = pend.id $$;
create or replace function pg_temp.prog_de(pendiente uuid) returns public.programaciones_quirofano
language sql security definer as $$
  select p.* from public.programaciones_quirofano p
    join public.colegiada_pendientes x on x.programacion_id = p.id where x.id = pendiente
$$;
create or replace function pg_temp.horas(p uuid) returns text
language sql stable security definer as $$
  select app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.inicio)) || '–'
         || app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.fin) - 1)
    from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.registro(p_tipo text, p_prog uuid default null) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_registro r
   where r.tipo = p_tipo and (p_prog is null or r.programacion_id = p_prog or r.otra_programacion_id = p_prog)
$$;
create or replace function pg_temp.texto_registro(p_tipo text, p_prog uuid, p_como text default '%') returns text
language sql stable security definer as $$
  select r.texto from public.mesa_registro r
   where r.tipo = p_tipo and r.programacion_id = p_prog and r.texto like p_como order by r.orden desc limit 1
$$;
create or replace function pg_temp.compromiso(id uuid) returns public.colegiada_compromisos
language sql stable security definer as $$ select * from public.colegiada_compromisos k where k.id = compromiso.id $$;
create or replace function pg_temp.vivas() returns integer
language sql stable security definer as $$ select count(*)::integer from public.programaciones_quirofano where liberada_en is null $$;
create or replace function pg_temp.cirugia_estado(id uuid) returns text
language sql stable security definer as $$ select estado::text from public.cirugias c where c.id = cirugia_estado.id $$;
create or replace function pg_temp.cambios(p_tipo text, p_prog uuid) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.programacion_cambios c where c.programacion_id = p_prog and c.tipo = p_tipo
$$;
create or replace function pg_temp.avisos(p_tipo text) returns integer
language sql stable security definer as $$ select count(*)::integer from public.notificaciones n where n.tipo = p_tipo $$;
create or replace function pg_temp.bloqueos(sala uuid) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_bloqueos b where b.sala_id = sala and b.liberado_en is null
$$;
create or replace function pg_temp.solicitud(prog uuid) returns public.colegiada_solicitudes_cambio
language sql stable security definer as $$
  select * from public.colegiada_solicitudes_cambio s where s.programacion_id = prog and s.mesa
   order by s.estado = 'pendiente' desc, s.resuelta_en desc nulls first limit 1
$$;
-- El formulario corto de la prueba (datos ficticios).
create or replace function pg_temp.corta(paciente text, duracion integer) returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001151', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;
create or replace function pg_temp.anotar(n text, paciente text, duracion integer, listo boolean default true) returns uuid
language plpgsql as $$
declare
  v uuid := (app.fn_anotar_pendiente(pg_temp.corta(paciente, duracion)) ->> 'id')::uuid;
begin
  if listo then
    perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  end if;
  return pg_temp.guardar(n, v);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1151', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1151', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['da', 'd2', 'd3', 'de', 'd5', 'df']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Dos', null),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Cirugía General Uno', null),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Asistente Almacén', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología Vecina', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98115105');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Cirugía general'),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Almacén'),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('d2'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('c2'), true, false, 'pin', true),
  (pg_temp.u('d3'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('c3'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ce'), true, false, 'pin', true),
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('df'), pg_temp.u('b2'), pg_temp.u('a2'), 'colegiada', pg_temp.u('cf'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
-- Una cirugía de consulta externa de Cirugía general A, con su protocolo vigente (ficticia).
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800115113'), '1M1990OR', 'Externa Ficticia Uno');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9)
values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'externa', '55.04');
insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                        declarado_por, declarado_en, enviada_el, clave_idempotencia)
select pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c1'), 36, h - 2, h - 2, h - 2, pg_temp.u('e3'), now(), h - 1,
       gen_random_uuid()
  from (select app.hoy_de_la_unidad(pg_temp.u('a1')) as h) z;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'GyO')), null));
  -- 1186: la sala fija ya no cierra la mesa a los demás; la cierran sus chips (solo GyO).
  perform app.fn_mesa_guardar_permitidos(pg_temp.k('s3'), false, jsonb_build_array(pg_temp.sh('a1', 'GyO')));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
do $$
begin
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('a8'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, pg_temp.d(0), daterange(pg_temp.d(0), pg_temp.d(7)),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('b8'), pg_temp.u('a2'), pg_temp.u('b2'), j.id, pg_temp.d(0, 'a2'),
         daterange(pg_temp.d(0, 'a2'), pg_temp.d(7, 'a2')),
         now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a2') and j.quitada_en is null;
end $$;

set local role authenticated;

-- ── 1. Carga: protocolo duro, apartar, el primero gana, recorrer ───────────────────────────────
do $$
declare
  r jsonb;
  v text;
  s1 uuid := pg_temp.k('s1');
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.anotar('p1', 'Paciente Uno', 60, false);
  -- Sin protocolo no se aparta (ni el moderador lo palomea: lo hace el servicio dueño).
  v := pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 2::smallint)', 'pendiente',
                               pg_temp.k('p1'), s1, pg_temp.d(0), 'matutino'));
  assert v = 'P0001: Falta: Valoración preoperatoria, Valoración de anestesia, Laboratorios', v;
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('p1'), '{"vpo": true, "vpa": true, "labs": true}');
  perform pg_temp.anotar('p2', 'Paciente Dos', 120);
  perform pg_temp.anotar('p3', 'Paciente Tres', 240);
  perform pg_temp.anotar('p4', 'Paciente Cuatro', 120);
  perform pg_temp.anotar('p5', 'Paciente Cinco', 60, false);
  perform pg_temp.anotar('p6', 'Paciente Seis', 60);
  perform pg_temp.anotar('p7', 'Paciente Siete', 90);
  -- Apartar en el espacio 2 de un matutino vacío: 10:00–10:59 (el 2.º no antes de las 10:00).
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), s1, pg_temp.d(0), 'matutino', 2::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  assert r ->> 'estado' = 'propuesta' and r ->> 'origen' = 'apartado' and (r ->> 'espacio')::int = 2, r::text;
  assert pg_temp.horas(pg_temp.k('q1')) = '10:00–10:59';
  assert (pg_temp.pend(pg_temp.k('p1'))).estado = 'programada';
  assert (pg_temp.prog(pg_temp.k('q1'))).ciclo_id = pg_temp.u('a8');
  assert pg_temp.registro('apartado', pg_temp.k('q1')) = 1;
  -- Idempotente por clave.
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(1), 'matutino', 1::smallint, false, null, false, pg_temp.u('91'));
  assert (app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(1), 'matutino', 1::smallint, false, null, false,
                               pg_temp.u('91')) ->> 'repetido')::boolean;
  perform app.fn_mesa_liberar((r ->> 'programacion_id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p2'))).estado = 'pendiente', 'liberar la regresa a sus pendientes';
end $$;

do $$
declare
  r jsonb;
  s1 uuid := pg_temp.k('s1');
begin
  -- 22. El otro médico de Urología toca el mismo «+»: ya está ocupado.
  perform pg_temp.como(pg_temp.u('d2'));
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 2::smallint)', 'pendiente',
                                 pg_temp.k('p2'), s1, pg_temp.d(0), 'matutino')) = 'P0001: Ese espacio se acaba de ocupar';
  -- 3. En el espacio 1, 120: 08:00–09:59; la del 2 sigue a las 10:00.
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(0), 'matutino', 1::smallint);
  perform pg_temp.guardar('q2', (r ->> 'programacion_id')::uuid);
  assert pg_temp.horas(pg_temp.k('q2')) = '08:00–09:59' and pg_temp.horas(pg_temp.k('q1')) = '10:00–10:59';
  -- 4. Le cambia la duración a 180: la del 2 se recorre a las 11:00 (queda «recorrida»).
  r := app.fn_mesa_duracion(pg_temp.k('q2'), (pg_temp.prog(pg_temp.k('q2'))).version, 180);
  assert pg_temp.horas(pg_temp.k('q2')) = '08:00–10:59' and pg_temp.horas(pg_temp.k('q1')) = '11:00–11:59',
         pg_temp.horas(pg_temp.k('q2')) || ' ' || pg_temp.horas(pg_temp.k('q1'));
  assert pg_temp.cambios('recorrida', pg_temp.k('q1')) > 0;
  -- 5. Para el jefe no cabe: 240 más (10:00 → 15:00 > 13:30) en un espacio extra que no hay.
  assert pg_temp.error_de(format('select app.fn_mesa_duracion(%L, null, 300)', pg_temp.k('q2')))
         = 'P0001: No cabe: terminaría a las 13:59 y el turno se aprovecha hasta las 13:30';
end $$;

-- ── 2. Suma: jefe no; moderador confirma y queda forzada. Turno completo. Sala fija ────────────
do $$
declare
  r jsonb;
  v text;
  s1 uuid := pg_temp.k('s1');
begin
  perform pg_temp.como(pg_temp.u('da'));
  -- 16. Vespertino: 240 en el 1 (15:00–18:59) y 120 en el 2 terminaría 20:59 > 20:30.
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p3'), s1, pg_temp.d(0), 'vespertino', 1::smallint);
  perform pg_temp.guardar('q3', (r ->> 'programacion_id')::uuid);
  assert pg_temp.horas(pg_temp.k('q3')) = '15:00–18:59';
  v := pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 2::smallint)', 'pendiente',
                               pg_temp.k('p4'), s1, pg_temp.d(0), 'vespertino'));
  assert v = 'P0001: No cabe: terminaría a las 20:59 y el turno se aprovecha hasta las 20:30', v;
  -- Turno completo solo con el turno vacío; en uno vacío, ocupa todo.
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint, true)', 'pendiente',
                                 pg_temp.k('p6'), s1, pg_temp.d(0), 'matutino')) = 'P0001: Turno completo solo con el turno vacío';
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p6'), s1, pg_temp.d(1), 'vespertino', null, true);
  perform pg_temp.guardar('q6', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('q6'))).turno_completo and pg_temp.horas(pg_temp.k('q6')) = '15:00–15:59';
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 2::smallint)', 'pendiente',
                                 pg_temp.k('p7'), s1, pg_temp.d(1), 'vespertino')) = 'P0001: Ese espacio se acaba de ocupar';
  -- Sala que solo usa Ginecología (sus chips): no.
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p7'), pg_temp.k('s3'), pg_temp.d(0), 'matutino')) = 'P0001: Esa sala no la usa ese servicio';
  -- Fecha pasada: no.
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p7'), s1, pg_temp.d(-20), 'matutino')) = 'P0001: Esa fecha ya pasó';
  -- Semana que todavía no se reparte: no.
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p7'), s1, pg_temp.d(14), 'matutino')) like 'P0001: Esa semana todavía no se reparte%';
  -- La donación no completa el protocolo ni bloquea: p5 sin palomitas y con 2 donadores sigue sin poder apartarse.
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('p5'), '{"donadores": 2}');
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p5'), s1, pg_temp.d(2), 'matutino')) like 'P0001: Falta: Valoración preoperatoria%';
  assert pg_temp.error_de(format('select app.fn_mesa_requisitos(%L, %L, %L)', 'pendiente', pg_temp.k('p5'),
                                 '{"donadores": 3}')) like '22023:%';
  -- Y una lista sin donadores sí se aparta.
  assert (app.fn_mesa_requisitos('pendiente', pg_temp.k('p7'), '{}') -> 'protocolo' ->> 'donadores')::int = 0;
  assert (app.fn_mesa_requisitos('pendiente', pg_temp.k('p7'), '{}') -> 'protocolo' ->> 'completo')::boolean;
end $$;

do $$
declare
  r jsonb;
  v text;
begin
  -- El moderador: pide confirmar y, confirmado, queda forzada (con aviso y registro).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 2::smallint)', 'pendiente',
                               pg_temp.k('p4'), pg_temp.k('s1'), pg_temp.d(0), 'vespertino'));
  assert v = 'P0001: Terminaría a las 20:59', v;
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p4'), pg_temp.k('s1'), pg_temp.d(0), 'vespertino', 2::smallint, false,
                           null, true);
  perform pg_temp.guardar('q4', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('q4'))).forzada and pg_temp.horas(pg_temp.k('q4')) = '19:00–20:59';
  assert r -> 'avisos' @> '[{"clave": "forzada"}]', r::text;
  assert pg_temp.registro('forzado', pg_temp.k('q4')) = 1;
  -- El moderador no palomea el protocolo de otro servicio; sí la donación.
  assert pg_temp.error_de(format('select app.fn_mesa_requisitos(%L, %L, %L)', 'pendiente', pg_temp.k('p5'), '{"vpo": true}'))
         like '42501:%';
  r := app.fn_mesa_requisitos('pendiente', pg_temp.k('p5'), '{"donadores": 1}');
  assert (r -> 'protocolo' ->> 'donadores')::int = 1 and not (r -> 'protocolo' ->> 'completo')::boolean, r::text;
end $$;

-- ── 3. Mover y liberar en la carga; Argus (consulta externa) y «Subir a la colegiada» ──────────
do $$
declare
  r jsonb;
  c jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  -- Mover la del espacio 2 (11:00) a la Sala 2: la Sala 1 queda con lo suyo.
  r := app.fn_mesa_mover(pg_temp.k('q1'), (pg_temp.prog(pg_temp.k('q1'))).version, pg_temp.k('s2'), pg_temp.d(0),
                         'matutino', 1::smallint);
  assert (pg_temp.prog(pg_temp.k('q1'))).sala_id = pg_temp.k('s2') and pg_temp.horas(pg_temp.k('q1')) = '08:00–08:59';
  assert pg_temp.registro('movido', pg_temp.k('q1')) = 1;
  -- Versión vieja: conflicto.
  assert pg_temp.error_de(format('select app.fn_mesa_mover(%L, 1, %L, %L, %L, 2::smallint)', pg_temp.k('q1'),
                                 pg_temp.k('s2'), pg_temp.d(0), 'matutino')) like '40001:%';
  -- Lo de otro servicio no se toca.
  perform pg_temp.como(pg_temp.u('d3'));
  assert pg_temp.error_de(format('select app.fn_mesa_liberar(%L)', pg_temp.k('q1'))) like '42501:%';
  -- Argus: la jefa de Cirugía general ve su cirugía de consulta externa; el moderador no hasta que la sube.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  c := app.mesa_cola();
  assert c @> jsonb_build_array(jsonb_build_object('ref', jsonb_build_object('tipo', 'cirugia', 'id', pg_temp.u('c1')))), c::text;
  assert (select (x -> 'protocolo' ->> 'completo')::boolean from jsonb_array_elements(c) x
           where x -> 'ref' ->> 'id' = pg_temp.u('c1')::text);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not app.mesa_cola(pg_temp.sh('a1', 'CG')) @> jsonb_build_array(jsonb_build_object('ref',
           jsonb_build_object('tipo', 'cirugia', 'id', pg_temp.u('c1'))));
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'cirugia', pg_temp.u('c1'),
                                 pg_temp.k('s2'), pg_temp.d(2), 'matutino')) like 'P0002:%';
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform app.fn_mesa_subir('cirugia', pg_temp.u('c1'), true);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.mesa_cola(pg_temp.sh('a1', 'CG')) @> jsonb_build_array(jsonb_build_object('ref',
           jsonb_build_object('tipo', 'cirugia', 'id', pg_temp.u('c1'))));
  -- La jefa la aparta: la cirugía queda programada en su servicio de Argus.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_mesa_apartar('cirugia', pg_temp.u('c1'), pg_temp.k('s2'), pg_temp.d(2), 'matutino', 1::smallint, false, 150);
  perform pg_temp.guardar('qc', (r ->> 'programacion_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('qc'))).servicio_id = pg_temp.u('b3');
  assert pg_temp.cirugia_estado(pg_temp.u('c1')) = 'programada';
  assert pg_temp.horas(pg_temp.k('qc')) = '08:00–10:29';
end $$;

-- ── 4. Lecturas en la carga: privacidad y roles ────────────────────────────────────────────────
do $$
declare
  r jsonb;
  t jsonb;
  ch jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  r := app.mesa_semana(pg_temp.d(0));
  assert r ->> 'rol' = 'jefe' and r ->> 'fase' = 'carga' and r -> 'ciclo' ->> 'id' = pg_temp.u('a8')::text, r::text;
  assert jsonb_array_length(r -> 'dias') = 7 and r -> 'reglas' ->> 'espaciosPorTurno' = '2';
  select x into t from jsonb_array_elements(r -> 'turnos') x
   where x ->> 'salaId' = pg_temp.k('s1')::text and x ->> 'fecha' = pg_temp.d(0)::text and x ->> 'turno' = 'matutino';
  assert jsonb_array_length(t -> 'espacios') = 2 and (t ->> 'abierto')::boolean, t::text;
  ch := t -> 'espacios' -> 0 -> 'cirugia';
  assert ch ->> 'estado' = 'apartado' and ch -> 'paciente' ->> 'nombre' = 'Paciente Dos' and ch -> 'paciente' ->> 'iniciales' = 'P.D.', ch::text;
  -- Lo de Cirugía general: sin nombre ni NSS, con iniciales.
  select x -> 'espacios' -> 0 -> 'cirugia' into ch from jsonb_array_elements(r -> 'turnos') x
   where x ->> 'salaId' = pg_temp.k('s2')::text and x ->> 'fecha' = pg_temp.d(2)::text and x ->> 'turno' = 'matutino';
  assert ch -> 'paciente' ->> 'nombre' is null and ch -> 'paciente' ->> 'nss' is null and ch -> 'paciente' ->> 'iniciales' = 'E.F.U.', ch::text;
  -- El extra: el vespertino del día 0 de la Sala 1 está lleno (forzado) → sin extra; la Sala 3 está cerrada en el nocturno.
  select x into t from jsonb_array_elements(r -> 'turnos') x
   where x ->> 'salaId' = pg_temp.k('s3')::text and x ->> 'fecha' = pg_temp.d(0)::text and x ->> 'turno' = 'nocturno';
  assert not (t ->> 'abierto')::boolean, t::text;
  -- La cola del médico: solo Urología.
  assert not exists (select from jsonb_array_elements(app.mesa_cola()) x
                      where x ->> 'servicioHospitalId' <> pg_temp.sh('a1', 'URO')::text);
  -- El moderador ve los nombres; el médico de base lee como lector (sin nombres ajenos) y no ve la cola.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_semana(pg_temp.d(0));
  assert r ->> 'rol' = 'moderador';
  perform pg_temp.como(pg_temp.u('d5'));
  r := app.mesa_semana(pg_temp.d(0));
  assert r ->> 'rol' = 'lector', r ->> 'rol';
  assert pg_temp.error_de('select app.mesa_cola()') like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p7'), pg_temp.k('s1'), pg_temp.d(3), 'matutino')) like '42501:%';
  -- El mes.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_mes(pg_temp.d(0));
  assert jsonb_array_length(r) between 28 and 31;
  assert (select (x -> 'porServicio' ->> pg_temp.sh('a1', 'URO')::text)::int from jsonb_array_elements(r) x
           where x ->> 'fecha' = pg_temp.d(0)::text) >= 3;
  -- Configuración.
  r := app.mesa_configuracion();
  assert (r ->> 'puedeEditar')::boolean and jsonb_array_length(r -> 'hospital') = 6, r::text;
end $$;

-- ── 5. «Pedir este lugar» (carga) ──────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  v text;
begin
  perform pg_temp.como(pg_temp.u('d3'));
  perform pg_temp.anotar('g1', 'Paciente General Uno', 60);
  perform pg_temp.anotar('g2', 'Paciente General Dos', 60);
  -- Pide el lugar de la de Urología de las 08:00 (Sala 2, día 0).
  r := app.fn_mesa_pedir_lugar(pg_temp.k('q1'), 'pendiente', pg_temp.k('g1'));
  perform pg_temp.guardar('k1', (r ->> 'peticion_id')::uuid);
  assert r ->> 'destino_texto' is not null, r::text;
  -- Una pendiente por programación.
  assert pg_temp.error_de(format('select app.fn_mesa_pedir_lugar(%L, %L, %L)', pg_temp.k('q1'), 'pendiente', pg_temp.k('g2')))
         = 'P0001: Ese lugar ya tiene una petición pendiente';
  r := app.fn_mesa_pedir_lugar(pg_temp.k('q3'), 'pendiente', pg_temp.k('g2'));
  perform pg_temp.guardar('k2', (r ->> 'peticion_id')::uuid);
  -- Solo responde el servicio del lugar pedido.
  assert pg_temp.error_de(format('select app.fn_mesa_responder_peticion(%L, true)', pg_temp.k('k1'))) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('da'));
  assert jsonb_array_length(app.mesa_bandeja() -> 'mePiden') = 2;
  r := app.fn_mesa_responder_peticion(pg_temp.k('k1'), true);
  assert r ->> 'estado' = 'aceptada', r::text;
  -- La de Urología se fue a otro lugar; la de Cirugía general tomó el suyo.
  assert (pg_temp.prog_de(pg_temp.k('g1'))).sala_id = pg_temp.k('s2')
         and (pg_temp.prog_de(pg_temp.k('g1'))).espacio = 1 and (pg_temp.prog_de(pg_temp.k('g1'))).fecha = pg_temp.d(0);
  assert (pg_temp.prog(pg_temp.k('q1'))).liberada_en is null
         and ((pg_temp.prog(pg_temp.k('q1'))).sala_id, (pg_temp.prog(pg_temp.k('q1'))).fecha, (pg_temp.prog(pg_temp.k('q1'))).turno)
             is distinct from (pg_temp.k('s2'), pg_temp.d(0), 'matutino'::public.turno_quirurgico);
  assert pg_temp.registro('cedio', pg_temp.k('q1')) = 1;
  assert pg_temp.texto_registro('cedio', pg_temp.k('q1')) = 'URO cedió a CG', pg_temp.texto_registro('cedio', pg_temp.k('q1'));
  r := app.fn_mesa_responder_peticion(pg_temp.k('k2'), false);
  assert r ->> 'estado' = 'rechazada';
  assert pg_temp.error_de(format('select app.fn_mesa_responder_peticion(%L, true)', pg_temp.k('k2')))
         = 'P0001: Esa petición ya se respondió';
end $$;

-- ── 6. La junta: solo acomoda el moderador; propuestas; presentes; lote todo o nada ───────────
reset role;
update public.colegiada_ciclos set junta_en = now() - interval '1 minute' where id = pg_temp.u('a8');
set local role authenticated;
do $$
declare
  r jsonb;
  n integer;
begin
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                                 pg_temp.k('p7'), pg_temp.k('s1'), pg_temp.d(3), 'matutino'))
         like 'P0001: Durante la junta acomoda el moderador%';
  -- Llega a la mesa: queda presente («En la app»).
  r := app.fn_mesa_llegue(pg_temp.u('a8'));
  assert (r ->> 'presente')::boolean and r ->> 'origen' = 'app', r::text;
  assert pg_temp.error_de(format('select app.fn_mesa_pedir_lugar(%L, %L, %L)', pg_temp.k('qc'), 'pendiente', pg_temp.k('p7')))
         = 'P0001: Solo se pide lugar durante la carga';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- El moderador acomoda para Urología: propuesto, con aceptación pendiente.
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p7'), pg_temp.k('s1'), pg_temp.d(3), 'matutino', 1::smallint);
  perform pg_temp.guardar('q7', (r ->> 'programacion_id')::uuid);
  assert r ->> 'origen' = 'junta' and r ->> 'aceptacion' = 'pendiente', r::text;
  -- Quita al médico de los presentes; al volver a entrar no reaparece.
  r := app.fn_mesa_presente(pg_temp.u('a8'), pg_temp.u('ca'), false);
  assert not (r ->> 'presente')::boolean;
  -- Lote: uno bueno y otro a un espacio ocupado → nada.
  n := pg_temp.vivas();
  assert pg_temp.error_de(format('select app.fn_mesa_apartar_lote(%L)', jsonb_build_array(
           jsonb_build_object('ref_tipo', 'pendiente', 'ref_id', pg_temp.k('p5'), 'sala_id', pg_temp.k('s2'),
                              'fecha', pg_temp.d(4), 'turno', 'matutino', 'espacio', 1, 'duracion_min', 60),
           jsonb_build_object('ref_tipo', 'pendiente', 'ref_id', pg_temp.k('g2'), 'sala_id', pg_temp.k('s1'),
                              'fecha', pg_temp.d(3), 'turno', 'matutino', 'espacio', 1, 'duracion_min', 60))))
         like 'P0001:%';
  assert pg_temp.vivas() = n;
  -- Lote bueno (un elemento).
  r := app.fn_mesa_apartar_lote(jsonb_build_array(
         jsonb_build_object('ref_tipo', 'pendiente', 'ref_id', pg_temp.k('g2'), 'sala_id', pg_temp.k('s1'),
                            'fecha', pg_temp.d(3), 'turno', 'matutino', 'espacio', 2, 'duracion_min', 60)), pg_temp.u('92'));
  assert jsonb_array_length(r -> 'programaciones') = 1;
  assert (app.fn_mesa_apartar_lote(jsonb_build_array(
         jsonb_build_object('ref_tipo', 'pendiente', 'ref_id', pg_temp.k('g2'), 'sala_id', pg_temp.k('s1'),
                            'fecha', pg_temp.d(3), 'turno', 'matutino', 'espacio', 2, 'duracion_min', 60)), pg_temp.u('92'))
          ->> 'repetido')::boolean;
  perform pg_temp.como(pg_temp.u('da'));
  r := app.fn_mesa_llegue(pg_temp.u('a8'));
  assert not (r ->> 'presente')::boolean, r::text;
  -- El jefe ve la propuesta y no la acepta; el moderador decide (queda el desacuerdo).
  assert jsonb_array_length(app.mesa_bandeja() -> 'propuestas') = 1;
  r := app.fn_mesa_responder_propuesta(pg_temp.k('q7'), false);
  assert r ->> 'aceptacion' = 'desacuerdo';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_decidir(pg_temp.k('q7'));
  assert pg_temp.texto_registro('desacuerdo', pg_temp.k('q7'), 'Desacuerdo:%')
         = 'Desacuerdo: URO prefería otro lugar; decidió el moderador';
  -- Presentes del moderador: el médico quitado aparece como no presente.
  r := app.mesa_presentes(pg_temp.u('a8'));
  assert r @> jsonb_build_array(jsonb_build_object('personalId', pg_temp.u('ca'), 'presente', false, 'origen', 'app')), r::text;
  -- Compromisos: ligados a una cirugía salvo «General»; el responsable es de apoyo.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_compromiso(null, %L)', jsonb_build_object(
           'ciclo_id', pg_temp.u('a8'), 'responsable_servicio_hospital_id', pg_temp.sh('a1', 'BS'), 'texto', 'Sangre',
           'para_fecha', pg_temp.d(3)))) like '22023: El compromiso va ligado%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_compromiso(null, %L)', jsonb_build_object(
           'ciclo_id', pg_temp.u('a8'), 'responsable_servicio_hospital_id', pg_temp.sh('a1', 'URO'), 'texto', 'Sangre',
           'programacion_id', pg_temp.k('q7')))) like 'P0002: Ese servicio no responde%';
  r := app.fn_mesa_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'),
         'responsable_servicio_hospital_id', pg_temp.sh('a1', 'BS'), 'texto', 'Sangre disponible',
         'programacion_id', pg_temp.k('q7')));
  assert (select para_fecha = pg_temp.d(3) and not general from pg_temp.compromiso((r ->> 'id')::uuid));
  r := app.fn_mesa_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'general', true,
         'responsable_servicio_hospital_id', pg_temp.sh('a1', 'ALM'), 'texto', 'Material listo', 'para_fecha', pg_temp.d(1)));
  assert (select general from pg_temp.compromiso((r ->> 'id')::uuid));
  -- El servicio de apoyo (Almacén) ve solo los suyos.
  perform pg_temp.como(pg_temp.u('de'));
  r := app.mesa_compromisos(pg_temp.u('a8'));
  assert jsonb_array_length(r -> 'actuales') = 1 and r -> 'actuales' -> 0 ->> 'texto' = 'Material listo', r::text;
end $$;

-- ── 7. Cierre: todo queda confirmado; lo sin respuesta, aceptado ───────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_cerrar_colegiada(pg_temp.u('a8'));
  assert (r ->> 'autorizadas')::int >= 6 and (r ->> 'aceptadas')::int = 1, r::text;
  assert (pg_temp.prog(pg_temp.k('q2'))).estado = 'programada' and (pg_temp.prog(pg_temp.k('q7'))).aceptacion = 'desacuerdo';
  assert (pg_temp.prog_de(pg_temp.k('g2'))).aceptacion = 'aceptada';
  assert pg_temp.registro('cerrada') = 1;
end $$;

-- ── 8. Extemporáneo: mover (bloqueo), no autorizar y autorizar; apartar y liberar ──────────────
do $$
declare
  r jsonb;
  s public.colegiada_solicitudes_cambio;
  b jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  r := app.fn_mesa_mover(pg_temp.k('q3'), null, pg_temp.k('s2'), pg_temp.d(4), 'vespertino', 1::smallint);
  assert (r ->> 'por_autorizar')::boolean and r ->> 'autorizacion' = 'por_autorizar', r::text;
  -- 20. El lugar viejo queda bloqueado: cuenta en la suma (la de las 19:00 no se recorre).
  assert pg_temp.bloqueos(pg_temp.k('s1')) = 1;
  assert pg_temp.horas(pg_temp.k('q4')) = '19:00–20:59', pg_temp.horas(pg_temp.k('q4'));
  s := pg_temp.solicitud(pg_temp.k('q3'));
  perform pg_temp.guardar('sol', s.id);
  assert s.tipo = 'mover' and s.estado = 'pendiente' and s.motivo is null;
  assert pg_temp.avisos('mesa_por_autorizar') >= 1;
  assert pg_temp.error_de(format('select app.fn_mesa_mover(%L, null, %L, %L, %L, 2::smallint)', pg_temp.k('q3'),
                                 pg_temp.k('s2'), pg_temp.d(5), 'vespertino')) = 'P0001: Ya tiene un cambio por autorizar';
  -- El jefe no autoriza.
  assert pg_temp.error_de(format('select app.fn_mesa_autorizar(%L, true)', s.id)) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  b := app.mesa_bandeja() -> 'porAutorizar';
  assert jsonb_array_length(b) = 1 and b -> 0 ->> 'accion' = 'mover' and b -> 0 ->> 'de' like 'Sala 1 · %', b::text;
  -- 21. No autorizar: vuelve a su lugar con la misma hora; el bloqueo se libera.
  r := app.fn_mesa_autorizar(s.id, false, 'sin_hueco');
  assert r ->> 'estado' = 'rechazada';
  assert (pg_temp.prog(pg_temp.k('q3'))).sala_id = pg_temp.k('s1') and pg_temp.horas(pg_temp.k('q3')) = '15:00–18:59';
  assert (pg_temp.prog(pg_temp.k('q3'))).autorizacion is null and pg_temp.bloqueos(pg_temp.k('s1')) = 0;
  assert (pg_temp.solicitud(pg_temp.k('q3'))).rechazo = 'sin_hueco';
  -- Otra vez, y esta sí se autoriza: la de las 19:00 se recorre a las 17:00 (2.º no antes de).
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_mover(pg_temp.k('q3'), null, pg_temp.k('s2'), pg_temp.d(4), 'vespertino', 1::smallint);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_autorizar((pg_temp.solicitud(pg_temp.k('q3'))).id, true);
  assert r ->> 'estado' = 'aprobada';
  assert (pg_temp.prog(pg_temp.k('q3'))).autorizacion = 'autorizada' and pg_temp.bloqueos(pg_temp.k('s1')) = 0;
  assert pg_temp.horas(pg_temp.k('q4')) = '17:00–18:59', pg_temp.horas(pg_temp.k('q4'));
  assert pg_temp.registro('autorizado') = 1 and pg_temp.registro('no_autorizado') = 1;
  -- Apartar después del cierre: «por autorizar»; autorizado, confirmado.
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_requisitos('pendiente', pg_temp.k('p5'), '{"vpo": true, "vpa": true, "labs": true}');
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p5'), pg_temp.k('s2'), pg_temp.d(5), 'matutino', 1::smallint);
  perform pg_temp.guardar('q5', (r ->> 'programacion_id')::uuid);
  assert r ->> 'autorizacion' = 'por_autorizar' and r ->> 'origen' = 'extemporaneo' and r ->> 'estado' = 'propuesta', r::text;
  -- Liberar después del cierre: sigue en su lugar «por autorizar liberar».
  r := app.fn_mesa_liberar(pg_temp.k('q2'));
  assert (r ->> 'por_autorizar')::boolean and (pg_temp.prog(pg_temp.k('q2'))).liberada_en is null;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_autorizar((pg_temp.solicitud(pg_temp.k('q5'))).id, true);
  assert (pg_temp.prog(pg_temp.k('q5'))).estado = 'programada' and (pg_temp.prog(pg_temp.k('q5'))).autorizacion = 'autorizada';
  perform app.fn_mesa_autorizar((pg_temp.solicitud(pg_temp.k('q2'))).id, false);
  assert (pg_temp.prog(pg_temp.k('q2'))).liberada_en is null and (pg_temp.prog(pg_temp.k('q2'))).autorizacion is null;
  assert (pg_temp.solicitud(pg_temp.k('q2'))).rechazo = 'otro';
  -- El moderador, después del cierre, cambia directo (autorizado y en el registro).
  r := app.fn_mesa_mover(pg_temp.k('q2'), null, pg_temp.k('s2'), pg_temp.d(5), 'vespertino', 1::smallint);
  assert r ->> 'autorizacion' = 'autorizada' and not (r ->> 'por_autorizar')::boolean, r::text;
  assert pg_temp.registro('extemporaneo_moderador', pg_temp.k('q2')) = 1;
end $$;

-- ── 9. Programación oficial y acta (moderador) ─────────────────────────────────────────────────
do $$
declare
  r jsonb;
  o jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_imprimir_oficial(pg_temp.d(0));
  assert (r ->> 'nueva')::boolean;
  -- Sin cambios: es la misma (no cuenta como impresión nueva).
  assert not (app.fn_mesa_imprimir_oficial(pg_temp.d(0)) ->> 'nueva')::boolean;
  o := app.mesa_oficial(pg_temp.d(0));
  assert (o ->> 'cambiosDesde')::int = 0 and o -> 'ultimaImpresion' ->> 'por' = 'Jefe Ortopedia A', o::text;
  assert exists (select from jsonb_array_elements(o -> 'filas') x where x ->> 'paciente' = 'Paciente Tres'
                                                                  and x ->> 'horario' = '15:00–18:59');
  -- Un cambio: «1 cambio desde» y la siguiente impresión es nueva.
  perform app.fn_mesa_mover(pg_temp.k('q2'), null, pg_temp.k('s2'), pg_temp.d(6), 'vespertino', 1::smallint);
  assert (app.mesa_oficial(pg_temp.d(0)) ->> 'cambiosDesde')::int >= 1;
  assert (app.fn_mesa_imprimir_oficial(pg_temp.d(0)) ->> 'nueva')::boolean;
  -- Acta: cesiones y desacuerdos.
  r := app.mesa_acta_datos(pg_temp.u('a8'));
  assert r -> 'cesiones' = '["URO cedió a CG"]'::jsonb, r::text;
  assert r -> 'desacuerdos' = '["Desacuerdo: URO prefería otro lugar; decidió el moderador"]'::jsonb, r::text;
  assert jsonb_array_length(r -> 'compromisosNuevos') = 2;
  -- El jefe no imprime ni lee la oficial ni el acta.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.mesa_oficial(%L)', pg_temp.d(0))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_imprimir_oficial(%L)', pg_temp.d(0))) like '42501:%';
  assert pg_temp.error_de(format('select app.mesa_acta_datos(%L)', pg_temp.u('a8'))) like '42501:%';
  -- Configurar: el jefe de un servicio no; el moderador sí (icono, apoyo, abreviatura, horario, reglas).
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_reglas(3::smallint, 120::smallint)')) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_guardar_servicio(pg_temp.sh('a1', 'URO'), '{"icono": "vejiga", "abreviatura": "Uro"}');
  assert r ->> 'abreviatura' = 'Uro' and r ->> 'icono' = 'vejiga', r::text;
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_servicio(%L, %L)', pg_temp.sh('a1', 'CG'), '{"abreviatura": "uro"}'))
         like '23505:%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_servicio(%L, %L)', pg_temp.sh('a1', 'CG'), '{"icono": "Mal Icono"}'))
         like '22023:%';
  r := app.fn_mesa_guardar_reglas(3::smallint, 120::smallint);
  assert (r ->> 'espaciosPorTurno')::int = 3;
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_horario(null, %L)', jsonb_build_array(jsonb_build_object(
           'jornada', 'entre_semana', 'turno', 'matutino', 'papelInicio', '07:30', 'papelFin', '14:00', 'primera', '08:00',
           'fin', '13:30', 'segundo', '07:00')))) like '22023: El «2.º no antes de»%';
  -- El 2.º no antes de las 09:00 en la Sala 1 (horario propio): lo apartado se recorre solo.
  r := app.fn_mesa_guardar_horario(pg_temp.k('s1'), jsonb_build_array(jsonb_build_object(
         'jornada', 'entre_semana', 'turno', 'vespertino', 'papelInicio', '14:00', 'papelFin', '20:30', 'primera', '15:00',
         'fin', '20:30', 'segundo', '16:00')));
  assert pg_temp.horas(pg_temp.k('q4')) = '16:00–17:59', pg_temp.horas(pg_temp.k('q4'));
  -- Volver a heredar.
  perform app.fn_mesa_guardar_horario(pg_temp.k('s1'), null);
  assert pg_temp.horas(pg_temp.k('q4')) = '17:00–18:59', pg_temp.horas(pg_temp.k('q4'));
end $$;

-- ── 10. La vecina no ve ni toca nada de A ──────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  t text;
begin
  perform pg_temp.como(pg_temp.u('df'));
  r := app.mesa_semana(pg_temp.d(0, 'a2'));
  assert not exists (select from jsonb_array_elements(r -> 'salas') x
                      where x ->> 'id' in (pg_temp.k('s1')::text, pg_temp.k('s2')::text, pg_temp.k('s3')::text)), r::text;
  assert not (r::text like '%' || pg_temp.k('q2')::text || '%');
  assert jsonb_array_length(app.mesa_cola()) = 0;
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente', pg_temp.k('p6'),
                                 pg_temp.k('sb'), pg_temp.d(1, 'a2'), 'matutino')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente', pg_temp.k('p6'),
                                 pg_temp.k('s1'), pg_temp.d(1), 'matutino')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_mover(%L, null, %L, %L, %L, 1::smallint)', pg_temp.k('q2'),
                                 pg_temp.k('sb'), pg_temp.d(1, 'a2'), 'matutino')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_liberar(%L)', pg_temp.k('q2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_duracion(%L, null, 60)', pg_temp.k('q2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_requisitos(%L, %L, %L)', 'pendiente', pg_temp.k('p6'), '{"donadores": 1}'))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_responder_propuesta(%L, true)', pg_temp.k('q7'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_responder_peticion(%L, true)', pg_temp.k('k1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_pedir_lugar(%L, %L, %L)', pg_temp.k('q2'), 'pendiente', pg_temp.k('p6')))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_llegue(%L)', pg_temp.u('a8'))) like 'P0002:%';
  -- El jefe de B (moderador de B) tampoco.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  foreach t in array array[
    format('select app.fn_mesa_autorizar(%L, true)', pg_temp.k('sol')),
    format('select app.fn_mesa_presente(%L, %L, true)', pg_temp.u('a8'), pg_temp.u('ca')),
    format('select app.mesa_presentes(%L)', pg_temp.u('a8')),
    format('select app.mesa_acta_datos(%L)', pg_temp.u('a8')),
    format('select app.mesa_compromisos(%L)', pg_temp.u('a8')),
    format('select app.fn_mesa_guardar_servicio(%L, %L)', pg_temp.sh('a1', 'CG'), '{"icono": null}'),
    format('select app.fn_mesa_guardar_horario(%L, null)', pg_temp.k('s1')),
    format('select app.fn_mesa_no_listo(%L, %L)', pg_temp.k('q2'), 'se_queda'),
    format('select app.fn_mesa_decidir(%L)', pg_temp.k('q7')),
    format('select app.fn_mesa_adelantar(%L, %L, true)', 'pendiente', pg_temp.k('p6')),
    format('select app.fn_mesa_mover(%L, null, %L, %L, %L, 1::smallint)', pg_temp.k('q2'), pg_temp.k('sb'),
           pg_temp.d(1, 'a2'), 'matutino'),
    format('select app.fn_mesa_guardar_compromiso(null, %L)', jsonb_build_object('ciclo_id', pg_temp.u('a8'), 'general', true,
           'responsable_servicio_hospital_id', pg_temp.sh('a2', 'BS'), 'texto', 'X', 'para_fecha', pg_temp.d(1)))] loop
    assert pg_temp.error_de(t) like 'P0002:%', t || ' → ' || pg_temp.error_de(t);
  end loop;
  assert jsonb_array_length(app.mesa_cola(pg_temp.sh('a1', 'CG'))) = 0;
  assert jsonb_array_length(app.mesa_bandeja() -> 'porAutorizar') = 0;
  -- Sin lectura directa de las tablas de la mesa.
  foreach t in array array['mesa_horarios', 'mesa_bloqueos', 'mesa_cirugia_datos', 'mesa_peticiones', 'mesa_registro',
                           'mesa_impresiones'] loop
    assert pg_temp.error_de('select count(*) from public.' || t) like '42501:%', t;
  end loop;
end $$;

rollback;
