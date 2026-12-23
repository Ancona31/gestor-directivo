-- Prueba de 1244 («Cama o externo»): la procedencia del formulario corto llega a la cirugía al
-- apartarle lugar, se edita, la completa el moderador y se sabe sola en los servicios con Argus.
-- Dos unidades (las de 1151): la vecina no ve ni toca nada.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001252' || n)::uuid $$;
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
  select jsonb_build_object('paciente', paciente, 'nss', '9800001252', 'agregado', '1F1980OR',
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1244', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1244', 'America/Tijuana');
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98125205');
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
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800125213'), '1M1990OR', 'Externa Ficticia Uno');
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


do $$
declare
  v text;
  r jsonb;
begin
  -- Se normaliza; lo que no es una cama ni «externo» se rechaza.
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.guardar('p1', (app.fn_anotar_pendiente(pg_temp.corta('Paciente Uno', 60)
                                 || '{"procedencia": " cama  218b "}') ->> 'id')::uuid);
  perform pg_temp.guardar('p2', (app.fn_anotar_pendiente(pg_temp.corta('Paciente Dos', 60)
                                 || '{"procedencia": "externo"}') ->> 'id')::uuid);
  perform pg_temp.guardar('p3', (app.fn_anotar_pendiente(pg_temp.corta('Paciente Tres', 60)) ->> 'id')::uuid);
  assert (pg_temp.pend(pg_temp.k('p1'))).procedencia = 'Cama 218B', (pg_temp.pend(pg_temp.k('p1'))).procedencia;
  assert (pg_temp.pend(pg_temp.k('p2'))).procedencia = 'Externo';
  assert (pg_temp.pend(pg_temp.k('p3'))).procedencia is null, 'sin dato, sin inventar';
  v := pg_temp.error_de(format('select app.fn_anotar_pendiente(%L)',
         pg_temp.corta('Paciente Cuatro', 60) || jsonb_build_object('procedencia', repeat('9', 30))));
  assert v = '22023: Revisa la cama del paciente', v;
  -- Editar la cambia; la lectura del médico la trae.
  perform app.fn_editar_pendiente(pg_temp.k('p1'), pg_temp.corta('Paciente Uno', 60) || '{"procedencia": "Cama 301"}');
  r := app.colegiada_mis_pendientes();
  assert jsonb_path_exists(r, '$.pendientes[*] ? (@.procedencia == "Cama 301")'), r::text;
  -- Al apartarle lugar pasa a la cirugía de la mesa.
  for v in select unnest(array['p1', 'p2', 'p3']) loop
    perform app.fn_mesa_requisitos('pendiente', pg_temp.k(v), '{"vpo": true, "vpa": true, "labs": true}');
  end loop;
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.d(0), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.d(0), 'matutino', 2::smallint);
  perform pg_temp.guardar('q3', (r ->> 'programacion_id')::uuid);
  -- Solo el moderador la completa después; nunca el médico ni la unidad vecina.
  assert pg_temp.error_de(format('select app.fn_mesa_poner_procedencia(%L, %L)', pg_temp.k('q3'), 'Externo')) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_mesa_poner_procedencia(%L, %L)', pg_temp.k('q3'), 'Externo')) like 'P0002:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_poner_procedencia(pg_temp.k('q3'), '115');
  assert r ->> 'procedencia' = 'Cama 115', r::text;
  assert (pg_temp.pend(pg_temp.k('p3'))).procedencia = 'Cama 115', 'si se libera, la pendiente la conserva';
end $$;
reset role;

do $$
declare
  p public.programaciones_quirofano;
begin
  p := pg_temp.prog(pg_temp.k('q1'));
  assert app.mesa_procedencia(p) = 'Cama 301';
  assert (select o.procedencia from public.cirugias_otros_servicios o where o.id = p.cirugia_otro_id) = 'Cama 301';
  -- La mesa la da solo a quien ve el nombre.
  assert app.mesa_cirugia_json(p, true) ->> 'procedencia' = 'Cama 301';
  assert app.mesa_cirugia_json(p, false) ->> 'procedencia' is null;
  -- De Argus: la externa, «Externo» (no se captura).
  p.cirugia_otro_id := null;
  p.cirugia_id := pg_temp.u('c1');
  assert app.mesa_procedencia(p) = 'Externo';
end $$;

rollback;
