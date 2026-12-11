-- Pruebas de 1053–1055 (Quirófano, Q5A: el pedido de material y lo que leerá la página del
-- proveedor). Dos unidades:
--   A (a1): Ortopedia A (b1): jefa e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--     (equipo d6), colegiada ca (equipo dc), proveedores aa (Ortomédica, equipo da), bb (Implantes,
--     equipo db) y cc (sin empresa ligada, equipo dd).
--   B (a2): Ortopedia B (b2), la vecina: jefe e2 (cuenta f2), residente c8 (equipo d8), proveedor ee
--     (Vecina, equipo de).
-- Empresas, contratos y números inventados; ningún precio. Fechas relativas a hoy de cada unidad.
-- 0. Forma: RLS forzada, solo lectura (las claves, solo jefatura), sin escritura directa,
--    auditoría; lo interno sin EXECUTE; ninguna función de la app recibe servicio ni unidad.
-- 1. Pedir: «Falta pedir el material» detiene programar; base y residente piden (hasta 3 opciones,
--    sistema o a medida); validaciones; idempotencia; versión; nadie elige proveedor (lo resuelve la
--    base, repartido entre dos y «sin proveedor»); médico sin proveedor, jefatura con proveedor.
-- 2. Proveedor: ve solo sus claves de lo programado a ≤ 30 días (sin precios ni otros proveedores);
--    responde clave por clave; estados de la opción y de la solicitud; confirmar a mano; cambiar de
--    día regresa a «Solicitado»; sin existencia no desprograma; plazo; concentrado; próximos.
-- 3. Cierre: precarga lo pedido de la opción confirmada.
-- 4. Cambio de proveedor: pedidos abiertos con esas claves según la fecha de la cirugía.
-- 5. Piso: pedir desde el paciente cumple el pendiente y lo saca de «Detenidos»; al programar, la
--    solicitud se ata a la cirugía con su fecha.
-- 6. Consulta externa: la solicitud pide con el mismo panel.
-- 7. Aislamiento: la vecina, la colegiada y cada proveedor no ven ni tocan nada ajeno; huella.
begin;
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001053' || n)::uuid $$;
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
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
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
  select array_agg(k.clave || ':' || coalesce(e.nombre, '-') || ':' || k.estado order by k.clave)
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '10530005');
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
  foreach t in array array['solicitud_material_opciones', 'solicitud_material_renglones', 'solicitud_material_claves'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE, DELETE, TRUNCATE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
    assert (select attnotnull from pg_attribute where attrelid = ('public.' || t)::regclass and attname = 'unidad_id'), t;
    assert (select attnotnull from pg_attribute where attrelid = ('public.' || t)::regclass and attname = 'servicio_id'), t;
  end loop;
  foreach f in array array['app.material_opciones_validas(uuid, uuid, jsonb)', 'app.material_observaciones_validas(text)',
                           'app.material_poner_opciones(public.solicitudes_material, jsonb, uuid)',
                           'app.material_fecha_de(public.solicitudes_material)', 'app.material_recalcular(uuid)',
                           'app.material_resolver(uuid, date)', 'app.material_marcar_claves(uuid, uuid, text, uuid)',
                           'app.material_para_cierre(public.solicitudes_material)', 'app.proveedor_de_la_sesion()',
                           'app.material_del_proveedor(uuid, uuid, uuid)', 'app.cirugia_para_proveedor(public.cirugias)',
                           'app.material_regresa()', 'app.material_fecha_cambia()', 'app.material_cirugia_atada()',
                           'app.material_cambio_de_proveedor()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)', 'app.pedido_material(uuid, uuid)',
                           'app.fn_marcar_opcion_material(uuid, text, integer)', 'app.solicitudes_del_proveedor(date, date)',
                           'app.proximos_por_programar()', 'app.fn_responder_material(uuid, text[], text)',
                           'app.concentrado_material_proveedor(date, date)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f;
  end loop;
  -- Ninguna función de la app recibe unidad, servicio, empresa ni proveedor.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_pedir_material', 'pedido_material', 'fn_marcar_opcion_material',
                                          'solicitudes_del_proveedor', 'proximos_por_programar', 'fn_responder_material',
                                          'concentrado_material_proveedor')
                        and exists (select from unnest(p.proargnames) a
                                     where a in ('p_unidad', 'p_servicio', 'p_empresa', 'p_proveedor')));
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
    jsonb_build_object('numero', 'LP-PRUEBA-1053-A', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"]}]');
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Implantes Ficticios"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1053-B', 'anio', extract(year from h)::int,
                       'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 6 · Clavo cefalomedular","claves":["060.211.1718"]}]');
  perform pg_temp.guardar('juego', app.fn_guardar_juego_material(null, 'Tornillería de prueba 1053',
                                                                 array['060.899.0305', '060.899.0370'], null));
  perform pg_temp.guardar('dhs', app.fn_guardar_sistema_material(null, 'DHS de prueba 1053', 'cadera', 'Fractura de cadera',
    jsonb_build_array(
      jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642', 'principal', true),
      jsonb_build_object('tipo', 'pieza', 'clave', '060.211.1718', 'principal', true),
      jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego')),
      jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1741', 'complemento', true)),
    array['79.35'], null));
  -- B: su quirófano, un contrato con k1 y un sistema propio.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'ORT')), null));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Vecina Ficticia"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1053-V', 'anio', extract(year from pg_temp.hoy('a2'))::int,
                       'vigente_desde', pg_temp.hoy('a2') - 100, 'vigente_hasta', pg_temp.hoy('a2') + 100),
    '[{"nombre":"Grupo 1","claves":["060.725.1642"]}]');
  perform pg_temp.guardar('sisb', app.fn_guardar_sistema_material(null, 'Sistema vecino 1053', 'mano', null,
    jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1642', 'principal', true)), '{}', null));
end $$;
reset role;
-- Cada proveedor queda ligado a su empresa (lo hace Acceso; aquí, a mano).
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Ortomédica Ficticia') where personal_id = pg_temp.u('aa');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Implantes Ficticios') where personal_id = pg_temp.u('bb');
update public.proveedores_miembros set referencia_externa = pg_temp.empresa('Vecina Ficticia') where personal_id = pg_temp.u('ee');

-- ── 1. Pedir ────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 5;
  dhs jsonb := jsonb_build_object('sistema_id', pg_temp.k('dhs'), 'renglones', jsonb_build_array(
                 jsonb_build_object('tipo', 'pieza', 'clave', '0607251642', 'cantidad', 1, 'complemento', ' 4   orificios '),
                 jsonb_build_object('tipo', 'pieza', 'clave', '060.211.1718', 'cantidad', 1),
                 jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego'))));
  medida jsonb := jsonb_build_object('sistema_id', null, 'renglones', jsonb_build_array(
                    jsonb_build_object('tipo', 'pieza', 'clave', '060.725.1741', 'cantidad', 2)));
  r jsonb;
  p jsonb;
  m public.solicitudes_material;
begin
  -- Sin material al menos solicitado no se programa.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_programar(%L, null, %L, %L, 90)$q$,
           pg_temp.u('81'), pg_temp.k('s1'), pg_temp.t('a1', d, 480))) = 'P0001: Falta pedir el material';
  -- Validaciones (médico de base).
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, '[]', null)$q$, pg_temp.u('81')))
         like '22023: Pide de una a tres opciones%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           jsonb_build_array(medida, medida, medida, medida))) like '22023: Pide de una a tres%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('sisb'), 'renglones', medida -> 'renglones'))))
         like '22023: Ese sistema ya no se puede pedir%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           '[{"renglones":[{"tipo":"pieza","clave":"060.000.0000"}]}]')) like '22023: Esa clave no está en el catálogo%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           '[{"renglones":[{"tipo":"pieza","clave":"060.725.1741"},{"tipo":"pieza","clave":"0607251741"}]}]'))
         like '22023: Una pieza va dos veces%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           '[{"renglones":[{"tipo":"pieza","clave":"060.725.1741","cantidad":100}]}]')) like '22023: «¿Cuántas vas a ocupar?»%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           '[{"renglones":[]}]')) like '22023: La opción 1 no tiene piezas%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('81'),
           jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(
             jsonb_build_object('tipo', 'juego', 'juego_id', gen_random_uuid())))))) like '22023: Ese juego completo no existe%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, %L)$q$, pg_temp.u('81'),
           jsonb_build_array(medida), repeat('x', 301))) like '22023: Las observaciones caben en 300%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, %L, %L, null)$q$, pg_temp.u('81'), gen_random_uuid(),
           jsonb_build_array(medida))) like '22023: Elige la cirugía o el paciente%';
  -- El médico de base pide: DHS (repartido entre dos proveedores y con una clave sin proveedor) y,
  -- de segunda, material a medida sin proveedor.
  r := app.fn_pedir_material(pg_temp.u('81'), null, jsonb_build_array(dhs, medida), '  Llevar   arco en C ', null, pg_temp.u('91'));
  assert r ->> 'estado' = 'solicitado' and r ->> 'nombre' = 'DHS de prueba 1053' and not (r ->> 'repetido')::boolean, r::text;
  perform pg_temp.guardar('m81', (r ->> 'solicitud_id')::uuid);
  -- La misma clave = el mismo pedido.
  assert (app.fn_pedir_material(pg_temp.u('81'), null, jsonb_build_array(medida), null, null, pg_temp.u('91')) ->> 'repetido')::boolean;
  -- Lo que ve el médico: sin proveedor.
  p := app.pedido_material(pg_temp.u('81'), null);
  assert p ->> 'estado' = 'solicitado' and p ->> 'observaciones' = 'Llevar arco en C' and not (p ->> 'legado')::boolean, p::text;
  assert jsonb_array_length(p -> 'opciones') = 2, p::text;
  assert p -> 'opciones' -> 0 -> 'renglones' -> 0 ->> 'complemento' = '4 orificios', p::text;
  assert p -> 'opciones' -> 0 -> 'renglones' -> 0 ->> 'clave' = '060.725.1642', p::text;
  assert p -> 'opciones' -> 0 -> 'renglones' -> 2 ->> 'tipo' = 'juego' and p -> 'opciones' -> 0 -> 'renglones' -> 2 -> 'cantidad' = 'null', p::text;
  assert p -> 'opciones' -> 1 ->> 'nombre' = 'Material a medida', p::text;
  assert not (p -> 'opciones' -> 0 ? 'proveedores') and not (p -> 'opciones' -> 0 ? 'sin_proveedor'), 'el médico no ve proveedor';
  assert p::text !~* 'ortom|implantes|precio', p::text;
  -- El residente también pide y lee.
  perform pg_temp.como(pg_temp.u('d6'));
  assert (app.fn_pedir_material(pg_temp.u('82'), null, jsonb_build_array(medida), null) ->> 'estado') = 'solicitado';
  assert app.pedido_material(pg_temp.u('81'), null) ->> 'nombre' = 'DHS de prueba 1053';
  -- Versión: con la que se tenía a la vista.
  m := pg_temp.sol(pg_temp.u('81'));
  assert pg_temp.pista_de(format($q$select app.fn_pedir_material(%L, null, %L, null, %s)$q$, pg_temp.u('81'),
           jsonb_build_array(dhs, medida), m.version - 1)) = '40001:conflicto_version';
  -- Lo que ve la jefatura: el proveedor de cada opción y «sin proveedor».
  perform pg_temp.cuenta(pg_temp.u('f1'));
  p := app.pedido_material(pg_temp.u('81'), null);
  assert p -> 'opciones' -> 0 -> 'proveedores' = '[{"empresa": "Implantes Ficticios", "estado": "pendiente"}, {"empresa": "Ortomédica Ficticia", "estado": "pendiente"}]'::jsonb, p::text;
  assert (p -> 'opciones' -> 0 ->> 'sin_proveedor')::boolean and (p -> 'opciones' -> 1 ->> 'sin_proveedor')::boolean, p::text;
  assert p::text !~* 'precio', p::text;
  -- Ahora sí se programa (a 5 días), con aviso de material sin confirmar.
  r := app.fn_programar(pg_temp.u('81'), null, pg_temp.k('s1'), pg_temp.t('a1', d, 480), 90);
  assert r ->> 'estado' = 'programada' and r -> 'avisos' @> '[{"clave": "material_sin_confirmar"}]', r::text;
