-- Pruebas de 0595: app.mis_asignados(), los pendientes abiertos asignados a quien mira. El jefe y un
-- médico de base asignan a Res Uno; Res Uno ve los dos con quién los pidió, Res Dos no ve nada; el
-- conteo baja al resolver, cancelar, reasignar y egresar; el prioritario dirigido se marca; la
-- unidad vecina (con su propio residente asignado) no ve nada de A, ni A nada de B.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.pendiente(estancia uuid, texto text) returns uuid
language sql as $$ select (app.fn_crear_pendiente(estancia, 'otro', texto)).id $$;
create or replace function pg_temp.ids() returns uuid[]
language sql as $$
  select coalesce(array_agg((x ->> 'pendiente_id')::uuid order by x ->> 'pendiente_id'), '{}')
    from jsonb_array_elements(app.mis_asignados()) x
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (b1): Res Uno (c1/d1), Res Dos (c2/d2), Dra. Ana Cámara Ruiz, médico de base (c3/d3),
-- jefe (e1/f1). Unidad B (b2): Res Vecino (c9/d9) y Dr. Vecino Pérez, médico de base (c8/d8).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000595a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000595a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000595b1', '00000000-0000-0000-0000-0000000595a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000595b2', '00000000-0000-0000-0000-0000000595a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000595b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000595f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000595d' || n)::uuid, true from unnest(array[1, 2, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000595e1', '00000000-0000-0000-0000-0000000595a1',
   '00000000-0000-0000-0000-0000000595b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000595f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000595c1', '00000000-0000-0000-0000-0000000595a1', '00000000-0000-0000-0000-0000000595b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000595c2', '00000000-0000-0000-0000-0000000595a1', '00000000-0000-0000-0000-0000000595b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000595c3', '00000000-0000-0000-0000-0000000595a1', '00000000-0000-0000-0000-0000000595b1', 'medico_base', 'Dra. Ana Cámara Ruiz'),
  ('00000000-0000-0000-0000-0000000595c8', '00000000-0000-0000-0000-0000000595a2', '00000000-0000-0000-0000-0000000595b2', 'medico_base', 'Dr. Vecino Pérez'),
  ('00000000-0000-0000-0000-0000000595c9', '00000000-0000-0000-0000-0000000595a2', '00000000-0000-0000-0000-0000000595b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000595c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985950' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000595c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000595b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000595b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000595d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000595d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.mis_asignados()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.mis_asignados()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.mis_asignados()', 'EXECUTE');
  assert (select prosecdef and provolatile = 's' from pg_proc where oid = 'app.mis_asignados()'::regprocedure),
    'security definer y estable';
end $$;

set local role authenticated;
-- Sin sesión del servicio, o en la computadora del piso sin que haya entrado nadie: 42501.
select pg_temp.como('00000000-0000-0000-0000-0000000595f9');
do $$
begin
  assert pg_temp.error_de('select app.mis_asignados()') like '42501:%', 'sin sesión no hay servicio';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
do $$
begin
  assert pg_temp.error_de('select app.mis_asignados()') like '42501:%', 'nadie ha entrado';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000595c9');
select pg_temp.como('00000000-0000-0000-0000-0000000595d8');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000595c8');
select pg_temp.como('00000000-0000-0000-0000-0000000595d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000595c3');
select pg_temp.como('00000000-0000-0000-0000-0000000595d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000595c2');
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000595c1');

-- ── 1. Res Uno ingresa dos pacientes con sus pendientes; nada asignado todavía ──
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Asignados', '5950000001', '305'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Otro', '5950000002', '306'));
  perform pg_temp.guardar('pa1', pg_temp.pendiente(pg_temp.k('a'), 'Llamar a la familia'));
  perform pg_temp.guardar('pa2', pg_temp.pendiente(pg_temp.k('a'), 'Pedir placa de control'));
  perform pg_temp.guardar('pb1', pg_temp.pendiente(pg_temp.k('b'), 'Solicitar interconsulta'));
  assert app.mis_asignados() = '[]'::jsonb;
end $$;

-- Unidad B: su médico asigna a su residente (para que la vecina tenga lo suyo).
select pg_temp.como('00000000-0000-0000-0000-0000000595d8');
do $$
declare e uuid;
begin
  e := (select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
          p_nombre_completo => 'Paciente Vecino', p_via_ingreso => 'urgencias', p_nss => '5950000009',
          p_agregado => '1M1990OR', p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid);
  perform app.fn_pedir_pendiente(e, 'otro', 'Pendiente vecino', '00000000-0000-0000-0000-0000000595c9');
end $$;

-- ── 2. El jefe asigna dos a Res Uno (uno queda prioritario) ─────────────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000595f1');
set local role authenticated;
do $$
begin
  perform app.fn_asignar_pendiente(pg_temp.k('pa1'), '00000000-0000-0000-0000-0000000595c1');
  perform app.fn_prioridad_marcar(pg_temp.k('pb1'), null, '00000000-0000-0000-0000-0000000595c1');
  assert app.mis_asignados() = '[]'::jsonb, 'el jefe no tiene nada asignado a él';
