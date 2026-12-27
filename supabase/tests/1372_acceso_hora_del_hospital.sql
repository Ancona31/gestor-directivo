-- 1372 a 1374 · Acceso en la hora de cada hospital: A en Mérida (UTC−6 todo el año) y B en Tijuana (UTC−8 en invierno,
-- UTC−7 en verano). Turnos, guardia, alta de residente, lista de personal, el mantenimiento diario
-- y la solicitud que se consulta sin sesión.
-- El reloj es fijo: dentro de esta transacción, las funciones y la vista que preguntan now() leen app.ahora_de_prueba().
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001500' || n)::uuid $$;
create function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create function pg_temp.son_las(p_instante text) returns void
language sql as $$ select set_config('prueba.ahora', p_instante, true) $$;
create function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  execute consulta;
  return null;
exception when others then
  return sqlstate;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── El reloj de la prueba ──────────────────────────────────────────────────────────────────────
create function app.ahora_de_prueba() returns timestamptz
language sql stable as $$ select current_setting('prueba.ahora')::timestamptz $$;
grant execute on function app.ahora_de_prueba() to public;
do $$
declare
  f text;
  d text;
begin
  foreach f in array array['tomar_turno', 'fn_alta_residente', 'detalle_persona', 'hoy_del_servicio',
                           'mantener_accesos_servicio'] loop
    d := pg_get_functiondef(('app.' || f)::regproc);
    assert d like '%now()%', f || ' pregunta la hora';
    execute replace(d, 'now()', 'app.ahora_de_prueba()');
  end loop;
  d := pg_get_viewdef('public.personal_lista'::regclass);
  assert d like '%now()%', 'la lista pregunta la hora';
  execute 'create or replace view public.personal_lista with (security_invoker = true) as '
          || replace(d, 'now()', 'app.ahora_de_prueba()');
