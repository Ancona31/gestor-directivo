-- Pruebas de 1141 (Quirófano: suspendidas y canceladas atenuadas en su lugar; Ángel, 18-dic-2026).
-- Dos unidades: A (a1) con Ortopedia A (b1, anfitrión) y Cirugía A (b3, otro servicio de Argus);
-- B (a2) con Ortopedia B (b2), la vecina.
-- 1. Forma: misma firma y permisos; ningún parámetro de unidad ni servicio; sin delete.
-- 2. «Mi servicio» (app.tablero_servicio): las suspendidas y canceladas de HOY y de AYER salen en
--    'no_realizadas' con su lugar (sala, fecha, inicio, duración), estado, causa, quién y cuándo; la
--    de MAÑANA no. 'cirugias' no cambia: nunca las trae.
-- 3. No ocupan el hueco: se programa otra cirugía en el mismo lugar (hoy y mañana) y conviven.
-- 4. Colegiado (app.tablero_colegiado): las mismas, con lo mismo que se ve de cualquier cirugía del
--    tablero, nunca movibles; «del servicio» solo para el suyo. Otro servicio de la unidad (Cirugía
--    A) las ve como ve cualquier cirugía ajena y no las ve en su «Mi servicio».
-- 5. La vecina no ve nada de A (ni A de B) y no suspende con un id de A.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad.
begin;
-- Desde la 1463 no se llaman con sesión: aquí se comprueban por dentro, con la sesión de quien mira.
create function pg_temp.tablero(p_desde date, p_hasta date) returns jsonb language sql security definer as
  $$ select app.tablero_colegiado(p_desde, p_hasta) $$;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001141' || n)::uuid $$;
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
create temp table k (nombre text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- La programación (viva) de una cirugía.
create or replace function pg_temp.prog_de(cirugia uuid) returns uuid
language sql stable security definer as $$
  select p.id from public.programaciones_quirofano p where p.cirugia_id = prog_de.cirugia and p.liberada_en is null
$$;
-- Las no realizadas (o las cirugías) de un tablero, por id de programación.
create or replace function pg_temp.de(t jsonb, campo text, prog uuid) returns jsonb
language sql immutable as $$
  select x from jsonb_array_elements(t -> campo) x where (x ->> 'id')::uuid = prog
$$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo_quirofano(), 'la política se instala con Realtime presente';
  end if;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (PIN d5).
--         Cirugía A (b3): jefa e3 (cuenta f3).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into auth.users (id, is_anonymous) values (pg_temp.u('d5'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '11390005');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
-- Pacientes de consulta externa y sus cirugías en cola (sembradas, como 985).
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  select pg_temp.u('7' || n), pg_temp.u(a), pg_temp.u(s), app.normalizar_nss(nss), '1M1990OR', nombre
    from (values ('1', 'a1', 'b1', '1139000011', 'Paciente Suspendida Hoy'),
                 ('2', 'a1', 'b1', '1139000029', 'Paciente Cancelada Hoy'),
                 ('3', 'a1', 'b1', '1139000037', 'Paciente Suspendida Ayer'),
                 ('4', 'a1', 'b1', '1139000045', 'Paciente Suspendida Mañana'),
                 ('5', 'a1', 'b1', '1139000052', 'Paciente En Su Hueco'),
                 ('6', 'a1', 'b1', '1139000060', 'Paciente Mañana Programada'),
                 ('9', 'a2', 'b2', '1139000094', 'Paciente Vecina')) v (n, a, s, nss, nombre);
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_cie10,
                             diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                             requiere_material)
  select pg_temp.u('8' || n), p.unidad_id, p.servicio_id, p.id, 'externa', 'en_cola', 'S52.3', 'Fractura de radio',
         '79.32', 'RAFI de radio', false
    from public.pacientes p cross join lateral (select right(p.id::text, 1) as n) x
   where p.id in (select pg_temp.u('7' || n) from unnest(array['1', '2', '3', '4', '5', '6', '9']) n);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.tablero_servicio(date, date)', 'app.tablero_colegiado(date, date)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') = (f like '%servicio%'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert pg_get_functiondef(f::regprocedure) !~* '\mdelete\M', f;
    assert pg_get_functiondef(f::regprocedure) ~ '''no_realizadas''', f;
    assert pg_get_functiondef(f::regprocedure) !~ 'America/', f;
  end loop;
  assert pg_get_functiondef('app.tablero_servicio(date, date)'::regprocedure)
         ~ 'declare\s+v_servicio uuid := app\.quirofano_exigir_servicio\(\);';
  assert pg_get_functiondef('app.tablero_colegiado(date, date)'::regprocedure)
         ~ 'begin\s+select \* into ses from app\.colegiada_sesion\(\);';
end $$;

-- ── Hospitales, salas y cirugías ──
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- 1200 (Mi servicio por bloques): la sala fija es la sala propia de su servicio (chips de uno), como
-- deja la conversión de 1200 lo que ya existía.
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
select s.unidad_id, s.servicio_id, s.id, s.fija_servicio_hospital_id from public.salas s
 where s.id in (pg_temp.k('s1'), pg_temp.k('sb'));
update public.salas set admite = 'lista' where id in (pg_temp.k('s1'), pg_temp.k('sb'));
set local role authenticated;
do $$
begin
  -- A: hoy 08:00 (2 h) se suspende; hoy 11:00 (1 h) se cancela; pasado mañana 08:00 se suspende (y
  -- se lleva a ayer); mañana 08:00 se suspende.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.u('81'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1'), 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.u('82'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1'), 660), 60);
  perform pg_temp.programar_por_hora(pg_temp.u('83'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 2, 480), 90);
  perform pg_temp.programar_por_hora(pg_temp.u('84'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 1, 480), 120);
  perform pg_temp.guardar('p1', pg_temp.prog_de(pg_temp.u('81')));
  perform pg_temp.guardar('p2', pg_temp.prog_de(pg_temp.u('82')));
  perform pg_temp.guardar('p3', pg_temp.prog_de(pg_temp.u('83')));
  perform pg_temp.guardar('p4', pg_temp.prog_de(pg_temp.u('84')));
  perform app.fn_suspender(pg_temp.u('81'), 'suspendida', 'falta_insumos', 'Sin gasas en CEyE', 'Gasas');
  perform app.fn_suspender(pg_temp.u('82'), 'cancelada', 'negativa_paciente');
  perform app.fn_suspender(pg_temp.u('83'), 'suspendida', 'falta_insumos');
  perform app.fn_suspender(pg_temp.u('84'), 'suspendida', 'falta_insumos');
  -- B: hoy 08:00 se suspende.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.programar_por_hora(pg_temp.u('89'), null, pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2'), 480), 60);
  perform pg_temp.guardar('p9', pg_temp.prog_de(pg_temp.u('89')));
  perform app.fn_suspender(pg_temp.u('89'), 'suspendida', 'falta_insumos');
end $$;
reset role;
-- La de pasado mañana pasa a AYER (como si se hubiera suspendido ayer en su lugar).
alter table public.programaciones_quirofano disable trigger fija;
update public.programaciones_quirofano
   set fecha = fecha - 3, inicio = inicio - interval '3 days', fin = fin - interval '3 days'
 where id = pg_temp.k('p3');
alter table public.programaciones_quirofano enable trigger fija;

-- ── 2 y 3. «Mi servicio»: hoy y ayer sí, mañana no; no ocupan el hueco ─────────────────────────
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  t jsonb;
  x jsonb;
  v text;
begin
  -- 3. Se programa otra cirugía en el mismo lugar de la suspendida de hoy y de la de mañana.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.u('85'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.u('86'), null, pg_temp.k('s1'), pg_temp.t('a1', h + 1, 480), 120);
  perform pg_temp.guardar('p5', pg_temp.prog_de(pg_temp.u('85')));
  perform pg_temp.guardar('p6', pg_temp.prog_de(pg_temp.u('86')));
  -- El jefe y el médico de base ven lo mismo.
  foreach v in array array['f1', 'd5'] loop
    if v = 'f1' then perform pg_temp.cuenta(pg_temp.u(v)); else perform pg_temp.como(pg_temp.u(v)); end if;
    t := app.tablero_servicio(h - 3, h + 3);
    assert jsonb_array_length(t -> 'no_realizadas') = 3, v || ' ' || (t -> 'no_realizadas')::text;
    -- Hoy, suspendida: su lugar, su estado, su causa, quién y cuándo.
    x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p1'));
    assert x ->> 'fecha' = h::text and (x ->> 'sala_id')::uuid = pg_temp.k('s1')
           and (x ->> 'inicio_min')::integer = 480 and (x ->> 'duracion_min')::integer = 120
           and (x ->> 'sala_propia')::boolean, v || ' ' || x::text;
    assert x ->> 'estado' = 'suspendida' and x ->> 'paciente' = 'Paciente Suspendida Hoy', x::text;
    assert x -> 'no_realizada' ->> 'tipo' = 'suspendida'
           and x -> 'no_realizada' ->> 'causa_texto' = 'Material · falta de insumos'
           and x -> 'no_realizada' ->> 'detalle' = 'Sin gasas en CEyE'
           and x -> 'no_realizada' ->> 'que_falta' = 'Gasas'
           and x -> 'no_realizada' ->> 'quien' = 'Jefe Ortopedia A'
           and (x -> 'no_realizada' ->> 'cuando')::timestamptz <= now()
           and (x -> 'no_realizada' ->> 'cirugia_id')::uuid = pg_temp.u('81')
           and (x -> 'no_realizada' ->> 'reprogramable')::boolean, x::text;
    -- Hoy, cancelada (no se reprograma).
    x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p2'));
    assert x ->> 'estado' = 'cancelada' and (x ->> 'inicio_min')::integer = 660
           and (x ->> 'duracion_min')::integer = 60
           and x -> 'no_realizada' ->> 'causa_texto' = 'Negativa del paciente'
           and not (x -> 'no_realizada' ->> 'reprogramable')::boolean, x::text;
    -- Ayer, suspendida.
    x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p3'));
    assert x ->> 'fecha' = (h - 1)::text and x ->> 'estado' = 'suspendida'
           and (x ->> 'inicio_min')::integer = 480 and (x ->> 'duracion_min')::integer = 90, x::text;
    -- Mañana: no (su hueco queda libre para reprogramar).
    assert pg_temp.de(t, 'no_realizadas', pg_temp.k('p4')) is null, v;
    -- 'cirugias' no las trae; las dos que se programaron en su lugar sí, y conviven.
    assert (select count(*) from jsonb_array_elements(t -> 'cirugias')) = 2, (t -> 'cirugias')::text;
    assert pg_temp.de(t, 'cirugias', pg_temp.k('p5')) ->> 'estado' = 'programada';
    assert (pg_temp.de(t, 'cirugias', pg_temp.k('p5')) ->> 'inicio_min')::integer = 480;
    assert pg_temp.de(t, 'cirugias', pg_temp.k('p6')) is not null;
    assert not exists (select from jsonb_array_elements(t -> 'cirugias') c
                        where (c ->> 'id')::uuid in (pg_temp.k('p1'), pg_temp.k('p2'), pg_temp.k('p3'), pg_temp.k('p4')));
  end loop;
  -- El mes no las cuenta: hoy tiene una sola cirugía (la que tomó el lugar).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select (d ->> 'externa')::integer + (d ->> 'piso')::integer
            from jsonb_array_elements(app.quirofano_mes(h)) d where d ->> 'fecha' = h::text) = 1;
  -- Cuando se reprograma la suspendida, su lugar viejo sigue a la vista, ya sin «Reprogramar».
  perform app.fn_ms_reprogramar(pg_temp.u('81'), pg_temp.k('s1'), h + 2, 'matutino', 1::smallint, p_duracion_min => 120, p_festivo_ok => true);
  x := pg_temp.de(app.tablero_servicio(h - 3, h + 3), 'no_realizadas', pg_temp.k('p1'));
  assert x ->> 'estado' = 'suspendida' and not (x -> 'no_realizada' ->> 'reprogramable')::boolean, x::text;
  -- Otro servicio de la unidad (Cirugía A) no las ve en su «Mi servicio».
  perform pg_temp.cuenta(pg_temp.u('f3'));
  t := app.tablero_servicio(h - 3, h + 3);
  assert jsonb_array_length(t -> 'no_realizadas') = 0 and jsonb_array_length(t -> 'cirugias') = 0, t::text;
