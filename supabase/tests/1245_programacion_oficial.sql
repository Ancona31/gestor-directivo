-- Prueba de 1245–1247 (programación oficial): lo que se libera cada día (lunes a jueves, viernes,
-- lunes festivo, a deshoras), la copia inmutable y sus versiones, los cambios contra la copia, el
-- anestesiólogo, el papel, el aviso, y que liberar publica el día de cada servicio. Dos unidades (las de
-- 1151, en zonas distintas): la vecina no ve ni toca nada, y su reloj es el suyo.
-- El reloj es app.oficial_ahora, que aquí lee un ajuste de la prueba (se deshace con ella).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001253' || n)::uuid $$;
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
  select jsonb_build_object('paciente', paciente, 'nss', '9800001253', 'agregado', '1F1980OR',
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1245', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1245', 'America/Tijuana');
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98125305');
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
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800125313'), '1M1990OR', 'Externa Ficticia Uno');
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


reset role;
create or replace function app.oficial_ahora(p_unidad uuid) returns timestamptz
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(nullif(current_setting('pruebas.ahora', true), '')::timestamptz, now())
$$;
-- Son las «hora» del día n (lunes = 0) en la unidad A.
create or replace function pg_temp.son(n integer, hora text) returns void
language sql security definer as $$
  select set_config('pruebas.ahora', ((pg_temp.d(n) + hora::time) at time zone 'America/Mexico_City')::text, true)
$$;
create or replace function pg_temp.dias(variadic n integer[]) returns date[]
language sql stable as $$ select array(select pg_temp.d(x) from unnest(n) x order by 1) $$;
create or replace function pg_temp.dia(n integer) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.mesa_oficial(pg_temp.d(n)) -> 'dias') x where x ->> 'fecha' = pg_temp.d(n)::text
$$;
create or replace function pg_temp.paquete() returns date[]
language sql stable security definer as $$ select t.paquete from app.oficial_momento(pg_temp.u('a1')) t $$;
create or replace function pg_temp.copia(n integer, v integer) returns public.mesa_liberaciones
language sql stable security definer as $$
  select * from public.mesa_liberaciones x where x.unidad_id = pg_temp.u('a1') and x.fecha = pg_temp.d(n) and x.version = v
$$;
create or replace function pg_temp.publicadas(servicio uuid, n integer) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.publicaciones_dia x where x.servicio_id = servicio and x.fecha = pg_temp.d(n)
$$;
create or replace function pg_temp.papel(n integer, v integer default null) returns jsonb
language sql as $$ select app.fn_mesa_papel_oficial(array[pg_temp.d(n)], v) -> 'dias' -> 0 $$;
create or replace function pg_temp.fila(filas jsonb, quien text) returns jsonb
language sql immutable as $$ select x from jsonb_array_elements(filas) x where x ->> 'paciente' = quien $$;
grant execute on all functions in schema pg_temp to public;

-- Ningún festivo de fábrica se mete en las semanas de la prueba (corre cualquier día del año).
insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  select pg_temp.u('a1'), pg_temp.u('b1'), f.fecha, f.nombre, 'quitado'
    from app.festivos_de_unidad(pg_temp.u('a1'), pg_temp.d(-7), pg_temp.d(21)) f;

-- Cirugías confirmadas: tres del formulario corto y una de Argus (Cirugía general); una urgencia.
set local role authenticated;
do $$
declare
  v text;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  for v in select unnest(array['p1', 'p2', 'p3']) loop
    perform pg_temp.guardar(v, (app.fn_anotar_pendiente(pg_temp.corta('Paciente ' || v, 60)
                                 || jsonb_build_object('procedencia', case when v = 'p1' then 'Cama 218' end)) ->> 'id')::uuid);
    perform app.fn_mesa_requisitos('pendiente', pg_temp.k(v), '{"vpo": true, "vpa": true, "labs": true}');
  end loop;
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.d(1), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.d(1), 'matutino', 2::smallint);
  perform pg_temp.guardar('q2', (r ->> 'programacion_id')::uuid);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p3'), pg_temp.k('s2'), pg_temp.d(5), 'matutino', 1::smallint);
  perform pg_temp.guardar('q3', (r ->> 'programacion_id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_mesa_apartar('cirugia', pg_temp.u('c1'), pg_temp.k('s2'), pg_temp.d(1), 'vespertino', 1::smallint, false, 90);
  perform pg_temp.guardar('qc', (r ->> 'programacion_id')::uuid);
end $$;
reset role;
do $$
begin
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set estado = 'programada' where unidad_id = pg_temp.u('a1');
  -- Una en la sala propia de Ginecología y una urgencia con lugar en la sala.
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9)
  values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'urgencia', '55.04');
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s2'), pg_temp.d(1), 'nocturno',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(1), 1300), app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(1), 1360),
          pg_temp.u('c9'), 'programada');
  perform set_config('app.mesa_escribe', '', true);
