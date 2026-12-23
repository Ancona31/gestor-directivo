-- Pruebas de 1203–1205 (Mi servicio por bloques, S0): préstamos (M8–M12), ofrecer los espacios
-- libres, la junta abierta, la sala propia en la mesa, cerrar por fecha y reglas.
-- Dos unidades:
--   A (a1): Ortopedia A (b1, TyO, anfitrión; su jefe e1 es moderador de fábrica); Cirugía general A
--   (b3, CG, dueña de las salas propias S1, S2, S4, S5); médico de la colegiada ca (Urología, rol de jefe
--   en la mesa). S6: fija de URO con chips «Todos» (de la colegiada). Semanas: K en la carga, J en junta
--   (en_sesion), Z cerrada.
--   B (a2): Ortopedia B (b2, TyO), la vecina, con su sala propia SB.
-- Ninguna prueba depende de la hora del día: días hábiles no festivos de K, J y Z (de hoy + 14).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001202' || n)::uuid $$;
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
  v_pa uuid := ('00000000-0000-0000-0000-0000121a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000121c00' || n)::uuid;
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1202', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1202', 'America/Tijuana');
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
  union all select 'J', pg_temp.d('w2_1') union all select 'Z', pg_temp.d('w3_1')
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
    'paciente', 'Urología Ficticia ' || n, 'nss', '98000012' || n, 'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0',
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

set local role authenticated;
-- ── 1. M8–M12: prestar, tomar, recuperar (semana K, en la carga) ───────────────────────────────
do $$
declare
  r jsonb;
  h jsonb;
  k public.mesa_prestamos;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- M8: turno vacío; prestar el turno completo: nada más se programa ahí; reserva 120.
  r := app.fn_ms_prestar(pg_temp.k('s1'), pg_temp.d('K'), 'matutino', true);
  assert (r ->> 'espacio')::int = 1 and (r ->> 'turno_completo')::boolean, r::text;
  h := pg_temp.cadena(pg_temp.k('s1'), pg_temp.d('K'));
  assert (h ->> 'suma')::int = 120 and (h ->> 'completo')::boolean, h::text;
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 2::smallint, false, 60)$q$,
           pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('K'))) like 'P0001:%';
  -- Con algo puesto, el turno completo no se presta.
  perform pg_temp.ms('q1', pg_temp.k('c01'), 's2', pg_temp.d('K'), 1, 150);
  assert pg_temp.error_de(format($q$select app.fn_ms_prestar(%L, %L, 'matutino', true)$q$, pg_temp.k('s2'), pg_temp.d('K')))
         = 'P0001: El turno completo solo se presta con el turno vacío';
  -- M9: e1 150 programada; prestar un espacio: el último base libre (e2), reserva 120: 10:30–12:29.
  r := app.fn_ms_prestar(pg_temp.k('s2'), pg_temp.d('K'), 'matutino', false, pg_temp.u('71'));
  perform pg_temp.guardar('k2', (r ->> 'prestamo_id')::uuid);
  assert (r ->> 'espacio')::int = 2 and not (r ->> 'turno_completo')::boolean, r::text;
  assert (app.fn_ms_prestar(pg_temp.k('s2'), pg_temp.d('K'), 'matutino', false, pg_temp.u('71')) ->> 'repetido')::boolean;
  h := pg_temp.cadena(pg_temp.k('s2'), pg_temp.d('K'));
  assert (select (x ->> 'inicio_min')::int = 630 and (x ->> 'fin_min')::int = 750
            from jsonb_array_elements(h -> 'filas') x where (x ->> 'espacio')::int = 2), h::text;
  -- El dueño no programa encima de lo prestado.
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 2::smallint, false, 60)$q$,
           pg_temp.k('c02'), pg_temp.k('s2'), pg_temp.d('K'))) like 'P0001: Ese espacio está prestado%';
  -- Ya no queda espacio libre que prestar.
  assert pg_temp.error_de(format($q$select app.fn_ms_prestar(%L, %L, 'matutino')$q$, pg_temp.k('s2'), pg_temp.d('K')))
         like 'P0001: No queda un espacio libre%';
  -- M12: e1 60 + préstamo e2 (120): sobran 150 → sin extra.
  perform pg_temp.ms('q3', pg_temp.k('c03'), 's4', pg_temp.d('K'), 1, 60);
  perform app.fn_ms_prestar(pg_temp.k('s4'), pg_temp.d('K'), 'matutino');
  h := pg_temp.cadena(pg_temp.k('s4'), pg_temp.d('K'));
  assert h -> 'extra_libre' = 'null'::jsonb and (h ->> 'quedan')::int = 150, h::text;
  -- Los moderadores reciben el aviso en la app.
  assert pg_temp.registro('prestado') = 3;
