-- Pruebas de 0352: el médico de base pide pendientes a su nombre (leyenda «Solicitado por» en
-- pendientes.datos, escrita solo por la función) y los asigna, si quiere, a un residente activo
-- del servicio (public.pendiente_asignaciones). Adversaria: el residente no pide a nombre de otro
-- ni imita la leyenda; nadie escribe la tabla directo; la unidad vecina no ve ni toca nada; dos
-- residentes del mismo servicio ven la misma asignación, cada uno con «para mí» propio.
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

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (b1): Res Uno (c1/d1), Res Dos (c2/d2), Dra. Ana Cámara Ruiz, médico de base (c3/d3),
-- jefe (e1/f1). Unidad B (b2): Res Vecino (c9/d9) y Dr. Vecino Pérez, médico de base (c8/d8).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000352a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000352a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000352b1', '00000000-0000-0000-0000-0000000352a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000352b2', '00000000-0000-0000-0000-0000000352a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000352b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000352f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000352d' || n)::uuid, true from unnest(array[1, 2, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000352e1', '00000000-0000-0000-0000-0000000352a1',
   '00000000-0000-0000-0000-0000000352b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000352f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000352c1', '00000000-0000-0000-0000-0000000352a1', '00000000-0000-0000-0000-0000000352b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000352c2', '00000000-0000-0000-0000-0000000352a1', '00000000-0000-0000-0000-0000000352b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000352c3', '00000000-0000-0000-0000-0000000352a1', '00000000-0000-0000-0000-0000000352b1', 'medico_base', 'Dra. Ana Cámara Ruiz'),
  ('00000000-0000-0000-0000-0000000352c8', '00000000-0000-0000-0000-0000000352a2', '00000000-0000-0000-0000-0000000352b2', 'medico_base', 'Dr. Vecino Pérez'),
  ('00000000-0000-0000-0000-0000000352c9', '00000000-0000-0000-0000-0000000352a2', '00000000-0000-0000-0000-0000000352b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000352c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9983520' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000352c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000352b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000352b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000352d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000352d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios y política ──────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_asignaciones'::regclass);
  assert has_table_privilege('authenticated', 'public.pendiente_asignaciones', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.pendiente_asignaciones', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.pendiente_asignaciones', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.pendiente_asignaciones', 'DELETE');
  assert not has_table_privilege('anon', 'public.pendiente_asignaciones', 'SELECT');
  assert not has_table_privilege('service_role', 'public.pendiente_asignaciones', 'DELETE');
  assert has_function_privilege('authenticated', 'app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.asignaciones_de_pendientes()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb, uuid)', 'EXECUTE');
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pendiente_asignaciones') = 1,
    'una sola política (de lectura)';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000352d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000352c9');
select pg_temp.como('00000000-0000-0000-0000-0000000352d8');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000352c8');
select pg_temp.como('00000000-0000-0000-0000-0000000352d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000352c3');
select pg_temp.como('00000000-0000-0000-0000-0000000352d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000352c2');
select pg_temp.como('00000000-0000-0000-0000-0000000352d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000352c1');

-- ── 1. Res Uno ingresa; no pide a nombre de otro ni imita la leyenda ──────────
do $$
declare p public.pendientes;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Asignada', '3520000001'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'curacion')$q$, pg_temp.k('a')))
         like '42501:%médico de base%';
  p := app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Llamar a la familia',
         '{"solicitado_por": {"id": "00000000-0000-0000-0000-0000000352c3", "nombre": "Dra. Ana Cámara Ruiz"}, "escrito": true}');
  assert not p.datos ? 'solicitado_por' and p.datos -> 'escrito' = 'true', 'la leyenda no se imita: ' || p.datos::text;
end $$;

-- ── 2. La Dra. Cámara pide pendientes; uno asignado a Res Dos ──────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000352d3');
do $$
declare
  r jsonb;
  p public.pendientes;
  clave uuid := gen_random_uuid();
begin
  -- Sin asignar: entra como uno más, con su leyenda.
  r := app.fn_pedir_pendiente(pg_temp.k('a'), 'otro', 'Interconsulta a Hematología');
  assert r ->> 'asignada_a' is null and (r ->> 'solicitado')::boolean, r::text;
  select * into p from public.pendientes where id = (r ->> 'pendiente_id')::uuid;
  assert p.datos -> 'solicitado_por' = '{"id": "00000000-0000-0000-0000-0000000352c3", "nombre": "Dra. Ana Cámara Ruiz"}',
    p.datos::text;
  assert p.origen = 'manual' and not p.del_jefe and p.estado = 'abierto'
     and p.creado_por = '00000000-0000-0000-0000-0000000352c3', 'no es del jefe ni prioritario';
  assert p.nacio_en = p.creado_en, 'la antigüedad nace con el pendiente, como cualquiera';

  -- Asignado a Res Dos, con clave del toque.
  r := app.fn_pedir_pendiente(pg_temp.k('a'), 'curacion', null, '00000000-0000-0000-0000-0000000352c2', clave);
  assert r ->> 'asignada_a' = '00000000-0000-0000-0000-0000000352c2', r::text;
  perform pg_temp.guardar('rx', (r ->> 'pendiente_id')::uuid);
  -- Repetir el toque no duplica nada.
  r := app.fn_pedir_pendiente(pg_temp.k('a'), 'curacion', null, '00000000-0000-0000-0000-0000000352c2', clave);
  assert (r ->> 'pendiente_id')::uuid = pg_temp.k('rx');
  assert (select count(*) from public.pendiente_asignaciones) = 1;
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('a') and tipo = 'curacion') = 1;

  -- Reasignar a Res Uno: la anterior queda retirada (con fecha), una sola vigente.
  r := app.fn_pedir_pendiente(pg_temp.k('a'), 'curacion', null, '00000000-0000-0000-0000-0000000352c1');
  assert (r ->> 'pendiente_id')::uuid = pg_temp.k('rx') and (r ->> 'solicitado')::boolean, r::text;
  assert (select count(*) from public.pendiente_asignaciones where retirada_en is null) = 1;
  assert (select asignada_a from public.pendiente_asignaciones where retirada_en is null)
         = '00000000-0000-0000-0000-0000000352c1';
  assert (select retirada_por from public.pendiente_asignaciones where asignada_a = '00000000-0000-0000-0000-0000000352c2')
         = '00000000-0000-0000-0000-0000000352c3';
  -- Y de regreso a Res Dos para lo que sigue.
  perform app.fn_pedir_pendiente(pg_temp.k('a'), 'curacion', null, '00000000-0000-0000-0000-0000000352c2');

  -- Solo a residentes activos de SU servicio.
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'transfundir', null, '00000000-0000-0000-0000-0000000352c9')$q$,
           pg_temp.k('a'))) like '22023:%residente%', 'el residente vecino no';
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'transfundir', null, '00000000-0000-0000-0000-0000000352c3')$q$,
           pg_temp.k('a'))) like '22023:%residente%', 'un médico no';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a') and tipo = 'transfundir'),
    'sin asignación válida no se crea nada';
  -- Nada directo.
  assert pg_temp.error_de(format($q$insert into public.pendiente_asignaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por)
    values ('00000000-0000-0000-0000-0000000352a1', '00000000-0000-0000-0000-0000000352b1', %L, %L,
            '00000000-0000-0000-0000-0000000352c1', '00000000-0000-0000-0000-0000000352c3')$q$,
    pg_temp.k('rx'), pg_temp.k('a'))) like '42501:%';
  assert pg_temp.error_de($q$update public.pendiente_asignaciones set retirada_en = now()$q$) like '42501:%';
  assert pg_temp.error_de($q$delete from public.pendiente_asignaciones$q$) like '42501:%';
