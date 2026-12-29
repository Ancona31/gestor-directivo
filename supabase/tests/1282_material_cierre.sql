-- Pruebas del cierre de pendientes de Material (1270, 1274, 1275, 1279 y 1282). Dos unidades: A
-- (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina). Empresas, números de contrato y
-- precios inventados; las claves son del catálogo nacional público. Fechas relativas a hoy (h).
-- 0. Privilegios y forma: quién ejecuta cada función nueva; disparadores.
-- 1. Excel → aviso: aplicar un Excel que le quita claves a otro proveedor deja la fila correcta en
--    material_cambios_proveedor; deshacer la carga, la contraria; la lectura de la jefatura (por
--    contrato y la de la pantalla, neta).
-- 2. Desactivar y reactivar un contrato (desde hoy, nada se borra; no se cambia desactivado; ni
--    Excel ni grupos; próximo y en extensión).
-- 3. Quitar una sola clave y volver a ponerla.
-- 4. Desactivar y reactivar un proveedor (no con contrato vivo; sin contratos nuevos).
-- 5. Juego completo desactivado: no se ofrece, no rompe los sistemas que lo llevan.
-- 6. Prefijos CIE-9 de fábrica: el servicio nuevo los trae; no pisa lo editado.
-- 7. La vecina B: no ve ni toca nada de A.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
set constraints public.avisar_cambio_proveedor deferred;
-- Esta prueba necesita los sistemas y juegos de fábrica (y sus prefijos CIE-9).
set local app.sin_siembra_material = 'off';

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
language sql as $$ select ('00000000-0000-0000-0000-0000001052' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1332-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(dias integer default 0) returns date
language sql security definer set search_path = pg_catalog, public as $$ select app.hoy_del_servicio(pg_temp.u('b1')) + dias $$;
create or replace function pg_temp.desc_de(cla text) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select descripcion_completa from public.claves_material_nacional where clave = cla
$$;
create or replace function pg_temp.contrato(servicio uuid, num text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.contratos_material where servicio_id = servicio and numero = num
$$;
create or replace function pg_temp.empresa_de(servicio uuid, nom text) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.empresas_proveedoras where servicio_id = servicio and nombre = nom
$$;
create or replace function pg_temp.version_contrato(id uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select version from public.contratos_material c where c.id = version_contrato.id
$$;
create or replace function pg_temp.version_empresa(id uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select version from public.empresas_proveedoras e where e.id = version_empresa.id
$$;
create or replace function pg_temp.fila(contrato uuid, cla text) returns public.contrato_claves
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.contrato_claves where contrato_id = contrato and clave = cla
$$;
create or replace function pg_temp.empresa(id uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce((select nombre from public.empresas_proveedoras e where e.id = empresa.id), '-')
$$;
create or replace function pg_temp.quien(servicio uuid, cla text, fecha date) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce(empresa, '-') || case when en_extension then ' (extensión)' else '' end
    from app.proveedores_de_claves(servicio, array[cla], fecha)
$$;
-- Los avisos nuevos de un servicio desde la última vez (como al confirmar), en texto:
-- «claves|desde|hasta|anterior→nueva|motivo», días relativos a hoy.
create temp table vistos (id uuid primary key) on commit drop;
grant all on vistos to public;
create or replace function pg_temp.nuevos(servicio uuid) returns text[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v text[];
begin
  set constraints public.avisar_cambio_proveedor immediate;
  set constraints public.avisar_cambio_proveedor deferred;
  select coalesce(array_agg(format('%s|%s|%s|%s→%s|%s', array_to_string(m.claves, ','),
                                   m.vigente_desde - pg_temp.h(),
                                   coalesce((m.vigente_hasta - pg_temp.h())::text, '∞'),
                                   pg_temp.empresa(m.empresa_anterior), pg_temp.empresa(m.empresa_nueva),
                                   m.motivo)
                            order by m.vigente_desde, m.vigente_hasta nulls last, m.claves), '{}')
    into v
    from public.material_cambios_proveedor m
   where m.servicio_id = servicio and not exists (select from vistos x where x.id = m.id);
  insert into vistos select m.id from public.material_cambios_proveedor m
   where m.servicio_id = servicio on conflict do nothing;
  return v;
end $$;
-- Lo que lee la jefatura (app.cambios_proveedor_material), en texto.
create or replace function pg_temp.avisos(contrato uuid default null) returns text[]
language sql as $$
  select coalesce(array_agg(format('%s|%s|%s|%s→%s',
                                   (select string_agg(x ->> 'clave', ',' order by x ->> 'clave') from jsonb_array_elements(c.claves) x),
                                   c.vigente_desde - pg_temp.h(),
                                   coalesce((c.vigente_hasta - pg_temp.h())::text, '∞'),
                                   coalesce(c.anterior, '-'), coalesce(c.nueva, '-'))
                            order by c.vigente_desde, c.anterior nulls first, c.nueva nulls first), '{}')
    from app.cambios_proveedor_material(contrato) c
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1); médico de base c4 (teléfono d4).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 2) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10520004');
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
grant execute on all functions in schema pg_temp to public;

-- El Excel de Traumasur: el grupo 3 entero de Ortomédica y una clave suelta de su grupo 7.
create temp table excel on commit drop as
select jsonb_build_array(
  jsonb_build_object('fila', 8, 'clave_excel', '060.725.1642', 'clave', '060.725.1642', 'grupo', 'Grupo 3 · Placas y tornillos', 'descripcion', pg_temp.desc_de('060.725.1642'), 'precio', 1100),
  jsonb_build_object('fila', 9, 'clave_excel', '060.899.0305', 'clave', '060.899.0305', 'grupo', 'Grupo 3 · Placas y tornillos', 'descripcion', pg_temp.desc_de('060.899.0305'), 'precio', 45),
  jsonb_build_object('fila', 10, 'clave_excel', '060.899.0370', 'clave', '060.899.0370', 'grupo', 'Grupo 3 · Placas y tornillos', 'descripcion', pg_temp.desc_de('060.899.0370'), 'precio', 50)
) as renglones;
grant select on excel to public;
create temp table archivo on commit drop as
select jsonb_build_object('nombre', 'anexo-prueba-1332.xlsx', 'hoja', 'Anexo', 'fila_encabezado', 3,
                          'acomodo', jsonb_build_object('hoja', 'Anexo', 'fila', 3, 'clave', 'B',
                                                        'descripcion', 'C', 'grupo', 'A', 'precio', 'D')) as archivo;
grant select on archivo to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
  t text;
begin
  foreach f in array array['app.fn_activar_empresa_proveedora(uuid, boolean, integer, jsonb, uuid)',
                           'app.fn_activar_contrato_material(uuid, boolean, integer, jsonb, uuid)',
                           'app.fn_quitar_clave_contrato(uuid, integer, jsonb, uuid)',
                           'app.fn_reponer_clave_contrato(uuid, integer, jsonb, uuid)',
                           'app.fn_activar_juego_material(uuid, boolean, integer, jsonb, uuid)',
                           'app.cambios_proveedor_material(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f;
  end loop;
  foreach f in array array['app.cie9_de_fabrica(text)', 'app.sembrar_cie9_material(uuid)',
                           'app.material_contrato_desactivado()', 'app.cie9_de_sistema_sugerido()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach t in array array['public.contratos_material', 'public.contrato_grupos', 'public.contrato_claves',
                           'public.importaciones_contrato'] loop
    assert exists (select from pg_trigger where tgrelid = t::regclass and tgname = 'contrato_desactivado'), t;
  end loop;
  -- El aviso mira también desactivado_en.
  assert (select bool_and(pg_get_triggerdef(oid) like '%desactivado_en%') from pg_trigger
           where tgrelid = 'public.contratos_material'::regclass
             and tgname in ('reparto_antes', 'avisar_cambio_proveedor'));
  assert (select count(*) from pg_trigger where tgrelid = 'public.contratos_material'::regclass
             and tgname in ('reparto_antes', 'avisar_cambio_proveedor')) = 2;
end $$;

-- ── 6. Prefijos CIE-9 de fábrica ──────────────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('b1');
  b uuid := pg_temp.u('b2');
begin
  -- Los dos servicios nacieron con sus 141 sistemas sugeridos, cada uno con sus prefijos.
  assert (select count(*) from public.sistemas_material where servicio_id = a and origen = 'sugerido'
            and cardinality(cie9_prefijos) > 0) = 141;
  assert (select count(*) from public.sistemas_material where servicio_id = b and origen = 'sugerido'
            and cardinality(cie9_prefijos) > 0) = 141;
  assert (select cie9_prefijos from public.sistemas_material where servicio_id = a and de_fabrica = 'DHS')
       = '{79.35,79.15,78.55}';
  assert (select version from public.sistemas_material where servicio_id = a and de_fabrica = 'DHS') = 1,
         'nacen así, sin una versión de más';
  -- Lo editado no se pisa; lo vacío se vuelve a llenar; B no se toca.
  update public.sistemas_material set cie9_prefijos = '{79.3}' where servicio_id = a and de_fabrica = 'DHS';
  update public.sistemas_material set cie9_prefijos = '{}' where servicio_id = a and de_fabrica = 'Clavícula 3.5';
  update public.sistemas_material set cie9_prefijos = '{}' where servicio_id = b and de_fabrica = 'Clavícula 3.5';
  assert app.sembrar_cie9_material(a) = 1;
  assert (select cie9_prefijos from public.sistemas_material where servicio_id = a and de_fabrica = 'DHS') = '{79.3}';
  assert (select cie9_prefijos from public.sistemas_material where servicio_id = a and de_fabrica = 'Clavícula 3.5')
       = '{79.39,79.19,78.51}';
  assert (select cie9_prefijos from public.sistemas_material where servicio_id = b and de_fabrica = 'Clavícula 3.5') = '{}',
         'sembrar A no toca B';
  assert app.sembrar_cie9_material(a) = 0, 'idempotente';
  assert app.sembrar_cie9_material(b) = 1;
  -- Un sistema propio no recibe nada.
  assert app.cie9_de_fabrica('Sistema propio cualquiera') is null;
  assert pg_temp.error_de(format('select app.sembrar_cie9_material(%L)', gen_random_uuid())) = '22023';
end $$;

set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));

-- ── 1. Excel → aviso ───────────────────────────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('b1');
  orto uuid;
  tra uuid;
  r record;
  v text[];
  imp public.importaciones_contrato;
  pista text;
begin
  -- Ortomédica [h-100, h+200]: grupo 3 (dos claves) y grupo 7 (una).
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-OST-1332-001', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(200)),
    '[{"nombre":"Grupo 3 · Placas y tornillos","claves":["060.725.1642","060.899.0305"]},
      {"nombre":"Grupo 7 · Tornillería","claves":["060.899.0370"]}]');
  orto := pg_temp.contrato(a, 'LP-OST-1332-001');
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|-100|∞|-→Ortomédica Ficticia|Contrato nuevo, grupo agregado, clave agregada'], v::text;
  -- Traumasur [h+10, h+200], sin nada todavía: no cambia quién trae nada.
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Traumasur Ficticia"}',
    jsonb_build_object('numero', 'LP-TRA-1332-002', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(10), 'vigente_hasta', pg_temp.h(200)), '[]');
  tra := pg_temp.contrato(a, 'LP-TRA-1332-002');
  assert pg_temp.nuevos(a) = '{}';

  -- El Excel de Traumasur trae el grupo 3 y, en él, la clave del grupo 7: «Pasarlo a este
  -- proveedor». La clave que viene de otro grupo se pregunta aparte: no cambia de proveedor sin
  -- que se vea (Project Manager, 27 dic; 1422). Sin contestarla no se guarda nada.
  assert (select string_agg(id, ' ' order by id) from app.cotejo_excel_material(tra, (select renglones from excel), '{}') where pendiente)
       = 'g:grupo 3 placas y tornillos k:060.899.0370', 'la clave que viene del grupo 7 se pregunta aparte';
  begin
    perform app.fn_aplicar_excel_material(tra, pg_temp.version_contrato(tra), gen_random_uuid(),
      (select archivo from archivo), (select renglones from excel), '{"g:grupo 3 placas y tornillos":{"decision":"pasar"}}');
    raise exception 'sin decidir la clave no se aplica';
  exception when invalid_parameter_value then
    get stacked diagnostics pista = pg_exception_hint;
    assert pista = 'faltan_decisiones', pista;
  end;
  assert pg_temp.quien(a, '060.899.0370', pg_temp.h(10)) = 'Ortomédica Ficticia', 'y sigue con el suyo';
  select * into r from app.fn_aplicar_excel_material(tra, pg_temp.version_contrato(tra), gen_random_uuid(),
    (select archivo from archivo), (select renglones from excel),
    '{"g:grupo 3 placas y tornillos":{"decision":"pasar"},"k:060.899.0370":{"decision":"pasar"}}');
  -- Una fila: las tres claves pasan de Ortomédica a Traumasur desde el inicio de su contrato.
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|10|∞|Ortomédica Ficticia→Traumasur Ficticia|Pasado a otro proveedor, grupo agregado, clave agregada'], v::text;
  assert pg_temp.quien(a, '060.899.0370', pg_temp.h(9)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.899.0370', pg_temp.h(10)) = 'Traumasur Ficticia';
  -- La jefatura lo lee: por contrato (lo de su última escritura; en esta prueba todo es una sola
  -- transacción, así que trae también el alta) y en la pantalla.
  assert '060.725.1642,060.899.0305,060.899.0370|10|∞|Ortomédica Ficticia→Traumasur Ficticia' = any (pg_temp.avisos(tra));
  v := pg_temp.avisos();
  assert v = array['060.725.1642,060.899.0305,060.899.0370|-100|∞|-→Ortomédica Ficticia',
                   '060.725.1642,060.899.0305,060.899.0370|10|∞|Ortomédica Ficticia→Traumasur Ficticia'], v::text;
  assert (select quien = 'Jefa Ortopedia A' and motivo like 'Pasado a otro proveedor%'
               and jsonb_array_length(claves) = 3 and claves -> 0 ? 'nombre_corto'
            from app.cambios_proveedor_material() where vigente_desde = pg_temp.h(10));

  -- Deshacer la carga: la contraria.
  select * into imp from public.importaciones_contrato where id = r.importacion_id;
  perform app.fn_deshacer_excel_material(imp.id, imp.version);
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|10|∞|Traumasur Ficticia→Ortomédica Ficticia|Clave quitada, grupo quitado, grupo recuperado, clave recuperada'], v::text;
  assert pg_temp.quien(a, '060.899.0370', pg_temp.h(10)) = 'Ortomédica Ficticia';
  -- En la pantalla, neto: ida y vuelta no es cambio.
  v := pg_temp.avisos();
  assert v = array['060.725.1642,060.899.0305,060.899.0370|-100|∞|-→Ortomédica Ficticia'], v::text;
end $$;

-- ── 2. Desactivar y reactivar un contrato ──────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('b1');
  orto uuid := pg_temp.contrato(a, 'LP-OST-1332-001');
  tra uuid := pg_temp.contrato(a, 'LP-TRA-1332-002');
  ver integer;
  v text[];
  n integer;
begin
  n := (select count(*) from public.contrato_claves where contrato_id = orto);
  -- Versión vieja: nada.
  assert pg_temp.pista_de(format('select app.fn_activar_contrato_material(%L, false, %s)', orto, pg_temp.version_contrato(orto) + 5))
       = 'PT409:conflicto_version';
  ver := app.fn_activar_contrato_material(orto, false, pg_temp.version_contrato(orto));
  assert ver = pg_temp.version_contrato(orto);
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|0|∞|Ortomédica Ficticia→-|Contrato desactivado'], v::text;
  -- Desde hoy: lo de antes se queda en la historia.
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(-1)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h()) = '-';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(300)) = '-', 'ni en extensión';
  assert (select count(*) from public.contrato_claves where contrato_id = orto) = n, 'nada se borra';
  assert (select c ->> 'estado' = 'desactivado' and c ->> 'desactivado_en' = pg_temp.h()::text
            from app.empresa_proveedora(pg_temp.empresa_de(a, 'Ortomédica Ficticia')) e,
                 jsonb_array_elements(e.contratos) c);
  -- Otra vez: no hace nada.
  assert app.fn_activar_contrato_material(orto, false, ver) = ver;
  assert pg_temp.nuevos(a) = '{}';
  -- Un contrato desactivado no se cambia: datos, grupos, claves, Excel.
  assert pg_temp.error_de(format($q$select app.fn_guardar_contrato_material(%L, 'LP-OST-1332-001', 2026, %L, %L, null, null, null, %s)$q$,
      orto, pg_temp.h(-100), pg_temp.h(200), ver)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_agregar_grupos_contrato(%L, '[{"nombre":"Grupo 9","claves":["060.725.1741"]}]', %s)$q$, orto, ver)) = '22023';
  assert pg_temp.error_de(format('select app.fn_quitar_clave_contrato(%L, %s)', (pg_temp.fila(orto, '060.725.1642')).id, ver)) = '22023';
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), (select archivo from archivo), (select renglones from excel), %L)',
      orto, ver, '{}')) = '22023';
  -- Reactivar: vuelve a traer lo suyo.
  ver := app.fn_activar_contrato_material(orto, true, ver);
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|0|∞|-→Ortomédica Ficticia|Contrato reactivado'], v::text;
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h()) = 'Ortomédica Ficticia';
  -- Reactivar cuando otro lo tomó mientras: no.
  ver := app.fn_activar_contrato_material(orto, false, ver);
  perform pg_temp.nuevos(a);
  perform app.fn_agregar_grupos_contrato(tra, '[{"nombre":"Grupo 7 · Tornillería","claves":["060.899.0370"]}]', pg_temp.version_contrato(tra));
  perform pg_temp.nuevos(a);
  assert pg_temp.pista_de(format('select app.fn_activar_contrato_material(%L, true, %s)', orto, ver)) = '22023:exclusividad';
  perform app.fn_quitar_grupo_contrato((select id from public.contrato_grupos where contrato_id = tra and activo), pg_temp.version_contrato(tra));
  ver := app.fn_activar_contrato_material(orto, true, ver);
  perform pg_temp.nuevos(a);

  -- Un contrato próximo desactivado nunca trajo nada.
  perform app.fn_agregar_contrato_material(pg_temp.empresa_de(a, 'Traumasur Ficticia'), null,
    jsonb_build_object('numero', 'LP-TRA-1332-003', 'anio', extract(year from pg_temp.h(300))::int,
                       'vigente_desde', pg_temp.h(300), 'vigente_hasta', pg_temp.h(400)),
    '[{"nombre":"Grupo 9 · Radio distal","claves":["060.725.1741"]}]');
  perform pg_temp.nuevos(a);
  perform app.fn_activar_contrato_material(pg_temp.contrato(a, 'LP-TRA-1332-003'), false,
                                           pg_temp.version_contrato(pg_temp.contrato(a, 'LP-TRA-1332-003')));
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1741|300|∞|Traumasur Ficticia→-|Contrato desactivado'], v::text;
  assert pg_temp.quien(a, '060.725.1741', pg_temp.h(350)) = '-';