end $$;

-- ── 1. Qué se libera y cuándo ───────────────────────────────────────────────────────────────────
do $$
declare
  t record;
begin
  perform pg_temp.son(0, '09:00');
  assert pg_temp.paquete() = pg_temp.dias(1), 'lunes: el martes';
  perform pg_temp.son(3, '14:00');
  assert pg_temp.paquete() = pg_temp.dias(4), 'jueves: el viernes';
  perform pg_temp.son(4, '14:00');
  assert pg_temp.paquete() = pg_temp.dias(5, 6, 7), 'viernes: sábado, domingo y lunes';
  perform pg_temp.son(5, '10:00');
  assert pg_temp.paquete() = pg_temp.dias(5, 6, 7), 'sábado: lo que el viernes no se liberó';
  -- Lunes festivo: el viernes libera hasta el martes.
  insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.d(7), 'Festivo de prueba', 'agregado')
  on conflict (unidad_id, fecha) where anulado_en is null do update set cambio = 'agregado', nombre = 'Festivo de prueba';
  perform pg_temp.son(4, '14:00');
  assert pg_temp.paquete() = pg_temp.dias(5, 6, 7, 8), pg_temp.paquete()::text;
  -- Viernes festivo: el jueves libera del viernes al lunes… que aquí también es festivo: al martes.
  insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.d(4), 'Otro festivo de prueba', 'agregado')
  on conflict (unidad_id, fecha) where anulado_en is null do update set cambio = 'agregado', nombre = 'Otro festivo de prueba';
  perform pg_temp.son(3, '14:00');
  assert pg_temp.paquete() = pg_temp.dias(4, 5, 6, 7, 8), pg_temp.paquete()::text;
  update public.festivos set anulado_en = now() where unidad_id = pg_temp.u('a1') and fecha = pg_temp.d(4) and anulado_en is null;
  -- A las 13:59:59 todavía no; a las 14:00 sí. Y la hora es la de la unidad: en la vecina (Tijuana)
  -- son las 12 cuando aquí son las 14.
  perform pg_temp.son(0, '13:59:59');
  select * into t from app.oficial_momento(pg_temp.u('a1'));
  assert t.hasta = pg_temp.d(0), 'antes de las 14:00 solo lo de hoy';
  perform pg_temp.son(0, '14:00');
  select * into t from app.oficial_momento(pg_temp.u('a1'));
  assert t.hasta = pg_temp.d(1) and t.minuto = 840;
  select * into t from app.oficial_momento(pg_temp.u('a2'));
  assert t.minuto < 840 and t.corte < t.hoy, 'la vecina va con su reloj';
end $$;

