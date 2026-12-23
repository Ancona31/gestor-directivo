-- Pruebas de 1002 (Quirófano, E4G): el acta de la colegiada lleva los logos de la unidad (los del
-- servicio anfitrión, que pone su jefe), la imprima quien la imprima con derecho a verla.
-- Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión, con logos) y Cirugía A (b3, otro servicio, con sus propios
--           logos, que NO salen en el acta).
--   B (a2): Ortopedia B (b2, anfitrión), la vecina, con sus logos.
-- Sesiones: jefe del anfitrión (f1), moderador nombrado sin jefatura (c7/f7), jefa de Cirugía A
-- (f3), médico de base (d5), sin sesión; en B, su jefe (f2).
-- 0. Forma: security definer, sin argumentos (la unidad sale de la sesión), solo authenticated.
-- 1. Quien ve la colegiada de A lee la identidad del anfitrión de A (solo lectura).
-- 2. Quien no la ve: 42501.
-- 3. La vecina lee la suya y nunca la de A; sus rutas nunca son de A.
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
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001002' || n)::uuid $$;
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
create or replace function pg_temp.logo(servicio text, ranura text, n text) returns text
language sql immutable as $$
  select pg_temp.u(servicio)::text || '/logo-' || ranura || '-' || pg_temp.u(n)::text || '.png'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas, membrete) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 4, '{}', jsonb_build_object(
     'instituciones', jsonb_build_array('Instituto Ficticio de Prueba', 'Delegación de Prueba'),
     'unidad', 'Hospital General de Prueba A',
     'ciudad', 'Ciudad Ficticia',
     'logo', jsonb_build_object('ruta', pg_temp.logo('b1', 'principal', '71')),
     'logo_secundario', jsonb_build_object('ruta', pg_temp.logo('b1', 'secundario', '72')))),
  (pg_temp.u('b3'), pg_temp.u('a1'), 4, '{}', jsonb_build_object(
     'unidad', 'Rótulo de Cirugía A',
     'logo', jsonb_build_object('ruta', pg_temp.logo('b3', 'principal', '73')))),
  (pg_temp.u('b2'), pg_temp.u('a2'), 4, '{}', jsonb_build_object(
     'unidad', 'Hospital General de Prueba B',
     -- Una ruta de A en el membrete de B no es de B: no sale.
     'logo', jsonb_build_object('ruta', pg_temp.logo('b1', 'principal', '71')),
     'logo_secundario', jsonb_build_object('ruta', pg_temp.logo('b2', 'secundario', '74'))));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f7']) x;
insert into auth.users (id, is_anonymous) values (pg_temp.u('d5'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '99100205'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '99100207');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.identidad_de_la_colegiada()'::regprocedure;
begin
  assert has_function_privilege('authenticated', f, 'EXECUTE');
  assert not has_function_privilege('anon', f, 'EXECUTE');
  assert not has_function_privilege('service_role', f, 'EXECUTE');
  assert (select prosecdef and proconfig is not null and pronargs = 0 from pg_proc where oid = f);
end $$;

-- Estrenar el quirófano de las dos unidades (A: anfitrión Ortopedia A) y nombrar al moderador.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
end $$;
reset role;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));

-- ── 1. Quien ve la colegiada de A: la identidad del anfitrión de A ─────────────────────────────
set local role authenticated;
do $$
declare
  q text;
  i jsonb;
begin
  foreach q in array array['f1', 'f7', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(q));
    i := app.identidad_de_la_colegiada();
    assert i ->> 'unidad' = 'Hospital General de Prueba A', q || ' ' || i::text;
    assert i ->> 'unidad_registrada' = 'Hospital de prueba A', q || ' ' || i::text;
    assert i ->> 'servicio' = 'Ortopedia A', q || ' ' || i::text;
    assert i -> 'instituciones' = '["Instituto Ficticio de Prueba", "Delegación de Prueba"]'::jsonb, q || ' ' || i::text;
    assert i ->> 'ciudad' = 'Ciudad Ficticia', q;
    assert i #>> '{logo,ruta}' = pg_temp.logo('b1', 'principal', '71'), q || ' ' || i::text;
    assert i #>> '{logo_secundario,ruta}' = pg_temp.logo('b1', 'secundario', '72'), q || ' ' || i::text;
    -- Solo lectura: nadie la edita desde aquí (ni el jefe).
    assert not (i ->> 'editable')::boolean, q;
  end loop;
  -- El moderador sin jefatura no escribe la identidad (sigue siendo solo del jefe, 0390).
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.error_de($q$select app.fn_configurar_identidad('{"unidad": "Otro"}')$q$) = '42501';
end $$;

-- ── 2. Quien no ve la colegiada ─────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de('select app.identidad_de_la_colegiada()') = '42501', 'médico de base';
  perform pg_temp.como(null);
  assert pg_temp.error_de('select app.identidad_de_la_colegiada()') = '42501', 'sin sesión';
end $$;

-- ── 3. La vecina: la suya, nunca la de A ────────────────────────────────────────────────────────
do $$
declare
  i jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  i := app.identidad_de_la_colegiada();
  assert i ->> 'unidad' = 'Hospital General de Prueba B', i::text;
  assert i ->> 'servicio' = 'Ortopedia B', i::text;
  -- La ruta de A escrita en su membrete no pasa la forma del anfitrión de B.
  assert i -> 'logo' = 'null'::jsonb, i::text;
  assert i #>> '{logo_secundario,ruta}' = pg_temp.logo('b2', 'secundario', '74'), i::text;
  assert i::text not like '%' || pg_temp.u('b1')::text || '%', 'nada de A: ' || i::text;
  assert i::text not like '%Prueba A%', 'nada de A: ' || i::text;
end $$;
reset role;

rollback;
