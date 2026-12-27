-- Pruebas de 1271–1273 (Material de osteosíntesis: sistemas y juegos completos). Dos unidades:
-- A (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina).
-- 0. Privilegios y forma: RLS activo y forzado, sin escritura directa, quién ejecuta cada función,
--    columnas del contrato con Quirófano; 141 sistemas y 12 juegos sembrados en CADA servicio.
-- 1. Quién lee: jefa, suplente, médico de base y residente (sus teléfonos), quirófano; el
--    proveedor, la colegiada, el kiosko y una cuenta sin jefatura reciben 42501 y ven 0 filas.
-- 2. Lecturas: la forma del jsonb de renglones, búsqueda, región, juegos.
-- 3. Escrituras: solo jefa o suplente vigente; validaciones (22023), choque de versión (PT409),
--    ids de la vecina (42501); quitar un renglón no lo borra; desactivar y reactivar; juegos.
-- 4. Volver a sembrar no duplica ni pisa lo que la jefatura cambió; sembrar o editar A no toca B;
--    un servicio nuevo recibe sus sistemas.
-- 5. Nada se borra ni se escribe directo; auditadas.
begin;
\ir lib/computadora_del_piso.sql
-- bd-local.sh salta la siembra de fábrica para aligerar las demás pruebas; esta sí la necesita.
set local app.sin_siembra_material = 'off';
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
language sql as $$ select ('00000000-0000-0000-0000-0000001030' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1310-' || n, 'UTF8')) $$;
-- Foto de las cuatro tablas de un servicio (filas y contenido), para ver que nada cambió.
create or replace function pg_temp.foto(servicio uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.juegos_material x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.juego_claves x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.sistemas_material x where x.servicio_id = servicio)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(x::text, ',' order by x::text)), '-') from public.sistema_renglones x where x.servicio_id = servicio)
$$;
-- Ids por nombre de fábrica (lectura directa, como superusuario).
create or replace function pg_temp.sistema(servicio uuid, nombre text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.sistemas_material where servicio_id = servicio and de_fabrica = sistema.nombre
$$;
create or replace function pg_temp.juego(servicio uuid, nombre text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.juegos_material where servicio_id = servicio and nombre = juego.nombre
$$;
create or replace function pg_temp.version(id uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce((select version from public.sistemas_material s where s.id = version.id),
                  (select version from public.juegos_material s where s.id = version.id))
$$;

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
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), '10300003'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10300004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '10300005');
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
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c7'), 'pin', pg_temp.eq('c7'), 'Tel c7', null), pg_temp.u('d7'), true, pg_temp.eq('c7'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('c8'), 'Tel c8', null), pg_temp.u('d9'), true, pg_temp.eq('c8'))).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d6'), null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'kiosko'), pg_temp.u('d8'), null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios, forma y siembra ────────────────────────────────────────────────────────────
do $$
declare
  t text;
  s uuid;