end $$;
reset role;
do $$
begin
  -- Nadie eligió proveedor: lo resolvió la base, clave por clave (el juego, en sus claves).
  assert pg_temp.claves(pg_temp.opcion(pg_temp.k('m81'), 1))
       = array['060.211.1718:Implantes Ficticios:pendiente', '060.725.1642:Ortomédica Ficticia:pendiente',
               '060.899.0305:Ortomédica Ficticia:pendiente', '060.899.0370:-:pendiente'],
         pg_temp.claves(pg_temp.opcion(pg_temp.k('m81'), 1))::text;
  assert pg_temp.claves(pg_temp.opcion(pg_temp.k('m81'), 2)) = array['060.725.1741:-:pendiente'];
  assert (select requiere_material from public.cirugias where id = pg_temp.u('82'));
  -- Ningún precio en las tablas del pedido.
  assert not exists (select from information_schema.columns
                      where table_schema = 'public' and column_name ~ 'precio'
                        and table_name in ('solicitudes_material', 'solicitud_material_opciones',
                                           'solicitud_material_renglones', 'solicitud_material_claves'));
end $$;

-- ── 2. Proveedor ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 5;
  l jsonb;
  o1 uuid := pg_temp.opcion(pg_temp.k('m81'), 1);
  o2 uuid := pg_temp.opcion(pg_temp.k('m81'), 2);
  r jsonb;
