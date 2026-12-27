-- Pruebas de 0850–0851 (Quirófano, contrato). Dos unidades: A (Cirugía A, el anfitrión, y Ortopedia
-- A) y B (Ortopedia B, su propio anfitrión), la vecina.
-- 0. Forma: enums, columnas nuevas de cirugías y de tokens, privilegios (lo interno sin grant).
-- 1. app.unidad_quirofano() por grupo: jefe, suplente, médico de base, residente, colegiada y
--    moderador ven su unidad; proveedor, kiosko y sin sesión, nulo. Anfitrión y quién configura.
-- 2. app.cirugia_tomar: lo del servicio de la sesión (el moderador, de su unidad); la vecina no.
-- 3. Reglas nuevas de cirugías (sangre, folio por servicio, CIE-9, cirujano del servicio) y de
--    tokens (cierre con servicio de su unidad).
-- 4. solicitudes_material: cada servicio ve lo suyo; nadie escribe directo; una viva por cirugía;
--    no cambia de servicio ni de cirugía.
-- 5. Tema `quirofano:<unidad>`: la señal lleva solo ids y la fecha, va a la unidad de la fila, una
--    por transacción y clave; Realtime solo deja leer el tema de la propia unidad; canal y huella.
-- 6. Zona y «hoy» de la unidad.
-- Con Supabase se prueba el Realtime de verdad; en Postgres pelado, un sustituto con su forma.
begin;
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000850' || n)::uuid $$;
-- Un dispositivo (sesión anónima) o una cuenta (con su sesión de Auth).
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
create or replace function pg_temp.tema(t text) returns void
language sql as $$ select set_config('realtime.topic', coalesce(t, ''), true) $$;
-- Olvida lo ya avisado en esta transacción (cada paso de la prueba es «otra transacción»).
create or replace function pg_temp.nueva_tx() returns void
language sql as $$ select set_config('app.quirofano_aviso', '', true) $$;
create temp table huellas (quien text primary key, v text);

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
create or replace function pg_temp.avisos(unidad uuid) returns setof realtime.messages
language sql as $$ select * from realtime.messages where topic = 'quirofano:' || unidad::text $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Cirugía A (b1): jefa e1 (cuenta f1); colegiada ca (equipo dc).
--         Ortopedia A (b3): jefe e3 (cuenta f3); médico de base c4, suplente (cuenta f4); médico
--         de base c5 (equipo d5); residente c6 (equipo d6); médico de base c7, moderador (cuenta
--         f7); proveedor cb (equipo db); kiosko (d9).
-- B (a2): Ortopedia B (b2, anfitrión): jefe e2 (cuenta f2); residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4', 'f7', 'f9']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9', 'db', 'dc']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Anfitrión', pg_temp.u('f9')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b3'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), '85000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '85000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '85000007'),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), '85000009');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c4'),
          app.hoy_de_la_unidad(pg_temp.u('a1')) - 2, app.hoy_de_la_unidad(pg_temp.u('a1')) + 2),
         (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c9'),
          app.hoy_de_la_unidad(pg_temp.u('a1')) - 2, app.hoy_de_la_unidad(pg_temp.u('a1')) + 2);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
