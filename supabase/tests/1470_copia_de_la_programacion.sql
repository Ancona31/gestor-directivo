-- Pruebas de 1470 (copia guardada de la programación). Dos unidades, A y B, con zonas distintas.
-- 1. Nadie de la app toma ni escribe copias; el contenido de la colegiada solo sale por su función.
-- 2. Mi servicio: una por servicio y día, desde las 23:59 del día anterior en su zona; es lo que lee la
--    pantalla de ese día; tarde, durante ese día; los pasados no se reconstruyen.
-- 3. Colegiada: una por colegiada, desde las 23:59 de su último día aunque cruce dos semanas y nadie la
--    haya cerrado; cada quien ve en la copia lo mismo que en la mesa, y las alergias solo de su servicio.
-- 4. No cambian ni se borran, aunque la programación cambie después.
-- 5. La tarea: el error de uno no detiene a los demás y no deja su contexto puesto.
-- 6. La vecina no ve nada.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001572' || n)::uuid $$;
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
-- Una cirugía de consulta externa de Cirugía general A en cola (ficticia); vigente: protocolo al día.
create or replace function pg_temp.externa(n text, vigente boolean default true, servicio text default 'b1') returns uuid
language plpgsql security definer as $$
declare
  v_pa uuid := ('00000000-0000-0000-0000-0001572a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0001572c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u(servicio), '98015720' || n, '1M1990OR', 'Externa Ficticia ' || n);
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto)
  values (v_cx, pg_temp.u('a1'), pg_temp.u(servicio), v_pa, 'externa', '47.09', 'Apendicectomía ficticia ' || n);
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                          declarado_por, declarado_en, enviada_el, clave_idempotencia)
  values (pg_temp.u('a1'), pg_temp.u(servicio), v_cx, 40, case when vigente then h - 2 else h - 1000 end,
          case when vigente then h - 2 else h - 1000 end, case when vigente then h - 2 else h - 1000 end,
          pg_temp.u(translate(servicio, 'b', 'e')), now(), h - 1, gen_random_uuid());
  return pg_temp.guardar('c' || n, v_cx);
end $$;
-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1470', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1470', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da', 'db']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología Uno', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Ortopedia Dos', null);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Traumatología y Ortopedia');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('cb'), true, false, 'pin', true);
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
  foreach s in array array['1', '2'] loop
    perform pg_temp.guardar('s' || s, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || s,
              'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true)
              || case s when '1' then jsonb_build_object('fija', pg_temp.sh('a1', 'TyO')) else '{}' end, null));
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true,
            'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
