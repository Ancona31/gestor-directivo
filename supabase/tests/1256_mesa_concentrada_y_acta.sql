-- Pruebas de 1256 y 1257: la lista de todas las cirugías de la semana (app.mesa_cirugias) y lo que gana
-- el acta para su anexo semanal. El moderador recibe todos los servicios de su unidad; cada jefe, solo
-- el suyo (lo pone la base); el servicio de apoyo y el médico de base, 42501. Diagnóstico y procedimiento
-- con código + complemento, procedencia (o nula), cama, operadas, suspendidas con su motivo y por
-- autorizar; turno que se llena por duración = completo. El acta congelada lleva versión 2, cirujano,
-- edad y turnos abiertos; una de antes se devuelve tal cual. Dos unidades: la vecina no ve nada de A.
-- Datos ficticios; nada depende de la hora del día.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001256' || n)::uuid $$;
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
  select jsonb_build_object('paciente', paciente, 'nss', '9800001256', 'agregado', '1F1980OR',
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1256', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1256', 'America/Tijuana');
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98125605');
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
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800125613'), '1M1990OR', 'Externa Ficticia Uno');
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

reset role;
create or replace function pg_temp.acta(ciclo uuid) returns public.colegiada_actas
language sql stable security definer as $$
  select * from public.colegiada_actas a where a.ciclo_id = ciclo and a.tipo = 'acta'
$$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- Lo que se pone a mano (como lo dejan Piso, el cierre y la suspensión): un paciente de piso ya operado y
-- uno suspendido, de Ortopedia A, y una cirugía en B el mismo día.
reset role;
do $$
declare
  v_sh uuid := (select id from public.servicios_hospital where unidad_id = pg_temp.u('a1') and servicio_argus_id = pg_temp.u('b1') and quitado_en is null);
  v_shb uuid := (select id from public.servicios_hospital where unidad_id = pg_temp.u('a2') and servicio_argus_id = pg_temp.u('b2') and quitado_en is null);
  h timestamptz;
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo) values
    (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9800125621'), '2F1944OR', 'Operada Ficticia Piso', 'F'),
    (pg_temp.u('73'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9800125639'), '1M1970OR', 'Suspendido Ficticio Dos', null),
    (pg_temp.u('74'), pg_temp.u('a2'), pg_temp.u('b2'), app.normalizar_nss('9800125647'), '1M1970OR', 'Vecino Ficticio', null);
  insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso, edad_al_ingreso,
                                diagnostico_cie10, diagnostico_texto)
  values (pg_temp.u('82'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), gen_random_uuid(), '302', 'urgencias', 82, 'S72.0', 'Garden IV izquierda');
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto, cirujano_id) values
    (pg_temp.u('92'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), pg_temp.u('82'), 'piso', '81.52', 'Bipolar izquierda', null, null, pg_temp.u('e1')),
    (pg_temp.u('93'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('73'), null, 'externa', '81.54', 'Rodilla derecha', 'M17.1', 'Grado IV derecha', pg_temp.u('e1')),
    (pg_temp.u('94'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('74'), null, 'externa', '81.54', 'Rodilla vecina', 'M17.1', 'Vecino', pg_temp.u('e2'));
  h := (pg_temp.d(1) + time '08:00') at time zone 'America/Mexico_City';
  insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado, espacio, origen) values
    (pg_temp.u('62'), pg_temp.u('a1'), pg_temp.u('b1'), v_sh, pg_temp.k('s2'), pg_temp.d(1), 'matutino', h, h + interval '150 min', pg_temp.u('92'), 'programada', 1, 'apartado'),
    (pg_temp.u('63'), pg_temp.u('a1'), pg_temp.u('b1'), v_sh, pg_temp.k('s2'), pg_temp.d(1), 'matutino', h + interval '150 min', h + interval '270 min', pg_temp.u('93'), 'programada', 2, 'apartado');
  update public.cirugias set estado = 'programada' where id in (pg_temp.u('92'), pg_temp.u('93'));
  h := (pg_temp.d(1, 'a2') + time '08:00') at time zone 'America/Tijuana';
  insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado, espacio, origen) values
    (pg_temp.u('64'), pg_temp.u('a2'), pg_temp.u('b2'), v_shb, pg_temp.k('sb'), pg_temp.d(1, 'a2'), 'matutino', h, h + interval '60 min', pg_temp.u('94'), 'programada', 1, 'apartado');
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where id = pg_temp.u('63');
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa, detalle, registrada_por, via)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('93'), pg_temp.u('63'), 'suspendida', c.grupo, c.clave, 'Detalle ficticio', pg_temp.u('e1'), 'mano'
    from app.causas_oficiales() c where c.clave = 'falta_insumos';