begin
  -- Ortomédica: solo sus claves (k1 suelta y k2 del juego), con lo de la cirugía; ni precios ni otros.
  perform pg_temp.como(pg_temp.u('da'));
  l := app.solicitudes_del_proveedor();
  assert jsonb_array_length(l) = 1, l::text;
  assert l -> 0 ->> 'paciente' = 'Externa Uno' and l -> 0 ->> 'fecha' = d::text and (l -> 0 ->> 'respondible')::boolean
     and l -> 0 ->> 'observaciones' = 'Llevar arco en C' and l -> 0 ->> 'diagnostico' = 'Fractura de cadera', l::text;
  assert jsonb_array_length(l -> 0 -> 'opciones') = 1, 'la opción 2 no es suya';
  assert (select array_agg(c ->> 'clave' order by c ->> 'clave') from jsonb_array_elements(l -> 0 -> 'opciones' -> 0 -> 'claves') c)
       = array['060.725.1642', '060.899.0305'], l::text;
  assert l -> 0 -> 'opciones' -> 0 -> 'claves' -> 1 ->> 'juego' = 'Tornillería de prueba 1053', l::text;
  assert l::text !~* 'implantes|precio|060\.211\.1718|060\.899\.0370', l::text;
  -- Concentrado: k1 una pieza; k2 sin número (juego).
  assert (select array_agg(format('%s:%s:%s:%s', c.clave, c.cantidad, c.sin_cantidad, c.cirugias) order by c.clave)
            from app.concentrado_material_proveedor() c) = array['060.725.1642:1:0:1', '060.899.0305:0:1:1'];
  -- Implantes: solo k3.
  perform pg_temp.como(pg_temp.u('db'));
  l := app.solicitudes_del_proveedor();
  assert (select array_agg(c ->> 'clave') from jsonb_array_elements(l -> 0 -> 'opciones' -> 0 -> 'claves') c)
       = array['060.211.1718'], l::text;
  assert l::text !~* 'ortom|precio', l::text;
  -- Una opción ajena o una clave que no es suya.
  assert pg_temp.error_de(format($q$select app.fn_responder_material(%L, '{}')$q$, o2)) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_responder_material(%L, array['060.725.1642'])$q$, o1)) like '22023: Solo puedes marcar tus piezas%';
  -- Sin empresa ligada: no ve nada.
  perform pg_temp.como(pg_temp.u('dd'));
  assert pg_temp.pista_de('select app.solicitudes_del_proveedor()') = '42501:sin_empresa';
  assert pg_temp.pista_de('select app.proximos_por_programar()') = '42501:sin_empresa';
  -- Jefe, médico y residente no son proveedores.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de('select app.solicitudes_del_proveedor()') like '42501:%';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_responder_material(%L, '{}')$q$, o1)) like '42501:%';

  -- a. Ortomédica tiene todo; Implantes también. Sigue «Solicitado»: k4 no la trae nadie.
  perform pg_temp.como(pg_temp.u('da'));
  r := app.fn_responder_material(o1, array['0607251642', '060.899.0305'], ' Llega a las 7 ');
  assert r ->> 'estado' = 'confirmada' and (r ->> 'confirmadas')::int = 2 and (r ->> 'sin_existencia')::int = 0, r::text;
  perform pg_temp.como(pg_temp.u('db'));
  perform app.fn_responder_material(o1, array['060.211.1718']);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.pedido_material(pg_temp.u('81'), null) ->> 'estado' = 'solicitado';
  assert app.pedido_material(pg_temp.u('81'), null) -> 'opciones' -> 0 -> 'proveedores'
       = '[{"empresa": "Implantes Ficticios", "estado": "confirmada"}, {"empresa": "Ortomédica Ficticia", "estado": "confirmada"}]'::jsonb;
  -- b. La jefatura confirma a mano lo que no tiene proveedor: «Confirmado · opción 1».
  r := app.fn_marcar_opcion_material(o1, 'confirmada', (pg_temp.sol(pg_temp.u('81'))).version);
  assert r ->> 'estado' = 'confirmado' and (r ->> 'opcion_confirmada')::int = 1, r::text;
  -- El médico no confirma a mano.
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_marcar_opcion_material(%L, 'confirmada', null)$q$, o1)) like '42501:%';
end $$;
reset role;
do $$
declare
  o1 uuid := pg_temp.opcion(pg_temp.k('m81'), 1);