end $$;

-- En extensión: desactivarlo termina la extensión hoy.
do $$
declare
  a uuid := pg_temp.u('b1');
  ext uuid;
  v text[];
begin
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-IMP-1332-004', 'anio', extract(year from pg_temp.h(-200))::int,
                       'vigente_desde', pg_temp.h(-200), 'vigente_hasta', pg_temp.h(-20)),
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]');
  ext := pg_temp.contrato(a, 'LP-IMP-1332-004');
  perform pg_temp.nuevos(a);
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h()) = 'Implantes Ficticios (extensión)';
  perform app.fn_activar_contrato_material(ext, false, pg_temp.version_contrato(ext));
  v := pg_temp.nuevos(a);
  assert v = array['060.211.1718|0|∞|Implantes Ficticios→-|Contrato desactivado'], v::text;
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h(-1)) = 'Implantes Ficticios (extensión)';
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h()) = '-';
end $$;

-- ── 3. Quitar una sola clave ───────────────────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('b1');
  orto uuid := pg_temp.contrato(a, 'LP-OST-1332-001');
  k public.contrato_claves := pg_temp.fila(pg_temp.contrato(a, 'LP-OST-1332-001'), '060.899.0305');
  ver integer;
  v text[];
begin
  assert pg_temp.pista_de(format('select app.fn_quitar_clave_contrato(%L, %s)', k.id, pg_temp.version_contrato(orto) + 9))
       = 'PT409:conflicto_version';
  ver := app.fn_quitar_clave_contrato(k.id, pg_temp.version_contrato(orto));
  assert ver = pg_temp.version_contrato(orto);
  v := pg_temp.nuevos(a);
  assert v = array['060.899.0305|0|∞|Ortomédica Ficticia→-|Clave quitada'], v::text;
  assert pg_temp.quien(a, '060.899.0305', pg_temp.h(-1)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.899.0305', pg_temp.h()) = '-';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h()) = 'Ortomédica Ficticia', 'las demás siguen';
  -- La pantalla del grupo la dice «quitada» (nadie la trae desde ese día).
  assert (select (x ->> 'quitada')::boolean and x ->> 'pasa_en' = pg_temp.h()::text
            from app.grupo_contrato_material(k.grupo_id) g, jsonb_array_elements(g.claves) x
           where x ->> 'clave' = '060.899.0305');
  assert (select not (x ->> 'quitada')::boolean
            from app.grupo_contrato_material(k.grupo_id) g, jsonb_array_elements(g.claves) x
           where x ->> 'clave' = '060.725.1642');
  assert pg_temp.error_de(format('select app.fn_quitar_clave_contrato(%L, %s)', k.id, ver)) = '22023', 'ya quitada';
  -- Volver a ponerla.
  ver := app.fn_reponer_clave_contrato(k.id, ver);
  v := pg_temp.nuevos(a);
  assert v = array['060.899.0305|0|∞|-→Ortomédica Ficticia|Clave vuelta a poner'], v::text;
  assert pg_temp.quien(a, '060.899.0305', pg_temp.h()) = 'Ortomédica Ficticia';
  -- En la pantalla, neto: ni la quitada ni la vuelta.
  assert not exists (select from app.cambios_proveedor_material() c
                      where c.vigente_desde = pg_temp.h() and c.claves @> '[{"clave":"060.899.0305"}]');
end $$;

-- ── 4. Desactivar y reactivar un proveedor ─────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('b1');
  e uuid := pg_temp.empresa_de(a, 'Ortomédica Ficticia');
  ver integer;
begin
  -- Con su contrato vigente: no.
  assert pg_temp.pista_de(format('select app.fn_activar_empresa_proveedora(%L, false, %s)', e, pg_temp.version_empresa(e)))
       = '22023:contrato_vivo';
  perform app.fn_activar_contrato_material(pg_temp.contrato(a, 'LP-OST-1332-001'), false,
                                           pg_temp.version_contrato(pg_temp.contrato(a, 'LP-OST-1332-001')));
  perform pg_temp.nuevos(a);
  assert pg_temp.pista_de(format('select app.fn_activar_empresa_proveedora(%L, false, %s)', e, pg_temp.version_empresa(e) + 1))
       = 'PT409:conflicto_version';
  ver := app.fn_activar_empresa_proveedora(e, false, pg_temp.version_empresa(e));
  assert not (select activo from app.empresas_proveedoras() where id = e);
  assert pg_temp.nuevos(a) = '{}', 'desactivar al proveedor no cambia quién trae nada';
  -- Sin contratos nuevos ni reactivar los suyos mientras esté desactivado.
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(%L, null, %L, '[]')$q$, e,
      jsonb_build_object('numero', 'LP-OST-1332-009', 'anio', 2030, 'vigente_desde', '2030-01-01', 'vigente_hasta', '2030-12-31'))) = '22023';
  assert pg_temp.error_de(format('select app.fn_activar_contrato_material(%L, true, %s)', pg_temp.contrato(a, 'LP-OST-1332-001'),
      pg_temp.version_contrato(pg_temp.contrato(a, 'LP-OST-1332-001')))) = '22023';
  -- Reactivar.
  ver := app.fn_activar_empresa_proveedora(e, true, ver);
  assert (select activo and version = ver from app.empresas_proveedoras() where id = e);
  perform app.fn_activar_contrato_material(pg_temp.contrato(a, 'LP-OST-1332-001'), true,
                                           pg_temp.version_contrato(pg_temp.contrato(a, 'LP-OST-1332-001')));
  perform pg_temp.nuevos(a);
  assert pg_temp.error_de(format('select app.fn_activar_empresa_proveedora(%L, null, 1)', e)) = '22023';
