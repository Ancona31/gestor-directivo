-- Pruebas de 1170 (mesa de la colegiada, P3): el lugar de la cirugía en cada compromiso, la «Junta
-- pasada» (anterior + lo que quedó fuera) y «Otro» servicio al dar de alta en la junta. Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión; su jefe e1 es moderador de fábrica); médico de Urología ca
--   (colegiada, PIN); médico de base c5 (lector). Sala S1. Ciclos: A7 (semana pasada, cerrado) y A8
--   (la de la carga).
--   B (a2): Ortopedia B (b2), la vecina, con su jefe e2 (moderador), su sala y su ciclo B8.
-- Nada depende de la hora del día: las fechas salen del lunes de la unidad y las fases se arman
-- alrededor de now().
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001170' || n)::uuid $$;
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
create or replace function pg_temp.servicio(id uuid) returns public.servicios_hospital
language sql stable security definer as $$ select * from public.servicios_hospital h where h.id = servicio.id $$;
create or replace function pg_temp.corta(paciente text, duracion integer) returns jsonb
language sql immutable as $$
  select jsonb_build_object('paciente', paciente, 'nss', '9800001170', 'agregado', '1F1980OR',
                            'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
                            'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
                            'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', duracion)
$$;
create or replace function pg_temp.anotar(n text, paciente text, duracion integer) returns uuid
language plpgsql as $$
declare
  v uuid := (app.fn_anotar_pendiente(pg_temp.corta(paciente, duracion)) ->> 'id')::uuid;
begin
  perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  return pg_temp.guardar(n, v);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1170', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1170', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da', 'd5']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98117005');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true);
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
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
end $$;
reset role;
do $$
begin
  -- A7: la semana pasada del ciclo de la carga, ya cerrada (se cierra después de anotar, abajo).
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.u('a7'), pg_temp.u('a1'), pg_temp.u('b1'), j.id, pg_temp.d(-7), daterange(pg_temp.d(-7), pg_temp.d(0)),
         now() - interval '9 days', now() - interval '8 days', now() - interval '8 days' + interval '3 hours'
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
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

-- ── 1. Compromiso ligado: trae el lugar de su cirugía ──────────────────────────────────────────
do $$
declare
  r jsonb;
  c jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.anotar('p1', 'Paciente Uno', 120);
  perform pg_temp.anotar('p2', 'Paciente Dos', 90);
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.d(2), 'matutino', 1::smallint);
  perform pg_temp.guardar('q1', (r ->> 'programacion_id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_guardar_compromiso(null, jsonb_build_object('ciclo_id', pg_temp.u('a8'),
         'responsable_servicio_hospital_id', pg_temp.sh('a1', 'BS'), 'texto', 'Sangre disponible',
         'programacion_id', pg_temp.k('q1')));
  r := app.mesa_compromisos(pg_temp.u('a8'));
  c := r -> 'actuales' -> 0 -> 'cirugia';
  assert c ->> 'sala' = 'Sala 1' and c ->> 'salaId' = pg_temp.k('s1')::text, c::text;
  assert c ->> 'fecha' = pg_temp.d(2)::text and c ->> 'turno' = 'matutino' and (c ->> 'espacio')::int = 1, c::text;
  assert not (c ->> 'turnoCompleto')::boolean and not (c ->> 'liberada')::boolean, c::text;
  assert c -> 'paciente' ->> 'iniciales' is not null and c ->> 'servicioHospitalId' = pg_temp.sh('a1', 'URO')::text, c::text;
end $$;

-- ── 2. Junta pasada: la anterior y lo que quedó fuera ──────────────────────────────────────────
reset role;
update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = pg_temp.u('e1') where id = pg_temp.u('a7');
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.mesa_junta_pasada(null);
  assert r ->> 'cicloId' = pg_temp.u('a8')::text, r::text;
  assert r -> 'anterior' ->> 'id' = pg_temp.u('a7')::text, r::text;
  assert r -> 'anterior' ->> 'desde' = pg_temp.d(-7)::text and r -> 'anterior' ->> 'hasta' = pg_temp.d(-1)::text, r::text;
  -- La que sigue en la cola (p2) quedó fuera; la que ya tiene lugar (p1), no.
  assert jsonb_array_length(r -> 'fuera') = 1 and r -> 'fuera' -> 0 -> 'ref' ->> 'id' = pg_temp.k('p2')::text, r::text;
  assert app.mesa_junta_pasada(pg_temp.u('a8')) = r;
  -- Sin junta anterior (A7 como la de ahora): nada.
  r := app.mesa_junta_pasada(pg_temp.u('a7'));
  assert r -> 'anterior' = 'null'::jsonb and r -> 'fuera' = '[]'::jsonb, r::text;
  -- Solo el moderador.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de('select app.mesa_junta_pasada(null)') like '42501:%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de('select app.mesa_junta_pasada(null)') like '42501:%';