-- ── 2. Borrador, faltantes, permisos y aviso ────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
  x jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.son(0, '13:00');
  assert pg_temp.error_de(format('select app.fn_mesa_liberar_oficial(%L)', pg_temp.dias(1))) = 'P0001: Todavía no es hora de liberar ese día';
  assert app.mesa_avisos() = '[]'::jsonb, 'antes de las 14:00 no avisa';
  r := pg_temp.dia(1);
  assert not (r ->> 'liberable')::boolean and jsonb_array_length(r -> 'versiones') = 0;
  -- Las cuatro, por sala, turno y hora; la urgencia no.
  assert (select string_agg(f ->> 'paciente', ' · ' order by n) from jsonb_array_elements(r -> 'filas') with ordinality z (f, n))
         = 'Paciente p1 · Paciente p2 · Externa Ficticia Uno', r::text;
  x := pg_temp.fila(r -> 'filas', 'Paciente p1');
  assert x ->> 'procedencia' = 'Cama 218' and x ->> 'sexo' = 'F' and x ->> 'cie10' = 'N20.0' and x ->> 'cie9' = '55.04'
         and x ->> 'diagnostico' = 'Litiasis renal ficticia' and x ->> 'servicio' = 'URO' and x -> 'faltan' = '[]'::jsonb
         and x ->> 'horarioTurno' like '__:__–__:__', x::text;
  assert pg_temp.fila(r -> 'filas', 'Paciente p2') -> 'faltan' = '["cama"]'::jsonb;
  x := pg_temp.fila(r -> 'filas', 'Externa Ficticia Uno');
  assert x ->> 'procedencia' = 'Externo' and x ->> 'sexo' = 'M' and x -> 'faltan' @> '["cirujano", "CIE-10", "diagnóstico"]', x::text;
  -- Sin nombre del catálogo donde falta el complemento.
  assert x -> 'procedimiento' = 'null'::jsonb, x::text;
  -- El borrador se imprime a cualquier hora y lo dice.
  x := pg_temp.papel(1);
  assert x -> 'version' = 'null'::jsonb and jsonb_array_length(x -> 'filas') = 3, x::text;
  -- A las 14:00, el aviso (con lo que falta) y «Listo».
  perform pg_temp.son(0, '14:00');
  r := app.mesa_avisos();
  assert r -> 0 ->> 'tipo' = 'mesa_oficial' and r -> 0 ->> 'titulo' = 'Libera la programación de mañana'
         and r -> 0 ->> 'cuerpo' like '%1 cirugía sin cama%' and r -> 0 ->> 'dia' = pg_temp.d(1)::text, r::text;
  -- «Listo»: el del viernes ya no lo ve esta persona.
  perform pg_temp.son(4, '14:00');
  r := app.mesa_avisos();
  assert r -> 0 ->> 'titulo' = 'Libera la jornada acumulada', r::text;
  assert app.fn_mesa_avisos_vistos(array[(r -> 0 ->> 'id')::uuid]) = 1;
  assert app.mesa_avisos() = '[]'::jsonb;
  perform pg_temp.son(0, '14:00');
  assert jsonb_array_length(app.mesa_avisos()) = 1, 'el de otro día es otro';
  -- Los demás ni avisan, ni leen, ni liberan, ni imprimen.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.mesa_avisos() = '[]'::jsonb;
  assert pg_temp.error_de('select app.mesa_oficial()') like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_liberar_oficial(%L)', pg_temp.dias(1))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_papel_oficial(%L)', pg_temp.dias(1))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_version_oficial(%L, 1)', pg_temp.d(1))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_poner_anestesiologo(%L, %L, ''matutino'', null, ''X'')', pg_temp.d(1), pg_temp.k('s1'))) like '42501:%';
end $$;

-- ── 3. Anestesiólogo por turno y por cirugía ────────────────────────────────────────────────────
do $$
declare
  f jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), pg_temp.k('s1'), 'matutino', null, '  Dra. Ana   Ficticia ');
  f := pg_temp.dia(1) -> 'filas';
  assert pg_temp.fila(f, 'Paciente p1') ->> 'anestesiologo' = 'Dra. Ana Ficticia' and pg_temp.fila(f, 'Paciente p2') ->> 'anestesiologo' = 'Dra. Ana Ficticia'
         and pg_temp.fila(f, 'Externa Ficticia Uno') -> 'anestesiologo' = 'null'::jsonb, f::text;
  -- Solo una: otro nombre, o en blanco aunque el turno tenga.
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), null, null, pg_temp.k('q2'), 'Dr. Beto Ficticio');
  assert pg_temp.fila(pg_temp.dia(1) -> 'filas', 'Paciente p2') ->> 'anestesiologo' = 'Dr. Beto Ficticio';
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), null, null, pg_temp.k('q2'), '');
  f := pg_temp.dia(1) -> 'filas';
  assert pg_temp.fila(f, 'Paciente p2') -> 'anestesiologo' = 'null'::jsonb and pg_temp.fila(f, 'Paciente p1') ->> 'anestesiologo' = 'Dra. Ana Ficticia';
  assert app.mesa_oficial(pg_temp.d(1)) -> 'anestesiologos' = '["Dr. Beto Ficticio", "Dra. Ana Ficticia"]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_mesa_poner_anestesiologo(%L, %L, ''matutino'', null, ''X'')', pg_temp.d(1), pg_temp.k('sb'))) like 'P0002:%', 'sala de la vecina';