-- Equipos propios (nacen con su persona, como los que crea app.canjear_boleto).
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b3'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
-- El kiosko del servicio (su enlace).
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-850', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
-- B: anfitrión sembrado por operador. A lo estrena más abajo (sin anfitrión, nadie configura).
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
-- Pacientes y cirugías de consulta externa (sin estancia): una por servicio.
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, provisional) values
  (pg_temp.u('01'), pg_temp.u('a1'), pg_temp.u('b3'), 'Paciente Prueba Secreta', true),
  (pg_temp.u('02'), pg_temp.u('a1'), pg_temp.u('b1'), 'Paciente Prueba Cirugía', true),
  (pg_temp.u('03'), pg_temp.u('a2'), pg_temp.u('b2'), 'Paciente Prueba Vecina', true);
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen) values
  (pg_temp.u('11'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('01'), 'externa'),
  (pg_temp.u('14'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('01'), 'externa'),
  (pg_temp.u('12'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('02'), 'externa'),
  (pg_temp.u('13'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('03'), 'externa'),
  (pg_temp.u('15'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('03'), 'externa');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on huellas to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert enum_range(null::public.turno_quirurgico)::text = '{matutino,vespertino,nocturno}';
  assert enum_range(null::public.asignacion_tramo)::text = '{servicio,colegiada,sin_turno,cerrada}';
  assert enum_range(null::public.admite_sala)::text = '{todos,lista}';
  assert enum_range(null::public.estado_programacion)::text = '{propuesta,programada}';
  assert enum_range(null::public.fin_programacion)::text = '{desprogramada,suspendida,cancelada,anulada}';
  assert enum_range(null::public.tipo_herida)::text = '{limpia,limpia_contaminada,contaminada,sucia_infectada}';
  assert enum_range(null::public.estado_material)::text = '{solicitado,confirmado,sin_existencia}';
  assert enum_range(null::public.origen_material)::text = '{piso,externa,colegiada,urgencia}';
  assert enum_range(null::public.fase_ciclo)::text = '{por_abrir,carga,en_sesion,congelada,cerrada,pausada}';
  -- Columnas nuevas de cirugías: todas nulas (nada de Piso cambia).
  assert (select count(*) from pg_attribute
           where attrelid = 'public.cirugias'::regclass and not attisdropped and not attnotnull
             and attname in ('cirujano_id', 'procedimiento_planeado_cie9', 'procedimiento_realizado_cie9',
                             'sangre_paquetes', 'sangre_tipo', 'folio', 'herida', 'complicaciones',
                             'complicaciones_texto', 'cerrada_via')) = 10;
  assert exists (select from pg_constraint where conname = 'cirugias_id_servicio_unico' and contype = 'u');
  assert (select count(*) from pg_attribute where attrelid = 'privado.tokens_recurso'::regclass
           and attname in ('servicio_id', 'unidad_id') and not attnotnull) = 2;
  -- Lo de la app.
  foreach f in array array['app.unidad_quirofano()', 'app.anfitrion_quirofano()',
                           'app.puede_configurar_quirofano()', 'app.quirofano_canal()',
                           'app.quirofano_version(date, date)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- Lo interno: nadie de la app.
  foreach f in array array['app.cirugia_tomar(uuid, integer)', 'app.zona_horaria_unidad(uuid)',
                           'app.hoy_de_la_unidad(uuid)', 'app.quirofano_enviar(uuid, uuid, date, uuid)',
                           'app.quirofano_avisar()', 'app.instalar_en_vivo_quirofano()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna firma recibe unidad ni servicio del cliente.
  assert not exists (select from pg_proc p
                      where p.oid in ('app.unidad_quirofano()'::regprocedure, 'app.anfitrion_quirofano()'::regprocedure,
                                      'app.puede_configurar_quirofano()'::regprocedure,
                                      'app.quirofano_canal()'::regprocedure,
                                      'app.quirofano_version(date, date)'::regprocedure)
                        and p.pronargs > 0 and p.proargtypes::oid[] && array['uuid'::regtype::oid]);
  -- solicitudes_material: RLS forzada, solo lectura para la app, auditada y con su aviso.
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.solicitudes_material'::regclass);
  assert has_table_privilege('authenticated', 'public.solicitudes_material', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.solicitudes_material', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.solicitudes_material', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.solicitudes_material', 'DELETE');
  assert not has_table_privilege('anon', 'public.solicitudes_material', 'SELECT');
  assert not has_table_privilege('service_role', 'public.solicitudes_material', 'SELECT');
  assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = 'public.solicitudes_material'::regclass);
  -- El tema: solo recibir, solo broadcast.
  assert exists (select from pg_policy where polname = 'quirofano_unidad_recibe' and polcmd = 'r'
                  and polrelid = 'realtime.messages'::regclass);
  assert not exists (select from pg_policy where polrelid = 'realtime.messages'::regclass
                      and polname like 'quirofano%' and polcmd <> 'r');
end $$;

-- ── 1. La unidad de Quirófano de cada grupo ─────────────────────────────────────────────────────
create temp table vistas (quien text primary key, unidad uuid, anfitrion uuid, configura boolean);
grant select, insert on vistas to authenticated;
create or replace function pg_temp.anotar(quien text) returns void
language sql as $$
  insert into vistas values (quien, app.unidad_quirofano(), app.anfitrion_quirofano(), app.puede_configurar_quirofano())
$$;
grant execute on function pg_temp.anotar(text) to authenticated;
set local role authenticated;
-- Sin anfitrión en A todavía: se ve la unidad, pero nadie configura (ni la jefa de Cirugía A).
select pg_temp.cuenta(pg_temp.u('f1'));
select pg_temp.anotar('jefa anfitrion sin estrenar');
select pg_temp.cuenta(pg_temp.u('f3'));
select pg_temp.anotar('jefe sin anfitrion');
reset role;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b1'));
-- El moderador: médico de base de Ortopedia A nombrado en la colegiada de A.
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'));
select pg_temp.anotar('jefa anfitrion');
select pg_temp.cuenta(pg_temp.u('f3'));
select pg_temp.anotar('jefe');
select pg_temp.cuenta(pg_temp.u('f4'));
select pg_temp.anotar('suplente');
select pg_temp.cuenta(pg_temp.u('f9'));
select pg_temp.anotar('suplente anfitrion');
select pg_temp.como(pg_temp.u('d5'));
select pg_temp.anotar('base');
select pg_temp.como(pg_temp.u('d6'));
select pg_temp.anotar('residente');
select pg_temp.como(pg_temp.u('dc'));
select pg_temp.anotar('colegiada');
select pg_temp.cuenta(pg_temp.u('f7'));
select pg_temp.anotar('moderador');
select pg_temp.como(pg_temp.u('db'));
select pg_temp.anotar('proveedor');
select pg_temp.como(pg_temp.u('d9'));
select pg_temp.anotar('kiosko');
-- El kiosko y el proveedor SÍ tienen sesión vigente (y el kiosko, app.unidad_id()): la regla es la
-- que los deja fuera, no la falta de sesión.
do $$ begin assert app.ambito() = 'kiosko' and app.unidad_id() = pg_temp.u('a1'); end $$;
select pg_temp.como(pg_temp.u('db'));
do $$ begin assert app.ambito() = 'proveedor'; end $$;
select pg_temp.como(null);
select pg_temp.anotar('sin sesion');
select pg_temp.cuenta(pg_temp.u('f2'));
select pg_temp.anotar('jefe vecino');
select pg_temp.como(pg_temp.u('d8'));
select pg_temp.anotar('residente vecino');
reset role;
do $$
declare
  a1 uuid := pg_temp.u('a1');
  b1 uuid := pg_temp.u('b1');
  r record;
begin
  for r in select * from (values
      -- quien, unidad, anfitrión, configura
      ('jefa anfitrion sin estrenar', a1, null::uuid, false),
      ('jefe sin anfitrion', a1, null, false),
      ('jefa anfitrion', a1, b1, true),
      ('jefe', a1, b1, false),
      ('suplente', a1, b1, false),
      ('suplente anfitrion', a1, b1, true),
      ('base', a1, b1, false),
      ('residente', a1, b1, false),
      ('colegiada', a1, b1, false),
      ('moderador', a1, b1, false),  -- configuran el jefe y su suplente (11-dic)
      ('proveedor', null, null, false),
      ('kiosko', null, null, false),
      ('sin sesion', null, null, false),
      ('jefe vecino', pg_temp.u('a2'), pg_temp.u('b2'), true),
      ('residente vecino', pg_temp.u('a2'), pg_temp.u('b2'), false)) as e (quien, unidad, anfitrion, configura)
  loop
    assert exists (select from vistas v where v.quien = r.quien and v.unidad is not distinct from r.unidad
                     and v.anfitrion is not distinct from r.anfitrion and v.configura = r.configura),
      format('%s: esperaba %s, obtuvo %s', r.quien, to_jsonb(r),
             (select to_jsonb(v) from vistas v where v.quien = r.quien));
  end loop;
end $$;
-- La suplencia vencida ya no es jefatura: el suplente queda como cuenta sin acceso a Quirófano.
update public.suplencias_jefatura
   set desde = app.hoy_de_la_unidad(pg_temp.u('a1')) - 5, hasta = app.hoy_de_la_unidad(pg_temp.u('a1')) - 3
 where personal_id = pg_temp.u('c4');
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f4'));
do $$ begin assert app.unidad_quirofano() is null, 'suplencia vencida'; end $$;
reset role;
update public.suplencias_jefatura
   set desde = app.hoy_de_la_unidad(pg_temp.u('a1')) - 2, hasta = app.hoy_de_la_unidad(pg_temp.u('a1')) + 2
 where personal_id = pg_temp.u('c4');

-- ── 2. Tomar una cirugía ────────────────────────────────────────────────────────────────────────
-- Interna: se prueba como su dueño, con la identidad de cada quien.
do $$
declare
  c public.cirugias;
begin
  -- El jefe de Ortopedia A: las suyas sí; la de Cirugía A (misma unidad) y la de la vecina, no.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  c := app.cirugia_tomar(pg_temp.u('11'));
  assert c.id = pg_temp.u('11') and c.servicio_id = pg_temp.u('b3');
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('12'))) = 'P0002';
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('13'))) = 'P0002', 'la vecina no';
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L, 99)', pg_temp.u('11'))) = 'PT409', 'versión';
  assert (app.cirugia_tomar(pg_temp.u('11'), 1)).id = pg_temp.u('11');
  -- El residente en su equipo: las de su servicio.
  perform pg_temp.como(pg_temp.u('d6'));
  assert (app.cirugia_tomar(pg_temp.u('14'))).id = pg_temp.u('14');
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('13'))) = 'P0002';
  -- El moderador: cualquiera de su unidad, nunca la de la vecina.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert (app.cirugia_tomar(pg_temp.u('12'))).id = pg_temp.u('12');
  assert (app.cirugia_tomar(pg_temp.u('11'))).id = pg_temp.u('11');
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('13'))) = 'P0002';
  -- La colegiada (sin servicio) no toma cirugías de Argus; proveedor, kiosko y sin sesión, 42501.
  perform pg_temp.como(pg_temp.u('dc'));
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('12'))) = 'P0002';
  perform pg_temp.como(pg_temp.u('db'));
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('11'))) = '42501';
  perform pg_temp.como(pg_temp.u('d9'));
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('11'))) = '42501';
  perform pg_temp.como(null);
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('11'))) = '42501';
  -- La vecina toma la suya, no las de A.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (app.cirugia_tomar(pg_temp.u('13'))).id = pg_temp.u('13');
  assert pg_temp.error_de(format('select app.cirugia_tomar(%L)', pg_temp.u('11'))) = 'P0002';