begin
  -- Queda quién y cuándo; lo del proveedor no se pisa (confirmado mixto = vía jefe).
  assert (select confirmada_via = 'jefe' and confirmada_en is not null and opcion_confirmada = 1
            from public.solicitudes_material where id = pg_temp.k('m81'));
  assert (select respondida_por = pg_temp.u('aa') and respondida_via = 'proveedor' and nota = 'Llega a las 7'
            from public.solicitud_material_claves where opcion_id = o1 and clave = '060.725.1642');
  assert (select respondida_por = pg_temp.u('e1') and respondida_via = 'jefe'
            from public.solicitud_material_claves where opcion_id = o1 and clave = '060.899.0370');
end $$;
set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') + 5;
  o1 uuid := pg_temp.opcion(pg_temp.k('m81'), 1);
  o2 uuid := pg_temp.opcion(pg_temp.k('m81'), 2);
  r jsonb;
  c jsonb;
begin
  -- c. Cambia de día: regresa a «Solicitado» y el proveedor reconfirma.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_mover_programacion(pg_temp.prog_de(pg_temp.u('81')), pg_temp.k('s1'), pg_temp.t('a1', d + 1, 480));
  assert r -> 'avisos' @> '[{"clave": "material_regresa"}]', r::text;
  assert app.pedido_material(pg_temp.u('81'), null) ->> 'estado' = 'solicitado';
  perform pg_temp.como(pg_temp.u('da'));
  assert app.solicitudes_del_proveedor() -> 0 -> 'opciones' -> 0 ->> 'estado' = 'pendiente';
  -- d. Ortomédica ya no tiene k2: la opción 1 queda sin existencia; manda la 2 (pendiente).
  r := app.fn_responder_material(o1, array['060.725.1642']);
  assert r ->> 'estado' = 'sin_existencia' and (r ->> 'sin_existencia')::int = 1, r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.pedido_material(pg_temp.u('81'), null) ->> 'estado' = 'solicitado';
  assert app.pedido_material(pg_temp.u('81'), null) -> 'opciones' -> 0 ->> 'estado' = 'sin_existencia';
  -- e. «Material confirmado» del tablero (fn_marcar_material): la primera que no está sin existencia.
  r := app.fn_marcar_material(pg_temp.u('81'), null, 'confirmado');
  assert r ->> 'estado' = 'confirmado', r::text;
  assert (app.pedido_material(pg_temp.u('81'), null) ->> 'opcion_confirmada')::int = 2;
  -- 3. Cierre: precarga la opción confirmada (la 2) para palomear.
  c := app.cierre_de_cirugia(pg_temp.u('81'));
  assert c -> 'material' = jsonb_build_array(jsonb_build_object('clave', '060.725.1741', 'descripcion',
           (c -> 'material' -> 0 ->> 'descripcion'), 'cantidad', 2, 'estado', 'confirmado', 'opcion', 2)), c::text;
  -- f. Ninguna opción: «Sin existencia»; la cirugía sigue programada.
  perform app.fn_marcar_opcion_material(o2, 'sin_existencia', null);
  assert app.pedido_material(pg_temp.u('81'), null) ->> 'estado' = 'sin_existencia';
  assert (select estado from public.cirugias where id = pg_temp.u('81')) = 'programada';
  assert pg_temp.prog_de(pg_temp.u('81')) is not null;
  -- g. Programada a más de un mes: no aparece ni se confirma todavía.
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_pedir_material(pg_temp.u('83'), null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642","cantidad":3}]}]', null);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_programar(pg_temp.u('83'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 40, 480), 60);
  perform pg_temp.como(pg_temp.u('da'));
  assert jsonb_array_length(app.solicitudes_del_proveedor()) = 1, 'la de 40 días no sale';
  assert jsonb_array_length(app.solicitudes_del_proveedor(pg_temp.hoy('a1') + 35, pg_temp.hoy('a1') + 45)) = 0;
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, '{}')$q$,
           pg_temp.opcion((pg_temp.sol(pg_temp.u('83'))).id, 1))) = 'P0001:fuera_de_plazo';