begin
  foreach t in array array['public.juegos_material', 'public.juego_claves', 'public.sistemas_material',
                           'public.sistema_renglones'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', t, 'DELETE'), t;
    assert not has_table_privilege('authenticated', t, 'TRUNCATE'), t;
    assert not has_table_privilege('anon', t, 'SELECT'), t;
    assert not has_table_privilege('service_role', t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert exists (select from pg_trigger where tgrelid = t::regclass and tgfoid = 'auditoria.registrar'::regproc), t;
  end loop;
  assert has_function_privilege('authenticated', 'app.sistemas_material(text, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.sistema_material(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.regiones_sistemas_material()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.juegos_material()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer, jsonb, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_activar_sistema_material(uuid, boolean, integer, jsonb, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_guardar_juego_material(uuid, text, text[], integer, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.sembrar_sistemas_material(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.sembrar_sistemas_material(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.prefijos_cie9_de(text[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.sistemas_material(text, text)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer, jsonb, uuid)', 'EXECUTE');
  -- Contrato con Quirófano: parámetros y columnas, en orden.
  assert (select proargnames from pg_proc where oid = 'app.sistemas_material(text, text)'::regprocedure)
       = array['p_texto', 'p_region', 'id', 'nombre', 'region', 'para', 'origen', 'por_revisar',
               'activo', 'piezas', 'juegos', 'cie9_prefijos', 'version'];
  assert (select proargnames from pg_proc where oid = 'app.sistema_material(uuid)'::regprocedure)
       = array['p_id', 'id', 'nombre', 'region', 'para', 'origen', 'por_revisar', 'activo',
               'cie9_prefijos', 'version', 'renglones'];
  -- Sin precios ni proveedor en ninguna lectura.
  assert not exists (select from pg_proc p, unnest(p.proargnames) a
                      where p.oid in ('app.sistemas_material(text, text)'::regprocedure,
                                      'app.sistema_material(uuid)'::regprocedure,
                                      'app.juegos_material()'::regprocedure)
                        and a ~ 'precio|proveedor');
  -- Cada servicio, A y B, con sus 141 sistemas activos y sus 12 juegos.
  foreach s in array array[pg_temp.u('b1'), pg_temp.u('b2')] loop
    assert (select count(*) from public.sistemas_material where servicio_id = s) = 141, s::text;
    assert (select count(*) from public.sistemas_material where servicio_id = s and activo and origen = 'sugerido'
              and creado_por is null and de_fabrica = nombre) = 141;
    assert (select count(*) from public.sistemas_material where servicio_id = s and por_revisar) = 47;
    assert (select count(*) from public.sistema_renglones where servicio_id = s) = 618;
    assert (select count(*) from public.sistema_renglones where servicio_id = s and opcional) = 20;
    assert (select count(*) from public.sistema_renglones where servicio_id = s and medida is not null) = 3;
    assert (select count(*) from public.juegos_material where servicio_id = s) = 12;
    assert (select count(*) from public.juego_claves where servicio_id = s) = 36;
    -- Todo sistema con al menos un renglón que viene puesto; las unidades cuadran.
    assert not exists (select from public.sistemas_material x where x.servicio_id = s
                         and not exists (select from public.sistema_renglones r where r.sistema_id = x.id and not r.opcional));
    assert not exists (select from public.sistema_renglones r join public.sistemas_material x on x.id = r.sistema_id
                        where r.servicio_id = s and (r.unidad_id <> x.unidad_id or x.servicio_id <> s));
  end loop;
  -- Los desechables de artroscopia, opcionales.
  assert (select bool_and(r.opcional) from public.sistema_renglones r
            join public.sistemas_material x on x.id = r.sistema_id
           where x.servicio_id = pg_temp.u('b1') and r.nota like 'Desechable: complemento%');
  -- Forma: tipo con exactamente una de clave o juego; un juego no lleva medida; misma clave con la
  -- misma medida (escrita distinto), no; prefijos CIE-9.
  assert pg_temp.error_de(format($q$insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, clave, juego_id, orden)
      values (%L, %L, %L, 'pieza', '060.725.1642', %L, 9)$q$, pg_temp.u('a1'), pg_temp.u('b1'),
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'), pg_temp.juego(pg_temp.u('b1'), 'Tornillería 3.5 completa'))) = '23514';
  assert pg_temp.error_de(format($q$insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, juego_id, orden, medida)
      values (%L, %L, %L, 'juego', %L, 9, '2.0 mm')$q$, pg_temp.u('a1'), pg_temp.u('b1'),
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'), pg_temp.juego(pg_temp.u('b1'), 'Tornillería 3.5 completa'))) = '23514';
  assert pg_temp.error_de(format($q$insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, clave, orden, medida)
      values (%L, %L, %L, 'pieza', '060.046.1263', 9, '2 MM')$q$, pg_temp.u('a1'), pg_temp.u('b1'),
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'))) = '23505';
  -- La medida se compara sin espacios, coma, ceros de sobra ni «mm».
  assert (select bool_and(app.medida_material_comparable(x.a) = x.b)
            from (values ('2.0 mm', '2'), ('2 mm', '2'), ('2,0', '2'), ('2.00MM', '2'), ('1.6 mm', '1.6'), ('1.60', '1.6'),
                         ('10 mm', '10'), ('1.25 mm', '1.25'), ('2.50 x 150 mm', '2.5x150'), ('6 orificios', '6orificios'),
                         ('Rosca Médial', 'roscamedial'), (null, ''), ('  ', '')) x (a, b));
  assert pg_temp.error_de(format($q$update public.sistemas_material set cie9_prefijos = '{7}' where id = %L$q$,
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'))) = '23514';
  assert pg_temp.error_de(format($q$update public.sistemas_material set cie9_prefijos = '{79.3,79.3}' where id = %L$q$,
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'))) = '23514';
  -- Un juego de B no entra en un sistema de A (llave compuesta).
  assert pg_temp.error_de(format($q$insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, juego_id, orden)
      values (%L, %L, %L, 'juego', %L, 9)$q$, pg_temp.u('a1'), pg_temp.u('b1'),
      pg_temp.sistema(pg_temp.u('b1'), 'DHS'), pg_temp.juego(pg_temp.u('b2'), 'Tornillería 3.5 completa'))) = '23503';
end $$;

-- Ids que usan las pruebas (los de A y uno de B).
create temp table ids on commit drop as
  select pg_temp.sistema(pg_temp.u('b1'), 'Clavícula placa gancho') as gancho,
         pg_temp.sistema(pg_temp.u('b1'), 'DHS') as dhs,
         pg_temp.sistema(pg_temp.u('b1'), 'LCA semitendinoso') as lca,
         pg_temp.sistema(pg_temp.u('b2'), 'DHS') as dhs_b,
         pg_temp.juego(pg_temp.u('b1'), 'Tornillería 3.5 completa') as t35,
         pg_temp.juego(pg_temp.u('b1'), 'Tornillería 4.5 completa') as t45,
         pg_temp.juego(pg_temp.u('b2'), 'Tornillería 3.5 completa') as t35_b;
grant select on ids to public;
create temp table foto_b on commit drop as select pg_temp.foto(pg_temp.u('b2')) as foto;
grant select on foto_b to public;

-- ── 1. Quién lee ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert (select count(*) from app.sistemas_material()) = 141;
  assert (select count(*) from public.sistemas_material) = 141, 'la jefa ve los de su servicio';
  assert (select count(*) from public.juegos_material) = 12;
  assert (select sum(sistemas) from app.regiones_sistemas_material()) = 141;
  assert (select count(*) from app.regiones_sistemas_material()) = 25;
  assert (select count(*) from app.juegos_material()) = 12;
end $$;
-- Residente, médico de base (su teléfono) y quirófano leen.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert app.ambito() = 'personal';
  assert (select count(*) from app.sistemas_material()) = 141;
  assert (select count(*) from public.sistema_renglones) = 618;
  assert (select count(*) from app.sistema_material((select gancho from ids))) = 1;
end $$;
select pg_temp.como(pg_temp.u('d4'));
do $$ begin assert (select count(*) from app.sistemas_material()) = 141; end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$
begin
  assert app.ambito() is null, 'un equipo sin persona (1611)';
  assert (select count(*) from public.sistemas_material) = 0;
  assert pg_temp.error_de('select * from app.juegos_material()') = '42501';
end $$;
-- Proveedor, colegiada, kiosko, cuenta sin jefatura y sin sesión: 0 filas y 42501.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert app.ambito() = 'proveedor', 'control: la sesión del proveedor';
  assert (select count(*) from public.sistemas_material) = 0, 'el proveedor no ve sistemas';
  assert (select count(*) from public.sistema_renglones) = 0;
  assert (select count(*) from public.juegos_material) = 0;
  assert (select count(*) from public.juego_claves) = 0;
  assert pg_temp.error_de('select * from app.sistemas_material()') = '42501';
  assert pg_temp.error_de(format('select * from app.sistema_material(%L)', (select dhs from ids))) = '42501';
  assert pg_temp.error_de('select * from app.regiones_sistemas_material()') = '42501';
  assert pg_temp.error_de('select * from app.juegos_material()') = '42501';
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 1)', (select dhs from ids))) = '42501';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''Juego'', array[''060.899.0305''], 0)') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d7'));
do $$
begin
  assert app.ambito() = 'colegiada';
  assert (select count(*) from public.sistemas_material) = 0;
  assert pg_temp.error_de('select * from app.sistemas_material()') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert app.ambito() is null, 'otro equipo sin persona (1611)';
  assert (select count(*) from public.sistemas_material) = 0;
  assert pg_temp.error_de('select * from app.juegos_material()') = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
do $$
begin
  assert (select count(*) from public.sistemas_material) = 0, 'cuenta sin jefatura ni teléfono';
  assert pg_temp.error_de('select * from app.sistemas_material()') = '42501';
end $$;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.sistema_renglones) = 0, 'sin sesión';
  assert pg_temp.error_de('select * from app.regiones_sistemas_material()') = '42501';
end $$;
-- El residente de B no ve los sistemas de A (ni por id).
select pg_temp.como(pg_temp.u('d9'));
do $$
begin
  assert (select count(*) from app.sistemas_material()) = 141;
  assert not exists (select from app.sistemas_material() where id = (select dhs from ids));
  assert not exists (select from app.sistema_material((select dhs from ids))), 'id de A desde B: 0 filas';
  assert not exists (select from public.sistemas_material where servicio_id = pg_temp.u('b1'));
end $$;

-- ── 2. Lecturas: forma, búsqueda, región y juegos ──────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  f record;
  r jsonb;
begin
  select * into f from app.sistema_material((select gancho from ids));
  assert f.nombre = 'Clavícula placa gancho' and f.region = 'clavícula y escápula'
     and f.para = 'fractura de clavícula distal, luxación acromioclavicular' and f.origen = 'sugerido'
     and f.activo and not f.por_revisar and f.cie9_prefijos = '{79.39,79.89,79.19}' and f.version = 1, f::text;
  assert jsonb_array_length(f.renglones) = 2, f.renglones::text;
  r := f.renglones -> 0;
  assert r = jsonb_build_object('tipo', 'pieza', 'clave', '060.425.2932', 'nombre_corto', r ->> 'nombre_corto',
                                'medida', null, 'opcional', false, 'tipo_clave', 'placa',
                                'descripcion', (select n.descripcion_completa from public.claves_material_nacional n
                                                 where n.clave = '060.425.2932'),
                                'nota', null, 'excluida', false), r::text;
  assert r ->> 'nombre_corto' <> '';
  r := f.renglones -> 1;
  assert r - 'claves' = jsonb_build_object('tipo', 'juego', 'juego_id', (select t35 from ids),
                                           'nombre', 'Tornillería 3.5 completa', 'opcional', false,
                                           'nota', null), r::text;
  assert (select array_agg(c ->> 'clave' order by o) from jsonb_array_elements(r -> 'claves') with ordinality x (c, o))
       = array['060.899.0305', '060.899.3291', '060.899.0370'];
  assert (r -> 'claves' -> 0) = jsonb_build_object('clave', '060.899.0305', 'nombre_corto', 'Tornillo cortical 3.5');
  -- Conteos de la lista.
  select * into f from app.sistemas_material() where id = (select dhs from ids);
  assert f.piezas = 6 and f.juegos = 1 and f.region = 'cadera y fémur proximal', f::text;
  -- DHS (Ángel, 22-dic): entran de golpe la placa de cilindro corto, el deslizante, el de bloqueo, el
  -- clavo K de 2.0 mm y la tornillería 4.5; las otras dos placas, a un toque.
  select * into f from app.sistema_material((select dhs from ids));
  assert (select array_agg(coalesce(x ->> 'clave', x ->> 'nombre') || coalesce(' ' || (x ->> 'medida'), '') order by o)
            from jsonb_array_elements(f.renglones) with ordinality y (x, o) where not (x ->> 'opcional')::boolean)
       = array['060.725.6609', '060.899.1428', '060.899.0818', '060.046.1263 2.0 mm', 'Tornillería 4.5 completa'], f.renglones::text;
  assert (select array_agg(x ->> 'clave' order by o)
            from jsonb_array_elements(f.renglones) with ordinality y (x, o) where (x ->> 'opcional')::boolean)
       = array['060.725.5338', '060.725.5486'], f.renglones::text;
  -- Cerclaje obenque: la misma clave en dos medidas; se encuentra como lo diría cada quien.
  select d.* into f from app.sistemas_material('obenque') l, app.sistema_material(l.id) d where l.nombre = 'Cerclaje obenque';
  assert (select array_agg((x ->> 'clave') || coalesce(' ' || (x ->> 'medida'), '') order by o)
            from jsonb_array_elements(f.renglones) with ordinality y (x, o))
       = array['060.046.1263 2.0 mm', '060.046.1263 1.6 mm', '060.046.0315'], f.renglones::text;
  assert cardinality(f.cie9_prefijos) > 0;
  assert (select count(*) from unnest(array['banda de tensión', 'obenque', 'cerclaje', 'olecranon']) q
           where exists (select from app.sistemas_material(q) where nombre = 'Cerclaje obenque')) = 4;
  assert exists (select from app.buscar_claves_material('tornillo de bloqueo del DHS') where clave = '060.899.0818');
  -- Desechables de la artroscopia: opcionales.
  assert (select count(*) from jsonb_array_elements((select renglones from app.sistema_material((select lca from ids)))) x
           where (x ->> 'opcional')::boolean) = 6;
  -- Búsqueda: por nombre (primero), por pieza, por clave y sin acentos; región exacta.
  assert (select nombre from app.sistemas_material('dhs') limit 1) = 'DHS';
  assert exists (select from app.sistemas_material('clavicula gancho') where nombre = 'Clavícula placa gancho');
  assert exists (select from app.sistemas_material('tornilleria 3.5') where nombre = 'Clavícula placa gancho'), 'por el juego';
  assert exists (select from app.sistemas_material('4252932') where nombre = 'Clavícula placa gancho'), 'por la clave';
  assert exists (select from app.sistemas_material('acromioclavicular') where nombre = 'Clavícula placa gancho'), 'por «para»';
  assert not exists (select from app.sistemas_material('zzqxw'));
  assert (select bool_and(region = 'clavícula y escápula') from app.sistemas_material(null, 'clavícula y escápula'));
  assert (select count(*) from app.sistemas_material(null, 'clavícula y escápula'))
       = (select sistemas from app.regiones_sistemas_material() where region = 'clavícula y escápula');
  assert not exists (select from app.sistemas_material(null, 'Clavícula'));
  -- Juegos con sus claves y cuántos sistemas los llevan.
  select * into f from app.juegos_material() where nombre = 'Tornillería 3.5 completa';
  assert jsonb_array_length(f.claves) = 3 and f.sistemas > 1 and f.activo and f.version = 1, f::text;
  assert f.claves -> 0 ? 'tipo_clave';
end $$;

-- ── 3. Escrituras ──────────────────────────────────────────────────────────────────────────────
-- Médico de base, residente y la suplencia vencida: 42501 (también el atajo «Guardar como sistema»
-- del panel de pedir, etapa B: es esta misma función con p_id nulo).
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 1)', (select dhs from ids))) = '42501';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mío', 'mano', null,
      '[{"tipo":"pieza","clave":"060.725.1642"}]', '{}', 0)$q$) = '42501';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 1)', (select dhs from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_guardar_juego_material(%L, ''Otro'', array[''060.899.0305''], 1)', (select t35 from ids))) = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 1)', (select dhs from ids))) = '42501';
