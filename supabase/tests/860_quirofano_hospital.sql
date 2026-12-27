-- Pruebas de 0860–0862 (Quirófano, etapa 1: el hospital). Dos unidades:
--   A (a1): Ortopedia A (b1, será el anfitrión al estrenar) y Cirugía A (b3).
--   B (a2): Ortopedia B (b2, anfitrión sembrado por operador), la vecina.
-- 0. Forma: RLS forzada, solo lectura para la app, auditoría, aviso en vivo, privilegios.
-- 1. Estreno: sin anfitrión nadie configura; el suplente no estrena; el jefe titular sí (anfitrión,
--    catálogo de fábrica marcado, turnos y preparación de fábrica, servicios de Argus ligados).
-- 2. Quién configura: jefe y suplente del anfitrión sí; el jefe de otro servicio, médico de base,
--    residente, colegiada y moderador reciben 42501.
-- 3. Turnos y preparación (orden, encimados, 0 admitido, versión).
-- 4. Servicios del hospital: abreviatura única por unidad (la misma en la vecina sí), quitar,
--    elegir, el que usa la plataforma no se quita, «solo asiste».
-- 5. Salas: agregar, renombrar, fija (llena la semana tipo), lista de permitidos (se respeta; quitar
--    uno pasa sus casillas a colegiada), excepciones, quitar (con cirugía futura no se puede).
-- 6. Dueño de cada tramo: excepción, turno no operado, fin de semana, fija, ofrecido.
-- 7. Lecturas por grupo; proveedor, kiosko y sin sesión no ven nada.
-- 8. La vecina no ve ni toca nada de A (lectura, escritura y cada función con ids de A).
-- 9. Huella y aviso en vivo.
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000860' || n)::uuid $$;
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
create or replace function pg_temp.nueva_tx() returns void
language sql as $$ select set_config('app.quirofano_aviso', '', true) $$;
create temp table ids (k text primary key, v uuid);
create temp table huellas (quien text primary key, v text);
-- El servicio del hospital de una unidad por su abreviatura (como postgres: sin RLS).
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- «Hoy» de cada unidad (app.hoy_de_la_unidad es interna: se toma una vez como postgres).
create temp table dias (unidad text primary key, hoy date);
create or replace function pg_temp.hoy(unidad text) returns date language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.id(k text) returns uuid language sql stable as $$ select v from ids where ids.k = id.k $$;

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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1); suplente c4 (cuenta f4); médico de base c5
--         (equipo d5); residente c6 (equipo d6); colegiada ca (equipo dc); proveedor cb (equipo db);
--         kiosko (d9). Cirugía A (b3): jefe e3 (cuenta f3); médico de base c7, moderador (cuenta f7).
-- B (a2): Ortopedia B (b2, anfitrión): jefe e2 (cuenta f2); residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4', 'f7']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9', 'db', 'dc']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '86000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '86000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '86000007');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'),
          pg_temp.hoy('a1') - 2, pg_temp.hoy('a1') + 2);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-860', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
