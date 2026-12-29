-- Pruebas de 1268–1269 (Material de osteosíntesis, etapa 2: proveedores y contratos a mano). Dos
-- unidades: A (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina). Empresas, números de
-- contrato y precios inventados. Las fechas van relativas a hoy (h) del servicio.
-- 0. Privilegios y forma: RLS activo y forzado, sin escritura directa, auditadas, quién ejecuta
--    cada función, la exclusión en la base (23P01).
-- 1. Quién lee: solo jefa y suplente vigente (hay precios). Médico de base, residente, quirófano,
--    proveedor, colegiada, kiosko, una cuenta sin jefatura y sin sesión: 0 filas y 42501.
-- 2. Alta en un paso (proveedor → contrato → grupos), validaciones, lecturas y su forma.
-- 3. Exclusividad: grupo o clave de otro proveedor → 22023 (exclusividad); «Pasarlo a este
--    proveedor» lo corta desde el inicio del contrato nuevo; quién trae cada clave en cada fecha.
-- 4. Precios, mover, quitar grupo, editar proveedor y contrato (choque de vigencia), extensiones,
--    versiones (PT409).
-- 5. Extensión: un contrato vencido sin contrato nuevo sigue solo; cede la clave a quien la tome.
-- 6. Reparto de un sistema entre proveedores; personas con acceso (solo lectura).
-- 7. La vecina B: no ve ni toca nada de A; lo suyo no choca con A.
-- 8. Nada se borra ni se escribe directo; auditoría.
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
language sql as $$ select ('00000000-0000-0000-0000-0000001025' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1305-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(dias integer default 0) returns date
language sql security definer set search_path = pg_catalog, public as $$ select app.hoy_del_servicio(pg_temp.u('b1')) + dias $$;
-- Foto de las cinco tablas de un servicio, para ver que nada cambió.
create or replace function pg_temp.foto(servicio uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.empresas_proveedoras x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contratos_material x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_extensiones x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_grupos x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.contrato_claves x where x.servicio_id = servicio)
$$;
create or replace function pg_temp.contrato(servicio uuid, num text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.contratos_material where servicio_id = servicio and numero = num
$$;
create or replace function pg_temp.version_contrato(id uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select version from public.contratos_material c where c.id = version_contrato.id
$$;
create or replace function pg_temp.grupo(contrato uuid, nom text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.contrato_grupos where contrato_id = contrato and nombre = nom
$$;
create or replace function pg_temp.fila(contrato uuid, cla text) returns public.contrato_claves
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.contrato_claves where contrato_id = contrato and clave = cla
$$;
create or replace function pg_temp.quien(cla text, fecha date) returns text
language sql as $$ select empresa || case when en_extension then ' (extensión)' else '' end
                     from app.claves_contratadas_material(fecha) where clave = cla $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1); médico de base c5 (cuenta f5, suplente hoy);
--   médico de base c4 (cuenta f4, sin jefatura; su teléfono d4); residente c1 (teléfono d1);
--   proveedor c2 (teléfono d2); colegiada c7 (teléfono d7); quirófano d6; kiosko d8. Médico de
--   base c3 con suplencia vencida (cuenta f3).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2); residente c8 (teléfono d9).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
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
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Tere Tres', pg_temp.u('f3')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Carlos Cinco', pg_temp.u('f5'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), '10250003'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10250004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '10250005');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Beto Ocho'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Pedro Proveedor'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Marta Colegiada');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c8'));
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'Osteosíntesis Ficticia del Norte');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b1'));
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), pg_temp.h(), pg_temp.h(1)),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c3'), pg_temp.h(-10), pg_temp.h(-3));
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c7'), 'pin', pg_temp.eq('c7'), 'Tel c7', null), pg_temp.u('d7'), true, pg_temp.eq('c7'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('c8'), 'Tel c8', null), pg_temp.u('d9'), true, pg_temp.eq('c8'))).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d6'), null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'kiosko'), pg_temp.u('d8'), null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['public.empresas_proveedoras', 'public.contratos_material',
                           'public.contrato_extensiones', 'public.contrato_grupos',
                           'public.contrato_claves'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', t, 'DELETE'), t;
    assert not has_table_privilege('authenticated', t, 'TRUNCATE'), t;
    assert not has_table_privilege('anon', t, 'SELECT'), t;
    assert not has_table_privilege('service_role', t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert exists (select from pg_trigger where tgrelid = t::regclass and tgfoid = 'auditoria.registrar'::regproc), t;
    -- Unidad y servicio obligatorios, con llave compuesta a servicios.
    assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'unidad_id'), t;
    assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'servicio_id'), t;
  end loop;
  foreach f in array array['app.empresas_proveedoras()', 'app.empresa_proveedora(uuid)',
                           'app.grupo_contrato_material(uuid)',
                           'app.grupos_material_disponibles(date, date, uuid)',
                           'app.claves_contratadas_material(date)', 'app.reparto_sistemas_material(date)',
                           'app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb, uuid)',
                           'app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer, jsonb, uuid)',
                           'app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer, jsonb, uuid)',
                           'app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid)',
                           'app.fn_quitar_grupo_contrato(uuid, integer, jsonb, uuid)',
                           'app.fn_mover_clave_contrato(uuid, uuid, integer, jsonb, uuid)',
                           'app.fn_poner_precio_contrato(uuid, numeric, integer, jsonb, uuid)',
                           'app.fn_anotar_extension_contrato(uuid, date, numeric, text, uuid)',
                           'app.fn_anular_extension_contrato(uuid, integer)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f;
  end loop;
  foreach f in array array['app.contratos_de_claves_en(uuid, date)', 'app.recalcular_vigencias_contrato(uuid)',
                           'app.poner_grupos_contrato_material(public.personal, uuid, jsonb)',
                           'app.choques_contrato_material(uuid, uuid, uuid, date, date, text[], text[])'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- Contrato para la etapa 4 y Quirófano: columnas en orden.
  assert (select proargnames from pg_proc where oid = 'app.claves_contratadas_material(date)'::regprocedure)
       = array['p_fecha', 'clave', 'contrato_clave_id', 'contrato_id', 'numero', 'anio', 'empresa_id',
               'empresa', 'en_extension', 'precio_unitario'];
end $$;

-- ── 1. Quién lee ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert (select count(*) from app.empresas_proveedoras()) = 0;
  assert (select count(*) from app.claves_contratadas_material()) = 0;
  assert (select count(*) from app.grupos_material_disponibles()) = 0;
end $$;
-- Nadie más: 0 filas y 42501 (ni el médico de base, ni el residente, ni quirófano: hay precios).
do $$
declare
  d uuid;
begin
  foreach d in array array[pg_temp.u('d1'), pg_temp.u('d4'), pg_temp.u('d6'), pg_temp.u('d2'),
                           pg_temp.u('d7'), pg_temp.u('d8')] loop
    perform pg_temp.como(d);
    assert pg_temp.error_de('select * from app.empresas_proveedoras()') = '42501', d::text;
    assert pg_temp.error_de('select * from app.claves_contratadas_material()') = '42501', d::text;
    assert pg_temp.error_de('select * from app.reparto_sistemas_material()') = '42501', d::text;
    assert pg_temp.error_de('select * from app.grupos_material_disponibles()') = '42501', d::text;
    assert pg_temp.error_de($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"X"}', '{}', '[]')$q$) = '42501', d::text;
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
  assert pg_temp.error_de('select * from app.empresas_proveedoras()') = '42501', 'cuenta sin jefatura';
  perform pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
  assert pg_temp.error_de('select * from app.empresas_proveedoras()') = '42501', 'suplencia vencida';
  perform pg_temp.como(null);
  assert pg_temp.error_de('select * from app.empresas_proveedoras()') = '42501', 'sin sesión';
end $$;

-- ── 2. Alta en un paso, validaciones y lecturas ────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
  c jsonb;
  g record;
  contrato jsonb := jsonb_build_object('numero', ' LP-OST-PRUEBA-001 ', 'anio', extract(year from pg_temp.h())::int,
                                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(100),
                                       'partida', 'Partida 1', 'monto_minimo', 100000, 'monto_maximo', 900000);
  grupos jsonb := '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642","0608990305","060.899.0370"]},
                    {"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]';
begin
  -- Validaciones: nada se crea con datos malos (todo o nada).
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":" X "}', %L, '[]')$q$, contrato)) = '22023', 'nombre corto';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia","correo":"no-es-correo"}', %L, '[]')$q$, contrato)) = '22023', 'correo';
  assert pg_temp.mensaje_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[]')$q$,
      contrato || jsonb_build_object('vigente_desde', pg_temp.h(10), 'vigente_hasta', pg_temp.h(1))))
       = 'La vigencia termina antes de empezar';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[]')$q$,
      contrato || '{"numero": "  "}')) = '22023', 'sin número';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[]')$q$,
      contrato || '{"monto_minimo": 5, "monto_maximo": 1}')) = '22023', 'mínimo > máximo';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[]')$q$,
      contrato || '{"vigente_desde": "no es fecha"}')) = '22023', 'fecha inválida';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[{"nombre":"G","claves":[]}]')$q$, contrato)) = '22023', 'grupo sin nombre';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[{"nombre":"Grupo 1","claves":["060.999.9999"]}]')$q$, contrato)) = '22023', 'clave inexistente';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}', %L, '[{"nombre":"Grupo 1","claves":["060.725.1642","0607251642"]}]')$q$, contrato)) = '22023', 'clave repetida';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(%L, null, %L, '[]')$q$, gen_random_uuid(), contrato)) = '42501', 'empresa ajena';
  assert (select count(*) from public.empresas_proveedoras) = 0, 'nada se creó';

  -- El embudo completo.
  select * into r from app.fn_agregar_contrato_material(null,
    '{"nombre":"  Ortomédica   Ficticia ","contacto":"Rosa Prueba","telefono":"999 000 0001","correo":"pedidos@ortomedica.example"}',
    contrato, grupos);
  assert r.empresa_id is not null and r.contrato_id is not null;
  assert (select creado_por from public.contratos_material where id = r.contrato_id) = pg_temp.u('e1');

  select * into r from app.empresas_proveedoras();
  assert r.nombre = 'Ortomédica Ficticia' and r.contratos = 1 and r.numero = 'LP-OST-PRUEBA-001'
     and r.estado = 'vigente' and r.extension_desde is null and r.grupos = 2 and r.claves = 4, r::text;

  select * into r from app.empresa_proveedora((select id from app.empresas_proveedoras()));
  assert r.correo = 'pedidos@ortomedica.example' and r.personas = '[]', r::text;
  c := r.contratos -> 0;
  assert c ->> 'partida' = 'Partida 1' and (c ->> 'monto_maximo')::numeric = 900000
     and (c ->> 'vigente_desde')::date = pg_temp.h(-100) and c ->> 'estado' = 'vigente'
     and jsonb_array_length(c -> 'grupos') = 2 and c -> 'extensiones' = '[]', c::text;
  assert (c -> 'grupos' -> 0 ->> 'nombre') = 'Grupo 3 · Placas y tornillos para pequeños fragmentos'
     and (c -> 'grupos' -> 0 ->> 'claves')::int = 3 and (c -> 'grupos' -> 0 ->> 'sin_precio')::int = 3;

  select * into g from app.grupo_contrato_material((c -> 'grupos' -> 0 ->> 'id')::uuid);
  assert g.empresa = 'Ortomédica Ficticia' and g.contrato_numero = 'LP-OST-PRUEBA-001'
     and jsonb_array_length(g.claves) = 3 and jsonb_array_length(g.otros_grupos) = 1, g::text;
  assert (select array_agg(x ->> 'clave' order by o) from jsonb_array_elements(g.claves) with ordinality y (x, o))
       = array['060.725.1642', '060.899.0305', '060.899.0370'];
  assert (g.claves -> 0 ->> 'precio_unitario') is null and (g.claves -> 0 ->> 'nombre_corto') <> '';

  -- Repetidos: nombre de proveedor (sin acentos ni mayúsculas) y número de contrato.
  assert pg_temp.mensaje_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"ORTOMEDICA ficticia"}', %L, '[]')$q$,
      contrato || '{"numero":"otro"}')) = 'Ya hay un proveedor con ese nombre: «Ortomédica Ficticia»';
  assert pg_temp.mensaje_de(format($q$select * from app.fn_agregar_contrato_material(%L, null, %L, '[]')$q$,
      r.id, contrato || '{"numero":"lp ost prueba 001"}')) = 'Ya hay un contrato con ese número: LP-OST-PRUEBA-001';

  -- Quién trae cada clave hoy, con su precio (todavía sin precio).
  assert (select count(*) from app.claves_contratadas_material()) = 4;
  assert pg_temp.quien('060.725.1642', pg_temp.h()) = 'Ortomédica Ficticia';
  assert pg_temp.quien('060.725.1642', pg_temp.h(-101)) is null, 'antes del contrato';
