-- Pruebas de 1234 (turno lleno: una sola regla para Mi servicio y la colegiada).
-- Dos unidades (como 1201): A, con Cirugía general A (dueña de S1, S2, S4–S7) y S3 de la colegiada; B, la
-- vecina, con su sala propia SB. Datos ficticios; nada depende de la hora.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001234' || n)::uuid $$;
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
create temp table dias (n text primary key, d date);
create or replace function pg_temp.d(n text) returns date language sql stable as $$ select d from dias where dias.n = d.n $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano where programaciones_quirofano.id = prog.id $$;
create or replace function pg_temp.t(fecha date, minuto integer) returns timestamptz
language sql stable as $$ select (fecha::timestamp + make_interval(mins => minuto)) at time zone 'America/Mexico_City' $$;
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true) returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0000123a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000123c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98012340' || n, '1M1990OR', 'Externa Ficticia ' || n);
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto)
  values (v_cx, pg_temp.u('a1'), pg_temp.u('b3'), v_pa, 'externa', '47.09', 'Apendicectomía ficticia ' || n);
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                          declarado_por, declarado_en, enviada_el, clave_idempotencia)
  values (pg_temp.u('a1'), pg_temp.u('b3'), v_cx, 40, case when vigente then h - 2 else h - 1000 end,
          case when vigente then h - 2 else h - 1000 end, case when vigente then h - 2 else h - 1000 end,
          pg_temp.u('e3'), now(), h - 1, gen_random_uuid());
  return pg_temp.guardar('c' || n, v_cx);
end $$;
-- Programa en «Mi servicio» (como la sesión) y guarda la programación con nombre.
create or replace function pg_temp.ms(nombre text, cx uuid, sala text, fecha date, espacio integer, duracion integer)
returns uuid
language plpgsql as $$
begin
  return pg_temp.guardar(nombre, (app.fn_ms_programar('cirugia', cx, pg_temp.k(sala), fecha, 'matutino',
                                                      espacio::smallint, false, duracion) ->> 'programacion_id')::uuid);
end $$;
-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1234', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1234', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d6', 'da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
create or replace function pg_temp.turno(l jsonb, sala text, fecha date) returns jsonb
language sql stable as $$
  select x from jsonb_array_elements(l -> 'turnos') x
   where (x ->> 'salaId')::uuid = pg_temp.k(sala) and x ->> 'fecha' = fecha::text and x ->> 'turno' = 'matutino'
$$;
create or replace function pg_temp.libres(mes jsonb, fecha date) returns integer
language sql stable as $$ select (x ->> 'libres')::integer from jsonb_array_elements(mes) x where x ->> 'fecha' = fecha::text $$;
-- Los libres de ese día sumados turno por turno en la semana (lo que pinta la pantalla).
create or replace function pg_temp.vacios(l jsonb, fecha date) returns integer
language sql stable as $$
  select count(*)::integer from jsonb_array_elements(l -> 'turnos') t, jsonb_array_elements(t -> 'espacios') e
   where t ->> 'fecha' = fecha::text and (t ->> 'abierto')::boolean
     and e -> 'cirugia' = 'null'::jsonb and e -> 'prestamo' = 'null'::jsonb and e -> 'bloqueo' = 'null'::jsonb
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
declare
  s text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  foreach s in array array['1', '2', '4', '5', '6', '7'] loop
    perform pg_temp.guardar('s' || s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || s,
              'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
              'fija', pg_temp.sh('a1', 'CG')), null));
  end loop;
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- 1200: las salas fijas quedan propias de su servicio (unidad por unidad).
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
-- Días: W1 = lunes de hoy + 14 (en junta), W2 = W1 + 7 (cerrada); días hábiles no festivos.
insert into dias
select 'w' || w || '_' || row_number() over (partition by w order by x), x
  from (select w, (app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a1'))) + 14 + 7 * (w - 1) + i)::date as x
          from generate_series(1, 2) w, generate_series(0, 4) i) z
 where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), z.x, z.x));
