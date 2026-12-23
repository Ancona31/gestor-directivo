-- Pruebas de 1186 (mesa de la colegiada): UNA sola regla para quién aparta en una sala, los chips
-- «Servicios que pueden usarla». Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica). Médico de la colegiada ca
--   (Urología). Sala 3 fija de Ginecología (su dueño en «Mi servicio»). Ciclo A8 en la carga.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001186' || n)::uuid $$;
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
  select jsonb_build_object('paciente', paciente, 'nss', '9800001186', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1186', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1186', 'America/Tijuana');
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
-- El turno de la mesa (como lo lee la pantalla) de una sala, día y turno.
create or replace function pg_temp.turno(sala uuid, fecha date, turno text) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.mesa_semana(fecha - (extract(isodow from fecha)::int - 1)) -> 'turnos') x
   where x ->> 'salaId' = sala::text and x ->> 'fecha' = fecha::text and x ->> 'turno' = turno
$$;
-- Una pendiente de Urología, lista para apartar.
create or replace function pg_temp.lista(paciente text) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  v := (app.fn_anotar_pendiente(pg_temp.corta(paciente, 60)) ->> 'id')::uuid;
  perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  return v;
end $$;

grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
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

-- ── 1. Sala fija de GyO con los chips en «Todos»: la usa cualquiera en la mesa ───────────────────
do $$
declare
  s3 uuid := pg_temp.k('s3');
  t jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  t := pg_temp.turno(s3, pg_temp.d(1), 'matutino');
  assert (t ->> 'abierto')::boolean and t -> 'permitidos' = 'null'::jsonb, t::text;
  -- 1201 (Mi servicio por bloques): la sala propia sale de los chips; con «Todos» es de la colegiada
  -- (antes: el dueño del tramo, GyO). La regla de quién aparta no cambia: la usa cualquiera.
  assert t -> 'soloServicioHospitalId' = 'null'::jsonb, t::text;
  perform app.fn_mesa_apartar('pendiente', pg_temp.lista('Paciente Uno'), s3, pg_temp.d(1), 'matutino', 1::smallint);
  assert pg_temp.turno(s3, pg_temp.d(1), 'matutino') -> 'espacios' -> 0 -> 'cirugia' ->> 'estado' = 'apartado';
  -- El tramo de la semana tipo sigue de GyO (lo que «Mi servicio» de GyO ve como suyo).
  assert pg_temp.tramo(s3, pg_temp.d(1), 'matutino') = 'servicio';
end $$;

-- ── 2. Cambiar los chips cambia de inmediato quién aparta ─────────────────────────────────────────
do $$
declare
  s3 uuid := pg_temp.k('s3');
  v uuid;
  e text;
begin
  -- 1205 (supuesto 2 de Mi servicio por bloques): dejarla solo de GyO la haría sala propia con una
  -- cirugía futura de Urología (la de arriba): se niega.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', s3,
                               jsonb_build_array(pg_temp.sh('a1', 'GyO'))));
  assert e like 'P0001: Esa sala tiene 1 cirugía(s) de otros servicios%', e;
  -- GyO y CG (sala de la colegiada, sin Urología): Urología ya no aparta ahí (ni la pantalla se lo ofrece).
  perform app.fn_mesa_guardar_permitidos(s3, false, jsonb_build_array(pg_temp.sh('a1', 'GyO'), pg_temp.sh('a1', 'CG')));
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.turno(s3, pg_temp.d(2), 'matutino') -> 'permitidos' @> jsonb_build_array(pg_temp.sh('a1', 'GyO'), pg_temp.sh('a1', 'CG'))
     and jsonb_array_length(pg_temp.turno(s3, pg_temp.d(2), 'matutino') -> 'permitidos') = 2;
  v := pg_temp.lista('Paciente Dos');
  e := pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente', v, s3,
                               pg_temp.d(2), 'matutino'));
  assert e = 'P0001: Esa sala no la usa ese servicio', e;
  -- Urología en la lista: ya aparta.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_guardar_permitidos(s3, false, jsonb_build_array(pg_temp.sh('a1', 'GyO'), pg_temp.sh('a1', 'URO')));
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_apartar('pendiente', v, s3, pg_temp.d(2), 'matutino', 1::smallint);
  -- Otra vez «Todos».
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_guardar_permitidos(s3, true, null);
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.turno(s3, pg_temp.d(3), 'matutino') -> 'permitidos' = 'null'::jsonb;
  perform app.fn_mesa_apartar('pendiente', pg_temp.lista('Paciente Tres'), s3, pg_temp.d(3), 'matutino', 1::smallint);
  -- Un turno que la sala no abre sigue sin abrir, digan lo que digan los chips.
  e := pg_temp.error_de(format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, 1::smallint)', 'pendiente',
                               pg_temp.lista('Paciente Cuatro'), s3, pg_temp.d(3), 'nocturno'));
  assert e = 'P0001: La sala no opera en ese turno', e;
end $$;

-- ── 3. La vecina no ve ni toca nada ───────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.turno(pg_temp.k('s3'), pg_temp.d(1), 'matutino') is null, 'B no ve la sala de A';
  foreach t in array array[
    format('select app.fn_mesa_guardar_permitidos(%L, true, null)', pg_temp.k('s3')),
    format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', pg_temp.k('s3'),
           jsonb_build_array(pg_temp.sh('a1', 'GyO')))] loop
    assert pg_temp.error_de(t) like 'P0002:%', t || ' → ' || pg_temp.error_de(t);
  end loop;
  -- Los chips de B no cambian los de A.
  perform app.fn_mesa_guardar_permitidos(pg_temp.k('sb'), false, jsonb_build_array(pg_temp.sh('a2', 'CG')));
  assert (pg_temp.sala(pg_temp.k('s3'))).admite = 'todos';
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.turno(pg_temp.k('s3'), pg_temp.d(4), 'matutino') -> 'permitidos' = 'null'::jsonb;
end $$;

rollback;
