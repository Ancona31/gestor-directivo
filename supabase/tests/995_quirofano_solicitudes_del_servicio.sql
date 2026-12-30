-- Pruebas de 0995 (Quirófano, E4D: el concentrado de solicitudes de la jefatura). Dos unidades: A
-- (Ortopedia A) y B (Ortopedia B), la vecina.
-- 1. Forma: firma, permisos, servicio de la sesión en la primera línea, sin delete.
-- 2. Quién lee: el jefe y su suplente sí; médico de base, residente, kiosko, colegiada y proveedor
--    no (42501). La vecina no ve nada de A (ni A de B), y no retira con un id de A (P0002).
-- 3. El estado final derivado y lo que trae cada renglón: en cola (espera que corre y su semáforo,
--    incapacidad, vencimientos), programada (fecha, espera detenida), suspendida (causa), operada,
--    retirada por el médico, cancelada en el quirófano y quitada por la jefatura (también una
--    suspendida, 0995), con su historial. «Mía» marca las que mandó quien mira.
-- 4. El rango de fechas (para paginar) y el rango no válido.
-- Ninguna prueba depende de la hora del día: las fechas salen de app.hoy_de_la_unidad.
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
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000995' || n)::uuid $$;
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
create temp table k (nombre text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Una solicitud completa con su incapacidad (tipo y días desde el inicio).
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text, dx text, tipo text, desde integer)
returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', dx, 'diagnostico_texto', 'Texto del médico ' || dx,
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    jsonb_build_object('tiene', true, 'tipo', tipo, 'inicio', pg_temp.hoy(unidad) - desde),
    '{"requiere": true, "texto": "Placa de compresión"}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;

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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), suplente c4 (cuenta f4), médicos de base c5 (d5) y
--         c7 (d7), residente c6 (d6), colegiada ca (dc), proveedor cb (db), kiosko (d9).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), médico de base c8 (d8).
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
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd7', 'd8', 'd9', 'db', 'dc']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Siete', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '99500004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '99500005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), '99500007'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '99500008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), d.hoy - 2, d.hoy + 30 from dias d where d.unidad = 'a1';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d7'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c7'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-995', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 1. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text := pg_get_functiondef('app.solicitudes_del_servicio(date, date)'::regprocedure);
begin
  assert has_function_privilege('authenticated', 'app.solicitudes_del_servicio(date, date)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.solicitudes_del_servicio(date, date)', 'EXECUTE');
  -- Servicio de la sesión en la primera línea; nada se borra.
  assert f ~ 'declare\s+v_servicio uuid := app\.servicio_id\(\);', 'servicio de la sesión primero';
  assert f !~* '\mdelete\M';
  assert pg_get_functiondef('app.fn_retirar_externa(uuid, text, integer)'::regprocedure)
         ~ 'v_servicio uuid := app\.exigir_captura\(\);';
end $$;

-- ── Hospitales y solicitudes ──
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  -- El jefe también manda (la suya es «mía» para él).
  perform pg_temp.guardar('so', pg_temp.solicitar('a1', '4316299501', 'Paciente Operada A', 'M16.1', 'enfermedad_general', 5));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sc', pg_temp.solicitar('a1', '4316299502', 'Paciente Cola A', 'S52.3', 'riesgo_trabajo', 40));
  perform pg_temp.guardar('su', pg_temp.solicitar('a1', '4316299503', 'Paciente Suspendida A', 'S52.3', 'enfermedad_general', 120));
  perform pg_temp.guardar('sr', pg_temp.solicitar('a1', '4316299504', 'Paciente Retirada A', 'M17.1', 'riesgo_trabajo', 10));
  perform pg_temp.como(pg_temp.u('d7'));
  perform pg_temp.guardar('sp', pg_temp.solicitar('a1', '4316299505', 'Paciente Programada A', 'M16.1', 'riesgo_trabajo', 10));
  perform pg_temp.guardar('sx', pg_temp.solicitar('a1', '4316299506', 'Paciente Cancelada A', 'M75.1', 'riesgo_trabajo', 10));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('sb', pg_temp.solicitar('a2', '4316299501', 'Paciente Vecina B', 'S52.3', 'riesgo_trabajo', 10));
end $$;
reset role;
insert into k select 'c' || substr(nombre, 2), pg_temp.cirugia_de(id) from k where nombre in ('so', 'sc', 'su', 'sr', 'sp', 'sx', 'sb');
-- La de la cola se mandó hace 40 días (como si llevara tiempo esperando).
alter table public.solicitudes_externa disable trigger fija;
update public.solicitudes_externa set enviada_el = pg_temp.hoy('a1') - 40 where id = pg_temp.k('sc');
alter table public.solicitudes_externa enable trigger fija;
-- Lo esperado, con las funciones internas (authenticated no las ejecuta).
create temp table esperado as
  select app.dias_habiles_entre_unidad(pg_temp.u('a1'), pg_temp.hoy('a1') - 40, pg_temp.hoy('a1')) as espera,
         app.vence_protocolo(pg_temp.hoy('a1') - 20, 3) as labs,
         app.vence_protocolo(pg_temp.hoy('a1') - 30, 6) as vpo,
         app.vence_protocolo(pg_temp.hoy('a1') - 10, 3) as vpa;
