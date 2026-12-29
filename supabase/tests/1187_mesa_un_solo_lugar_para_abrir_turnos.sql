-- Pruebas de 1187 (Colegiada: un solo lugar para abrir y cerrar turnos, y «Deshacer»). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica). Salas: S1 de varios
--   servicios (matutino y vespertino de fábrica) y S3 fija de Ginecología.
--   B (a2): Ortopedia B (b2), la vecina, con su sala SB y su jefe e2.
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad.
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001187' || n)::uuid $$;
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
-- «asignacion» o «servicio:ABR» del tramo de una sala ese día y turno.
create or replace function pg_temp.tramo(sala uuid, fecha date, turno public.turno_quirurgico) returns text
language sql stable security definer as $$
  select t.asignacion::text || coalesce(':' || h.abreviatura, '')
    from app.tramos_de_la_unidad((select s.unidad_id from public.salas s where s.id = sala), fecha, fecha, sala) t
    left join public.servicios_hospital h on h.id = t.servicio_hospital_id
   where t.turno = tramo.turno
$$;
create or replace function pg_temp.celda(sala uuid, dia integer, turno text) returns jsonb
language sql stable as $$
  select c from jsonb_array_elements(app.mesa_configuracion_salas()) s, jsonb_array_elements(s -> 'celdas') c
   where s ->> 'salaId' = sala::text and (c ->> 'dia')::int = dia and c ->> 'turno' = turno
$$;
-- Matutino y vespertino de los siete días, menos las dadas («dia:turno»).
create or replace function pg_temp.dos_turnos_menos(quitar text[]) returns jsonb
language sql immutable as $$
  select jsonb_agg(jsonb_build_object('dia', d, 'turno', t))
    from generate_series(1, 7) d cross join unnest(array['matutino', 'vespertino']) t
   where not ((d || ':' || t) = any (quitar))
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1187', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1187', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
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
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1'), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3', 'fija', pg_temp.sh('a1', 'GyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;

-- ── 1. La sala fija se abre y se cierra en la rejilla (antes solo con «Turnos que opera») ───────
do $$
declare
  s3 uuid := pg_temp.k('s3');
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Recién fijada: abre todo lo que opera, de su servicio.
  assert pg_temp.tramo(s3, pg_temp.d(1), 'vespertino') = 'servicio:GyO';
  perform app.fn_mesa_guardar_dias_sala(s3, pg_temp.dos_turnos_menos(array['2:vespertino', '6:matutino']));
  assert pg_temp.tramo(s3, pg_temp.d(1), 'vespertino') = 'sin_turno', pg_temp.tramo(s3, pg_temp.d(1), 'vespertino');
  assert pg_temp.tramo(s3, pg_temp.d(5), 'matutino') = 'sin_turno';
  assert pg_temp.tramo(s3, pg_temp.d(1), 'matutino') = 'servicio:GyO';
  assert not (pg_temp.celda(s3, 2, 'vespertino') ->> 'abierto')::boolean;
  assert (pg_temp.celda(s3, 2, 'matutino') ->> 'abierto')::boolean;
  -- Se vuelve a abrir y es otra vez de su servicio (un «servicio» ajeno en la fija no cuenta).
  perform app.fn_mesa_guardar_dias_sala(s3, pg_temp.dos_turnos_menos(array['1:matutino'])
            || jsonb_build_array(jsonb_build_object('dia', 1, 'turno', 'matutino', 'servicio', pg_temp.sh('a1', 'URO'))));
  assert pg_temp.tramo(s3, pg_temp.d(1), 'vespertino') = 'servicio:GyO';
  assert pg_temp.tramo(s3, pg_temp.d(5), 'matutino') = 'servicio:GyO';
  assert pg_temp.tramo(s3, pg_temp.d(0), 'matutino') = 'servicio:GyO';
  -- El nocturno abre solo donde se marca.
  perform app.fn_mesa_guardar_dias_sala(s3, pg_temp.dos_turnos_menos('{}')
            || jsonb_build_array(jsonb_build_object('dia', 3, 'turno', 'nocturno')));
  assert pg_temp.tramo(s3, pg_temp.d(2), 'nocturno') = 'servicio:GyO';
  assert pg_temp.tramo(s3, pg_temp.d(3), 'nocturno') = 'sin_turno';
end $$;

-- ── 2. Deshacer al cerrar: la casilla vuelve a ser de quien era ─────────────────────────────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_guardar_semana_tipo(s1, jsonb_build_array(jsonb_build_object(
            'dia', 1, 'turno', 'matutino', 'asignacion', 'servicio', 'servicio_hospital_id', pg_temp.sh('a1', 'URO'))), null);
  assert pg_temp.tramo(s1, pg_temp.d(0), 'matutino') = 'servicio:URO';
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.dos_turnos_menos(array['1:matutino']));
  assert pg_temp.tramo(s1, pg_temp.d(0), 'matutino') = 'sin_turno';
  -- Sin «servicio»: abre a la colegiada.
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.dos_turnos_menos('{}'));
  assert pg_temp.tramo(s1, pg_temp.d(0), 'matutino') = 'colegiada';
  -- Con «servicio» (Deshacer): de ese servicio otra vez. Lo que ya abría no cambia de dueño.
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.dos_turnos_menos(array['1:matutino']));
  perform app.fn_mesa_guardar_dias_sala(s1, pg_temp.dos_turnos_menos(array['1:matutino', '2:matutino'])
            || jsonb_build_array(jsonb_build_object('dia', 1, 'turno', 'matutino', 'servicio', pg_temp.sh('a1', 'URO')),
                                 jsonb_build_object('dia', 2, 'turno', 'matutino', 'servicio', pg_temp.sh('a1', 'CG'))));
  assert pg_temp.tramo(s1, pg_temp.d(0), 'matutino') = 'servicio:URO', pg_temp.tramo(s1, pg_temp.d(0), 'matutino');
  assert pg_temp.tramo(s1, pg_temp.d(1), 'matutino') = 'colegiada', 'ya abría: no cambia de dueño';
  -- Un servicio que no opera, o un id que no es id: no.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1,
           jsonb_build_array(jsonb_build_object('dia', 1, 'turno', 'matutino', 'servicio', pg_temp.sh('a1', 'BS'))))) like '22023:%solo asiste%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', s1,
           '[{"dia": 1, "turno": "matutino", "servicio": "x"}]')) like '22023:%';