end $$;

-- ── 3. La Dra. Cámara pide uno y lo asigna a Res Uno ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000595d3');
do $$
begin
  perform pg_temp.guardar('pa3', (app.fn_pedir_pendiente(pg_temp.k('a'), 'otro', 'Revisar herida',
    '00000000-0000-0000-0000-0000000595c1') ->> 'pendiente_id')::uuid);
  perform app.fn_asignar_pendiente(pg_temp.k('pa2'), '00000000-0000-0000-0000-0000000595c2');
  assert app.mis_asignados() = '[]'::jsonb, 'quien asigna no lo ve como suyo';
end $$;

-- ── 4. Res Uno ve los tres, con quién los pidió; Res Dos solo el suyo ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
do $$
declare
  r jsonb := app.mis_asignados();
  x jsonb;
begin
  assert jsonb_array_length(r) = 3, r::text;
  assert pg_temp.ids() = (select array_agg(i order by i::text) from unnest(array[pg_temp.k('pa1'), pg_temp.k('pb1'),
                                                                              pg_temp.k('pa3')]) i), r::text;
  select v into x from jsonb_array_elements(r) v where v ->> 'pendiente_id' = pg_temp.k('pa1')::text;
  assert x -> 'por' ->> 'nombre' = 'Jefe Prueba A' and (x -> 'por' ->> 'jefe')::boolean, x::text;
  assert x ->> 'paciente' = 'Paciente Asignados' and x ->> 'cama' = '305' and x ->> 'descripcion' = 'Llamar a la familia';
  assert x ->> 'estancia_id' = pg_temp.k('a')::text and x ->> 'asignada_en' is not null;
  assert not (x ->> 'prioritario')::boolean;
  select v into x from jsonb_array_elements(r) v where v ->> 'pendiente_id' = pg_temp.k('pb1')::text;
  assert (x ->> 'prioritario')::boolean and (x -> 'por' ->> 'jefe')::boolean, 'el prioritario dirigido: ' || x::text;
  select v into x from jsonb_array_elements(r) v where v ->> 'pendiente_id' = pg_temp.k('pa3')::text;
  assert x -> 'por' ->> 'nombre' = 'Dra. Ana Cámara Ruiz' and not (x -> 'por' ->> 'jefe')::boolean, x::text;
  -- Lo más nuevo primero.
  assert r -> 0 ->> 'asignada_en' >= r -> 2 ->> 'asignada_en';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d2');
do $$
begin
  assert pg_temp.ids() = array[pg_temp.k('pa2')], 'Res Dos solo ve lo suyo';
end $$;

-- ── 5. Se apaga sola: resolver, cancelar, reasignar ─────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
do $$
begin
  perform app.fn_resolver_pendiente(pg_temp.k('pa3'));
  assert jsonb_array_length(app.mis_asignados()) = 2, 'resuelto: baja';
  perform app.fn_cancelar_pendiente(pg_temp.k('pa1'), 'Ya no aplica');
  assert pg_temp.ids() = array[pg_temp.k('pb1')], 'cancelado: baja';
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000595f1');
set local role authenticated;
do $$
begin
  -- El jefe reasigna el de Res Dos a Res Uno.
  perform app.fn_asignar_pendiente(pg_temp.k('pa2'), '00000000-0000-0000-0000-0000000595c1');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d2');
do $$
begin
  assert app.mis_asignados() = '[]'::jsonb, 'reasignado: a Res Dos se le apaga';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
do $$
declare x jsonb;
begin
  assert jsonb_array_length(app.mis_asignados()) = 2, 'reasignado: a Res Uno le llega';
  select v into x from jsonb_array_elements(app.mis_asignados()) v where v ->> 'pendiente_id' = pg_temp.k('pa2')::text;
  assert (x -> 'por' ->> 'jefe')::boolean, 'lo reasignó el jefe: ' || x::text;
end $$;

-- ── 6. Egresado: sus pendientes no avisan ───────────────────────────────────────
do $$
begin
  perform app.fn_egresar_censo(pg_temp.k('a'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
  assert pg_temp.ids() = array[pg_temp.k('pb1')], 'el egresado ya no cuenta';
end $$;

-- ── 7. Unidad B: ve lo suyo y nada de A ─────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000595d9');
do $$
declare r jsonb := app.mis_asignados();
begin
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'descripcion' = 'Pendiente vecino'
     and r -> 0 -> 'por' ->> 'nombre' = 'Dr. Vecino Pérez', 'la vecina solo lo suyo: ' || r::text;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000595d1');
do $$
begin
  assert not exists (select from jsonb_array_elements(app.mis_asignados()) x
                      where x ->> 'descripcion' = 'Pendiente vecino'), 'A no ve lo de B';
end $$;

rollback;
