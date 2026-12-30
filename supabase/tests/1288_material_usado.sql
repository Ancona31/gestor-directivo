-- Pruebas de 1287–1288 (Material, etapa B: el material que se usó). Dos unidades, como la 1283.
-- Empresas, contratos y números inventados.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001345' || n)::uuid $$;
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '13450005');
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
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9100000011'), '1M1990OR', 'Externa Uno'),
  (pg_temp.u('72'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9100000029'), '1M1990OR', 'Externa Dos'),
  (pg_temp.u('79'), pg_temp.u('a2'), pg_temp.u('b2'), app.normalizar_nss('9100000094'), '1M1990OR', 'Externa Vecina');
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
    jsonb_build_object('numero', 'LP-PRUEBA-1345-A', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"]}]');
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1345-B', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]');
  perform pg_temp.guardar('juego', app.fn_guardar_juego_material(null, 'Tornillería de prueba 1345',
                                                                 array['060.899.0305', '060.899.0370'], null));
  perform pg_temp.guardar('dhs', app.fn_guardar_sistema_material(null, 'DHS de prueba 1345', 'cadera', 'Fractura de cadera',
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
    jsonb_build_object('numero', 'LP-PRUEBA-1345-V', 'anio', extract(year from pg_temp.hoy('a2'))::int,
                       'vigente_desde', pg_temp.hoy('a2') - 100, 'vigente_hasta', pg_temp.hoy('a2') + 100),
    '[{"nombre":"Grupo 1","claves":["060.725.1642"]}]');
  perform pg_temp.guardar('sisb', app.fn_guardar_sistema_material(null, 'Sistema vecino 1345', 'mano', null,
    jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642')), '{}', null));
end $$;
reset role;
-- Cada proveedor queda ligado a su empresa (lo hace Acceso; aquí, a mano).
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Ortomédica Ficticia') where personal_id = pg_temp.u('aa');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Implantes Ficticios') where personal_id = pg_temp.u('bb');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Vecina Ficticia') where personal_id = pg_temp.u('ee');

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['material_usado', 'material_usado_renglones', 'material_usado_costos'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE, DELETE, TRUNCATE'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'), t;
  end loop;
  -- Placas en orificios; tornillos, clavos y clavillos en milímetros; lo demás no se anota.
  assert (select array_agg(pide_medida || ':' || medida_min || '-' || medida_max order by clave)
            from public.claves_material_nacional where clave in ('060.046.1263', '060.725.1642', '060.899.0305'))
       = array['mm:100.0-350.0', 'orificios:2.0-12.0', 'mm:10.0-110.0'];
  assert not exists (select from public.claves_material_nacional where tipo = 'placa' and pide_medida is distinct from 'orificios');
end $$;

-- ── 1. Precios del contrato y una cirugía de hoy con pedido ─────────────────────────────────────
update public.contrato_claves set precio_unitario = 1500 where servicio_id = pg_temp.u('b1') and clave = '060.725.1642';
update public.contrato_claves set precio_unitario = 40 where servicio_id = pg_temp.u('b1') and clave = '060.899.0305';
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_pedir_material(pg_temp.u('81'), null, jsonb_build_array(
    jsonb_build_object('sistema_id', pg_temp.k('dhs'), 'renglones', jsonb_build_array(
      jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642', 'cantidad', 1),
      jsonb_build_object('tipo', 'pieza', 'clave', '060.046.1263', 'medida', '2.0 mm'),
      jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego')))),
    '{"renglones":[{"tipo":"pieza","clave":"060.211.1718"}]}'::jsonb));
  assert pg_temp.pista_de(format($q$select app.fn_guardar_material_usado(%L, '{"no_se_uso":true}')$q$, pg_temp.u('81'))) = 'P0001:estado',
         'sin fecha todavía no se registra';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.u('81'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 3, 480), 60);
end $$;
reset role;
update public.programaciones_quirofano set fecha = pg_temp.hoy('a1') where id = pg_temp.prog_de(pg_temp.u('81'));

-- ── 2. Registrar, qué falta y completar ─────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  v_prohibido constant text := 'precio|1500|ortom|empresa|contrato';
  v_azar constant text := '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?';
  cx uuid := pg_temp.u('81');
  u jsonb;
  o1 uuid;
  v_q text := $q$select app.fn_guardar_material_usado(%L, %L)$q$;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  u := app.material_usado_de(cx);
  assert u -> 'version' = 'null' and u ->> 'falta' = '["qué material se usó"]' and jsonb_array_length(u -> 'opciones') = 2, u::text;
  -- Para palomear: la placa, el clavillo de 2.0 y las dos claves del juego, con su rango.
  assert (select array_agg((x ->> 'clave') || ':' || coalesce(x ->> 'pide', '-') || ':' || coalesce(x ->> 'juego', '-'))
            from jsonb_array_elements(u #> '{opciones,0,piezas}') x)
       = array['060.725.1642:orificios:-', '060.046.1263:mm:-', '060.899.0305:mm:Tornillería de prueba 1345',
               '060.899.0370:mm:Tornillería de prueba 1345'], u::text;
  o1 := (u #>> '{opciones,0,id}')::uuid;
  assert not exists (select from app.material_usado_pendiente()), 'todavía no se opera';
  -- Lo que no se puede.
  assert pg_temp.error_de(format(v_q, cx, '{}')) like '22023: Marca qué se usó%';
  assert pg_temp.error_de(format(v_q, cx, '{"no_se_uso":true,"renglones":[{"clave":"060.725.1642"}]}')) like '22023: «No se usó» va sin piezas%';
  assert pg_temp.error_de(format(v_q, cx, '{"renglones":[{"clave":"060.000.0000"}]}')) like '22023: Esa clave no está%';
  assert pg_temp.error_de(format(v_q, cx, '{"renglones":[{"clave":"060.725.1642","medidas":[{"valor":4.5,"cantidad":1}]}]}')) like '22023: Revisa las medidas%', 'orificios enteros';
  assert pg_temp.error_de(format(v_q, cx, '{"renglones":[{"clave":"060.899.0305","medidas":[{"valor":-3,"cantidad":1}]}]}')) like '22023: Revisa las medidas%';
  assert pg_temp.error_de(format(v_q, cx, '{"renglones":[{"clave":"060.899.0305"},{"clave":"0608990305"}]}')) like '22023: % está dos veces';
  assert pg_temp.error_de(format(v_q, cx, jsonb_build_object('opcion_id', gen_random_uuid(), 'renglones', '[{"clave":"060.725.1642"}]'::jsonb))) like '22023: Esa opción no es%';
  -- Incompleto se guarda y dice qué falta. Repetir una medida la suma; fuera de rango (99) no detiene.
  u := app.fn_guardar_material_usado(cx, jsonb_build_object('opcion_id', o1, 'renglones',
         '[{"clave":"060.725.1642","medidas":[{"valor":6,"cantidad":1}]},
           {"clave":"060.899.0305","medidas":[{"valor":22,"cantidad":1},{"valor":20,"cantidad":3},{"valor":22,"cantidad":1},{"valor":999,"cantidad":1}]},
           {"clave":"060.046.1263","medida":"2.0 mm"}]'::jsonb), null, pg_temp.u('92'));
  assert (select array_agg(x) from jsonb_array_elements_text(u -> 'falta') x) = array[
           'longitud de ' || (select x ->> 'nombre' from jsonb_array_elements(u -> 'renglones') x where x ->> 'clave' = '060.046.1263')], u::text;
  assert u #> '{renglones,1,medidas}' = '[{"valor": 20, "cantidad": 3}, {"valor": 22, "cantidad": 2}, {"valor": 999, "cantidad": 1}]'
     and u #>> '{renglones,1,cantidad}' = '6', u::text;
  -- Sin los id al azar ni la hora: un uuid puede traer «1500» y no es un precio.
  assert regexp_replace(u::text, v_azar, '', 'gi') !~* v_prohibido, u::text;
  assert regexp_replace((u || '{"x":1500.00}')::text, v_azar, '', 'gi') ~* v_prohibido, 'un precio sí se notaría';
  assert regexp_replace((u || '{"x":"8cc15000-5e4b-4621-92bb-b5bb69436053","y":"2026-12-27T03:41:28.150012+00:00"}')::text, v_azar, '', 'gi')
         !~* v_prohibido, 'ni un id ni una hora lo son';
  -- Doble toque: igual. Sin la versión a la vista: no pisa.
  assert app.fn_guardar_material_usado(cx, '{"no_se_uso":true}', null, pg_temp.u('92')) -> 'version' = u -> 'version';
  assert pg_temp.pista_de(format(v_q, cx, '{"no_se_uso":true}')) = 'PT409:conflicto_version';
  assert (select count(*) from public.material_usado_costos) = 0, 'el residente no lee precios';
  assert (select count(*) from public.material_usado_renglones) = 5;
end $$;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Congelado con el contrato y el precio de ese día; lo que nadie trae, sin precio.
  assert (select array_agg(distinct r.clave || ':' || coalesce(k.precio_unitario::text, '-') || ':' || (k.contrato_id is not null))
            from public.material_usado_costos k join public.material_usado_renglones r on r.id = k.renglon_id)
       = array['060.046.1263:-:false', '060.725.1642:1500.00:true', '060.899.0305:40.00:true'];
end $$;
reset role;
update public.contrato_claves set precio_unitario = 9999 where servicio_id = pg_temp.u('b1') and clave in ('060.725.1642', '060.899.0305');
update public.cirugias set estado = 'realizada', cerrada_en = now(), entrada_quirofano = now(), procedimiento_realizado_texto = 'RAFI de prueba'
 where id in (pg_temp.u('81'), pg_temp.u('82'));
set local role authenticated;
do $$
declare
  cx uuid := pg_temp.u('81');
  u jsonb;
begin
  -- Ya operada: queda pendiente con lo que falta. La de antes, sin pedido del panel, no.
  perform pg_temp.como(pg_temp.u('d5'));
  assert (select array_agg(p.cirugia_id::text || cardinality(p.falta) || p.dia) from app.material_usado_pendiente() p)
       = array[cx::text || '1' || pg_temp.hoy('a1')];
  -- Se completa después, y ya no está pendiente. El precio de aquel día no se mueve.
  u := app.material_usado_de(cx);
  u := app.fn_guardar_material_usado(cx, jsonb_build_object('opcion_id', u -> 'opcion_id', 'renglones',
         '[{"clave":"060.725.1642","medidas":[{"valor":6,"cantidad":1}]},{"clave":"060.046.1263","medida":"2 mm","medidas":[{"valor":150,"cantidad":2}]}]'::jsonb),
         (u ->> 'version')::int);
  assert u -> 'falta' = '[]' and u ->> 'registrado_por' = 'Base Cinco', u::text;
  assert not exists (select from app.material_usado_pendiente());
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select k.precio_unitario from public.material_usado_costos k join public.material_usado_renglones r on r.id = k.renglon_id
           where r.clave = '060.725.1642' and r.anulado_en is null) = 1500;
  -- «No se usó»: completo.
  u := app.fn_guardar_material_usado(cx, '{"no_se_uso":true}', (u ->> 'version')::int);
  assert (u ->> 'no_se_uso')::boolean and u -> 'falta' = '[]' and u -> 'renglones' = '[]', u::text;
end $$;

-- ── 2 bis. 1290: anular el cierre y volver a cerrar; el material no lo detiene ───────────────────
do $$
declare
  cx uuid := pg_temp.u('81');
  u jsonb;
  r jsonb;
begin
  -- Lo usado, a medias, y la cirugía cerrada: pendiente.
  perform pg_temp.como(pg_temp.u('d6'));
  u := app.material_usado_de(cx);
  u := app.fn_guardar_material_usado(cx, jsonb_build_object('opcion_id', u #> '{opciones,0,id}', 'renglones',
         '[{"clave":"060.725.1642","medidas":[{"valor":6,"cantidad":1}]},{"clave":"060.899.0305"}]'::jsonb), (u ->> 'version')::int);
  assert (select count(*) from app.material_usado_pendiente()) = 1;
  -- Se anula: lo anotado sigue ahí y deja de estar pendiente mientras no se cierre.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_anular_cierre(cx, 'Se cerró la que no era');
  assert not exists (select from app.material_usado_pendiente()), 'no está cerrada';
  perform pg_temp.como(pg_temp.u('d6'));
  u := app.material_usado_de(cx);
  assert not (u ->> 'operada')::boolean and jsonb_array_length(u -> 'renglones') = 2, u::text;
  -- Se cierra otra vez sin mandar material: no se detiene, y el pendiente vuelve con lo que faltaba.
  r := app.fn_cerrar_cirugia(cx, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
         'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true, 'herida', 'limpia',
         'cirujano_id', pg_temp.u('c5'), 'destino', 'casa', 'sale', 'alta', 'material', '[]'::jsonb), 'mano');
  assert r ->> 'estado' = 'realizada', r::text;
  assert (select cardinality(p.falta) from app.material_usado_pendiente() p where p.cirugia_id = cx) = 1;
  -- Y se corrige encima de lo anotado.
  u := app.fn_guardar_material_usado(cx, jsonb_build_object('opcion_id', u #> '{opciones,0,id}', 'renglones',
         '[{"clave":"060.725.1642","medidas":[{"valor":6,"cantidad":1}]},{"clave":"060.899.0305","medidas":[{"valor":20,"cantidad":4}]}]'::jsonb),
         (u ->> 'version')::int);
  assert u -> 'falta' = '[]' and not exists (select from app.material_usado_pendiente());
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.material_usado_renglones where anulado_en is not null) > 0, 'nada se borra';
end $$;
-- Lo que se pidió solo en texto (Piso) también queda pendiente; lo cerrado con la lista de antes, no.
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
select c.unidad_id, c.servicio_id, 'externa', c.id, 'DHS', 'solicitado', pg_temp.u('c5') from public.cirugias c where c.id = pg_temp.u('82');
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert (select p.falta from app.material_usado_pendiente() p where p.cirugia_id = pg_temp.u('82')) = array['qué material se usó'];
end $$;
reset role;
insert into public.cirugia_material_usado (unidad_id, servicio_id, cirugia_id, descripcion, cantidad, de_solicitud, registrado_por)
select c.unidad_id, c.servicio_id, c.id, 'DHS', 1, true, pg_temp.u('c5') from public.cirugias c where c.id = pg_temp.u('82');
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert not exists (select from app.material_usado_pendiente());
end $$;

-- ── 3. Aislamiento ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  n integer;
  e text;
begin
  foreach e in array array['d8', 'de', 'da', 'dc'] loop
    perform pg_temp.como(pg_temp.u(e));
    foreach t in array array['material_usado', 'material_usado_renglones', 'material_usado_costos'] loop
      execute format('select count(*) from public.%s', t) into n;
      assert n = 0, e || ' lee ' || t;
    end loop;
    assert pg_temp.error_de(format($q$select app.material_usado_de(%L)$q$, pg_temp.u('81'))) ~ '^(P0002|42501):', e;
    assert pg_temp.error_de(format($q$select app.fn_guardar_material_usado(%L, '{"no_se_uso":true}')$q$, pg_temp.u('81'))) ~ '^(P0002|42501):', e;
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.material_usado_costos) = 0, 'la jefatura vecina no ve precios de A';
  assert not exists (select from app.material_usado_pendiente());
end $$;
reset role;

rollback;