end $$;
-- La jefa de A.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  v_id uuid;
  f record;
  n integer;
  pieza constant text := '{"tipo":"pieza","clave":"060.725.1642"}';
begin
  -- Validaciones (22023, con mensaje llano).
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_sistema_material(null, ' dhs ', 'mano', null, '[%s]', '{}', 0)$q$, pieza))
       = 'Ya hay un sistema con ese nombre: «DHS». Ponle otro', 'nombre repetido sin mayúsculas';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Clavícula, placa  GANCHO', 'mano', null, '[%s]', '{}', 0)$q$, pieza)) = '22023', 'nombre repetido sin acentos ni signos';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'X', 'mano', null, '[%s]', '{}', 0)$q$, pieza)) = '22023', 'nombre corto';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, %L, 'mano', null, '[%s]', '{}', 0)$q$, repeat('x', 41), pieza)) = '22023', 'nombre largo';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', '', null, '[%s]', '{}', 0)$q$, pieza)) = '22023', 'región';
  assert pg_temp.mensaje_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.725.1642","opcional":true}]', '{}', 0)$q$)
       = 'Al menos una pieza o un juego tiene que venir puesto', 'todo opcional';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null, '[]', '{}', 0)$q$) = '22023', 'sin renglones';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null, null, '{}', 0)$q$) = '22023', 'renglones nulos';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.999.9999"}]', '{}', 0)$q$) = '22023', 'clave inexistente';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.046.1263","medida":"xxxxxxxxxxxxxxxxxxxxx"}]', '{}', 0)$q$) = '22023', 'medida larga';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.046.1263","medida":2}]', '{}', 0)$q$) = '22023', 'medida que no es texto';
  assert pg_temp.mensaje_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.046.1263","medida":"2.0 mm"},{"tipo":"pieza","clave":"060.046.1263","medida":"2 mm"}]', '{}', 0)$q$)
       = 'La clave 060.046.1263 está dos veces con la misma medida: ponle otra', 'clave y medida repetidas';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"juego","juego_id":"%s","medida":"2.0 mm"}]', '{}', 0)$q$, (select t35 from ids))) = '22023', 'juego con medida';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.725.1642"},{"tipo":"pieza","clave":"0607251642"}]', '{}', 0)$q$) = '22023', 'renglón repetido';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"pieza","clave":"060.725.1642","opcional":"sí"}]', '{}', 0)$q$) = '22023', 'opcional no booleano';
  assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[{"tipo":"instrumental","clave":"060.725.1642"}]', '{}', 0)$q$) = '22023', 'tipo desconocido';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[%s,{"tipo":"juego","juego_id":"%s"}]', '{}', 0)$q$, pieza, (select t35_b from ids))) = '22023', 'juego de la vecina';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null,
      '[%s,{"tipo":"juego","juego_id":"no-es-uuid"}]', '{}', 0)$q$, pieza)) = '22023', 'juego inválido';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null, '[%s]', '{7}', 0)$q$, pieza)) = '22023', 'CIE-9 inválido';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null, '[%s]', '{79.123}', 0)$q$, pieza)) = '22023', 'CIE-9 largo';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Mano propia', 'mano', null, '[%s]', '{79.3," 79.3"}', 0)$q$, pieza)) = '22023', 'CIE-9 repetido';
  assert pg_temp.error_de(format('select app.fn_guardar_sistema_material(null, ''Mano propia'', ''mano'', null, ''[%s]'', %L, 0)',
      pieza, (select array_agg(g::text) from generate_series(10, 30) g))) = '22023', 'más de 20 prefijos';
  assert (select count(*) from public.sistemas_material) = 141, 'nada se creó con datos inválidos';

  -- Crear uno propio (del catálogo, con un juego y una opcional) con prefijos CIE-9.
  v_id := app.fn_guardar_sistema_material(null, '  Mano   propia ', 'mano', 'fracturas de metacarpianos',
    format('[{"tipo":"pieza","clave":"060.725.1642"},
             {"tipo":"juego","juego_id":"%s"},
             {"tipo":"pieza","clave":"060.046.1263","medida":"1.6 mm","opcional":true,"nota":"si hace falta"}]', (select t35 from ids))::jsonb,
    array[' 79.3', '79. 34', '81'], 0);
  select * into f from app.sistema_material(v_id);
  assert f.nombre = 'Mano propia' and f.origen = 'propio' and f.region = 'mano' and f.version = 1
     and f.cie9_prefijos = array['79.3', '79.34', '81'] and jsonb_array_length(f.renglones) = 3, f::text;
  assert (f.renglones -> 1 ->> 'tipo') = 'juego' and (f.renglones -> 2 ->> 'nota') = 'si hace falta'
     and (f.renglones -> 2 ->> 'opcional')::boolean and (f.renglones -> 2 ->> 'medida') = '1.6 mm';
  -- La misma clave en otra medida es otro renglón; reescribir «1.6 mm» como «1.60 mm» es el mismo;
  -- quitar una medida no toca la otra. Fuera del rango del catálogo no se rechaza.
  n := (select count(*) from public.sistema_renglones where sistema_id = v_id);
  perform app.fn_guardar_sistema_material(v_id, 'Mano propia', 'mano', null,
    '[{"tipo":"pieza","clave":"060.046.1263","medida":"2.0 mm"},{"tipo":"pieza","clave":"060.046.1263","medida":"1.60 mm"},
      {"tipo":"pieza","clave":"060.046.1263"},{"tipo":"pieza","clave":"060.046.1263","medida":"9 mm","opcional":true}]',
    array['79.3', '79.34', '81'], 1);
  assert (select array_agg(x ->> 'medida' order by o) from jsonb_array_elements((select renglones from app.sistema_material(v_id)))
            with ordinality y (x, o)) is not distinct from array['2.0 mm', '1.60 mm', null, '9 mm'];
  assert (select count(*) from public.sistema_renglones where sistema_id = v_id) = n + 3, 'reusa el renglón de 1.6';
  perform app.fn_guardar_sistema_material(v_id, 'Mano propia', 'mano', null,
    '[{"tipo":"pieza","clave":"060.046.1263","medida":"1.6 mm"}]', array['79.3', '79.34', '81'], 2);
  assert (select array_agg(medida) from public.sistema_renglones where sistema_id = v_id and activo) = array['1.6 mm'];
  assert (select version from app.sistema_material(v_id)) = 3;
  assert (select creado_por from public.sistemas_material where id = v_id) = pg_temp.u('e1');
  assert (select cie9_prefijos from app.sistemas_material('mano propia') where id = v_id) = array['79.3', '79.34', '81'];

  -- Editar uno sugerido: renombrar, quitar el juego, cambiar el orden. No se borra
  -- nada: el renglón quitado queda inactivo. Guardarlo lo da por revisado.
  n := (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids));
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(%L, 'DHS de A', 'cadera', null,
      '[{"tipo":"pieza","clave":"060.725.5338"}]', '{}', 7)$q$, (select dhs from ids))) = 'PT409', 'choque de versión';
  perform app.fn_guardar_sistema_material((select dhs from ids), 'DHS de A', 'cadera y fémur proximal', null,
    '[{"tipo":"pieza","clave":"060.899.1428"},{"tipo":"pieza","clave":"060.725.5338"}]',
    '{79.15}', 1);
  select * into f from app.sistema_material((select dhs from ids));
  assert f.nombre = 'DHS de A' and f.version = 2 and not f.por_revisar and f.para is null
     and f.cie9_prefijos = '{79.15}', f::text;
  assert (select array_agg(x ->> 'clave' order by o) from jsonb_array_elements(f.renglones) with ordinality y (x, o))
       = array['060.899.1428', '060.725.5338'];
  assert (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids)) = n, 'guardar con renglones quitados no borra filas';
  assert (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids) and not activo) = n - 2;
  assert (select origen from public.sistemas_material where id = (select dhs from ids)) = 'sugerido';
  assert (select de_fabrica from public.sistemas_material where id = (select dhs from ids)) = 'DHS';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(%L, 'Mano propia', 'cadera', null,
      '[{"tipo":"pieza","clave":"060.725.5338"}]', '{}', 2)$q$, (select dhs from ids))) = '22023', 'renombrar a un nombre ocupado';
  -- Volver a poner el juego lo reactiva (la misma fila).
  perform app.fn_guardar_sistema_material((select dhs from ids), 'DHS de A', 'cadera y fémur proximal', null,
    format('[{"tipo":"pieza","clave":"060.899.1428"},{"tipo":"juego","juego_id":"%s"}]', (select t45 from ids))::jsonb,
    '{79.15}', 2);
  assert (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids)) = n;
  assert (select activo from public.sistema_renglones where sistema_id = (select dhs from ids) and juego_id = (select t45 from ids));
  assert (select piezas = 1 and juegos = 1 and version = 3 from app.sistemas_material() where id = (select dhs from ids));

  -- Un id de la vecina: 42501 (no se toca).
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(%L, 'DHS ajeno', 'cadera', null,
      '[{"tipo":"pieza","clave":"060.725.5338"}]', '{}', 1)$q$, (select dhs_b from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 1)', (select dhs_b from ids))) = '42501';
  assert pg_temp.error_de(format('select app.fn_guardar_juego_material(%L, ''Juego ajeno'', array[''060.899.0305''], 1)', (select t35_b from ids))) = '42501';

  -- Desactivar y reactivar.
  assert pg_temp.error_de(format('select app.fn_activar_sistema_material(%L, false, 7)', (select gancho from ids))) = 'PT409';
  assert app.fn_activar_sistema_material((select gancho from ids), false, 1) = 2;
  assert not (select activo from app.sistema_material((select gancho from ids)));
  assert (select count(*) from app.sistemas_material()) = 142, 'la jefa ve el inactivo';
  assert app.fn_activar_sistema_material((select gancho from ids), false, 2) = 2, 'sin cambios, la misma versión';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert not exists (select from app.sistema_material((select gancho from ids))), 'el residente no ve el inactivo';
  assert not exists (select from app.sistemas_material() where id = (select gancho from ids));
  assert (select count(*) from app.sistemas_material()) = 141;
  assert (select count(*) from public.sistemas_material) = 141;
  assert (select sum(sistemas) from app.regiones_sistemas_material()) = 141;
  -- Ve lo que guardó su jefatura.
  assert (select nombre from app.sistema_material((select dhs from ids))) = 'DHS de A';
  assert (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids)) = 2, 'no ve los renglones quitados';
