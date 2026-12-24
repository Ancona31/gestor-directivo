-- Pruebas de «los turnos y su configuración, una vez por lectura» (Mi servicio y la mesa).
-- Dos unidades en zonas distintas: A (Ciudad de México), con Cirugía general A (dueña de S1, S2, S4–S7) y
-- S3 de la colegiada; B (Tijuana), la vecina, con su sala propia SB. Datos ficticios; nada depende de la hora.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000facade' || n)::uuid $$;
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
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true) returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0000face0a' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000face0c' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98077160' || n, '1M1990OR', 'Externa Ficticia ' || n);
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
  (pg_temp.u('a1'), 'Hospital de prueba A (turnos)', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B (turnos)', 'America/Tijuana');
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
-- Un horario propio de S1, otro de la unidad en fin de semana, y la vecina con sus propias reglas.
insert into public.mesa_horarios (unidad_id, servicio_id, sala_id, jornada, turno, papel_inicio, papel_fin, primera, fin_aprovechable, segundo_no_antes)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k('s1'), 'entre_semana', 'matutino', '07:00', '15:00', '07:15', '14:45', '09:00'),
       (pg_temp.u('a1'), pg_temp.u('b1'), null, 'acumulada', 'nocturno', '19:00', '08:00', '20:00', '07:30', '22:00');
