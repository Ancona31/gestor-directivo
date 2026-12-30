-- Pruebas de 1276–1278 (Material de osteosíntesis, etapa 4: subir el Excel del contrato y
-- cotejarlo). Dos unidades: A (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina).
-- Empresas, números de contrato, descripciones inventadas y precios: ficticios. Las claves son del
-- catálogo nacional público. Fechas relativas a hoy (h) del servicio.
-- 0. Privilegios y forma: RLS activo y forzado, sin escritura directa, auditadas, quién ejecuta.
-- 1. Quién: solo jefa y suplente vigente; nadie más (42501).
-- 2. Cotejo: cuadra, descripción de otra pieza («cobran una clave con otra descripción»), clave que
--    no está (error de dígito o no), medida distinta, precio fuera de lo esperado, grupo y clave
--    que ya trae otro proveedor, repetida; sugerencias; decisiones válidas e inválidas.
-- 3. Aplicar: nada sin decidir todo; todo o nada; grupos, claves y precios; «Pasarlo a este
--    proveedor»; rastro de renglones y decisiones (quién, qué decía cada lado); doble envío.
-- 4. Lecturas: la carga con sus sistemas, las cargas de la empresa y el acomodo recordado.
-- 5. Deshacer: todo vuelve a como estaba (también el otro proveedor); no se deshace si algo
--    cambió después.
-- 6. La vecina B: no ve ni toca nada de A; su clave de envío no choca con la de A.
-- 7. Nada se borra ni se escribe directo; auditoría.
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
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v = pg_exception_hint;
    return sqlstate || ':' || coalesce(v, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid, sesion uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', sesion), true)
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000001040' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1320-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(dias integer default 0) returns date
language sql security definer set search_path = pg_catalog, public as $$ select app.hoy_del_servicio(pg_temp.u('b1')) + dias $$;
create or replace function pg_temp.desc_de(cla text) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select descripcion_completa from public.claves_material_nacional where clave = cla
$$;
-- Foto de las tablas de contratos y cargas de un servicio, para ver que nada cambió.
create or replace function pg_temp.foto(servicio uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_grupos x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_claves x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.importaciones_contrato x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.importacion_renglones x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_discrepancias x where x.servicio_id = servicio)
$$;
create or replace function pg_temp.contrato(servicio uuid, num text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.contratos_material where servicio_id = servicio and numero = num
$$;
create or replace function pg_temp.version_contrato(id uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select version from public.contratos_material c where c.id = version_contrato.id
$$;
create or replace function pg_temp.fila(contrato uuid, cla text) returns public.contrato_claves
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.contrato_claves where contrato_id = contrato and clave = cla
$$;
create or replace function pg_temp.quien(cla text, fecha date) returns text
language sql as $$ select empresa from app.claves_contratadas_material(fecha) where clave = cla $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1); médico de base c5 (cuenta f5, suplente hoy);
--   médico de base c4 (cuenta f4, sin jefatura; su teléfono d4); residente c1 (teléfono d1);
--   proveedor c2 (teléfono d2); quirófano d6.
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
-- Sin los 141 sistemas de fábrica (1272): aquí se comprueban listas exactas de sistemas y juegos. Se
-- apaga el disparador, no «app.sin_siembra_material»: ese interruptor pide superusuario y en Supabase
-- la prueba corre como «postgres», que no lo es. Se deshace con el rollback.
alter table public.servicios disable trigger sembrar_sistemas_material;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 5) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Carlos Cinco', pg_temp.u('f5'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10400004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '10400005');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Pedro Proveedor');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  values (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'Traumasur Ficticia');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), pg_temp.h(), pg_temp.h(1));
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d6'), null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- El Excel de Traumasur, ya leído por la pantalla (lo que la jefatura confirmó).
create temp table excel on commit drop as
select jsonb_build_array(
  -- f8: cuadra (antes se pagaba 1,000).
  jsonb_build_object('fila', 8, 'clave_excel', '60 · 725 · 1642', 'clave', '060.725.1642', 'grupo', 'Grupo 1 · Placas', 'region', 'Antebrazo', 'descripcion', pg_temp.desc_de('060.725.1642'), 'precio', 1100, 'marca', 'Marca Ficticia'),
  -- f9: precio fuera de lo esperado (antes 50).
  jsonb_build_object('fila', 9, 'clave_excel', '60 · 899 · 305', 'clave', '060.899.0305', 'grupo', 'Grupo 1 · Placas', 'descripcion', pg_temp.desc_de('060.899.0305'), 'precio', 400),
  -- f10: la clave de un clavo de húmero con la descripción de una placa tercio de tubo.
  jsonb_build_object('fila', 10, 'clave_excel', '060.211.3037', 'clave', '060.211.3037', 'grupo', 'Grupo 1 · Placas', 'descripcion', pg_temp.desc_de('060.725.1741'), 'precio', 15000),
  -- f11: clave que no está; dos dígitos vecinos cambiados de 060.725.1873.
  jsonb_build_object('fila', 11, 'clave_excel', '060.725.1837', 'clave', '060.725.1837', 'grupo', 'Grupo 1 · Placas', 'descripcion', pg_temp.desc_de('060.725.1873'), 'precio', 900),
  -- f12: clave que no está y no se parece a nada de ortopedia.
  jsonb_build_object('fila', 12, 'clave_excel', '060.999.9999', 'clave', '060.999.9999', 'grupo', 'Grupo 1 · Placas', 'descripcion', 'Válvula de derivación ventricular de presión media', 'precio', 7000),
  -- f13: grupo que ya trae Implantes.
  jsonb_build_object('fila', 13, 'clave_excel', '060.211.1718', 'clave', '060.211.1718', 'grupo', 'GRUPO 6 · CLAVO CEFALOMEDULAR', 'descripcion', pg_temp.desc_de('060.211.1718'), 'precio', 9000),
  -- f14: clave que ya trae Implantes (en otro grupo).
  jsonb_build_object('fila', 14, 'clave_excel', '060.899.0370', 'clave', '060.899.0370', 'grupo', 'Grupo 2 · Tornillos y clavillos', 'descripcion', pg_temp.desc_de('060.899.0370'), 'precio', 60),
  -- f15 y f16: la misma clave con dos precios.
  jsonb_build_object('fila', 15, 'clave_excel', '060.046.1263', 'clave', '060.046.1263', 'grupo', 'Grupo 2 · Tornillos y clavillos', 'descripcion', pg_temp.desc_de('060.046.1263'), 'precio', 30, 'cantidad_maxima', 200),
  jsonb_build_object('fila', 16, 'clave_excel', '060.046.1263', 'clave', '060.046.1263', 'grupo', 'Grupo 2 · Tornillos y clavillos', 'descripcion', pg_temp.desc_de('060.046.1263'), 'precio', 35),
  -- f17 y f18: la misma clave con el mismo precio (se junta sola).
  jsonb_build_object('fila', 17, 'clave_excel', '060.722.0597', 'clave', '060.722.0597', 'grupo', 'Grupo 2 · Tornillos y clavillos', 'descripcion', pg_temp.desc_de('060.722.0597'), 'precio', 2500),
  jsonb_build_object('fila', 18, 'clave_excel', '060.722.0597', 'clave', '060.722.0597', 'grupo', 'Grupo 2 · Tornillos y clavillos', 'descripcion', pg_temp.desc_de('060.722.0597'), 'precio', 2500),
  -- f19: DCP 4.5 cobrada con la descripción de la DCP 3.5 (las medidas no coinciden).
  jsonb_build_object('fila', 19, 'clave_excel', '060.725.2988', 'clave', '060.725.2988', 'grupo', 'Grupo 1 · Placas', 'descripcion', pg_temp.desc_de('060.725.1642'), 'precio', 1300)
) as renglones;
grant select on excel to public;
create temp table decisiones on commit drop as
select jsonb_build_object(
  'r9', jsonb_build_object('decision', 'excepcion', 'nota', ' Así viene en el fallo '),
  'r10', jsonb_build_object('decision', 'otra_clave', 'clave', '0607251741'),
  'r11', jsonb_build_object('decision', 'otra_clave', 'clave', '060.725.1873'),
  'r12', jsonb_build_object('decision', 'fuera'),
  'g:grupo 6 clavo cefalomedular', jsonb_build_object('decision', 'pasar'),
  'k:060.899.0370', jsonb_build_object('decision', 'dejar'),
  'd16', jsonb_build_object('decision', 'fuera'),
  'r19', jsonb_build_object('decision', 'excepcion', 'nota', 'Se aclara con el proveedor')) as decisiones;