-- B: anfitrión sembrado por operador. A lo estrena su jefe titular más abajo.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on ids, huellas to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['servicios_hospital', 'quirofano_unidad', 'quirofano_turnos', 'salas',
                           'sala_servicios_permitidos', 'sala_semana_tipo', 'sala_excepciones'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'DELETE'), t;
    assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
    -- La política filtra por la unidad de Quirófano y es solo de lectura.
    assert (select bool_and(polcmd = 'r' and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%')
              from pg_policy where polrelid = ('public.' || t)::regclass), t;
  end loop;
  foreach f in array array['app.fn_estrenar_quirofano()', 'app.fn_guardar_turnos(jsonb, integer, integer)',
                           'app.fn_guardar_servicio_hospital(uuid, jsonb, integer, jsonb, uuid)',
                           'app.fn_quitar_servicio_hospital(uuid, uuid)',
                           'app.fn_elegir_servicios_hospital(uuid[], jsonb, uuid)',
                           'app.fn_guardar_sala(uuid, jsonb, integer, jsonb, uuid)', 'app.fn_quitar_sala(uuid, uuid)',
                           'app.fn_guardar_semana_tipo(uuid, jsonb, integer)',
                           'app.fn_guardar_excepcion(uuid, date, turno_quirurgico, asignacion_tramo, uuid, text)',
                           'app.fn_anular_excepcion(uuid)', 'app.tramos_quirofano(date, date)',
                           'app.dueno_del_tramo(uuid, date, turno_quirurgico)', 'app.configuracion_quirofano()',
                           'app.uso_servicio_hospital(uuid)', 'app.cirugias_futuras_en_sala(uuid)',
                           'app.servicio_hospital_propio()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    -- security definer con search_path fijo.
    assert (select prosecdef and proconfig is not null from pg_proc where oid = f::regprocedure), f;
  end loop;
  foreach f in array array['app.quirofano_sembrar(uuid, uuid)', 'app.tramos_de_la_unidad(uuid, date, date, uuid)',
                           'app.programaciones_vivas(uuid, uuid, uuid, date, turno_quirurgico, boolean)',
                           'app.quirofano_exigir_configurar(uuid)', 'app.sala_tomar(uuid, uuid, integer)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de configuración recibe la unidad ni el servicio: solo ids de sala, servicio
  -- del hospital o excepción (que se buscan dentro de la unidad de la sesión).
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace and p.proname like any (array['fn_guardar_%', 'fn_quitar_%', 'fn_elegir_%', 'fn_anular_excepcion', 'fn_estrenar_quirofano'])
                        and has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio_id', 'p_anfitrion')));
end $$;

-- ── 1. Estreno ──────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  c jsonb;
begin
  -- Sin anfitrión en A: se ve la unidad pero nadie configura; la lectura dice que se puede estrenar.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not app.puede_configurar_quirofano();
  c := app.configuracion_quirofano();
  assert not (c ->> 'estrenado')::boolean and (c ->> 'puede_estrenar')::boolean and not (c ->> 'puede_configurar')::boolean;
  assert c -> 'turnos' = '[{"fin": "14:00", "turno": "matutino", "inicio": "08:00"},
                           {"fin": "20:30", "turno": "vespertino", "inicio": "14:00"},
                           {"fin": "07:00", "turno": "nocturno", "inicio": "20:30"}]'::jsonb, c ->> 'turnos';
  assert (c ->> 'preparacion_min')::int = 45 and c -> 'salas' = '[]' and c -> 'servicios' = '[]';
  assert pg_temp.error_de($q$select app.fn_guardar_sala(null, '{}', null)$q$) = '42501';
  -- El suplente y el jefe de otro servicio no estrenan... (el de Cirugía A tampoco: lo estrena quien
  -- llega primero, y aquí debe ser Ortopedia A).
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert not (app.configuracion_quirofano() ->> 'puede_estrenar')::boolean;
  assert pg_temp.error_de('select app.fn_estrenar_quirofano()') = '42501';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de('select app.fn_estrenar_quirofano()') = '42501';
  -- El jefe titular de Ortopedia A estrena: su servicio es el anfitrión.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  assert app.anfitrion_quirofano() = pg_temp.u('b1') and app.puede_configurar_quirofano();
  -- Idempotente.
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  -- El jefe de Cirugía A ya no puede estrenar ni configurar.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de('select app.fn_estrenar_quirofano()') = '42501';
  -- El jefe de B estrena el suyo (anfitrión ya sembrado por operador).
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
end $$;
reset role;
-- El moderador de A: médico de base de Cirugía A nombrado en la colegiada (ya hay anfitrión).
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
do $$
begin
  -- Lo de fábrica: preparación 45, los tres turnos, el catálogo de la maqueta marcado (15 que operan
  -- y 12 de apoyo) y los servicios de Argus ligados: Ortopedia A al de fábrica, Cirugía A nuevo.
  assert (select preparacion_min from public.quirofano_unidad where unidad_id = pg_temp.u('a1')) = 45;
  assert (select string_agg(turno || ' ' || to_char(inicio, 'HH24:MI') || '-' || to_char(fin, 'HH24:MI'), ', ' order by turno)
            from public.quirofano_turnos where unidad_id = pg_temp.u('a1'))
         = 'matutino 08:00-14:00, vespertino 14:00-20:30, nocturno 20:30-07:00';
  assert (select count(*) from public.servicios_hospital where unidad_id = pg_temp.u('a1') and de_fabrica and quitado_en is null) = 27;
  assert (select count(*) from public.servicios_hospital where unidad_id = pg_temp.u('a1') and de_fabrica and opera) = 15;
  assert (select servicio_argus_id from public.servicios_hospital where id = pg_temp.sh('a1', 'TyO')) = pg_temp.u('b1');
  assert (select nombre || '|' || opera || '|' || de_fabrica from public.servicios_hospital
           where unidad_id = pg_temp.u('a1') and servicio_argus_id = pg_temp.u('b3')) = 'Cirugía A|true|false';
  assert pg_temp.sh('a1', 'CA') is not null, 'abreviatura de Cirugía A: iniciales';
  assert (select servicio_id from public.servicios_hospital where id = pg_temp.sh('a1', 'CA')) = pg_temp.u('b1'),
    'todo es del anfitrión';
  -- Colores: los que operan reparten la paleta de 12 en orden.
  assert (select array_agg(color order by orden) from public.servicios_hospital
           where unidad_id = pg_temp.u('a1') and de_fabrica and opera) = '{0,1,2,3,4,5,6,7,8,9,10,11,0,1,2}';
  -- Abreviatura propuesta (los mismos casos que servicios-hospital.test.ts).
  assert app.abreviatura_libre(pg_temp.u('a1'), 'Urología') = 'UR', 'URO ya es de Urología';
  assert app.abreviatura_libre(pg_temp.u('a1'), 'Jefatura de Quirófano') = 'JQ';
  assert app.abreviatura_libre(pg_temp.u('a1'), 'Cirugía de la mano y del pie') = 'CMP';
  assert app.abreviatura_libre(pg_temp.u('a1'), 'Cirugía bariátrica') = 'CB';
  -- B tiene lo suyo, aparte.
  assert (select count(*) from public.servicios_hospital where unidad_id = pg_temp.u('a2')) = 27;
  assert (select servicio_argus_id from public.servicios_hospital where id = pg_temp.sh('a2', 'TyO')) = pg_temp.u('b2');
  assert (select count(*) from public.quirofano_turnos where unidad_id = pg_temp.u('a2')) = 3;
end $$;

-- ── 2. Quién configura ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  c text;
  r record;
begin
  for r in select * from (values ('cuenta', 'f3', 'jefa de otro servicio'), ('como', 'd5', 'médico de base'),
                                  ('como', 'd6', 'residente'), ('como', 'dc', 'colegiada'),
                                  ('cuenta', 'f7', 'moderador'), ('como', 'db', 'proveedor'),
                                  ('como', 'd9', 'kiosko'), ('como', null, 'sin sesión')) x (via, quien, rotulo) loop
    if r.via = 'cuenta' then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    if r.quien is null then perform pg_temp.como(null); end if;
    foreach c in array array[
        $q$select app.fn_guardar_turnos('{}', 30, null)$q$,
        $q$select app.fn_guardar_sala(null, '{}', null)$q$,
        format($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "Otro"}', null)$q$),
        format('select app.fn_quitar_servicio_hospital(%L)', pg_temp.sh('a1', 'IMG')),
        format('select app.fn_elegir_servicios_hospital(array[%L]::uuid[])', pg_temp.sh('a1', 'IMG')),
        format('select app.uso_servicio_hospital(%L)', pg_temp.sh('a1', 'IMG'))] loop
      assert pg_temp.error_de(c) = '42501', format('%s: %s', r.rotulo, c);
    end loop;
  end loop;
  -- El jefe y su suplente del anfitrión, sí.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_guardar_turnos(null, null, null) >= 1;
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert app.puede_configurar_quirofano();
  assert app.fn_guardar_turnos(null, null, null) >= 1;
end $$;

-- ── 3. Turnos y preparación ─────────────────────────────────────────────────────────────────────
do $$
declare
  v int;
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f4'));
  v := (app.configuracion_quirofano() ->> 'version')::int;
  -- Versión vieja: PT409.
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{}', 40, %s)$q$, v - 1)) = 'PT409';
  -- Encimados, fuera de orden, hora mal escrita o preparación fuera de rango: 22023.
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{"vespertino": {"inicio": "13:00"}}', null, %s)$q$, v)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{"nocturno": {"fin": "09:00"}}', null, %s)$q$, v)) = '22023',
    'el nocturno no termina después de que empieza el matutino';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{"matutino": {"inicio": "8:00"}}', null, %s)$q$, v)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{"jornada": {"inicio": "08:00"}}', null, %s)$q$, v)) = '22023',
    'la jornada acumulada no es un turno';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos('{"matutino": {"fin": "08:00"}}', null, %s)$q$, v)) = '22023',
    'sin duración';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos(null, 241, %s)$q$, v)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_turnos(null, -1, %s)$q$, v)) = '22023';
  -- Editables: vespertino hasta 20:00 y nocturno de 20:00 a 08:00; preparación 0 se admite.
  v := app.fn_guardar_turnos('{"vespertino": {"fin": "20:00"}, "nocturno": {"inicio": "20:00", "fin": "08:00"}}', 0, v);
  c := app.configuracion_quirofano();
  assert (c ->> 'version')::int = v and (c ->> 'preparacion_min')::int = 0;
  assert c -> 'turnos' -> 2 = '{"turno": "nocturno", "inicio": "20:00", "fin": "08:00"}'::jsonb, c ->> 'turnos';
  -- De vuelta a lo de fábrica.
  v := app.fn_guardar_turnos('{"vespertino": {"fin": "20:30"}, "nocturno": {"inicio": "20:30", "fin": "07:00"}}', 45, v);
  assert (app.configuracion_quirofano() ->> 'preparacion_min')::int = 45;
