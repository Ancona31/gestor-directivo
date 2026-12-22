-- Pruebas de 1230 (Mi servicio por bloques, S6): el caso real de staging y los datos de la ficha.
-- Dos unidades: A (a1): Ortopedia A (b1, TyO, anfitrión y moderador); médico de la colegiada ca (Urología);
--   B (a2): Ortopedia B (b2, TyO), la vecina, con lo mismo.
-- 1. Sala 1, Sala 2 y Sala 7 fijas de TyO con chips «Todos»; en la Sala 1, Urología y TyO ya apartaron en la
--    mesa. Convertir no falla ni mueve nada: la de Urología queda «Prestado a URO» y sigue siendo suya en la
--    mesa; la de TyO queda programada. La vecina, intacta.
-- 2. Al liberar la heredada, el lugar regresa a TyO (no queda libre en la mesa).
-- 3. Cirujano, sangre y notas: se guardan, se leen, sobreviven a desprogramar y programar; nadie más.
-- Ninguna prueba depende de la hora del día.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001230' || n)::uuid $$;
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
create or replace function pg_temp.horas(p uuid) returns text
language sql stable security definer as $$
  select app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.inicio)) || '–'
         || app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.fin) - 1)
    from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.cadena(sala uuid, fecha date) returns jsonb
language sql stable security definer as $$ select app.mesa_horas(pg_temp.u('a1'), sala, fecha, 'matutino', null) $$;
create or replace function pg_temp.registro(p_tipo text) returns integer
language sql stable security definer as $$
  select count(*)::integer from public.mesa_registro x where x.unidad_id = pg_temp.u('a1') and x.tipo = p_tipo
$$;
create or replace function pg_temp.solicitudes() returns integer
language sql stable security definer as $$
  select count(*)::integer from public.colegiada_solicitudes_cambio x where x.unidad_id = pg_temp.u('a1')
$$;
create or replace function pg_temp.recorrida(p uuid) returns boolean
language sql stable security definer as $$
  select exists (select from public.programacion_cambios x where x.programacion_id = p and x.tipo = 'recorrida')
$$;
create or replace function pg_temp.t(fecha date, minuto integer) returns timestamptz
language sql stable as $$ select (fecha::timestamp + make_interval(mins => minuto)) at time zone 'America/Mexico_City' $$;
create or replace function pg_temp.estado_cx(id uuid) returns text
language sql stable security definer as $$ select estado::text from public.cirugias c where c.id = estado_cx.id $$;
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true, servicio text default 'b1') returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0001230a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0001230c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u(servicio), '98012300' || n, '1M1990OR', 'Externa Ficticia ' || n);
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto)
  values (v_cx, pg_temp.u('a1'), pg_temp.u(servicio), v_pa, 'externa', '47.09', 'Apendicectomía ficticia ' || n);
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                          declarado_por, declarado_en, enviada_el, clave_idempotencia)
  values (pg_temp.u('a1'), pg_temp.u(servicio), v_cx, 40, case when vigente then h - 2 else h - 1000 end,
          case when vigente then h - 2 else h - 1000 end, case when vigente then h - 2 else h - 1000 end,
          pg_temp.u('e1'), now(), h - 1, gen_random_uuid());
  return pg_temp.guardar('c' || n, v_cx);
end $$;
-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1230', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1230', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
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
declare
  s text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  foreach s in array array['1', '2', '7'] loop
    perform pg_temp.guardar('s' || s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || s,
              'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
              'fija', pg_temp.sh('a1', 'TyO')), null));
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- Como en staging: fijas de TyO y, en la configuración, sus chips dicen «Todos» (también la vecina).
update public.salas set admite = 'todos' where id in (pg_temp.k('s1'), pg_temp.k('s2'), pg_temp.k('s7'), pg_temp.k('sb'));
update public.sala_servicios_permitidos set anulado_en = now()
 where sala_id in (pg_temp.k('s1'), pg_temp.k('s2'), pg_temp.k('s7'), pg_temp.k('sb'));
insert into dias
select 'w' || w || '_' || row_number() over (partition by w order by x), x
  from (select w, (app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a1'))) + 14 + 7 * (w - 1) + i)::date as x
          from generate_series(1, 3) w, generate_series(0, 4) i) z
 where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), z.x, z.x));