end $$;

-- ── 4. Liberar: copia, versión, publicación de los servicios ────────────────────────────────────
do $$
declare
  r jsonb;
begin
  r := app.fn_mesa_liberar_oficial(pg_temp.dias(1));
  assert r -> 'dias' -> 0 ->> 'version' = '1', r::text;
  -- Otro toque: la misma.
  assert app.fn_mesa_liberar_oficial(pg_temp.dias(1)) = r;
  r := pg_temp.dia(1);
  assert r -> 'cambios' = '[]'::jsonb and r -> 'versiones' -> 0 ->> 'por' = 'Jefe Ortopedia A' and not (r ->> 'liberable')::boolean, r::text;
  assert (r -> 'versiones' -> 0 ->> 'en')::timestamptz = current_setting('pruebas.ahora')::timestamptz;
  assert app.mesa_avisos() = '[]'::jsonb, 'liberado, el aviso se va solo';
  -- El día de Cirugía general quedó publicado (sin que su jefa hiciera nada); el que no tiene nada, no.
  assert pg_temp.publicadas(pg_temp.u('b3'), 1) = 1 and pg_temp.publicadas(pg_temp.u('b1'), 1) = 0;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.publicaciones_rango(pg_temp.d(1), pg_temp.d(1)) -> 'dias' -> pg_temp.d(1)::text ->> 'version' = '1';
  assert pg_temp.error_de(format('select app.fn_publicar_dia(%L)', pg_temp.d(1))) like '42501:%', 'ya nadie publica a mano';
  -- Sacar versión sin cambios: la misma.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not (app.fn_mesa_version_oficial(pg_temp.d(1), 1) ->> 'nueva')::boolean;
  -- El anestesiólogo no crea versión y sale en la siguiente impresión.
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Externa Ficticia Uno') -> 'anestesiologo' = 'null'::jsonb;
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), pg_temp.k('s2'), 'vespertino', null, 'Dra. Ana Ficticia');
  assert pg_temp.dia(1) -> 'cambios' = '[]'::jsonb;
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Externa Ficticia Uno') ->> 'anestesiologo' = 'Dra. Ana Ficticia';
  -- La cama tampoco (ni pasar de cama a externo o al revés): sale en la siguiente impresión.
  perform app.fn_mesa_poner_procedencia(pg_temp.k('q1'), 'Externo');
  perform app.fn_mesa_poner_procedencia(pg_temp.k('q2'), 'Cama 115');
  assert pg_temp.dia(1) -> 'cambios' = '[]'::jsonb;
  assert not (app.fn_mesa_version_oficial(pg_temp.d(1), 1) ->> 'nueva')::boolean;
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Paciente p1') ->> 'procedencia' = 'Externo';
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Paciente p2') ->> 'procedencia' = 'Cama 115';
end $$;