end $$;
-- El suplente vigente reactiva.
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert app.fn_activar_sistema_material((select gancho from ids), true, 2) = 3;
  assert (select actualizado_por from public.sistemas_material where id = (select gancho from ids)) = pg_temp.u('c5');
end $$;

-- Juegos.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  v_id uuid;
  f record;
begin
  assert pg_temp.mensaje_de('select app.fn_guardar_juego_material(null, ''Juego vacío'', ''{}'', 0)')
       = 'Un juego completo no puede quedar vacío: agrégale al menos una pieza', 'juego vacío';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''Juego nulo'', null, 0)') = '22023';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''Juego'', array[''060.999.9999''], 0)') = '22023', 'clave inexistente';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''Juego'', array[''060.899.0305'', ''0608990305''], 0)') = '22023', 'clave repetida';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''tornilleria 3,5 COMPLETA'', array[''060.899.0305''], 0)') = '22023', 'nombre repetido';
  assert pg_temp.error_de('select app.fn_guardar_juego_material(null, ''J'', array[''060.899.0305''], 0)') = '22023', 'nombre corto';
  -- Crear y editar.
  v_id := app.fn_guardar_juego_material(null, 'Minifragmentos completos', array['060.899.0495', '0608990321'], 0);
  select * into f from app.juegos_material() where id = v_id;
  assert f.nombre = 'Minifragmentos completos' and f.sistemas = 0 and f.version = 1
     and (select array_agg(c ->> 'clave' order by o) from jsonb_array_elements(f.claves) with ordinality x (c, o))
         = array['060.899.0495', '060.899.0321'], f::text;
  assert pg_temp.error_de(format('select app.fn_guardar_juego_material(%L, ''Minifragmentos'', array[''060.899.0321''], 9)', v_id)) = 'PT409';
  perform app.fn_guardar_juego_material(v_id, 'Minifragmentos 2.0 y 2.7', array['060.899.0321'], 1);
  select * into f from app.juegos_material() where id = v_id;
  assert f.nombre = 'Minifragmentos 2.0 y 2.7' and f.version = 2 and jsonb_array_length(f.claves) = 1, f::text;
  assert (select count(*) from public.juego_claves where juego_id = v_id) = 2, 'la clave quitada no se borra';
  assert (select count(*) from public.juego_claves where juego_id = v_id and activo) = 1;
  -- Editar un juego de fábrica cambia lo que incluye en cada sistema que lo lleva.
  perform app.fn_guardar_juego_material((select t35 from ids), 'Tornillería 3.5 completa',
    array['060.899.0305', '060.899.0370'], 1);
  assert jsonb_array_length((select renglones -> 1 -> 'claves' from app.sistema_material((select gancho from ids)))) = 2;
  -- Un juego vacío no se guarda (la edición tampoco).
  assert pg_temp.error_de(format('select app.fn_guardar_juego_material(%L, ''Tornillería 3.5 completa'', ''{}'', 2)', (select t35 from ids))) = '22023';
