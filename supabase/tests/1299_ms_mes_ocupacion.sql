-- Pruebas de 1299 (el Mes de «Mi servicio» trae lo ocupado de cada turno).
-- Dos unidades (como 1234): A, con Cirugía general A (dueña de S1, S2, S4–S7) y S3 de la colegiada; B, la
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001299' || n)::uuid $$;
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
  v_pa uuid := ('00000000-0000-0000-0000-0000131a00' || n)::uuid;
  v_cx uuid := ('00000000-0000-0000-0000-0000131c00' || n)::uuid;
  h date := app.hoy_de_la_unidad(pg_temp.u('a1'));
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (v_pa, pg_temp.u('a1'), pg_temp.u('b3'), '98013160' || n, '1M1990OR', 'Externa Ficticia ' || n);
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
  (pg_temp.u('a1'), 'Hospital de prueba A 1299', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1299', 'America/Tijuana');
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
-- Lo ocupado de cada turno ese día, sacado de la semana (lo que pintan Semana y Día): minutos usados entre
-- los aprovechables de las salas que lo abren; el lleno cuenta entero.
create or replace function pg_temp.de_la_semana(fecha date) returns jsonb
language sql stable as $$
  select coalesce(jsonb_object_agg(z.turno, z.pct), '{}'::jsonb)
    from (select t ->> 'turno' as turno,
                 round(100.0 * sum(case when (t ->> 'turnoCompleto')::boolean then (t -> 'horario' ->> 'L')::integer
                                        else (t -> 'horario' ->> 'L')::integer - (t ->> 'quedanMin')::integer end)
                       / sum((t -> 'horario' ->> 'L')::integer))::integer as pct
            from jsonb_array_elements(app.ms_semana(date_trunc('week', de_la_semana.fecha)::date) -> 'turnos') t
           where t ->> 'fecha' = de_la_semana.fecha::text and (t ->> 'abierto')::boolean
           group by 1) z
$$;
create or replace function pg_temp.del_mes(fecha date) returns jsonb
language sql stable as $$ select x -> 'ocupacion' from jsonb_array_elements(app.ms_mes(del_mes.fecha)) x where x ->> 'fecha' = del_mes.fecha::text $$;
-- Todo el mes de esa fecha, día por día, igual que sus semanas.
create or replace function pg_temp.mes_igual(fecha date) returns void
language plpgsql as $$
declare
  x jsonb;
begin
  for x in select y from jsonb_array_elements(app.ms_mes(fecha)) y loop
    assert x -> 'ocupacion' = pg_temp.de_la_semana((x ->> 'fecha')::date),
      format('%s: mes %s, semana %s', x ->> 'fecha', x -> 'ocupacion', pg_temp.de_la_semana((x ->> 'fecha')::date));
  end loop;
end $$;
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
set local role authenticated;

-- ── 1. Vacío, a medias, lleno y prestado: los porcentajes de la semana ───────────────────────────
do $$
declare
  p uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.del_mes(pg_temp.d('A')) = '{"matutino": 0, "vespertino": 0, "nocturno": 0}'::jsonb, pg_temp.del_mes(pg_temp.d('A'))::text;
  -- Seis salas de 330 min aprovechables: 165 de 1980 es 8 %.
  p := pg_temp.ms('m', pg_temp.k('c01'), 's1', pg_temp.d('A'), 1, 165);
  assert (pg_temp.del_mes(pg_temp.d('A')) ->> 'matutino')::int = 8, pg_temp.del_mes(pg_temp.d('A'))::text;
  assert (pg_temp.del_mes(pg_temp.d('A')) ->> 'vespertino')::int = 0;
  -- «Turno completo» cuenta entero aunque dure menos: 330 de 1980 es 17 %.
  perform app.fn_ms_mover(p, null, pg_temp.k('s1'), pg_temp.d('A'), 'matutino', 1::smallint, true);
  assert (pg_temp.del_mes(pg_temp.d('A')) ->> 'matutino')::int = 17, pg_temp.del_mes(pg_temp.d('A'))::text;
  perform pg_temp.ms('n', pg_temp.k('c02'), 's2', pg_temp.d('A'), 1, 90);
  perform app.fn_ms_prestar(pg_temp.k('s4'), pg_temp.d('C'), 'matutino', false);
  perform pg_temp.mes_igual(pg_temp.d('A'));
  perform pg_temp.mes_igual(pg_temp.d('C'));
end $$;

-- ── 2. Una sala cerrada por fecha no cuenta; si ninguna abre el turno, no hay dato ────────────────
do $$
declare
  s text;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  foreach s in array array['s1', 's2', 's4', 's5', 's6'] loop
    perform app.fn_ms_cerrar_fecha(pg_temp.k(s), pg_temp.d('w2_2'), null, 'Mantenimiento');
  end loop;
  perform pg_temp.ms('q', pg_temp.k('c03'), 's7', pg_temp.d('w2_2'), 1, 165);
  assert (pg_temp.del_mes(pg_temp.d('w2_2')) ->> 'matutino')::int = 50, pg_temp.del_mes(pg_temp.d('w2_2'))::text;
  foreach s in array array['s1', 's2', 's4', 's5', 's6', 's7'] loop
    perform app.fn_ms_cerrar_fecha(pg_temp.k(s), pg_temp.d('w2_3'), null, 'Mantenimiento');
  end loop;
  assert pg_temp.del_mes(pg_temp.d('w2_3')) = '{}'::jsonb, pg_temp.del_mes(pg_temp.d('w2_3'))::text;
  perform pg_temp.mes_igual(pg_temp.d('w2_2'));
end $$;

-- ── 3. La vecina: su sala vacía y abierta; nada de A le cambia el Mes ─────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.del_mes(pg_temp.d('A')) = '{"matutino": 0, "vespertino": 0, "nocturno": 0}'::jsonb, pg_temp.del_mes(pg_temp.d('A'))::text;
  assert pg_temp.del_mes(pg_temp.d('w2_3')) = '{"matutino": 0, "vespertino": 0, "nocturno": 0}'::jsonb, pg_temp.del_mes(pg_temp.d('w2_3'))::text;
  assert not exists (select from jsonb_array_elements(app.ms_mes(pg_temp.d('A'))) x where (x ->> 'cirugias')::int > 0);
  perform pg_temp.mes_igual(pg_temp.d('A'));
end $$;

-- ── 4. Otro servicio de la misma unidad (sin salas propias) no ve lo ocupado; sin sesión, nada ─────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from jsonb_array_elements(app.ms_mes(pg_temp.d('A'))) x where x -> 'ocupacion' <> '{}'::jsonb);
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select app.ms_mes(%L)', pg_temp.d('A'))) like '42501:%';
end $$;
rollback;