end $$;

-- ── 4. Servicios del hospital ───────────────────────────────────────────────────────────────────
do $$
declare
  v_qx uuid;
  v_qxb uuid;
  c jsonb;
  m text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Agregar: la abreviatura se escribe (o se propone) y es única en el hospital.
  v_qx := app.fn_guardar_servicio_hospital(null, '{"nombre": "Jefatura de Quirófano", "abreviatura": "QX", "opera": false}', null);
  insert into ids values ('qx', v_qx);
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "Quirófano central", "abreviatura": "QX"}', null)$q$) = '23505';
  m := pg_temp.mensaje_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "Quirófano central", "abreviatura": "QX"}', null)$q$);
  assert m = 'La abreviatura QX ya es de Jefatura de Quirófano', m;
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "Urología"}', null)$q$) = '23505', 'nombre repetido';
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "X", "abreviatura": "Q"}', null)$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "X", "abreviatura": "QUIRO"}', null)$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "X", "color": 12}', null)$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": "X", "otro": 1}', null)$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_servicio_hospital(null, '{"nombre": ""}', null)$q$) = '22023';
  -- Sin abreviatura ni color: se proponen (libre y el menos usado).
  v_qxb := app.fn_guardar_servicio_hospital(null, '{"nombre": "Cirugía bariátrica"}', null);
  c := (select to_jsonb(h) from public.servicios_hospital h where h.id = v_qxb);
  assert c ->> 'abreviatura' = 'CB' and (c ->> 'color')::int = 4 and (c ->> 'opera')::boolean, c::text;
  -- La misma abreviatura en la vecina sí.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  v_qxb := app.fn_guardar_servicio_hospital(null, '{"nombre": "Jefatura de Quirófano", "abreviatura": "QX"}', null);
  assert v_qxb <> v_qx;
  -- Editar (versión, abreviatura de otro).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"abreviatura": "TYO"}', null)$q$, v_qx)) = '23505';
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"color": 5}', 99)$q$, v_qx)) = 'PT409';
  perform app.fn_guardar_servicio_hospital(v_qx, '{"nombre": "Jefatura de quirófano", "color": 5}', 1);
  assert (select nombre || ' ' || color || ' ' || abreviatura from public.servicios_hospital where id = v_qx)
         = 'Jefatura de quirófano 5 QX';
  -- El que usa la plataforma (el anfitrión, dueño de la plataforma, y Cirugía A) no se quita.
  m := pg_temp.mensaje_de(format('select app.fn_quitar_servicio_hospital(%L)', pg_temp.sh('a1', 'TyO')));
  assert m = 'Traumatología y Ortopedia usa la plataforma: no se quita.', m;
  assert pg_temp.error_de(format('select app.fn_quitar_servicio_hospital(%L)', pg_temp.sh('a1', 'CA'))) = 'P0001';
  -- Quitar y volver a marcar (las casillas del catálogo).
  perform app.fn_quitar_servicio_hospital(pg_temp.sh('a1', 'IMG'));
  perform app.fn_quitar_servicio_hospital(pg_temp.sh('a1', 'ADM'));
  insert into ids select 'img', id from public.servicios_hospital where unidad_id = pg_temp.u('a1') and abreviatura = 'IMG';
  -- Quien configura ve los quitados (desmarcados); los demás, no.
  assert (select count(*) from jsonb_array_elements(app.configuracion_quirofano() -> 'servicios') s
           where (s ->> 'quitado')::boolean) = 2;
  -- Elegir: quedan marcados exactamente los dados (IMG vuelve, ADM y FAR se quitan).
  perform app.fn_elegir_servicios_hospital(array(
    select id from public.servicios_hospital
     where unidad_id = pg_temp.u('a1') and (quitado_en is null and abreviatura <> 'FAR' or abreviatura = 'IMG')));
  assert (select string_agg(abreviatura, ',' order by abreviatura) from public.servicios_hospital
           where unidad_id = pg_temp.u('a1') and quitado_en is not null) = 'ADM,FAR';
  -- Elegir sin el que usa la plataforma: nada cambia.
  assert pg_temp.error_de(format('select app.fn_elegir_servicios_hospital(array[%L]::uuid[])', v_qx)) = 'P0001';
  assert (select count(*) from public.servicios_hospital where unidad_id = pg_temp.u('a1') and quitado_en is null) = 28;
  -- Un id de la vecina en la lista: 22023 (no existe aquí).
  assert pg_temp.error_de(format('select app.fn_elegir_servicios_hospital(array[%L, %L]::uuid[])', v_qx, v_qxb)) = '22023';
  -- Un quitado no se edita; volver a marcar uno cuya abreviatura ya usa otro: 23505.
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"color": 1}', null)$q$,
                                 (select id from public.servicios_hospital where unidad_id = pg_temp.u('a1') and abreviatura = 'FAR'))) = 'P0001';
  perform app.fn_guardar_servicio_hospital(null, '{"nombre": "Farmacia hospitalaria", "abreviatura": "FAR", "opera": false}', null);
  assert pg_temp.error_de(format('select app.fn_elegir_servicios_hospital(array(select id from public.servicios_hospital where unidad_id = %L)::uuid[])',
                                 pg_temp.u('a1'))) = '23505';
