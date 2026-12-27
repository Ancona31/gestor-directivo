-- Pruebas de compatibilidad de 1200–1205 (Mi servicio por bloques, S0) con Piso y Jefatura.
-- Dos unidades: A (a1): Ortopedia A (b1, TyO; jefe e1; residente c6) con su sala propia S1 (fija
-- convertida); B (a2): Ortopedia B (b2), la vecina.
-- 1. El núcleo común: programar por el camino viejo (app.fn_programar) y por el nuevo
--    (app.fn_ms_programar) deja a Piso igual: estancia «Programado», cirugía programada con su código,
--    cirujano, preparación de la cirugía, historial y material.
-- 2. app.tablero_servicio: las mismas claves que en develop (lista fija) y las de cada cirugía iguales a
--    app.quirofano_cirugia_vista; sala_propia con la regla nueva; preparacion_min 0.
-- 3. app.cirugia_programada_de: mismas claves antes y después de mover; inicio/fin reales.
-- 4. La vecina no ve nada de A.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001203' || n)::uuid $$;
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
create or replace function pg_temp.vista(p uuid) returns jsonb
language sql stable security definer as $$
  select app.quirofano_cirugia_vista(x, app.sala_propia_de(x.unidad_id, x.sala_id)) from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.t(fecha date, minuto integer) returns timestamptz
language sql stable as $$ select (fecha::timestamp + make_interval(mins => minuto)) at time zone 'America/Mexico_City' $$;
create or replace function pg_temp.estado_cx(id uuid) returns text
language sql stable security definer as $$ select estado::text from public.cirugias c where c.id = estado_cx.id $$;
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true) returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0000122a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000122c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98012000' || n, '1M1990OR', 'Externa Ficticia ' || n);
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1203', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1203', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d6']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2'), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
select app.ms_convertir_fijas(pg_temp.u('a1')), app.ms_convertir_fijas(pg_temp.u('a2'));
insert into dias
select 'w1_' || row_number() over (order by x), x
  from (select (app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a1'))) + 14 + i)::date as x from generate_series(0, 4) i) z
 where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), z.x, z.x));
insert into dias select 'A', pg_temp.d('w1_1') union all select 'B', pg_temp.d('w1_2')
  union all select 'hoy', app.hoy_de_la_unidad(pg_temp.u('a1'));
create or replace function pg_temp.cx_de(estancia uuid) returns public.cirugias
language sql stable security definer as $$
  select * from public.cirugias c where c.estancia_id = estancia and c.estado = 'programada'
$$;
create or replace function pg_temp.est(estancia uuid) returns text
language sql stable security definer as $$ select e.estado::text from public.estancias e where e.id = estancia $$;
-- Lo que deja la preparación de la cirugía en Piso (tipos de pendiente abiertos) y el historial.
create or replace function pg_temp.huella_piso(estancia uuid) returns jsonb
language sql stable security definer as $$
  select jsonb_build_object(
    'estancia', (select e.estado from public.estancias e where e.id = estancia),
    'cirugia', (select jsonb_build_object('estado', c.estado, 'cie9', c.procedimiento_planeado_cie9,
                                          'texto', c.procedimiento_planeado_texto, 'cie10', c.diagnostico_cie10,
                                          'cirujano', c.cirujano_id is not null, 'origen', c.origen,
                                          'vigente', c.programacion_actual_id is not null)
                  from public.cirugias c where c.estancia_id = estancia and c.estado = 'programada'),
    'pendientes', (select coalesce(jsonb_agg(p.tipo order by p.tipo), '[]') from public.pendientes p
                    where p.estancia_id = estancia and p.estado = 'abierto'),
    'material', (select count(*) from public.solicitudes_material m
                  join public.cirugias c on c.id = m.cirugia_id where c.estancia_id = estancia),
    'historial', (select coalesce(jsonb_agg(x.tipo order by x.tipo), '[]') from public.programacion_cambios x
                   join public.cirugias c on c.programacion_actual_id = x.programacion_id
                  where c.estancia_id = estancia))
$$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1138000011'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1138000029'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.completar(pg_temp.k('p2'));
end $$;

