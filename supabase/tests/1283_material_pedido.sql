-- Pruebas de 1283–1286 (Material, etapa B: el pedido, sus estados, lo del proveedor y los cambios de
-- contrato). Dos unidades:
--   A (a1): Ortopedia A (b1): jefa e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--     (equipo d6), colegiada ca (equipo dc), proveedores aa (Ortomédica, equipo da), bb (Implantes,
--     equipo db) y cc (sin empresa ligada, equipo dd).
--   B (a2): Ortopedia B (b2), la vecina: jefe e2 (cuenta f2), residente c8 (equipo d8), proveedor ee
--     (Vecina, equipo de).
-- Empresas, contratos y números inventados. Fechas relativas a hoy de cada unidad.
begin;
\ir lib/sin_pantalla.sql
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
create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare
  h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001340' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto',
    (select d.hoy from dias d where pg_temp.u(d.unidad) = (select e.unidad_id from public.estancias e where e.id = est)),
    null, null, gen_random_uuid(), null);
end $$;
-- Lo que guarda la base, sin RLS (para comprobar).
create or replace function pg_temp.sol(cirugia uuid) returns public.solicitudes_material
language sql security definer as $$
  select * from public.solicitudes_material where cirugia_id = cirugia and anulada_en is null
$$;
create or replace function pg_temp.sol_id(id uuid) returns public.solicitudes_material
language sql security definer as $$ select * from public.solicitudes_material s where s.id = sol_id.id $$;
create or replace function pg_temp.opcion(solicitud uuid, n integer) returns uuid
language sql security definer as $$
  select id from public.solicitud_material_opciones where solicitud_id = solicitud and orden = n and anulada_en is null
$$;
-- «clave:empresa:estado» de las claves vivas de una opción.
create or replace function pg_temp.claves(opcion uuid) returns text[]
language sql security definer as $$
  select array_agg(k.clave || ':' || coalesce(e.nombre, '-') || ':' || k.estado order by k.clave, k.estado)
    from public.solicitud_material_claves k
    left join public.empresas_proveedoras e on e.id = k.empresa_id
   where k.opcion_id = opcion
$$;
create or replace function pg_temp.prog_de(cirugia uuid) returns uuid
language sql security definer as $$
  select id from public.programaciones_quirofano where cirugia_id = cirugia and liberada_en is null
$$;
create or replace function pg_temp.empresa(n text) returns uuid
language sql security definer as $$ select id from public.empresas_proveedoras where nombre = n $$;
create or replace function pg_temp.version_contrato(n text) returns integer
language sql security definer as $$ select version from public.contratos_material where numero = n $$;
create or replace function pg_temp.contrato(n text) returns uuid
language sql security definer as $$ select id from public.contratos_material where numero = n $$;

-- Contesta como un proveedor: de esa cirugía, tiene las piezas de p_tiene («clave» o «clave|medida»).
create or replace function pg_temp.responder(equipo text, cirugia uuid, p_tiene text[], p_nota text default null,
                                             p_menos integer default 0) returns jsonb
language plpgsql as $$
declare
  s jsonb;
  v_si uuid[];
  v_no uuid[];
begin
  perform pg_temp.como(pg_temp.u(equipo));
  select x into s from jsonb_array_elements(app.solicitudes_del_proveedor()) x
   where (x ->> 'solicitud_id')::uuid = (pg_temp.sol(cirugia)).id;
  select array_agg((k ->> 'id')::uuid) filter (where t.t), array_agg((k ->> 'id')::uuid) filter (where not t.t) into v_si, v_no
    from jsonb_array_elements(s -> 'opciones') o cross join jsonb_array_elements(o -> 'renglones') r
   cross join jsonb_array_elements(r -> 'claves') k
   cross join lateral (select '*' = any (p_tiene) or (o ->> 'orden') || '*' = any (p_tiene) or (k ->> 'clave') || coalesce('|' || (r ->> 'medida'), '') = any (p_tiene)) t (t);
  return app.fn_responder_material((s ->> 'solicitud_id')::uuid, (s ->> 'fecha')::date - p_menos, v_si, v_no, p_nota);
end $$;
create or replace function pg_temp.vista(equipo text, cirugia uuid) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.como(pg_temp.u(equipo));
  return (select x from jsonb_array_elements(app.solicitudes_del_proveedor()) x
           where (x ->> 'solicitud_id')::uuid = (pg_temp.sol(cirugia)).id);