end $$;

-- ── 3. Reglas nuevas de cirugías y tokens ───────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de(format('update public.cirugias set sangre_paquetes = 2 where id = %L', pg_temp.u('11'))) = '23514',
    'paquetes sin tipo';
  update public.cirugias set sangre_paquetes = 2, sangre_tipo = 'O+' where id = pg_temp.u('11');
  assert pg_temp.error_de(format('update public.cirugias set sangre_paquetes = 11 where id = %L', pg_temp.u('11'))) = '23514';
  assert pg_temp.error_de(format('update public.cirugias set sangre_tipo = %L where id = %L', 'O', pg_temp.u('11'))) = '23514';
  -- Folio: consecutivo por servicio (el mismo en otro servicio o en la vecina sí).
  update public.cirugias set folio = 1 where id = pg_temp.u('11');
  assert pg_temp.error_de(format('update public.cirugias set folio = 1 where id = %L', pg_temp.u('14'))) = '23505';
  update public.cirugias set folio = 1 where id in (pg_temp.u('12'), pg_temp.u('13'));
  assert pg_temp.error_de(format('update public.cirugias set folio = 0 where id = %L', pg_temp.u('14'))) = '23514';
  -- CIE-9 en formato canónico.
  update public.cirugias set procedimiento_planeado_cie9 = '79.35', procedimiento_realizado_cie9 = '00.A1'
   where id = pg_temp.u('11');
  assert pg_temp.error_de(format('update public.cirugias set procedimiento_planeado_cie9 = %L where id = %L',
                                 '7935', pg_temp.u('11'))) = '23514';
  -- El cirujano es del servicio de la cirugía (ni de otro servicio de la unidad ni de la vecina).
  update public.cirugias set cirujano_id = pg_temp.u('c5') where id = pg_temp.u('11');
  assert pg_temp.error_de(format('update public.cirugias set cirujano_id = %L where id = %L',
                                 pg_temp.u('e1'), pg_temp.u('11'))) = '23503';
  assert pg_temp.error_de(format('update public.cirugias set cirujano_id = %L where id = %L',
                                 pg_temp.u('e2'), pg_temp.u('11'))) = '23503';
  assert pg_temp.error_de(format('update public.cirugias set complicaciones_texto = %L where id = %L',
                                 repeat('x', 301), pg_temp.u('11'))) = '23514';
  assert pg_temp.error_de(format('update public.cirugias set cerrada_via = %L where id = %L', 'telefono', pg_temp.u('11'))) = '23514';
  -- Tokens: el de cierre lleva servicio y unidad, y el servicio es de esa unidad.
  assert pg_temp.error_de(format($q$insert into privado.tokens_recurso (tipo, recurso_id, token_hash)
                                   values ('cierre_cirugia', %L, sha256('t1'))$q$, pg_temp.u('11'))) = '23514';
  assert pg_temp.error_de(format($q$insert into privado.tokens_recurso (tipo, recurso_id, token_hash, servicio_id)
                                   values ('cierre_cirugia', %L, sha256('t1'), %L)$q$, pg_temp.u('11'), pg_temp.u('b3'))) = '23514',
    'servicio sin unidad';
  assert pg_temp.error_de(format($q$insert into privado.tokens_recurso (tipo, recurso_id, token_hash, servicio_id, unidad_id)
                                   values ('cierre_cirugia', %L, sha256('t1'), %L, %L)$q$,
                                 pg_temp.u('11'), pg_temp.u('b3'), pg_temp.u('a2'))) = '23503', 'unidad ajena';
  insert into privado.tokens_recurso (tipo, recurso_id, token_hash, servicio_id, unidad_id)
  values ('cierre_cirugia', pg_temp.u('11'), sha256('t1'), pg_temp.u('b3'), pg_temp.u('a1'));
  -- El del proveedor (etapa 5) aún no los exige.
  insert into privado.tokens_recurso (tipo, recurso_id, token_hash)
  values ('confirmacion_proveedor', gen_random_uuid(), sha256('t2'));