end $$;

-- ── 4. Colegiado ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a1');
  t jsonb;
  x jsonb;
  normal jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  t := pg_temp.tablero(h - 3, h + 3);
  assert jsonb_array_length(t -> 'no_realizadas') = 3, (t -> 'no_realizadas')::text;
  x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p1'));
  assert x ->> 'estado' = 'suspendida' and x ->> 'fecha' = h::text and (x ->> 'inicio_min')::integer = 480
         and (x ->> 'sala_id')::uuid = pg_temp.k('s1') and (x ->> 'duracion_min')::integer = 120
         and (x ->> 'servicio_hospital_id')::uuid = pg_temp.sh('a1', 'TyO')
         and not (x ->> 'movible')::boolean
         and (x -> 'no_realizada' ->> 'del_servicio')::boolean
         and x -> 'no_realizada' ->> 'causa_texto' = 'Material · falta de insumos', x::text;
  x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p2'));
  assert x ->> 'estado' = 'cancelada' and not (x ->> 'movible')::boolean, x::text;
  assert pg_temp.de(t, 'no_realizadas', pg_temp.k('p3')) ->> 'fecha' = (h - 1)::text;
  assert pg_temp.de(t, 'no_realizadas', pg_temp.k('p4')) is null;
  assert not exists (select from jsonb_array_elements(t -> 'cirugias') c
                      where (c ->> 'id')::uuid in (pg_temp.k('p1'), pg_temp.k('p2'), pg_temp.k('p3'), pg_temp.k('p4')));
  assert pg_temp.de(t, 'cirugias', pg_temp.k('p5')) is not null and pg_temp.de(t, 'cirugias', pg_temp.k('p6')) is not null;
  -- Otro servicio (la jefa de Cirugía A): las ve como ve cualquier cirugía ajena del tablero (las
  -- mismas llaves, más el estado y su causa), sin ser del servicio.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  t := pg_temp.tablero(h - 3, h + 3);
  assert jsonb_array_length(t -> 'no_realizadas') = 3, (t -> 'no_realizadas')::text;
  x := pg_temp.de(t, 'no_realizadas', pg_temp.k('p1'));
  normal := pg_temp.de(t, 'cirugias', pg_temp.k('p5'));
  assert (select array_agg(k order by k) from jsonb_object_keys(x - 'no_realizada') k)
         = (select array_agg(k order by k) from jsonb_object_keys(normal) k), x::text;
  assert x ->> 'paciente' = 'Paciente Suspendida Hoy' and normal ->> 'paciente' = 'Paciente En Su Hueco';
  assert not (x -> 'no_realizada' ->> 'del_servicio')::boolean and not (x ->> 'movible')::boolean, x::text;