insert into dias select 'K', pg_temp.d('w1_1') union all select 'K2', pg_temp.d('w1_2')
  union all select 'J', pg_temp.d('w2_1') union all select 'J2', pg_temp.d('w2_2') union all select 'Z', pg_temp.d('w3_1')
  union all select 'hoy', app.hoy_de_la_unidad(pg_temp.u('a1'))
  union all select 'LK', app.lunes_de(pg_temp.d('w1_1'));
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en,
                                     cerrada_en, cerrada_por)
select pg_temp.u('a1'), pg_temp.u('b1'), j.id, w.l, daterange(w.l, w.l + 7), w.c, w.j, w.m, w.x,
       case when w.x is not null then pg_temp.u('e1') end
  from public.colegiada_juntas j
 cross join (values (app.lunes_de(pg_temp.d('K')), now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours', null::timestamptz),
                    (app.lunes_de(pg_temp.d('J')), now() - interval '3 hours', now() - interval '1 hour', now() + interval '3 hours', null),
                    (app.lunes_de(pg_temp.d('Z')), now() - interval '6 hours', now() - interval '5 hours', now() - interval '4 hours', now() - interval '3 hours'))
       w (l, c, j, m, x)
 where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
select pg_temp.externa(lpad(n::text, 2, '0')) from generate_series(1, 6) n;
create or replace function pg_temp.pendiente(n text, listo boolean default true) returns uuid
language plpgsql as $$
declare
  v uuid := (app.fn_anotar_pendiente(jsonb_build_object(
    'paciente', 'Urología Ficticia ' || n, 'nss', '98000122' || n, 'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0',
    'diagnostico', 'Litiasis renal ficticia', 'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
    'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', 90)) ->> 'id')::uuid;
begin
  if listo then
    perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  end if;
  return pg_temp.guardar('u' || n, v);
end $$;
grant execute on all functions in schema pg_temp to public;
create or replace function pg_temp.version(id uuid) returns integer
language sql stable security definer as $$ select version from public.programaciones_quirofano where programaciones_quirofano.id = $1 $$;
create or replace function pg_temp.prestamo_de(id uuid) returns public.mesa_prestamos
language sql stable security definer as $$ select * from public.mesa_prestamos x where x.sala_id = pg_temp.k('s1') and x.espacio = (pg_temp.prog($1)).espacio and x.fecha = pg_temp.d('K') order by x.creado_en desc limit 1 $$;
create or replace function pg_temp.espacio_ms(p_sala uuid, p_fecha date, p_espacio integer) returns jsonb
language sql as $$
  select e from jsonb_array_elements(app.ms_semana(p_fecha - (extract(isodow from p_fecha)::integer - 1)) -> 'turnos') x,
                jsonb_array_elements(x -> 'espacios') e
   where (x ->> 'salaId')::uuid = p_sala and x ->> 'fecha' = p_fecha::text and x ->> 'turno' = 'matutino'
     and (e ->> 'espacio')::integer = p_espacio
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Antes de convertir: Urología y TyO apartan en la Sala 1 (la mesa de entonces) ─────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('01');
  perform pg_temp.guardar('p1', (app.fn_mesa_apartar('pendiente', pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K'),
                                                     'matutino', 1::smallint, false, 90) ->> 'programacion_id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('p2', (app.fn_mesa_apartar('cirugia', pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('K'),
                                                     'matutino', 2::smallint, false, 120) ->> 'programacion_id')::uuid);
end $$;
reset role;
create temp table antes as select id, sala_id, fecha, turno, espacio, inicio, fin, liberada_en from public.programaciones_quirofano
 where id in (pg_temp.k('p1'), pg_temp.k('p2'));
do $$
declare
  r jsonb;
