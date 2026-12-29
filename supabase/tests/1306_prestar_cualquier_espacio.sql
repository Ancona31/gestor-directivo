-- Pruebas de «prestar cualquiera de los espacios del turno» (Mi servicio; Ángel, 24-dic).
-- Dos unidades: A (a1), con Cirugía general A (b3, CG, dueña de S1, S2, S4 y S5), Ortopedia A (b1, moderador e1),
-- un médico de Urología (ca) y S6 de la colegiada; B (a2), la vecina. Días hábiles de semanas futuras: nada
-- depende de la hora.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000beca00' || n)::uuid $$;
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
create or replace function pg_temp.externa(n text, vigente boolean default true) returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0beca0a000' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0beca0c000' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98088200' || n, '1M1990OR', 'Externa Ficticia ' || n);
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
-- Piso (como 1138): ingreso con diagnóstico y protocolo completo.
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura de cadera derecha Garden IV', p_tratamiento_requerido => 'Hemiartroplastia de cadera', p_lado => 'derecho',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', pg_temp.d('hoy'), null, null,
                                     gen_random_uuid(), null);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A (prestar)', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B (prestar)', 'America/Tijuana');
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
  foreach s in array array['1', '2', '4', '5'] loop
    perform pg_temp.guardar('s' || s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || s,
              'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
              'fija', pg_temp.sh('a1', 'CG')), null));
  end loop;
  perform pg_temp.guardar('s6', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 6',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a1', 'URO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
-- S6: fija de URO, pero sus chips son «Todos» (de la colegiada): ya no da «propio tramo» a URO.
update public.sala_servicios_permitidos set anulado_en = now() where sala_id = pg_temp.k('s6');
update public.salas set admite = 'todos' where id = pg_temp.k('s6');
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
    'paciente', 'Urología Ficticia ' || n, 'nss', '98088122' || n, 'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0',
    'diagnostico', 'Litiasis renal ficticia', 'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia',
    'cirujano', 'Dr. Prueba Ficticio', 'duracion_min', 90)) ->> 'id')::uuid;
begin
  if listo then
    perform app.fn_mesa_requisitos('pendiente', v, '{"vpo": true, "vpa": true, "labs": true}');
  end if;
  return pg_temp.guardar('u' || n, v);
end $$;
create or replace function pg_temp.prestamo(sala uuid, fecha date) returns public.mesa_prestamos
language sql stable security definer as $$
  select * from public.mesa_prestamos x where x.sala_id = $1 and x.fecha = $2 and x.recuperado_en is null
$$;
grant execute on all functions in schema pg_temp to public;

create or replace function pg_temp.turno_mesa(sala uuid, fecha date, turno text default 'matutino') returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.mesa_semana(fecha - (extract(isodow from fecha)::integer - 1)) -> 'turnos') x
   where (x ->> 'salaId')::uuid = sala and x ->> 'fecha' = fecha::text and x ->> 'turno' = turno
$$;
create or replace function pg_temp.version(id uuid) returns integer
language sql stable security definer as $$ select version from public.programaciones_quirofano where programaciones_quirofano.id = $1 $$;
grant execute on all functions in schema pg_temp to public;

-- Falla con ese texto (exacto o con «%»); si no, dice cuál salió.
create or replace function pg_temp.falla(consulta text, esperado text) returns void
language plpgsql as $$
declare
  e text := pg_temp.error_de(consulta);
begin
  assert e like esperado, format('%s · se esperaba %s', e, esperado);
end $$;
-- Presta en un turno (como la sesión) y guarda el préstamo con nombre.
create or replace function pg_temp.presta(nombre text, sala text, fecha date, espacio integer, turno text default 'matutino',
                                          clave uuid default null) returns integer
language plpgsql as $$
declare
  r jsonb := app.fn_ms_prestar(pg_temp.k(sala), fecha, turno::public.turno_quirurgico, false, clave, espacio);