end $$;
create or replace function pg_temp.fila(r jsonb, prog uuid) returns jsonb
language sql immutable as $$ select z from jsonb_array_elements(r -> 'cirugias') z where z ->> 'programacionId' = prog::text $$;
create or replace function pg_temp.completa_realizada(c uuid) returns void
language sql security definer as $$ update public.cirugias set estado = 'realizada' where id = c $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- ── 1. La lista: todos para el moderador, solo lo suyo para cada jefe ──────────────────────────
do $$
declare
  r jsonb;
  x jsonb;
  s1 uuid := pg_temp.k('s1');
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.anotar('p1', 'Paciente Uno', 60);
  perform pg_temp.anotar('p2', 'Paciente Dos', 330);
  perform pg_temp.anotar('p3', 'Paciente Tres', 90);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), s1, pg_temp.d(0), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), s1, pg_temp.d(0), 'vespertino', 1::smallint);
  perform pg_temp.guardar('q2', (r ->> 'programacion_id')::uuid);

  -- Urología (nombre y PIN): lo suyo con nombres y nada de Ortopedia.
  r := app.mesa_cirugias(pg_temp.d(0));
  assert r ->> 'alcance' = 'servicio' and r ->> 'servicioHospitalId' = pg_temp.sh('a1', 'URO')::text, r::text;
  assert jsonb_array_length(r -> 'cirugias') = 2, r::text;
  assert not exists (select from jsonb_array_elements(r -> 'cirugias') z where z ->> 'servicioHospitalId' <> pg_temp.sh('a1', 'URO')::text);
  x := pg_temp.fila(r, pg_temp.k('q1'));
  assert x -> 'paciente' ->> 'nombre' = 'Paciente Uno' and x -> 'paciente' ->> 'iniciales' = 'P.U.', x::text;
  assert x ->> 'inicio' = '08:00' and x ->> 'fin' = '08:59' and x ->> 'sala' = 'Sala 1' and x ->> 'turno' = 'matutino', x::text;
  assert x ->> 'codigo' = '55.04' and x ->> 'complemento' = 'Nefrolitotomía ficticia', x::text;
  assert x -> 'diagnostico' = '{"codigo": "N20.0", "texto": "Litiasis renal ficticia"}'::jsonb, x::text;
  assert x ->> 'cirujano' = 'Dr. Prueba Ficticio' and x ->> 'estado' = 'apartada', x::text;
  assert not (x ->> 'turnoCompleto')::boolean, x::text;
  -- Un servicio sin Argus que no anotó de dónde viene: nula, sin inventarla.
  assert x -> 'procedencia' = 'null'::jsonb and x -> 'cama' = 'null'::jsonb, x::text;
  -- 330 min llenan el vespertino (15:00–20:30) sin marcarlo: cuenta como completo.
  assert (pg_temp.fila(r, pg_temp.k('q2')) ->> 'turnoCompleto')::boolean, r::text;

  -- La jefa de Cirugía general: nada (no tiene cirugías); el moderador (jefe del anfitrión): todas.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.mesa_cirugias(pg_temp.d(0));
  assert r ->> 'alcance' = 'servicio' and jsonb_array_length(r -> 'cirugias') = 0, r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.completa_realizada(pg_temp.u('92'));
  r := app.mesa_cirugias(pg_temp.d(0));
  assert r ->> 'alcance' = 'todos' and jsonb_array_length(r -> 'cirugias') = 4, r::text;
  x := pg_temp.fila(r, pg_temp.u('62'));
  assert x ->> 'estado' = 'operada' and x ->> 'procedencia' = 'piso' and x ->> 'cama' = '302', x::text;
  assert x -> 'diagnostico' = '{"codigo": "S72.0", "texto": "Garden IV izquierda"}'::jsonb, 'el de la estancia si la cirugía no lo trae';
  assert x -> 'paciente' ->> 'sexo' = 'F' and x ->> 'cirujano' = 'Jefe Ortopedia A', x::text;
  x := pg_temp.fila(r, pg_temp.u('63'));
  assert x ->> 'estado' = 'suspendida' and x ->> 'procedencia' = 'externa' and x -> 'cama' = 'null'::jsonb, x::text;
  assert x ->> 'nota' like '%Detalle ficticio' and x -> 'paciente' ->> 'sexo' = 'M', x::text;
  -- Otra semana: vacía. No es lunes: dato inválido.
  assert jsonb_array_length(app.mesa_cirugias(pg_temp.d(7)) -> 'cirugias') = 0;
  assert pg_temp.error_de(format('select app.mesa_cirugias(%L)', pg_temp.d(1))) like '22023:%';
  assert pg_temp.error_de('select app.mesa_cirugias(null)') like '22023:%';
  -- El servicio de apoyo y el médico de base no la ven.
  perform pg_temp.como(pg_temp.u('de'));
  assert pg_temp.error_de(format('select app.mesa_cirugias(%L)', pg_temp.d(0))) like '42501:%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.mesa_cirugias(%L)', pg_temp.d(0))) like '42501:%';