end $$;
reset role;
-- El día de la cirugía ya no se cambia la respuesta (como dueño: la programación pasa a hoy).
update public.programaciones_quirofano set fecha = pg_temp.hoy('a1') where id = pg_temp.prog_de(pg_temp.u('83'));
set local role authenticated;
do $$
declare
  l jsonb;
begin
  perform pg_temp.como(pg_temp.u('da'));
  l := app.solicitudes_del_proveedor();
  assert exists (select from jsonb_array_elements(l) x where x ->> 'cirugia_id' = pg_temp.u('83')::text
                   and not (x ->> 'respondible')::boolean), l::text;
  assert pg_temp.pista_de(format($q$select app.fn_responder_material(%L, array['060.725.1642'])$q$,
           pg_temp.opcion((pg_temp.sol(pg_temp.u('83'))).id, 1))) = 'P0001:fuera_de_plazo';
end $$;
reset role;

-- ── 4. Cambio de proveedor ──────────────────────────────────────────────────────────────────────
-- x4 (84) a 1 día con k1 confirmado por Ortomédica; x2 (82, a medida k5) sin fecha. Implantes
-- toma k1 desde h+3: x4 se queda con Ortomédica (su fecha es antes); x1 (81, a 6 días) pasa a
-- Implantes y vuelve a pendiente.
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_pedir_material(pg_temp.u('84'), null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_programar(pg_temp.u('84'), null, pg_temp.k('s1'), pg_temp.t('a1', h + 1, 480), 60);
  perform pg_temp.como(pg_temp.u('da'));
  perform app.fn_responder_material(pg_temp.opcion((pg_temp.sol(pg_temp.u('84'))).id, 1), array['060.725.1642']);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.pedido_material(pg_temp.u('84'), null) ->> 'estado' = 'confirmado';
  -- Contrato nuevo de Implantes desde h+3 que se lleva k1 («Pasarlo a este proveedor»).
  perform app.fn_agregar_contrato_material(pg_temp.empresa('Implantes Ficticios'), null,
    jsonb_build_object('numero', 'LP-PRUEBA-1053-C', 'anio', extract(year from h)::int,
                       'vigente_desde', h + 3, 'vigente_hasta', h + 200),
    '[{"nombre":"Grupo 3 · Pequeños fragmentos","claves":["060.725.1642","060.899.0305"],"pasar":true}]');
end $$;
reset role;
do $$
begin
  assert exists (select from public.material_cambios_proveedor where servicio_id = pg_temp.u('b1')
                   and '060.725.1642' = any (claves) and empresa_nueva = pg_temp.empresa('Implantes Ficticios'));
  -- x4 (h+1): se queda con Ortomédica y confirmado.
  assert pg_temp.claves(pg_temp.opcion((pg_temp.sol(pg_temp.u('84'))).id, 1)) = array['060.725.1642:Ortomédica Ficticia:confirmada'];
  assert (pg_temp.sol(pg_temp.u('84'))).estado = 'confirmado';
  -- x1 (h+6): k1 (que Ortomédica había confirmado) y k2 pasan a Implantes y a pendiente.
  assert pg_temp.claves(pg_temp.opcion(pg_temp.k('m81'), 1))
       = array['060.211.1718:Implantes Ficticios:pendiente', '060.725.1642:Implantes Ficticios:pendiente',
               '060.899.0305:Implantes Ficticios:pendiente', '060.899.0370:-:pendiente'],
         pg_temp.claves(pg_temp.opcion(pg_temp.k('m81'), 1))::text;
end $$;

-- ── 5. Piso: pedir desde el paciente ────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Piso', '9000000045'));
  perform pg_temp.completar(pg_temp.k('p1'));
end $$;
reset role;
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_por)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k('p1'), 'material_osteosintesis', 'manual', pg_temp.u('c6'));
do $$ begin perform app.recalcular_estado(pg_temp.k('p1')); end $$;
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  c jsonb;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := app.cola_piso();
  assert exists (select from jsonb_array_elements(c) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p1')
                   and (x -> 'detenido' ->> 'por_material')::boolean), c::text;
  assert app.pedido_material(null, pg_temp.k('p1')) is null;
  -- El residente pide desde el paciente (sin cirugía todavía).
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_pedir_material(null, pg_temp.k('p1'), jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('dhs'),
         'renglones', '[{"tipo":"pieza","clave":"060.725.1642","cantidad":1}]'::jsonb)), null);
  perform pg_temp.guardar('mp1', (r ->> 'solicitud_id')::uuid);
  assert app.pedido_material(null, pg_temp.k('p1')) ->> 'nombre' = 'DHS de prueba 1053';
  -- Ya no está detenido por material.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := app.cola_piso();
  assert exists (select from jsonb_array_elements(c) x where (x ->> 'estancia_id')::uuid = pg_temp.k('p1')
                   and x -> 'detenido' = 'null'::jsonb), c::text;
  -- Al programarlo a h+2 la solicitud se ata a su cirugía y el proveedor sale de su fecha.
  r := app.fn_programar(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', h + 2, 720), 60);
  assert r ->> 'estado' = 'programada', r::text;
  perform pg_temp.guardar('cx_p1', (r ->> 'cirugia_id')::uuid);
end $$;
reset role;
do $$
begin
  assert (select estado = 'resuelto' and cierre_nota = 'Material solicitado' from public.pendientes
           where estancia_id = pg_temp.k('p1') and tipo = 'material_osteosintesis');
  assert (pg_temp.sol_id(pg_temp.k('mp1'))).cirugia_id = pg_temp.k('cx_p1');
  assert (pg_temp.sol_id(pg_temp.k('mp1'))).origen = 'piso';
  assert pg_temp.claves(pg_temp.opcion(pg_temp.k('mp1'), 1)) = array['060.725.1642:Ortomédica Ficticia:pendiente'];
end $$;

-- ── 6. Consulta externa con el mismo panel ──────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  v_id uuid;
  v_cx uuid;
  p jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  v_id := app.fn_solicitar_externa(
    '{"nss":"9000000052","agregado":"1M1980OR","nombre":"Externa Panel","edad":46}',
    '{"diagnostico_cie10":"S52.3","procedimiento_cie9":"79.32","diagnostico_texto":"Fractura de cadera","procedimiento_texto":"Osteosíntesis","prioritaria":false,"ruta":"con_ingreso"}',
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpo', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpa', jsonb_build_object('ok', true, 'fecha', h - 5)),
    '{"tiene":false}',
    jsonb_build_object('requiere', true, 'observaciones', 'Paciente alérgico al níquel',
                       'opciones', jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('dhs'), 'renglones',
                         '[{"tipo":"pieza","clave":"060.211.1718","cantidad":1}]'::jsonb))),
    gen_random_uuid());
  select cirugia_id into v_cx from public.solicitudes_externa where id = v_id;
  p := app.pedido_material(v_cx, null);
  assert p ->> 'nombre' = 'DHS de prueba 1053' and p ->> 'observaciones' = 'Paciente alérgico al níquel'
     and p -> 'opciones' -> 0 -> 'renglones' -> 0 ->> 'clave' = '060.211.1718', p::text;
  -- Una clave inválida no deja enviar.
  assert pg_temp.error_de(format($q$select app.fn_solicitar_externa(
    '{"nss":"9000000060","agregado":"1M1980OR","nombre":"Externa Mala","edad":46}',
    '{"diagnostico_cie10":"S52.3","procedimiento_cie9":"79.32","diagnostico_texto":"x","procedimiento_texto":"y","prioritaria":false,"ruta":"con_ingreso"}', %L, '{"tiene":false}',
    '{"requiere":true,"opciones":[{"renglones":[{"tipo":"pieza","clave":"1"}]}]}', gen_random_uuid())$q$,
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpo', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpa', jsonb_build_object('ok', true, 'fecha', h - 5)))) like '22023: Esa clave no está%';
  -- El texto de antes sigue sirviendo (solicitud sin opciones = legado).
  perform pg_temp.guardar('ext_legado', app.fn_solicitar_externa(
    '{"nss":"9000000078","agregado":"1M1980OR","nombre":"Externa Texto","edad":46}',
    '{"diagnostico_cie10":"S52.3","procedimiento_cie9":"79.32","diagnostico_texto":"x","procedimiento_texto":"y","prioritaria":false,"ruta":"con_ingreso"}',
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpo', jsonb_build_object('ok', true, 'fecha', h - 5),
                       'vpa', jsonb_build_object('ok', true, 'fecha', h - 5)),
    '{"tiene":false}', '{"requiere":true,"texto":"Placa DCP"}', gen_random_uuid()));