end $$;

-- ── 3. Quién ve qué: dos residentes del mismo servicio, cada uno con lo suyo ───
do $$
declare r jsonb;
begin
  r := app.asignaciones_de_pendientes();
  assert jsonb_array_length(r) = 1, r::text;
  assert r -> 0 ->> 'pendiente_id' = pg_temp.k('rx')::text;
  assert r -> 0 -> 'asignada_a' ->> 'nombre' = 'Res Dos Prueba' and r -> 0 -> 'asignada_a' ->> 'grado' = 'R2';
  assert r -> 0 -> 'asignada_por' ->> 'nombre' = 'Dra. Ana Cámara Ruiz';
  assert not (r -> 0 ->> 'para_mi')::boolean, 'para la Dra. Cámara no es «para ti»';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000352d2');
do $$
declare r jsonb := app.asignaciones_de_pendientes();
begin
  assert jsonb_array_length(r) = 1 and (r -> 0 ->> 'para_mi')::boolean, 'Res Dos: para ti · ' || r::text;
  assert (select count(*) from public.pendiente_asignaciones) = 3, 'la tabla del servicio (vigente y retiradas)';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000352d1');
do $$
declare r jsonb := app.asignaciones_de_pendientes();
begin
  assert jsonb_array_length(r) = 1 and not (r -> 0 ->> 'para_mi')::boolean, 'Res Uno ve a quién se asignó';