end $$;

-- ── 5. La vecina ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a2');
  t jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  t := app.tablero_servicio(h - 3, h + 3);
  assert (select array_agg((x ->> 'id')::uuid) from jsonb_array_elements(t -> 'no_realizadas') x) = array[pg_temp.k('p9')],
         (t -> 'no_realizadas')::text;
  t := pg_temp.tablero(h - 3, h + 3);
  assert (select array_agg((x ->> 'id')::uuid) from jsonb_array_elements(t -> 'no_realizadas') x) = array[pg_temp.k('p9')],
         (t -> 'no_realizadas')::text;
  -- Con ids de A no suspende ni reprograma.
  assert pg_temp.error_de(format($q$select app.fn_suspender(%L, 'suspendida', 'falta_insumos')$q$, pg_temp.u('85'))) = 'P0002';
  assert pg_temp.error_de(format($q$select app.fn_ms_reprogramar(%L, %L, %L, 'matutino', 1::smallint, p_festivo_ok => true)$q$, pg_temp.u('83'),
                                 pg_temp.k('sb'), h + 2)) = 'P0002';
  -- A no ve la de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.de(app.tablero_servicio(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3), 'no_realizadas', pg_temp.k('p9')) is null;
  assert pg_temp.de(pg_temp.tablero(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3), 'no_realizadas', pg_temp.k('p9')) is null;
  -- Y nada de A cambió por los intentos de la vecina.
  assert pg_temp.de(app.tablero_servicio(pg_temp.hoy('a1') - 3, pg_temp.hoy('a1') + 3), 'cirugias', pg_temp.k('p5')) ->> 'estado' = 'programada';
end $$;
reset role;

rollback;