grant select on decisiones to public;
create temp table archivo on commit drop as
select jsonb_build_object('nombre', 'anexo-economico-prueba.xlsx', 'hoja', 'Anexo económico',
                          'fila_encabezado', 7,
                          'acomodo', jsonb_build_object('hoja', 'Anexo económico', 'fila', 7,
                                                        'clave', jsonb_build_array('E', 'F', 'G'),
                                                        'descripcion', 'H', 'grupo', 'D', 'precio', 'K')) as archivo;
grant select on archivo to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['public.importaciones_contrato', 'public.importacion_renglones',
                           'public.contrato_discrepancias'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', t, 'DELETE'), t;
    assert not has_table_privilege('anon', t, 'SELECT'), t;
    assert not has_table_privilege('service_role', t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert exists (select from pg_trigger where tgrelid = t::regclass and tgfoid = 'auditoria.registrar'::regproc), t;
    assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'unidad_id'), t;
    assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'servicio_id'), t;
  end loop;
  foreach f in array array['app.cotejo_excel_material(uuid, jsonb, jsonb)',
                           'app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb)',
                           'app.fn_deshacer_excel_material(uuid, integer)',
                           'app.carga_excel_material(uuid)', 'app.cargas_excel_material(uuid)',
                           'app.acomodo_excel_material(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f;
  end loop;
  foreach f in array array['app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)',
                           'app.elementos_cotejo_excel(public.contratos_material)',
                           'app.fichas_material(text)', 'app.un_digito_material(text, text)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- La idempotencia es única por servicio.
  assert (select pg_get_constraintdef(oid) from pg_constraint where conname = 'importaciones_contrato_idempotencia')
       = 'UNIQUE (servicio_id, idempotencia)';
  -- Comparar es determinista: misma regla para plural, acentos, coma decimal y ceros.
  assert app.fichas_material('Placas rectas, 3,50 mm; Tornillos de 100.0 mm. Incluye medidas intermedias')
       = array['100', '3.5', 'placa', 'recta', 'tornillo'];
  assert app.un_digito_material('060.725.1837', '060.725.1873') and app.un_digito_material('0607251643', '060.725.1642')
     and not app.un_digito_material('060.725.1642', '060.725.1642')
     and not app.un_digito_material('060.725.1600', '060.725.1642');
end $$;

-- ── 1. Quién ───────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
begin
  -- Ortomédica: contrato del año pasado con precios (referencia para «precio fuera de lo esperado»).
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-ANT-001', 'anio', extract(year from pg_temp.h(-465))::int,
                       'vigente_desde', pg_temp.h(-465), 'vigente_hasta', pg_temp.h(-101)),
    '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"]}]');
  perform app.fn_poner_precio_contrato((pg_temp.fila(r.contrato_id, '060.725.1642')).id, 1000,
                                       (pg_temp.fila(r.contrato_id, '060.725.1642')).version);
  perform app.fn_poner_precio_contrato((pg_temp.fila(r.contrato_id, '060.899.0305')).id, 50,
                                       (pg_temp.fila(r.contrato_id, '060.899.0305')).version);
  -- Implantes: contrato vigente con el grupo 6 y la clave 060.899.0370.
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-IMP-002', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(200)),
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]},
      {"nombre":"Grupo 7 · Tornillería","claves":["060.899.0370"]}]');
  -- Traumasur: contrato nuevo, sin grupos todavía (lo que se va a subir).
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Traumasur Ficticia"}',
    jsonb_build_object('numero', 'LP-TRA-003', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-10), 'vigente_hasta', pg_temp.h(300)), '[]');