end $$;

-- ── 5. Salas ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  s1 uuid;
  s2 uuid;
  s3 uuid;
  v int;
  r jsonb;
  m text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Agregar sin nombre: «Sala 1», matutino y vespertino, fin de semana, colegiada para todos,
  -- ofrece sus huecos; su semana tipo completa (7 × 3) en colegiada.
  s1 := app.fn_guardar_sala(null, '{}', null);
  assert (select nombre || '|' || turnos::text || '|' || opera_fin_de_semana || '|' || admite || '|' || ofrece_huecos
            from public.salas where id = s1) = 'Sala 1|{matutino,vespertino}|true|todos|true';
  assert (select count(*) filter (where asignacion = 'colegiada') || '/' || count(*) from public.sala_semana_tipo where sala_id = s1) = '21/21';
  s2 := app.fn_guardar_sala(null, '{"turnos": ["vespertino", "matutino", "matutino"]}', null);
  assert (select nombre || '|' || turnos::text from public.salas where id = s2) = 'Sala 2|{matutino,vespertino}';
  -- Renombrar; nombre repetido (sin importar mayúsculas): 23505; versión vieja: PT409.
  perform app.fn_guardar_sala(s1, '{"nombre": "Quirófano 1"}', 1);
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"nombre": "sala 2"}', null)$q$, s1)) = '23505';
  assert pg_temp.error_de($q$select app.fn_guardar_sala(null, '{"nombre": "SALA 2"}', null)$q$) = '23505';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"nombre": "Otra"}', 1)$q$, s1)) = 'PT409';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"turnos": ["jornada"]}', null)$q$, s1)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"nombre": "%s"}', null)$q$, s1, repeat('x', 41))) = '22023';

  -- Sala fija: toda la semana tipo es de ese servicio (fin de semana incluido) y no ofrece sus huecos.
  s3 := app.fn_guardar_sala(null, format('{"nombre": "Sala Gineco", "fija": "%s"}', pg_temp.sh('a1', 'GyO'))::jsonb, null);
  insert into ids values ('s1', s1), ('s2', s2), ('s3', s3);
  assert (select count(*) from public.sala_semana_tipo
           where sala_id = s3 and asignacion = 'servicio' and servicio_hospital_id = pg_temp.sh('a1', 'GyO')) = 21;
  assert not (select ofrece_huecos from public.salas where id = s3);
  -- Encender «ofrecer los huecos libres» (no es bloqueante).
  perform app.fn_guardar_sala(s3, '{"ofrece_huecos": true}', null);
  assert (select ofrece_huecos from public.salas where id = s3);
  -- Una sala fija no se edita casilla por casilla.
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "colegiada"}]', null)$q$, s3)) = 'P0001';
  -- No se fija a uno que solo asiste ni a uno quitado.
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"fija": "%s"}', null)$q$, s2, pg_temp.sh('a1', 'ANE'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"fija": "%s"}', null)$q$, s2,
                                 (select id from public.servicios_hospital where unidad_id = pg_temp.u('a1') and abreviatura = 'ADM'))) = '22023';
  -- Cambiar de servicio fijo: la semana pasa al nuevo; dejar de ser fija: la semana se queda.
  perform app.fn_guardar_sala(s3, format('{"fija": "%s"}', pg_temp.sh('a1', 'URO'))::jsonb, null);
  assert (select count(*) from public.sala_semana_tipo where sala_id = s3 and servicio_hospital_id = pg_temp.sh('a1', 'URO')) = 21;
  assert (select ofrece_huecos from public.salas where id = s3), 'cambiar de servicio no apaga lo que ya estaba';
  perform app.fn_guardar_sala(s3, '{"fija": null}', null);
  assert (select fija_servicio_hospital_id is null from public.salas where id = s3);
  assert (select count(*) from public.sala_semana_tipo where sala_id = s3 and servicio_hospital_id = pg_temp.sh('a1', 'URO')) = 21;
  -- Y vuelve a ser fija de Ginecología (para las pruebas de abajo), con huecos apagados.
  perform app.fn_guardar_sala(s3, format('{"fija": "%s", "ofrece_huecos": false}', pg_temp.sh('a1', 'GyO'))::jsonb, null);

  -- Semana tipo de una sala de todos: cualquier servicio que opera, colegiada o sin turno.
  v := (select version from public.salas where id = s2);
  v := app.fn_guardar_semana_tipo(s2, format($j$[{"dia": 1, "turno": "matutino", "asignacion": "servicio", "servicio_hospital_id": "%s"},
                                                {"dia": 2, "turno": "matutino", "asignacion": "servicio", "servicio_hospital_id": "%s"},
                                                {"dia": 3, "turno": "matutino", "asignacion": "sin_turno"}]$j$,
                                             pg_temp.sh('a1', 'OFT'), pg_temp.sh('a1', 'ORL'))::jsonb, v);
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 4, "turno": "matutino", "asignacion": "colegiada"}]', %s)$q$, s2, v - 1)) = 'PT409';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 8, "turno": "matutino", "asignacion": "colegiada"}]', null)$q$, s2)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "cerrada"}]', null)$q$, s2)) = '22023',
    'cerrada solo en excepciones';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "servicio"}]', null)$q$, s2)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "servicio", "servicio_hospital_id": "%s"}]', null)$q$,
                                 s2, pg_temp.sh('a1', 'ANE'))) = '22023', 'uno que solo asiste no tiene casillas';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "colegiada"}, {"dia": 1, "turno": "matutino", "asignacion": "sin_turno"}]', null)$q$, s2)) = '22023';

  -- Lista de servicios: al pasar a «lista» entran los que ya tienen casillas (OFT y ORL).
  perform app.fn_guardar_sala(s2, '{"admite": "lista"}', null);
  assert (select array_agg(servicio_hospital_id order by servicio_hospital_id) from public.sala_servicios_permitidos
           where sala_id = s2 and anulado_en is null)
         = (select array_agg(x order by x) from unnest(array[pg_temp.sh('a1', 'OFT'), pg_temp.sh('a1', 'ORL')]) x);
  -- Se respeta: Urología no está en la lista.
  m := pg_temp.mensaje_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 4, "turno": "matutino", "asignacion": "servicio", "servicio_hospital_id": "%s"}]', null)$q$,
                                 s2, pg_temp.sh('a1', 'URO')));
  assert m = 'Urología no está entre los servicios de la Sala 2', m;
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, %L, 'matutino', 'servicio', %L, null)$q$,
                                 s2, pg_temp.hoy('a1') + 3, pg_temp.sh('a1', 'URO'))) = '22023';
  -- Excepción de Otorrino (de la lista) y luego se quita Otorrino de la lista: sus casillas y sus
  -- excepciones pasan a «Colegiada».
  r := app.fn_guardar_excepcion(s2, pg_temp.hoy('a1') + 3, 'vespertino', 'servicio',
                                pg_temp.sh('a1', 'ORL'), 'Campaña de otorrino');
  assert (r ->> 'cirugias')::int = 0;
  perform app.fn_guardar_sala(s2, format('{"permitidos": ["%s"]}', pg_temp.sh('a1', 'OFT'))::jsonb, null);
  assert (select asignacion from public.sala_semana_tipo where sala_id = s2 and dia_semana = 2 and turno = 'matutino') = 'colegiada';
  assert (select asignacion from public.sala_semana_tipo where sala_id = s2 and dia_semana = 1 and turno = 'matutino') = 'servicio';
  assert (select asignacion::text || coalesce(servicio_hospital_id::text, '') from public.sala_excepciones
           where id = (r ->> 'id')::uuid) = 'colegiada';
  assert not exists (select from public.sala_servicios_permitidos
                      where sala_id = s2 and servicio_hospital_id = pg_temp.sh('a1', 'ORL') and anulado_en is null);
  -- Permitidos de un servicio que solo asiste: 22023.
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"permitidos": ["%s"]}', null)$q$, s2, pg_temp.sh('a1', 'ANE'))) = '22023';

  -- Excepciones: hoy o después; reemplazan la anterior del mismo tramo; el día completo reemplaza
  -- las de cada turno.
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, %L, null, 'cerrada', null, null)$q$,
                                 s1, pg_temp.hoy('a1') - 1)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, %L, null, 'sin_turno', null, null)$q$,
                                 s1, pg_temp.hoy('a1') + 1)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, %L, null, 'colegiada', %L, null)$q$,
                                 s1, pg_temp.hoy('a1') + 1, pg_temp.sh('a1', 'OFT'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, %L, null, 'colegiada', null, %L)$q$,
                                 s1, pg_temp.hoy('a1') + 1, repeat('x', 201))) = '22023';
  perform app.fn_guardar_excepcion(s1, pg_temp.hoy('a1') + 1, 'matutino', 'servicio', pg_temp.sh('a1', 'CG'), null);
  perform app.fn_guardar_excepcion(s1, pg_temp.hoy('a1') + 1, 'matutino', 'servicio', pg_temp.sh('a1', 'URO'), null);
  assert (select count(*) from public.sala_excepciones where sala_id = s1 and anulada_en is null) = 1;
  r := app.fn_guardar_excepcion(s1, pg_temp.hoy('a1') + 1, null, 'cerrada', null, ' Mantenimiento ');
  insert into ids values ('ex_cerrada', (r ->> 'id')::uuid);
  assert (select count(*) || '|' || string_agg(motivo, '') from public.sala_excepciones where sala_id = s1 and anulada_en is null) = '1|Mantenimiento';
  -- Prestar un día la sala fija a otro servicio es una excepción.
  perform app.fn_guardar_excepcion(s3, pg_temp.hoy('a1') + 2, 'vespertino', 'servicio', pg_temp.sh('a1', 'CG'), 'Préstamo');
  -- Anular (idempotente).
  r := app.fn_guardar_excepcion(s1, pg_temp.hoy('a1') + 5, 'matutino', 'colegiada', null, null);
  perform app.fn_anular_excepcion((r ->> 'id')::uuid);
  perform app.fn_anular_excepcion((r ->> 'id')::uuid);
  assert (select anulada_en is not null from public.sala_excepciones where id = (r ->> 'id')::uuid);
  assert pg_temp.error_de(format('select app.fn_anular_excepcion(%L)', gen_random_uuid())) = 'P0002';