select pg_temp.como(null);
select app.ms_convertir_fijas(pg_temp.u('a1'));
-- K: un día hábil de la semana en dos; la colegiada reparte de viernes a jueves y K cae en ella.
insert into dias
select 'K', x from (select (app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a1'))) + 14 + i)::date as x from generate_series(0, 3) i) z
 where not exists (select from app.festivos_de_unidad(pg_temp.u('a1'), z.x, z.x)) order by x limit 1;
insert into dias select 'L', app.lunes_de(pg_temp.d('K'));
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('a8'), j.unidad_id, pg_temp.u('b1'), j.id, pg_temp.d('L'), daterange(pg_temp.d('L') - 3, pg_temp.d('L') + 4),
       now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
  from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a1') and j.quitada_en is null;
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
select pg_temp.u('b8'), j.unidad_id, pg_temp.u('b2'), j.id, pg_temp.d('L'), daterange(pg_temp.d('L'), pg_temp.d('L') + 7),
       now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
  from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a2') and j.quitada_en is null;
select pg_temp.externa('01'), pg_temp.externa('02', true, 'b3');
update public.pacientes set alergias = '{Penicilina}' where nombre_completo in ('Externa Ficticia 01', 'Externa Ficticia 02');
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

create or replace function pg_temp.a_las(unidad text, fecha date, hora text) returns timestamptz
language sql stable security definer as $$
  select (fecha + hora::time) at time zone u.zona_horaria from public.unidades u where u.id = pg_temp.u(unidad)
$$;
create or replace function pg_temp.copia(servicio text, fecha date) returns public.programaciones_guardadas
language sql stable security definer as $$
  select * from public.programaciones_guardadas g where g.servicio_id = pg_temp.u(servicio) and g.fecha = copia.fecha
$$;
-- Los turnos de la mesa de esos días, como los lee ahora quien tiene la sesión.
create or replace function pg_temp.mesa_ahora(desde date, hasta date) returns jsonb
language sql as $$
  select jsonb_agg(t order by l, o)
    from generate_series(date_trunc('week', desde), hasta, interval '7 days') l
   cross join lateral jsonb_array_elements(app.mesa_semana(l::date) -> 'turnos') with ordinality x (t, o)
   where (t ->> 'fecha')::date between desde and hasta
$$;
create or replace function pg_temp.en_orden(t jsonb) returns jsonb
language sql immutable as $$
  select jsonb_agg(x order by x ->> 'fecha', x ->> 'salaId', x ->> 'turno') from jsonb_array_elements(t) x
$$;
grant execute on all functions in schema pg_temp to public;

-- Lo programado: TyO en su sala, Cirugía general (Argus) y Urología en la Sala 2.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.guardar('p1', (app.fn_ms_programar('cirugia', pg_temp.k('c01'), pg_temp.k('s1'), pg_temp.d('K'), 'matutino', 1::smallint,
                                                     false, 120) ->> 'programacion_id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f3'));
  perform pg_temp.guardar('p2', (app.fn_mesa_apartar('cirugia', pg_temp.k('c02'), pg_temp.k('s2'), pg_temp.d('K'), 'matutino', 1::smallint,
                                                     false, 90) ->> 'programacion_id')::uuid);
  perform pg_temp.como(pg_temp.u('da'));
  perform pg_temp.pendiente('01');
  perform pg_temp.guardar('p3', (app.fn_mesa_apartar('pendiente', pg_temp.k('u01'), pg_temp.k('s2'), pg_temp.d('K'), 'matutino', 2::smallint,
                                                     false, 60) ->> 'programacion_id')::uuid);
end $$;
reset role;
select pg_temp.como(null);

-- ── 1. Privilegios ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    foreach f in array array['app.guardar_programaciones(timestamptz)', 'app.guardar_colegiada(uuid, timestamptz)',
                             'app.guardar_programacion_del_servicio(uuid, timestamptz)', 'app.copia_contexto(uuid, uuid)',
                             'app.copia_alergias(uuid, uuid[])', 'app.ms_dias(jsonb, date, date)',
                             'app.mesa_dias(jsonb, date, date, jsonb)'] loop
      assert not has_function_privilege(r, f, 'EXECUTE'), r || ' ' || f;
    end loop;
    foreach f in array array['public.programaciones_guardadas', 'public.colegiadas_guardadas'] loop
      assert not has_table_privilege(r, f, 'INSERT, UPDATE, DELETE, TRUNCATE'), r || ' ' || f;
    end loop;
    assert not has_any_column_privilege(r, 'public.colegiadas_guardadas', 'INSERT, UPDATE');
    assert not has_column_privilege(r, 'public.colegiadas_guardadas', 'completas', 'SELECT');
    assert not has_column_privilege(r, 'public.colegiadas_guardadas', 'contenido', 'SELECT');
  end loop;
  assert has_function_privilege('authenticated', 'app.colegiada_guardada(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.colegiada_guardada(uuid)', 'EXECUTE');
end $$;

-- ── 2. Mi servicio ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  k date := pg_temp.d('K');
  g public.programaciones_guardadas;
  l jsonb;
begin
  -- A las 23:58 todavía toca la de ese día; a las 23:59, la del siguiente. Cada una, una vez.
  assert app.guardar_programacion_del_servicio(pg_temp.u('b1'), pg_temp.a_las('a1', k - 1, '23:58:59'));
  assert (pg_temp.copia('b1', k)).id is null and (pg_temp.copia('b1', k - 1)).id is not null;
  assert app.guardar_programacion_del_servicio(pg_temp.u('b1'), pg_temp.a_las('a1', k - 1, '23:59'));
  assert not app.guardar_programacion_del_servicio(pg_temp.u('b1'), pg_temp.a_las('a1', k, '10:00'));
  g := pg_temp.copia('b1', k);
  assert g.programado_para = pg_temp.a_las('a1', k - 1, '23:59') and g.tomado_en = g.programado_para, g.tomado_en::text;
  assert g.cirugias = 1 and g.zona_horaria = 'America/Mexico_City', g.cirugias::text;
  assert (pg_temp.copia('b1', k - 1)).cirugias = 0, 'un día sin cirugías también se guarda';
  assert g.contenido -> 'alergias' -> (pg_temp.k('p1')::text) -> 'paciente' -> 'alergias' = '["Penicilina"]';
  assert g.contenido -> 'cirugiaDe' ->> (pg_temp.k('p1')::text) = pg_temp.k('c01')::text;
  -- Si la tarea no corrió a su hora, durante el día la toma tarde; la hora del hospital manda.
  assert app.guardar_programacion_del_servicio(pg_temp.u('b2'), pg_temp.a_las('a2', k, '09:14'));
  g := pg_temp.copia('b2', k);
  assert g.programado_para = pg_temp.a_las('a2', k - 1, '23:59') and g.tomado_en = pg_temp.a_las('a2', k, '09:14');
  assert g.contenido::text not like '%Ficticia%', 'nada de la vecina';
  assert app.guardar_programacion_del_servicio(pg_temp.u('b3'), pg_temp.a_las('a1', k - 1, '23:59'));
  g := pg_temp.copia('b3', k);
  assert g.cirugias = 1 and jsonb_array_length(g.contenido -> 'lectura' -> 'franjaColegiada') = 1, 'la que tiene en la colegiada';
  assert g.contenido::text not like '%Externa Ficticia 01%' and g.contenido::text not like '%Urología Ficticia%';
  assert (select count(*) from jsonb_object_keys(g.contenido -> 'alergias')) = 1;
  assert not exists (select from privado.servicio_de_tarea), 'el contexto no se queda puesto';
end $$;
set local role authenticated;
do $$
declare
  k date := pg_temp.d('K');
  l jsonb;
  c jsonb;
begin
  -- Es lo que lee la pantalla de ese día.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  l := app.ms_semana(pg_temp.d('L'));
  select contenido -> 'lectura' into strict c from public.programaciones_guardadas where fecha = k;
  -- «laProgramaste» (1498) es de quien mira: la copia es de todos y no lo dice de nadie. Lo demás, igual.
  l := jsonb_set(l, '{turnos}', (select jsonb_agg(t order by o) from jsonb_array_elements(l -> 'turnos') with ordinality x (t, o)
                                  where t ->> 'fecha' = k::text));
  assert (l -> 'turnos')::text like '%"laProgramaste": true%', 'quien mira sí la programó';
  assert (c -> 'turnos')::text like '%"laProgramaste": false%' and (c -> 'turnos')::text not like '%"laProgramaste": true%',
    'la copia no dice que la programó quien mira';
  assert c -> 'turnos' = replace((l -> 'turnos')::text, '"laProgramaste": true', '"laProgramaste": false')::jsonb, 'los turnos';
  assert c -> 'salas' = l -> 'salas' and c -> 'servicio' = l -> 'servicio' and c ->> 'lunes' = l ->> 'lunes';
  assert c -> 'dias' = jsonb_build_array(k) and not (c ->> 'puedeProgramar')::boolean;
  -- Cada quien, las de su servicio; la colegiada de otros servicios no entra a Mi servicio.
  assert (select count(*) from public.programaciones_guardadas) = 2;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert (select count(*) from public.programaciones_guardadas) = 1;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.programaciones_guardadas where unidad_id <> pg_temp.u('a2')) = 0;
  perform pg_temp.como(pg_temp.u('da'));
  assert (select count(*) from public.programaciones_guardadas) = 0;
  perform pg_temp.como(null);
  assert (select count(*) from public.programaciones_guardadas) = 0;
end $$;
reset role;
select pg_temp.como(null);

-- ── 3. La colegiada ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  j date := pg_temp.d('L') + 3;
  g public.colegiadas_guardadas;
begin
  assert not app.guardar_colegiada(pg_temp.u('a8'), pg_temp.a_las('a1', j, '23:58:59')), 'aún no termina su último día';
  assert not app.guardar_colegiada(pg_temp.u('a8'), pg_temp.a_las('a1', j + 8, '12:00')), 'ya pasó demasiado';
  assert app.guardar_colegiada(pg_temp.u('a8'), pg_temp.a_las('a1', j, '23:59'));
  assert not app.guardar_colegiada(pg_temp.u('a8'), pg_temp.a_las('a1', j, '23:59')), 'una sola';
  assert not app.guardar_colegiada(gen_random_uuid());
  select * into strict g from public.colegiadas_guardadas where ciclo_id = pg_temp.u('a8');
  assert g.desde = j - 6 and g.hasta = j and g.cirugias = 3 and g.programado_para = pg_temp.a_las('a1', j, '23:59');
  assert g.contenido -> 'lectura' -> 'dias' = (select jsonb_agg(j - 6 + i order by i) from generate_series(0, 6) i);
  assert g.contenido -> 'lectura' -> 'ciclo' ->> 'id' = pg_temp.u('a8')::text;
  assert g.contenido::text not like '%Externa Ficticia%' and g.contenido::text not like '%Urología Ficticia%', 'sin nombres';
  assert not exists (select from privado.servicio_de_tarea);
end $$;
set local role authenticated;
do $$
declare
  j date := pg_temp.d('L') + 3;
  q text;
  r jsonb;
begin
  -- Quien modera, la jefa de otro servicio, Urología y un médico de la colegiada de TyO: en la copia ven lo mismo que en la mesa.
  -- El de TyO no ve la de la sala propia, que su jefe no ha subido (1463).
  foreach q in array array['f1', 'f3', 'da', 'db'] loop
    if q in ('da', 'db') then perform pg_temp.como(pg_temp.u(q)); else perform pg_temp.cuenta(pg_temp.u(q)); end if;
    r := app.colegiada_guardada(pg_temp.u('a8'));
    -- «laProgramaste» (1498) es de quien mira: la copia no lo dice de nadie. Lo demás, igual.
    assert (r -> 'lectura' -> 'turnos')::text not like '%"laProgramaste": true%', q || ': la copia no dice quién la programó';
    assert pg_temp.en_orden(r -> 'lectura' -> 'turnos')
           = pg_temp.en_orden(replace(pg_temp.mesa_ahora(j - 6, j)::text, '"laProgramaste": true', '"laProgramaste": false')::jsonb),
           q || ': los turnos';
    assert r -> 'lectura' ->> 'rol' = app.mesa_semana(pg_temp.d('L')) ->> 'rol', q;
    assert (r::text like '%Externa Ficticia 01%') = (q = 'f1'), q || ': la de TyO';
    assert (r::text like '%Externa Ficticia 02%') = (q in ('f1', 'f3')), q || ': la de Cirugía';
    assert (r::text like '%Urología Ficticia%') = (q in ('f1', 'da')), q || ': la de Urología';
    assert (select coalesce(array_agg(x order by x), '{}') from jsonb_object_keys(r -> 'alergias') x)
           = case q when 'f1' then array[pg_temp.k('p1')::text] when 'f3' then array[pg_temp.k('p2')::text] else '{}' end,
           q || ': alergias, solo las de su servicio';
    assert (select count(*) from public.colegiadas_guardadas where cirugias = 3) = 1, q;
  end loop;
  assert pg_temp.error_de('select contenido from public.colegiadas_guardadas') like '42501:%';
  assert pg_temp.error_de('select completas from public.colegiadas_guardadas') like '42501:%';
  -- 6. La vecina y quien no tiene sesión.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.colegiada_guardada(pg_temp.u('a8')) is null;
  assert (select count(*) from public.colegiadas_guardadas) = 0;
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select app.colegiada_guardada(%L)', pg_temp.u('a8'))) like '42501:%';
end $$;
reset role;
select pg_temp.como(null);

-- ── 4. No cambian ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['programaciones_guardadas', 'colegiadas_guardadas'] loop
    assert pg_temp.error_de(format('update public.%I set cirugias = 9', t)) = 'P0001: Una programación guardada no se modifica';
    assert pg_temp.error_de(format('delete from public.%I', t)) = 'P0001: Una programación guardada no se borra';
  end loop;
  update public.pacientes set nombre_completo = 'Nombre Cambiado Despues', alergias = '{}' where nombre_completo = 'Externa Ficticia 01';
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.mesa_semana(pg_temp.d('L'))::text like '%Nombre Cambiado Despues%';
  r := app.colegiada_guardada(pg_temp.u('a8'));
  assert r::text like '%Externa Ficticia 01%' and r::text not like '%Cambiado Despues%' and r -> 'alergias' ->> (pg_temp.k('p1')::text) like '%Penicilina%';
  assert (select contenido::text like '%Externa Ficticia 01%' from public.programaciones_guardadas where fecha = pg_temp.d('K'));
end $$;
reset role;
select pg_temp.como(null);

-- ── 5. La tarea ─────────────────────────────────────────────────────────────────────────────────
create function pg_temp.romper() returns trigger language plpgsql as $$
begin
  if new.servicio_id = pg_temp.u('b1') then raise exception 'falla de prueba'; end if;
  return new;
end $$;
create trigger romper before insert on public.programaciones_guardadas for each row execute function pg_temp.romper();
do $$
declare
  t timestamptz := pg_temp.a_las('a2', pg_temp.d('L') + 6, '23:59');
begin
  update public.servicios set activo = false where id not in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3')) and activo;
  -- b2, b3 y la colegiada de B; b1 falla y no las detiene.
  assert app.guardar_programaciones(t) = 3;
  assert app.guardar_programaciones(t) = 0;
  assert exists (select from public.colegiadas_guardadas where ciclo_id = pg_temp.u('b8') and cirugias = 0);
  assert (pg_temp.copia('b1', pg_temp.d('L') + 7)).id is null;
  assert not exists (select from privado.servicio_de_tarea);
  assert app.servicio_id() is null;
end $$;
rollback;