end $$;

-- ── 5. Juego completo desactivado ──────────────────────────────────────────────────────────────
do $$
declare
  j uuid := (select id from app.juegos_material() where nombre = 'Tornillería 3.5 completa');
  dhs uuid := (select id from app.sistemas_material() where nombre = 'Clavícula placa gancho');
  f record;
  ver integer;
  n integer;
begin
  select * into f from app.juegos_material() where id = j;
  n := f.sistemas;
  assert n > 1, 'lo usan varios sistemas';
  ver := app.fn_activar_juego_material(j, false, f.version);
  select * into f from app.juegos_material() where id = j;
  assert not f.activo and f.version = ver and f.sistemas = n, f::text;
  -- El sistema que ya lo lleva se sigue guardando con él.
  select * into f from app.sistema_material(dhs);
  perform app.fn_guardar_sistema_material(dhs, f.nombre, f.region, f.para,
    ('[{"tipo":"pieza","clave":"060.425.2932"},{"tipo":"juego","juego_id":"' || j || '"}]')::jsonb,
    f.cie9_prefijos, f.version);
  -- Uno nuevo no lo puede agregar.
  assert pg_temp.error_de(format($q$select app.fn_guardar_sistema_material(null, 'Nuevo 1332', 'mano', null,
      '[{"tipo":"pieza","clave":"060.725.1642"},{"tipo":"juego","juego_id":"%s"}]', '{}', 0)$q$, j)) = '22023';
  assert pg_temp.error_de(format('select app.fn_activar_juego_material(%L, true, %s)', j, ver + 3)) = 'PT409';