begin
  perform pg_temp.guardar(nombre, (r ->> 'prestamo_id')::uuid);
  return (r ->> 'espacio')::integer;
end $$;
-- Los préstamos vivos del turno, por espacio.
create or replace function pg_temp.prestados(sala text, fecha date, turno text default 'matutino') returns text
language sql security definer as $$
  select coalesce(string_agg(x.espacio || case when x.tomado_en is not null then '*' else '' end, ',' order by x.espacio), '')
    from public.mesa_prestamos x
   where x.sala_id = pg_temp.k(prestados.sala) and x.fecha = prestados.fecha and x.turno::text = prestados.turno and x.recuperado_en is null
$$;
-- Lo guardado de cada cirugía es lo que dice la cadena, y nada (reservas incluidas) se encima.
create or replace function pg_temp.sin_encimar(sala text, fecha date) returns void
language plpgsql security definer as $$
declare
  h jsonb := app.mesa_horas(pg_temp.u('a1'), pg_temp.k(sala), fecha, 'matutino', null);
begin
  assert not exists (select from jsonb_array_elements(h -> 'filas') x, jsonb_array_elements(h -> 'filas') y
                      where (x ->> 'espacio')::int < (y ->> 'espacio')::int
                        and (x ->> 'fin_min')::int > (y ->> 'inicio_min')::int), h::text;
  assert not exists (select from jsonb_array_elements(h -> 'filas') x
                       join public.programaciones_quirofano p on p.id = (x ->> 'programacion_id')::uuid
                      where app.mesa_minuto_de(p.unidad_id, p.fecha, p.inicio) <> (x ->> 'inicio_min')::int), h::text;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Una sola firma; permisos ─────────────────────────────────────────────────────────────────
do $$
declare
  f text := 'app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer, jsonb)';
begin
  assert (select count(*) from pg_proc where pronamespace = 'app'::regnamespace and proname = 'fn_ms_prestar') = 1;
  assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE')
     and not has_function_privilege('service_role', f, 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.mesa_no_completo(jsonb)', 'EXECUTE');
end $$;

set local role authenticated;
-- ── 1. El que se tocó, en cualquier orden; sin decir cuál, el último ─────────────────────────────
do $$
declare
  v_clave uuid := gen_random_uuid();
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.presta('a1', 's1', pg_temp.d('K'), 1) = 1 and pg_temp.prestados('s1', pg_temp.d('K')) = '1';
  assert pg_temp.presta('a2', 's1', pg_temp.d('K'), 2) = 2 and pg_temp.prestados('s1', pg_temp.d('K')) = '1,2';
  assert pg_temp.presta('b2', 's2', pg_temp.d('K'), 2) = 2 and pg_temp.prestados('s2', pg_temp.d('K')) = '2';
  assert pg_temp.presta('b1', 's2', pg_temp.d('K'), 1) = 1 and pg_temp.prestados('s2', pg_temp.d('K')) = '1,2';
  perform pg_temp.sin_encimar('s1', pg_temp.d('K'));
  -- El reintento con la misma clave no duplica.
  assert pg_temp.presta('c1', 's4', pg_temp.d('K'), 1, 'matutino', v_clave) = 1;
  assert pg_temp.presta('c1', 's4', pg_temp.d('K'), 1, 'matutino', v_clave) = 1;
  assert pg_temp.prestados('s4', pg_temp.d('K')) = '1';
  -- La versión de antes (sin espacio): el último libre.
  assert app.fn_ms_prestar(pg_temp.k('s5'), pg_temp.d('K'), 'matutino', false) ->> 'espacio' = '2';
  assert app.fn_ms_prestar(p_sala => pg_temp.k('s5'), p_fecha => pg_temp.d('K'), p_turno => 'matutino', p_completo => false,
                           p_clave => gen_random_uuid()) ->> 'espacio' = '1';
  -- Ocupado, y los que no son del turno.
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 1)', pg_temp.k('s4'), pg_temp.d('K')),
    'P0001: Ese espacio se acaba de ocupar');
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 3)', pg_temp.k('s4'), pg_temp.d('K')),
    '22023: Solo se prestan los espacios del turno');
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 0)', pg_temp.k('s4'), pg_temp.d('K')),
    '22023: Solo se prestan los espacios del turno');
  -- El turno completo, como siempre: solo vacío.
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', true)', pg_temp.k('s4'), pg_temp.d('K')),
    'P0001: El turno completo%');
  -- Recuperar el 1 y volverlo a prestar («Deshacer»): el mismo.
  perform app.fn_ms_recuperar(pg_temp.k('a1'));
  assert pg_temp.prestados('s1', pg_temp.d('K')) = '2';
  assert pg_temp.presta('a1', 's1', pg_temp.d('K'), 1) = 1 and pg_temp.prestados('s1', pg_temp.d('K')) = '1,2';