end $$;

-- ── 4. Solicitudes de material ──────────────────────────────────────────────────────────────────
select pg_temp.nueva_tx();
insert into public.solicitudes_material (id, unidad_id, servicio_id, origen, cirugia_id, nombre, solicitada_por)
values (pg_temp.u('21'), pg_temp.u('a1'), pg_temp.u('b3'), 'externa', pg_temp.u('11'), 'DHS', pg_temp.u('c5'));
select pg_temp.nueva_tx();
insert into public.solicitudes_material (id, unidad_id, servicio_id, origen, cirugia_id, nombre)
values (pg_temp.u('22'), pg_temp.u('a2'), pg_temp.u('b2'), 'externa', pg_temp.u('13'), 'Material a medida');
do $$
begin
  -- Nada sin cirugía ni internamiento; la cirugía es del mismo servicio; una viva por cirugía.
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, nombre)
                                   values (%L, %L, 'externa', 'X')$q$, pg_temp.u('a1'), pg_temp.u('b3'))) = '23514';
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
                                   values (%L, %L, 'externa', %L, 'X')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('13'))) = '23503', 'cirugía de la vecina';
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
                                   values (%L, %L, 'externa', %L, 'X')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('12'))) = '23503', 'cirugía de otro servicio';
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
                                   values (%L, %L, 'externa', %L, 'Otra')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('11'))) = '23505', 'una viva por cirugía';
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
                                   values (%L, %L, 'externa', %L, ' ')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('14'))) = '23514', 'sin nombre';
  assert pg_temp.error_de(format('update public.solicitudes_material set estado = %L where id = %L',
                                 'confirmado', pg_temp.u('21'))) = '23514', 'confirmada sin cuándo ni cómo';
  assert pg_temp.error_de(format('update public.solicitudes_material set servicio_id = %L where id = %L',
                                 pg_temp.u('b1'), pg_temp.u('21'))) in ('P0001', '23503');
  assert pg_temp.error_de(format('update public.solicitudes_material set cirugia_id = %L where id = %L',
                                 pg_temp.u('14'), pg_temp.u('21'))) = 'P0001', 'no cambia de cirugía';