end $$;
-- El residente no ve la clave quitada del juego.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select count(*) from public.juego_claves where juego_id = (select t35 from ids)) = 2;
end $$;

-- ── 4. Siembra: idempotente, no pisa, no cruza unidades; servicio nuevo ────────────────────────
reset role;
do $$
begin
  assert (select foto from foto_b) = pg_temp.foto(pg_temp.u('b2')), 'nada de lo de A tocó a B';
  -- Lo editado de A, antes de volver a sembrar.
  assert app.sembrar_sistemas_material(pg_temp.u('b1')) = 0, 'volver a sembrar no crea nada';
  assert app.sembrar_sistemas_material(pg_temp.u('b2')) = 0;
  assert (select count(*) from public.sistemas_material where servicio_id = pg_temp.u('b1')) = 142;
  assert (select count(*) from public.sistemas_material where servicio_id = pg_temp.u('b1') and de_fabrica is not null) = 141;
  assert (select count(*) from public.juegos_material where servicio_id = pg_temp.u('b1')) = 13;
  assert (select nombre from public.sistemas_material where id = (select dhs from ids)) = 'DHS de A', 'no pisa el nombre';
  assert (select count(*) from public.sistema_renglones where sistema_id = (select dhs from ids) and activo) = 2, 'no revive renglones quitados';
  assert (select count(*) from public.juego_claves where juego_id = (select t35 from ids) and activo) = 2, 'no revive claves quitadas';
  assert (select foto from foto_b) = pg_temp.foto(pg_temp.u('b2')), 'sembrar A y B no cambia B';
  assert pg_temp.error_de('select app.sembrar_sistemas_material(''00000000-0000-0000-0000-000000000000'')') = '22023';