end $$;

-- ── 6. Dueño de cada tramo ──────────────────────────────────────────────────────────────────────
do $$
declare
  hoy date := pg_temp.hoy('a1');
  lunes date := hoy + (8 - extract(isodow from hoy)::int);  -- el próximo lunes (después de hoy)
  sabado date := lunes + 5;
  d record;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Semana tipo: Sala 2 el lunes matutino es de Oftalmología; martes matutino quedó colegiada.
  select * into d from app.dueno_del_tramo(pg_temp.id('s2'), lunes, 'matutino');
  assert d.asignacion = 'servicio' and d.servicio_hospital_id = pg_temp.sh('a1', 'OFT') and d.ofrecido, to_jsonb(d)::text;
  select * into d from app.dueno_del_tramo(pg_temp.id('s2'), lunes + 1, 'matutino');
  assert d.asignacion = 'colegiada' and d.servicio_hospital_id is null and not d.ofrecido;
  select * into d from app.dueno_del_tramo(pg_temp.id('s2'), lunes + 2, 'matutino');
  assert d.asignacion = 'sin_turno';
  -- Turno que la sala no opera: sin turno (aunque la semana tipo diga colegiada).
  select * into d from app.dueno_del_tramo(pg_temp.id('s2'), lunes, 'nocturno');
  assert d.asignacion = 'sin_turno' and d.servicio_hospital_id is null;
  -- Sala fija: su servicio también en fin de semana; no se ofrece.
  select * into d from app.dueno_del_tramo(pg_temp.id('s3'), sabado, 'matutino');
  assert d.asignacion = 'servicio' and d.servicio_hospital_id = pg_temp.sh('a1', 'GyO') and not d.ofrecido;
  -- Sin jornada acumulada: sábado y domingo sin turno.
  perform app.fn_guardar_sala(pg_temp.id('s3'), '{"opera_fin_de_semana": false}', null);
  select * into d from app.dueno_del_tramo(pg_temp.id('s3'), sabado + 1, 'matutino');
  assert d.asignacion = 'sin_turno';
  select * into d from app.dueno_del_tramo(pg_temp.id('s3'), lunes, 'matutino');
  assert d.asignacion = 'servicio';
  perform app.fn_guardar_sala(pg_temp.id('s3'), '{"opera_fin_de_semana": true}', null);
  -- Excepción: el día completo cerrado manda sobre la semana tipo (los tres turnos).
  select * into d from app.dueno_del_tramo(pg_temp.id('s1'), hoy + 1, 'vespertino');
  assert d.asignacion = 'cerrada';
  -- La del turno manda sobre la del día; y abre un turno que la sala no opera.
  perform app.fn_guardar_excepcion(pg_temp.id('s1'), hoy + 1, 'nocturno', 'colegiada', null, 'Se abre el nocturno');
  select * into d from app.dueno_del_tramo(pg_temp.id('s1'), hoy + 1, 'nocturno');
  assert d.asignacion = 'colegiada';
  select * into d from app.dueno_del_tramo(pg_temp.id('s1'), hoy + 1, 'matutino');
  assert d.asignacion = 'cerrada';
  -- Préstamo de la sala fija.
  select * into d from app.dueno_del_tramo(pg_temp.id('s3'), hoy + 2, 'vespertino');
  assert d.asignacion = 'servicio' and d.servicio_hospital_id = pg_temp.sh('a1', 'CG');
  -- El rango completo: salas × días × turnos, y el tope de 62 días.
  assert (select count(*) from app.tramos_quirofano(lunes, lunes + 6)) = 3 * 7 * 3;
  assert (select count(*) from app.tramos_quirofano(hoy + 1, hoy + 1) where asignacion = 'cerrada') = 2;
  assert pg_temp.error_de(format('select * from app.tramos_quirofano(%L, %L)', hoy, hoy + 63)) = '22023';
  assert pg_temp.error_de(format('select * from app.tramos_quirofano(%L, %L)', hoy, hoy - 1)) = '22023';
  assert pg_temp.error_de(format('select * from app.dueno_del_tramo(%L, %L, null)', pg_temp.id('s1'), hoy)) = '22023';
  assert pg_temp.error_de(format('select * from app.dueno_del_tramo(%L, %L, %L)', gen_random_uuid(), hoy, 'matutino')) = 'P0002';