grant select on esperado to authenticated;

-- Programar, suspender, cancelar, retirar y operar.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform pg_temp.programar_por_hora(pg_temp.k('cp'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 28, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('cu'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 29, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('cx'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 30, 480), 120);
  perform pg_temp.programar_por_hora(pg_temp.k('co'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 31, 480), 120);
  perform app.fn_suspender(pg_temp.k('cu'), 'suspendida', 'falta_insumos', null, 'Gasas');
  perform app.fn_suspender(pg_temp.k('cx'), 'cancelada', 'negativa_paciente');
  perform pg_temp.como(pg_temp.u('d5'));
  perform app.fn_retirar_externa(pg_temp.k('cr'), 'Se resolvió sin cirugía');
  -- El médico no quita una suspendida (ya no está en su cola); la jefatura sí, más adelante.
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'No')$q$, pg_temp.k('cu'))) = 'P0001';
end $$;
reset role;
update public.cirugias set estado = 'realizada', entrada_quirofano = pg_temp.t('a1', pg_temp.hoy('a1') + 31, 490),
                           salida_quirofano = pg_temp.t('a1', pg_temp.hoy('a1') + 31, 580), cerrada_en = now()
 where id = pg_temp.k('co');

-- ── 2. Quién lee ──
set local role authenticated;
do $$
declare
  v text;
begin
  -- Médico de base, residente, colegiada, proveedor y kiosko: no.
  foreach v in array array['d5', 'd6', 'dc', 'db', 'd9'] loop
    perform pg_temp.como(pg_temp.u(v));
    assert pg_temp.error_de('select * from app.solicitudes_del_servicio()') = '42501', v;
  end loop;
  -- Sin sesión, tampoco.
  perform pg_temp.como(null);
  assert pg_temp.error_de('select * from app.solicitudes_del_servicio()') = '42501';
  -- El jefe y su suplente ven las seis de A y nada de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select count(*) from app.solicitudes_del_servicio()) = 6;
  assert not exists (select from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cb'));
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert (select count(*) from app.solicitudes_del_servicio()) = 6;
  -- La vecina ve solo la suya; con un id de A no retira.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select array_agg(s.cirugia_id) from app.solicitudes_del_servicio() s) = array[pg_temp.k('cb')];
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Vecino')$q$, pg_temp.k('cc'))) = 'P0002';
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'Vecino')$q$, pg_temp.k('cu'))) = 'P0002';
end $$;