-- ── 5. Cambios contra la copia y versión 2 ──────────────────────────────────────────────────────
reset role;
do $$
begin
  -- Cirujano y diagnóstico, desde el formulario corto; p2 cambia de turno; la de Argus se va; llega una.
  update public.cirugias_otros_servicios o set cirujano_nombre = 'Dra. Nueva Ficticia', diagnostico_texto = 'Litiasis coraliforme ficticia'
    from public.programaciones_quirofano p where p.id = pg_temp.k('q1') and o.id = p.cirugia_otro_id;
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set turno = 'nocturno', espacio = 1,
         inicio = app.instante_en_unidad(unidad_id, fecha, 1500), fin = app.instante_en_unidad(unidad_id, fecha, 1560)
   where id = pg_temp.k('q2');
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where id = pg_temp.k('qc');
  update public.programaciones_quirofano set fecha = pg_temp.d(1), turno = 'vespertino', sala_id = pg_temp.k('s3'), espacio = 1,
         inicio = app.instante_en_unidad(unidad_id, pg_temp.d(1), 900), fin = app.instante_en_unidad(unidad_id, pg_temp.d(1), 960)
   where id = pg_temp.k('q3');
  perform set_config('app.mesa_escribe', '', true);
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
  x jsonb;
  v1 jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v1 := pg_temp.papel(1);
  assert pg_temp.fila(v1 -> 'filas', 'Paciente p1') ->> 'cirujano' = 'Dr. Prueba Ficticio', 'la copia no se altera';
  r := pg_temp.dia(1) -> 'cambios';
  assert jsonb_array_length(r) = 4, r::text;
  x := pg_temp.fila(r, 'Paciente p1');
  assert x ->> 'tipo' = 'cambio'
         and x ->> 'de' = 'cirujano Dr. Prueba Ficticio; diagnóstico Litiasis renal ficticia'
         and x ->> 'a' = 'Dra. Nueva Ficticia; Litiasis coraliforme ficticia', x::text;
  x := pg_temp.fila(r, 'Paciente p2');
  assert x ->> 'de' = 'Sala 1, matutino, 09:00–09:59' and x ->> 'a' = 'Sala 1, nocturno, 01:00–01:59', x::text;
  assert pg_temp.fila(r, 'Externa Ficticia Uno') ->> 'tipo' = 'quitada';
  assert pg_temp.fila(r, 'Paciente p3') ->> 'tipo' = 'nueva';
  -- La versión 2: marcada, con lo quitado; la 1 se reimprime igual.
  r := app.fn_mesa_version_oficial(pg_temp.d(1), 1);
  assert r ->> 'version' = '2' and (r ->> 'nueva')::boolean;
  assert pg_temp.error_de(format('select app.fn_mesa_version_oficial(%L, 1)', pg_temp.d(1))) = '40001: Otro moderador ya sacó la versión 2';
  r := pg_temp.papel(1);
  assert (r ->> 'cambios')::integer = 4 and jsonb_array_length(r -> 'filas') = 4, r::text;
  assert pg_temp.fila(r -> 'filas', 'Paciente p1') -> 'marca' ->> 'tipo' = 'cambio';
  assert pg_temp.fila(r -> 'filas', 'Externa Ficticia Uno') -> 'marca' = '{"tipo": "quitada"}'::jsonb;
  assert pg_temp.fila(r -> 'filas', 'Paciente p3') ->> 'propiaDe' = 'GyO', 'salas propias incluidas';
  perform app.fn_mesa_poner_anestesiologo(pg_temp.d(1), pg_temp.k('s1'), 'matutino', null, 'Dr. Otro Ficticio');
  perform app.fn_mesa_poner_procedencia(pg_temp.k('q1'), 'Cama 402');
  assert pg_temp.papel(1, 1) = v1, 'la versión 1 sale exactamente igual, también con sus anestesiólogos y sus camas';
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Paciente p1') ->> 'procedencia' = 'Cama 402', 'la vigente, con la cama de ahora';
  assert pg_temp.fila(pg_temp.papel(1) -> 'filas', 'Paciente p1') ->> 'anestesiologo' = 'Dr. Otro Ficticio';
  assert pg_temp.dia(1) -> 'cambios' = '[]'::jsonb;
  assert pg_temp.error_de(format('select pg_temp.papel(1, 9)')) = 'P0002: Esa versión no existe';
  assert pg_temp.publicadas(pg_temp.u('b3'), 1) = 2, 'su hoja cambió: versión 2 también para el servicio';
  -- Un día que ya pasó no se toca.
  perform pg_temp.son(2, '09:00');
  assert pg_temp.error_de(format('select app.fn_mesa_version_oficial(%L, 2)', pg_temp.d(1))) = 'P0001: Ese día ya pasó';
end $$;

-- ── 6. Viernes con lunes festivo: un paquete; días vacíos; «Listo» del aviso ────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.son(4, '14:02');
  -- Sin cirugías por delante no insiste.
  assert app.mesa_avisos() = '[]'::jsonb;
  r := app.mesa_oficial(null);
  assert r -> 'paquete' = to_jsonb(pg_temp.dias(5, 6, 7, 8)) and r -> 'jornada' = r -> 'paquete' and r ->> 'dia' = pg_temp.d(5)::text;
  assert (select array_agg((x ->> 'fecha')::date) from jsonb_array_elements(r -> 'dias') x) @> pg_temp.dias(5, 6, 7, 8);
  r := app.fn_mesa_liberar_oficial(pg_temp.dias(5, 6, 7, 8));
  assert jsonb_array_length(r -> 'dias') = 4;
  assert (pg_temp.copia(7, 1)).contenido ->> 'festivo' = 'Festivo de prueba';
  assert (pg_temp.copia(5, 1)).contenido ->> 'acumulada' = 'true' and (pg_temp.copia(8, 1)).contenido ->> 'acumulada' = 'false';
  assert (pg_temp.copia(6, 1)).contenido -> 'filas' = '[]'::jsonb, 'un día vacío también se libera';