end $$;

-- ── 2. El 1 prestado y el 2 con cirugía propia: nada se encima, y al recuperar vuelve a su hora ────
reset role;
update public.quirofano_unidad set tiempo_sala_min = 150 where unidad_id = pg_temp.u('a1');
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.ms('p', pg_temp.k('c01'), 's4', pg_temp.d('K2'), 2, 90);
  assert pg_temp.horas(pg_temp.k('p')) = '10:00–11:29', pg_temp.horas(pg_temp.k('p'));
  perform pg_temp.presta('d1', 's4', pg_temp.d('K2'), 1);
  assert pg_temp.horas(pg_temp.k('p')) = '10:30–11:59', pg_temp.horas(pg_temp.k('p'));
  perform pg_temp.sin_encimar('s4', pg_temp.d('K2'));
  -- En lo prestado no se programa ni se mueve, y el turno completo no cabe con algo prestado.
  perform pg_temp.falla(format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, ''matutino'', 1::smallint, false, 60)',
           pg_temp.k('c02'), pg_temp.k('s4'), pg_temp.d('K2')),
    'P0001: Ese espacio está prestado%');
  perform pg_temp.falla(format('select app.fn_ms_mover(%L, null, %L, %L, ''matutino'', 1::smallint)', pg_temp.k('p'),
           pg_temp.k('s4'), pg_temp.d('K2')),
    'P0001: Ese espacio está prestado%');
  perform pg_temp.falla(format('select app.fn_ms_mover(%L, null, %L, %L, ''matutino'', 1::smallint, true)', pg_temp.k('p'),
           pg_temp.k('s4'), pg_temp.d('K2')),
    'P0001: Ese espacio está prestado%');
  -- Reordenar salta lo prestado: la propia sigue en el 2.
  perform app.fn_ms_ordenar_turno(pg_temp.k('s4'), pg_temp.d('K2'), 'matutino', jsonb_build_array(pg_temp.k('p')));
  assert (pg_temp.prog(pg_temp.k('p'))).espacio = 2 and pg_temp.prestados('s4', pg_temp.d('K2')) = '1';
  perform app.fn_ms_recuperar(pg_temp.k('d1'));
  assert pg_temp.horas(pg_temp.k('p')) = '10:00–11:29', pg_temp.horas(pg_temp.k('p'));
  -- Lo que no cabe, no se presta (el 2 ocupa hasta el final).
  perform app.fn_ms_duracion(pg_temp.k('p'), null, 200);
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 1)', pg_temp.k('s4'), pg_temp.d('K2')),
    'P0001: No cabe:%');
  assert pg_temp.horas(pg_temp.k('p')) = '10:00–13:19', pg_temp.horas(pg_temp.k('p'));