end $$;
-- El médico: el juego ya no se le ofrece, pero el sistema lo sigue trayendo.
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert not exists (select from app.juegos_material() where nombre = 'Tornillería 3.5 completa');
  assert (select count(*) from app.sistema_material((select id from app.sistemas_material() where nombre = 'Clavícula placa gancho')) s,
                 jsonb_array_elements(s.renglones) r where r ->> 'tipo' = 'juego') = 1;
  -- Y nada de esto es suyo.
  assert pg_temp.error_de('select * from app.cambios_proveedor_material()') = '42501';
  assert pg_temp.error_de(format('select app.fn_activar_juego_material(%L, true, 1)', gen_random_uuid())) = '42501';
  assert pg_temp.error_de(format('select app.fn_quitar_clave_contrato(%L, 1)', gen_random_uuid())) = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  j uuid := (select id from app.juegos_material() where nombre = 'Tornillería 3.5 completa');
begin
  perform app.fn_activar_juego_material(j, true, (select version from app.juegos_material() where id = j));
  assert (select activo from app.juegos_material() where id = j);
end $$;

-- ── 7. La vecina B ─────────────────────────────────────────────────────────────────────────────
reset role;
create temp table ids on commit drop as
  select pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-1332-001') as contrato,
         pg_temp.empresa_de(pg_temp.u('b1'), 'Ortomédica Ficticia') as empresa,
         (pg_temp.fila(pg_temp.contrato(pg_temp.u('b1'), 'LP-OST-1332-001'), '060.725.1642')).id as fila,
         (select id from public.juegos_material where servicio_id = pg_temp.u('b1') and de_fabrica = 'Tornillería 3.5 completa') as juego;