end $$;

-- Cada servicio ve solo lo suyo; la colegiada, el proveedor y el kiosko, nada. Nadie escribe.
set local role authenticated;
create or replace function pg_temp.vistas_material() returns text
language sql as $$ select coalesce(string_agg(nombre, ',' order by nombre), '') from public.solicitudes_material $$;
grant execute on function pg_temp.vistas_material() to authenticated;
do $$
declare
  r record;
begin
  for r in select * from (values
      ('f3', true, 'DHS'), ('f4', true, 'DHS'), ('d5', false, 'DHS'), ('d6', false, 'DHS'),
      ('dc', false, ''), ('f7', true, ''), ('f1', true, ''), ('db', false, ''), ('d9', false, ''),
      ('f2', true, 'Material a medida'), ('d8', false, 'Material a medida')) as e (quien, es_cuenta, ve)
  loop
    if r.es_cuenta then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    assert pg_temp.vistas_material() = r.ve, format('%s ve «%s»', r.quien, pg_temp.vistas_material());
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
                                   values (%L, %L, 'externa', %L, 'X')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('14'))) = '42501';
  assert pg_temp.error_de(format('update public.solicitudes_material set nombre = %L where id = %L', 'X', pg_temp.u('21'))) = '42501';
  assert pg_temp.error_de(format('delete from public.solicitudes_material where id = %L', pg_temp.u('21'))) = '42501';
  -- Con el id real de la vecina tampoco.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert not exists (select from public.solicitudes_material where id = pg_temp.u('22'));
