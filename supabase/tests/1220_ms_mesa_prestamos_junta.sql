-- Pruebas de 1220 (Mi servicio por bloques, S4): la sala propia, lo prestado y lo ofrecido en la mesa
-- de la colegiada, y la junta abierta que congela a los jefes (apartar, mover, liberar, tiempo de sala
-- y turno completo) en las salas de la colegiada y en lo prestado.
-- Dos unidades (las mismas de 1202_ms_prestamos_ofrecer.sql):
--   A (a1): Ortopedia A (b1, TyO, anfitrión; su jefe e1 es moderador de fábrica); Cirugía general A
--   (b3, CG, dueña de las salas propias S1, S2, S4, S5); médico de la colegiada ca (Urología, rol de jefe
--   en la mesa). S6: de la colegiada (chips «Todos»). Semanas: K en la carga, J en junta (en_sesion),
--   Z cerrada.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001220' || n)::uuid $$;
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
  v_pa uuid := ('00000000-0000-0000-0000-0001220a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0001220c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98012200' || n, '1M1990OR', 'Externa Ficticia ' || n);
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1220', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1220', 'America/Tijuana');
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
    'paciente', 'Urología Ficticia ' || n, 'nss', '98000122' || n, 'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0',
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

set local role authenticated;
-- ── 1. La lectura de la mesa: turno completo prestado sin «cirugía» vacía; lo que reserva ──────
do $$
declare
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform app.fn_ms_prestar(pg_temp.k('s1'), pg_temp.d('K'), 'matutino', true);
  perform app.fn_ms_prestar(pg_temp.k('s2'), pg_temp.d('K'), 'matutino', false);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := pg_temp.turno_mesa(pg_temp.k('s1'), pg_temp.d('K'));
  assert (t ->> 'turnoCompleto')::boolean and jsonb_array_length(t -> 'espacios') = 1, t::text;
  assert t -> 'espacios' -> 0 -> 'cirugia' = 'null'::jsonb and t -> 'espacios' -> 0 -> 'bloqueo' = 'null'::jsonb, t::text;
  assert (t -> 'espacios' -> 0 -> 'prestamo' ->> 'completo')::boolean
     and (t -> 'espacios' -> 0 -> 'prestamo' ->> 'reservaMin')::int = 120, t::text;
  -- Un espacio prestado: libre en la mesa, reserva su tiempo de sala; el espacio 1 sigue de la dueña.
  t := pg_temp.turno_mesa(pg_temp.k('s2'), pg_temp.d('K'));
  assert t -> 'espacios' -> 1 -> 'prestamo' ->> 'reservaMin' = '120' and t -> 'espacios' -> 1 -> 'cirugia' = 'null'::jsonb, t::text;
  assert t -> 'espacios' -> 0 -> 'prestamo' = 'null'::jsonb, t::text;
end $$;

-- ── 2. El dueño no aparta en la mesa en su sala propia, ni lo que prestó u ofreció ─────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('cirugia', %L, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('c01'), pg_temp.k('s2'), pg_temp.d('K'))) = 'P0001: Tu sala propia se programa en Mi servicio';
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('cirugia', %L, %L, %L, 'matutino', 1::smallint, true)$q$,
           pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('K'))) = 'P0001: Tu sala propia se programa en Mi servicio';
  perform app.fn_ms_ofrecer(pg_temp.k('s5'), true);
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('cirugia', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('c01'), pg_temp.k('s5'), pg_temp.d('Z'))) = 'P0001: Tu sala propia se programa en Mi servicio';
  -- Los demás sí toman lo prestado (aunque la sala no los admita en sus chips).
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('01');
  perform pg_temp.pendiente('02');
  perform pg_temp.pendiente('03');
  perform pg_temp.pendiente('04');
  perform pg_temp.pendiente('05');
  perform pg_temp.guardar('p1', (app.fn_mesa_apartar('pendiente', pg_temp.k('u01'), pg_temp.k('s1'), pg_temp.d('K'),
                                                     'matutino', 1::smallint, true, 90) ->> 'programacion_id')::uuid);
  assert (pg_temp.prestamo(pg_temp.k('s1'), pg_temp.d('K'))).tomado_programacion_id = pg_temp.k('p1');
  assert pg_temp.horas(pg_temp.k('p1')) = '08:00–09:29', pg_temp.horas(pg_temp.k('p1'));
end $$;