insert into dias select 'A', pg_temp.d('w1_1') union all select 'B', pg_temp.d('w1_2')
  union all select 'F', pg_temp.d('w1_3') union all select 'C', pg_temp.d('w2_1')
  union all select 'L1', app.lunes_de(pg_temp.d('w1_1')) union all select 'hoy', app.hoy_de_la_unidad(pg_temp.u('a1'));
insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.d('F'), 'Día ficticio de prueba', 'agregado');
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en,
                                     cerrada_en, cerrada_por)
select pg_temp.u('a1'), pg_temp.u('b1'), j.id, w.l, daterange(w.l, w.l + 7), w.c, w.j, w.m, w.x,
       case when w.x is not null then pg_temp.u('e1') end
  from public.colegiada_juntas j
 cross join (values (app.lunes_de(pg_temp.d('A')), now() - interval '3 hours', now() - interval '1 hour', now() + interval '3 hours', null::timestamptz),
                    (app.lunes_de(pg_temp.d('C')), now() - interval '6 hours', now() - interval '5 hours', now() - interval '4 hours', now() - interval '3 hours'))
       w (l, c, j, m, x)
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
select pg_temp.externa(lpad(n::text, 2, '0')) from generate_series(1, 15) n;
-- Una de CG en la sala de la colegiada (S3), apartada por la mesa: la franja «En la colegiada».
do $$
declare
  p uuid;
begin
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                               inicio, fin, cirugia_id, estado, espacio, origen)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s3'), pg_temp.d('B'), 'matutino',
          pg_temp.t(pg_temp.d('B'), 480), pg_temp.t(pg_temp.d('B'), 810), pg_temp.k('c15'), 'propuesta', 1, 'apartado')
  returning id into p;
  update public.cirugias set estado = 'programada', programacion_actual_id = p where id = pg_temp.k('c15');
  perform pg_temp.guardar('q15', p);
end $$;

set local role authenticated;

-- ── 1. Una sola que llena el turno (330 min): cuenta como completo sin marcarlo ───────────────────
do $$
declare
  t jsonb;
  antes integer;
  p uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  antes := pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A'));
  assert antes = pg_temp.vacios(app.ms_semana(pg_temp.d('L1')), pg_temp.d('A')), 'mes y semana cuentan igual';
  p := pg_temp.ms('lleno', pg_temp.k('c01'), 's1', pg_temp.d('A'), 1, 330);
  t := pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's1', pg_temp.d('A'));
  assert (t ->> 'turnoCompleto')::boolean and (t ->> 'quedanMin')::int = 0 and jsonb_array_length(t -> 'espacios') = 1, t::text;
  -- Lo marcado a mano no cambia: ni la columna (la lee Piso) ni la cirugía.
  assert not (pg_temp.prog(p)).turno_completo and not (t -> 'espacios' -> 0 -> 'cirugia' ->> 'turnoCompleto')::boolean;
  assert (pg_temp.prog(p)).estado = 'programada' and (pg_temp.prog(p)).espacio = 1;
  assert pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A')) = antes - 2;
  assert pg_temp.vacios(app.ms_semana(pg_temp.d('L1')), pg_temp.d('A')) = antes - 2;
  -- La base sigue sin dejar poner otra.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 2::smallint, false, 15)$q$,
           pg_temp.k('c02'), pg_temp.k('s1'), pg_temp.d('A'))) like 'P0001: No cabe%';
  -- Se acorta: deja de contar como completo y vuelve el lugar.
  perform app.fn_ms_duracion(p, null, 315);
  t := pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's1', pg_temp.d('A'));
  assert not (t ->> 'turnoCompleto')::boolean and (t ->> 'quedanMin')::int = 15 and jsonb_array_length(t -> 'espacios') = 2, t::text;
  assert pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A')) = antes - 1;
  -- Se alarga otra vez: vuelve a contar.
  perform app.fn_ms_duracion(p, null, 330);
  assert (pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's1', pg_temp.d('A')) ->> 'turnoCompleto')::boolean;
  -- Marcado a mano y acortado: sigue completo.
  perform app.fn_ms_mover(p, null, pg_temp.k('s1'), pg_temp.d('A'), 'matutino', 1::smallint, true);
  perform app.fn_ms_duracion(p, null, 120);
  t := pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's1', pg_temp.d('A'));
  assert (pg_temp.prog(p)).turno_completo and (t ->> 'turnoCompleto')::boolean and jsonb_array_length(t -> 'espacios') = 1, t::text;
  assert pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A')) = antes - 2;
