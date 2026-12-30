-- Pruebas de 1265–1267 (Material de osteosíntesis, etapa 1: catálogo de claves). Dos unidades:
-- A (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina).
-- 0. Privilegios: RLS activo y forzado, sin insert, update ni delete directos para nadie, quién
--    ejecuta cada función; las 548 claves y sus 14 categorías.
-- 1. Quién lee: jefe, suplente vigente, médico de base y residente (sus teléfonos), quirófano; el
--    proveedor, la colegiada, el kiosko y un médico de base con cuenta pero sin jefatura reciben
--    42501 y ven 0 filas.
-- 2. Búsqueda en lenguaje del médico: «tornillo cortical», «cortical 4.5», clave con y sin puntos y
--    parcial, un error de dedo, sin acentos, por categoría, límites.
-- 3. Editar nombre corto y otros nombres: solo jefe o suplente; médico y residente 42501; choque de
--    versión (PT409); lo de A no cambia lo que ve B; lo igual a fábrica queda nulo; un nombre, una
--    clave.
-- 4. Equivalencias: par ordenado, veredicto, no consigo misma, no cruza unidades.
-- 5. Nada se borra.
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
language sql as $$ select ('00000000-0000-0000-0000-0000001020' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1300-' || n, 'UTF8')) $$;
-- Las claves de una búsqueda, en su orden.
create or replace function pg_temp.claves(texto text, categoria text default null, limite integer default 30)
returns text[] language sql as $$
  select coalesce(array_agg(b.clave order by o), '{}')
    from app.buscar_claves_material(texto, categoria, limite) with ordinality b (clave, nombre_corto,
           otros_nombres, descripcion, categoria, seccion, region, tipo, por_revisar, excluida,
           oculta, relevancia, o)
$$;
create or replace function pg_temp.nombres(texto text, limite integer default 30)
returns text[] language sql as $$
  select coalesce(array_agg(b.nombre_corto order by o), '{}')
    from app.buscar_claves_material(texto, null, limite) with ordinality b (clave, nombre_corto,
           otros_nombres, descripcion, categoria, seccion, region, tipo, por_revisar, excluida,
           oculta, relevancia, o)
$$;
-- Foto de las tablas del catálogo (filas y contenido), para ver que nada cambió.
create or replace function pg_temp.foto() returns text
language sql security definer set search_path = pg_catalog, public as $$
  select (select count(*) || ':' || md5(string_agg(x::text, ',' order by x::text)) from public.claves_material_nacional x)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.claves_material x)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.claves_equivalentes x)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1); médico de base c5 (cuenta f5, suplente hoy);
--   médico de base c4 (cuenta f4, sin jefatura; su teléfono d4); residente c1 (teléfono d1);
--   proveedor c2 (teléfono d2); colegiada c7 (teléfono d7, anfitrión Ortopedia A); quirófano d6;
--   kiosko d8. Médico de base c3 con suplencia vencida (cuenta f3).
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
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), '10200003'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10200004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '10200005');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Beto Ocho'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Pedro Proveedor'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Marta Colegiada');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c8'));
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'Implantes de Prueba');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b1'));
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), app.hoy_del_servicio(pg_temp.u('b1')),
   app.hoy_del_servicio(pg_temp.u('b1')) + 1),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c3'), app.hoy_del_servicio(pg_temp.u('b1')) - 10,
   app.hoy_del_servicio(pg_temp.u('b1')) - 3);