end $$;
reset role;

-- ── 5b. Quitar con cirugías programadas a futuro (programación sembrada a mano) ────────────────
-- La tabla es de Q2A (0900): dos programaciones de cirugías de consulta externa sembradas como dueño.
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
values (pg_temp.u('ac'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('8600000019'), '1M1990OR', 'Paciente Sala');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado)
values (pg_temp.u('ad'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('ac'), 'externa', 'programada'),
       (pg_temp.u('ae'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('ac'), 'externa', 'programada');
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, sala_id, servicio_hospital_id, fecha, turno,
                                             inicio, fin, cirugia_id, estado)
values (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.id('s2'), pg_temp.sh('a1', 'OFT'),
        pg_temp.hoy('a1') + 2, 'matutino', now() + interval '2 days', now() + interval '2 days 2 hours',
        pg_temp.u('ad'), 'programada'),
       (pg_temp.u('ab'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.id('s1'), pg_temp.sh('a1', 'CB'),
        pg_temp.hoy('a1') - 2, 'matutino', now() - interval '2 days', now() - interval '47 hours',
        pg_temp.u('ae'), 'programada');
set local role authenticated;
do $$
declare
  m text;
  u jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f4'));
  assert app.cirugias_futuras_en_sala(pg_temp.id('s2')) = 1;
  m := pg_temp.mensaje_de(format('select app.fn_quitar_sala(%L)', pg_temp.id('s2')));
  assert m = 'La Sala 2 tiene 1 cirugía programada; muévela o cancélala primero.', m;
  assert exists (select from public.salas where id = pg_temp.id('s2') and quitada_en is null);
  -- El servicio con la cirugía futura (y con su sala en la lista) tampoco se quita; dice qué tiene.
  u := app.uso_servicio_hospital(pg_temp.sh('a1', 'OFT'));
  assert u ->> 'cirugias' = '1' and u -> 'salas' = '["Sala 2"]' and not (u ->> 'se_puede_quitar')::boolean, u::text;
  m := pg_temp.mensaje_de(format('select app.fn_quitar_servicio_hospital(%L)', pg_temp.sh('a1', 'OFT')));
  assert m = 'Oftalmología está en la Sala 2 y tiene 1 cirugía programada; primero cámbialo.', m;
  assert pg_temp.error_de(format($q$select app.fn_guardar_servicio_hospital(%L, '{"opera": false}', null)$q$,
                                 pg_temp.sh('a1', 'OFT'))) = 'P0001';
  -- La pasada no cuenta: Cirugía bariátrica (sin salas) se quita aunque operó antier.
  u := app.uso_servicio_hospital(pg_temp.sh('a1', 'CB'));
  assert (u ->> 'se_puede_quitar')::boolean, u::text;
  -- Una excepción sobre un tramo con cirugía avisa cuántas hay.
  assert (app.fn_guardar_excepcion(pg_temp.id('s2'), pg_temp.hoy('a1') + 2, null, 'cerrada', null, null)
          ->> 'cirugias')::int = 1;
end $$;
reset role;
update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada' where id = pg_temp.u('aa');
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f4'));
  -- Liberada: ya se puede quitar. La sala desaparece de la configuración y de los tramos.
  perform app.fn_quitar_sala(pg_temp.id('s2'));
  assert not exists (select from jsonb_array_elements(app.configuracion_quirofano() -> 'salas') s
                      where (s ->> 'id')::uuid = pg_temp.id('s2'));
  assert not exists (select from app.tramos_quirofano(pg_temp.hoy('a1'), pg_temp.hoy('a1') + 7)
                      where sala_id = pg_temp.id('s2'));
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"nombre": "Sala 2b"}', null)$q$, pg_temp.id('s2'))) = 'P0002';
  assert pg_temp.error_de(format('select * from app.dueno_del_tramo(%L, current_date, %L)', pg_temp.id('s2'), 'matutino')) = 'P0002';
  -- Su nombre queda libre para una sala nueva; el historial conserva el de la quitada.
  perform app.fn_guardar_sala(null, '{"nombre": "Sala 2"}', null);
  -- Quitar un servicio sin nada (Cirugía bariátrica operó en el pasado: no cuenta).
  perform app.fn_quitar_servicio_hospital(pg_temp.sh('a1', 'CB'));
end $$;
reset role;
do $$
begin
  assert (select nombre from public.salas where id = pg_temp.id('s2') and quitada_en is not null) = 'Sala 2';
  assert (select count(*) from public.salas where unidad_id = pg_temp.u('a1') and lower(nombre) = 'sala 2') = 2;
end $$;

-- ── 7. Lecturas por grupo ───────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r record;
  c jsonb;
begin
  for r in select * from (values ('cuenta', 'f1', true, true), ('cuenta', 'f4', true, true),
                                  ('cuenta', 'f3', false, true), ('como', 'd5', false, true),
                                  ('como', 'd6', false, true), ('como', 'dc', false, false),
                                  ('cuenta', 'f7', false, false)) x (via, quien, configura, con_servicio) loop
    if r.via = 'cuenta' then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    c := app.configuracion_quirofano();
    assert (c ->> 'puede_configurar')::boolean = r.configura, r.quien;
    assert jsonb_array_length(c -> 'salas') = 3 and (c ->> 'estrenado')::boolean, r.quien;
    assert (c ->> 'servicio_propio' is not null) = r.con_servicio, r.quien || ' servicio propio';
    -- Los quitados (casillas desmarcadas) solo los ve quien configura.
    assert exists (select from jsonb_array_elements(c -> 'servicios') s where (s ->> 'quitado')::boolean) = r.configura, r.quien;
    -- Lectura directa (L-U): toda la unidad, nada de la vecina.
    assert (select count(*) from public.salas) = 4, r.quien;  -- tres vivas y la quitada
    assert (select count(*) from public.servicios_hospital where unidad_id <> pg_temp.u('a1')) = 0, r.quien;
    assert (select count(*) from public.quirofano_turnos) = 3, r.quien;
    assert (select count(*) from public.sala_semana_tipo) = 4 * 21, r.quien;
    assert (select count(*) from app.tramos_quirofano(current_date, current_date)) = 9, r.quien;
  end loop;
  -- Su servicio propio: Ortopedia A para el jefe; Cirugía A para su jefa.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.servicio_hospital_propio() = pg_temp.sh('a1', 'TyO');
  assert (select count(*) from jsonb_array_elements(app.configuracion_quirofano() -> 'servicios') s
           where (s ->> 'propio')::boolean and (s ->> 'anfitrion')::boolean) = 1;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.servicio_hospital_propio() = pg_temp.sh('a1', 'CA');
  -- Proveedor, kiosko y sin sesión: nada.
  for r in select * from (values ('db'), ('d9'), (null)) x (quien) loop
    perform pg_temp.como(pg_temp.u(r.quien));
    if r.quien is null then perform pg_temp.como(null); end if;
    assert pg_temp.error_de('select app.configuracion_quirofano()') = '42501';
    assert pg_temp.error_de('select * from app.tramos_quirofano(current_date, current_date)') = '42501';
    assert (select count(*) from public.salas) = 0 and (select count(*) from public.servicios_hospital) = 0;
    assert app.servicio_hospital_propio() is null;
  end loop;
end $$;

-- ── 8. La vecina no ve ni toca nada de A ────────────────────────────────────────────────────────
do $$
declare
  c text;
  sb uuid;
  exa uuid := pg_temp.id('ex_cerrada');
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Lee solo lo suyo.
  assert (select count(*) from public.salas) = 0;
  assert (select count(*) from public.servicios_hospital) = 28;
  assert (select count(*) from public.sala_excepciones) = 0 and (select count(*) from public.sala_semana_tipo) = 0;
  assert (select count(*) from public.quirofano_unidad) = 1 and (select count(*) from public.sala_servicios_permitidos) = 0;
  assert jsonb_array_length(app.configuracion_quirofano() -> 'salas') = 0;
  -- Cada función con ids de A: «no existe».
  foreach c in array array[
      format($q$select app.fn_guardar_sala(%L, '{"nombre": "Mía"}', null)$q$, pg_temp.id('s1')),
      format('select app.fn_quitar_sala(%L)', pg_temp.id('s1')),
      format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "colegiada"}]', null)$q$, pg_temp.id('s1')),
      format($q$select app.fn_guardar_excepcion(%L, current_date + 3, null, 'cerrada', null, null)$q$, pg_temp.id('s1')),
      format('select app.fn_anular_excepcion(%L)', exa),
      format('select * from app.dueno_del_tramo(%L, current_date, %L)', pg_temp.id('s1'), 'matutino'),
      format('select app.cirugias_futuras_en_sala(%L)', pg_temp.id('s1')),
      format($q$select app.fn_guardar_servicio_hospital(%L, '{"color": 1}', null)$q$, pg_temp.sh('a1', 'URO')),
      format('select app.fn_quitar_servicio_hospital(%L)', pg_temp.sh('a1', 'URO')),
      format('select app.uso_servicio_hospital(%L)', pg_temp.sh('a1', 'URO'))] loop
    assert pg_temp.error_de(c) = 'P0002', c;
  end loop;
  assert pg_temp.error_de(format('select app.fn_elegir_servicios_hospital(array[%L]::uuid[])', pg_temp.sh('a1', 'URO'))) = '22023';
  -- Un servicio de A en una sala de B (fija, lista, semana tipo o excepción): no está en su hospital.
  sb := app.fn_guardar_sala(null, '{}', null);
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"fija": "%s"}', null)$q$, sb, pg_temp.sh('a1', 'URO'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_sala(%L, '{"permitidos": ["%s"]}', null)$q$, sb, pg_temp.sh('a1', 'URO'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_semana_tipo(%L, '[{"dia": 1, "turno": "matutino", "asignacion": "servicio", "servicio_hospital_id": "%s"}]', null)$q$,
                                 sb, pg_temp.sh('a1', 'URO'))) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_excepcion(%L, current_date + 3, null, 'servicio', %L, null)$q$,
                                 sb, pg_temp.sh('a1', 'URO'))) = '22023';
  -- Sus tramos: solo su sala.
  assert (select count(distinct sala_id) from app.tramos_quirofano(current_date, current_date + 6)) = 1;
  -- El residente de B tampoco ve A.
  perform pg_temp.como(pg_temp.u('d8'));
  assert (select count(*) from public.salas) = 1 and (select count(*) from public.salas where unidad_id = pg_temp.u('a1')) = 0;