-- En Mi servicio de CG: «Prestado a URO» (con sus siglas) y la cirugía ajena en lectura.
do $$
declare
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  t := (select x from jsonb_array_elements(app.ms_semana(pg_temp.d('LK')) -> 'turnos') x
         where (x ->> 'salaId')::uuid = pg_temp.k('s1') and x ->> 'fecha' = pg_temp.d('K')::text and x ->> 'turno' = 'matutino');
  assert t -> 'espacios' -> 0 -> 'prestamo' -> 'tomado' ->> 'abreviatura' = 'URO', t::text;
  assert t -> 'espacios' -> 0 -> 'prestamo' -> 'tomado' -> 'cirugia' -> 'paciente' ->> 'nombre' is null, t::text;
  assert t -> 'espacios' -> 0 -> 'prestamo' -> 'tomado' ->> 'apartadoEn' is not null, t::text;
end $$;

-- ── 3. Tomar un préstamo al MOVER (carga) y soltarlo al irse; luego el dueño lo recupera ────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.guardar('p2', (app.fn_mesa_apartar('pendiente', pg_temp.k('u02'), pg_temp.k('s6'), pg_temp.d('K'),
                                                     'matutino', 1::smallint) ->> 'programacion_id')::uuid);
  r := app.fn_mesa_mover(pg_temp.k('p2'), pg_temp.version(pg_temp.k('p2')), pg_temp.k('s2'), pg_temp.d('K'), 'matutino', 2::smallint);
  assert (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).tomado_programacion_id = pg_temp.k('p2');
  assert pg_temp.horas(pg_temp.k('p2')) = '10:00–11:29', pg_temp.horas(pg_temp.k('p2'));
  assert (pg_temp.prog(pg_temp.k('p2'))).colocada_en is not null;
  -- Mientras está tomado, la dueña no lo recupera.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).id))
         = 'P0001: Ya lo apartó otro servicio: no se recupera';
  -- Se va de ahí: el préstamo vuelve a «libre en la mesa» (no regresa solo a la dueña).
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_mesa_mover(pg_temp.k('p2'), pg_temp.version(pg_temp.k('p2')), pg_temp.k('s6'), pg_temp.d('K'), 'matutino', 1::smallint);
  assert (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).tomado_en is null;
  assert (pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).recuperado_en is null;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  r := app.fn_ms_recuperar((pg_temp.prestamo(pg_temp.k('s2'), pg_temp.d('K'))).id);
  assert (r ->> 'recuperado')::boolean, r::text;
  -- Recuperado: la sala vuelve a ser solo de CG en la mesa.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('u03'), pg_temp.k('s2'), pg_temp.d('K'))) = 'P0001: Esa sala no la usa ese servicio';
end $$;

-- ── 4. Junta abierta (J): los jefes, congelados en la colegiada y en lo prestado ──────────────
reset role;
insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio, prestado_por)
values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.sh('a1', 'CG'), pg_temp.k('s4'), pg_temp.d('J'), 'matutino', 2, pg_temp.u('e3'));
set local role authenticated;
do $$
declare
  r jsonb;
