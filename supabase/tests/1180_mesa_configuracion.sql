-- Pruebas de 1180 (mesa de la colegiada, P5): días y turnos de una sala, servicios permitidos y
-- servicios de apoyo nuevos, desde la configuración de la colegiada. Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica). Médico de la colegiada ca
--   (Urología, jefe sin moderar). Salas: S1 colegiada (los tres turnos), S3 fija de Ginecología.
--   Ciclo A8 en la carga (cubre la semana L+14).
--   B (a2): Ortopedia B (b2), la vecina, con su sala SB y su jefe e2 (moderador de su hospital).
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001180' || n)::uuid $$;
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
create or replace function pg_temp.d(n integer, unidad text default 'a1') returns date
language sql stable as $$ select x.lunes + 14 + n from dias x where x.unidad = d.unidad $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.sala(id uuid) returns public.salas
language sql stable security definer as $$ select * from public.salas s where s.id = sala.id $$;
create or replace function pg_temp.tramo(sala uuid, fecha date, turno public.turno_quirurgico) returns text
language sql stable security definer as $$
  select t.asignacion::text from app.tramos_de_la_unidad((select s.unidad_id from public.salas s where s.id = sala),
                                                         fecha, fecha, sala) t where t.turno = tramo.turno
$$;
create or replace function pg_temp.servicio(id uuid) returns public.servicios_hospital
language sql stable security definer as $$ select * from public.servicios_hospital h where h.id = servicio.id $$;
-- La celda de mesa_configuracion_salas de una sala.
create or replace function pg_temp.celda(salas jsonb, sala uuid, dia integer, turno text) returns jsonb
language sql immutable as $$
  select c from jsonb_array_elements(salas) s, jsonb_array_elements(s -> 'celdas') c
   where s ->> 'salaId' = sala::text and (c ->> 'dia')::int = dia and c ->> 'turno' = turno
$$;
-- Todas las casillas abiertas menos las dadas («dia:turno»).
create or replace function pg_temp.abiertas_menos(quitar text[]) returns jsonb
language sql immutable as $$
  select jsonb_agg(jsonb_build_object('dia', d, 'turno', t::text))
    from generate_series(1, 7) d cross join unnest(enum_range(null::public.turno_quirurgico)) t
   where not ((d || ':' || t) = any (quitar))
$$;
create or replace function pg_temp.corta(paciente text, duracion integer) returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001180', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1180', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1180', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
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
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'GyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('a8'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, pg_temp.d(0), daterange(pg_temp.d(0), pg_temp.d(7)),
       now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
  from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;

set local role authenticated;

-- ── 1. Lectura: las 21 casillas, la lista y las cirugías de cada una ─────────────────────────────
do $$
declare
  r jsonb;
  s1 uuid := pg_temp.k('s1');
  s3 uuid := pg_temp.k('s3');
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_configuracion_salas();
  assert jsonb_array_length(r) = 2, r::text;
  assert jsonb_array_length((select s -> 'celdas' from jsonb_array_elements(r) s where s ->> 'salaId' = s1::text)) = 21;
  assert (pg_temp.celda(r, s1, 6, 'nocturno') ->> 'abierto')::boolean, 'la sala 1 abre los tres turnos, toda la semana';
  assert (pg_temp.celda(r, s3, 2, 'matutino') ->> 'abierto')::boolean
         and pg_temp.celda(r, s3, 2, 'matutino') ->> 'servicioHospitalId' = pg_temp.sh('a1', 'GyO')::text;
  assert not (pg_temp.celda(r, s3, 2, 'nocturno') ->> 'abierto')::boolean, 'la fija abre matutino y vespertino';
  assert (select s ->> 'admite' from jsonb_array_elements(r) s where s ->> 'salaId' = s1::text) = 'todos';
  assert (select s ->> 'fijaServicioHospitalId' from jsonb_array_elements(r) s where s ->> 'salaId' = s3::text)
         = pg_temp.sh('a1', 'GyO')::text;
end $$;