end $$;
reset role;
do $$
begin
  -- Nada de A cambió por la vecina.
  assert (select nombre from public.salas where id = pg_temp.id('s1')) = 'Quirófano 1';
  assert (select count(*) from public.salas where unidad_id = pg_temp.u('a2')) = 1;
  assert (select servicio_id from public.salas where unidad_id = pg_temp.u('a2')) = pg_temp.u('b2');
end $$;
-- Nadie escribe directo (ni el jefe que configura).
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$update public.salas set nombre = 'X' where id = %L$q$, pg_temp.id('s1'))) = '42501';
  assert pg_temp.error_de(format($q$insert into public.salas (unidad_id, servicio_id, nombre) values (%L, %L, 'X')$q$,
                                 pg_temp.u('a1'), pg_temp.u('b1'))) = '42501';
  assert pg_temp.error_de(format('delete from public.sala_excepciones where sala_id = %L', pg_temp.id('s1'))) = '42501';
end $$;

-- ── 9. Huella y aviso en vivo ───────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  insert into huellas values ('a', app.quirofano_version(current_date, current_date + 30));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  insert into huellas values ('b', app.quirofano_version(current_date, current_date + 30));
  perform pg_temp.nueva_tx();
  perform app.fn_guardar_sala(null, '{"nombre": "Sala nueva B"}', null);
end $$;
do $$
begin
  -- Lo de B no mueve la huella de A; lo propio sí.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.quirofano_version(current_date, current_date + 30) = (select v from huellas where quien = 'a');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(current_date, current_date + 30) <> (select v from huellas where quien = 'b');
end $$;
reset role;
do $$
begin
  -- Las señales van al tema de la unidad de la fila y llevan solo ids y la fecha.
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a2')::text);
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1')::text
                    and payload ? 'sala' and payload ->> 'sala' = pg_temp.id('s1')::text);
  assert not exists (select from realtime.messages where topic like 'quirofano:%'
                        and (payload::text like '%Sala%' or payload::text like '%Mantenimiento%'));
end $$;

rollback;