end $$;

-- ── 3. Exclusividad ────────────────────────────────────────────────────────────────────────────
do $$
declare
  r record;
  v_ip uuid;
  contrato jsonb := jsonb_build_object('numero', 'LP-OST-PRUEBA-002', 'anio', extract(year from pg_temp.h())::int,
                                       'vigente_desde', pg_temp.h(-10), 'vigente_hasta', pg_temp.h(200));
  a uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-001');
begin
  -- Mismo grupo (por nombre, sin acentos) en fechas que se traslapan: se detiene y pregunta.
  assert pg_temp.pista_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}', %L,
      '[{"nombre":"grupo 3 · placas y tornillos para pequenos fragmentos","claves":[]}]')$q$, contrato)) = '22023:exclusividad';
  assert pg_temp.mensaje_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}', %L,
      '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":[]}]')$q$, contrato))
       like 'Ese grupo ya lo trae Ortomédica Ficticia (contrato LP-OST-PRUEBA-001)%';
  -- Una clave suelta en otro grupo, también.
  assert pg_temp.mensaje_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}', %L,
      '[{"nombre":"Grupo 9 · Tornillería","claves":["060.899.0370"]}]')$q$, contrato))
       like 'La clave 060.899.0370 (%) ya la trae Ortomédica Ficticia (contrato LP-OST-PRUEBA-001) en esas fechas%';
  assert not exists (select from app.empresas_proveedoras() where nombre = 'Implantes Ficticios'), 'nada se creó';

  -- El grupo disponible dice quién lo trae y desde cuándo pasaría.
  select * into r from app.grupos_material_disponibles(pg_temp.h(-10), pg_temp.h(200))
   where nombre like 'Grupo 3%';
  assert jsonb_array_length(r.claves) = 3 and not r.en_contrato and r.de_empresa = 'Ortomédica Ficticia', r::text;
  assert (select count(*) from jsonb_array_elements(r.duenos) x where x ->> 'tipo' = 'grupo') = 1
     and (select count(*) from jsonb_array_elements(r.duenos) x where x ->> 'tipo' = 'clave') = 3, r.duenos::text;
  assert (r.duenos -> 0 ->> 'desde_cambio')::date = pg_temp.h(-10) and r.duenos -> 0 ->> 'empresa' = 'Ortomédica Ficticia';
  -- Fuera de sus fechas, libre.
  assert (select duenos from app.grupos_material_disponibles(pg_temp.h(101), pg_temp.h(300)) where nombre like 'Grupo 3%') = '[]';

  -- «Pasarlo a este proveedor»: el grupo entero y sus claves, desde el inicio del contrato nuevo.
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}', contrato,
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642","060.899.0305","060.899.0370","060.725.1741"],"pasar":true}]');
  v_ip := r.contrato_id;
  assert (select pasa_en from public.contrato_grupos where id = pg_temp.grupo(a, 'Grupo 3 · Placas y tornillos para pequeños fragmentos')) = pg_temp.h(-10);
  assert (pg_temp.fila(a, '060.725.1642')).vigente_hasta = pg_temp.h(-10);
  assert (pg_temp.fila(a, '060.211.1718')).vigente_hasta = pg_temp.h(101), 'lo demás no se toca';
  assert pg_temp.quien('060.725.1642', pg_temp.h()) = 'Implantes Ficticios';
  assert pg_temp.quien('060.725.1642', pg_temp.h(-50)) = 'Ortomédica Ficticia', 'antes del cambio, el de antes';
  assert pg_temp.quien('060.725.1741', pg_temp.h(-50)) is null;
  assert pg_temp.version_contrato(a) = 2, 'el contrato de antes cambió de versión';
  -- La ficha de antes lo dice; la lista cuenta lo que trae hoy.
  assert (select grupos = 1 and claves = 1 from app.empresas_proveedoras() where nombre = 'Ortomédica Ficticia');
  assert (select grupos = 1 and claves = 4 from app.empresas_proveedoras() where nombre = 'Implantes Ficticios');
  assert (select (x ->> 'pasa_en')::date from app.empresa_proveedora((select id from app.empresas_proveedoras() where nombre = 'Ortomédica Ficticia')) e,
                 jsonb_array_elements(e.contratos -> 0 -> 'grupos') x where x ->> 'nombre' like 'Grupo 3%') = pg_temp.h(-10);

  -- Si el contrato nuevo empieza el mismo día o antes, el de antes lo pierde entero (activo false).
  perform app.fn_agregar_grupos_contrato(v_ip,
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"],"pasar":true}]', 1);
  assert pg_temp.quien('060.211.1718', pg_temp.h()) = 'Implantes Ficticios';
  assert pg_temp.quien('060.211.1718', pg_temp.h(-50)) = 'Ortomédica Ficticia';
  -- La base es el respaldo: dos filas activas traslapadas → 23P01.
  reset role;
  assert pg_temp.error_de(format($q$update public.contrato_grupos set pasa_en = null where id = %L$q$,
      pg_temp.grupo(a, 'Grupo 3 · Placas y tornillos para pequeños fragmentos'))
      || '; select app.recalcular_vigencias_contrato(' || quote_literal(a) || ')') = '23P01';
  set local role authenticated;
end $$;

-- ── 4. Precios, mover, quitar, editar, extensiones ─────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-001');
  ip uuid := pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002');
  k public.contrato_claves := pg_temp.fila(ip, '060.725.1642');
  v integer;
  x uuid;
begin
  -- Precio unitario sin IVA: $1.00 vale; negativo no; versión de la fila.
  assert pg_temp.error_de(format('select app.fn_poner_precio_contrato(%L, -1, %s)', k.id, k.version)) = '22023';
  assert pg_temp.error_de(format('select app.fn_poner_precio_contrato(%L, 10, %s)', k.id, k.version + 5)) = 'PT409';
  v := app.fn_poner_precio_contrato(k.id, 1180.004, k.version);
  assert (pg_temp.fila(ip, '060.725.1642')).precio_unitario = 1180.00 and v = k.version + 1;
  assert app.fn_poner_precio_contrato(k.id, 1180, v) = v, 'sin cambios, misma versión';
  v := app.fn_poner_precio_contrato((pg_temp.fila(ip, '060.899.0305')).id, 1, (pg_temp.fila(ip, '060.899.0305')).version);
  assert (select precio_unitario from app.claves_contratadas_material() where clave = '060.899.0305') = 1.00;

  -- Agregar una pieza a un grupo que ya está (mismo nombre): llega sin precio.
  v := app.fn_agregar_grupos_contrato(ip,
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642","060.725.1873"]}]',
    pg_temp.version_contrato(ip));
  assert (pg_temp.fila(ip, '060.725.1873')).precio_unitario is null;
  assert (pg_temp.fila(ip, '060.725.1642')).precio_unitario = 1180, 'la que ya estaba conserva su precio';
  assert pg_temp.error_de(format($q$select app.fn_agregar_grupos_contrato(%L, '[{"nombre":"Grupo X","claves":[]}]', %s)$q$, ip, v - 1)) = 'PT409';
  assert pg_temp.error_de(format($q$select app.fn_agregar_grupos_contrato(%L, '[]', %s)$q$, ip, v)) = '22023';

  -- Grupo nuevo y mover una pieza a él.
  v := app.fn_agregar_grupos_contrato(ip, '[{"nombre":"Grupo 9 · Radio distal","claves":["060.722.0597"]}]', v);
  x := pg_temp.grupo(ip, 'Grupo 9 · Radio distal');
  assert pg_temp.error_de(format('select app.fn_mover_clave_contrato(%L, %L, %s)', k.id,
      pg_temp.grupo(a, 'Grupo 6 · Clavo cefalomedular'), v)) = '22023', 'grupo de otro contrato';
  v := app.fn_mover_clave_contrato(k.id, x, v);
  assert (pg_temp.fila(ip, '060.725.1642')).grupo_id = x;
  assert (select jsonb_array_length(claves) from app.grupo_contrato_material(x)) = 2;

  -- Quitar el grupo: sus claves dejan de estar (no se borran).
  v := app.fn_quitar_grupo_contrato(x, v);
  assert not (pg_temp.fila(ip, '060.725.1642')).activo;
  assert pg_temp.quien('060.725.1642', pg_temp.h()) is null;
  assert not exists (select from app.grupo_contrato_material(x));
  -- Volver a ponerlo lo reactiva con su precio.
  v := app.fn_agregar_grupos_contrato(ip, '[{"nombre":"Grupo 9 · Radio distal","claves":["060.725.1642"]}]', v);
  assert (pg_temp.fila(ip, '060.725.1642')).activo and (pg_temp.fila(ip, '060.725.1642')).precio_unitario = 1180;
  assert pg_temp.grupo(ip, 'Grupo 9 · Radio distal') = x;

  -- Editar proveedor (nombre, contacto) con versión.
  x := (select id from app.empresas_proveedoras() where nombre = 'Implantes Ficticios');
  assert pg_temp.error_de(format($q$select app.fn_guardar_empresa_proveedora(%L, 'Ortomédica ficticia', null, null, null, 1)$q$, x)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_empresa_proveedora(%L, 'Implantes', null, null, null, 9)$q$, x)) = 'PT409';
  assert app.fn_guardar_empresa_proveedora(x, 'Implantes Ficticios del Sur', 'Luis Prueba', null, null, 1) = 2;

  -- Editar contrato: ampliar la vigencia hacia atrás chocaría con el de antes (que aún trae Grupo 6
  -- y la clave 060.725.1642 hasta h-10): 22023 de exclusividad, nada cambia.
  assert pg_temp.pista_de(format($q$select app.fn_guardar_contrato_material(%L, 'LP-OST-PRUEBA-002', %s, %L, %L, null, null, null, %s)$q$,
      ip, extract(year from pg_temp.h())::int, pg_temp.h(-60), pg_temp.h(200), pg_temp.version_contrato(ip))) = '22023:exclusividad';
  assert (select vigente_desde from public.contratos_material where id = ip) = pg_temp.h(-10);
  -- Acortarla hacia adelante sí, y recalcula los periodos.
  v := app.fn_guardar_contrato_material(ip, 'LP-OST-PRUEBA-002', extract(year from pg_temp.h())::int,
    pg_temp.h(-10), pg_temp.h(150), 'Partida 2', null, 500000, pg_temp.version_contrato(ip));
  assert (pg_temp.fila(ip, '060.725.1642')).vigente_hasta = pg_temp.h(151);
  assert (select partida from public.contratos_material where id = ip) = 'Partida 2';
  assert pg_temp.error_de(format($q$select app.fn_guardar_contrato_material(%L, 'LP-OST-PRUEBA-001', 2026, %L, %L, null, null, null, %s)$q$,
      ip, pg_temp.h(), pg_temp.h(1), v)) = '22023', 'número de otro contrato';

  -- Extensiones: anotar y anular (no se borran).
  x := app.fn_anotar_extension_contrato(a, pg_temp.h(101), 400000, ' Oficio de prueba ');
  assert (select jsonb_array_length(contratos -> 0 -> 'extensiones') from app.empresa_proveedora(
            (select id from app.empresas_proveedoras() where nombre = 'Ortomédica Ficticia'))) = 1;
  assert pg_temp.error_de(format('select app.fn_anotar_extension_contrato(%L, %L, 0, null)', a, pg_temp.h(101))) = '22023';
  assert pg_temp.error_de(format('select app.fn_anotar_extension_contrato(%L, %L, null, null)', a, pg_temp.h(-200))) = '22023';
  assert pg_temp.error_de(format('select app.fn_anular_extension_contrato(%L, 9)', x)) = 'PT409';
  perform app.fn_anular_extension_contrato(x, 1);
  assert (select count(*) from public.contrato_extensiones where id = x and not activo) = 1;