-- Teléfonos (sesión por persona): residente, médico de base, proveedor, colegiada, residente de B.
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c7'), 'pin', pg_temp.eq('c7'), 'Tel c7', null), pg_temp.u('d7'), true, pg_temp.eq('c7'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('c8'), 'Tel c8', null), pg_temp.u('d9'), true, pg_temp.eq('c8'))).id;
-- Quirófano y kiosko de Ortopedia A.
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d6'), null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'kiosko'), pg_temp.u('d8'), null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['public.claves_material_nacional', 'public.claves_material', 'public.claves_equivalentes'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', t, 'DELETE'), t;
    assert not has_table_privilege('authenticated', t, 'TRUNCATE'), t;
    assert not has_table_privilege('anon', t, 'SELECT'), t;
    assert not has_table_privilege('service_role', t, 'SELECT, INSERT, UPDATE, DELETE'), t;
  end loop;
  assert has_function_privilege('authenticated', 'app.buscar_claves_material(text, text, integer)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.categorias_claves_material()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.clave_material(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_editar_clave_material(text, text, text[], boolean, integer, jsonb, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_marcar_equivalencia(text, text, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.exigir_jefatura_de_material()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.lector_de_material()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.buscar_claves_material(text, text, integer)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_editar_clave_material(text, text, text[], boolean, integer, jsonb, uuid)', 'EXECUTE');
  -- Contrato con Quirófano: columnas de la búsqueda y de la ficha, en orden.
  assert (select array_agg(a order by n) from unnest(
            (select proargnames from pg_proc where oid = 'app.buscar_claves_material(text, text, integer)'::regprocedure))
            with ordinality x (a, n))
       = array['p_texto', 'p_categoria', 'p_limite', 'clave', 'nombre_corto', 'otros_nombres', 'descripcion',
               'categoria', 'seccion', 'region', 'tipo', 'por_revisar', 'excluida', 'oculta', 'relevancia'];
  -- Las 548 claves, únicas, con su forma y su categoría.
  assert (select count(*) from public.claves_material_nacional) = 548;
  assert (select count(distinct clave) from public.claves_material_nacional) = 548;
  assert (select count(distinct categoria) from public.claves_material_nacional) = 14;
  assert (select count(*) from public.claves_material_nacional where por_revisar) = 36;
  assert (select count(*) from public.claves_material_nacional where clave like '537.%') = 5, 'las cinco claves 537 del cuadro básico';
  assert not exists (select from public.claves_material_nacional where excluida_en is not null);
  assert (select nombre_corto from public.claves_material_nacional where clave = '060.899.1808') = 'Tornillo cortical 4.5';
  assert pg_temp.error_de($q$insert into public.claves_material_nacional (clave, seccion, categoria, descripcion,
      descripcion_completa, pagina, nombre_corto, edicion)
      values ('060.1.1', 'Placas', 'Placas', 'x', 'x', 1, 'x', current_date)$q$) = '23514', 'forma de la clave';
end $$;

-- ── 1. Quién lee ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
-- La jefa: categorías en el orden de la maqueta, con su conteo.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert (select count(*) from public.claves_material_nacional) = 548;
  assert (select array_agg(categoria order by orden) from app.categorias_claves_material())
       = array['Propias del servicio', 'Placas', 'Tornillos y rondanas', 'Clavos intramedulares', 'Agujas, alambres y cable',
               'Fijadores externos', 'Columna', 'Prótesis de cadera', 'Prótesis de rodilla',
               'Prótesis de hombro, codo y pie', 'Prótesis tumoral', 'Cirugía de pie', 'Artroscopia',
               'Injerto y cemento', 'Brocas, fresas y guías'];
  assert (select sum(claves) from app.categorias_claves_material()) = 548;
  assert (select claves from app.categorias_claves_material() where categoria = 'Placas') = 65;
  assert (select claves from app.categorias_claves_material() where categoria = 'Fijadores externos') = 84;
end $$;
-- Residente, médico de base (su teléfono) y quirófano leen.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert app.ambito() = 'personal';
  assert (select count(*) from public.claves_material_nacional) = 548;
  assert (select sum(claves) from app.categorias_claves_material()) = 548;
  assert (pg_temp.claves('tornillo cortical'))[1] is not null;
  assert (select nombre_corto from app.clave_material('060.899.1808')) = 'Tornillo cortical 4.5';
end $$;
select pg_temp.como(pg_temp.u('d4'));
do $$ begin assert (select count(*) from public.claves_material_nacional) = 548; end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$
begin
  assert app.ambito() is null, 'un equipo sin persona (1460)';
  assert (select count(*) from public.claves_material_nacional) = 0;
  assert pg_temp.error_de('select * from app.clave_material(''0608991808'')') = '42501';