end $$;

-- ── 2. Dos que llenan el turno con tres espacios: 0 minutos, ningún «+» ─────────────────────────
reset role;
update public.quirofano_unidad set espacios_por_turno = 3 where unidad_id = pg_temp.u('a1');
set local role authenticated;
do $$
declare
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.ms('x1', pg_temp.k('c03'), 's2', pg_temp.d('A'), 1, 150);
  t := pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's2', pg_temp.d('A'));
  assert jsonb_array_length(t -> 'espacios') = 3 and (t ->> 'quedanMin')::int = 180, t::text;
  perform pg_temp.ms('x2', pg_temp.k('c04'), 's2', pg_temp.d('A'), 2, 180);
  t := pg_temp.turno(app.ms_semana(pg_temp.d('L1')), 's2', pg_temp.d('A'));
  -- Dos cirugías no son «turno completo», pero ya no hay lugar que ofrecer.
  assert not (t ->> 'turnoCompleto')::boolean and (t ->> 'quedanMin')::int = 0 and jsonb_array_length(t -> 'espacios') = 2, t::text;
  assert pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A')) = pg_temp.vacios(app.ms_semana(pg_temp.d('L1')), pg_temp.d('A'));
end $$;
reset role;
update public.quirofano_unidad set espacios_por_turno = 2 where unidad_id = pg_temp.u('a1');
set local role authenticated;

-- ── 3. La mesa de la colegiada: la misma regla ──────────────────────────────────────────────────
do $$
declare
  t jsonb;
  d jsonb;
  s jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  s := app.mesa_semana(pg_temp.d('L1'));
  t := pg_temp.turno(s, 's3', pg_temp.d('B'));
  assert (t ->> 'turnoCompleto')::boolean and (t ->> 'quedanMin')::int = 0 and jsonb_array_length(t -> 'espacios') = 1, t::text;
  assert not (pg_temp.prog(pg_temp.k('q15'))).turno_completo;
  d := (select x from jsonb_array_elements(app.mesa_mes(pg_temp.d('B'))) x where x ->> 'fecha' = pg_temp.d('B')::text);
  -- Cuenta los dos espacios de su turno, y sus libres son los que la semana reparte (S3, la de la colegiada; en las
  -- salas propias nadie prestó ni ofreció).
  assert (d -> 'porServicio' ->> pg_temp.sh('a1', 'CG')::text)::int = 2, d::text;
  s := jsonb_build_object('turnos', (select jsonb_agg(x) from jsonb_array_elements(s -> 'turnos') x
                                      where jsonb_typeof(x -> 'propiaDe') = 'null'));
  assert (d ->> 'libres')::int = pg_temp.vacios(s, pg_temp.d('B')), d::text;
end $$;

-- ── 4. La vecina: ni ve ni cambia con lo de A; la regla es la misma en su hospital ────────────────
do $$
declare
  l jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  l := app.ms_semana(pg_temp.d('L1'));
  assert not exists (select from jsonb_array_elements(l -> 'turnos') x where (x ->> 'salaId')::uuid <> pg_temp.k('sb'));
  assert not exists (select from jsonb_array_elements(l -> 'turnos') x where (x ->> 'turnoCompleto')::boolean);
  assert pg_temp.libres(app.ms_mes(pg_temp.d('A')), pg_temp.d('A')) = pg_temp.vacios(l, pg_temp.d('A'));
  assert not exists (select from jsonb_array_elements(app.mesa_mes(pg_temp.d('A'))) x where x -> 'porServicio' <> '{}'::jsonb);
  assert pg_temp.error_de(format('select app.fn_ms_duracion(%L, null, 60)', pg_temp.k('lleno'))) like 'P0002:%';
end $$;
rollback;