end $$;
reset role;

-- ── 5. El tema `quirofano:<unidad>` ─────────────────────────────────────────────────────────────
do $$
declare
  m realtime.messages;
begin
  assert (select count(*) from pg_temp.avisos(pg_temp.u('a1'))) = 1, 'una señal por la solicitud de A';
  assert (select count(*) from pg_temp.avisos(pg_temp.u('a2'))) = 1, 'una señal por la de B, en su tema';
  for m in select * from pg_temp.avisos(pg_temp.u('a1')) loop
    assert m.event = 'cambio' and m.extension = 'broadcast', to_jsonb(m)::text;
    -- realtime.send agrega su propio «id» (uuid del mensaje).
    assert (select array_agg(x order by x) from jsonb_object_keys(m.payload - 'id') x)
           = array['fecha', 'por', 'sala', 'servicio_hospital'], 'solo ids y fecha: ' || m.payload::text;
    assert m.payload::text !~* 'secreto|paciente|dhs', 'sin datos del paciente ni del material';
  end loop;
end $$;
-- Dos cambios en una transacción: una señal.
select pg_temp.nueva_tx();
update public.solicitudes_material set nombre = 'DHS 135°' where id = pg_temp.u('21');
update public.solicitudes_material set estado = 'confirmado', confirmada_en = now(), confirmada_via = 'jefe',
       confirmada_por = pg_temp.u('e3') where id = pg_temp.u('21');
do $$
begin
  assert (select count(*) from pg_temp.avisos(pg_temp.u('a1'))) = 2, 'una más por los dos cambios';
  assert (select count(*) from pg_temp.avisos(pg_temp.u('a2'))) = 1, 'la vecina no recibe nada';