end $$;
-- Nadie más: 42501.
do $$
declare
  d uuid;
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
begin
  foreach d in array array[pg_temp.u('d1'), pg_temp.u('d4'), pg_temp.u('d6'), pg_temp.u('d2')] loop
    perform pg_temp.como(d);
    assert pg_temp.error_de(format('select * from app.cotejo_excel_material(%L, (select renglones from excel), %L)', c, '{}')) = '42501', d::text;
    assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, 1, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones))', c)) = '42501', d::text;
    assert pg_temp.error_de(format('select app.acomodo_excel_material(%L)', gen_random_uuid())) = '42501', d::text;
    assert pg_temp.error_de(format('select * from app.cargas_excel_material(%L)', gen_random_uuid())) = '42501', d::text;
    assert (select count(*) from public.importaciones_contrato) = 0, d::text;
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
  assert pg_temp.error_de(format('select * from app.cotejo_excel_material(%L, (select renglones from excel), %L)', c, '{}')) = '42501', 'cuenta sin jefatura';
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select * from app.cotejo_excel_material(%L, (select renglones from excel), %L)', c, '{}')) = '42501', 'sin sesión';
end $$;

-- ── 2. Cotejo ──────────────────────────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
create temp table cotejo1 on commit drop as
  select * from app.cotejo_excel_material(pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003'), (select renglones from excel), '{}');
do $$
declare
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
  x record;
begin
  -- Validaciones: 22023 con mensaje llano.
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[]', '{}')$q$, c)) = '22023';
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":1,"grupo":"G1","precio":-1}]', '{}')$q$, c)) = '22023';
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":1,"grupo":"G1"},{"fila":1,"grupo":"G1"}]', '{}')$q$, c)) = '22023';
  assert pg_temp.mensaje_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":4,"grupo":"  "}]', '{}')$q$, c)) = 'Fila 4: falta el grupo del contrato';
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":"x","grupo":"G1"}]', '{}')$q$, c)) = '22023';
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":1,"grupo":"G1"}]', '[]')$q$, c)) = '22023';
  assert pg_temp.error_de(format($q$select * from app.cotejo_excel_material(%L, '[{"fila":1,"grupo":"G1"}]', '{}')$q$, gen_random_uuid())) = '42501';

  -- Cada renglón con su tipo.
  assert (select string_agg(id || '=' || tipo, ' ' order by fila, id) from cotejo1 where id like 'r%')
       = 'r8=cuadra r9=precio r10=otra r11=noesta r12=noesta r13=cuadra r14=cuadra r15=cuadra r16=cuadra r17=cuadra r18=cuadra r19=otra',
         (select string_agg(id || '=' || tipo || ':' || coalesce(parecido::text, '-'), ' ' order by fila) from cotejo1);
  -- «Cobran una clave con otra descripción»: la descripción es de la placa tercio de tubo.
  select * into x from cotejo1 where id = 'r10';
  assert x.sugerencia ->> 'clave' = '060.725.1741' and not (x.sugerencia ->> 'digito')::boolean, x::text;
  assert x.catalogo ->> 'clave' = '060.211.3037' and x.parecido < 0.75 and x.pendiente;
  -- Error de dígito.
  select * into x from cotejo1 where id = 'r11';
  assert x.sugerencia ->> 'clave' = '060.725.1873' and (x.sugerencia ->> 'digito')::boolean and x.catalogo is null, x::text;
  -- No está y no se parece a nada: sin sugerencia.
  assert (select sugerencia is null from cotejo1 where id = 'r12');
  -- Medidas distintas (3.5 en una clave de 4.5): se sugiere la de 3.5.
  assert (select sugerencia ->> 'clave' from cotejo1 where id = 'r19') = '060.725.1642';
  -- Precio: 8 veces lo de antes, con quién y cuándo.
  select * into x from cotejo1 where id = 'r9';
  assert (x.referencia ->> 'precio')::numeric = 50 and x.referencia ->> 'empresa' = 'Ortomédica Ficticia'
     and (x.referencia ->> 'anio')::int = extract(year from pg_temp.h(-465))::int, x::text;
  assert (select referencia ->> 'precio' from cotejo1 where id = 'r8')::numeric = 1000;
  -- Grupo que ya trae otro (sin acentos ni mayúsculas), y clave suelta de otro.
  select * into x from cotejo1 where id = 'g:grupo 6 clavo cefalomedular';
  assert x.tipo = 'grupo' and x.dueno ->> 'empresa' = 'Implantes Ficticios' and x.filas = 1
     and (x.dueno ->> 'desde_cambio')::date = pg_temp.h(-10) and x.pendiente, x::text;
  select * into x from cotejo1 where id = 'k:060.899.0370';
  assert x.tipo = 'clave' and x.dueno ->> 'grupo' = 'Grupo 7 · Tornillería' and x.fila = 14 and x.pendiente, x::text;
  assert not exists (select from cotejo1 where id = 'k:060.211.1718'), 'la clave del grupo con dueño va con su grupo';
  -- Repetida con otro precio (se pregunta) y con el mismo (se junta sola).
  select * into x from cotejo1 where id = 'd16';
  assert x.tipo = 'repetida' and x.filas = 15 and (x.referencia ->> 'precio')::numeric = 30 and x.pendiente, x::text;
  assert not exists (select from cotejo1 where id = 'd18');
  assert (select clave_final from cotejo1 where id = 'r18') = '060.722.0597';
  -- Lo que falta decidir.
  assert (select string_agg(id, ' ' order by id) from cotejo1 where pendiente)
       = 'd16 g:grupo 6 clavo cefalomedular k:060.899.0370 r10 r11 r12 r19 r9';
  -- El cotejo no escribe nada.
  assert (select count(*) from public.importaciones_contrato) = 0;
  assert (select count(*) from public.contrato_claves where contrato_id = c) = 0;
end $$;

-- Decisiones: las válidas cuentan; las que no corresponden se ignoran.
do $$
declare
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
  x record;
begin
  create temp table cotejo2 on commit drop as
    select * from app.cotejo_excel_material(c, (select renglones from excel),
      '{"r8":{"decision":"fuera"},"r9":{"decision":"homologar"},"r10":{"decision":"otra_clave","clave":"060.999.0000"},
        "r11":{"decision":"excepcion","nota":"x"},"r12":{"decision":"otra_clave","clave":"060.725.1642"},
        "r19":{"decision":"excepcion","nota":"  "},"g:grupo 6 clavo cefalomedular":{"decision":"dejar"},
        "k:060.899.0370":{"decision":"homologar"}}');
  assert (select decision is null and not fuera from cotejo2 where id = 'r8'), 'en lo que cuadra no se decide';
  assert (select decision is null from cotejo2 where id = 'r9'), 'en precio no se homologa';
  assert (select decision is null from cotejo2 where id = 'r10'), 'otra clave que no existe';
  assert (select decision is null from cotejo2 where id = 'r11'), 'una clave que no está no entra como excepción';
  assert (select decision is null from cotejo2 where id = 'r19'), 'excepción sin nota';
  assert (select decision ->> 'clave' from cotejo2 where id = 'r12') = '060.725.1642';
  -- r12 corregida a la clave de r8: ahora r12 es repetida de r8 con otro precio.
  select * into x from cotejo2 where id = 'd12';
  assert x.tipo = 'repetida' and x.filas = 8, (select string_agg(id, ' ') from cotejo2);
  -- «Dejarlo donde está»: sus renglones quedan fuera y ya no piden nada.
  assert (select fuera and not pendiente from cotejo2 where id = 'r13');
  assert (select decision is null and pendiente from cotejo2 where id = 'k:060.899.0370');
  drop table cotejo2;
end $$;

-- ── 3. Aplicar ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
  imp uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-IMP-002');
  r record;
  r2 record;
  clave_envio uuid := '00000000-0000-0000-0000-00000010e001';
begin
  -- Sin decidir todo: nada.
  assert pg_temp.pista_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), %L)',
      c, pg_temp.version_contrato(c), '{"r9":{"decision":"fuera"}}')) = '22023:faltan_decisiones';
  assert pg_temp.mensaje_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), %L)',
      c, pg_temp.version_contrato(c), '{}')) = 'Faltan 8 diferencias por decidir';
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, null, (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones))',
      c, pg_temp.version_contrato(c))) = '22023', 'sin clave de envío';
  assert pg_temp.error_de(format($q$select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), '{"nombre":"x.xlsx"}', (select renglones from excel), (select decisiones from decisiones))$q$,
      c, pg_temp.version_contrato(c))) = '22023', 'archivo sin hoja ni acomodo';
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones))',
      c, pg_temp.version_contrato(c) + 3)) = 'PT409', 'versión vieja';
  assert (select count(*) from public.importaciones_contrato) = 0 and (select count(*) from public.contrato_claves where contrato_id = c) = 0;

  -- Todo decidido: se aplica.
  select * into r from app.fn_aplicar_excel_material(c, pg_temp.version_contrato(c), clave_envio,
    (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones));
  assert r.importacion_id is not null and not r.repetido and r.contrato_version = pg_temp.version_contrato(c), r::text;
  -- Grupos y claves con su precio (y lo opcional).
  assert (select string_agg(g.nombre, ' | ' order by g.orden) from public.contrato_grupos g where g.contrato_id = c and g.activo)
       = 'Grupo 1 · Placas | GRUPO 6 · CLAVO CEFALOMEDULAR | Grupo 2 · Tornillos y clavillos';
  assert (select string_agg(k.clave || '=' || k.precio_unitario, ' ' order by k.clave) from public.contrato_claves k where k.contrato_id = c and k.activo)
       = '060.046.1263=30.00 060.211.1718=9000.00 060.722.0597=2500.00 060.725.1642=1100.00 060.725.1741=15000.00 060.725.1873=900.00 060.725.2988=1300.00 060.899.0305=400.00';
  assert (pg_temp.fila(c, '060.046.1263')).cantidad_maxima = 200 and (pg_temp.fila(c, '060.725.1642')).marca = 'Marca Ficticia';
  -- «Pasarlo a este proveedor»: Implantes deja el grupo 6 desde el inicio de este contrato.
  assert pg_temp.quien('060.211.1718', pg_temp.h()) = 'Traumasur Ficticia';
  assert pg_temp.quien('060.211.1718', pg_temp.h(-50)) = 'Implantes Ficticios';
  -- «Dejarla donde está»: 060.899.0370 sigue con Implantes.
  assert pg_temp.quien('060.899.0370', pg_temp.h()) = 'Implantes Ficticios';
  -- La carga y su rastro.
  select * into r2 from public.importaciones_contrato where id = r.importacion_id;
  assert r2.renglones = 12 and r2.claves = 8 and r2.grupos = 3 and r2.fuera = 3 and r2.discrepancias = 8
     and r2.estado = 'aplicada' and r2.archivo = 'anexo-economico-prueba.xlsx' and r2.hoja = 'Anexo económico'
     and r2.creado_por = pg_temp.u('e1'), r2::text;
  assert (select string_agg(fila || ':' || resultado || ':' || coalesce(clave_aplicada, '-'), ' ' order by fila)
            from public.importacion_renglones where importacion_id = r.importacion_id)
       = '8:aplicada:060.725.1642 9:aplicada:060.899.0305 10:aplicada:060.725.1741 11:aplicada:060.725.1873 12:fuera:- 13:aplicada:060.211.1718 14:fuera:- 15:aplicada:060.046.1263 16:fuera:- 17:aplicada:060.722.0597 18:aplicada:060.722.0597 19:aplicada:060.725.2988';
  assert (select clave_excel from public.importacion_renglones where importacion_id = r.importacion_id and fila = 8) = '60 · 725 · 1642';
  assert (select count(*) from public.importacion_renglones where importacion_id = r.importacion_id and contrato_clave_id is not null) = 9;
  -- Cada decisión: qué decía el contrato, qué decía el catálogo, quién y cuándo.
  select * into r2 from public.contrato_discrepancias where importacion_id = r.importacion_id and fila = 10;
  assert r2.tipo = 'otra' and r2.decision = 'otra_clave' and r2.clave = '060.211.3037' and r2.clave_corregida = '060.725.1741'
     and r2.descripcion_contrato = pg_temp.desc_de('060.725.1741')
     and r2.descripcion_catalogo = (select descripcion from public.claves_material_nacional where clave = '060.211.3037')
     and r2.precio_contrato = 15000 and r2.decidido_por = pg_temp.u('e1') and r2.decidido_en is not null, r2::text;
  assert (select nota from public.contrato_discrepancias where importacion_id = r.importacion_id and fila = 9) = 'Así viene en el fallo';
  assert (select precio_referencia = 50 and referencia like '% · Ortomédica Ficticia'
            from public.contrato_discrepancias where importacion_id = r.importacion_id and tipo = 'precio');
  assert (select decision = 'pasar' and referencia = format('Implantes Ficticios · contrato LP-IMP-002 (%s)', extract(year from pg_temp.h())::int)
            from public.contrato_discrepancias where importacion_id = r.importacion_id and tipo = 'grupo');
  assert (select string_agg(tipo || ':' || decision, ' ' order by tipo, fila) from public.contrato_discrepancias where importacion_id = r.importacion_id)
       = 'clave:dejar grupo:pasar noesta:otra_clave noesta:fuera otra:otra_clave otra:excepcion precio:excepcion repetida:fuera';

  -- Doble envío: la misma clave devuelve la misma carga, sin aplicar otra vez (aunque la versión ya cambió).
  select * into r2 from app.fn_aplicar_excel_material(c, 1, clave_envio, (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones));
  assert r2.importacion_id = r.importacion_id and r2.repetido, r2::text;
  assert (select count(*) from public.importaciones_contrato) = 1;
  assert (select count(*) from public.contrato_discrepancias) = 8;
  -- La misma clave de envío en otro contrato: no.
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, %L, (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones))',
      imp, pg_temp.version_contrato(imp), clave_envio)) = '22023';
