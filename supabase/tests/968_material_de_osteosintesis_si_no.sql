-- Pruebas de 0968 (Piso: «¿Requiere material de osteosíntesis? Sí / No»).
-- Dos unidades: A (a1): Ortopedia A (b1); B (a2): Ortopedia B (b2), la vecina.
-- 1. Sin contestar, «No» y «Sí» se distinguen en la base (estancias.requiere_material y
--    app.material_contestado_de). «No» no crea nada; «Sí» crea el pendiente `material_osteosintesis`
--    como «Iniciar protocolo» (y Quirófano lo lee como «requiere», app.material_de_estancia).
-- 2. Con «Iniciar protocolo» que ya pidió el material, «Sí» no lo duplica. Sin respuesta: error.
-- 3. La vecina no ve ni contesta nada de A.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000968' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create temp table k (nombre text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1985OR', p_diagnostico_texto => 'Fractura de prueba',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.est(estancia uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.materiales(estancia uuid) returns integer
language sql security definer as $$
  select count(*)::integer from public.pendientes
   where estancia_id = estancia and tipo = 'material_osteosintesis' and estado = 'abierto'
$$;

insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'),
  (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_contestar_material(uuid, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_contestar_material(uuid, boolean, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.material_contestado_de(public.estancias)', 'EXECUTE'), 'es interna';
  assert not has_column_privilege('authenticated', 'public.estancias', 'requiere_material', 'UPDATE'),
    'solo la función la escribe';
end $$;

-- La función es interna (1317): se lee como la llamaría otra función.
create function pg_temp.contestado(e public.estancias) returns jsonb language sql security definer
  as $$ select app.material_contestado_de(e) $$;
grant execute on function pg_temp.contestado(public.estancias) to authenticated;

set local role authenticated;
-- ── 1. Sin contestar, No y Sí ───────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  e public.estancias;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('e1', pg_temp.ingresar('Paciente Sin Material', '9680000011'));
  perform pg_temp.guardar('e2', pg_temp.ingresar('Paciente Con Material', '9680000029'));
  perform pg_temp.guardar('e3', pg_temp.ingresar('Paciente Sin Contestar', '9680000037'));
  -- Sin contestar: null (Quirófano lo distingue de «No»).
  select * into e from public.estancias where id = pg_temp.k('e3');
  assert e.requiere_material is null and e.requiere_material_en is null;
  r := pg_temp.contestado(e);
  assert not (r ->> 'contestado')::boolean and r -> 'requiere' = 'null'::jsonb, r::text;

  -- No: queda false, sin pendiente.
  r := app.fn_contestar_material(pg_temp.k('e1'), false);
  assert r -> 'requiere' = 'false'::jsonb and r -> 'pendiente_id' = 'null'::jsonb, r::text;
  select * into e from public.estancias where id = pg_temp.k('e1');
  assert e.requiere_material = false and e.requiere_material_por = pg_temp.u('c6') and e.requiere_material_en is not null;
  r := pg_temp.contestado(e);
  assert (r ->> 'contestado')::boolean and r -> 'requiere' = 'false'::jsonb and r ->> 'por' = 'Residente Seis', r::text;
  assert pg_temp.materiales(pg_temp.k('e1')) = 0;

  -- Sí: queda true y nace el pendiente con su texto; contestar otra vez no lo duplica.
  r := app.fn_contestar_material(pg_temp.k('e2'), true, '  Placa   DCP 4.5 ');
  assert r -> 'requiere' = 'true'::jsonb and r ->> 'pendiente_id' is not null, r::text;
  assert pg_temp.materiales(pg_temp.k('e2')) = 1;
  assert (select descripcion from public.pendientes where id = (r ->> 'pendiente_id')::uuid) = 'Placa DCP 4.5';
  perform app.fn_contestar_material(pg_temp.k('e2'), true);
  assert pg_temp.materiales(pg_temp.k('e2')) = 1;

  -- Sin respuesta, no.
  assert pg_temp.error_de(format('select app.fn_contestar_material(%L, null)', pg_temp.k('e3'))) like '22023: Contesta%';
  -- Cambiar de opinión: No → Sí queda Sí (el pendiente nace).
  perform app.fn_contestar_material(pg_temp.k('e1'), true);
  assert (pg_temp.est(pg_temp.k('e1'))).requiere_material and pg_temp.materiales(pg_temp.k('e1')) = 1;
end $$;
reset role;
-- Quirófano (su lectura de siempre) ve «requiere» con el Sí.
do $$
begin
  assert (app.material_de_estancia(pg_temp.est(pg_temp.k('e2'))) ->> 'requiere')::boolean;
  assert not (app.material_de_estancia(pg_temp.est(pg_temp.k('e3'))) ->> 'requiere')::boolean;
end $$;

-- ── 2. Iniciar protocolo que ya pidió el material: el Sí no lo duplica ───────────────────────────
set local role authenticated;
do $$
declare
  e uuid;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Protocolo',
          p_via_ingreso => 'urgencias', p_nss => '9680000045', p_agregado => '1M1985OR',
          p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
          p_anticoagulante => false, p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  perform pg_temp.guardar('e4', e);
  perform app.fn_iniciar_protocolo(e, array['material_osteosintesis', 'ecg'], 'Clavo centromedular', gen_random_uuid());
  assert pg_temp.materiales(e) = 1;
  perform app.fn_contestar_material(e, true);
  assert pg_temp.materiales(e) = 1 and (pg_temp.est(e)).requiere_material;
end $$;

-- ── 3. La vecina no ve ni contesta nada de A ─────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.fn_contestar_material(%L, false)', pg_temp.k('e3'))) like 'P0002:%';
  assert not exists (select from public.estancias where id in (pg_temp.k('e1'), pg_temp.k('e2'), pg_temp.k('e3')));
end $$;
reset role;
do $$
begin
  assert (pg_temp.est(pg_temp.k('e3'))).requiere_material is null, 'la vecina no la contestó';
end $$;

rollback;
