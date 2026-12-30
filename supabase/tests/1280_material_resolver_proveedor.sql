-- Pruebas de 1280–1281 (Material de osteosíntesis, etapa 5: resolver el proveedor y aviso de
-- cambio de proveedor). Dos unidades: A (Ortomédica A, la que se prueba) y B (la vecina). Empresas,
-- números de contrato y precios inventados. Las fechas van relativas a hoy (h) del servicio.
-- 0. Privilegios y forma: funciones internas sin EXECUTE para la app; la tabla de avisos con RLS
--    activo y forzado, solo lectura de jefatura, sin escritura directa; disparadores diferidos.
-- 1. Resolver: clave con contrato vigente, sin contrato, canónica y repetida, en el orden pedido;
--    fecha futura con contrato próximo; cambio a mitad de periodo según la fecha de la cirugía;
--    extensión; clave equivalente (se ofrece, no cuenta sola); juego completo.
-- 2. Aviso: cada tipo de escritura emite su fila (alta de contrato, «Pasarlo a este proveedor»,
--    contrato nuevo que corta la extensión, cambio de vigencia, quitar grupo, agregar clave) o no
--    emite si nada cambió (precio, extensiones anotadas y anuladas, vigencia que no cambia quién
--    trae, mover clave de grupo, quitar y volver a poner, una escritura que falla).
-- 3. Quién lee los avisos: solo la jefatura de su servicio.
-- 4. La vecina B: no ve ni toca nada de A; sus avisos son suyos; sus funciones no ven lo de A.
-- El aviso sale al confirmar la transacción: aquí se dispara con «set constraints … immediate»
-- (pg_temp.nuevos) después de cada escritura completa.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;
set constraints public.avisar_cambio_proveedor deferred;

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
language sql as $$ select ('00000000-0000-0000-0000-0000001050' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-1330-' || n, 'UTF8')) $$;
create or replace function pg_temp.h(dias integer default 0) returns date
language sql security definer set search_path = pg_catalog, public as $$ select app.hoy_del_servicio(pg_temp.u('b1')) + dias $$;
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
create or replace function pg_temp.empresa(id uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce((select nombre from public.empresas_proveedoras e where e.id = empresa.id), '-')
$$;
-- Quién trae una clave en una fecha (lo que verá Quirófano), en texto.
create or replace function pg_temp.quien(servicio uuid, cla text, fecha date) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce(empresa, '-') || case when en_extension then ' (extensión)' else '' end
    from app.proveedores_de_claves(servicio, array[cla], fecha)
$$;
-- Los avisos nuevos de un servicio desde la última vez: primero dispara los pendientes (como al
-- confirmar). Cada uno: «claves|desde|hasta|anterior→nueva|motivo», días relativos a hoy.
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

-- Quirófano las llama desde sus funciones security definer; aquí, lo mismo.
create or replace function pg_temp.pc(s uuid, c text[], f date)
returns table (clave text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)
language sql security definer set search_path = pg_catalog, public as $$ select * from app.proveedores_de_claves(s, c, f) $$;
create or replace function pg_temp.eqv(s uuid, c text[], f date)
returns table (clave text, equivalente text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)
language sql security definer set search_path = pg_catalog, public as $$ select * from app.equivalentes_contratadas(s, c, f) $$;
create or replace function pg_temp.jg(s uuid, j uuid) returns table (clave text)
language sql security definer set search_path = pg_catalog, public as $$ select * from app.claves_de_juego(s, j) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefa e1 (cuenta f1); médico de base c4 (teléfono d4); residente c1
--   (teléfono d1); proveedor c2 (teléfono d2); quirófano d6.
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
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 2) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro'),
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Pedro Proveedor');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '10500004');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R1');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'Osteosíntesis Ficticia del Norte');
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('p1'), 'Tel p1', null), pg_temp.u('d2'), true, pg_temp.eq('p1'))).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d6'), null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
declare
  t text := 'public.material_cambios_proveedor';
  f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass);
  assert has_table_privilege('authenticated', t, 'SELECT');
  assert not has_table_privilege('authenticated', t, 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', t, 'SELECT, INSERT, UPDATE, DELETE');
  assert not has_table_privilege('service_role', t, 'SELECT, INSERT, UPDATE, DELETE');
  assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'unidad_id');
  assert (select attnotnull from pg_attribute where attrelid = t::regclass and attname = 'servicio_id');
  foreach f in array array['app.proveedores_de_claves(uuid, text[], date)',
                           'app.equivalentes_contratadas(uuid, text[], date)',
                           'app.claves_de_juego(uuid, uuid)', 'app.claves_pedidas_material(text[])',
                           'app.reparto_claves_material(uuid)', 'app.reparto_material_json(uuid)',
                           'app.cambios_de_reparto_material(jsonb, jsonb)',
                           'app.material_reparto_antes()', 'app.material_avisar_cambio()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- El contrato para Quirófano: columnas en orden.
  assert (select proargnames from pg_proc where oid = 'app.proveedores_de_claves(uuid, text[], date)'::regprocedure)
       = array['p_servicio', 'p_claves', 'p_fecha', 'clave', 'empresa_id', 'empresa', 'contrato_id', 'en_extension'];
  assert (select proargnames from pg_proc where oid = 'app.claves_de_juego(uuid, uuid)'::regprocedure)
       = array['p_servicio', 'p_juego', 'clave'];
  assert (select prosecdef from pg_proc where oid = 'app.proveedores_de_claves(uuid, text[], date)'::regprocedure);
  -- Un disparador diferido por cada tabla de contrato.
  foreach t in array array['public.contratos_material', 'public.contrato_grupos', 'public.contrato_claves',
                           'public.contrato_extensiones'] loop
    assert exists (select from pg_trigger g join pg_constraint c on c.oid = g.tgconstraint
                    where g.tgrelid = t::regclass and g.tgname = 'avisar_cambio_proveedor'
                      and c.condeferrable and c.condeferred), t;
    assert exists (select from pg_trigger g where g.tgrelid = t::regclass and g.tgname = 'reparto_antes'), t;
  end loop;
  assert pg_temp.error_de('select * from app.proveedores_de_claves(null, array[''060.725.1642''], null)') = '22023';
end $$;
-- La app no las llama directo.
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de(format('select * from app.proveedores_de_claves(%L, array[''060.725.1642''], null)', pg_temp.u('b1'))) = '42501';
  assert pg_temp.error_de(format('select * from app.claves_de_juego(%L, %L)', pg_temp.u('b1'), gen_random_uuid())) = '42501';
  assert pg_temp.error_de(format('select * from app.equivalentes_contratadas(%L, array[''060.725.1642''], null)', pg_temp.u('b1'))) = '42501';
end $$;

-- ── 1 y 2. Resolver y avisar, paso a paso ──────────────────────────────────────────────────────
-- Claves: k1 060.725.1642, k2 060.899.0305, k3 060.899.0370, k4 060.211.1718, k5 060.725.1741,
-- k6 060.725.1873, k7 060.722.0597.
do $$
declare
  r record;
  v text[];
  o1 uuid;
  ip uuid;
  ver integer;
  x uuid;
  a uuid := pg_temp.u('b1');
begin
  -- Alta de contrato: Ortomédica, [h-100, h+100], dos grupos. Un aviso: nadie → Ortomédica desde
  -- h-100 y sin fin (al vencer sigue en extensión).
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-OST-1330-001', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(100)),
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642","060.899.0305","060.899.0370"]},
      {"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]');
  o1 := pg_temp.contrato(a, 'LP-OST-1330-001');
  v := pg_temp.nuevos(a);
  assert v = array['060.211.1718,060.725.1642,060.899.0305,060.899.0370|-100|∞|-→Ortomédica Ficticia|Contrato nuevo, grupo agregado, clave agregada'], v::text;
  assert (select creado_por = pg_temp.u('e1') and unidad_id = pg_temp.u('a1')
            from public.material_cambios_proveedor where servicio_id = a);

  -- Resolver: una fila por clave pedida, canónica, sin repetir, en el orden pedido; sin contrato,
  -- nulos; lo que no es clave sale tal cual y sin proveedor; nulos y vacíos no salen.
  assert (select array_agg(format('%s:%s:%s:%s', clave, coalesce(empresa, '-'), contrato_id = o1, en_extension))
            from pg_temp.pc(a, array['0607251642', '060.725.1741', ' 060.725.1642 ', ' no-es-clave ',
                                                    null, '', '060.211.1718'], pg_temp.h()))
       = array['060.725.1642:Ortomédica Ficticia:t:f', '060.725.1741:-::f',
               'no-es-clave:-::f', '060.211.1718:Ortomédica Ficticia:t:f'];
  assert (select count(*) from pg_temp.pc(a, '{}', null)) = 0;
  assert (select count(*) from pg_temp.pc(a, null, null)) = 0;
  -- Fecha nula = hoy del servicio.
  assert (select empresa from pg_temp.pc(a, array['060.725.1642'], null)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(-101)) = '-', 'antes del contrato';

  -- Contrato próximo: Implantes, [h+10, h+200]. Aviso: nadie → Implantes desde h+10.
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-OST-1330-002', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(10), 'vigente_hasta', pg_temp.h(200)),
    '[{"nombre":"Grupo 9 · Radio distal","claves":["060.725.1741"]}]');
  ip := pg_temp.contrato(a, 'LP-OST-1330-002');
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1741|10|∞|-→Implantes Ficticios|Contrato nuevo, grupo agregado, clave agregada'], v::text;
  assert pg_temp.quien(a, '060.725.1741', pg_temp.h()) = '-', 'hoy nadie';
  assert pg_temp.quien(a, '060.725.1741', pg_temp.h(20)) = 'Implantes Ficticios', 'cirugía en 20 días: el próximo';

  -- «Pasarlo a este proveedor»: el grupo 3 pasa a Implantes desde el inicio de su contrato. Un
  -- aviso: Ortomédica → Implantes desde h+10, solo esas tres claves.
  ver := app.fn_agregar_grupos_contrato(ip,
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642","060.899.0305","060.899.0370"],"pasar":true}]',
    pg_temp.version_contrato(ip));
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.899.0305,060.899.0370|10|∞|Ortomédica Ficticia→Implantes Ficticios|Pasado a otro proveedor, grupo agregado, clave agregada'], v::text;
  -- Manda la fecha de la cirugía: antes del cambio, el de antes; desde el cambio, el nuevo.
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h()) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(9)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(10)) = 'Implantes Ficticios';
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(50)) = 'Implantes Ficticios';
  assert (select contrato_id from pg_temp.pc(a, array['060.725.1642'], pg_temp.h(50))) = ip;

  -- Extensión: el contrato de Ortomédica vence en h+100 y sigue solo con lo que aún trae.
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h(100)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h(150)) = 'Ortomédica Ficticia (extensión)';
  assert (select contrato_id from pg_temp.pc(a, array['060.211.1718'], pg_temp.h(150))) = o1;

  -- Contrato nuevo de Ortomédica desde h+120 sin esa clave: corta la extensión. Un aviso aunque el
  -- contrato nuevo no trae nada.
  perform app.fn_agregar_contrato_material((select id from public.empresas_proveedoras where servicio_id = a and nombre = 'Ortomédica Ficticia'),
    null, jsonb_build_object('numero', 'LP-OST-1330-003', 'anio', extract(year from pg_temp.h(120))::int,
                             'vigente_desde', pg_temp.h(120), 'vigente_hasta', pg_temp.h(300)), '[]');
  v := pg_temp.nuevos(a);
  assert v = array['060.211.1718|120|∞|Ortomédica Ficticia→-|Contrato nuevo'], v::text;
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h(119)) = 'Ortomédica Ficticia (extensión)';
  assert pg_temp.quien(a, '060.211.1718', pg_temp.h(130)) = '-';

  -- Nada cambia quién trae qué → sin aviso: anotar y anular una extensión, poner un precio.
  x := app.fn_anotar_extension_contrato(o1, pg_temp.h(101), 400000, 'Oficio de prueba');
  assert pg_temp.nuevos(a) = '{}', 'anotar extensión';
  perform app.fn_anular_extension_contrato(x, 1);
  assert pg_temp.nuevos(a) = '{}', 'anular extensión';
  perform app.fn_poner_precio_contrato((pg_temp.fila(ip, '060.725.1642')).id, 1180, (pg_temp.fila(ip, '060.725.1642')).version);
  assert pg_temp.nuevos(a) = '{}', 'precio';

  -- Cambio de vigencia que no cambia quién trae nada (al vencer sigue en extensión): sin aviso.
  ver := app.fn_guardar_contrato_material(ip, 'LP-OST-1330-002', extract(year from pg_temp.h())::int,
    pg_temp.h(10), pg_temp.h(150), null, null, null, pg_temp.version_contrato(ip));
  assert pg_temp.nuevos(a) = '{}', 'vigencia sin cambio de proveedor';
  -- Empezar diez días después: en [h+10, h+20) ya nadie trae esas cuatro claves. Un aviso con fin.
  ver := app.fn_guardar_contrato_material(ip, 'LP-OST-1330-002', extract(year from pg_temp.h())::int,
    pg_temp.h(20), pg_temp.h(150), null, null, null, ver);
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.725.1741,060.899.0305,060.899.0370|10|20|Implantes Ficticios→-|Cambio de vigencia'], v::text;
  assert pg_temp.quien(a, '060.725.1642', pg_temp.h(15)) = '-';

  -- Mover una clave a otro grupo del mismo contrato: sin aviso.
  ver := app.fn_mover_clave_contrato((pg_temp.fila(ip, '060.725.1642')).id,
                                     pg_temp.grupo(ip, 'Grupo 9 · Radio distal'), ver);
  assert pg_temp.nuevos(a) = '{}', 'mover clave';

  -- Quitar y volver a poner en la misma transacción: al confirmar nada cambió, sin aviso.
  ver := app.fn_quitar_grupo_contrato(pg_temp.grupo(o1, 'Grupo 6 · Clavo cefalomedular'), pg_temp.version_contrato(o1));
  ver := app.fn_agregar_grupos_contrato(o1, '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]', ver);
  assert pg_temp.nuevos(a) = '{}', 'quitar y volver a poner';

  -- Quitar grupo: Implantes deja de traer sus dos claves desde h+20.
  ver := app.fn_quitar_grupo_contrato(pg_temp.grupo(ip, 'Grupo 9 · Radio distal'), pg_temp.version_contrato(ip));
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1642,060.725.1741|20|∞|Implantes Ficticios→-|Clave quitada, grupo quitado'], v::text;

  -- Agregar una clave a un grupo que ya está: nadie → Implantes.
  ver := app.fn_agregar_grupos_contrato(ip,
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1873"]}]', ver);
  v := pg_temp.nuevos(a);
  assert v = array['060.725.1873|20|∞|-→Implantes Ficticios|Clave agregada'], v::text;

  -- Una escritura que falla (exclusividad) no deja aviso.
  assert pg_temp.error_de(format($q$select * from app.fn_agregar_contrato_material(null, '{"nombre":"Traumasur Ficticia"}', %L,
      '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]')$q$,
      jsonb_build_object('numero', 'AD-OST-1330-007', 'anio', extract(year from pg_temp.h())::int,
                         'vigente_desde', pg_temp.h(), 'vigente_hasta', pg_temp.h(50)))) = '22023';
  assert pg_temp.nuevos(a) = '{}', 'escritura fallida';

  -- Equivalente: se ofrece, no cuenta sola. 060.725.1741 ya no la trae nadie; su equivalente
  -- 060.725.1873 sí.
  perform app.fn_marcar_equivalencia('060.725.1873', '060.725.1741', 'misma');
  assert pg_temp.quien(a, '060.725.1741', pg_temp.h(30)) = '-', 'la equivalente no cuenta sola';
  select * into r from pg_temp.eqv(a, array['060.725.1741', '0607251741', '060.725.1873', '060.725.1642'], pg_temp.h(30));
  assert r.clave = '060.725.1741' and r.equivalente = '060.725.1873' and r.empresa = 'Implantes Ficticios'
     and r.contrato_id = ip and not r.en_extension, r::text;
  assert (select count(*) from pg_temp.eqv(a, array['060.725.1741', '060.725.1873', '060.725.1642'], pg_temp.h(30))) = 1;
  -- Antes de h+20 tampoco la trae nadie: nada que ofrecer.
  assert (select count(*) from pg_temp.eqv(a, array['060.725.1741'], pg_temp.h(15))) = 0;
  -- «Son distintas»: ya no se ofrece.
  perform app.fn_marcar_equivalencia('060.725.1741', '060.725.1873', 'distinta');
  assert (select count(*) from pg_temp.eqv(a, array['060.725.1741'], pg_temp.h(30))) = 0;
  perform app.fn_marcar_equivalencia('060.725.1741', '060.725.1873', 'misma');
  assert pg_temp.nuevos(a) = '{}', 'las equivalencias no tocan el reparto';

  -- Juego completo: sus claves activas en orden; las quitadas y las ocultas no salen.
  x := app.fn_guardar_juego_material(null, 'Tornillería de prueba 1330', array['060.899.0305', '060.899.0370', '060.722.0597'], 0);
  assert (select array_agg(clave) from pg_temp.jg(a, x)) = array['060.899.0305', '060.899.0370', '060.722.0597'];
  perform app.fn_guardar_juego_material(x, 'Tornillería de prueba 1330', array['060.899.0305', '060.899.0370'],
                                        (select version from app.juegos_material() where id = x));
  assert (select array_agg(clave) from pg_temp.jg(a, x)) = array['060.899.0305', '060.899.0370'];
  perform app.fn_editar_clave_material('060.899.0370', null, null, true, 0);
  assert (select array_agg(clave) from pg_temp.jg(a, x)) = array['060.899.0305'];
  assert (select count(*) from pg_temp.jg(a, gen_random_uuid())) = 0;
  -- El proveedor de un renglón «juego»: sus claves, resueltas a la fecha de la cirugía.
  assert (select array_agg(format('%s:%s', clave, coalesce(empresa, '-')))
            from pg_temp.pc(a, array(select clave from pg_temp.jg(a, x)), pg_temp.h()))
       = array['060.899.0305:Ortomédica Ficticia'];
  assert (select array_agg(format('%s:%s', clave, coalesce(empresa, '-')))
            from pg_temp.pc(a, array(select clave from pg_temp.jg(a, x)), pg_temp.h(40)))
       = array['060.899.0305:Implantes Ficticios'];
  assert pg_temp.nuevos(a) = '{}';
end $$;

-- ── 3. Quién lee los avisos ────────────────────────────────────────────────────────────────────
do $$
declare
  d uuid;
  n integer;
begin
  n := (select count(*) from public.material_cambios_proveedor);
  assert n = 7, n::text;
  foreach d in array array[pg_temp.u('d1'), pg_temp.u('d4'), pg_temp.u('d2'), pg_temp.u('d6')] loop
    perform pg_temp.como(d);
    assert (select count(*) from public.material_cambios_proveedor) = 0, d::text;
  end loop;
  perform pg_temp.como(null);
  assert (select count(*) from public.material_cambios_proveedor) = 0, 'sin sesión';
  perform pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
  -- Nadie escribe directo.
  assert pg_temp.error_de('delete from public.material_cambios_proveedor') = '42501';
  assert pg_temp.error_de('update public.material_cambios_proveedor set motivo = ''x''') = '42501';
  assert pg_temp.error_de(format($q$insert into public.material_cambios_proveedor (unidad_id, servicio_id, claves, vigente_desde, motivo, creado_por)
      values (%L, %L, '{060.725.1642}', current_date, 'directo', %L)$q$, pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e1'))) = '42501';
end $$;

-- ── 4. La vecina B ─────────────────────────────────────────────────────────────────────────────
reset role;
create temp table antes_a on commit drop as
  select count(*) as n, md5(string_agg(m::text, ',' order by m.id)) as huella
    from public.material_cambios_proveedor m where m.servicio_id = pg_temp.u('b1');
grant select on antes_a to public;
create temp table juego_a on commit drop as
  select id from public.juegos_material where servicio_id = pg_temp.u('b1');
grant select on juego_a to public;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  v text[];
  b uuid := pg_temp.u('b2');
begin
  -- No ve los avisos de A.
  assert (select count(*) from public.material_cambios_proveedor) = 0;
  -- Lo mismo en B (mismo nombre, número, claves y fechas): su aviso es suyo.
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-OST-1330-001', 'anio', extract(year from pg_temp.h())::int,
                       'vigente_desde', pg_temp.h(-100), 'vigente_hasta', pg_temp.h(100)),
    '[{"nombre":"Grupo 3 · Placas y tornillos para pequeños fragmentos","claves":["060.725.1642"]}]');
  v := pg_temp.nuevos(b);
  assert v = array['060.725.1642|-100|∞|-→Ortomédica Ficticia|Contrato nuevo, grupo agregado, clave agregada'], v::text;
  assert (select count(*) from public.material_cambios_proveedor) = 1;
  assert (select unidad_id = pg_temp.u('a2') and creado_por = pg_temp.u('e2') from public.material_cambios_proveedor);
  -- El de B dice lo de B; el de A, lo de A (en A, desde h+20 ya nadie la trae).
  assert pg_temp.quien(b, '060.725.1642', pg_temp.h(50)) = 'Ortomédica Ficticia';
  assert pg_temp.quien(pg_temp.u('b1'), '060.725.1642', pg_temp.h(50)) = '-';
  assert pg_temp.quien(pg_temp.u('b1'), '060.899.0305', pg_temp.h(50)) = 'Implantes Ficticios';
  assert pg_temp.quien(b, '060.899.0305', pg_temp.h(50)) = '-';
  assert pg_temp.quien(b, '060.211.1718', pg_temp.h()) = '-';
  -- Un juego de A, pedido con el servicio de B: nada. Las equivalencias de A no valen en B.
  assert (select count(*) from pg_temp.jg(b, (select id from juego_a))) = 0;
  assert (select count(*) from pg_temp.eqv(b, array['060.725.1741'], pg_temp.h(30))) = 0;
end $$;
reset role;
do $$
begin
  assert (select n from antes_a) = (select count(*) from public.material_cambios_proveedor where servicio_id = pg_temp.u('b1'));
  assert (select huella from antes_a) = (select md5(string_agg(m::text, ',' order by m.id))
                                           from public.material_cambios_proveedor m where m.servicio_id = pg_temp.u('b1')),
         'B no tocó los avisos de A';
  -- Llaves compuestas: un aviso de B no puede nombrar una empresa de A.
  assert pg_temp.error_de(format($q$insert into public.material_cambios_proveedor (unidad_id, servicio_id, claves, vigente_desde, empresa_nueva, motivo, creado_por)
      values (%L, %L, '{060.725.1642}', current_date, (select id from public.empresas_proveedoras where servicio_id = %L and nombre = 'Ortomédica Ficticia'), 'x', %L)$q$,
      pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('b1'), pg_temp.u('e2'))) = '23503';
end $$;

rollback;
