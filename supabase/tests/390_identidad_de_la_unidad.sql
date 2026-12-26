-- Pruebas de 0390: identidad de la unidad (textos versionados, solo el jefe) y su bucket privado
-- de logos (solo la carpeta del propio servicio; subir solo el jefe; sin update ni delete). Dos
-- unidades: la vecina no ve ni toca la identidad ni el logo de la otra. Sin depender de la hora.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de radio distal',
    p_diagnostico_cie10 => 'S52.5', p_lado => 'derecho',
    p_cama => cama, p_requiere_protocolo => false,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (servicio b1): jefe (cuenta f1), médica de base m1, residente e1 (teléfono d1).
-- Unidad B (servicio b2): jefe (cuenta f2) y residente vecino e9 (teléfono d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000390a1', 'Hospital formatos A'),
  ('00000000-0000-0000-0000-0000000390a2', 'Hospital formatos B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000390b1', '00000000-0000-0000-0000-0000000390a1', 'Ortopedia formatos A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000390b2', '00000000-0000-0000-0000-0000000390a2', 'Ortopedia formatos B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables)
select id, unidad_id, 10 from public.servicios where id::text like '00000000-0000-0000-0000-0000000390b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000390f1', false), ('00000000-0000-0000-0000-0000000390f2', false),
  ('00000000-0000-0000-0000-0000000390d1', true), ('00000000-0000-0000-0000-0000000390d9', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000390c1', '00000000-0000-0000-0000-0000000390a1',
   '00000000-0000-0000-0000-0000000390b1', 'jefe', 'Jefe Formatos A', '00000000-0000-0000-0000-0000000390f1'),
  ('00000000-0000-0000-0000-0000000390c2', '00000000-0000-0000-0000-0000000390a2',
   '00000000-0000-0000-0000-0000000390b2', 'jefe', 'Jefe Formatos B', '00000000-0000-0000-0000-0000000390f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000390e1', '00000000-0000-0000-0000-0000000390a1',
   '00000000-0000-0000-0000-0000000390b1', 'residente', 'Res Formatos Uno'),
  ('00000000-0000-0000-0000-0000000390e9', '00000000-0000-0000-0000-0000000390a2',
   '00000000-0000-0000-0000-0000000390b2', 'residente', 'Res Formatos Vecino'),
  ('00000000-0000-0000-0000-0000000390c9', '00000000-0000-0000-0000-0000000390a1',
   '00000000-0000-0000-0000-0000000390b1', 'medico_base', 'Dra. Formatos Base');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, matricula)
select p.id, p.unidad_id, p.servicio_id, 'R2', '99000412' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000390e%';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol) values
  ('00000000-0000-0000-0000-0000000390c9', '00000000-0000-0000-0000-0000000390a1',
   '00000000-0000-0000-0000-0000000390b1', '99000087', 1);