end $$;

-- M10: Urología (fuera de los chips de S2) aparta lo prestado en la mesa; protocolo duro ahí.
do $$
declare
  r jsonb;
  m jsonb;
  t jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('01');
  perform pg_temp.pendiente('02', false);
  -- Sin protocolo completo, no (también en lo prestado).
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('u02'), pg_temp.k('s2'), pg_temp.d('K'))) like 'P0001: Falta:%';
  -- Lo no prestado de la sala propia de CG, no.
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('u01'), pg_temp.k('s4'), pg_temp.d('K2'))) = 'P0001: Esa sala no la usa ese servicio';
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('u01'), pg_temp.k('s2'), pg_temp.d('K'), 'matutino', 2::smallint, false, 90);
  perform pg_temp.guardar('qu', (r ->> 'programacion_id')::uuid);
  assert pg_temp.horas(pg_temp.k('qu')) = '10:30–11:59', pg_temp.horas(pg_temp.k('qu'));
  assert (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).tomado_programacion_id = pg_temp.k('qu');
  assert pg_temp.registro('prestado_tomado') = 1;
  -- La mesa lo ve: el turno de la sala propia con su préstamo tomado.
  m := app.mesa_semana(pg_temp.d('LK'));
  t := (select x from jsonb_array_elements(m -> 'turnos') x
         where (x ->> 'salaId')::uuid = pg_temp.k('s2') and x ->> 'fecha' = pg_temp.d('K')::text and x ->> 'turno' = 'matutino');
  assert t ->> 'propiaDe' = pg_temp.sh('a1', 'CG')::text and t -> 'prestados' -> 0 ->> 'tomado' = 'true', t::text;
  assert t -> 'espacios' -> 1 -> 'prestamo' ->> 'tomado' = 'true' and t -> 'espacios' -> 1 -> 'cirugia' ->> 'colocadaEn' is not null, t::text;
  -- El turno completo prestado (S1) se ve como préstamo libre, no como bloqueo.
  t := (select x from jsonb_array_elements(m -> 'turnos') x
         where (x ->> 'salaId')::uuid = pg_temp.k('s1') and x ->> 'fecha' = pg_temp.d('K')::text and x ->> 'turno' = 'matutino');
  assert t -> 'espacios' -> 0 -> 'prestamo' ->> 'completo' = 'true' and t -> 'espacios' -> 0 -> 'bloqueo' = 'null'::jsonb, t::text;
end $$;

do $$
declare
  l jsonb;
  t jsonb;
  r jsonb;