end $$;
create or replace function pg_temp.pedido(cirugia uuid) returns jsonb
language plpgsql as $$ begin perform pg_temp.cuenta(pg_temp.u('f1')); return app.pedido_material(cirugia, null); end $$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo_quirofano(), 'la política se instala con Realtime presente';
  end if;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'dc', 'da', 'db', 'dd', 'de']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Ortomédica', null),
  (pg_temp.u('bb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Implantes', null),
  (pg_temp.u('cc'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Suelto', null),
  (pg_temp.u('ee'), pg_temp.u('a2'), pg_temp.u('b2'), 'proveedor', 'Proveedor Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '13400005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values
  (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'Ortomédica Ficticia'),
  (pg_temp.u('bb'), pg_temp.u('a1'), pg_temp.u('b1'), 'Implantes Ficticios'),
  (pg_temp.u('cc'), pg_temp.u('a1'), pg_temp.u('b1'), 'Sin ligar'),
  (pg_temp.u('ee'), pg_temp.u('a2'), pg_temp.u('b2'), 'Vecina Ficticia');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('aa'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('bb'), true, false, 'pin', true),
  (pg_temp.u('dd'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cc'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b2'), pg_temp.u('a2'), 'proveedor', pg_temp.u('ee'), true, false, 'pin', true);
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9000000011'), '1M1990OR', 'Externa Uno'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9000000029'), '1M1990OR', 'Externa Dos'),
  (pg_temp.u('79'), pg_temp.u('a2'), pg_temp.u('b2'), app.normalizar_nss('9000000094'), '1M1990OR', 'Externa Vecina');
-- Cirugías de consulta externa en cola que requieren material sin pedirlo todavía.
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material) values
  (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Fractura de cadera', 'Osteosíntesis', true),
  (pg_temp.u('82'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'Fractura de radio', 'Osteosíntesis', true),
  (pg_temp.u('83'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', 'en_cola', 'Fractura de tibia', 'Osteosíntesis', true),
  (pg_temp.u('84'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('72'), 'externa', 'en_cola', 'Fractura de húmero', 'Osteosíntesis', true),
  (pg_temp.u('89'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('79'), 'externa', 'en_cola', 'Fractura vecina', 'Osteosíntesis', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['solicitud_material_pedidos', 'solicitud_material_opciones', 'solicitud_material_renglones',
                           'solicitud_material_claves'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE, DELETE, TRUNCATE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert not exists (select from information_schema.columns
                        where table_schema = 'public' and table_name = t and column_name ~ 'precio'), t;
  end loop;
  -- Ninguna función de la app recibe unidad, servicio, empresa ni proveedor.
  for f in select p.oid::regprocedure::text from pg_proc p
            where p.pronamespace = 'app'::regnamespace
              and p.proname in ('fn_pedir_material', 'pedido_material', 'estados_material', 'vale_material',
                                'fn_marcar_opcion_material', 'solicitudes_del_proveedor', 'proximos_por_programar',
                                'fn_responder_material', 'concentrado_material_proveedor', 'pedidos_que_cambian') loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f;
    assert not exists (select from pg_proc p, unnest(p.proargnames) a
                        where p.oid = f::regprocedure and a in ('p_unidad', 'p_servicio', 'p_empresa', 'p_proveedor')), f;
  end loop;
end $$;

-- ── Hospital, contratos y sistemas ──────────────────────────────────────────────────────────────
-- Claves: k1 060.725.1642 y k2 060.899.0305 (Ortomédica), k3 060.211.1718 (Implantes), k4
-- 060.899.0370 y k5 060.725.1741 (nadie: «sin proveedor»).
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'ORT')), null));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1340-A', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"]}]');
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1340-B', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]');
  perform pg_temp.guardar('juego', app.fn_guardar_juego_material(null, 'Tornillería de prueba 1340',
                                                                 array['060.899.0305', '060.899.0370'], null));
  perform pg_temp.guardar('dhs', app.fn_guardar_sistema_material(null, 'DHS de prueba 1340', 'cadera', 'Fractura de cadera',
    jsonb_build_array(
      jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642'),
      jsonb_build_object('tipo', 'pieza', 'clave', '060.211.1718'),
      jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego')),
      jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1741', 'opcional', true)),
    array['79.35'], null));
  -- B: su quirófano, un contrato con k1 y un sistema propio.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'ORT')), null));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Vecina Ficticia"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1340-V', 'anio', extract(year from pg_temp.hoy('a2'))::int,
                       'vigente_desde', pg_temp.hoy('a2') - 100, 'vigente_hasta', pg_temp.hoy('a2') + 100),
    '[{"nombre":"Grupo 1","claves":["060.725.1642"]}]');
  perform pg_temp.guardar('sisb', app.fn_guardar_sistema_material(null, 'Sistema vecino 1340', 'mano', null,
    jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642')), '{}', null));
end $$;
reset role;
-- Cada proveedor queda ligado a su empresa (lo hace Acceso; aquí, a mano).
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Ortomédica Ficticia') where personal_id = pg_temp.u('aa');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Implantes Ficticios') where personal_id = pg_temp.u('bb');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Vecina Ficticia') where personal_id = pg_temp.u('ee');

-- ── 1. Pedir ────────────────────────────────────────────────────────────────────────────────────
-- K = clavillo de Kirschner (060.046.1263), sin contrato con nadie.
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  dhs jsonb := jsonb_build_object('sistema_id', pg_temp.k('dhs'), 'renglones', jsonb_build_array(
                 jsonb_build_object('tipo', 'pieza', 'clave', '0607251642', 'cantidad', 1, 'complemento', ' 5,  6 y 7 orificios '),
                 jsonb_build_object('tipo', 'pieza', 'clave', '060.211.1718'),
                 jsonb_build_object('tipo', 'pieza', 'clave', '060.046.1263', 'medida', '2.0 mm'),
                 jsonb_build_object('tipo', 'pieza', 'clave', '060.046.1263', 'medida', '1.6 mm'),
                 jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego'))));
  medida jsonb := '{"sistema_id":null,"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}';
  sincon jsonb := '{"renglones":[{"tipo":"pieza","clave":"060.725.1741","cantidad":2}]}';
  v_q text := $q$select app.fn_pedir_material(%L, null, %L)$q$;
  r jsonb;
  p jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  p := app.pedido_material(pg_temp.u('81'), null);
  assert p ->> 'estado' = 'falta_pedir' and p -> 'solicitud_id' = 'null' and (p ->> 'abierto')::boolean, p::text;
  -- Lo que no se puede.
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), '[]')) like '22023: Pide de una a tres opciones%';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), jsonb_build_array(medida, medida, medida, medida))) like '22023: Pide de una a tres%';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), '[{"renglones":[]}]')) like '22023: Deja al menos una pieza en la opción 1%';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), jsonb_build_array(dhs || jsonb_build_object('sistema_id', pg_temp.k('sisb')))))
         like '22023: Ese sistema ya no se puede pedir%', 'el sistema de la vecina';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), '[{"renglones":[{"tipo":"pieza","clave":"060.000.0000"}]}]'))
         like '22023: Esa clave no está en el catálogo%';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'),
           '[{"renglones":[{"tipo":"pieza","clave":"060.046.1263","medida":"2.0 mm"},{"tipo":"pieza","clave":"0600461263","medida":"2 mm"}]}]'))
         like '22023: % está dos veces en la opción 1: ponle otra medida', 'misma clave y misma medida';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), '[{"renglones":[{"tipo":"pieza","clave":"060.725.1741","cantidad":100}]}]'))
         like '22023: «¿Cuántas vas a ocupar?»%';
  assert pg_temp.error_de(format(v_q, pg_temp.u('81'), jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(
             jsonb_build_object('tipo', 'juego', 'juego_id', gen_random_uuid())))))) like '22023: Ese juego completo%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, %L)$q$, pg_temp.u('81'), jsonb_build_array(medida), repeat('x', 301)))
         like '22023: Las observaciones caben en 300%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, %L, %L)$q$, pg_temp.u('81'), gen_random_uuid(), '[]')) like '22023: Elige la cirugía%';
  -- El médico pide tres opciones; la 1, repartida entre dos proveedores y con piezas que nadie trae.
  r := app.fn_pedir_material(pg_temp.u('81'), null, jsonb_build_array(dhs, medida, sincon), '  Llevar   arco en C ', null, pg_temp.u('91'));
  assert r ->> 'estado' = 'solicitado' and r ->> 'nombre' = 'DHS de prueba 1340' and (r ->> 'folio')::int = 1
     and not (r ->> 'repetido')::boolean, r::text;
  -- Doble toque: el mismo pedido.
  r := app.fn_pedir_material(pg_temp.u('81'), null, jsonb_build_array(medida), null, null, pg_temp.u('91'));
  assert (r ->> 'repetido')::boolean and (r ->> 'folio')::int = 1, r::text;
  p := app.pedido_material(pg_temp.u('81'), null);
  assert p ->> 'observaciones' = 'Llevar arco en C' and jsonb_array_length(p -> 'opciones') = 3 and not (p ->> 'en_texto')::boolean, p::text;
  assert p #>> '{opciones,0,renglones,0,complemento}' = '5, 6 y 7 orificios' and p #>> '{opciones,0,renglones,0,clave}' = '060.725.1642', p::text;
  assert p #> '{opciones,0,renglones,1,cantidad}' = 'null', 'sin número se pide igual';
  assert p #>> '{opciones,0,renglones,2,nombre}' like '%liso 2.0 mm' and p #>> '{opciones,0,renglones,3,nombre}' like '%liso 1.6 mm', p::text;
  assert p #>> '{opciones,0,renglones,4,tipo}' = 'juego' and jsonb_array_length(p #> '{opciones,0,renglones,4,claves}') = 2, p::text;
  assert p #>> '{opciones,1,nombre}' = 'Material a medida', p::text;
  assert not p #> '{opciones,0}' ? 'sin_contrato' and p::text !~* 'ortom|implantes|precio|empresa', 'el médico no ve proveedor: ' || p;
  -- El residente también pide. Sin la versión que tenía a la vista, no pisa lo de otro.
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.fn_pedir_material(pg_temp.u('82'), null, jsonb_build_array(sincon)) ->> 'folio' = '2';
  -- Ya enviada, la de consulta externa solo la cambia la jefatura (1293).
  assert pg_temp.pista_de(format(v_q, pg_temp.u('81'), jsonb_build_array(medida))) = 'P0001:solo_jefatura';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.pista_de(format(v_q, pg_temp.u('81'), jsonb_build_array(medida))) = 'PT409:conflicto_version';
  assert pg_temp.pista_de(format($q$select app.fn_pedir_material(%L, null, %L, null, %s)$q$, pg_temp.u('81'), jsonb_build_array(medida),
           (pg_temp.sol(pg_temp.u('81'))).version - 1)) = 'PT409:conflicto_version';
  -- La jefatura sí ve quién trae cada opción y lo que nadie trae.
  p := pg_temp.pedido(pg_temp.u('81'));
  assert (select array_agg(x ->> 'empresa') from jsonb_array_elements(p #> '{opciones,0,respuestas}') x)
       = array['Implantes Ficticios', 'Ortomédica Ficticia'], p::text;
  assert (select array_agg(x ->> 'clave') from jsonb_array_elements(p #> '{opciones,0,sin_contrato}') x)
       = array['060.046.1263', '060.046.1263', '060.899.0370'], p::text;
  assert p::text !~* 'precio';
  -- Insignias de una sola vez; los ids de la vecina no salen.
  assert (select array_agg(e.estado || ':' || e.nombre order by e.nombre)
            from app.estados_material(array[pg_temp.u('81'), pg_temp.u('82'), pg_temp.u('89')]) e)
       = array['solicitado:DHS de prueba 1340', 'solicitado:Material a medida'];
  assert (select estado from app.estados_material(array[pg_temp.u('84')])) = 'falta_pedir';
  -- El vale: un papel con todo, en orden y con lo que va en blanco.
  p := app.vale_material(pg_temp.u('81'), null);
  assert p ->> 'folio' = '1' and p ->> 'paciente' = 'Externa Uno' and jsonb_array_length(p -> 'opciones') = 3
     and p #> '{opciones,0,renglones,1,cantidad}' = 'null' and p::text !~* 'ortom|implantes', p::text;
  assert pg_temp.pista_de(format($q$select app.vale_material(%L, null)$q$, pg_temp.u('84'))) = 'P0001:material';
  -- Se programa a 5 días.
  r := pg_temp.programar_por_hora(pg_temp.u('81'), null, pg_temp.k('s1'), pg_temp.t('a1', h + 5, 480), 90);
  assert r -> 'avisos' @> '[{"clave": "material_sin_confirmar"}]', r::text;
end $$;

-- ── 2. Proveedor y estados ──────────────────────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a1');
  cx uuid := pg_temp.u('81');
  l jsonb;
  p jsonb;
  r jsonb;
  v_ids uuid[];
begin
  -- Ortomédica ve solo lo suyo: en la 1, la placa y su parte del juego; en la 2, la placa; la 3, no.
  l := pg_temp.vista('da', cx);
  assert l ->> 'paciente' = 'Externa Uno' and l ->> 'fecha' = (h + 5)::text and (l ->> 'respondible')::boolean
     and l ->> 'contesta_hasta' = (h + 4)::text and l ->> 'estado' = 'por_confirmar' and l ->> 'observaciones' = 'Llevar arco en C'
     and l ->> 'diagnostico' = 'Fractura de cadera' and (l ->> 'opciones_en_total')::int = 3, l::text;
  assert (select array_agg((o ->> 'orden') || ':' || (k ->> 'clave') order by o ->> 'orden', k ->> 'clave')
            from jsonb_array_elements(l -> 'opciones') o cross join jsonb_array_elements(o -> 'renglones') x
           cross join jsonb_array_elements(x -> 'claves') k)
       = array['1:060.725.1642', '1:060.899.0305', '2:060.725.1642'], l::text;
  assert l::text !~* 'implantes|precio|empresa|060\.211\.1718|060\.899\.0370|060\.046\.1263', l::text;
  l := pg_temp.vista('db', cx);
  assert l::text !~* 'ortom|precio|060\.725\.1642' and jsonb_array_length(l -> 'opciones') = 1, l::text;
  -- Concentrado: suma las dos opciones; lo que va sin número, aparte; el juego, como uno.
  perform pg_temp.como(pg_temp.u('da'));
  assert (select array_agg(format('%s:%s:%s:%s', c.tipo, c.cantidad, c.sin_numero, c.cirugias) order by c.tipo desc)
            from app.concentrado_material_proveedor() c) = array['pieza:1:1:1', 'juego:1:0:1'];
  -- Contesta uno: falta el otro. La pieza sin contrato no detiene.
  r := pg_temp.responder('da', cx, array['060.725.1642', '060.899.0305'], ' Llega a las 7 ');
  assert r ->> 'estado' = 'confirmado', r::text;
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'solicitado' and p #>> '{opciones,0,estado}' = 'pendiente' and p #>> '{opciones,1,estado}' = 'confirmada',
         'la 2 está, pero manda la 1 mientras no contesten: ' || p;
  perform pg_temp.responder('db', cx, array['060.211.1718']);
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'confirmado' and p ->> 'opcion_confirmada' = '1', p::text;
  assert (pg_temp.sol(cx)).confirmada_via = 'proveedor', 'mismo dato que leen los tableros';
  -- Uno cambia de opinión: la 1 cuenta como que no la tienen; manda la 2.
  perform pg_temp.responder('db', cx, '{}', 'Sin clavos hasta julio');
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'confirmado' and p ->> 'opcion_confirmada' = '2' and p #>> '{opciones,0,estado}' = 'sin_existencia', p::text;
  assert p #>> '{opciones,0,respuestas,0,nota}' = 'Sin clavos hasta julio'
     and jsonb_array_length(p #> '{opciones,0,respuestas,0,faltan}') = 1, p::text;
  assert (select estado || opcion || nombre from app.estados_material(array[cx])) = 'confirmado2Material a medida';
  -- Una ajena, a medias, con otro día o de quien no es proveedor: no entra.
  v_ids := array(select (k ->> 'id')::uuid from jsonb_array_elements(pg_temp.vista('da', cx) -> 'opciones') y
              cross join jsonb_array_elements(y -> 'renglones') x cross join jsonb_array_elements(x -> 'claves') k);
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, %L, %L, '{}')$q$, (pg_temp.sol(cx)).id, h + 5, v_ids[1:2])) = 'PT409:conflicto_version';
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, %L, %L, '{}')$q$, (pg_temp.sol(cx)).id, h + 4, v_ids)) = 'PT409:conflicto_version';
  perform pg_temp.como(pg_temp.u('db'));
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, %L, %L, '{}')$q$, (pg_temp.sol(cx)).id, h + 5, v_ids)) = 'PT409:conflicto_version';
  perform pg_temp.como(pg_temp.u('dd'));
  assert pg_temp.pista_de('select app.solicitudes_del_proveedor()') = '42501:sin_empresa';
  assert pg_temp.pista_de('select app.proximos_por_programar()') = '42501:sin_empresa';
  assert pg_temp.pista_de('select app.concentrado_material_proveedor()') = '42501:sin_empresa';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de('select app.solicitudes_del_proveedor()') like '42501:%';