insert into public.quirofano_unidad (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2')) on conflict do nothing;
update public.quirofano_unidad set espacios_por_turno = 3 where unidad_id = pg_temp.u('a2');

-- Cada turno de la semana, armado solo (app.ms_turno_json y app.mesa_turno_json), tiene que salir igual que
-- en la lectura de la semana, que lee los tramos y la configuración una vez.
create or replace function pg_temp.semana_igual(tipo text, lunes date) returns integer
language plpgsql security definer as $$
declare
  s jsonb := case tipo when 'ms' then app.ms_sesion_json() else app.mesa_sesion_json() end;
  l jsonb := case tipo when 'ms' then app.ms_semana(lunes) else app.mesa_semana(lunes) end -> 'turnos';
  v_esperados jsonb;
  x jsonb;
  solo jsonb;
begin
  for x in select y from jsonb_array_elements(l) y loop
    solo := case tipo
      when 'ms' then app.ms_turno_json(s, (x ->> 'salaId')::uuid, (x ->> 'fecha')::date, (x ->> 'turno')::public.turno_quirurgico)
      else app.mesa_turno_json(s, (x ->> 'salaId')::uuid, (x ->> 'fecha')::date, (x ->> 'turno')::public.turno_quirurgico) end;
    assert x = solo, format('%s %s: semana %s, solo %s', tipo, lunes, x, solo);
  end loop;
  -- Los mismos turnos y en el orden de siempre.
  select coalesce(jsonb_agg(jsonb_build_array(t.sala_id, t.fecha, t.turno) order by t.o), '[]'::jsonb) into v_esperados
    from app.tramos_de_la_unidad((s ->> 'unidad')::uuid, lunes, lunes + 6) with ordinality
           t (sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido, excepcion_id, o)
   where tipo = 'mesa' or app.sala_propia_de((s ->> 'unidad')::uuid, t.sala_id) = (s ->> 'sh')::uuid;
  assert v_esperados = (select coalesce(jsonb_agg(jsonb_build_array(y -> 'salaId', y -> 'fecha', y -> 'turno') order by o), '[]'::jsonb)
                          from jsonb_array_elements(l) with ordinality z (y, o)), tipo || ': el orden de los turnos';
  return jsonb_array_length(l);
end $$;
-- Lo libre de cada día del mes (de Mi servicio y de la mesa), contra app.mesa_horas turno por turno.
create or replace function pg_temp.mes_igual(tipo text, mes date) returns void
language plpgsql security definer as $$
declare
  s jsonb := case tipo when 'ms' then app.ms_sesion_json() else app.mesa_sesion_json() end;
  x jsonb;
  n integer;
begin
  for x in select y from jsonb_array_elements(case tipo when 'ms' then app.ms_mes(mes) else app.mesa_mes(mes) end) y loop
    select coalesce(sum((app.mesa_horas((s ->> 'unidad')::uuid, t.sala_id, t.fecha, t.turno, null) ->> 'libres')::integer), 0) into n
      from app.tramos_de_la_unidad((s ->> 'unidad')::uuid, (x ->> 'fecha')::date, (x ->> 'fecha')::date) t
     where t.asignacion in ('servicio', 'colegiada')
       and (tipo = 'mesa' or app.sala_propia_de((s ->> 'unidad')::uuid, t.sala_id) = (s ->> 'sh')::uuid);
    -- La mesa cuenta como libre entero el turno que solo tiene lo prestado sin tomar (así desde siempre): esos días no.
    continue when tipo = 'mesa' and exists (select from public.mesa_prestamos k where k.unidad_id = (s ->> 'unidad')::uuid
                                              and k.fecha = (x ->> 'fecha')::date and k.recuperado_en is null);
    assert (x ->> 'libres')::integer = n, format('%s %s: mes %s, turnos %s', tipo, x ->> 'fecha', x ->> 'libres', n);
  end loop;
end $$;
create or replace function pg_temp.turno_de(l jsonb, sala text, fecha date, turno text) returns jsonb
language sql stable as $$
  select x from jsonb_array_elements(l -> 'turnos') x
   where (x ->> 'salaId')::uuid = pg_temp.k(sala) and x ->> 'fecha' = turno_de.fecha::text and x ->> 'turno' = turno_de.turno
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Permisos: las lecturas, como siempre; las nuevas, solo por dentro ─────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.ms_semana(date)', 'app.ms_mes(date)', 'app.mesa_semana(date)', 'app.mesa_mes(date)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array[
    'app.mesa_config_turnos(uuid, uuid[])', 'app.mesa_turnos_de(uuid, date, date, uuid[])',
    'app.mesa_horas_con(uuid, uuid, date, public.turno_quirurgico, jsonb, jsonb, integer, integer)',
    'app.mesa_abierto_con(uuid, public.salas, date, public.turno_quirurgico, public.asignacion_tramo, uuid, text)',
    'app.mesa_turno_json_1155_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb, boolean)',
    'app.mesa_turno_json_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb, boolean)',
    'app.ms_turno_json_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE')
       and not has_function_privilege('service_role', f, 'EXECUTE'), f || ': solo por dentro';
  end loop;
end $$;
set local role authenticated;

-- ── 1. Con de todo: dos en un turno, completo, lleno por duración, préstamos, ofrecida, cerrada y festivo ──
do $$
declare
  w jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.ms('a', pg_temp.k('c01'), 's1', pg_temp.d('A'), 1, 120);
  perform pg_temp.ms('b', pg_temp.k('c02'), 's1', pg_temp.d('A'), 2, 90);
  perform pg_temp.ms('c', pg_temp.k('c03'), 's2', pg_temp.d('A'), 1, 330);
  perform pg_temp.ms('d', pg_temp.k('c04'), 's4', pg_temp.d('B'), 1, 90);
  perform app.fn_ms_mover(pg_temp.k('d'), null, pg_temp.k('s4'), pg_temp.d('B'), 'matutino', 1::smallint, true);
  perform pg_temp.ms('e', pg_temp.k('c05'), 's5', pg_temp.d('C'), 1, 90);
  perform app.fn_ms_prestar(pg_temp.k('s6'), pg_temp.d('C'), 'matutino', false);
  perform app.fn_ms_prestar(pg_temp.k('s6'), pg_temp.d('C'), 'vespertino', true);
  perform app.fn_ms_ofrecer(pg_temp.k('s7'), true);
  perform app.fn_ms_cerrar_fecha(pg_temp.k('s5'), pg_temp.d('w2_2'), null, 'Mantenimiento');
  -- Seis salas, siete días, tres turnos.
  assert pg_temp.semana_igual('ms', pg_temp.d('L1')) = 126;
  assert pg_temp.semana_igual('ms', pg_temp.d('L1') + 7) = 126;
  assert pg_temp.semana_igual('ms', pg_temp.d('L1') + 28) = 126, 'una semana vacía';
  perform pg_temp.mes_igual('ms', pg_temp.d('A'));
  perform pg_temp.mes_igual('ms', pg_temp.d('C'));
  -- El horario es el de cada sala y jornada; el lleno, el cerrado y lo ofrecido, los suyos.
  w := app.ms_semana(pg_temp.d('L1'));
  assert pg_temp.turno_de(w, 's1', pg_temp.d('A'), 'matutino') -> 'horario' ->> 'L' = '450', w::text;
  assert pg_temp.turno_de(w, 's2', pg_temp.d('A'), 'matutino') -> 'horario' ->> 'L' = '330';
  assert pg_temp.turno_de(w, 's1', pg_temp.d('L1') + 5, 'nocturno') -> 'horario' ->> 'L' = '690';
  assert pg_temp.turno_de(w, 's1', pg_temp.d('A'), 'nocturno') -> 'horario' ->> 'L' = '600';
  assert (pg_temp.turno_de(w, 's2', pg_temp.d('A'), 'matutino') ->> 'turnoCompleto')::boolean;
  assert jsonb_array_length(pg_temp.turno_de(w, 's1', pg_temp.d('A'), 'matutino') -> 'espacios') >= 2;
  assert pg_temp.turno_de(w, 's1', pg_temp.d('A'), 'matutino') -> 'espacios' -> 0 -> 'cirugia' ->> 'cirugiaId' = pg_temp.k('c01')::text;
  w := app.ms_semana(pg_temp.d('L1') + 7);
  assert (pg_temp.turno_de(w, 's5', pg_temp.d('w2_2'), 'matutino') ->> 'cerrado')::boolean;
  assert (pg_temp.turno_de(w, 's7', pg_temp.d('C'), 'matutino') ->> 'ofrecidoAbierto')::boolean;
  -- El festivo del mes, en su día y solo ahí.
  assert (select x ->> 'festivo' from jsonb_array_elements(app.ms_mes(pg_temp.d('F'))) x where x ->> 'fecha' = pg_temp.d('F')::text)
         = 'Día ficticio de prueba';
end $$;

-- ── 2. Quien mira cambia, la igualdad no: moderador, médico de la colegiada y residente ────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.semana_igual('mesa', pg_temp.d('L1')) = 147;
  assert pg_temp.semana_igual('mesa', pg_temp.d('L1') + 7) = 147;
  perform pg_temp.mes_igual('mesa', pg_temp.d('A'));
  perform pg_temp.mes_igual('mesa', pg_temp.d('C'));
  -- Ortopedia no tiene salas propias: su semana sale vacía.
  assert pg_temp.semana_igual('ms', pg_temp.d('L1')) = 0;
  perform pg_temp.mes_igual('ms', pg_temp.d('A'));
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.semana_igual('mesa', pg_temp.d('L1')) = 147;
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.semana_igual('ms', pg_temp.d('L1')) = 126;
  assert pg_temp.semana_igual('mesa', pg_temp.d('L1') + 7) = 147;
end $$;

-- ── 3. El formato de fecha de la sesión no estorba ────────────────────────────────────────────────
do $$
declare
  a jsonb;
  b jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  a := app.ms_mes(pg_temp.d('C'));
  b := app.mesa_semana(pg_temp.d('L1') + 7);
  set local datestyle = 'SQL, DMY';
  assert app.ms_mes(pg_temp.d('C')) = a and app.mesa_semana(pg_temp.d('L1') + 7) = b;
  set local datestyle = 'ISO, MDY';
end $$;

-- ── 4. La vecina: su sala, sus reglas (3 por turno) y su horario; nada de A ────────────────────────
do $$
declare
  w jsonb;
  s text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.semana_igual('ms', pg_temp.d('L1')) = 21;
  assert pg_temp.semana_igual('mesa', pg_temp.d('L1')) = 21;
  perform pg_temp.mes_igual('ms', pg_temp.d('A'));
  perform pg_temp.mes_igual('mesa', pg_temp.d('A'));
  w := app.ms_semana(pg_temp.d('L1'));
  assert jsonb_array_length(pg_temp.turno_de(w, 'sb', pg_temp.d('A'), 'matutino') -> 'espacios') = 3
     and pg_temp.turno_de(w, 'sb', pg_temp.d('A'), 'matutino') -> 'horario' ->> 'L' = '330', w::text;
  w := w || jsonb_build_object('mesa', app.mesa_semana(pg_temp.d('L1')), 'mes', app.ms_mes(pg_temp.d('A')));
  foreach s in array array['s1', 's2', 's3', 's4', 's5', 's6', 's7', 'c01', 'a'] loop
    assert w::text not like '%' || pg_temp.k(s)::text || '%', s;
  end loop;
  assert w::text not like '%Externa Ficticia%' and w::text not like '%Día ficticio de prueba%';
  -- Y A no ve la sala de la vecina.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.mesa_semana(pg_temp.d('L1'))::text not like '%' || pg_temp.k('sb')::text || '%';
  -- Sin sesión, nada.
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select app.ms_semana(%L)', pg_temp.d('L1'))) like '42501:%';
  assert pg_temp.error_de(format('select app.mesa_semana(%L)', pg_temp.d('L1'))) like '42501:%';
end $$;
-- La configuración y los turnos de una unidad con salas de otra: nada.
reset role;
do $$
begin
  assert app.mesa_config_turnos(pg_temp.u('a2'), array[pg_temp.k('s1')]) -> 'horarios' = '{}'::jsonb;
  assert not exists (select from app.mesa_turnos_de(pg_temp.u('a2'), pg_temp.d('A'), pg_temp.d('A'), array[pg_temp.k('s1')]));
end $$;
rollback;