-- ── 3. Cada estado y lo que trae ──
do $$
declare
  r record;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- En cola: la espera corre (días hábiles desde que se mandó) con su semáforo; incapacidad RT.
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cc');
  assert r.estado = 'en_cola' and r.estado_cirugia = 'en_cola' and r.cerrada_por is null, r.estado;
  assert r.medico = 'Base Cinco' and r.medico_id = pg_temp.u('c5') and not r.mia;
  assert r.espera_corre and r.espera_dias_habiles = (select e.espera from esperado e);
  assert r.espera_dias_habiles >= 20 and r.espera_semaforo = 'rojo', r.espera_dias_habiles::text;
  assert r.incapacidad_tipo = 'RT' and r.incapacidad_inicio = pg_temp.hoy('a1') - 40
         and r.dias_incapacidad = 40 and not r.prolongada;
  assert r.diagnostico_cie10 = 'S52.3' and r.diagnostico = 'Texto del médico S52.3' and r.diagnostico_grupo = 'S52'
         and r.diagnostico_grupo_texto <> '' and r.diagnostico_catalogo <> '';
  assert r.procedimiento_cie9 = '79.32' and r.procedimiento = 'RAFI de radio' and r.procedimiento_catalogo <> '';
  assert (r.laboratorios_vence, r.vpo_vence, r.vpa_vence) = (select e.labs, e.vpo, e.vpa from esperado e);
  assert r.material_nombre = 'Placa de compresión' and r.material_estado = 'solicitado' and r.requiere_material;
  assert r.fecha_cirugia is null and r.programada_el is null and r.cerrada_el is null;
  assert (select array_agg(x ->> 'tipo') from jsonb_array_elements(r.historial) x) = array['solicitada'];
  -- Programada: su fecha; la espera se detuvo el día en que se le dio.
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cp');
  assert r.estado = 'programada' and r.fecha_cirugia = pg_temp.hoy('a1') + 28 and r.turno = 'matutino'
         and r.programada_el = pg_temp.hoy('a1') and r.sala = 'Sala 1' and r.programacion_estado = 'programada';
  assert not r.espera_corre and r.espera_semaforo is null and r.espera_dias_habiles = 0;
  assert r.medico = 'Base Siete';
  -- Suspendida: la causa y lo que falta; sin fecha; la espera vuelve a correr.
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cu');
  assert r.estado = 'suspendida' and r.motivo = 'Material · falta de insumos' and r.que_falta = 'Gasas'
         and r.suspendida_el = pg_temp.hoy('a1') and r.fecha_cirugia is null and r.espera_corre, r.motivo;
  assert r.incapacidad_tipo = 'EG' and r.prolongada and r.dias_incapacidad = 120 and r.veces_suspendida = 0;  -- 1529: se cayó antes de su día
  assert (select array_agg(x ->> 'tipo' order by o) from jsonb_array_elements(r.historial) with ordinality x(x, o))
         = array['solicitada', 'programada', 'suspendida'];
  -- Cancelada en el quirófano: quién la cerró y por qué.
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cx');
  assert r.estado = 'cancelada' and r.cerrada_por = 'quirofano' and r.motivo = 'Negativa del paciente'
         and r.cerrada_el = pg_temp.hoy('a1') and not r.espera_corre, r.motivo;
  -- Retirada por quien la mandó (se distingue de lo que quita la jefatura).
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cr');
  assert r.estado = 'retirada' and r.cerrada_por = 'medico' and r.motivo = 'Se resolvió sin cirugía'
         and r.cerrada_el = pg_temp.hoy('a1');
  -- La incapacidad sigue a la vista aunque el retiro la haya cerrado.
  assert r.incapacidad_tipo = 'RT' and r.dias_incapacidad = 10;
  assert (select array_agg(x ->> 'tipo') from jsonb_array_elements(r.historial) x) @> array['retirada'];
  -- Operada: el día que entró a sala; la mandó el jefe (es «mía»).
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('co');
  assert r.estado = 'operada' and r.operada_el = pg_temp.hoy('a1') + 31 and r.mia and r.medico = 'Jefe Ortopedia A'
         and r.fecha_cirugia = pg_temp.hoy('a1') + 31 and not r.espera_corre;
  assert (select array_agg(x ->> 'tipo' order by o) from jsonb_array_elements(r.historial) with ordinality x(x, o))
         = array['solicitada', 'programada', 'operada'];
  -- La suplente ve «mía» solo lo suyo (nada).
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert not exists (select from app.solicitudes_del_servicio() s where s.mia);
end $$;

-- La jefatura quita de la cola la suspendida (0995): queda cancelada por la jefatura, con su motivo.
do $$
declare
  r record;
  v integer;
begin
  perform pg_temp.cuenta(pg_temp.u('f4'));
  select s.version into v from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cu');
  perform app.fn_retirar_externa(pg_temp.k('cu'), 'Paciente no localizable', v);
  select * into r from app.solicitudes_del_servicio() s where s.cirugia_id = pg_temp.k('cu');
  assert r.estado = 'cancelada' and r.cerrada_por = 'jefatura' and r.motivo = 'Paciente no localizable'
         and not r.espera_corre, r.estado;
  assert (select array_agg(x ->> 'tipo' order by o) from jsonb_array_elements(r.historial) with ordinality x(x, o))
         = array['solicitada', 'programada', 'suspendida', 'quitada'];
  assert not exists (select from jsonb_array_elements(app.cola_suspendidas()) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('cu'));
  -- Una operada o programada no se quita así.
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'No')$q$, pg_temp.k('co'))) = 'P0001';
  assert pg_temp.error_de(format($q$select app.fn_retirar_externa(%L, 'No')$q$, pg_temp.k('cp'))) = 'P0001';
  -- B no cambió.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select s.estado from app.solicitudes_del_servicio() s) = 'en_cola';
end $$;

-- ── 4. Rango de fechas ──
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select count(*) from app.solicitudes_del_servicio(pg_temp.hoy('a1'), pg_temp.hoy('a1'))) = 5;
  assert (select array_agg(s.cirugia_id) from app.solicitudes_del_servicio(null, pg_temp.hoy('a1') - 1) s)
         = array[pg_temp.k('cc')];
  assert (select count(*) from app.solicitudes_del_servicio(pg_temp.hoy('a1') + 1)) = 0;
  assert pg_temp.error_de(format($q$select * from app.solicitudes_del_servicio(%L, %L)$q$,
                                 pg_temp.hoy('a1'), pg_temp.hoy('a1') - 1)) = '22023';
  -- Lo más reciente primero.
  assert (select (array_agg(s.cirugia_id))[6] from app.solicitudes_del_servicio() s) = pg_temp.k('cc');
end $$;
reset role;

rollback;