grant select on ids to public;
create temp table antes_a on commit drop as
  select (select md5(string_agg(x::text, ',' order by x.id)) from public.contratos_material x where x.servicio_id = pg_temp.u('b1')) as contratos,
         (select md5(string_agg(x::text, ',' order by x.id)) from public.contrato_claves x where x.servicio_id = pg_temp.u('b1')) as claves,
         (select md5(string_agg(x::text, ',' order by x.id)) from public.empresas_proveedoras x where x.servicio_id = pg_temp.u('b1')) as empresas,
         (select md5(string_agg(x::text, ',' order by x.id)) from public.juegos_material x where x.servicio_id = pg_temp.u('b1')) as juegos,
         (select count(*) from public.material_cambios_proveedor x where x.servicio_id = pg_temp.u('b1')) as avisos;
grant select on antes_a to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  i record;
begin
  select * into i from ids;
  assert pg_temp.error_de(format('select app.fn_activar_contrato_material(%L, false, 1)', i.contrato)) = '42501';
  assert pg_temp.error_de(format('select app.fn_activar_empresa_proveedora(%L, false, 1)', i.empresa)) = '42501';
  assert pg_temp.error_de(format('select app.fn_quitar_clave_contrato(%L, 1)', i.fila)) = '42501';
  assert pg_temp.error_de(format('select app.fn_reponer_clave_contrato(%L, 1)', i.fila)) = '42501';
  assert pg_temp.error_de(format('select app.fn_activar_juego_material(%L, false, 1)', i.juego)) = '42501';
  assert pg_temp.error_de(format('select * from app.cambios_proveedor_material(%L)', i.contrato)) = '42501';
  assert not exists (select from app.cambios_proveedor_material());
  assert (select count(*) from public.material_cambios_proveedor) = 0;
end $$;
reset role;
do $$
begin
  assert (select contratos from antes_a) = (select md5(string_agg(x::text, ',' order by x.id)) from public.contratos_material x where x.servicio_id = pg_temp.u('b1'));
  assert (select claves from antes_a) = (select md5(string_agg(x::text, ',' order by x.id)) from public.contrato_claves x where x.servicio_id = pg_temp.u('b1'));
  assert (select empresas from antes_a) = (select md5(string_agg(x::text, ',' order by x.id)) from public.empresas_proveedoras x where x.servicio_id = pg_temp.u('b1'));
  assert (select juegos from antes_a) = (select md5(string_agg(x::text, ',' order by x.id)) from public.juegos_material x where x.servicio_id = pg_temp.u('b1'));
  assert (select avisos from antes_a) = (select count(*) from public.material_cambios_proveedor x where x.servicio_id = pg_temp.u('b1'));
  -- Nada se borró en todo esto.
  assert not exists (select from public.contrato_claves where servicio_id = pg_temp.u('b2'));
end $$;

rollback;