end $$;

-- ── 3. Deshacer al sacar un servicio de la lista: regresa sus casillas y excepciones ───────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
  r jsonb;
  ex uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_guardar_semana_tipo(s1, jsonb_build_array(jsonb_build_object(
            'dia', 2, 'turno', 'vespertino', 'asignacion', 'servicio', 'servicio_hospital_id', pg_temp.sh('a1', 'CG'))), null);
  ex := (app.fn_guardar_excepcion(s1, pg_temp.d(3), 'matutino', 'servicio', pg_temp.sh('a1', 'CG'), 'Préstamo') ->> 'id')::uuid;
  assert ex is not null;
  r := app.fn_mesa_guardar_permitidos(s1, false, jsonb_build_array(pg_temp.sh('a1', 'URO')));
  assert pg_temp.tramo(s1, pg_temp.d(1), 'vespertino') = 'colegiada';
  assert pg_temp.tramo(s1, pg_temp.d(3), 'matutino') = 'colegiada';
  assert r -> 'soltados' -> 'casillas' @> jsonb_build_array(jsonb_build_object('dia', 2, 'turno', 'vespertino',
                                                                               'servicio', pg_temp.sh('a1', 'CG'))), r::text;
  assert r -> 'soltados' -> 'excepciones' = jsonb_build_array(jsonb_build_object('id', ex, 'servicio', pg_temp.sh('a1', 'CG'))), r::text;
  perform pg_temp.guardar('ex', ex);
  -- Con la lista sin CG, no regresa nada.
  r := app.fn_mesa_devolver_tramos(s1, jsonb_build_object(
         'casillas', jsonb_build_array(jsonb_build_object('dia', 2, 'turno', 'vespertino', 'servicio', pg_temp.sh('a1', 'CG')))));
  assert (r ->> 'casillas')::int = 0 and pg_temp.tramo(s1, pg_temp.d(1), 'vespertino') = 'colegiada', r::text;
  -- Deshacer: la lista como estaba y lo soltado de vuelta.
  perform app.fn_mesa_guardar_permitidos(s1, true, null);
  r := app.fn_mesa_devolver_tramos(s1, jsonb_build_object(
         'casillas', jsonb_build_array(jsonb_build_object('dia', 2, 'turno', 'vespertino', 'servicio', pg_temp.sh('a1', 'CG'))),
         'excepciones', jsonb_build_array(jsonb_build_object('id', ex, 'servicio', pg_temp.sh('a1', 'CG')))));
  assert (r ->> 'casillas')::int = 1 and (r ->> 'excepciones')::int = 1, r::text;
  assert pg_temp.tramo(s1, pg_temp.d(1), 'vespertino') = 'servicio:CG';
  assert pg_temp.tramo(s1, pg_temp.d(3), 'matutino') = 'servicio:CG';
  -- Otra vez: ya no está en «Colegiada», no cambia nada.
  r := app.fn_mesa_devolver_tramos(s1, jsonb_build_object(
         'casillas', jsonb_build_array(jsonb_build_object('dia', 2, 'turno', 'vespertino', 'servicio', pg_temp.sh('a1', 'URO')))));
  assert (r ->> 'casillas')::int = 0 and pg_temp.tramo(s1, pg_temp.d(1), 'vespertino') = 'servicio:CG';
  assert pg_temp.error_de(format('select app.fn_mesa_devolver_tramos(%L, %L)', s1, '[]')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_mesa_devolver_tramos(%L, %L)', s1,
           '{"excepciones": [{"id": "x", "servicio": "y"}]}')) like '22023:%';