create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000390e1') as uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000390e9') as vecino;
select (app.canjear_enlace((select uno from enl), '00000000-0000-0000-0000-0000000390d1', null, null)).id;
select (app.canjear_enlace((select vecino from enl), '00000000-0000-0000-0000-0000000390d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- Un paciente en cada unidad, ingresado por su residente.
create temp table est (u text primary key, id uuid);
grant all on est to public;
select pg_temp.como('00000000-0000-0000-0000-0000000390d1');
set local role authenticated;
insert into est values ('A', pg_temp.ingresar('Formatos A', '9900390001', '301'));
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000390d9');
set local role authenticated;
insert into est values ('B', pg_temp.ingresar('Formatos B', '9900390002', '305'));
reset role;

-- ── 0. Forma y privilegios ─────────────────────────────────────────────────────
do $$
begin
  assert app.identidad_textos_validos('{"instituciones": ["Institución de prueba"], "ciudad": "Ciudad de Prueba"}');
  assert not app.identidad_textos_validos('{"instituciones": ["a", "b", "c", "d"]}'), 'más de tres renglones';
  assert not app.identidad_textos_validos('{"servicio_id": "x"}'), 'llave ajena';
  assert not app.identidad_textos_validos('{"unidad": "dos\nrenglones"}'), 'salto de línea';
  assert app.ruta_logo_valida('00000000-0000-0000-0000-0000000390b1', 'principal',
    '00000000-0000-0000-0000-0000000390b1/logo-principal-11111111-2222-3333-4444-555555555555.png');
  assert not app.ruta_logo_valida('00000000-0000-0000-0000-0000000390b1', 'principal',
    '00000000-0000-0000-0000-0000000390b2/logo-principal-11111111-2222-3333-4444-555555555555.png'), 'otro servicio';
  assert not app.ruta_logo_valida('00000000-0000-0000-0000-0000000390b1', 'principal',
    '00000000-0000-0000-0000-0000000390b1/../x.png'), 'ruta rara';
  assert not has_function_privilege('service_role', 'app.fn_configurar_identidad(jsonb, jsonb, uuid)', 'EXECUTE');
  assert not has_column_privilege('authenticated', 'public.configuracion_servicio', 'membrete', 'UPDATE');
  -- El bucket de logos es privado y solo acepta PNG de hasta 2 MB.
  assert (select not public and allowed_mime_types = array['image/png'] and file_size_limit = 2097152
            from storage.buckets where id = 'identidad');
  assert (select count(*) from pg_policy where polrelid = 'storage.objects'::regclass
           and polname like 'gestor\_identidad\_%') = 2;
end $$;

-- ── 1. Identidad: el residente la lee pero no la cambia ────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000390d1');
set local role authenticated;
do $$
declare r jsonb := app.fn_identidad();
begin
  assert r ->> 'servicio' = 'Ortopedia formatos A' and r ->> 'unidad_registrada' = 'Hospital formatos A', r::text;
  assert r -> 'instituciones' = '[]' and r -> 'logo' = 'null' and r ->> 'editable' = 'false', r::text;
end $$;
select pg_temp.debe_fallar($q$select app.fn_configurar_identidad('{"ciudad": "X"}')$q$, 'residente cambia la identidad');
select pg_temp.debe_fallar($q$select app.fn_quitar_logo('principal')$q$, 'residente quita el logo');
select pg_temp.debe_fallar($q$update public.configuracion_servicio set membrete = '{}'$q$, 'membrete directo');
-- El residente tampoco sube un logo a Storage (la política exige jefe).
select pg_temp.debe_fallar(
  $q$insert into storage.objects (bucket_id, name, metadata) values ('identidad',
     '00000000-0000-0000-0000-0000000390b1/logo-principal-11111111-2222-3333-4444-555555555555.png',
     '{"size": 100, "mimetype": "image/png"}')$q$, 'residente sube logo');
reset role;

-- ── 2. El jefe de A escribe su identidad y sube su logo (versionado) ───────────
select pg_temp.como('00000000-0000-0000-0000-0000000390f1');
set local role authenticated;
do $$
declare
  v0 integer := (select version from public.configuracion_servicio
                  where servicio_id = '00000000-0000-0000-0000-0000000390b1');
  r jsonb;
begin
  r := app.fn_configurar_identidad(
    '{"instituciones": ["Institución de prueba", "Delegación de prueba"], "unidad": "Hospital General de Prueba",
      "delegacion": "Delegación Prueba", "ciudad": "Ciudad de Prueba"}');
  assert r -> 'instituciones' = '["Institución de prueba", "Delegación de prueba"]', r::text;
  assert r ->> 'unidad' = 'Hospital General de Prueba' and r ->> 'ciudad' = 'Ciudad de Prueba', r::text;
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000390b1') = v0 + 1, 'versionado';
  -- Lo mismo otra vez no hace otra versión.
  perform app.fn_configurar_identidad(
    '{"instituciones": ["Institución de prueba", "Delegación de prueba"], "unidad": "Hospital General de Prueba",
      "delegacion": "Delegación Prueba", "ciudad": "Ciudad de Prueba"}');
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000390b1') = v0 + 1, 'sin versión de más';
  -- Logo: primero el objeto (lo sube el servidor con la sesión del jefe), luego se liga.
  insert into storage.objects (bucket_id, name, metadata) values ('identidad',
    '00000000-0000-0000-0000-0000000390b1/logo-principal-11111111-2222-3333-4444-555555555555.png',
    '{"size": 5120, "mimetype": "image/png"}');
  r := app.fn_registrar_logo('principal',
    '00000000-0000-0000-0000-0000000390b1/logo-principal-11111111-2222-3333-4444-555555555555.png');
  assert r #>> '{logo,ruta}' like '%/logo-principal-11111111-%', r::text;
  assert r -> 'logo_secundario' = 'null', r::text;
  assert exists (select from storage.objects where bucket_id = 'identidad'), 'el jefe lee su logo';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_registrar_logo('principal',
     '00000000-0000-0000-0000-0000000390b1/logo-principal-99999999-2222-3333-4444-555555555555.png')$q$,
  'liga un logo que no está en Storage');
-- No sube a la carpeta de otro servicio.
select pg_temp.debe_fallar(
  $q$insert into storage.objects (bucket_id, name, metadata) values ('identidad',
     '00000000-0000-0000-0000-0000000390b2/logo-principal-11111111-2222-3333-4444-555555555555.png',
     '{"size": 100, "mimetype": "image/png"}')$q$, 'sube a la carpeta de B');
select pg_temp.debe_fallar(
  $q$insert into storage.objects (bucket_id, name, metadata) values ('identidad',
     '00000000-0000-0000-0000-0000000390b1/cualquier-cosa.svg', '{"size": 100, "mimetype": "image/svg+xml"}')$q$,
  'ruta con otra forma');
-- Sin política de update ni delete: no alcanza ninguna fila.
do $$
declare n integer;
begin
  update storage.objects set name = 'x' where bucket_id = 'identidad';
  get diagnostics n = row_count;
  assert n = 0, 'update de un logo';
  -- En Supabase real, además, storage.protect_delete rechaza todo delete directo: también cuenta.
  begin
    delete from storage.objects where bucket_id = 'identidad';
    get diagnostics n = row_count;
  exception when others then
    n := 0;
  end;
  assert n = 0, 'delete de un logo';
end $$;
select pg_temp.debe_fallar($q$select app.fn_configurar_identidad('{"instituciones": ["1", "2", "3", "4"]}')$q$,
  'cuatro renglones');
reset role;

-- El residente de A ve el logo de su servicio (lo imprime).
select pg_temp.como('00000000-0000-0000-0000-0000000390d1');
set local role authenticated;
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'identidad') = 1, 'residente A lee el logo';
  assert app.fn_identidad() #>> '{logo,ruta}' is not null;