end $$;
-- Proveedor, colegiada, kiosko y médico de base con cuenta sin jefatura: 0 filas y 42501.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert app.ambito() = 'proveedor', 'control: la sesión del proveedor';
  assert (select count(*) from public.claves_material_nacional) = 0, 'el proveedor no ve el catálogo';
  assert (select count(*) from public.claves_material) = 0;
  assert (select count(*) from public.claves_equivalentes) = 0;
  assert pg_temp.error_de('select * from app.buscar_claves_material(''tornillo'')') = '42501';
  assert pg_temp.error_de('select * from app.categorias_claves_material()') = '42501';
  assert pg_temp.error_de('select * from app.clave_material(''060.899.1808'')') = '42501';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''X'', null, false, 0)') = '42501';
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''060.899.0305'', ''misma'')') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d7'));
do $$
begin
  assert app.ambito() = 'colegiada', 'control: la sesión de la colegiada';
  assert (select count(*) from public.claves_material_nacional) = 0;
  assert pg_temp.error_de('select * from app.buscar_claves_material(''tornillo'')') = '42501';
  assert pg_temp.error_de('select * from app.clave_material(''060.899.1808'')') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert app.ambito() is null, 'otro equipo sin persona (1460)';
  assert (select count(*) from public.claves_material_nacional) = 0;
  assert pg_temp.error_de('select * from app.buscar_claves_material(''tornillo'')') = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
do $$
begin
  assert (select count(*) from public.claves_material_nacional) = 0, 'cuenta sin jefatura ni teléfono';
  assert pg_temp.error_de('select * from app.categorias_claves_material()') = '42501';
end $$;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.claves_material_nacional) = 0, 'sin sesión';
  assert pg_temp.error_de('select * from app.buscar_claves_material(''tornillo'')') = '42501';
end $$;

-- ── 2. Búsqueda ────────────────────────────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  r text[];
  n text[];
  i integer;
begin
  -- «tornillo cortical»: los tornillos corticales antes que cualquier otra cosa.
  n := pg_temp.nombres('tornillo cortical');
  assert n[1:4] = array['Tornillo cortical 2.0', 'Tornillo cortical 2.7', 'Tornillo cortical 3.5',
                        'Tornillo cortical 4.5'], n::text;
  i := (select min(o) from unnest(n) with ordinality x (v, o) where v !~* 'tornillo cortical');
  assert i is null or not exists (select from unnest(n[i:]) v where v ~* '^tornillo cortical'), n::text;
  -- «cortical 4.5»: el 4.5 primero; nunca el 4.0 ni el 3.5 delante.
  n := pg_temp.nombres('cortical 4.5');
  assert n[1] = 'Tornillo cortical 4.5', n::text;
  assert array_position(n, 'Tornillo cortical 3.5') is null
      or array_position(n, 'Tornillo cortical 3.5') > array_position(n, 'Tuerca para tornillo cortical 4.5'), n::text;
  assert (pg_temp.nombres('cortical 4,5'))[1] = 'Tornillo cortical 4.5', 'coma decimal';
  -- Clave con y sin puntos, completa y parcial.
  assert (pg_temp.claves('060.899.1808'))[1] = '060.899.1808';
  assert (pg_temp.claves('0608991808')) = array['060.899.1808'];
  assert (pg_temp.claves('899.1808'))[1] = '060.899.1808';
  assert '060.899.1808' = any (pg_temp.claves('1808'));
  assert (select bool_and(c like '060.899.%') from unnest(pg_temp.claves('060.899', null, 100)) c);
  assert cardinality(pg_temp.claves('060.899', null, 100)) > 10;
  -- Un error de dedo y sin acentos.
  assert (pg_temp.nombres('tornilo cortical'))[1:4] = (pg_temp.nombres('tornillo cortical'))[1:4], 'error de dedo';
  assert (pg_temp.nombres('tornillo corticla'))[1] ~* '^tornillo cortical', 'letras cambiadas';
  assert (select count(*) filter (where categoria = 'Prótesis de cadera') >= 8
            from (select categoria from app.buscar_claves_material('protesis cadera', null, 10)) x),
    'sin acentos: las de la sección «Prótesis de cadera…» primero';
  assert pg_temp.nombres('PRÓTESIS DE CADERA') = pg_temp.nombres('protesis cadera'), 'acentos y mayúsculas';
  -- Por otros nombres (de fábrica) y por la descripción oficial.
  assert '060.899.1808' = any (pg_temp.claves('fragmentos grandes')), 'otro nombre';
  assert (select count(*) from app.buscar_claves_material('kirschner')) > 0;
  assert (select bool_or(clave = '060.046.1263') from app.buscar_claves_material('punta de trocar no roscado')),
    'descripción oficial';
  -- Por categoría: solo esa; sin texto, la categoría entera (acotada por el límite).
  assert (select bool_and(categoria = 'Placas') from app.buscar_claves_material('dcp', 'Placas'));
  assert (select count(*) from app.buscar_claves_material('dcp', 'Placas')) > 0;
  assert (select count(*) from app.buscar_claves_material(null, 'Fijadores externos', 100)) = 84;
  assert (select count(*) from app.buscar_claves_material('', 'Placas')) = 30, 'límite por omisión';
  assert (select count(*) from app.buscar_claves_material('tornillo', null, 5000)) <= 100, 'límite máximo';
  assert pg_temp.error_de('select * from app.buscar_claves_material(''placa'', ''Cardiología'')') = '22023';
  -- Sin texto ni categoría, o solo palabras vacías: nada.
  assert not exists (select from app.buscar_claves_material(''));
  assert not exists (select from app.buscar_claves_material('   de la  '));
  assert not exists (select from app.buscar_claves_material('zzqxw'));
  -- Sin precios en ninguna columna.
  assert not exists (select from pg_proc p, unnest(p.proargnames) a
                      where p.oid in ('app.buscar_claves_material(text, text, integer)'::regprocedure,
                                      'app.clave_material(text)'::regprocedure)
                        and a ~ 'precio');