end $$;

-- ── 3. Editar conserva lo que no cambió ─────────────────────────────────────────────────────────
do $$
declare
  cx uuid := pg_temp.u('81');
  p jsonb := pg_temp.pedido(cx);
  r jsonb;
  v_ops jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- La 2 pasa a primera, igual; la vieja 1 cambia cuántas; la 3 se va.
  v_ops := jsonb_build_array(p #> '{opciones,1}', jsonb_set(p #> '{opciones,0}', '{renglones,0,cantidad}', '2'));
  r := app.fn_pedir_material(cx, null, v_ops, 'Otra cosa', (p ->> 'version')::int);
  assert (r ->> 'conservadas')::int = 1 and r ->> 'folio' = '1' and r ->> 'nombre' = 'Material a medida', r::text;
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'confirmado' and p ->> 'opcion_confirmada' = '1' and jsonb_array_length(p -> 'opciones') = 2, p::text;
  assert p #>> '{opciones,1,estado}' = 'pendiente' and p ->> 'observaciones' = 'Otra cosa', p::text;
  -- Solo las observaciones: nada pierde su respuesta.
  r := app.fn_pedir_material(cx, null, p -> 'opciones', null, (p ->> 'version')::int);
  assert (r ->> 'conservadas')::int = 2 and r ->> 'estado' = 'confirmado', r::text;
end $$;

-- ── 4. Otro día, otra hora, suspender ───────────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a1');
  cx uuid := pg_temp.u('81');
  p jsonb;
  l jsonb;
  r jsonb;
begin
  -- Otra hora el mismo día: sigue «Confirmado» y el proveedor ve que cambió.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.mover_por_hora(pg_temp.prog_de(cx), pg_temp.k('s1'), pg_temp.t('a1', h + 5, 600));
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'confirmado' and p ->> 'inicio_antes' is not null and p -> 'dia_antes' = 'null', p::text;
  l := pg_temp.vista('da', cx);
  -- Sus respuestas de la opción 2 se perdieron al editarla, pero la 1 sigue: falta contestar esa.
  assert (l ->> 'inicio_antes')::timestamptz = pg_temp.t('a1', h + 5, 480), l::text;
  perform pg_temp.responder('da', cx, array['*']);
  assert pg_temp.vista('da', cx) ->> 'inicio_antes' is null, 'ya la vio';
  -- Regresa a la hora de antes: nada que señalar.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.mover_por_hora(pg_temp.prog_de(cx), pg_temp.k('s1'), pg_temp.t('a1', h + 5, 480));
  assert pg_temp.pedido(cx) ->> 'inicio_antes' is null;
  -- Otro día: «Solicitado»; sus marcas le salen puestas, sin contar.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.mover_por_hora(pg_temp.prog_de(cx), pg_temp.k('s1'), pg_temp.t('a1', h + 6, 480));
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'solicitado' and p ->> 'dia_antes' = (h + 5)::text and (p ->> 'reconfirmar')::boolean, p::text;
  l := pg_temp.vista('da', cx);
  assert l ->> 'estado' = 'otra_vez' and l ->> 'dia_antes' = (h + 5)::text, l::text;
  assert not exists (select from jsonb_array_elements(l -> 'opciones') o cross join jsonb_array_elements(o -> 'renglones') x
                      cross join jsonb_array_elements(x -> 'claves') k
                      where not (k ->> 'marcada')::boolean or k ->> 'estado' <> 'pendiente'), l::text;
  perform pg_temp.responder('da', cx, array['*']);
  assert pg_temp.pedido(cx) ->> 'estado' = 'confirmado';
  -- «No la tengo» también viene puesto al cambiar de día (1289: `contestada`).
  perform pg_temp.responder('da', cx, '{}', 'No llega a tiempo');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.mover_por_hora(pg_temp.prog_de(cx), pg_temp.k('s1'), pg_temp.t('a1', h + 5, 480));
  l := pg_temp.vista('da', cx);
  assert l ->> 'estado' = 'otra_vez' and l ->> 'nota' = 'No llega a tiempo', l::text;
  assert not exists (select from jsonb_array_elements(l -> 'opciones') o cross join jsonb_array_elements(o -> 'renglones') x
                      cross join jsonb_array_elements(x -> 'claves') k
                      where (k ->> 'marcada')::boolean or not (k ->> 'contestada')::boolean), l::text;
  -- Quitar la fecha: «Solicitado», y pasa a «Próximos por programar».
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_desprogramar(pg_temp.prog_de(cx), 'Prueba');
  assert pg_temp.pedido(cx) ->> 'estado' = 'solicitado';
  assert pg_temp.vista('da', cx) is null;
  l := app.proximos_por_programar();
  assert l #>> '{0,texto}' = 'Paciente de consulta externa. Todavía no está programado. Solo informativo.'
     and l::text !~ '"(estado|id|marcada)"', l::text;
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, null, '{}', '{}')$q$, (pg_temp.sol(cx)).id)) = 'P0001:fuera_de_plazo';
  -- Vuelve a tener fecha, se confirma y se suspende: «Solicitado» otra vez.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(cx, null, pg_temp.k('s1'), pg_temp.t('a1', h + 7, 480), 90);
  perform pg_temp.responder('da', cx, array['*']);
  assert pg_temp.pedido(cx) ->> 'estado' = 'confirmado';
  perform app.fn_suspender(cx, 'suspendida', 'falta_insumos', null, 'Algo', 'mano');
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'solicitado' and (p ->> 'abierto')::boolean, p::text;
end $$;