end $$;
reset role;

-- ── 3. Unidad B: no ve ni toca la identidad ni el logo de A ───────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000390d9');
set local role authenticated;
do $$
declare r jsonb := app.fn_identidad();
begin
  assert not exists (select from storage.objects where bucket_id = 'identidad'), 'B no ve el logo de A';
  assert r -> 'logo' = 'null' and r -> 'instituciones' = '[]' and r ->> 'ciudad' is null, 'identidad de B intacta: ' || r::text;
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000390f2');
set local role authenticated;
select pg_temp.debe_fallar(
  $q$select app.fn_registrar_logo('principal',
     '00000000-0000-0000-0000-0000000390b1/logo-principal-11111111-2222-3333-4444-555555555555.png')$q$,
  'el jefe de B liga el logo de A');
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'identidad'), 'el jefe de B no ve el logo de A';
  perform app.fn_configurar_identidad('{"ciudad": "Otra ciudad"}');
end $$;
reset role;
do $$
begin
  assert (select membrete ->> 'ciudad' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000390b1') = 'Ciudad de Prueba', 'A intacta';
end $$;

-- ── 4. El jefe de A quita su logo (el objeto se queda) ─────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000390f1');
set local role authenticated;
do $$
begin
  assert app.fn_quitar_logo('principal') -> 'logo' = 'null';
  assert (select count(*) from storage.objects where bucket_id = 'identidad') = 1, 'el objeto se queda';
end $$;
reset role;

-- ── 5. Sin sesión, nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
set local role authenticated;
select pg_temp.debe_fallar($q$select app.fn_identidad()$q$, 'sin sesión lee identidad');
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'identidad'), 'sin sesión no ve logos';
end $$;
reset role;

rollback;