end $$;

-- ── 3. Editar ──────────────────────────────────────────────────────────────────────────────────
-- Médico de base y residente leen, pero no editan (42501).
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''Cortical grande'', null, false, 0)') = '42501';
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''060.899.0305'', ''misma'')') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''Cortical grande'', null, false, 0)') = '42501';
end $$;
-- Suplencia vencida: no.
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
begin
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''Cortical grande'', null, false, 0)') = '42501';
end $$;
-- La jefa de A.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  v integer;
  f record;
begin
  -- Validaciones.
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.999.9999'', ''X y'', null, false, 0)') = '22023', 'clave inexistente';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''X'', null, false, 0)') = '22023', 'nombre corto';
  assert pg_temp.error_de(format('select app.fn_editar_clave_material(%L, %L, null, false, 0)', '060.899.1808', repeat('x', 81))) = '22023';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', null, array[''uno'', ''Úno''], false, 0)') = '22023', 'repetido sin acentos';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', null, array[''x''], false, 0)') = '22023', 'otro nombre corto';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', null, null, false, null)') = '22023', 'versión';
  assert pg_temp.mensaje_de('select app.fn_editar_clave_material(''060.899.1808'', ''tornillo CORTICAL 3.5'', null, false, 0)')
       = 'Ese nombre corto ya es de la clave 060.899.0305', 'un nombre, una clave';
  -- Nombre corto y otros nombres propios (con o sin puntos en la clave).
  v := (app.fn_editar_clave_material('0608991808', ' Cortical  grande ', array['tornillo 4.5', 'el gordo'], false, 0) ->> 'version')::integer;
  assert v = 1;
  select * into f from app.clave_material('060.899.1808');
  assert f.nombre_corto = 'Cortical grande' and f.nombre_propio and f.otros_propios
     and f.nombre_corto_fabrica = 'Tornillo cortical 4.5' and f.otros_nombres = array['tornillo 4.5', 'el gordo']
     and f.version = 1, f::text;
  assert (pg_temp.claves('el gordo'))[1] = '060.899.1808', 'busca por el otro nombre propio';
  assert (pg_temp.nombres('cortical grande'))[1] = 'Cortical grande';
  assert not ('060.899.1808' = any (pg_temp.claves('fragmentos grandes'))), 'el otro nombre de fábrica quedó fuera';
  -- Choque de versión.
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.1808'', ''Otro nombre'', null, false, 0)') = 'PT409';
  assert pg_temp.error_de('select app.fn_editar_clave_material(''060.899.0305'', ''Otro nombre'', null, false, 3)') = 'PT409', 'sin fila';
  -- Sin cambios: la misma versión.
  assert (app.fn_editar_clave_material('060.899.1808', 'Cortical grande', array['tornillo 4.5', 'el gordo'], false, 1) ->> 'version')::integer = 1;
  -- Volver a lo de fábrica: se guarda nulo.
  v := (app.fn_editar_clave_material('060.899.1808', 'Tornillo cortical 4.5', array['tornillo de fragmentos grandes', 'tornillo 4.5'], false, 1) ->> 'version')::integer;
  assert v = 2;
  select * into f from app.clave_material('060.899.1808');
  assert not f.nombre_propio and not f.otros_propios and f.version = 2, f::text;
  assert (select nombre_corto is null and otros_nombres is null from public.claves_material where clave = '060.899.1808');
  -- Con su fila en nulos, busca otra vez por lo de fábrica (y en el mismo orden).
  assert (pg_temp.nombres('cortical 4.5'))[1] = 'Tornillo cortical 4.5', 'fila del servicio con nulos';
  assert '060.899.1808' = any (pg_temp.claves('fragmentos grandes'));
  -- Ninguno: '{}'.
  v := (app.fn_editar_clave_material('060.899.1808', 'Cortical grande', '{}', false, 2) ->> 'version')::integer;
  assert (select otros_nombres from app.clave_material('060.899.1808')) = '{}';
  assert (select creado_por = pg_temp.u('e1') and actualizado_por = pg_temp.u('e1')
            from public.claves_material where clave = '060.899.1808');