end $$;

-- ── 4. La vecina no ve ni toca nada ───────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  foreach t in array array[
    format('select app.fn_mesa_guardar_dias_sala(%L, %L)', pg_temp.k('s3'), pg_temp.dos_turnos_menos('{}')),
    format('select app.fn_mesa_guardar_permitidos(%L, true, null)', pg_temp.k('s1')),
    format('select app.fn_mesa_devolver_tramos(%L, %L)', pg_temp.k('s1'), '{"casillas": []}')] loop
    assert pg_temp.error_de(t) like 'P0002:%', t || ' → ' || pg_temp.error_de(t);
  end loop;
  -- Un servicio de A en su propia sala: no está en su hospital.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_dias_sala(%L, %L)', pg_temp.k('sb'),
           jsonb_build_array(jsonb_build_object('dia', 1, 'turno', 'matutino', 'servicio', pg_temp.sh('a1', 'URO')))))
         like '22023: Ese servicio no está en el hospital%';
  assert pg_temp.error_de(format('select app.fn_mesa_devolver_tramos(%L, %L)', pg_temp.k('sb'),
           jsonb_build_object('casillas', jsonb_build_array(jsonb_build_object('dia', 1, 'turno', 'matutino',
                                                                                'servicio', pg_temp.sh('a1', 'URO'))))))
         like '22023: Ese servicio no está en el hospital%';
  -- Una excepción de A por su id desde B: nada cambia.
  assert (app.fn_mesa_devolver_tramos(pg_temp.k('sb'), jsonb_build_object('excepciones', jsonb_build_array(
           jsonb_build_object('id', pg_temp.k('ex'), 'servicio', pg_temp.sh('a2', 'CG'))))) ->> 'excepciones')::int = 0;
  -- Lo de B lo cambia su moderador; lo de A quedó igual.
  perform app.fn_mesa_guardar_dias_sala(pg_temp.k('sb'), pg_temp.dos_turnos_menos(array['1:matutino']));
  assert pg_temp.tramo(pg_temp.k('sb'), pg_temp.d(0, 'a2'), 'matutino') = 'sin_turno';
  assert pg_temp.tramo(pg_temp.k('s3'), pg_temp.d(0), 'matutino') = 'servicio:GyO';
  assert pg_temp.tramo(pg_temp.k('s1'), pg_temp.d(1), 'vespertino') = 'servicio:CG';
end $$;

rollback;