end $$;

-- ── 4. Lecturas ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
  emp uuid := (select empresa_id from public.contratos_material where id = pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003'));
  s uuid;
  r record;
begin
  -- Un sistema que usa una clave de la carga y otra que nadie trae.
  s := app.fn_guardar_sistema_material(null, 'Diáfisis de radio de prueba', 'antebrazo', null,
    '[{"tipo":"pieza","clave":"060.725.1642"},{"tipo":"pieza","clave":"060.899.0446"}]', '{}', 0);
  perform app.fn_guardar_sistema_material(null, 'Sin claves de la carga', 'mano', null,
    '[{"tipo":"pieza","clave":"060.899.0446"}]', '{}', 0);
  select * into r from app.carga_excel_material((select id from public.importaciones_contrato where contrato_id = c));
  assert r.claves = 8 and r.grupos = 3 and r.fuera = 3 and r.discrepancias = 8 and r.estado = 'aplicada'
     and r.quien = 'Jefa Ortopedia A' and r.empresa_id = emp, r::text;
  assert r.sistemas = jsonb_build_array(jsonb_build_object('id', s, 'nombre', 'Diáfisis de radio de prueba',
                                                           'origen', 'propio', 'sin_contrato', 1)), r.sistemas::text;
  -- Las cargas de la empresa con sus discrepancias resueltas.
  select * into r from app.cargas_excel_material(emp);
  assert r.contrato_id = c and jsonb_array_length(r.decisiones) = 8 and r.quien = 'Jefa Ortopedia A', r::text;
  assert (select x ->> 'nombre_corregida' from jsonb_array_elements(r.decisiones) x where (x ->> 'fila')::int = 10)
       = (select nombre_corto from public.claves_material_nacional where clave = '060.725.1741');
  assert (select count(*) from app.cargas_excel_material(gen_random_uuid())) = 0;
  -- El acomodo se recuerda por empresa.
  assert app.acomodo_excel_material(emp) ->> 'descripcion' = 'H';
  assert app.acomodo_excel_material(gen_random_uuid()) is null;
end $$;

-- ── 5. Deshacer ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003');
  i public.importaciones_contrato;
  v integer;
  r record;
begin
  select * into i from public.importaciones_contrato where contrato_id = c;
  assert pg_temp.error_de(format('select app.fn_deshacer_excel_material(%L, 99)', i.id)) = 'PT409';
  assert pg_temp.error_de(format('select app.fn_deshacer_excel_material(%L, 1)', gen_random_uuid())) = '42501';
  v := app.fn_deshacer_excel_material(i.id, i.version);
  assert v = pg_temp.version_contrato(c);
  -- Todo como antes: Traumasur sin nada, Implantes con su grupo 6 entero.
  assert not exists (select from public.contrato_claves where contrato_id = c and activo);
  assert not exists (select from public.contrato_grupos where contrato_id = c and activo);
  assert (select count(*) from public.contrato_claves where contrato_id = c) = 8, 'nada se borra';
  assert pg_temp.quien('060.211.1718', pg_temp.h()) = 'Implantes Ficticios';
  assert (select pasa_en is null from public.contrato_grupos where nombre = 'Grupo 6 · Clavo cefalomedular');
  assert (select estado = 'deshecha' and deshecha_por = pg_temp.u('e1') from public.importaciones_contrato where id = i.id);
  -- El rastro se queda.
  assert (select count(*) from public.contrato_discrepancias where importacion_id = i.id) = 8;
  assert (select count(*) from app.cargas_excel_material(i.empresa_id) where estado = 'deshecha') = 1;
  assert app.acomodo_excel_material(i.empresa_id) is null, 'el acomodo es de las cargas aplicadas';
  -- Otra vez: no hace nada.
  assert app.fn_deshacer_excel_material(i.id, i.version + 1) = v;

  -- Volver a aplicar (clave nueva) reactiva las mismas filas con sus precios.
  select * into r from app.fn_aplicar_excel_material(c, v, gen_random_uuid(),
    (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones));
  assert (select count(*) from public.contrato_claves where contrato_id = c and activo) = 8;
  assert (select count(*) from public.contrato_claves where contrato_id = c) = 8, 'mismas filas';
  assert pg_temp.quien('060.211.1718', pg_temp.h()) = 'Traumasur Ficticia';
  -- Si algo cambió después (un precio a mano), ya no se deshace de un golpe.
  perform app.fn_poner_precio_contrato((pg_temp.fila(c, '060.725.1642')).id, 1150, (pg_temp.fila(c, '060.725.1642')).version);
  select * into i from public.importaciones_contrato where id = r.importacion_id;
  assert pg_temp.pista_de(format('select app.fn_deshacer_excel_material(%L, %s)', i.id, i.version)) = 'PT409:conflicto_version';
  assert (select estado from public.importaciones_contrato where id = i.id) = 'aplicada';
end $$;

-- El suplente vigente también sube y coteja.
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert (select count(*) from app.cotejo_excel_material(pg_temp.contrato(pg_temp.u('b1'), 'LP-IMP-002'), (select renglones from excel), '{}')) > 0;
end $$;

-- Proveedor, médico, residente, quirófano: cero filas.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select count(*) from public.importaciones_contrato) = 0;
  assert (select count(*) from public.importacion_renglones) = 0;
  assert (select count(*) from public.contrato_discrepancias) = 0;
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert (select count(*) from public.contrato_discrepancias) = 0; assert (select count(*) from public.importaciones_contrato) = 0; end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$ begin assert (select count(*) from public.importacion_renglones) = 0; end $$;