end $$;
-- El suplente vigente también edita (en su servicio).
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert (app.fn_editar_clave_material('060.899.0305', 'Cortical chico', null, false, 0) ->> 'version')::integer = 1;
  assert (select actualizado_por from public.claves_material where clave = '060.899.0305') = pg_temp.u('c5');
end $$;
-- El residente de A ve lo que puso su jefatura; el de B ve lo de fábrica.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select nombre_corto from app.clave_material('060.899.1808')) = 'Cortical grande';
  assert (select count(*) from public.claves_material) = 2;
end $$;
select pg_temp.como(pg_temp.u('d9'));
do $$
begin
  assert (select nombre_corto from app.clave_material('060.899.1808')) = 'Tornillo cortical 4.5', 'B no ve lo de A';
  assert (select count(*) from public.claves_material) = 0;
  assert (pg_temp.nombres('cortical 4.5'))[1] = 'Tornillo cortical 4.5';
  assert not exists (select from app.buscar_claves_material('el gordo') where clave = '060.899.1808'), 'el otro nombre de A no existe en B';
end $$;
-- El jefe de B: su propia capa; no puede tocar la de A (no recibe ids: solo su servicio).
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert (select version from app.clave_material('060.899.1808')) = 0, 'B no tiene fila';
  assert (app.fn_editar_clave_material('060.899.1808', 'Cortical de B', null, false, 0) ->> 'version')::integer = 1;
  assert (select count(*) from public.claves_material) = 1;
  -- Un nombre que en A ya usa otra clave sí se puede en B.
  assert (app.fn_editar_clave_material('060.899.0321', 'Cortical chico', null, false, 0) ->> 'version')::integer = 1;
end $$;
reset role;
do $$
begin
  assert (select nombre_corto from public.claves_material where servicio_id = pg_temp.u('b1') and clave = '060.899.1808') = 'Cortical grande';
  assert (select nombre_corto from public.claves_material where servicio_id = pg_temp.u('b2') and clave = '060.899.1808') = 'Cortical de B';
  assert (select unidad_id from public.claves_material where servicio_id = pg_temp.u('b2') and clave = '060.899.1808') = pg_temp.u('a2');
end $$;

-- Oculta: solo la jefatura la ve.
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert (app.fn_editar_clave_material('060.912.0019', null, null, true, 0) ->> 'version')::integer = 1;
  assert (select oculta from app.clave_material('060.912.0019'));
  assert (select oculta from app.buscar_claves_material('tuerca') where clave = '060.912.0019');
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert not exists (select from app.clave_material('060.912.0019'));
  assert not exists (select from app.buscar_claves_material('tuerca cortical') where clave = '060.912.0019');
  assert (select claves from app.categorias_claves_material() where categoria = 'Tornillos y rondanas') = 17;
end $$;