-- ── 1. El núcleo común: mismo efecto en Piso por los dos caminos ───────────────────────────────
do $$
declare
  r1 jsonb;
  r2 jsonb;
  h1 jsonb;
  h2 jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Una sola fn_programar, misma firma (9 valores por omisión), y las nuevas RPC concedidas.
  assert (select pronargdefaults from pg_proc
           where oid = 'app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid, text, text, text, text)'::regprocedure) = 9;
  r1 := app.fn_programar(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t(pg_temp.d('A'), 480), 120,
                         p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba');
  r2 := app.fn_ms_programar('estancia', pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.d('A'), 'matutino', 2::smallint, false, 120,
                            p_codigos => jsonb_build_object('procedimiento_cie9', '81.54',
                                                           'procedimiento_texto', 'ATR derecha de prueba'));
  assert r1 ->> 'estado_paciente' = 'programado' and r2 ->> 'estado_paciente' = 'programado', r1::text || r2::text;
  h1 := pg_temp.huella_piso(pg_temp.k('p1'));
  h2 := pg_temp.huella_piso(pg_temp.k('p2'));
  assert h1 = h2, h1::text || ' ≠ ' || h2::text;
  assert h1 -> 'cirugia' ->> 'cie9' = '81.54' and h1 -> 'historial' = '["programada"]'::jsonb, h1::text;
  -- La vieja quedó con hora fija; la nueva, en la cadena después de ella.
  assert (pg_temp.prog((r1 ->> 'programacion_id')::uuid)).hora_fija;
  assert not (pg_temp.prog((r2 ->> 'programacion_id')::uuid)).hora_fija;
  assert pg_temp.horas((r1 ->> 'programacion_id')::uuid) = '08:00–09:59'
     and pg_temp.horas((r2 ->> 'programacion_id')::uuid) = '10:00–11:59';
  perform pg_temp.guardar('q1', (r1 ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('q2', (r2 ->> 'programacion_id')::uuid);
end $$;

-- ── 2. app.tablero_servicio: mismas claves que en develop ──────────────────────────────────────
do $$
declare
  t jsonb;
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := app.tablero_servicio(pg_temp.d('hoy'), pg_temp.d('hoy') + 30);
  assert (select array_agg(x order by x) from jsonb_object_keys(t) x)
         = array['ausencias', 'cerrados', 'cirugias', 'cirujanos', 'desde', 'estrenado', 'festivos', 'hasta', 'hoy',
                 'no_realizadas', 'preparacion_min', 'puede_programar', 'salas', 'servicio', 'servicio_hospital',
                 'tramos', 'turnos', 'zona'], t::text;
  assert (t ->> 'preparacion_min')::int = 0;
  -- Las salas propias (S1; S2 es de la colegiada) y sus turnos abiertos.
  assert jsonb_array_length(t -> 'salas') = 1 and (t -> 'salas' -> 0 ->> 'id')::uuid = pg_temp.k('s1'), t::text;
  assert not exists (select from jsonb_array_elements(t -> 'tramos') x where (x ->> 'sala_id')::uuid = pg_temp.k('s2'));
  -- Cada cirugía con las mismas claves de siempre; sala_propia con la regla nueva.
  c := (select x from jsonb_array_elements(t -> 'cirugias') x where (x ->> 'id')::uuid = pg_temp.k('q2'));
  assert (c ->> 'sala_propia')::boolean and (c ->> 'inicio_min')::int = 600 and (c ->> 'duracion_min')::int = 120, c::text;
  assert (select array_agg(x order by x) from jsonb_object_keys(c) x)
         = (select array_agg(x order by x) from jsonb_object_keys(pg_temp.vista(pg_temp.k('q2'))) x), c::text;
end $$;

-- ── 3. Lo que Piso lee de la programación vigente, antes y después de mover ────────────────────
do $$
declare
  a jsonb;
  b jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  a := app.cirugia_programada_de(pg_temp.k('p1'));
  -- La vieja (hora fija) se mueve en Mi servicio: entra a la cadena.
  perform app.fn_ms_mover(pg_temp.k('q1'), null, pg_temp.k('s1'), pg_temp.d('B'), 'matutino', 1::smallint);
  b := app.cirugia_programada_de(pg_temp.k('p1'));
  assert (select array_agg(x order by x) from jsonb_object_keys(a) x) = (select array_agg(x order by x) from jsonb_object_keys(b) x),
         a::text || ' / ' || b::text;
  assert a ->> 'fecha' = pg_temp.d('A')::text and b ->> 'fecha' = pg_temp.d('B')::text, b::text;
  assert not (pg_temp.prog(pg_temp.k('q1'))).hora_fija and pg_temp.horas(pg_temp.k('q1')) = '08:00–09:59';
  -- La que se quedó se recorre a la primera hora (inicio y fin reales recalculados).
  assert pg_temp.horas(pg_temp.k('q2')) = '10:00–11:59';
  assert pg_temp.est(pg_temp.k('p1')) = 'programado' and (pg_temp.cx_de(pg_temp.k('p1'))).programacion_actual_id = pg_temp.k('q1');
end $$;

-- ── 4. La vecina ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  t := app.tablero_servicio(pg_temp.d('hoy'), pg_temp.d('hoy') + 30);
  assert jsonb_array_length(t -> 'cirugias') = 0 and jsonb_array_length(t -> 'salas') = 1, t::text;
  assert (t -> 'salas' -> 0 ->> 'id')::uuid = pg_temp.k('sb');
  assert app.cirugia_programada_de(pg_temp.k('p1')) is null;
  assert pg_temp.error_de(format($q$select app.fn_ms_mover(%L, null, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('q1'), pg_temp.k('sb'), pg_temp.d('B'))) like 'P0002:%';
end $$;

reset role;
rollback;