-- ── 6. La vecina B ─────────────────────────────────────────────────────────────────────────────
reset role;
create temp table ids on commit drop as
  select pg_temp.contrato(pg_temp.u('b1'), 'LP-TRA-003') as c,
         (select id from public.importaciones_contrato where estado = 'aplicada' limit 1) as imp,
         (select empresa_id from public.contratos_material where numero = 'LP-TRA-003') as emp,
         (select idempotencia from public.importaciones_contrato where estado = 'aplicada' limit 1) as envio;
grant select on ids to public;
create temp table foto_a on commit drop as select pg_temp.foto(pg_temp.u('b1')) as foto;
grant select on foto_a to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  r record;
begin
  assert (select count(*) from public.importaciones_contrato) = 0;
  assert (select count(*) from public.importacion_renglones) = 0 and (select count(*) from public.contrato_discrepancias) = 0;
  assert (select count(*) from app.cargas_excel_material((select emp from ids))) = 0;
  assert not exists (select from app.carga_excel_material((select imp from ids)));
  assert app.acomodo_excel_material((select emp from ids)) is null;
  -- Ids de A: 42501, no se toca nada.
  assert pg_temp.error_de(format('select * from app.cotejo_excel_material(%L, (select renglones from excel), %L)', (select c from ids), '{}')) = '42501';
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, 1, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), (select decisiones from decisiones))', (select c from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_deshacer_excel_material(%L, 1)', (select imp from ids))) = '42501';
  -- En B, su propio contrato, con la misma clave de envío que usó A: no choca.
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre":"Traumasur Ficticia"}',
    jsonb_build_object('numero', 'LP-TRA-003', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-10), 'vigente_hasta', pg_temp.h(300)), '[]');
  -- En B no hay otro proveedor ni precio de antes: solo las diferencias contra el catálogo.
  assert (select string_agg(id, ' ' order by id) from app.cotejo_excel_material(r.contrato_id, (select renglones from excel), '{}') where pendiente)
       = 'd16 r10 r11 r12 r19';
  select * into r from app.fn_aplicar_excel_material(r.contrato_id, 1, (select envio from ids), (select archivo from archivo), (select renglones from excel),
    '{"r10":{"decision":"homologar"},"r11":{"decision":"fuera"},"r12":{"decision":"fuera"},"r19":{"decision":"fuera"},"d16":{"decision":"fuera"}}');
  assert not r.repetido;
  assert (select unidad_id from public.importaciones_contrato where id = r.importacion_id) = pg_temp.u('a2');
  assert (select count(*) from app.claves_contratadas_material()) = 7;
