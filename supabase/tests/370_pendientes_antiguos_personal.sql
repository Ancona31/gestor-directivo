-- Pruebas de 0370: «Pendientes más antiguos» se mudó del tablero del jefe a «Resumen de piso» y
-- ahora lo lee todo el personal del piso, SOLO de su servicio. Adversaria: dos unidades; la vecina
-- no ve ni un pendiente de la otra (ni con su sesión ni sin ella); quirófano y sin sesión, 42501;
-- la función sigue sin SECURITY DEFINER (decide la RLS) y sin grant a anon. Sin escrituras nuevas.
-- Independiente de la hora: todo es relativo a now().
begin;
\ir lib/computadora_del_piso.sql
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Los pendientes de la lista, como texto (para comparar sin depender del orden de llegada).
create or replace function pg_temp.ids() returns uuid[]
language sql as $$
  select coalesce(array_agg((x ->> 'pendiente_id')::uuid order by x ->> 'pendiente_id'), '{}')
    from jsonb_array_elements(app.pendientes_antiguos() -> 'pendientes') x
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (a1/b1): jefe (e1/f1), residente (c1/d1), médico de base (c2/d2), quirófano (d3).
-- Unidad B (a2/b2): residente vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000370a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000370a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000370b1', '00000000-0000-0000-0000-0000000370a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000370b2', '00000000-0000-0000-0000-0000000370a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000370b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000370f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000370d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000370e1', '00000000-0000-0000-0000-0000000370a1',
   '00000000-0000-0000-0000-0000000370b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000370f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000370c1', '00000000-0000-0000-0000-0000000370a1', '00000000-0000-0000-0000-0000000370b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000370c2', '00000000-0000-0000-0000-0000000370a1', '00000000-0000-0000-0000-0000000370b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000370c9', '00000000-0000-0000-0000-0000000370a2', '00000000-0000-0000-0000-0000000370b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000370c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '99837002', null, null from public.personal p
 where p.id = '00000000-0000-0000-0000-0000000370c2';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000370b1') as a,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000370b1', 'quirofano') as q,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000370b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000370d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000370d3', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000370d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. La puerta: sin SECURITY DEFINER, solo authenticated ──────────────────────
do $$
begin
  assert not (select prosecdef from pg_proc where oid = 'app.pendientes_antiguos()'::regprocedure),
    'sigue siendo security invoker: decide la RLS';
  assert has_function_privilege('authenticated', 'app.pendientes_antiguos()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.pendientes_antiguos()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000370d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000370c9');
select pg_temp.como('00000000-0000-0000-0000-0000000370d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000370c2');
select pg_temp.como('00000000-0000-0000-0000-0000000370d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000370c1');

-- ── 1. Pendientes en las dos unidades (con las funciones de la app) ─────────────
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Uno A', '3700000001'));
  perform pg_temp.guardar('pa', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Interconsulta a Cardiología')).id);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000370d9');
do $$
begin
  perform pg_temp.guardar('b', pg_temp.ingresar('Uno B', '3700000009'));
  perform pg_temp.guardar('pb', (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Pedir silla de ruedas')).id);
end $$;
-- Uno viejo en A (hace 4 días): la base pone el nacimiento = creado_en.
reset role;
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_en, actualizado_en)
select e.unidad_id, e.servicio_id, e.id, 'otro', 'Valoración vieja', 'manual',
       now() - interval '4 days 2 hours', now() - interval '4 days 2 hours'
  from public.estancias e where e.id = pg_temp.k('a')
returning pg_temp.guardar('viejo', id);
set local role authenticated;

-- ── 2. El residente de A ve los de su servicio, con el umbral; ninguno de B ─────
select pg_temp.como('00000000-0000-0000-0000-0000000370d1');
do $$
declare a jsonb := app.pendientes_antiguos(); ids uuid[] := pg_temp.ids();
begin
  assert (a ->> 'umbral_horas')::numeric = 72, a::text;
  assert pg_temp.k('pa') = any(ids) and pg_temp.k('viejo') = any(ids), ids::text;
  assert not pg_temp.k('pb') = any(ids), 'la vecina no se ve';
  assert not exists (select from jsonb_array_elements(a -> 'pendientes') x
                      where (x ->> 'estancia_id')::uuid = pg_temp.k('b'));
  -- Del más viejo al más nuevo, y con quién lo pidió (nombre que el personal ya ve).
  assert (a -> 'pendientes' -> 0 ->> 'pendiente_id')::uuid = pg_temp.k('viejo'), a::text;
  assert exists (select from jsonb_array_elements(a -> 'pendientes') x
                  where (x ->> 'pendiente_id')::uuid = pg_temp.k('pa')
                    and x -> 'creado_por' ->> 'nombre' = 'Res Uno Prueba');
end $$;

-- El médico de base de A ve lo mismo que el residente.
select pg_temp.como('00000000-0000-0000-0000-0000000370d2');
do $$
begin
  assert pg_temp.k('pa') = any(pg_temp.ids()) and not pg_temp.k('pb') = any(pg_temp.ids());
end $$;

-- ── 3. El residente vecino solo ve los de B ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000370d9');
do $$
declare a jsonb := app.pendientes_antiguos();
begin
  assert pg_temp.k('pb') = any(pg_temp.ids());
  assert not pg_temp.k('pa') = any(pg_temp.ids()) and not pg_temp.k('viejo') = any(pg_temp.ids());
  -- Todo lo que ve es de su paciente (el ingreso trae sus pendientes automáticos).
  assert not exists (select from jsonb_array_elements(a -> 'pendientes') x
                      where (x ->> 'estancia_id')::uuid <> pg_temp.k('b')), a::text;
end $$;

-- ── 4. Quirófano y sin sesión: 42501 (como antes) ──────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000370d3');
do $$
begin
  assert pg_temp.error_de('select app.pendientes_antiguos()') like '42501:%';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.pendientes_antiguos()') like '42501:%';
end $$;

-- ── 5. El jefe de A sigue viendo la de su servicio, sin la vecina ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000370f1');
do $$
begin
  assert pg_temp.k('viejo') = any(pg_temp.ids()) and not pg_temp.k('pb') = any(pg_temp.ids());
end $$;
reset role;

rollback;