end $$;

-- ── 3. «Otro» servicio del hospital ────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  h public.servicios_hospital;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_servicio_otro('  Nutrición   clínica ');
  assert (r ->> 'nuevo')::boolean and r ->> 'nombre' = 'Nutrición clínica', r::text;
  h := pg_temp.servicio((r ->> 'id')::uuid);
  assert h.unidad_id = pg_temp.u('a1') and not h.opera and h.abreviatura ~ '^[A-Z]{2,4}$', h::text;
  -- El mismo nombre (sin acentos ni mayúsculas): el mismo servicio.
  assert app.fn_mesa_servicio_otro('NUTRICION CLINICA') ->> 'id' = r ->> 'id';
  assert app.fn_mesa_servicio_otro('Urología') ->> 'id' = pg_temp.sh('a1', 'URO')::text;
  assert not (app.fn_mesa_servicio_otro('urologia') ->> 'nuevo')::boolean;
  perform pg_temp.guardar('ts', (r ->> 'id')::uuid);
  assert pg_temp.error_de('select app.fn_mesa_servicio_otro(''X'')') like '22023:%';
  assert pg_temp.error_de('select app.fn_mesa_servicio_otro(null)') like '22023:%';
  -- Quien no modera no agrega servicios.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de('select app.fn_mesa_servicio_otro(''Psicología'')') like '42501:%';
end $$;

-- ── 4. La vecina no ve ni toca nada ────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Su «Nutrición clínica» es otra, en su unidad.
  r := app.fn_mesa_servicio_otro('Nutrición clínica');
  assert (r ->> 'nuevo')::boolean and r ->> 'id' <> pg_temp.k('ts')::text, r::text;
  assert (pg_temp.servicio((r ->> 'id')::uuid)).unidad_id = pg_temp.u('a2');
  -- Su junta pasada: la suya (sin anterior ni nada fuera).
  r := app.mesa_junta_pasada(null);
  assert r ->> 'cicloId' = pg_temp.u('b8')::text and r -> 'anterior' = 'null'::jsonb
         and r -> 'fuera' = '[]'::jsonb, r::text;
  -- Con ids de la otra: no existen.
  assert pg_temp.error_de(format('select app.mesa_junta_pasada(%L)', pg_temp.u('a8'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.mesa_compromisos(%L)', pg_temp.u('a8'))) like 'P0002:%';
  assert jsonb_array_length(app.mesa_compromisos(null) -> 'actuales') = 0;
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_compromiso(null, %L)', jsonb_build_object(
           'ciclo_id', pg_temp.u('b8'), 'responsable_servicio_hospital_id', pg_temp.sh('a2', 'BS'), 'texto', 'Sangre',
           'programacion_id', pg_temp.k('q1')))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_compromiso(null, %L)', jsonb_build_object(
           'ciclo_id', pg_temp.u('a8'), 'responsable_servicio_hospital_id', pg_temp.sh('a2', 'BS'), 'texto', 'Sangre',
           'general', true, 'para_fecha', pg_temp.d(1, 'a2')))) like 'P0002:%';
  -- La lectura directa de la tabla tampoco le muestra los de A.
  assert not exists (select from public.colegiada_compromisos where unidad_id = pg_temp.u('a1'));
  assert not exists (select from public.servicios_hospital where id = pg_temp.k('ts'));
end $$;

reset role;
-- A no ve el servicio que agregó B.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from public.servicios_hospital where unidad_id = pg_temp.u('a2'));
  assert (select count(*) from public.servicios_hospital where lower(nombre) = 'nutrición clínica') = 1;
end $$;

rollback;