end $$;
-- Anulada: ya no cambia; deja lugar a otra viva para la misma cirugía.
update public.solicitudes_material set anulada_en = now() where id = pg_temp.u('21');
do $$
begin
  assert pg_temp.error_de(format('update public.solicitudes_material set nombre = %L where id = %L', 'Y', pg_temp.u('21'))) = 'P0001';
end $$;
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
values (pg_temp.u('a1'), pg_temp.u('b3'), 'externa', pg_temp.u('11'), 'DHS');

-- Quién lee el canal (autorización de Realtime) y el tema/huella de cada quien.
set local role authenticated;
do $$
declare
  r record;
  a1 text := 'quirofano:' || pg_temp.u('a1');
  a2 text := 'quirofano:' || pg_temp.u('a2');
begin
  for r in select * from (values
      -- quien, cuenta, tema que le toca (null: ninguno)
      ('f3', true, a1), ('f4', true, a1), ('d5', false, a1), ('d6', false, a1), ('dc', false, a1),
      ('f7', true, a1), ('f1', true, a1), ('f2', true, a2), ('d8', false, a2),
      ('db', false, null), ('d9', false, null)) as e (quien, es_cuenta, tema)
  loop
    if r.es_cuenta then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    if r.tema is null then
      assert pg_temp.error_de('select app.quirofano_canal()') = '42501', r.quien;
      assert pg_temp.error_de('select app.quirofano_version(current_date, current_date + 6)') = '42501', r.quien;
    else
      assert app.quirofano_canal() = r.tema, r.quien;
      perform pg_temp.tema(r.tema);
      assert exists (select from realtime.messages), r.quien || ' recibe su tema';
    end if;
    -- El tema de la otra unidad (o uno inventado), nunca.
    perform pg_temp.tema(case when r.tema = a1 then a2 else a1 end);
    assert not exists (select from realtime.messages), r.quien || ' no lee el tema ajeno';
    perform pg_temp.tema('quirofano:');
    assert not exists (select from realtime.messages), r.quien || ' tema vacío';
  end loop;
  perform pg_temp.como(null);
  perform pg_temp.tema(a1);
  assert not exists (select from realtime.messages), 'sin sesión no se lee';
  assert pg_temp.error_de('select app.quirofano_canal()') = '42501';
  -- Nadie emite desde la app.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format($q$insert into realtime.messages (topic, extension, payload, event)
                                   values (%L, 'broadcast', '{}', 'cambio')$q$, a1)) = '42501';
  -- Rango de la huella.
  assert pg_temp.error_de('select app.quirofano_version(current_date, current_date - 1)') = '22023';
  assert pg_temp.error_de('select app.quirofano_version(current_date, current_date + 63)') = '22023';
  assert pg_temp.error_de('select app.quirofano_version(null, current_date)') = '22023';
  insert into huellas values ('a', app.quirofano_version(current_date, current_date + 62));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  insert into huellas values ('b', app.quirofano_version(current_date, current_date + 62));
end $$;
reset role;
-- La huella se mueve con lo propio y no con lo de la vecina. (Todo corre en una transacción: el
-- xmin no cambia; se mueve el conteo.)
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
values (pg_temp.u('a2'), pg_temp.u('b2'), 'externa', pg_temp.u('15'), 'Placa');
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.quirofano_version(current_date, current_date + 62) = (select v from huellas where quien = 'a'),
    'lo de la vecina no mueve la huella de A';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(current_date, current_date + 62) <> (select v from huellas where quien = 'b'),
    'lo propio sí';
end $$;
reset role;

-- ── 6. Zona y «hoy» de la unidad ────────────────────────────────────────────────────────────────
do $$
begin
  assert app.zona_horaria_unidad(pg_temp.u('a2')) = 'America/Tijuana';
  assert app.zona_horaria_unidad(gen_random_uuid()) = app.zona_horaria_de_fabrica(), 'sin unidad: la de fábrica';
  assert app.hoy_de_la_unidad(pg_temp.u('a2')) = (now() at time zone 'America/Tijuana')::date;
  assert app.hoy_de_la_unidad(pg_temp.u('a1'))
         = (now() at time zone (select zona_horaria from public.unidades where id = pg_temp.u('a1')))::date;

end $$;

rollback;