end $$;
reset role;
update public.quirofano_unidad set tiempo_sala_min = 60, espacios_por_turno = 3 where unidad_id = pg_temp.u('a1');
set local role authenticated;
-- Con tres por turno: el de en medio, entre dos cirugías propias.
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.ms('q1', pg_temp.k('c02'), 's5', pg_temp.d('K2'), 1, 60);
  perform pg_temp.ms('q3', pg_temp.k('c03'), 's5', pg_temp.d('K2'), 3, 60);
  assert pg_temp.horas(pg_temp.k('q3')) = '09:00–09:59', pg_temp.horas(pg_temp.k('q3'));
  assert pg_temp.presta('m2', 's5', pg_temp.d('K2'), 2) = 2;
  assert pg_temp.horas(pg_temp.k('q3')) = '10:00–10:59', pg_temp.horas(pg_temp.k('q3'));
  perform pg_temp.sin_encimar('s5', pg_temp.d('K2'));
end $$;
reset role;
update public.quirofano_unidad set tiempo_sala_min = 120, espacios_por_turno = 2 where unidad_id = pg_temp.u('a1');
set local role authenticated;

-- ── 3. Otro servicio toma el 1 en la mesa, con el 2 libre: el espacio, no el turno completo ─────────
do $$
declare
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform app.fn_ms_recuperar(pg_temp.k('a2'));
  -- En la mesa: el 1 prestado; el 2 sigue siendo de su dueña.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := pg_temp.turno_mesa(pg_temp.k('s1'), pg_temp.d('K'));
  assert t -> 'espacios' -> 0 -> 'prestamo' ->> 'tomado' = 'false' and t -> 'espacios' -> 1 -> 'prestamo' = 'null'::jsonb, t::text;
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('01');
  perform pg_temp.pendiente('02');
  perform pg_temp.falla(format('select app.fn_mesa_apartar(''pendiente'', %L, %L, %L, ''matutino'', 1::smallint, true)',
           pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K')),
    'P0001: Esa sala no la usa ese servicio');
  perform pg_temp.falla(format('select app.fn_mesa_apartar(''pendiente'', %L, %L, %L, ''matutino'', 2::smallint)',
           pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K')),
    'P0001: Esa sala no la usa ese servicio');
  perform pg_temp.guardar('t1', (app.fn_mesa_apartar('pendiente', pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K'),
                                                     'matutino', 1::smallint) ->> 'programacion_id')::uuid);
  assert pg_temp.prestados('s1', pg_temp.d('K')) = '1*' and pg_temp.horas(pg_temp.k('t1')) = '08:00–09:29', pg_temp.horas(pg_temp.k('t1'));
  -- Ya tomado, tampoco lo vuelve turno completo; ni moviéndose desde otra sala.
  perform pg_temp.falla(format('select app.fn_mesa_mover(%L, null, %L, %L, ''matutino'', 1::smallint, true)', pg_temp.k('t1'),
           pg_temp.k('s1'), pg_temp.d('K')),
    'P0001: Esa sala no la usa ese servicio');
  perform pg_temp.guardar('t2', (app.fn_mesa_apartar('pendiente', pg_temp.k('u02'), pg_temp.k('s6'), pg_temp.d('K'),
                                                     'matutino', 1::smallint) ->> 'programacion_id')::uuid);
  perform pg_temp.falla(format('select app.fn_mesa_mover(%L, null, %L, %L, ''matutino'', 1::smallint, true)', pg_temp.k('t2'),
           pg_temp.k('s4'), pg_temp.d('K')),
    'P0001: Esa sala no la usa ese servicio');
  assert pg_temp.prestados('s4', pg_temp.d('K')) = '1';
  -- La dueña usa su 2: detrás de la ajena, sin encimarse; y la programación oficial trae las dos.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.ms('r', pg_temp.k('c04'), 's1', pg_temp.d('K'), 2, 60);
  assert pg_temp.horas(pg_temp.k('r')) = '09:30–10:29', pg_temp.horas(pg_temp.k('r'));
  perform pg_temp.sin_encimar('s1', pg_temp.d('K'));
  perform pg_temp.falla(format('select app.fn_ms_recuperar(%L)', pg_temp.k('a1')),
    'P0001: Ya lo apartó%');
  -- Quien tomó el 1 usa todo lo que quepa (sin límite: Ángel, 24-dic), pero nunca encima de la que ya está en el 2.
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_duracion(pg_temp.k('t1'), null, 200);
  assert pg_temp.horas(pg_temp.k('t1')) = '08:00–11:19' and pg_temp.horas(pg_temp.k('r')) = '11:20–12:19', pg_temp.horas(pg_temp.k('r'));
  perform pg_temp.sin_encimar('s1', pg_temp.d('K'));
  perform pg_temp.falla(format('select app.fn_mesa_duracion(%L, null, 300)', pg_temp.k('t1')), 'P0001: No cabe:%');
  perform pg_temp.sin_encimar('s1', pg_temp.d('K'));
  -- Si la suelta, el 1 vuelve a «libre en la mesa» y la propia no se pierde.
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_mover(pg_temp.k('t1'), null, pg_temp.k('s6'), pg_temp.d('K'), 'matutino', 2::smallint);
  assert pg_temp.prestados('s1', pg_temp.d('K')) = '1' and (pg_temp.prog(pg_temp.k('r'))).liberada_en is null;
  perform pg_temp.sin_encimar('s1', pg_temp.d('K'));
  perform app.fn_mesa_mover(pg_temp.k('t1'), null, pg_temp.k('s1'), pg_temp.d('K'), 'matutino', 1::smallint);
  assert pg_temp.prestados('s1', pg_temp.d('K')) = '1*';
  -- El turno completo prestado sí se toma completo.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform app.fn_ms_prestar(pg_temp.k('s1'), pg_temp.d('K2'), 'matutino', true, null, 1);
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_mover(pg_temp.k('t2'), null, pg_temp.k('s1'), pg_temp.d('K2'), 'matutino', 1::smallint, true);
  assert (pg_temp.prog(pg_temp.k('t2'))).turno_completo;
end $$;
-- La programación oficial (semana ya cerrada): la ajena en el 1 y la propia en el 2, las dos.
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.presta('z1', 's2', pg_temp.d('Z'), 1);
  perform pg_temp.ms('z', pg_temp.k('c05'), 's2', pg_temp.d('Z'), 2, 60);
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('03');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u03'), pg_temp.k('s2'), pg_temp.d('Z'), 'matutino', 1::smallint);
end $$;
reset role;
do $$
declare
  v jsonb := app.oficial_filas(pg_temp.u('a1'), pg_temp.d('Z'));
begin
  assert v::text like '%Urología Ficticia 03%' and v::text like '%Externa Ficticia 05%', v::text;
end $$;
set local role authenticated;

-- ── 4. El Mes de la mesa: día por día, los mismos números que la semana ──────────────────────────
-- Lo que pinta la semana (`libresEnLaMesa` y `espaciosDeServicio`, mesa/contadores.ts), sacado de app.mesa_semana.
create or replace function pg_temp.libres_semana(t jsonb, n integer) returns integer
language plpgsql as $$
declare
  hay boolean := (t ->> 'abierto')::boolean and not (t ->> 'turnoCompleto')::boolean and (t ->> 'quedanMin')::int > 0;
  ofr boolean := (t ->> 'ofrecidoAbierto')::boolean;
  propia boolean := t ->> 'propiaDe' is not null;
  extra integer := case when t ->> 'extraLibre' is not null then 1 else 0 end;
  x jsonb;
  total integer := 0;
  libre boolean;
  prestado boolean;
begin
  if not (t ->> 'abierto')::boolean or (not propia and not hay) then return 0; end if;
  for e in 1 .. n loop
    if (t ->> 'turnoCompleto')::boolean and e > 1 then exit; end if;
    select y into x from jsonb_array_elements(t -> 'espacios') y where (y ->> 'espacio')::int = e;
    libre := x is null or (jsonb_typeof(x -> 'cirugia') = 'null' and jsonb_typeof(x -> 'bloqueo') = 'null');
    prestado := exists (select from jsonb_array_elements(t -> 'prestados') y where (y ->> 'espacio')::int = e and not (y ->> 'tomado')::boolean);
    if libre and (not propia or (ofr and hay) or prestado) then total := total + 1; end if;
  end loop;
  return total + case when not propia or ofr then extra else 0 end;
end $$;
create or replace function pg_temp.mes_como_semana(mes date) returns integer
language plpgsql as $$
declare
  x jsonb;
  w jsonb;
  l date;
  v_n integer;
  v_libres integer;
  v_por jsonb;
  dias integer := 0;
begin
  for x in select y from jsonb_array_elements(app.mesa_mes(mes)) y loop
    if l is distinct from date_trunc('week', (x ->> 'fecha')::date)::date then
      l := date_trunc('week', (x ->> 'fecha')::date)::date;
      w := app.mesa_semana(l);
      v_n := (w -> 'reglas' ->> 'espaciosPorTurno')::integer;
    end if;
    select coalesce(sum(pg_temp.libres_semana(t, v_n)), 0) into v_libres
      from jsonb_array_elements(w -> 'turnos') t where t ->> 'fecha' = x ->> 'fecha';
    select coalesce(jsonb_object_agg(z.sh, z.n), '{}'::jsonb) into v_por
      from (select e -> 'cirugia' ->> 'servicioHospitalId' as sh, sum(case when (t ->> 'turnoCompleto')::boolean then v_n else 1 end) as n
              from jsonb_array_elements(w -> 'turnos') t, jsonb_array_elements(t -> 'espacios') e
             where t ->> 'fecha' = x ->> 'fecha' and jsonb_typeof(e -> 'cirugia') = 'object'
               and e -> 'cirugia' ->> 'servicioHospitalId' is distinct from t ->> 'propiaDe'
             group by 1) z;
    assert (x ->> 'libres')::integer = v_libres and x -> 'porServicio' = v_por,
      format('%s: mes %s %s, semana %s %s', x ->> 'fecha', x ->> 'libres', x -> 'porServicio', v_libres, v_por);
    dias := dias + 1;
  end loop;
  return dias;
end $$;
create or replace function pg_temp.del_mes(fecha date) returns jsonb
language sql as $$ select x from jsonb_array_elements(app.mesa_mes($1)) x where x ->> 'fecha' = $1::text $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  d date;
  antes integer;
begin
  -- Solo S6 es de la colegiada: un día sin nada en ella, 6 libres (3 turnos de 2); los de las salas propias, ninguno.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (pg_temp.del_mes(pg_temp.d('w1_4')) ->> 'libres')::int = 6, pg_temp.del_mes(pg_temp.d('w1_4'))::text;
  -- Un préstamo libre suma uno; tomado, deja de sumar y cuenta para quien lo tomó.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.presta('w4', 's2', pg_temp.d('w1_4'), 1);
  perform pg_temp.presta('w4b', 's2', pg_temp.d('w1_4'), 2);
  perform app.fn_ms_prestar(pg_temp.k('s2'), pg_temp.d('w1_4'), 'vespertino', true);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (pg_temp.del_mes(pg_temp.d('w1_4')) ->> 'libres')::int = 9, pg_temp.del_mes(pg_temp.d('w1_4'))::text;
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('04');
  perform pg_temp.pendiente('05');
  perform pg_temp.pendiente('06');
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u04'), pg_temp.k('s2'), pg_temp.d('w1_4'), 'matutino', 1::smallint);
  assert (pg_temp.del_mes(pg_temp.d('w1_4')) ->> 'libres')::int = 8
     and pg_temp.del_mes(pg_temp.d('w1_4')) -> 'porServicio' = jsonb_build_object(pg_temp.sh('a1', 'URO')::text, 1),
     pg_temp.del_mes(pg_temp.d('w1_4'))::text;
  -- En la sala de la colegiada: dos cortas (queda el espacio extra) y un turno completo.
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u05'), pg_temp.k('s6'), pg_temp.d('w1_4'), 'vespertino', 1::smallint, true);
  assert pg_temp.del_mes(pg_temp.d('w1_4')) -> 'porServicio' = jsonb_build_object(pg_temp.sh('a1', 'URO')::text, 3);
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u06'), pg_temp.k('s6'), pg_temp.d('w1_3'), 'matutino', 1::smallint, false, 30);
  perform pg_temp.pendiente('07');
  antes := (pg_temp.del_mes(pg_temp.d('w1_3')) ->> 'libres')::int;
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u07'), pg_temp.k('s6'), pg_temp.d('w1_3'), 'matutino', 2::smallint, false, 30);
  assert (pg_temp.del_mes(pg_temp.d('w1_3')) ->> 'libres')::int = antes, 'el lugar extra';
  -- Lleno por su duración, sin marca.
  perform pg_temp.pendiente('08');
  perform app.fn_mesa_apartar('pendiente', pg_temp.k('u08'), pg_temp.k('s6'), pg_temp.d('w1_3'), 'vespertino', 1::smallint, false, 330);
  -- Ofrecida: antes de la junta (K, en la carga) no suma; iniciada (J) sí. Lo del dueño en su sala no se cuenta.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform app.fn_ms_ofrecer(pg_temp.k('s5'), true);
  perform pg_temp.ms('o1', pg_temp.k('c06'), 's5', pg_temp.d('J2'), 1, 60);
  perform app.fn_ms_cerrar_fecha(pg_temp.k('s5'), pg_temp.d('w2_3'), null, 'Mantenimiento');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (pg_temp.del_mes(pg_temp.d('J')) ->> 'libres')::int = 12, pg_temp.del_mes(pg_temp.d('J'))::text;
  assert (pg_temp.del_mes(pg_temp.d('J2')) ->> 'libres')::int = 11
     and pg_temp.del_mes(pg_temp.d('J2')) -> 'porServicio' = '{}'::jsonb, pg_temp.del_mes(pg_temp.d('J2'))::text;
  assert (pg_temp.del_mes(pg_temp.d('w2_3')) ->> 'libres')::int = 6, 'cerrada ese día';
  -- Todo el mes, contra sus semanas; lo mismo para quien lo mire.
  foreach d in array array[pg_temp.d('K'), pg_temp.d('J'), pg_temp.d('Z')] loop
    assert pg_temp.mes_como_semana(d) >= 28;
  end loop;
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.mes_como_semana(pg_temp.d('J'));
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.mes_como_semana(pg_temp.d('J'));
  -- La vecina: su sala es propia, así que su Mes solo trae lo que ella prestó.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (pg_temp.del_mes(pg_temp.d('K')) ->> 'libres')::int = 0, pg_temp.del_mes(pg_temp.d('K'))::text;
  perform app.fn_ms_prestar(pg_temp.k('sb'), pg_temp.d('K'), 'vespertino', false, null, 1);
  assert (pg_temp.del_mes(pg_temp.d('K')) ->> 'libres')::int = 1;
  perform pg_temp.mes_como_semana(pg_temp.d('K'));
end $$;

-- ── 5. La vecina no presta en las salas de A ni ve sus préstamos ──────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''vespertino'', false, null, 1)', pg_temp.k('s1'), pg_temp.d('K')),
    'P0002:%');
  perform pg_temp.falla(format('select app.fn_ms_recuperar(%L)', pg_temp.k('b1')),
    'P0002:%');
  assert app.mesa_semana(pg_temp.d('LK'))::text not like '%' || pg_temp.k('b1')::text || '%';
  assert app.fn_ms_prestar(pg_temp.k('sb'), pg_temp.d('K'), 'matutino', false, null, 1) ->> 'espacio' = '1';
  assert pg_temp.prestados('s1', pg_temp.d('K'), 'vespertino') = '';
  perform pg_temp.como(null);
  perform pg_temp.falla(format('select app.fn_ms_prestar(%L, %L, ''matutino'', false, null, 2)', pg_temp.k('s2'), pg_temp.d('J')),
    '42501:%');
end $$;
reset role;
rollback;