end $$;

-- El suplente vigente también escribe.
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
declare
  k public.contrato_claves := pg_temp.fila(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002'), '060.725.1873');
begin
  perform app.fn_poner_precio_contrato(k.id, 420, k.version);
  assert (select actualizado_por from public.contrato_claves where id = k.id) = pg_temp.u('c5');
end $$;

-- ── 5. Extensión ───────────────────────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
begin
  -- Traumasur: venció hace 30 días y no tiene contrato nuevo: sigue solo, en extensión.
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre":"Traumasur Ficticia"}',
    jsonb_build_object('numero', 'AD-OST-PRUEBA-007', 'anio', extract(year from pg_temp.h(-400))::int,
                       'vigente_desde', pg_temp.h(-400), 'vigente_hasta', pg_temp.h(-31)),
    '[{"nombre":"Grupo 1 · Agujas de Kirschner","claves":["060.046.1263","060.725.5338"]}]');
  select * into r from app.empresas_proveedoras() where nombre = 'Traumasur Ficticia';
  assert r.estado = 'extension' and r.extension_desde = pg_temp.h(-30) and r.claves = 2, r::text;
  assert pg_temp.quien('060.046.1263', pg_temp.h()) = 'Traumasur Ficticia (extensión)';
  assert pg_temp.quien('060.046.1263', pg_temp.h(-31)) = 'Traumasur Ficticia';
  -- Otro proveedor toma una de sus claves desde h-5 (sin choque: el periodo nominal ya acabó).
  perform app.fn_agregar_grupos_contrato(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002'),
    '[{"nombre":"Grupo 5 · DHS","claves":["060.725.5338"]}]',
    pg_temp.version_contrato(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002')));
  assert pg_temp.quien('060.725.5338', pg_temp.h()) = 'Implantes Ficticios del Sur', 'la extensión cede la clave';
  assert pg_temp.quien('060.046.1263', pg_temp.h()) = 'Traumasur Ficticia (extensión)', 'la otra sigue';
  -- Su contrato nuevo empieza en 10 días: hasta entonces, extensión; luego, el nuevo.
  select * into r from app.fn_agregar_contrato_material((select id from app.empresas_proveedoras() where nombre = 'Traumasur Ficticia'), null,
    jsonb_build_object('numero', 'AD-OST-PRUEBA-008', 'anio', extract(year from pg_temp.h(10))::int,
                       'vigente_desde', pg_temp.h(10), 'vigente_hasta', pg_temp.h(300)), '[]');
  assert pg_temp.quien('060.046.1263', pg_temp.h()) = 'Traumasur Ficticia (extensión)';
  assert pg_temp.quien('060.046.1263', pg_temp.h(20)) is null, 'el contrato nuevo no la trae';
  assert (select estado from app.empresas_proveedoras() where nombre = 'Traumasur Ficticia') = 'extension';
  assert (select x ->> 'estado' from app.empresa_proveedora(r.empresa_id) e, jsonb_array_elements(e.contratos) x
           where x ->> 'numero' = 'AD-OST-PRUEBA-008') = 'proximo';
end $$;

-- ── 6. Reparto de un sistema; personas con acceso ──────────────────────────────────────────────
do $$
declare
  s uuid;
  r record;
begin
  s := app.fn_guardar_sistema_material(null, 'Sistema de prueba', 'mano', null,
    '[{"tipo":"pieza","clave":"060.725.1642"},{"tipo":"pieza","clave":"060.046.1263"},{"tipo":"pieza","clave":"060.725.2988"}]',
    '{}', 0);
  select * into r from app.reparto_sistemas_material() where sistema_id = s;
  assert r.sin_contrato = 1 and jsonb_array_length(r.empresas) = 2, r::text;
  assert (select array_agg(x ->> 'empresa' order by x ->> 'empresa') from jsonb_array_elements(r.empresas) x)
       = array['Implantes Ficticios del Sur', 'Traumasur Ficticia'];
end $$;
reset role;
update public.proveedores_miembros set referencia_externa = (select id from public.empresas_proveedoras where nombre = 'Ortomédica Ficticia')
 where personal_id = pg_temp.u('c2');
set local role authenticated;
do $$
begin
  assert (select personas from app.empresa_proveedora((select id from app.empresas_proveedoras() where nombre = 'Ortomédica Ficticia')))
       = '[{"nombre": "Pedro Proveedor", "activo": true}]'::jsonb;
end $$;
-- El proveedor, con la referencia puesta, sigue sin ver nada.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select count(*) from public.empresas_proveedoras) = 0;
  assert (select count(*) from public.contratos_material) = 0;
  assert (select count(*) from public.contrato_claves) = 0;
  assert (select count(*) from public.contrato_grupos) = 0;
  assert (select count(*) from public.contrato_extensiones) = 0;
end $$;
-- Médico de base y residente: nada (precios).
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert (select count(*) from public.contrato_claves) = 0; assert (select count(*) from public.empresas_proveedoras) = 0; end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$ begin assert (select count(*) from public.contratos_material) = 0; end $$;

-- ── 7. La vecina B ─────────────────────────────────────────────────────────────────────────────
reset role;
create temp table ids on commit drop as
  select pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-001') as a,
         pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002') as ip,
         (select id from public.empresas_proveedoras where nombre = 'Ortomédica Ficticia') as emp,
         (pg_temp.fila(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002'), '060.725.1642')).id as fila,
         pg_temp.grupo(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-PRUEBA-002'), 'Grupo 9 · Radio distal') as grupo,
         (select id from public.contrato_extensiones limit 1) as ext;
grant select on ids to public;
create temp table foto_a on commit drop as select pg_temp.foto(pg_temp.u('b1')) as foto;
grant select on foto_a to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  r record;
begin
  assert (select count(*) from app.empresas_proveedoras()) = 0;
  assert (select count(*) from public.empresas_proveedoras) = 0 and (select count(*) from public.contrato_claves) = 0;
  assert (select count(*) from app.claves_contratadas_material()) = 0;
  assert (select count(*) from app.grupos_material_disponibles()) = 0;
  assert not exists (select from app.empresa_proveedora((select emp from ids)));
  assert not exists (select from app.grupo_contrato_material((select grupo from ids)));
  -- Ids de A: 42501, no se toca nada.
  assert pg_temp.error_de(format('select app.fn_poner_precio_contrato(%L, 1, 1)', (select fila from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_quitar_grupo_contrato(%L, 1)', (select grupo from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_mover_clave_contrato(%L, %L, 1)', (select fila from ids), (select grupo from ids))) = '42501';
  assert pg_temp.error_de(format($q$select app.fn_agregar_grupos_contrato(%L, '[{"nombre":"G","claves":[]}]', 1)$q$, (select ip from ids))) = '42501';
  assert pg_temp.error_de(format($q$select app.fn_guardar_contrato_material(%L, 'X', 2026, '2026-01-01', '2026-12-31', null, null, null, 1)$q$, (select ip from ids))) = '42501';
  assert pg_temp.error_de(format($q$select app.fn_guardar_empresa_proveedora(%L, 'X ajena', null, null, null, 1)$q$, (select emp from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_anotar_extension_contrato(%L, %L, null, null)', (select a from ids), pg_temp.h())) = '42501';
  assert pg_temp.error_de(format('select app.fn_anular_extension_contrato(%L, 2)', (select ext from ids))) = '42501';
  assert pg_temp.error_de(format('select * from app.grupos_material_disponibles(null, null, %L)', (select a from ids))) = '42501';
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(%L, null, '{"numero":"Z","anio":2026,"vigente_desde":"2026-01-01","vigente_hasta":"2026-12-31"}', '[]')$q$, (select emp from ids))) = '42501';
  -- Lo mismo en B (mismo nombre, mismo número, mismas claves y fechas): no choca con A.
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-OST-PRUEBA-001', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(100)),
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642"]}]');
  assert (select count(*) from app.claves_contratadas_material()) = 1;
  assert (select unidad_id from public.contratos_material where id = r.contrato_id) = pg_temp.u('a2');
end $$;
reset role;
do $$
begin
  assert (select foto from foto_a) = pg_temp.foto(pg_temp.u('b1')), 'B no tocó nada de A';
  -- Llaves compuestas: un grupo de A no entra en un contrato de B.
  assert pg_temp.error_de(format($q$insert into public.contrato_claves (unidad_id, servicio_id, contrato_id, grupo_id, clave, orden, vigente_desde, vigente_hasta, creado_por, actualizado_por)
      select %L, %L, c.id, %L, '060.899.0305', 9, c.vigente_desde, c.vigente_desde, %L, %L
        from public.contratos_material c where c.servicio_id = %L$q$,
      pg_temp.u('a2'), pg_temp.u('b2'), (select grupo from ids), pg_temp.u('e2'), pg_temp.u('e2'), pg_temp.u('b2'))) = '23503';
end $$;

-- ── 8. Nada se borra ni se escribe directo ─────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de('delete from public.empresas_proveedoras') = '42501';
  assert pg_temp.error_de('delete from public.contratos_material') = '42501';
  assert pg_temp.error_de('delete from public.contrato_claves') = '42501';
  assert pg_temp.error_de('delete from public.contrato_grupos') = '42501';
  assert pg_temp.error_de('delete from public.contrato_extensiones') = '42501';
  assert pg_temp.error_de('update public.contrato_claves set precio_unitario = 0') = '42501';
  assert pg_temp.error_de('update public.contratos_material set vigente_hasta = vigente_hasta + 1') = '42501';
  assert pg_temp.error_de(format($q$insert into public.empresas_proveedoras (unidad_id, servicio_id, nombre, creado_por, actualizado_por)
      values (%L, %L, 'Directa', %L, %L)$q$, pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e1'), pg_temp.u('e1'))) = '42501';
end $$;
reset role;
do $$
begin
  assert (select foto from foto_a) = pg_temp.foto(pg_temp.u('b1')), 'nada cambió';
  assert exists (select from auditoria.cambios where tabla = 'public.contrato_claves' and servicio_id = pg_temp.u('b1') and operacion = 'U');
  assert exists (select from auditoria.cambios where tabla = 'public.contratos_material' and servicio_id = pg_temp.u('b1') and operacion = 'I');
end $$;

rollback;