begin
  assert (pg_temp.prog(pg_temp.k('p1'))).estado = 'propuesta' and (pg_temp.prog(pg_temp.k('p2'))).estado = 'propuesta';
  assert app.ms_convertir_fijas(pg_temp.u('a1')) = 3;
  r := app.ms_heredar_ajenas(pg_temp.u('a1'));
  assert r = '{"heredadas": 1, "confirmadas": 1}', r::text;
  -- Idempotente.
  assert app.ms_heredar_ajenas(pg_temp.u('a1')) = '{"heredadas": 0, "confirmadas": 0}';
  assert (select bool_and(app.sala_propia_de(pg_temp.u('a1'), pg_temp.k(x)) = pg_temp.sh('a1', 'TyO'))
            from unnest(array['s1', 's2', 's7']) x);
  -- Nada se movió ni se liberó.
  assert not exists (select id, sala_id, fecha, turno, espacio, inicio, fin, liberada_en from antes
                     except select id, sala_id, fecha, turno, espacio, inicio, fin, liberada_en from public.programaciones_quirofano);
  assert (pg_temp.prog(pg_temp.k('p1'))).estado = 'propuesta', 'la de Urología sigue como estaba';
  assert (pg_temp.prog(pg_temp.k('p2'))).estado = 'programada', 'la propia queda programada';
  assert (pg_temp.prestamo_de(pg_temp.k('p1'))).heredado;
  -- La vecina, intacta: su sala fija sigue con «Todos» y sin préstamos.
  assert app.sala_propia_de(pg_temp.u('a2'), pg_temp.k('sb')) is null;
  assert not exists (select from public.mesa_prestamos x where x.unidad_id = pg_temp.u('a2'));
end $$;

set local role authenticated;
do $$
declare
  e jsonb;
begin
  -- En «Mi servicio» de TyO: «Prestado a URO», en lectura (sin nombre); no se recupera ni se mueve.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 1);
  assert e -> 'prestamo' -> 'tomado' ->> 'abreviatura' = 'URO', e::text;
  assert e -> 'prestamo' -> 'tomado' -> 'cirugia' -> 'paciente' ->> 'nombre' is null, e::text;
  assert e -> 'cirugia' ->> 'notas' is null and e -> 'cirugia' -> 'diagnostico' = 'null'::jsonb, e::text;
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', e -> 'prestamo' ->> 'id')) like 'P0001: Ya lo apartó otro servicio%';
  assert pg_temp.error_de(format('select app.fn_ms_datos(%L, null)', pg_temp.k('p1'))) like 'P0002:%';
  e := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 2);
  assert e -> 'prestamo' = 'null'::jsonb and e -> 'cirugia' ->> 'programacionId' = pg_temp.k('p2')::text, e::text;

  -- ── 2. Urología la libera en la mesa: el lugar regresa a TyO ──────────────────────────────────
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_liberar(pg_temp.k('p1'), pg_temp.version(pg_temp.k('p1')));
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K'))) = 'P0001: Esa sala no la usa ese servicio';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 1);
  assert e -> 'prestamo' = 'null'::jsonb and e -> 'cirugia' = 'null'::jsonb, e::text;
end $$;

-- ── 3. Cirujano, sangre y notas ─────────────────────────────────────────────────────────────────
do $$
declare
  c jsonb;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_ms_datos(pg_temp.k('p2'), pg_temp.version(pg_temp.k('p2')), pg_temp.u('e1'),
                          '{"paquetes": 2, "tipo": "O-"}', '  Arco en C  ');
  c := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 2) -> 'cirugia';
  assert c -> 'sangre' = '{"paquetes": 2, "tipo": "O-"}' and c ->> 'notas' = 'Arco en C'
     and c ->> 'cirujanoId' = pg_temp.u('e1')::text, c::text;
  assert pg_temp.error_de(format($q$select app.fn_ms_datos(%L, null, null, '{"paquetes": 11}')$q$, pg_temp.k('p2'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_datos(%L, null, %L)$q$, pg_temp.k('p2'), pg_temp.u('e2'))) like '22023:%';
  -- Vuelve a la cola y se programa otra vez: la sangre y las notas siguen.
  perform app.fn_ms_desprogramar(pg_temp.k('p2'));
  r := app.fn_ms_programar('cirugia', pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('K'), 'matutino', 1::smallint, false, 120);
  perform pg_temp.guardar('p3', (r ->> 'programacion_id')::uuid);
  c := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 1) -> 'cirugia';
  assert c -> 'sangre' = '{"paquetes": 2, "tipo": "O-"}' and c ->> 'notas' = 'Arco en C', c::text;
  -- Vacío quita.
  perform app.fn_ms_datos(pg_temp.k('p3'), null);
  c := pg_temp.espacio_ms(pg_temp.k('s1'), pg_temp.d('K'), 1) -> 'cirugia';
  assert c -> 'sangre' = 'null'::jsonb and c ->> 'notas' is null, c::text;
  -- El jefe de la vecina y el médico de la colegiada no la tocan.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_ms_datos(%L, null)', pg_temp.k('p3'))) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.fn_ms_datos(%L, null)', pg_temp.k('p3'))) like '42501:%';
end $$;
reset role;

rollback;