end $$;
reset role;
do $$
declare
  v_cx uuid := (select cirugia_id from public.solicitudes_externa where id = pg_temp.k('ext_legado'));
begin
  perform set_config('request.jwt.claim.sub', pg_temp.u('d5')::text, true);
  assert (app.pedido_material(v_cx, null) ->> 'legado')::boolean;
  assert (app.cierre_de_cirugia(v_cx) -> 'material' -> 0 ->> 'descripcion') = 'Placa DCP';
end $$;

-- Próximos por programar (sin fecha): solo lectura y con el texto exacto.
set local role authenticated;
do $$
declare
  l jsonb;
begin
  perform pg_temp.como(pg_temp.u('db'));
  l := app.proximos_por_programar();
  assert exists (select from jsonb_array_elements(l) x
                  where x ->> 'paciente' = 'Externa Panel' and x ->> 'tipo' = 'externa'
                    and x ->> 'texto' = 'Paciente de consulta externa. Todavía no está programado. Solo informativo.'
                    and not (x -> 'opciones' -> 0 -> 'claves' -> 0 ? 'estado')), l::text;
  assert l::text !~* 'ortom|precio', l::text;
  -- Lo que ya tiene fecha no sale aquí.
  assert not exists (select from jsonb_array_elements(l) x where x ->> 'cirugia_id' = pg_temp.u('81')::text);