begin
  -- En Mi servicio: «Prestado a URO» con la cirugía en lectura (iniciales, sin nombre).
  perform pg_temp.cuenta(pg_temp.u('f3'));
  l := app.ms_semana(pg_temp.d('LK'));
  t := (select x from jsonb_array_elements(l -> 'turnos') x
         where (x ->> 'salaId')::uuid = pg_temp.k('s2') and x ->> 'fecha' = pg_temp.d('K')::text and x ->> 'turno' = 'matutino');
  assert t -> 'espacios' -> 1 -> 'prestamo' -> 'tomado' ->> 'servicioHospitalId' = pg_temp.sh('a1', 'URO')::text, t::text;
  assert t -> 'espacios' -> 1 -> 'prestamo' -> 'tomado' -> 'cirugia' -> 'paciente' ->> 'nombre' is null, t::text;
  assert t -> 'espacios' -> 1 -> 'prestamo' -> 'tomado' -> 'cirugia' -> 'paciente' ->> 'iniciales' = 'U.F.', t::text;
  -- Tomado: el dueño ya no lo recupera.
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', pg_temp.k('k2')))
         = 'P0001: Ya lo apartó otro servicio: no se recupera';
  -- Liberar lo tomado: vuelve a «libre en la mesa» (no al dueño) y vuelve a reservar 120.
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_liberar(pg_temp.k('qu'));
  assert (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).tomado_en is null;
  assert (pg_temp.cadena(pg_temp.k('s2'), pg_temp.d('K')) ->> 'suma')::int = 270;
  -- M11: ahora sí se recupera; «Deshacer» lo vuelve a prestar en el mismo espacio.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_ms_recuperar(pg_temp.k('k2'));
  assert (r ->> 'recuperado')::boolean;
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', pg_temp.k('k2'))) = 'P0001: Ese préstamo ya se recuperó';
  assert (pg_temp.cadena(pg_temp.k('s2'), pg_temp.d('K')) ->> 'suma')::int = 150;
  r := app.fn_ms_prestar(pg_temp.k('s2'), pg_temp.d('K'), 'matutino');
  assert (r ->> 'espacio')::int = 2;
  assert pg_temp.registro('recuperado') = 1;
end $$;

-- ── 2. Junta abierta (J): no se presta ni recupera; el dueño sigue programando ─────────────────
reset role;
insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, prestado_por)
values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s4'), pg_temp.d('J'), 'vespertino', 2, pg_temp.u('e3'));
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$select app.fn_ms_prestar(%L, %L, 'matutino')$q$, pg_temp.k('s1'), pg_temp.d('J')))
         like 'P0001: Junta abierta%';
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('J'))).id))
         like 'P0001: Junta abierta%';
  r := app.fn_ms_programar('cirugia', pg_temp.k('c04'), pg_temp.k('s1'), pg_temp.d('J'), 'matutino', 1::smallint, false, 60);
  assert r ->> 'estado' = 'programada';
end $$;

-- ── 3. Ofrecer los espacios libres (S5) ─────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  -- Quien no configura ni es dueña: no.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format('select app.fn_ms_ofrecer(%L, true)', pg_temp.k('s5'))) like '42501:%';
  -- Una sala de la colegiada no «ofrece» (ya es de todos).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_ms_ofrecer(%L, true)', pg_temp.k('s6'))) like 'P0001: Solo una sala propia%';
  -- La dueña la ofrece.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_ms_ofrecer(pg_temp.k('s5'), true);
  assert (r ->> 'ofreceLibres')::boolean;
  -- En la carga: libre con candado (Urología no aparta).
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('03');
  perform pg_temp.pendiente('04');
  perform pg_temp.pendiente('05');
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('u03'), pg_temp.k('s5'), pg_temp.d('K'))) = 'P0001: Esa sala no la usa ese servicio';
  -- En la junta: solo el moderador.
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('u03'), pg_temp.k('s5'), pg_temp.d('J'))) like 'P0001: Durante la junta acomoda el moderador%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('u03'), pg_temp.k('s5'), pg_temp.d('J'), 'matutino', 1::smallint);
  assert r ->> 'origen' = 'junta', r::text;
  -- La dueña sigue programando lo suyo ofrecido y libre, en junta.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_ms_programar('cirugia', pg_temp.k('c05'), pg_temp.k('s5'), pg_temp.d('J'), 'matutino', 2::smallint, false, 60);
  assert r ->> 'estado' = 'programada';
  -- Cerrada (Z): el jefe aparta lo ofrecido → «por autorizar».
  perform pg_temp.como(pg_temp.u('da'));
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('u04'), pg_temp.k('s5'), pg_temp.d('Z'), 'matutino', 1::smallint);
  assert r ->> 'autorizacion' = 'por_autorizar' and r ->> 'estado' = 'propuesta', r::text;
  -- Sin «propio tramo»: la fija de URO con chips «Todos» (colegiada) también queda por autorizar.
  r := app.fn_mesa_apartar('pendiente', pg_temp.k('u05'), pg_temp.k('s6'), pg_temp.d('Z'), 'matutino', 1::smallint);
  assert r ->> 'autorizacion' = 'por_autorizar' and r ->> 'estado' = 'propuesta', r::text;
  assert pg_temp.solicitudes() = 2;