-- ── 5. La jefatura marca a mano ─────────────────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a1');
  cx uuid := pg_temp.u('82');
  p jsonb;
  r jsonb;
begin
  -- Ninguna pieza con contrato: se queda en «Solicitado» hasta que la jefatura la marque.
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'solicitado' and jsonb_array_length(p #> '{opciones,0,respuestas}') = 0, p::text;
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_marcar_opcion_material(%L, 'confirmada')$q$, p #>> '{opciones,0,id}')) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_marcar_opcion_material((p #>> '{opciones,0,id}')::uuid, 'confirmada', (p ->> 'version')::int);
  assert r ->> 'estado' = 'confirmado', r::text;
  assert pg_temp.pedido(cx) #>> '{opciones,0,a_mano}' = 'Jefa Ortopedia A';
  assert pg_temp.pista_de(format($q$select app.fn_marcar_opcion_material(%L, 'pendiente', %s)$q$, p #>> '{opciones,0,id}', p ->> 'version')) = 'PT409:conflicto_version';
  -- Con otro día, también vuelve a «Solicitado».
  perform pg_temp.programar_por_hora(cx, null, pg_temp.k('s1'), pg_temp.t('a1', h + 9, 480), 60);
  assert pg_temp.pedido(cx) ->> 'estado' = 'solicitado';
  -- «Marcar material» del tablero (0902) sigue sirviendo sobre un pedido del panel.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_marcar_material(cx, null, 'confirmado') ->> 'estado' = 'confirmado';
  assert app.fn_marcar_material(cx, null, 'sin_existencia') ->> 'estado' = 'sin_existencia';
  assert (select estado from public.cirugias where id = cx) = 'programada', 'la cirugía sigue programada';
  assert app.fn_marcar_material(cx, null, 'solicitado') ->> 'estado' = 'solicitado';
  -- Lo último que se sabe manda: marcada a mano, el proveedor avisa después que no la tiene.
  perform app.fn_pedir_material(cx, null, '[{"renglones":[{"tipo":"pieza","clave":"060.211.1718"}]},{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]',
                                null, (pg_temp.sol(cx)).version);
  p := pg_temp.pedido(cx);
  perform app.fn_marcar_opcion_material((p #>> '{opciones,1,id}')::uuid, 'confirmada');
  assert pg_temp.pedido(cx) ->> 'opcion_confirmada' = '2', 'la jefatura dijo cuál';
  perform pg_temp.responder('da', cx, '{}');
  p := pg_temp.pedido(cx);
  assert p ->> 'estado' = 'solicitado' and p #>> '{opciones,1,estado}' = 'sin_existencia', p::text;
  -- Y al revés: no la tiene, pero la jefatura la consiguió; repetir el «no» no la quita.
  perform app.fn_marcar_opcion_material((p #>> '{opciones,1,id}')::uuid, 'confirmada');
  perform pg_temp.responder('da', cx, '{}');
  assert pg_temp.pedido(cx) ->> 'opcion_confirmada' = '2';
end $$;

-- ── 6. A más de un mes, para hoy y urgencias ────────────────────────────────────────────────────
do $$
declare
  h date := pg_temp.hoy('a1');
  cx uuid := pg_temp.u('83');
  v_mes date := (pg_temp.hoy('a1') + interval '1 month')::date;
  l jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_pedir_material(cx, null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642","cantidad":3}]}]');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(cx, null, pg_temp.k('s1'), pg_temp.t('a1', v_mes + 1, 480), 60);
  assert (pg_temp.pedido(cx) ->> 'mas_de_un_mes')::boolean;
  assert pg_temp.vista('da', cx) is null;
  assert app.solicitudes_del_proveedor(v_mes + 1, v_mes + 5) = '[]'::jsonb, 'no se amplía a mano';
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, %L, '{}', '{}')$q$, (pg_temp.sol(cx)).id, v_mes + 1)) = 'P0001:fuera_de_plazo';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.mover_por_hora(pg_temp.prog_de(cx), pg_temp.k('s1'), pg_temp.t('a1', v_mes, 480));
  assert (pg_temp.vista('da', cx) ->> 'respondible')::boolean, 'justo a un mes, sí';
end $$;
reset role;
update public.programaciones_quirofano set fecha = pg_temp.hoy('a1'), inicio = pg_temp.t('a1', pg_temp.hoy('a1'), 1380),
       fin = pg_temp.t('a1', pg_temp.hoy('a1'), 1430) where id = pg_temp.prog_de(pg_temp.u('83'));
set local role authenticated;
do $$
declare
  cx uuid := pg_temp.u('83');
  l jsonb;
  v_ur uuid;
begin
  l := pg_temp.vista('da', cx);
  assert l ->> 'estado' = 'no_se_confirma' and not (l ->> 'respondible')::boolean and not l::text ~ 'precio', l::text;
  assert pg_temp.pista_de(format($q$select pg_temp.responder('da', %L, '{}')$q$, cx)) = 'P0001:fuera_de_plazo';
  l := pg_temp.pedido(cx);
  assert l ->> 'estado' = 'solicitado' and (l ->> 'sin_confirmar')::boolean, l::text;
  -- Urgencia: se pide con el mismo panel encima de su texto; el proveedor solo la ve.
  perform pg_temp.como(pg_temp.u('d5'));
  v_ur := app.fn_solicitar_urgencia(
    '{"nombre":"Urgencia Uno","edad":30,"sexo":"M"}',
    '{"motivo":"fractura_expuesta","diagnostico_cie10":"S82.2","diagnostico_texto":"Fractura expuesta de tibia","procedimiento_cie9":"79.36","procedimiento_texto":"RAFI de tibia","material":{"requiere":true,"texto":"Clavo de tibia"}}'::jsonb || jsonb_build_object('cirujano_id', pg_temp.u('c5')),
    gen_random_uuid());
  l := app.pedido_material(v_ur, null);
  assert (l ->> 'en_texto')::boolean and l ->> 'nombre' = 'Clavo de tibia' and (l ->> 'sin_confirmar')::boolean, l::text;
  perform app.fn_pedir_material(v_ur, null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]');
  l := pg_temp.vista('da', v_ur);
  assert (l ->> 'urgencia')::boolean and not (l ->> 'respondible')::boolean and l ->> 'fecha' = pg_temp.hoy('a1')::text, l::text;
  assert pg_temp.pista_de(format($q$select pg_temp.responder('da', %L, '{}')$q$, v_ur)) = 'P0001:fuera_de_plazo';
  assert app.proximos_por_programar()::text !~ 'Urgencia Uno';
end $$;

-- ── 7. Cambio de contrato con pedidos abiertos ──────────────────────────────────────────────────
-- 84 a h+1 (se queda con su contrato), 82 a h+9 y 81 suspendida (sin fecha): pasan al nuevo.
do $$
declare
  h date := pg_temp.hoy('a1');
  v_contrato jsonb := jsonb_build_object('numero', 'LP-PRUEBA-1340-C', 'anio', extract(year from h)::int,
                                         'vigente_desde', h + 3, 'vigente_hasta', h + 200);
  v_grupos jsonb := '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"],"pasar":true}]';
  v_antes integer;
  p jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_pedir_material(pg_temp.u('84'), null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.u('84'), null, pg_temp.k('s1'), pg_temp.t('a1', h + 1, 480), 60);
  perform pg_temp.responder('da', pg_temp.u('84'), array['*']);
  perform pg_temp.responder('db', pg_temp.u('82'), array['*']);
  assert pg_temp.pedido(pg_temp.u('82')) ->> 'opcion_confirmada' = '2';
  -- Antes de aplicar: qué cambia. No queda nada hecho.
  v_antes := (select count(*) from public.contratos_material);
  p := app.pedidos_que_cambian('contrato', jsonb_build_object('empresa_id', pg_temp.empresa('Implantes Ficticios'),
         'contrato', v_contrato, 'grupos', v_grupos));
  assert (select array_agg((x ->> 'paciente') || ':' || coalesce(x ->> 'dia', '-') || ':' || (x ->> 'estado') || ':' || (x ->> 'despues')
                           order by x ->> 'dia' nulls last) from jsonb_array_elements(p) x)
       = array['Externa Uno:' || (h + 9) || ':confirmado:confirmado', 'Externa Uno:-:solicitado:solicitado'], p::text;
  assert p #>> '{0,piezas,0,de}' = 'Ortomédica Ficticia' and p #>> '{0,piezas,0,a}' = 'Implantes Ficticios', p::text;
  assert (select count(*) from public.contratos_material) = v_antes;
  assert not exists (select from public.material_cambios_proveedor where empresa_nueva is not null and vigente_desde = h + 3);
  assert pg_temp.pedido(pg_temp.u('82')) #>> '{opciones,1,estado}' = 'confirmada', 'el ensayo no toca nada';
  -- El mismo error que daría aplicarlo.
  assert pg_temp.error_de(format($q$select app.pedidos_que_cambian('contrato', %L)$q$, jsonb_build_object('empresa_id',
           pg_temp.empresa('Implantes Ficticios'), 'contrato', v_contrato, 'grupos', jsonb_set(v_grupos, '{0,pasar}', 'false')))) like '22023: %ya l_ trae%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de($q$select app.pedidos_que_cambian('contrato', '{}')$q$) like '42501:%', 'solo la jefatura';
  -- Aplicado: pasa lo que se dijo.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_agregar_contrato_material(pg_temp.empresa('Implantes Ficticios'), null, v_contrato, v_grupos);
  assert pg_temp.claves(pg_temp.opcion((pg_temp.sol(pg_temp.u('84'))).id, 1)) = array['060.725.1642:Ortomédica Ficticia:confirmada'];
  assert pg_temp.claves(pg_temp.opcion((pg_temp.sol(pg_temp.u('82'))).id, 2)) = array['060.725.1642:Implantes Ficticios:pendiente'];
  p := pg_temp.pedido(pg_temp.u('82'));
  assert p ->> 'estado' = 'confirmado' and p ->> 'opcion_confirmada' = '1', 'la 1 no cambió: ' || p;
  assert pg_temp.claves(pg_temp.opcion((pg_temp.sol(pg_temp.u('81'))).id, 1)) = array['060.725.1642:Implantes Ficticios:pendiente'];
  -- Lo que marcó Ortomédica no se le enseña a Implantes.
  assert not exists (select from public.solicitud_material_claves where empresa_id = pg_temp.empresa('Implantes Ficticios')
                                                                     and clave = '060.725.1642' and estado_anterior is not null);
  assert app.pedidos_que_cambian('grupos', jsonb_build_object('contrato_id', pg_temp.contrato('LP-PRUEBA-1340-C'),
           'version', pg_temp.version_contrato('LP-PRUEBA-1340-C'), 'grupos', '[{"nombre":"Vacío","claves":["060.725.1741"]}]'::jsonb)) = '[]'::jsonb,
         'nadie vivo pide esa pieza';
  -- «Aplicar» del Excel: lo mismo, con el cotejo de verdad. La pieza que nadie traía gana proveedor.
  p := pg_temp.pedido(pg_temp.u('82'));
  perform app.fn_pedir_material(pg_temp.u('82'), null, (p -> 'opciones') || '[{"renglones":[{"tipo":"pieza","clave":"060.725.1741"}]}]'::jsonb,
                                null, (p ->> 'version')::int);
  p := app.pedidos_que_cambian('excel', jsonb_build_object('contrato_id', pg_temp.contrato('LP-PRUEBA-1340-C'),
         'version', pg_temp.version_contrato('LP-PRUEBA-1340-C'),
         'archivo', '{"nombre":"prueba.xlsx","hoja":"Hoja 1","fila_encabezado":1,"acomodo":{"clave":"A"}}'::jsonb,
         'renglones', jsonb_build_array(jsonb_build_object('fila', 2, 'grupo', 'Grupo 9', 'clave', '060.725.1741', 'precio', 100,
            'descripcion', (select descripcion_completa from public.claves_material_nacional where clave = '060.725.1741')))));
  assert jsonb_array_length(p) = 1 and p #>> '{0,dia}' = (h + 9)::text and p #> '{0,piezas,0,de}' = 'null'
     and p #>> '{0,piezas,0,a}' = 'Implantes Ficticios', p::text;
  assert not exists (select from public.importaciones_contrato), (select string_agg(x::text, ' ') from public.importaciones_contrato x);
  assert p::text !~ 'precio', p::text;
end $$;

-- ── 8. Piso y lo pedido en texto ────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Piso', '9000000045'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Texto', '9000000052'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.completar(pg_temp.k('p2'));
  assert app.pedido_material(null, pg_temp.k('p1')) ->> 'estado' = 'sin_contestar';
  assert (select estado from app.estados_material('{}', array[pg_temp.k('p1')])) = 'sin_contestar';
  perform app.fn_contestar_material(pg_temp.k('p2'), false);
  assert app.pedido_material(null, pg_temp.k('p2')) ->> 'estado' = 'no_requiere';
  perform app.fn_contestar_material(pg_temp.k('p1'), true);
  assert app.pedido_material(null, pg_temp.k('p1')) ->> 'estado' = 'falta_pedir';
end $$;
do $$
declare
  h date := pg_temp.hoy('a1');
  r jsonb;
  p jsonb;
begin
  -- Se pide desde el paciente: su pendiente queda «Material solicitado», sin nada más que hacer (0642).
  r := app.fn_pedir_material(null, pg_temp.k('p1'), jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('dhs'),
         'renglones', '[{"tipo":"pieza","clave":"060.725.1642"}]'::jsonb)));
  assert (select array_agg(estado || ':' || cierre_nota) from public.pendientes
           where estancia_id = pg_temp.k('p1') and tipo = 'material_osteosintesis') = array['resuelto:Material solicitado · vale M-' || lpad(r ->> 'folio', 6, '0')];
  assert app.vale_material(null, pg_temp.k('p1')) ->> 'paciente' = 'Paciente Piso';
  -- Lo leen igual que siempre Piso y Quirófano.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert exists (select from jsonb_array_elements(app.cola_piso()) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p1')
                   and x -> 'detenido' = 'null' and x #>> '{material,nombre}' = 'DHS de prueba 1340');
  -- Informativo mientras no tenga fecha (sin fecha, ya con el contrato que viene).
  perform pg_temp.como(pg_temp.u('db'));
  assert exists (select from jsonb_array_elements(app.proximos_por_programar()) x where x ->> 'paciente' = 'Paciente Piso'
                   and x ->> 'texto' = 'Paciente hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.');
  -- Al programarlo a h+2 se ata a su cirugía y le toca a quien la trae ese día.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', h + 2, 720), 60,
         p_procedimiento_cie9 => '79.36', p_procedimiento_texto => 'RAFI de prueba', p_diagnostico_cie10 => 'S82.2',
         p_diagnostico_texto => 'Fractura de prueba');
  perform pg_temp.guardar('cx_p1', (r ->> 'cirugia_id')::uuid);
  assert pg_temp.claves(pg_temp.opcion((pg_temp.sol(pg_temp.k('cx_p1'))).id, 1)) = array['060.725.1642:Ortomédica Ficticia:pendiente'];
  perform pg_temp.responder('da', pg_temp.k('cx_p1'), array['*']);

  -- El pedido en texto (0980) se lee y funciona como siempre.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_pedir_material_simple(pg_temp.k('p2'), 'Placa de prueba');
  p := app.pedido_material(null, pg_temp.k('p2'));
  assert p ->> 'nombre' = 'Placa de prueba' and p ->> 'estado' = 'solicitado' and (p ->> 'en_texto')::boolean
     and p -> 'opciones' = '[]' and p ->> 'version' is not null, p::text;
  assert app.fn_marcar_material(null, pg_temp.k('p2'), 'confirmado') ->> 'estado' = 'confirmado';
  -- Se completa con el panel, y ya es un pedido del panel.
  p := app.pedido_material(null, pg_temp.k('p2'));
  perform app.fn_pedir_material(null, pg_temp.k('p2'), '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null, (p ->> 'version')::int);
  p := app.pedido_material(null, pg_temp.k('p2'));
  assert p ->> 'estado' = 'solicitado' and not (p ->> 'en_texto')::boolean and p ->> 'nombre' = 'Material a medida', p::text;
  -- 0980 encima de un pedido del panel: sin texto no lo toca; con texto, lo sustituye.
  p := app.fn_pedir_material_simple(pg_temp.k('p1'), null);
  assert p ->> 'nombre' = 'DHS de prueba 1340' and p ->> 'estado' = 'confirmado', p::text;
  assert app.fn_pedir_material_simple(pg_temp.k('p1'), 'Otra cosa') ->> 'estado' = 'solicitado';
  p := app.pedido_material(null, pg_temp.k('p1'));
  assert (p ->> 'en_texto')::boolean and p ->> 'nombre' = 'Otra cosa', p::text;
  assert pg_temp.vista('da', pg_temp.k('cx_p1')) is null;
end $$;

-- ── 9. Aislamiento ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  a uuid := pg_temp.u('82');
  o jsonb := pg_temp.pedido(a) #> '{opciones,0,id}';
  v_huella text;
  t text;
begin
  -- La vecina pide lo suyo, con su propio folio 1; no ve ni toca nada de A.
  perform pg_temp.como(pg_temp.u('d8'));
  assert app.fn_pedir_material(pg_temp.u('89'), null, jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('sisb'),
            'renglones', '[{"tipo":"pieza","clave":"060.725.1642"}]'::jsonb)), null, null, pg_temp.u('91')) ->> 'folio' = '1',
         'la misma clave de envío en otra unidad es otro pedido';
  assert pg_temp.error_de(format($q$select app.pedido_material(%L, null)$q$, a)) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.pedido_material(null, %L)$q$, pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.vale_material(%L, null)$q$, a)) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]')$q$, a)) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(null, %L, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]')$q$, pg_temp.k('p1'))) like 'P0002:%';
  assert not exists (select from app.estados_material(array[a], array[pg_temp.k('p1')]));
  assert (select count(*) from public.solicitud_material_claves) = 0, 'el residente no lee quién la trae';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null, %s)$q$, pg_temp.u('89'),
           jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego'))))),
           (pg_temp.sol(pg_temp.u('89'))).version)) like '22023: Ese juego completo%';
  foreach t in array array['pedidos', 'opciones', 'renglones', 'claves'] loop
    execute format('select count(*) from public.solicitud_material_%s', t) into v_huella;
    assert v_huella = '1', t || ': ' || v_huella;
  end loop;
  assert pg_temp.error_de(format($q$select app.fn_marcar_opcion_material(%L, 'confirmada')$q$, o #>> '{}')) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_marcar_material(%L, null, 'confirmado')$q$, a)) like 'P0002:%';
  -- Cada proveedor, lo de su empresa y su unidad.
  perform pg_temp.como(pg_temp.u('de'));
  assert jsonb_array_length(app.proximos_por_programar()) = 1 and app.solicitudes_del_proveedor() = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_responder_material(%L, null, '{}', '{}')$q$, (pg_temp.sol(a)).id)) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('da'));
  assert app.proximos_por_programar()::text !~ 'Externa Vecina';
  foreach t in array array['solicitudes_material', 'solicitud_material_pedidos', 'solicitud_material_opciones',
                           'solicitud_material_renglones', 'solicitud_material_claves'] loop
    execute format('select count(*) from public.%s', t) into v_huella;
    assert v_huella = '0', 'el proveedor no lee tablas: ' || t;
  end loop;
  -- La colegiada, nada.
  perform pg_temp.como(pg_temp.u('dc'));
  assert (select count(*) from public.solicitud_material_opciones) = 0;
  assert pg_temp.error_de(format($q$select app.pedido_material(%L, null)$q$, a)) like '42501:%';
  assert pg_temp.error_de('select * from app.estados_material(''{}'')') like '42501:%';
  -- La respuesta del proveedor toca la solicitud (es lo que mueve la huella de los tableros).
  v_huella := (pg_temp.sol(a)).version;
  perform pg_temp.responder('db', a, '{}');
  assert (pg_temp.sol(a)).version > v_huella::integer;
end $$;
reset role;

rollback;