end $$;
-- ── 6b. Liberar publica el día de todos, también del que no tenía cirugías ──────────────────────
reset role;
do $$
declare
  r jsonb;
begin
  assert pg_temp.publicadas(pg_temp.u('b1'), 8) = 0, 'sin cirugías, sin publicación vacía';
  -- La primera cirugía de Ortopedia llega al martes ya liberado.
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
    (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9800125314'), '1M1990OR', 'Primera Ficticia');
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9)
  values (pg_temp.u('d1'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', '55.04');
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s2'), pg_temp.d(8), 'matutino',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(8), 480), app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(8), 540),
          pg_temp.u('d1'), 'programada');
  assert (select x.version = 1 and x.contenido -> 'cirugias' = '[]'::jsonb and x.publicada_en = (pg_temp.copia(8, 1)).liberada_en
            from public.publicaciones_dia x where x.servicio_id = pg_temp.u('b1') and x.fecha = pg_temp.d(8));
  assert (select p.cambio_tras_publicar_en is not null from public.programaciones_quirofano p where p.cirugia_id = pg_temp.u('d1'));
  assert pg_temp.publicadas(pg_temp.u('b3'), 8) = 0 and pg_temp.publicadas(pg_temp.u('b2'), 8) = 0, 'a los demás no los toca';
  -- En un día sin liberar, la primera no publica nada.
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where cirugia_id = pg_temp.u('d1');
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s2'), pg_temp.d(9), 'matutino',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(9), 480), app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d(9), 540),
          pg_temp.u('d1'), 'programada');
  assert pg_temp.publicadas(pg_temp.u('b1'), 9) = 0;
  -- Y si se mueve a uno liberado, también nace.
  update public.programaciones_quirofano set fecha = pg_temp.d(7), inicio = inicio - interval '2 days', fin = fin - interval '2 days'
   where cirugia_id = pg_temp.u('d1') and liberada_en is null;
  perform set_config('app.mesa_escribe', '', true);
  assert pg_temp.publicadas(pg_temp.u('b1'), 7) = 1 and pg_temp.publicadas(pg_temp.u('b1'), 9) = 0;
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  -- Su jefe lo ve publicado, y su cirugía como agregada después.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.publicaciones_rango(pg_temp.d(5), pg_temp.d(8)) -> 'dias';
  assert r -> pg_temp.d(7)::text ->> 'version' = '1' and r -> pg_temp.d(7)::text -> 'cambios' -> 0 ->> 'tipo' = 'nueva', r::text;
  assert not r ? pg_temp.d(5)::text, 'los días sin cirugías no llenan su lectura';
end $$;

-- ── 7. La vecina, la tabla y sus candados ───────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not jsonb_path_exists(app.mesa_oficial(pg_temp.d(1)), '$.dias[*].filas[*]'), 'la vecina no ve nada';
  assert not jsonb_path_exists(app.mesa_oficial(pg_temp.d(1)), '$.dias[*].versiones[*]');
  assert app.mesa_oficial(pg_temp.d(1)) -> 'anestesiologos' = '[]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_mesa_poner_anestesiologo(%L, null, null, %L, ''X'')', pg_temp.d(1), pg_temp.k('q1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select pg_temp.papel(1, 1)')) = 'P0002: Esa versión no existe';
  assert pg_temp.error_de('select count(*) from public.mesa_liberaciones') like '42501:%';
  assert pg_temp.error_de('select count(*) from public.mesa_anestesiologos') like '42501:%';
end $$;
reset role;
do $$
declare
  t text;
begin
  foreach t in array array['mesa_liberaciones', 'mesa_anestesiologos'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert pg_temp.error_de(format('delete from public.%I', t)) like 'P0001:%', t;
  end loop;
  assert pg_temp.error_de('update public.mesa_liberaciones set version = 7') like 'P0001:%';
  assert pg_temp.error_de('update public.mesa_anestesiologos set nombre = ''Otro''') like 'P0001:%';
end $$;

rollback;