end $$;

-- ── 4. Configurar: cerrar por fecha, reglas ─────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  -- Con cirugías vivas ese día, no.
  assert pg_temp.error_de(format($q$select app.fn_ms_cerrar_fecha(%L, %L, null, 'Mantenimiento')$q$,
           pg_temp.k('s4'), pg_temp.d('K'))) like 'P0001: Esa sala tiene un espacio prestado%'
      or pg_temp.error_de(format($q$select app.fn_ms_cerrar_fecha(%L, %L, null, 'Mantenimiento')$q$,
           pg_temp.k('s4'), pg_temp.d('K'))) like 'P0001: Esa sala tiene 1 cirugía%';
  r := app.fn_ms_cerrar_fecha(pg_temp.k('s4'), pg_temp.d('Z'), null, 'Mantenimiento');
  assert not (r ->> 'repetido')::boolean;
  assert (app.fn_ms_cerrar_fecha(pg_temp.k('s4'), pg_temp.d('Z'), null, 'Mantenimiento') ->> 'repetido')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_ms_programar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c06'), pg_temp.k('s4'), pg_temp.d('Z'))) = 'P0001: Sala cerrada ese día';
  perform app.fn_ms_quitar_cierre((r ->> 'excepcion_id')::uuid);
  perform app.fn_ms_programar('cirugia', pg_temp.k('c06'), pg_temp.k('s4'), pg_temp.d('Z'), 'matutino', 1::smallint, false, 60);
  -- Reglas: tiempo de sala de fábrica (la jefatura del quirófano y los moderadores).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mesa_guardar_reglas(2::smallint, 180::smallint, null, 90::smallint);
  assert (r ->> 'tiempoSalaMin')::int = 90, r::text;
  assert pg_temp.error_de('select app.fn_mesa_guardar_reglas(2::smallint, 180::smallint, null, 20::smallint)') like '22023:%';
  -- La configuración de salas dice cuál es propia y si ofrece.
  c := (select x from jsonb_array_elements(app.mesa_configuracion_salas()) x where (x ->> 'salaId')::uuid = pg_temp.k('s5'));
  assert c ->> 'propiaDe' = pg_temp.sh('a1', 'CG')::text and (c ->> 'ofreceLibres')::boolean, c::text;
  -- Pasar a propia (solo CG) una sala con cirugías futuras de otros servicios: no.
  assert pg_temp.error_de(format('select app.fn_mesa_guardar_permitidos(%L, false, %L)', pg_temp.k('s6'),
           jsonb_build_array(pg_temp.sh('a1', 'CG')))) like 'P0001: Esa sala tiene 1 cirugía(s) de otros servicios%';
end $$;

-- ── 5. La vecina no ve ni toca nada de A ───────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_ms_prestar(%L, %L, 'matutino')$q$, pg_temp.k('s4'), pg_temp.d('K2')))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('K'))).id))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_ofrecer(%L, false)', pg_temp.k('s5'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ms_cerrar_fecha(%L, %L)$q$, pg_temp.k('s4'), pg_temp.d('K2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_quitar_cierre(%L)', gen_random_uuid())) like 'P0002:%';
  assert app.ms_semana(pg_temp.d('LK'))::text not like '%Urología Ficticia%';
  -- Su propia sala sí la presta (y no aparece en A).
  perform app.fn_ms_prestar(pg_temp.k('sb'), pg_temp.d('K2'), 'matutino');
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert not (app.fn_ms_ofrecer(pg_temp.k('s5'), false) ->> 'ofreceLibres')::boolean;
end $$;

reset role;
rollback;