-- ── 4. Equivalencias ───────────────────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  e jsonb;
begin
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''060.899.1808'', ''misma'')') = '22023', 'consigo misma';
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''0608991808'', ''misma'')') = '22023', 'la misma con otra forma';
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''060.999.9999'', ''misma'')') = '22023', 'inexistente';
  assert pg_temp.error_de('select app.fn_marcar_equivalencia(''060.899.1808'', ''060.899.0305'', ''quizá'')') = '22023', 'veredicto';
  -- Par ordenado: se guarda (menor, mayor) aunque llegue al revés.
  perform app.fn_marcar_equivalencia('060.899.1808', '060.899.0370', 'misma');
  perform app.fn_marcar_equivalencia('060.899.0370', '060.899.1808', 'misma');
  e := (select equivalentes from app.clave_material('060.899.1808'));
  assert e = jsonb_build_array(jsonb_build_object('clave', '060.899.0370', 'nombre_corto', 'Tornillo de esponjosa 4.0')), e::text;
  assert (select equivalentes from app.clave_material('060.899.0370')) @> jsonb_build_array(jsonb_build_object('clave', '060.899.1808', 'nombre_corto', 'Cortical grande'));
  -- Quitarla: «distintas» (no se borra).
  perform app.fn_marcar_equivalencia('060.899.0370', '060.899.1808', 'distinta');
  assert (select equivalentes from app.clave_material('060.899.1808')) = '[]';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.claves_equivalentes where servicio_id = pg_temp.u('b1')) = 1;
  assert (select clave_a = '060.899.0370' and clave_b = '060.899.1808' and veredicto = 'distinta' and version = 2
            from public.claves_equivalentes where servicio_id = pg_temp.u('b1'));
  assert pg_temp.error_de($q$insert into public.claves_equivalentes (unidad_id, servicio_id, clave_a, clave_b, veredicto,
      creado_por, actualizado_por) values ('00000000-0000-0000-0000-0000001020a1', '00000000-0000-0000-0000-0000001020b1',
      '060.899.1808', '060.899.0370', 'misma', '00000000-0000-0000-0000-0000001020e1', '00000000-0000-0000-0000-0000001020e1')$q$) = '23514', 'par ordenado';
end $$;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
select app.fn_marcar_equivalencia('060.899.1808', '060.899.0370', 'misma');
-- B no ve las equivalencias de A.
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert (select count(*) from public.claves_equivalentes) = 0;
  assert (select equivalentes from app.clave_material('060.899.1808')) = '[]';
  perform app.fn_marcar_equivalencia('060.899.1808', '060.899.0370', 'misma');
  assert (select count(*) from public.claves_equivalentes) = 1;
end $$;

-- ── 5. Nada se borra ni se escribe directo ─────────────────────────────────────────────────────
reset role;
create temp table foto_antes on commit drop as select pg_temp.foto() as foto;
grant select on foto_antes to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de('delete from public.claves_material') = '42501';
  assert pg_temp.error_de('delete from public.claves_equivalentes') = '42501';
  assert pg_temp.error_de('delete from public.claves_material_nacional') = '42501';
  assert pg_temp.error_de('update public.claves_material set nombre_corto = ''x''') = '42501';
  assert pg_temp.error_de('update public.claves_material_nacional set nombre_corto = ''x''') = '42501';
  assert pg_temp.error_de($q$insert into public.claves_material (unidad_id, servicio_id, clave, creado_por, actualizado_por)
      values ('00000000-0000-0000-0000-0000001020a1', '00000000-0000-0000-0000-0000001020b1', '060.899.0495',
              '00000000-0000-0000-0000-0000001020e1', '00000000-0000-0000-0000-0000001020e1')$q$) = '42501';
  assert pg_temp.error_de('update public.claves_equivalentes set veredicto = ''distinta''') = '42501';
end $$;
reset role;
do $$ begin assert (select foto from foto_antes) = pg_temp.foto(), 'nada cambió'; end $$;
-- Auditadas: cada cambio de la capa del servicio y de las equivalencias queda en la bitácora.
do $$
begin
  assert exists (select from pg_trigger where tgrelid = 'public.claves_material'::regclass
                   and tgfoid = 'auditoria.registrar'::regproc);
  assert exists (select from pg_trigger where tgrelid = 'public.claves_equivalentes'::regclass
                   and tgfoid = 'auditoria.registrar'::regproc);
end $$;

rollback;