end $$;
-- El jefe la ve igual (no es «para él»).
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000352f1');
set local role authenticated;
do $$
declare r jsonb := app.asignaciones_de_pendientes();
begin
  assert app.es_jefe() and jsonb_array_length(r) = 1 and not (r -> 0 ->> 'para_mi')::boolean;
end $$;

-- ── 4. Unidad B: el médico y el residente vecinos no ven ni tocan nada de A ───
select pg_temp.como('00000000-0000-0000-0000-0000000352d8');
do $$
begin
  assert not exists (select from public.pendiente_asignaciones), 'el médico vecino no ve las de A';
  assert app.asignaciones_de_pendientes() = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'transfundir')$q$, pg_temp.k('a'))) like 'P0002:%',
    'no pide en un paciente de A';
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'curacion', null, '00000000-0000-0000-0000-0000000352c9')$q$,
           pg_temp.k('a'))) like 'P0002:%', 'ni asigna en A';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000352d9');
do $$
begin
  assert not exists (select from public.pendiente_asignaciones), 'el residente vecino no ve las de A';
  assert app.asignaciones_de_pendientes() = '[]'::jsonb;
  assert pg_temp.error_de($q$update public.pendiente_asignaciones set retirada_en = now()$q$) like '42501:%';
end $$;

-- ── 5. Resuelto: el pendiente sale de la lectura; la asignación queda como rastro ──
select pg_temp.como('00000000-0000-0000-0000-0000000352d2');
do $$
begin
  perform app.fn_resolver_pendiente(pg_temp.k('rx'));
  assert app.asignaciones_de_pendientes() = '[]'::jsonb;
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.pendiente_asignaciones where retirada_en is null) = 1, 'no se borra nada';
  -- Fila fija: no cambia de persona ni se retira dos veces (ni el dueño de la tabla).
  begin
    update public.pendiente_asignaciones set asignada_a = '00000000-0000-0000-0000-0000000352c1'
     where retirada_en is null;
    raise exception 'debió fallar: cambiar de persona';
  exception when others then
    if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = asignada_por
     where retirada_en is not null;
    raise exception 'debió fallar: retirar dos veces';
  exception when others then
    if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  -- Un pendiente de otro servicio no se asigna (ni por el dueño de la tabla).
  begin
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por)
    values ('00000000-0000-0000-0000-0000000352a2', '00000000-0000-0000-0000-0000000352b2', pg_temp.k('rx'),
            pg_temp.k('a'), '00000000-0000-0000-0000-0000000352c9', '00000000-0000-0000-0000-0000000352c8');
    raise exception 'debió fallar: pendiente de otro servicio';
  exception when others then
    if sqlerrm like 'debió fallar%' then raise; end if;
  end;
end $$;

-- ── 6. Sin sesión: nada ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert not exists (select from public.pendiente_asignaciones);
  assert pg_temp.error_de($q$select app.asignaciones_de_pendientes()$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'transfundir')$q$, pg_temp.k('a'))) like '42501:%';
end $$;
reset role;

rollback;