end $$;
reset role;

-- ── 7. Aislamiento ──────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  o1 uuid := pg_temp.opcion(pg_temp.k('m81'), 1);
  v_huella text;
begin
  -- La vecina B: pide lo suyo con su sistema; no ve ni toca nada de A.
  perform pg_temp.como(pg_temp.u('d8'));
  perform app.fn_pedir_material(pg_temp.u('89'), null, jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('sisb'),
            'renglones', '[{"tipo":"pieza","clave":"060.725.1642","cantidad":1}]'::jsonb)), null);
  assert (select count(*) from public.solicitud_material_opciones) = 1;
  assert (select count(*) from public.solicitud_material_renglones) = 1;
  assert (select count(*) from public.solicitud_material_claves) = 0, 'el residente no lee las claves (proveedor)';
  assert pg_temp.error_de(format($q$select app.pedido_material(%L, null)$q$, pg_temp.u('81'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.pedido_material(null, %L)$q$, pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null)$q$,
           pg_temp.u('81'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(null, %L, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null)$q$,
           pg_temp.k('p1'))) like 'P0002:%';
  -- Con el sistema o el juego de A, tampoco.
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('89'),
           jsonb_build_array(jsonb_build_object('sistema_id', pg_temp.k('dhs'), 'renglones',
             '[{"tipo":"pieza","clave":"060.725.1642"}]'::jsonb)))) like '22023: Ese sistema ya no se puede pedir%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, %L, null)$q$, pg_temp.u('89'),
           jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(
             jsonb_build_object('tipo', 'juego', 'juego_id', pg_temp.k('juego'))))))) like '22023: Ese juego completo no existe%';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.solicitud_material_claves) = 1;
  assert (select count(*) from public.solicitud_material_claves where servicio_id = pg_temp.u('b1')) = 0;
  assert pg_temp.error_de(format($q$select app.fn_marcar_opcion_material(%L, 'confirmada', null)$q$, o1)) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_marcar_material(%L, null, 'confirmado')$q$, pg_temp.u('81'))) like 'P0002:%';
  -- El proveedor de B solo ve lo de B; no responde lo de A.
  perform pg_temp.como(pg_temp.u('de'));
  assert jsonb_array_length(app.proximos_por_programar()) = 1;
  assert app.proximos_por_programar()::text !~ 'Externa (Uno|Dos|Panel)';
  assert jsonb_array_length(app.solicitudes_del_proveedor()) = 0;
  assert pg_temp.error_de(format($q$select app.fn_responder_material(%L, '{}')$q$, o1)) like 'P0002:%';
  assert (select count(*) from public.solicitud_material_opciones) = 0;
  -- Los proveedores de A no ven lo de B.
  perform pg_temp.como(pg_temp.u('da'));
  assert app.proximos_por_programar()::text !~ 'Externa Vecina';
  assert (select count(*) from public.solicitud_material_opciones) = 0;
  assert (select count(*) from public.solicitudes_material) = 0;
  -- La colegiada: nada.
  perform pg_temp.como(pg_temp.u('dc'));
  assert (select count(*) from public.solicitud_material_opciones) = 0;
  assert (select count(*) from public.solicitud_material_renglones) = 0;
  assert (select count(*) from public.solicitud_material_claves) = 0;
  assert pg_temp.error_de(format($q$select app.pedido_material(%L, null)$q$, pg_temp.u('81'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_material(%L, null, '[]', null)$q$, pg_temp.u('81'))) like '42501:%';
  assert pg_temp.error_de('select app.solicitudes_del_proveedor()') like '42501:%';
  -- El médico de A lee opciones y renglones, pero no las claves (llevan proveedor).
  perform pg_temp.como(pg_temp.u('d5'));
  assert (select count(*) from public.solicitud_material_opciones) > 0;
  assert (select count(*) from public.solicitud_material_claves) = 0;
  assert (select count(*) from public.solicitud_material_opciones where servicio_id = pg_temp.u('b2')) = 0;
  -- Huella: la respuesta del proveedor la mueve (toca la solicitud).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  v_huella := app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30);
  perform pg_temp.como(pg_temp.u('db'));
  perform app.fn_responder_material(o1, array['060.725.1642']);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.quirofano_version(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 30) <> v_huella, 'la huella se mueve';
end $$;
reset role;

rollback;