end $$;

-- Con la columna de 1252 (programación oficial), la que anotó el servicio: externo o su cama.
reset role;
create or replace function pg_temp.poner_procedencia(prog uuid, v text) returns void
language plpgsql security definer as $$
begin
  execute format('update public.cirugias_otros_servicios set procedencia = %L where id = %L', v,
                 (select p.cirugia_otro_id from public.programaciones_quirofano p where p.id = prog));
end $$;
alter table public.cirugias_otros_servicios add column if not exists procedencia text;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  x jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.poner_procedencia(pg_temp.k('q1'), 'Cama 302 B');
  x := pg_temp.fila(app.mesa_cirugias(pg_temp.d(0)), pg_temp.k('q1'));
  assert x ->> 'procedencia' = 'piso' and x ->> 'cama' = '302 B', x::text;
  perform pg_temp.poner_procedencia(pg_temp.k('q1'), 'Externo');
  x := pg_temp.fila(app.mesa_cirugias(pg_temp.d(0)), pg_temp.k('q1'));
  assert x ->> 'procedencia' = 'externa' and x -> 'cama' = 'null'::jsonb, x::text;
end $$;

-- ── 2. El acta: versión 2, con cirujano, edad y turnos abiertos ────────────────────────────────
reset role;
update public.colegiada_ciclos set junta_en = now() - interval '1 minute' where id = pg_temp.u('a8');
set local role authenticated;
do $$
declare
  a public.colegiada_actas;
  r jsonb;
  x jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_acta_datos(pg_temp.u('a8'));
  assert (r ->> 'version')::int = 2 and not (r ->> 'congelada')::boolean, r::text;
  perform app.fn_cerrar_colegiada(pg_temp.u('a8'));
  a := pg_temp.acta(pg_temp.u('a8'));
  r := a.contenido -> 'mesa';
  x := (select z from jsonb_array_elements(r -> 'cirugias') z where z ->> 'servicio' = 'URO');
  assert (x ->> 'conteo')::int = 2, r -> 'cirugias';
  assert x -> 'lista' -> 0 ->> 'cirujano' = 'Dr. Prueba Ficticio' and x -> 'lista' -> 0 ? 'edad'
     and x -> 'lista' -> 0 ->> 'salaId' = pg_temp.k('s1')::text and (x -> 'lista' -> 0 ->> 'inicioMin')::int = 480, x::text;
  assert not (x -> 'lista' -> 0 ->> 'turnoCompleto')::boolean and (x -> 'lista' -> 1 ->> 'turnoCompleto')::boolean, x::text;
  assert exists (select from jsonb_array_elements(r -> 'semana') z
                  where z ->> 'turno' = 'vespertino' and z ->> 'servicio' = 'URO' and (z ->> 'turnoCompleto')::boolean), r -> 'semana';
  -- La operada sigue en la semana; la suspendida no.
  x := (select z from jsonb_array_elements(r -> 'cirugias') z where z ->> 'servicioHospitalId' <> pg_temp.sh('a1', 'URO')::text);
  assert (x ->> 'conteo')::int = 1 and (x -> 'lista' -> 0 ->> 'edad')::int = 82, x::text;
  -- Abiertos: los de las salas de la unidad en los días que reparte.
  assert r -> 'turnos' @> jsonb_build_array(jsonb_build_object('fecha', pg_temp.d(0), 'salaId', pg_temp.k('s1'), 'turno', 'matutino')), r -> 'turnos';
  assert not exists (select from jsonb_array_elements(r -> 'turnos') z where z ->> 'salaId' = pg_temp.k('sb')::text);
  -- Todo lo de 1175 sigue.
  assert r ? 'asistentes' and r ? 'fuera' and r ? 'firmas' and r ? 'compromisosNuevos' and r -> 'encabezado' ->> 'numero' = a.numero;