-- ── 2. Abrir y cerrar días × turnos ───────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  s1 uuid := pg_temp.k('s1');
  v integer := (pg_temp.sala(pg_temp.k('s1'))).version;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Cierra el lunes nocturno y todo el domingo.
  r := app.fn_mesa_guardar_dias_sala(s1, pg_temp.abiertas_menos(array['1:nocturno', '7:matutino', '7:vespertino', '7:nocturno']), v);
  assert (r ->> 'version')::int > v, r::text;
  assert pg_temp.tramo(s1, pg_temp.d(0), 'nocturno') = 'sin_turno';
  assert pg_temp.tramo(s1, pg_temp.d(6), 'matutino') = 'sin_turno';
  assert pg_temp.tramo(s1, pg_temp.d(1), 'nocturno') = 'colegiada';
  assert not (pg_temp.celda(app.mesa_configuracion_salas(), s1, 1, 'nocturno') ->> 'abierto')::boolean;
  -- Versión vieja: conflicto.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L, %s)', s1,
                                 pg_temp.abiertas_menos('{}'), v)) like 'PT409:%';
  -- Vuelve a abrir el lunes nocturno (queda colegiada).
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.abiertas_menos(array['7:matutino', '7:vespertino', '7:nocturno']));
  assert pg_temp.tramo(s1, pg_temp.d(0), 'nocturno') = 'colegiada';
  -- Solo el matutino toda la semana: la sala ya no opera vespertino ni nocturno.
  perform app.fn_mesa_guardar_dias_sala(s1, (select jsonb_agg(jsonb_build_object('dia', d, 'turno', 'matutino'))
                                               from generate_series(1, 7) d));
  assert (pg_temp.sala(s1)).turnos = '{matutino}'::public.turno_quirurgico[], (pg_temp.sala(s1)).turnos::text;
  assert pg_temp.tramo(s1, pg_temp.d(6), 'matutino') = 'colegiada';
  assert pg_temp.tramo(s1, pg_temp.d(2), 'vespertino') = 'sin_turno';
  -- Y otra vez todo abierto.
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.abiertas_menos('{}'));
  assert pg_temp.tramo(s1, pg_temp.d(2), 'vespertino') = 'colegiada' and pg_temp.tramo(s1, pg_temp.d(0), 'nocturno') = 'colegiada';
  -- La fija también se abre y se cierra aquí (1187: un solo lugar); lo que abre es de su servicio.
  perform app.fn_mesa_guardar_dias_sala(pg_temp.k('s3'), pg_temp.abiertas_menos(array['1:matutino']));
  assert pg_temp.tramo(pg_temp.k('s3'), pg_temp.d(0), 'matutino') = 'sin_turno';
  assert pg_temp.tramo(pg_temp.k('s3'), pg_temp.d(0), 'nocturno') = 'servicio';
  -- Datos malos.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1, '[{"dia": 8, "turno": "matutino"}]'))
         like '22023:%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1,
                                 '[{"dia": 1, "turno": "matutino"}, {"dia": 1, "turno": "matutino"}]')) like '22023:%';
end $$;

-- ── 3. No deja cerrar una casilla con cirugías ────────────────────────────────────────────────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
  v uuid;
  t text;
begin
  perform pg_temp.como(pg_temp.u('da'));
  v := (app.fn_anotar_pendiente(pg_temp.corta('Paciente Uno', 60)) ->> 'id')::uuid;
  perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  perform app.fn_mesa_apartar('pendiente', v, s1, pg_temp.d(1), 'matutino', 1::smallint);
  assert (pg_temp.celda(app.mesa_configuracion_salas(), s1, 2, 'matutino') ->> 'cirugias')::int = 1;
  -- El jefe que no modera no configura.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1, pg_temp.abiertas_menos('{}')))
         like '42501:%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, true, null)', s1)) like '42501:%';
  assert pg_temp.error_de('select app.fn_mesa_agregar_apoyo(''Lavandería'')') like '42501:%';
  -- El moderador no puede cerrar el martes matutino: avisa cuántas y la próxima.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1, pg_temp.abiertas_menos(array['2:matutino'])));
  assert t like 'P0001: No se puede cerrar el mar matutino de la Sala 1: tiene 1 cirugía (la próxima, el mar %',
         t;
  assert pg_temp.tramo(s1, pg_temp.d(1), 'matutino') = 'colegiada', 'nada cambió';
  -- Cerrar otra casilla sí se puede.
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.abiertas_menos(array['3:nocturno']));
  assert pg_temp.tramo(s1, pg_temp.d(2), 'nocturno') = 'sin_turno';
end $$;