end $$;
-- Un sistema desactivado sigue desactivado tras sembrar; uno renombrado no se duplica.
do $$
begin
  update public.sistemas_material set activo = false where id = (select lca from ids);
  perform app.sembrar_sistemas_material(pg_temp.u('b1'));
  assert not (select activo from public.sistemas_material where id = (select lca from ids));
  assert (select count(*) from public.sistemas_material where servicio_id = pg_temp.u('b1')) = 142;
end $$;
-- Un servicio nuevo (otra unidad) recibe los suyos al crearse.
do $$
begin
  insert into public.unidades (id, nombre) values (pg_temp.u('a3'), 'Hospital de prueba C');
  insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.u('b3'), pg_temp.u('a3'), 'Ortopedia C', 'ortopedia');
  assert (select count(*) from public.sistemas_material where servicio_id = pg_temp.u('b3')) = 141, 'un servicio nuevo recibe sus sistemas';
  assert (select count(*) from public.sistema_renglones where servicio_id = pg_temp.u('b3')) = 618;
  assert (select count(*) from public.juegos_material where servicio_id = pg_temp.u('b3')) = 12;
  assert (select bool_and(unidad_id = pg_temp.u('a3')) from public.sistemas_material where servicio_id = pg_temp.u('b3'));
  assert not exists (select from public.sistema_renglones r join public.juegos_material j on j.id = r.juego_id
                      where r.servicio_id = pg_temp.u('b3') and j.servicio_id <> pg_temp.u('b3'));