begin
  -- El moderador acomoda lo de Urología en una sala de la colegiada y en lo prestado.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('j1', (app.fn_mesa_apartar('pendiente', pg_temp.k('u03'), pg_temp.k('s6'), pg_temp.d('J'),
                                                     'matutino', 1::smallint) ->> 'programacion_id')::uuid);
  perform pg_temp.guardar('j2', (app.fn_mesa_apartar('pendiente', pg_temp.k('u04'), pg_temp.k('s4'), pg_temp.d('J'),
                                                     'matutino', 2::smallint) ->> 'programacion_id')::uuid);
  assert (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('J'))).tomado_programacion_id = pg_temp.k('j2');
  -- El jefe de Urología: no mueve, no libera, no cambia el tiempo de sala ni el turno completo.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.error_de(format($q$select app.fn_mesa_mover(%L, null, %L, %L, 'vespertino', 1::smallint)$q$,
           pg_temp.k('j1'), pg_temp.k('s6'), pg_temp.d('J'))) like 'P0001: Durante la junta acomoda el moderador%';
  assert pg_temp.error_de(format($q$select app.fn_mesa_mover(%L, null, %L, %L, 'matutino', 1::smallint, true)$q$,
           pg_temp.k('j1'), pg_temp.k('s6'), pg_temp.d('J'))) like 'P0001: Durante la junta acomoda el moderador%';
  assert pg_temp.error_de(format('select app.fn_mesa_liberar(%L)', pg_temp.k('j1')))
         like 'P0001: Durante la junta acomoda el moderador%';
  assert pg_temp.error_de(format('select app.fn_mesa_duracion(%L, null, 120)', pg_temp.k('j1')))
         like 'P0001: Durante la junta acomoda el moderador%';
  assert pg_temp.error_de(format('select app.fn_mesa_liberar(%L)', pg_temp.k('j2')))
         like 'P0001: Durante la junta acomoda el moderador%';
  assert pg_temp.error_de(format($q$select app.fn_mesa_mover(%L, null, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('j2'), pg_temp.k('s6'), pg_temp.d('J2'))) like 'P0001: Durante la junta acomoda el moderador%';
  -- Tampoco aparta en la colegiada.
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('u05'), pg_temp.k('s6'), pg_temp.d('J2'))) like 'P0001: Durante la junta acomoda el moderador%';
  -- Nada cambió.
  assert (pg_temp.prog(pg_temp.k('j1'))).liberada_en is null and (pg_temp.prog(pg_temp.k('j1'))).turno = 'matutino';
  assert (pg_temp.prog(pg_temp.k('j2'))).liberada_en is null;
  -- El moderador sí: mueve lo tomado fuera de lo prestado (vuelve libre) y lo regresa; cambia el tiempo
  -- de sala, lo pasa a turno completo y libera.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_mesa_mover(pg_temp.k('j2'), null, pg_temp.k('s6'), pg_temp.d('J2'), 'matutino', 1::smallint);
  assert (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('J'))).tomado_en is null;
  perform app.fn_mesa_mover(pg_temp.k('j2'), null, pg_temp.k('s4'), pg_temp.d('J'), 'matutino', 2::smallint);
  assert (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('J'))).tomado_programacion_id = pg_temp.k('j2');
  r := app.fn_mesa_duracion(pg_temp.k('j1'), null, 120);
  assert (pg_temp.prog(pg_temp.k('j1'))).duracion_min = 120, r::text;
  perform app.fn_mesa_mover(pg_temp.k('j1'), null, pg_temp.k('s6'), pg_temp.d('J'), 'matutino', 1::smallint, true);
  assert (pg_temp.prog(pg_temp.k('j1'))).turno_completo;
  r := app.fn_mesa_liberar(pg_temp.k('j1'));
  assert (r ->> 'liberada')::boolean, r::text;
  -- La dueña no presta ni recupera mientras sesiona.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$select app.fn_ms_prestar(%L, %L, 'vespertino')$q$, pg_temp.k('s4'), pg_temp.d('J')))
         like 'P0001: Junta abierta%';
end $$;

-- ── 5. La vecina no ve ni toca nada de A ───────────────────────────────────────────────────────
do $$
declare
  m jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Apartar (con ids de A) en el préstamo de A, mover, liberar o cambiar lo de A: «no existe».
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 2::smallint)$q$,
           pg_temp.k('u05'), pg_temp.k('s4'), pg_temp.d('J'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_mesa_apartar('pendiente', %L, %L, %L, 'matutino', 1::smallint, true)$q$,
           pg_temp.k('u05'), pg_temp.k('s1'), pg_temp.d('K'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_mesa_mover(%L, null, %L, %L, 'matutino', 1::smallint)$q$,
           pg_temp.k('j2'), pg_temp.k('s6'), pg_temp.d('J2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_liberar(%L)', pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_mesa_duracion(%L, null, 120)', pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_ms_recuperar(%L)', (pg_temp.prestamo(pg_temp.k('s4'), pg_temp.d('J'))).id))
         like 'P0002:%';
  -- Su mesa no trae las salas, los préstamos ni los pacientes de A.
  m := app.mesa_semana(pg_temp.d('LK'));
  assert m::text not like '%' || pg_temp.k('s1')::text || '%' and m::text not like '%Urología Ficticia%', m::text;
  assert m::text not like '%' || (pg_temp.prestamo(pg_temp.k('s1'), pg_temp.d('K'))).id::text || '%';
  -- Lo de A sigue igual.
  assert (pg_temp.prestamo(pg_temp.k('s1'), pg_temp.d('K'))).tomado_programacion_id = pg_temp.k('p1');
  assert (pg_temp.prog(pg_temp.k('p1'))).liberada_en is null;
end $$;

reset role;
rollback;