end $$;
alter table public.turnos alter column tomado_en set default app.ahora_de_prueba();

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.u('b' || n), pg_temp.u('a' || n), 'Ortopedia ' || n, 'ortopedia' from unnest(array['1', '2']) n;
insert into public.configuracion_servicio (servicio_id, unidad_id, turnos_atencion)
  select pg_temp.u('b' || n), pg_temp.u('a' || n), '{"dias":[1,2,3,4,5,6,7],"abre":"08:00","cierra":"12:00","cupo":20}'
    from unnest(array['1', '2']) n;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(l || n), l = 'd' from unnest(array['1', '2']) n, unnest(array['f', 'd']) l;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.u('c' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'jefe', 'Jefe Prueba ' || n, pg_temp.u('f' || n)
    from unnest(array['1', '2']) n;
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  select pg_temp.u('e' || n), pg_temp.u('b' || n), pg_temp.u('a' || n), 'kiosko', sha256(('kiosko-1372' || n)::bytea), now()
    from unnest(array['1', '2']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id)
  select pg_temp.u('d' || n), pg_temp.u('b' || n), pg_temp.u('a' || n), 'kiosko', pg_temp.u('e' || n)
    from unnest(array['1', '2']) n;
-- Guardias 7n y 8n: cada residente deja una y empieza la otra el día que dice «cambia».
insert into public.guardias (id, unidad_id, servicio_id, nombre)
  select pg_temp.u(l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), case l when '7' then 'Vieja' else 'Nueva' end
    from unnest(array['1', '2']) n, unnest(array['7', '8']) l;
create temp table cambios (l text, cambia date);
insert into cambios values ('1', '2026-12-01'), ('2', '2026-03-08'), ('3', '2026-11-01');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u(l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'residente', 'Residente Prueba ' || l || n
    from unnest(array['1', '2']) n, cambios;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.u(l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'R1' from unnest(array['1', '2']) n, cambios;
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde, hasta)
  select pg_temp.u('a' || n), pg_temp.u('b' || n), pg_temp.u(l || n), pg_temp.u(g || n),
         case g when '7' then '2026-01-01' else cambia end, case g when '7' then cambia - 1 end
    from unnest(array['1', '2']) n, cambios, unnest(array['7', '8']) g;

-- ── 1. El día y el horario de un turno ─────────────────────────────────────────────────────────
do $$
declare
  v record;
  n text;
  salio text;
begin
  -- Horario de 08:00 a 12:00 en cada hospital: A y B dicen si se acepta.
  for v in select * from (values
      ('2026-12-01 13:59Z', 'GT001', 'GT001'),  -- A 07:59 · B 05:59
      ('2026-12-01 14:00Z', null, 'GT001'),     -- A 08:00 · B 06:00
      ('2026-12-01 16:00Z', null, null),        -- A 10:00 · B 08:00
      ('2026-12-01 18:00Z', 'GT001', null),     -- A 12:00 · B 10:00
      ('2026-12-01 20:00Z', 'GT001', 'GT001'),  -- A 14:00 · B 12:00
      ('2026-07-01 14:59Z', null, 'GT001'),     -- verano: A 08:59 · B 07:59
      ('2026-07-01 15:00Z', null, null)         -- verano: A 09:00 · B 08:00
    ) x (instante, a, b) loop
    perform pg_temp.son_las(v.instante);
    foreach n in array array['1', '2'] loop
      salio := pg_temp.error_de(format('select app.tomar_turno(%L, null, null, ''Persona Prueba'', ''duda'', ''jefe'', false)',
                                       pg_temp.u('b' || n)));
      assert salio is not distinct from case n when '1' then v.a else v.b end, v.instante || ' en ' || n || ': ' || coalesce(salio, 'aceptado');
    end loop;
  end loop;
end $$;
update public.configuracion_servicio
   set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}'
 where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
select pg_temp.como(null);
do $$
declare
  v record;
  t record;
  t_fecha date;
  n text;
begin
  -- El turno del paciente, a un lado y otro de cada medianoche: la fecha y la numeración son las de su hospital.
  for v in select * from (values
      (1, '2026-12-02 05:59Z', date '2026-12-01', date '2026-12-01'),  -- A 23:59 · B 21:59
      (2, '2026-12-02 06:00Z', date '2026-12-02', date '2026-12-01'),  -- A 00:00 · B 22:00
      (3, '2026-12-02 07:59Z', date '2026-12-02', date '2026-12-01'),  -- A 01:59 · B 23:59
      (4, '2026-12-02 08:00Z', date '2026-12-02', date '2026-12-02'),  -- A 02:00 · B 00:00
      (5, '2026-07-02 06:59Z', date '2026-07-02', date '2026-07-01'),  -- verano: A 00:59 · B 23:59
      (6, '2026-07-02 07:00Z', date '2026-07-02', date '2026-07-02')   -- verano: A 01:00 · B 00:00
    ) x (k, instante, a, b) loop
    perform pg_temp.son_las(v.instante);
    foreach n in array array['1', '2'] loop
      select * into t from app.tomar_turno(pg_temp.u('b' || n), '150000000' || v.k, 'HEGG560427MVZRRL04', 'Persona Prueba',
                                           'duda', 'qr', false);
      t_fecha := (select j.fecha from public.turnos_jornadas j where j.id = t.jornada_id);
      assert t_fecha = case n when '1' then v.a else v.b end, v.instante || ' en ' || n || ': ' || t_fecha;
    end loop;
  end loop;
end $$;
reset role;
do $$
begin
  assert (select array_agg(j.fecha || ':' || (j.siguiente_numero - 1) order by j.fecha) from public.turnos_jornadas j
           where j.servicio_id = pg_temp.u('b1') and j.fecha >= '2026-12-01')
         = array['2026-12-01:3', '2026-12-02:3'], 'A: jornadas';
  assert (select array_agg(j.fecha || ':' || (j.siguiente_numero - 1) order by j.fecha) from public.turnos_jornadas j
           where j.servicio_id = pg_temp.u('b2') and j.fecha >= '2026-12-01')
         = array['2026-12-01:5', '2026-12-02:1'], 'B: jornadas';
end $$;

-- ── 2. La guardia cambia a las 07:00 de cada hospital, también al cambiar el horario ───────────
create temp table cortes (l text, instante text, a text, b text);
insert into cortes values
  ('1', '2026-12-01 12:59Z', 'Vieja', 'Vieja'),  -- A 06:59 · B 04:59
  ('1', '2026-12-01 13:00Z', 'Nueva', 'Vieja'),  -- A 07:00 · B 05:00
  ('1', '2026-12-01 14:59Z', 'Nueva', 'Vieja'),  -- A 08:59 · B 06:59
  ('1', '2026-12-01 15:00Z', 'Nueva', 'Nueva'),  -- A 09:00 · B 07:00
  -- 8 de marzo: B adelanta el reloj a las 02:00 y sus 07:00 ya son las de verano.
  ('2', '2026-03-08 12:59Z', 'Vieja', 'Vieja'),
  ('2', '2026-03-08 13:00Z', 'Nueva', 'Vieja'),
  ('2', '2026-03-08 13:59Z', 'Nueva', 'Vieja'),  -- B 06:59
  ('2', '2026-03-08 14:00Z', 'Nueva', 'Nueva'),  -- B 07:00
  -- 1 de noviembre: lo atrasa y vuelven a ser las de invierno.
  ('3', '2026-11-01 13:00Z', 'Nueva', 'Vieja'),
  ('3', '2026-11-01 14:59Z', 'Nueva', 'Vieja'),  -- B 06:59
  ('3', '2026-11-01 15:00Z', 'Nueva', 'Nueva');  -- B 07:00
grant select on cortes to public;
do $$
declare
  v record;
begin
  -- Con cualquier sesión, o sin ella, manda el servicio de la persona.
  for v in select * from cortes loop
    perform pg_temp.son_las(v.instante);
    assert app.detalle_persona(pg_temp.u(v.l || '1')) = 'R1 · Guardia ' || v.a, 'detalle en A a las ' || v.instante;
    assert app.detalle_persona(pg_temp.u(v.l || '2')) = 'R1 · Guardia ' || v.b, 'detalle en B a las ' || v.instante;
  end loop;
  assert app.detalle_persona(pg_temp.u('11'), '2026-11-30') = 'R1 · Guardia Vieja', 'con el día dado, ese día';
end $$;
set local role authenticated;
do $$
declare
  v record;
  n text;
begin
  foreach n in array array['1', '2'] loop
    perform pg_temp.como(pg_temp.u('f' || n));
    for v in select * from cortes loop
      perform pg_temp.son_las(v.instante);
      assert (select guardia from public.personal_lista where id = pg_temp.u(v.l || n))
             = case n when '1' then v.a else v.b end, 'lista en ' || n || ' a las ' || v.instante;
    end loop;
    assert (select count(*) from public.personal_lista) = 4, 'solo el personal de su servicio';
  end loop;
end $$;

-- ── 3. Alta de residente: hoy y la guardia son los de su hospital ──────────────────────────────
do $$
declare
  v record;
  n text;
  alta constant text := 'select app.fn_alta_residente(%L, ''R1'', %L, null, true, %L)';
  v_dia date;
begin
  for v in select * from (values
      ('Uno', '2026-12-02 07:30Z', date '2026-12-02', date '2026-12-01', date '2026-12-01', date '2026-12-01'),  -- A 01:30 · B 23:30
      ('Dos', '2026-12-02 13:30Z', date '2026-12-02', date '2026-12-02', date '2026-12-02', date '2026-12-01'),  -- A 07:30 · B 05:30
      ('Tres', '2026-03-08 14:00Z', date '2026-03-08', date '2026-03-08', date '2026-03-08', date '2026-03-08'),
      ('Cuatro', '2026-11-01 14:30Z', date '2026-11-01', date '2026-11-01', date '2026-11-01', date '2026-10-31')
    ) x (nombre, instante, hoy_a, hoy_b, guardia_a, guardia_b) loop
    perform pg_temp.son_las(v.instante);
    foreach n in array array['1', '2'] loop
      perform pg_temp.como(pg_temp.u('f' || n));
      v_dia := case n when '1' then v.hoy_a else v.hoy_b end;
      assert pg_temp.error_de(format(alta, 'Rotante ' || v.nombre, pg_temp.u('8' || n), v_dia - 1)) = '22023', 'ayer no: ' || v.instante || n;
      assert pg_temp.error_de(format(alta, 'Rotante ' || v.nombre, pg_temp.u('8' || n), v_dia)) is null, 'hoy sí: ' || v.instante || n;
      assert (select a.desde from public.guardia_asignaciones a join public.personal p on p.id = a.residente_id
               where p.nombre_completo = 'Rotante ' || v.nombre)
             = case n when '1' then v.guardia_a else v.guardia_b end, 'empieza su guardia: ' || v.instante || n;
    end loop;
  end loop;
end $$;
reset role;

-- ── 3b. Sin sesión: la solicitud trae la zona del hospital de su código ────────────────────────
insert into privado.invitaciones_registro (id, unidad_id, servicio_id, codigo)
  select pg_temp.u('4' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), format('%s%s%s%s-aaaa-aaaa', c, c, c, c)
    from (values ('1', 'b'), ('2', 'c')) x (n, c)
on conflict do nothing;
insert into privado.solicitudes_acceso (id, unidad_id, servicio_id, invitacion_id, nombre, categoria, grado, equipo)
  select pg_temp.u('5' || i.unidad_n), i.unidad_id, i.servicio_id, i.id, 'Persona Prueba', 'residente', 'R1',
         decode(repeat('15', 32), 'hex')
    from (select x.*, right(x.unidad_id::text, 1) as unidad_n from privado.invitaciones_registro x
           where x.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'))) i;
do $$
declare
  n text;
begin
  -- El mismo equipo pidió en los dos: el código decide cuál se ve.
  foreach n in array array['1', '2'] loop
    assert (select s.zona_horaria from privado.invitaciones_registro i,
                   app.estado_de_mi_solicitud(i.codigo, decode(repeat('15', 32), 'hex')) s
             where i.servicio_id = pg_temp.u('b' || n))
           = case n when '1' then 'America/Merida' else 'America/Tijuana' end, 'zona de la solicitud ' || n;
  end loop;
end $$;

-- ── 4. El mantenimiento: a la medianoche de cada hospital, sin repetir ─────────────────────────
create function pg_temp.avisos(n text) returns bigint language sql as $$
  select count(*) from public.notificaciones where servicio_id = pg_temp.u('b' || n) and tipo = 'rotante_por_vencer' $$;
do $$
declare
  v record;
begin
  delete from public.notificaciones where tipo = 'rotante_por_vencer';
  -- Dos residentes de cada hospital (Uno y Dos) están por terminar.
  for v in select * from (values
      ('2026-11-28 05:05Z', 0, 0), ('2026-11-28 06:05Z', 2, 0),   -- A 00:05 · B 22:05
      ('2026-11-28 06:05Z', 2, 0), ('2026-11-28 07:05Z', 2, 0),   -- otra vez, y una hora después
      ('2026-11-28 08:05Z', 2, 2), ('2026-11-28 08:05Z', 2, 2),   -- B 00:05, dos veces
      ('2026-11-29 06:05Z', 2, 2), ('2026-11-29 08:05Z', 2, 2)    -- al día siguiente, el mismo aviso no vuelve
    ) x (instante, a, b) loop
    perform pg_temp.son_las(v.instante);
    perform app.mantener_accesos_de_la_hora(v.instante::timestamptz);
    assert pg_temp.avisos('1') = v.a and pg_temp.avisos('2') = v.b,
      format('%s: %s y %s', v.instante, pg_temp.avisos('1'), pg_temp.avisos('2'));
  end loop;
end $$;
-- Las bajas: la sesión del que terminó se cierra una vez, a la medianoche de su hospital.
insert into auth.users (id, is_anonymous) select pg_temp.u('9' || n), true from unnest(array['1', '2']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen)
  select pg_temp.u('9' || n), pg_temp.u('b' || n), pg_temp.u('a' || n), 'personal', p.id, true, 'pin'
    from unnest(array['1', '2']) n
    join public.personal p on p.servicio_id = pg_temp.u('b' || n) and p.nombre_completo = 'Rotante Tres';
do $$
declare
  v record;
begin
  for v in select * from (values ('2026-12-10 06:05Z', 1, 0), ('2026-12-10 06:05Z', 1, 0),
                                 ('2026-12-10 08:05Z', 1, 1), ('2026-12-11 06:05Z', 1, 1),
                                 ('2026-12-11 08:05Z', 1, 1)) x (instante, a, b) loop
    perform pg_temp.son_las(v.instante);
    perform app.mantener_accesos_de_la_hora(v.instante::timestamptz);
    assert (select count(*) from public.eventos_acceso where sesion_id = pg_temp.u('91')
             and tipo in ('acceso_vencido', 'sesion_inactiva_cerrada')) = v.a
       and (select count(*) from public.eventos_acceso where sesion_id = pg_temp.u('92')
             and tipo in ('acceso_vencido', 'sesion_inactiva_cerrada')) = v.b, 'bajas a las ' || v.instante;
  end loop;
end $$;

-- Cada servicio, una vez al día todos los días, incluidos los dos cambios de horario; y uno con error no para a los demás.
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a0'), 'Hospital de prueba con error', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.u('b0'), pg_temp.u('a0'), 'Ortopedia 0', 'ortopedia');
create temp table atendidos (servicio_id uuid, instante timestamptz default current_setting('prueba.ahora')::timestamptz);
create or replace function app.mantener_accesos_servicio(p_servicio uuid) returns integer language plpgsql as $$
begin
  if p_servicio = '00000000-0000-0000-0000-0000001500b0' then
    raise exception 'dato malo de prueba';
  end if;
  insert into pg_temp.atendidos (servicio_id) values (p_servicio);
  return 1;
end $$;
set local client_min_messages = error;
do $$
declare
  t timestamptz;
begin
  for t in select generate_series(d::timestamptz, d::timestamptz + interval '4 days 23 hours', '1 hour')
             from unnest(array['2026-03-06 00:05Z', '2026-10-30 00:05Z']) d loop
    perform pg_temp.son_las(t::text);
    perform app.mantener_accesos_de_la_hora(t);
  end loop;
  assert (select count(*) from atendidos where servicio_id = pg_temp.u('b1')) = 10
     and (select bool_and(to_char(instante at time zone 'UTC', 'HH24:MI') = '06:05') from atendidos
           where servicio_id = pg_temp.u('b1')), 'Mérida: a las 06:05 UTC, como siempre';
  assert (select count(*) = 10 and count(distinct app.fecha_local(instante, 'America/Tijuana')) = 10
                 and bool_and(to_char(instante at time zone 'America/Tijuana', 'HH24:MI') = '00:05')
            from atendidos where servicio_id = pg_temp.u('b2')), 'Tijuana: una vez cada día, a sus 00:05';
end $$;
reset client_min_messages;

-- ── 5. Permisos y salud ────────────────────────────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.mantener_accesos_de_la_hora(timestamptz)', 'EXECUTE')
     and not has_function_privilege('service_role', 'app.mantener_accesos_de_la_hora(timestamptz)', 'EXECUTE');
  -- Con pg_cron se revisa la tarea real; sin él, una tabla con su forma.
  if to_regclass('cron.job') is null then
    assert not app.tarea_de_accesos_programada(), 'sin pg_cron no hay tarea';
    create schema cron;
    create table cron.job (jobname text, schedule text, command text, active boolean);
    insert into cron.job values ('mantener_accesos', '5 * * * *', 'select app.mantener_accesos_de_la_hora()', true);
  end if;
  assert (select count(*) = 1 and bool_and(schedule = '5 * * * *') from cron.job where jobname = 'mantener_accesos'),
    'una sola tarea, cada hora';
  assert app.tarea_de_accesos_programada() and (select tarea_programada from app.salud_acceso()), 'la salud la reconoce';
end $$;

rollback;
