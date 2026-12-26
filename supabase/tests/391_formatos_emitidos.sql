-- Pruebas de 0391 (hojas emitidas, folio por servicio, reimpresiones, catálogos de los formatos y
-- lo que se precarga), junto con la identidad de 0390 que usan. Dos unidades: la vecina no ve ni
-- toca hojas, catálogos ni logos de la otra. Nada directo por las tablas; sin delete. Sin depender
-- de la hora.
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
  assert app.contenido_formato_valido('estudios', '{"laboratorio": {"estudios": ["Biometría hemática"]}}');
  assert not app.contenido_formato_valido('estudios', '{}'), 'estudios sin mitades';
  assert not app.contenido_formato_valido('estudios', '{"laboratorio": {}, "servicio_id": "x"}'), 'llave ajena';
  assert not app.contenido_formato_valido('fax', '{}'), 'formato inventado';
  assert not app.contenido_formato_valido('servicios', jsonb_build_object('motivo', repeat('x', 2401))), 'texto largo';
  assert 'estudios' = any (app.formatos_de_pendiente('hb_posquirurgica'));
  assert 'servicios' = any (app.formatos_de_pendiente('vpo'));
  assert app.formatos_de_pendiente('curacion') = '{}';
  assert not has_function_privilege('anon', 'app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_configurar_identidad(jsonb, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.persona_de_formato(uuid, uuid)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.formatos_emitidos', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.formatos_emitidos', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.formatos_emitidos', 'DELETE');
  assert not has_table_privilege('service_role', 'public.formatos_emitidos', 'DELETE');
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

-- ── 3. Catálogos de los formatos ───────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000390d1');
set local role authenticated;
do $$
declare r jsonb := app.fn_formatos_config();
begin
  assert jsonb_array_length(r -> 'laboratorio') = 12 and r ->> 'de_fabrica' = 'true', r::text;
  assert r ->> 'riesgos' like '%infarto, coma y muerte.' and r ->> 'riesgos' not like '%inferto%', 'ortografía corregida';
end $$;
select pg_temp.debe_fallar($q$select app.fn_configurar_formatos('{"laboratorio": ["Solo BH"]}')$q$, 'residente cambia catálogo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000390f1');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_configurar_formatos('{"laboratorio": ["Biometría hemática", "Química sanguínea", "Procalcitonina"]}');
  assert r -> 'laboratorio' = '["Biometría hemática", "Química sanguínea", "Procalcitonina"]', r::text;
  assert jsonb_array_length(r -> 'prequirurgicos') = 4, 'lo no tocado sigue de fábrica';
  -- Igual a fábrica = no se guarda.
  r := app.fn_configurar_formatos(jsonb_build_object('laboratorio', app.formatos_config_fabrica() -> 'laboratorio'));
  assert r ->> 'de_fabrica' = 'true', r::text;
  perform app.fn_configurar_formatos('{"laboratorio": ["Biometría hemática", "Procalcitonina"]}');
end $$;
select pg_temp.debe_fallar($q$select app.fn_configurar_formatos('{"laboratorio": []}')$q$, 'lista vacía');
select pg_temp.debe_fallar($q$select app.fn_configurar_formatos('{"color": "rojo"}')$q$, 'llave ajena');
reset role;

-- ── 4. El residente de A emite, el folio corre y la reimpresión conserva el folio ─
select pg_temp.como('00000000-0000-0000-0000-0000000390d1');
set local role authenticated;
create temp table hojas (n text primary key, id uuid, folio integer);
grant all on hojas to public;
do $$
declare
  e uuid := (select id from est where u = 'A');
  p uuid;
  h public.formatos_emitidos;
  clave uuid := gen_random_uuid();
  d jsonb;
begin
  -- Un pendiente de laboratorio (lo pide el residente para su paciente). (Antes una Hb
  -- posquirúrgica; 0640: esa solo en un operado, y este no lo está.)
  p := (app.fn_crear_pendiente(e, 'lab_especial', 'Biometría hemática')).id;
  h := app.fn_emitir_formato(e, 'estudios',
         '{"laboratorio": {"estudios": ["Biometría hemática", "Química sanguínea"], "prioridad": "urgente"}}', p, clave);
  assert h.folio = 1 and h.pendiente_id = p and h.emitido_por = '00000000-0000-0000-0000-0000000390e1', h::text;
  assert h.servicio_id = '00000000-0000-0000-0000-0000000390b1' and h.unidad_id = '00000000-0000-0000-0000-0000000390a1';
  insert into hojas values ('lab', h.id, h.folio);
  -- Mismo toque (misma clave): la misma hoja, sin folio nuevo.
  assert (app.fn_emitir_formato(e, 'estudios', '{"laboratorio": {"estudios": ["X"]}}', p, clave)).id = h.id;
  -- Sin pendiente: desde «Formatos» de la ficha.
  h := app.fn_emitir_formato(e, 'servicios', '{"para": "Medicina Interna", "motivo": "Valoración preoperatoria"}',
                             null, gen_random_uuid());
  assert h.folio = 2, h::text;
  insert into hojas values ('svc', h.id, h.folio);
  -- Reimprimir: el mismo folio, apunta al original.
  h := app.fn_reimprimir_formato((select id from hojas where n = 'lab'), gen_random_uuid());
  assert h.folio = 1 and h.reimpresion_de = (select id from hojas where n = 'lab'), h::text;
  assert h.contenido #>> '{laboratorio,prioridad}' = 'urgente';
  -- Reimprimir una reimpresión apunta al original.
  h := app.fn_reimprimir_formato(h.id, gen_random_uuid());
  assert h.reimpresion_de = (select id from hojas where n = 'lab');
  -- El siguiente original sigue la cuenta.
  h := app.fn_emitir_formato(e, 'transfusion', '{"producto": "concentrado", "paquetes": 2}', null, gen_random_uuid());
  assert h.folio = 3, h::text;
  -- Lista de la ficha: tres originales, el de laboratorio con dos reimpresiones.
  d := app.fn_formatos_de_estancia(e);
  assert jsonb_array_length(d) = 3, d::text;
  assert (select (x ->> 'reimpresiones')::int from jsonb_array_elements(d) x where x ->> 'formato' = 'estudios') = 2;
  assert (select x ->> 'emitido_por' from jsonb_array_elements(d) x where x ->> 'formato' = 'servicios') = 'Res Formatos Uno';
  -- Lo que se precarga: paciente, tratante con matrícula, jefe, quien imprime.
  d := app.fn_datos_formato(e);
  assert d #>> '{paciente,nss}' = '9900390001' and d #>> '{estancia,cama}' = '301', d::text;
  assert d #>> '{quien,nombre}' = 'Res Formatos Uno' and d #>> '{quien,matricula}' = '99000412', d::text;
  assert d #>> '{jefe,nombre}' = 'Jefe Formatos A' and d #>> '{jefe,suplente}' = 'false', d::text;