end $$;

-- ── 5. Nada se borra ni se escribe directo ─────────────────────────────────────────────────────
create temp table foto_a on commit drop as select pg_temp.foto(pg_temp.u('b1')) as foto;
grant select on foto_a to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de('delete from public.sistemas_material') = '42501';
  assert pg_temp.error_de('delete from public.sistema_renglones') = '42501';
  assert pg_temp.error_de('delete from public.juegos_material') = '42501';
  assert pg_temp.error_de('delete from public.juego_claves') = '42501';
  assert pg_temp.error_de('update public.sistemas_material set activo = false') = '42501';
  assert pg_temp.error_de('update public.sistema_renglones set opcional = false') = '42501';
  assert pg_temp.error_de('update public.juegos_material set nombre = ''x''') = '42501';
  assert pg_temp.error_de(format($q$insert into public.juegos_material (unidad_id, servicio_id, nombre)
      values (%L, %L, 'Directo')$q$, pg_temp.u('a1'), pg_temp.u('b1'))) = '42501';
end $$;
reset role;
do $$
begin
  assert (select foto from foto_a) = pg_temp.foto(pg_temp.u('b1')), 'nada cambió';
  -- Cada cambio de la jefatura quedó en la bitácora, con quién.
  assert exists (select from auditoria.cambios where tabla = 'public.sistemas_material'
                   and registro_id = (select dhs from ids) and operacion = 'U');
  assert exists (select from auditoria.cambios where tabla = 'public.juego_claves' and servicio_id = pg_temp.u('b1')
                   and operacion = 'U');
end $$;

rollback;