end $$;
reset role;
do $$
begin
  assert (select foto from foto_a) = pg_temp.foto(pg_temp.u('b1')), 'B no tocó nada de A';
  -- Llaves compuestas: un renglón de B no cuelga de una carga de A.
  assert pg_temp.error_de(format($q$insert into public.importacion_renglones (unidad_id, servicio_id, importacion_id, fila, clave_excel, grupo, cotejo, resultado, creado_por, actualizado_por)
      values (%L, %L, %L, 1, '', 'G', 'cuadra', 'fuera', %L, %L)$q$,
      pg_temp.u('a2'), pg_temp.u('b2'), (select imp from ids), pg_temp.u('e2'), pg_temp.u('e2'))) = '23503';
end $$;

-- ── 7. Nada se borra ni se escribe directo ─────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de('delete from public.importaciones_contrato') = '42501';
  assert pg_temp.error_de('delete from public.importacion_renglones') = '42501';
  assert pg_temp.error_de('delete from public.contrato_discrepancias') = '42501';
  assert pg_temp.error_de($q$update public.importaciones_contrato set estado = 'deshecha'$q$) = '42501';
  assert pg_temp.error_de($q$update public.contrato_discrepancias set nota = 'x'$q$) = '42501';
end $$;
reset role;
do $$
begin
  assert (select foto from foto_a) = pg_temp.foto(pg_temp.u('b1')), 'nada cambió';
  assert exists (select from auditoria.cambios where tabla = 'public.importaciones_contrato' and servicio_id = pg_temp.u('b1') and operacion = 'U');
  assert exists (select from auditoria.cambios where tabla = 'public.contrato_discrepancias' and servicio_id = pg_temp.u('b1') and operacion = 'I');
end $$;

rollback;