end $$;
-- Un pendiente que no se pide con ese formato.
select pg_temp.debe_fallar(
  $q$select app.fn_emitir_formato((select id from est where u = 'A'), 'referencia', '{"especialidad": "X"}',
     (select (app.fn_crear_pendiente((select id from est where u = 'A'), 'curacion', null)).id),
     gen_random_uuid())$q$, 'curación no se pide con 4-30-8');
select pg_temp.debe_fallar(
  $q$select app.fn_emitir_formato((select id from est where u = 'A'), 'estudios', '{"rayos": {}, "folio": 9}',
     null, gen_random_uuid())$q$, 'llave ajena en el contenido');
select pg_temp.debe_fallar(
  $q$insert into public.formatos_emitidos (unidad_id, servicio_id, estancia_id, formato, folio, contenido,
       clave_idempotencia, emitido_por)
     values ('00000000-0000-0000-0000-0000000390a1', '00000000-0000-0000-0000-0000000390b1',
             (select id from est where u = 'A'), 'servicios', 99, '{}', gen_random_uuid(),
             '00000000-0000-0000-0000-0000000390e1')$q$, 'insert directo');
select pg_temp.debe_fallar($q$update public.formatos_emitidos set folio = 7$q$, 'update directo');
select pg_temp.debe_fallar($q$delete from public.formatos_emitidos$q$, 'sin delete');
-- El paciente de la otra unidad no existe para A.
select pg_temp.debe_fallar(
  $q$select app.fn_emitir_formato((select id from est where u = 'B'), 'servicios', '{"para": "X"}', null,
     gen_random_uuid())$q$, 'emite sobre un paciente de B');
select pg_temp.debe_fallar($q$select app.fn_datos_formato((select id from est where u = 'B'))$q$, 'lee datos de B');
do $$
begin
  assert (select count(*) from public.formatos_emitidos) = 5, 'A ve sus cinco filas';
end $$;
reset role;
-- Inmutable también para el dueño.
select pg_temp.debe_fallar($q$update public.formatos_emitidos set folio = 7$q$, 'dueño cambia una hoja');

-- ── 5. Unidad B: no ve hojas, catálogos ni logos de A; su folio empieza en 1 ───
select pg_temp.como('00000000-0000-0000-0000-0000000390d9');
set local role authenticated;
do $$
declare
  h public.formatos_emitidos;
  r jsonb;
begin
  assert not exists (select from public.formatos_emitidos), 'B no ve las hojas de A';
  assert not exists (select from storage.objects where bucket_id = 'identidad'), 'B no ve el logo de A';
  assert app.fn_formatos_de_estancia((select id from est where u = 'A')) = '[]', 'B no lista las de A';
  r := app.fn_identidad();
  assert r -> 'logo' = 'null' and r -> 'instituciones' = '[]' and r ->> 'ciudad' is null, 'identidad de B intacta: ' || r::text;
  r := app.fn_formatos_config();
  assert jsonb_array_length(r -> 'laboratorio') = 12, 'catálogo de B de fábrica: ' || r::text;
  h := app.fn_emitir_formato((select id from est where u = 'B'), 'servicios', '{"para": "Cardiología"}', null,
                             gen_random_uuid());
  assert h.folio = 1, 'folio propio de B: ' || h::text;
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_reimprimir_formato((select id from hojas where n = 'lab'), gen_random_uuid())$q$,
  'B reimprime una hoja de A');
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
  assert (select banderas #> '{formatos,laboratorio}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000390b2') is null, 'catálogo de B intacto';
end $$;

-- ── 6. El jefe de A quita su logo (el objeto se queda) ─────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000390f1');
set local role authenticated;
do $$
begin
  assert app.fn_quitar_logo('principal') -> 'logo' = 'null';
  assert (select count(*) from storage.objects where bucket_id = 'identidad') = 1, 'el objeto se queda';
end $$;
reset role;

-- ── 7. Sin sesión, nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
set local role authenticated;
select pg_temp.debe_fallar($q$select app.fn_identidad()$q$, 'sin sesión lee identidad');
select pg_temp.debe_fallar($q$select app.fn_formatos_config()$q$, 'sin sesión lee catálogo');
do $$
begin
  assert not exists (select from public.formatos_emitidos), 'sin sesión no ve hojas';
  assert not exists (select from storage.objects where bucket_id = 'identidad'), 'sin sesión no ve logos';
end $$;
reset role;

rollback;