end $$;

-- Después del cierre: lo que cambie queda por autorizar en la lista y no toca el acta congelada.
do $$
declare
  r jsonb;
  v_antes jsonb := (pg_temp.acta(pg_temp.u('a8'))).contenido;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_liberar(pg_temp.k('q1'));
  r := app.mesa_cirugias(pg_temp.d(0));
  assert pg_temp.fila(r, pg_temp.k('q1')) ->> 'estado' = 'por_autorizar'
     and pg_temp.fila(r, pg_temp.k('q1')) ->> 'nota' = 'Pide liberar el lugar después del cierre', r::text;
  assert pg_temp.fila(r, pg_temp.k('q2')) ->> 'estado' = 'programada', r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_autorizar((pg_temp.solicitud(pg_temp.k('q1'))).id, true);
  assert pg_temp.fila(app.mesa_cirugias(pg_temp.d(0)), pg_temp.k('q1')) is null, 'liberada: ya no sale';
  assert (pg_temp.acta(pg_temp.u('a8'))).contenido = v_antes, 'el acta es un documento cerrado';
end $$;

-- Un acta de antes de 1257 (sin versión) se devuelve como se guardó: nada se le completa.
reset role;
do $$
declare
  v uuid := gen_random_uuid();
begin
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en, cerrada_en, cerrada_por)
  select v, pg_temp.u('a1'), pg_temp.u('b1'), j.id, pg_temp.d(-14), daterange(pg_temp.d(-14), pg_temp.d(-7)),
         now() - interval '15 days', now() - interval '14 days', now() - interval '13 days', now() - interval '14 days', pg_temp.u('e1')
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
  perform pg_temp.guardar('ciclo_viejo', v);
  if (pg_temp.acta(v)).id is null then
    insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en, generada_por, generada_en)
    values (pg_temp.u('a1'), pg_temp.u('b1'), v, 'acta', '90/2020',
            '{"formato": "mesa", "mesa": {"encabezado": {"numero": "90/2020"}, "semana": [], "cirugias": []}}',
            now() - interval '14 days', pg_temp.u('e1'), now() - interval '14 days');
  end if;
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_acta_datos(pg_temp.k('ciclo_viejo'));
  assert (r ->> 'congelada')::boolean and not r ? 'version' and not r ? 'turnos', r::text;
end $$;

-- ── 3. La vecina (B) solo ve lo suyo ──────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := app.mesa_cirugias(pg_temp.d(0, 'a2'));
  assert r ->> 'alcance' = 'todos' and jsonb_array_length(r -> 'cirugias') = 1
     and r -> 'cirugias' -> 0 ->> 'programacionId' = pg_temp.u('64')::text, r::text;
  assert pg_temp.error_de(format('select app.mesa_acta_datos(%L)', pg_temp.u('a8'))) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('df'));
  assert jsonb_array_length(app.mesa_cirugias(pg_temp.d(0, 'a2')) -> 'cirugias') = 0;
  -- El moderador de A no ve la de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.fila(app.mesa_cirugias(pg_temp.d(0)), pg_temp.u('64')) is null;
end $$;

-- ── 4. Las internas no se ejecutan desde la app; la lista no recibe unidad ni servicio ─────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.mesa_acta_contenido(uuid, uuid, text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.mesa_acta_contenido_1175(uuid, uuid, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.mesa_cirugias(date)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.mesa_cirugias(date)', 'EXECUTE');
end $$;

rollback;