-- ── 4. Servicios que pueden usar la sala ──────────────────────────────────────────────────────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_guardar_permitidos(s1, false, jsonb_build_array(pg_temp.sh('a1', 'URO'), pg_temp.sh('a1', 'CG')));
  assert (pg_temp.sala(s1)).admite = 'lista';
  r := app.mesa_configuracion_salas();
  assert (select jsonb_array_length(s -> 'permitidos') from jsonb_array_elements(r) s where s ->> 'salaId' = s1::text) = 2;
  -- Quitar a CG de la lista; queda URO.
  perform app.fn_mesa_guardar_permitidos(s1, false, jsonb_build_array(pg_temp.sh('a1', 'URO')));
  assert (select jsonb_array_length(s -> 'permitidos') from jsonb_array_elements(app.mesa_configuracion_salas()) s
           where s ->> 'salaId' = s1::text) = 1;
  -- Vacía no; un servicio que no opera, no.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', s1, '[]')) like '22023: Elige al menos%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', s1,
                                 jsonb_build_array(pg_temp.sh('a1', 'BS')))) like '22023:%solo asiste%';
  -- Todos otra vez.
  perform app.fn_mesa_guardar_permitidos(s1, true, null);
  assert (pg_temp.sala(s1)).admite = 'todos';
end $$;

-- ── 5. Servicios de apoyo: agregar nuevo y desactivar sin borrar ──────────────────────────────────
do $$
declare
  r jsonb;
  v uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_agregar_apoyo('Lavandería ficticia', 'Lav', 'paquete');
  v := (r ->> 'id')::uuid;
  assert (pg_temp.servicio(v)).responde_compromisos and not (pg_temp.servicio(v)).opera;
  assert (pg_temp.servicio(v)).abreviatura = 'Lav' and (pg_temp.servicio(v)).icono = 'paquete', r::text;
  -- Sin abreviatura: la primera libre; sin icono: el de fábrica (ninguno para esta).
  r := app.fn_mesa_agregar_apoyo('Camillería ficticia');
  assert (pg_temp.servicio((r ->> 'id')::uuid)).abreviatura ~ '^[A-Z]{2,4}$', r::text;
  -- Repetidos.
  assert pg_temp.error_de('select app.fn_mesa_agregar_apoyo(''lavandería ficticia'')') like '23505: Ya hay un servicio%';
  assert pg_temp.error_de('select app.fn_mesa_agregar_apoyo(''Otra'', ''lav'')') like '23505: La abreviatura Lav ya es de%';
  assert pg_temp.error_de('select app.fn_mesa_agregar_apoyo(''Otra'', ''L1'')') like '22023:%';
  assert pg_temp.error_de('select app.fn_mesa_agregar_apoyo(''  '')') like '22023:%';
  -- Quitar = desactivar (no se borra).
  perform app.fn_mesa_guardar_servicio(v, '{"responde_compromisos": false}');
  assert not (pg_temp.servicio(v)).responde_compromisos and (pg_temp.servicio(v)).quitado_en is null;
end $$;

-- ── 6. La vecina no ve ni toca nada ───────────────────────────────────────────────────────────────
do $$
declare
  t text;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := app.mesa_configuracion_salas();
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'salaId' = pg_temp.k('sb')::text, r::text;
  assert not exists (select from public.servicios_hospital h where h.nombre like 'Lavandería%'), 'no ve los servicios de A';
  foreach t in array array[
    format('select app.fn_mesa_guardar_dias_sala(%L, %L)', pg_temp.k('s1'), pg_temp.abiertas_menos('{}')),
    format('select app.fn_mesa_guardar_permitidos(%L, true, null)', pg_temp.k('s1'))] loop
    assert pg_temp.error_de(t) like 'P0002:%', t || ' → ' || pg_temp.error_de(t);
  end loop;
  -- Un servicio de A en la lista de una sala de B: no está en su hospital.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', pg_temp.k('sb'),
                                 jsonb_build_array(pg_temp.sh('a1', 'URO')))) like '22023: Ese servicio no está en el hospital%';
  -- Lo de B sí lo cambia el moderador de B; lo de A quedó igual.
  perform app.fn_mesa_guardar_dias_sala(pg_temp.k('sb'), pg_temp.abiertas_menos(array['1:matutino']));
  assert pg_temp.tramo(pg_temp.k('sb'), pg_temp.d(0, 'a2'), 'matutino') = 'sin_turno';
  assert pg_temp.tramo(pg_temp.k('s1'), pg_temp.d(0), 'matutino') = 'colegiada';
  -- Agregar apoyo en B no choca con la abreviatura de A.
  r := app.fn_mesa_agregar_apoyo('Lavandería ficticia', 'Lav');
  assert (pg_temp.servicio((r ->> 'id')::uuid)).unidad_id = pg_temp.u('a2');
end $$;

rollback;
