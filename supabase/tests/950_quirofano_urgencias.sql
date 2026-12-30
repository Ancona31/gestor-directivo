-- Pruebas de 0950–0951 (Quirófano, Q3C: urgencias y paso de la consulta externa al censo).
-- Dos unidades: A (a1, Ciudad de México): Ortopedia A (b1); B (a2, Tijuana): Ortopedia B (b2), la vecina.
-- 0. Forma: RLS forzada, solo lectura, sin escritura directa, auditada; internas sin grant; ninguna
--    función de la sesión recibe unidad ni servicio.
-- 1. Guardia: las 03:40 cuentan en la guardia del día anterior; las 07:00 abren la del día; cada
--    unidad con su zona.
-- 2. Solicitar: el residente sí (cualquiera del servicio con su nombre); el kiosko no. Urgencia de las
--    03:40 queda en la guardia anterior; paciente provisional sin NSS; del censo (liga su estancia);
--    nuevo con NSS y agregado; folio UR-AAMMDD-NN consecutivo; la misma clave no duplica; lo que
--    falta se dice en llano; una urgencia abierta por paciente.
-- 3. Lista de la guardia: las de la guardia en curso y, aparte, las anteriores sin cerrar.
-- 4. Paquete: 3 hojas con sangre, 2 sin sangre; el mismo QR (el de la cirugía, 0966) en cada
--    impresión, sin token nuevo; cerrada, sin QR; queda en la bitácora (exportar y luego reimprimir).
-- 5. E3: la cirugía programada de la consulta externa se liga al ingreso «De la consulta externa» y
--    el paciente queda «Programado» con su fecha; la ya realizada lo deja «En evolución · Vigilancia
--    posquirúrgica» con su Rx de control; el ingreso posquirúrgico de Piso no cambia.
-- 6. La vecina no ve ni toca nada de A (lectura directa, lista, paquete, solicitar con la estancia
--    de A, ligables con el NSS de A, ligar con ids de A).
-- Ninguna prueba depende de la hora del día: los instantes se arman en la zona de cada unidad.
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000950' || n)::uuid $$;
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
create temp table k (nombre text primary key, id uuid, texto text);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.kt(n text) returns text language sql as $$ select texto from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid, t text default null) returns uuid
language sql as $$
  insert into k values (n, v, t) on conflict (nombre) do update set id = excluded.id, texto = excluded.texto
  returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
-- Instante de un minuto de un día en la zona de la unidad.
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Una urgencia: datos completos con cambios opcionales.
create or replace function pg_temp.datos(cirujano uuid, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia derecha',
                            'procedimiento_cie9', '78.17', 'procedimiento_texto', 'Lavado y fijación externa de tibia',
                            'motivo', 'fractura_expuesta', 'cirujano_id', cirujano) || extra
$$;
create or replace function pg_temp.urgencia(paciente jsonb, datos jsonb, clave uuid default gen_random_uuid())
returns uuid language sql as $$ select app.fn_solicitar_urgencia(paciente, datos, clave) $$;
create or replace function pg_temp.fila(cirugia uuid) returns public.cirugia_urgencias
language sql security definer as $$ select * from public.cirugia_urgencias where cirugia_id = cirugia $$;
create or replace function pg_temp.cx(cirugia uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias where id = cirugia $$;
create or replace function pg_temp.pac(cirugia uuid) returns public.pacientes
language sql security definer as $$
  select p.* from public.pacientes p join public.cirugias c on c.paciente_id = p.id where c.id = cirugia
$$;
create or replace function pg_temp.guardia(unidad uuid, instante timestamptz) returns date
language sql security definer as $$ select app.guardia_de_la_unidad(unidad, instante) $$;
create or replace function pg_temp.est(estancia uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.ingresar(nombre text, nss text, agregado text, via public.via_ingreso,
                                            protocolo boolean default true) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 hour', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => protocolo) ->> 'estancia_id')::uuid
$$;
-- Solicitud de consulta externa completa (Q2B): laboratorios de hace 20 días, VPO 30 y VPA 10.
create or replace function pg_temp.externa(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'con_ingreso'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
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
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6), kiosko (d9).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8 (equipo d8).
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
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '95000005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R4'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-950', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.cirugia_urgencias'::regclass);
  assert has_table_privilege('authenticated', 'public.cirugia_urgencias', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.cirugia_urgencias', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.cirugia_urgencias', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.cirugia_urgencias', 'DELETE');
  assert not has_table_privilege('anon', 'public.cirugia_urgencias', 'SELECT');
  assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = 'public.cirugia_urgencias'::regclass);
  assert exists (select from pg_trigger where tgname = 'ligada_a_estancia' and tgrelid = 'public.cirugias'::regclass);
  foreach f in array array['app.guardia_de_la_unidad(uuid, timestamptz)', 'app.inicio_guardia_unidad(uuid, date)',
                           'app.token_cierre_nuevo(uuid, uuid, uuid)', 'app.urgencia_json(public.cirugia_urgencias)',
                           'app.cirugia_es_ligable(public.cirugias)', 'app.urgencia_solicitante(uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.fn_solicitar_urgencia(jsonb, jsonb, uuid)', 'app.urgencia_formulario()',
                           'app.urgencias_de_la_guardia()', 'app.fn_paquete_urgencia(uuid)',
                           'app.cirugias_ligables(text, text)', 'app.fn_ligar_cirugia(uuid, uuid, integer)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la sesión recibe unidad ni servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_solicitar_urgencia', 'urgencia_formulario', 'urgencias_de_la_guardia',
                                          'fn_paquete_urgencia', 'cirugias_ligables', 'fn_ligar_cirugia')
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio', 'p_servicio_id')));
  -- Sin zona fija en lo nuevo.
  assert pg_get_functiondef('app.guardia_de_la_unidad(uuid, timestamptz)'::regprocedure) !~ 'America/';
end $$;

-- ── 1. Guardia de la unidad (pura en la zona de cada unidad) ──────────────────────────────────────
do $$
declare
  d date := pg_temp.hoy('a1') - 1;
begin
  assert app.guardia_de_la_unidad(pg_temp.u('a1'), pg_temp.t('a1', d, 3 * 60 + 40)) = d - 1,
    'las 03:40 cuentan en la guardia que empezó el día anterior';
  assert app.guardia_de_la_unidad(pg_temp.u('a1'), pg_temp.t('a1', d, 6 * 60 + 59)) = d - 1;
  assert app.guardia_de_la_unidad(pg_temp.u('a1'), pg_temp.t('a1', d, 7 * 60)) = d, 'las 07:00 abren la del día';
  assert app.guardia_de_la_unidad(pg_temp.u('a1'), pg_temp.t('a1', d, 23 * 60 + 59)) = d;
  -- Cada unidad con su zona: las 08:00 de México son las 06:00 de Tijuana (aún la guardia anterior).
  assert app.guardia_de_la_unidad(pg_temp.u('a2'), pg_temp.t('a1', d, 8 * 60)) = d - 1;
  assert app.inicio_guardia_unidad(pg_temp.u('a1'), d) = pg_temp.t('a1', d, 7 * 60);
  assert app.guardia_en_llano(date '2026-12-09') = 'Guardia del miércoles 9 de diciembre';
end $$;

-- ── 2. Solicitar ─────────────────────────────────────────────────────────────────────────────────
-- Un paciente del censo de A (lo ingresa el residente) con su tipo de sangre.
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('censo', pg_temp.ingresar('Paciente Censo Urgencia', '9500000011', '1M1990OR', 'urgencias'));
end $$;
reset role;
update public.pacientes set tipo_sangre = 'O-' where id = (select paciente_id from public.estancias where id = pg_temp.k('censo'));

set local role authenticated;
do $$
declare
  d date := pg_temp.hoy('a1') - 1;
  c uuid;
  u public.cirugia_urgencias;
  x public.cirugias;
  p public.pacientes;
begin
  -- El kiosko no registra.
  perform pg_temp.como(pg_temp.u('d9'));
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Kiosko"}',
                                 pg_temp.datos(pg_temp.u('c5')))) like '42501:%';

  -- El residente registra una urgencia que entró ayer a las 03:40: paciente nuevo, sin NSS.
  perform pg_temp.como(pg_temp.u('d6'));
  c := pg_temp.urgencia('{"nombre": "  Paciente   Sin NSS ", "edad": "28", "sexo": "M"}',
                        pg_temp.datos(pg_temp.u('c5'), jsonb_build_object(
                          'entrada_en', pg_temp.t('a1', d, 3 * 60 + 40), 'sangre_paquetes', 2, 'sangre_tipo', 'O+',
                          'material', jsonb_build_object('requiere', true, 'texto', 'Fijador externo'))),
                        pg_temp.u('91'));
  perform pg_temp.guardar('u1', c);
  u := pg_temp.fila(c);
  x := pg_temp.cx(c);
  p := pg_temp.pac(c);
  assert u.guardia = d - 1, 'la urgencia de las 03:40 queda en la guardia del día anterior: ' || u.guardia;
  assert u.entrada_en = pg_temp.t('a1', d, 3 * 60 + 40);
  assert u.folio_texto = 'UR-' || to_char(d, 'YYMMDD') || '-01', u.folio_texto;
  assert u.solicitada_por = pg_temp.u('c6') and u.edad = 28 and u.motivo = 'fractura_expuesta';
  assert p.provisional and p.nss is null and p.agregado is null and p.nombre_completo = 'Paciente Sin NSS' and p.sexo = 'M',
    'paciente provisional sin NSS';
  assert x.origen = 'urgencia' and x.estado = 'programada' and x.estancia_id is null and x.cirujano_id = pg_temp.u('c5')
         and x.procedimiento_planeado_cie9 = '78.17' and x.diagnostico_cie10 = 'S82.2'
         and x.sangre_paquetes = 2 and x.sangre_tipo = 'O+' and x.requiere_material, x::text;
  -- La misma clave no duplica.
  assert pg_temp.urgencia('{"nombre": "Otro Nombre"}', pg_temp.datos(pg_temp.u('c5')), pg_temp.u('91')) = c;

  -- El médico de base: paciente del censo (liga su estancia; la edad, la del ingreso); sin sangre.
  perform pg_temp.como(pg_temp.u('d5'));
  c := pg_temp.urgencia(jsonb_build_object('estancia_id', pg_temp.k('censo')),
                        pg_temp.datos(pg_temp.u('c5'), '{"motivo": "otro", "motivo_texto": "Herida por proyectil"}'));
  perform pg_temp.guardar('u2', c);
  x := pg_temp.cx(c);
  u := pg_temp.fila(c);
  assert x.estancia_id = pg_temp.k('censo') and x.sangre_paquetes is null, x::text;
  assert u.motivo = 'otro' and u.motivo_texto = 'Herida por proyectil';
  assert u.guardia = pg_temp.guardia(pg_temp.u('a1'), u.entrada_en) and u.entrada_en <= now();
  assert u.folio_texto like 'UR-' || to_char(app.fecha_local(u.entrada_en, 'America/Mexico_City'), 'YYMMDD') || '-0_';
  -- Una urgencia abierta por paciente.
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', jsonb_build_object('estancia_id', pg_temp.k('censo')),
                                 pg_temp.datos(pg_temp.u('c5')))) like 'P0001:%urgencia sin cerrar%';

  -- El jefe: paciente nuevo con NSS y agregado (se crea en la unidad, completo).
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := pg_temp.urgencia('{"nombre": "Paciente Con NSS", "nss": "9500000029", "agregado": "2F1970OR"}',
                        pg_temp.datos(pg_temp.u('e1'), '{"motivo": "infeccion"}'));
  perform pg_temp.guardar('u3', c);
  p := pg_temp.pac(c);
  assert not p.provisional and p.nss = '9500000029' and p.agregado = '2F1970OR' and p.sexo = 'F'
         and p.unidad_id = pg_temp.u('a1'), p::text;

  -- Hora de pared de la unidad: ayer a las 05:10 en A cuenta en la guardia de antier.
  c := pg_temp.urgencia('{"nombre": "Paciente Pared Local"}',
                        pg_temp.datos(pg_temp.u('e1'), jsonb_build_object(
                          'entrada_local', to_char(d, 'YYYY-MM-DD') || 'T05:10')));
  assert (pg_temp.fila(c)).entrada_en = pg_temp.t('a1', d, 5 * 60 + 10) and (pg_temp.fila(c)).guardia = d - 1;
  assert (pg_temp.fila(c)).folio_texto = 'UR-' || to_char(d, 'YYMMDD') || '-02', (pg_temp.fila(c)).folio_texto;

  -- Lo que falta, en llano.
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), '{"motivo": null}'))) like '22023: Falta el motivo%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), '{"motivo": "otro"}'))) like '22023: Escribe cuál%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c6')))) like '22023: El cirujano%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), '{"procedimiento_cie9": null}'))) like '22023: Falta la cirugía%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), '{"sangre_paquetes": 2}'))) like '22023: Falta el tipo de sangre%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), jsonb_build_object('entrada_en', now() + interval '1 hour'))))
         like '22023: La hora de entrada no puede%';
  -- La hora de pared de la unidad (como la escribe la pantalla) es la misma que el instante.
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba"}',
                                 pg_temp.datos(pg_temp.u('c5'), jsonb_build_object(
                                   'entrada_local', to_char(pg_temp.hoy('a1') - 4, 'YYYY-MM-DD') || 'T03:40'))))
         like '22023: La hora de entrada es de hace más de 3 días%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Ab"}',
                                 pg_temp.datos(pg_temp.u('c5')))) like '22023: Falta el nombre%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Prueba", "agregado": "1M1990OR"}',
                                 pg_temp.datos(pg_temp.u('c5')))) like '22023: El agregado requiere NSS%';
  -- Nadie escribe directo.
  assert pg_temp.error_de(format($q$update public.cirugia_urgencias set motivo = 'otro' where cirugia_id = %L$q$,
                                 pg_temp.k('u1'))) like '42501:%';
end $$;
reset role;
-- La fila no cambia de guardia ni de folio (ni siquiera el dueño).
do $$
begin
  assert pg_temp.error_de(format($q$update public.cirugia_urgencias set guardia = guardia + 1 where cirugia_id = %L$q$,
                                 pg_temp.k('u1'))) like 'P0001:%';
end $$;

-- ── 3. Lista de la guardia ───────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  l jsonb;
  f jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  l := app.urgencias_de_la_guardia();
  assert (l ->> 'guardia')::date = pg_temp.guardia(pg_temp.u('a1'), now()), l::text;
  -- La de ayer a las 03:40 es de una guardia anterior y sigue sin cerrar.
  assert not exists (select from jsonb_array_elements(l -> 'urgencias') x where (x ->> 'cirugia_id')::uuid = pg_temp.k('u1'));
  assert exists (select from jsonb_array_elements(l -> 'sin_cerrar') x where (x ->> 'cirugia_id')::uuid = pg_temp.k('u1'));
  -- Las de ahora, en la guardia en curso.
  assert (select count(*) from jsonb_array_elements(l -> 'urgencias') x
           where (x ->> 'cirugia_id')::uuid in (pg_temp.k('u2'), pg_temp.k('u3'))) = 2, l::text;
  select x into f from jsonb_array_elements(l -> 'urgencias') x where (x ->> 'cirugia_id')::uuid = pg_temp.k('u2');
  assert f -> 'paciente' ->> 'nombre' = 'Paciente Censo Urgencia' and f -> 'paciente' ->> 'cama' is null
         and f ->> 'motivo_texto' = 'Herida por proyectil' and f -> 'cirujano' ->> 'matricula' = '95000005'
         and f -> 'solicito' ->> 'nombre' = 'Base Cinco', f::text;
  -- El formulario: censo con su tipo de sangre y la urgencia abierta marcada; cirujanos sin residentes.
  l := app.urgencia_formulario();
  assert (l -> 'yo' ->> 'id')::uuid = pg_temp.u('c6') and (l ->> 'puede')::boolean;
  assert exists (select from jsonb_array_elements(l -> 'censo') x
                  where (x ->> 'estancia_id')::uuid = pg_temp.k('censo') and x ->> 'tipo_sangre' = 'O-'
                    and (x ->> 'urgencia_abierta')::boolean), l::text;
  assert not exists (select from jsonb_array_elements(l -> 'cirujanos') x where x ->> 'tipo' = 'residente');
  assert jsonb_array_length(l -> 'cirujanos') = 2;
  -- Lectura directa: lo del servicio.
  assert (select count(*) from public.cirugia_urgencias) = 4;
end $$;

-- ── 4. Paquete ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  a jsonb;
  b jsonb;
  s jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  a := app.fn_paquete_urgencia(pg_temp.k('u1'));
  b := app.fn_paquete_urgencia(pg_temp.k('u1'));
  s := app.fn_paquete_urgencia(pg_temp.k('u2'));
  assert (a ->> 'hojas')::integer = 3 and (s ->> 'hojas')::integer = 2, 'con sangre 3 hojas; sin sangre, 2';
  assert a ->> 'token' ~ '^[0-9a-f]{64}$' and a ->> 'token' = b ->> 'token', '0966: el mismo QR en cada impresión';
  assert a ->> 'folio' = (pg_temp.fila(pg_temp.k('u1'))).folio_texto and a -> 'sangre' ->> 'tipo' = 'O+'
         and a -> 'material' ->> 'nombre' = 'Fijador externo' and (a -> 'paciente' ->> 'provisional')::boolean
         and a ->> 'guardia_texto' like 'Guardia del %', a::text;
  perform pg_temp.guardar('tok', null, a ->> 'token');
  -- Quien no es del servicio no lo imprime (el kiosko no tiene nombre).
  perform pg_temp.como(pg_temp.u('d9'));
  assert pg_temp.error_de(format('select app.fn_paquete_urgencia(%L)', pg_temp.k('u1'))) like '42501:%';
end $$;
reset role;
do $$
declare
  t privado.tokens_recurso;
begin
  -- 0966: el QR es el de la cirugía; ya no se crea un token por impresión.
  assert (select c.codigo_qr from public.cirugias c where c.id = pg_temp.k('u1')) = pg_temp.kt('tok');
  assert (select count(*) from privado.tokens_recurso where recurso_id = pg_temp.k('u1')) = 0;
  assert (select array_agg(accion::text order by id) from auditoria.lecturas
           where objeto_tipo = 'paquete_urgencia' and objeto_id = pg_temp.k('u1')) = array['exportar', 'reimprimir'];
  -- Cerrada (lo hará Q3B): el paquete sale sin token.
  update public.cirugias set estado = 'realizada', cerrada_en = now() where id = pg_temp.k('u2');
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert app.fn_paquete_urgencia(pg_temp.k('u2')) -> 'token' = 'null'::jsonb;
  assert not exists (select from jsonb_array_elements(app.urgencias_de_la_guardia() -> 'sin_cerrar') x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('u2'));
end $$;

-- ── 5. E3: paso de la consulta externa al censo ──────────────────────────────────────────────────
-- A: su jefe estrena el quirófano con una sala fija; el médico manda dos solicitudes; el jefe
-- programa la primera dentro de 10 días y la segunda dentro de 12.
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('ext1', pg_temp.cirugia_de(pg_temp.externa('a1', '9500000037', 'Paciente Externa Opera')));
  perform pg_temp.guardar('ext2', pg_temp.cirugia_de(pg_temp.externa('a1', '9500000045', 'Paciente Externa Operado')));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(pg_temp.k('ext1'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 10, 480), 120);
  perform pg_temp.guardar('prog1', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(pg_temp.k('ext2'), null, pg_temp.k('s1'), pg_temp.t('a1', pg_temp.hoy('a1') + 12, 480), 90);
end $$;
reset role;
-- La segunda ya se operó (el cierre es de Q3B; aquí, directo): realizada y sin puntero.
update public.cirugias set estado = 'realizada', cerrada_en = now() - interval '2 hours',
                           entrada_quirofano = now() - interval '5 hours', salida_quirofano = now() - interval '3 hours',
                           programacion_actual_id = null
 where id = pg_temp.k('ext2');

set local role authenticated;
do $$
declare
  l jsonb;
  r jsonb;
  e public.estancias;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- Antes del ingreso: lo que Piso verá al teclear NSS y agregado.
  l := app.cirugias_ligables('9500000037', '1M1985OR');
  assert jsonb_array_length(l) = 1 and (l -> 0 ->> 'cirugia_id')::uuid = pg_temp.k('ext1')
         and l -> 0 ->> 'para' = 'operarse' and (l -> 0 -> 'programada' ->> 'fecha')::date = pg_temp.hoy('a1') + 10
         and l -> 0 -> 'programada' ->> 'texto' like '%turno matutino, primera hora', l::text;
  l := app.cirugias_ligables('9500000045', null);
  assert jsonb_array_length(l) = 1 and l -> 0 ->> 'para' = 'posoperado', l::text;
  assert app.cirugias_ligables('123', null) = '[]'::jsonb, 'NSS inválido: nada';
  assert app.cirugias_ligables('9500000037', '1M1999OR') = '[]'::jsonb, 'otro agregado: nada';

  -- Caso 2: se interna para operarse. Piso ingresa «De la consulta externa» y liga.
  perform pg_temp.guardar('e1', pg_temp.ingresar('Paciente Externa Opera', '9500000037', '1M1985OR', 'consulta_externa'));
  assert (pg_temp.est(pg_temp.k('e1'))).estado = 'recien_ingresado';
  r := app.fn_ligar_cirugia(pg_temp.k('e1'), pg_temp.k('ext1'));
  e := pg_temp.est(pg_temp.k('e1'));
  assert e.estado = 'programado' and not e.estado_manual, e::text;
  assert r ->> 'estado_paciente' = 'programado' and (r -> 'programada' ->> 'fecha')::date = pg_temp.hoy('a1') + 10, r::text;
  assert (app.cirugia_programada_de(pg_temp.k('e1')) ->> 'fecha')::date = pg_temp.hoy('a1') + 10;
  assert (select fecha_cirugia from public.cirugia_preparacion where cirugia_id = pg_temp.k('ext1')) = pg_temp.hoy('a1') + 10;
  assert (pg_temp.cx(pg_temp.k('ext1'))).estancia_id = pg_temp.k('e1');
  -- Ya ligada: no se ofrece más; ligar otra vez es «ya está».
  assert app.cirugias_ligables('9500000037', '1M1985OR') = '[]'::jsonb;
  assert (app.fn_ligar_cirugia(pg_temp.k('e1'), pg_temp.k('ext1')) ->> 'repetido')::boolean;

  -- Caso 1: posoperado. Ingresa «De la consulta externa» (con protocolo de fábrica) y liga la realizada.
  perform pg_temp.guardar('e2', pg_temp.ingresar('Paciente Externa Operado', '9500000045', '1M1985OR', 'consulta_externa'));
  -- La cirugía de otro paciente no se liga.
  assert pg_temp.error_de(format('select app.fn_ligar_cirugia(%L, %L)', pg_temp.k('e2'), pg_temp.k('u3'))) like '22023:%';
  r := app.fn_ligar_cirugia(pg_temp.k('e2'), pg_temp.k('ext2'));
  e := pg_temp.est(pg_temp.k('e2'));
  assert e.estado = 'en_evolucion' and e.estado_manual and e.estado_motivo = 'Vigilancia posquirúrgica', e::text;
  assert exists (select from public.pendientes p where p.estancia_id = pg_temp.k('e2') and p.tipo = 'rx_control'),
    'la Rx de control nace sola';
  -- Una urgencia (no ocupa sala) también se puede ligar al ingreso: nada que preparar, nada cambia.
  assert exists (select from jsonb_array_elements(app.cirugias_ligables('9500000029', '2F1970OR')) x
                  where (x ->> 'cirugia_id')::uuid = pg_temp.k('u3') and x ->> 'origen' = 'urgencia');
end $$;
reset role;

-- El ingreso posquirúrgico de Piso (su propio camino, 0440) queda como lo deja Piso.
do $$
declare
  c uuid;
begin
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (pg_temp.u('70'), pg_temp.u('a1'), pg_temp.u('b1'), '9500000052', '1M1980OR', 'Paciente Posquirurgico');
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, cerrada_en, diagnostico_texto)
  values (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('70'), 'externa', 'realizada', now(), 'Prueba');
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Posquirurgico',
    p_via_ingreso => 'posquirurgico', p_nss => '9500000052', p_agregado => '1M1980OR', p_diagnostico_texto => 'Prueba',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true, p_cirugia_id => pg_temp.u('71'));
  -- Piso lo deja «En evolución · Vigilancia posquirúrgica» (sin protocolo): el disparador no lo toca.
  assert (pg_temp.est((r ->> 'estancia_id')::uuid)).estado = 'en_evolucion'
         and (pg_temp.est((r ->> 'estancia_id')::uuid)).estado_motivo = 'Vigilancia posquirúrgica', r::text;
  assert (pg_temp.cx(pg_temp.u('71'))).estancia_id = (r ->> 'estancia_id')::uuid;
end $$;

-- ── 6. La vecina no ve ni toca nada de A ─────────────────────────────────────────────────────────
do $$
declare
  c uuid;
  l jsonb;
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert (select count(*) from public.cirugia_urgencias) = 0, 'lectura directa: nada de A';
  l := app.urgencias_de_la_guardia();
  assert l -> 'urgencias' = '[]'::jsonb and l -> 'sin_cerrar' = '[]'::jsonb, l::text;
  assert app.urgencia_formulario() -> 'censo' = '[]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_paquete_urgencia(%L)', pg_temp.k('u1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', jsonb_build_object('estancia_id', pg_temp.k('censo')),
                                 pg_temp.datos(pg_temp.u('e2')))) like 'P0002:%';
  -- El cirujano de A no existe para B.
  assert pg_temp.error_de(format('select pg_temp.urgencia(%L, %L)', '{"nombre": "Paciente Vecino"}',
                                 pg_temp.datos(pg_temp.u('c5')))) like '22023: El cirujano%';
  -- Con el NSS y agregado de un paciente de A: se crea OTRO paciente en B.
  c := pg_temp.urgencia('{"nombre": "Paciente Vecino", "nss": "9500000029", "agregado": "2F1970OR"}',
                        pg_temp.datos(pg_temp.u('e2')));
  assert (pg_temp.pac(c)).unidad_id = pg_temp.u('a2') and (pg_temp.pac(c)).id <> (pg_temp.pac(pg_temp.k('u3'))).id;
  assert (pg_temp.fila(c)).guardia = pg_temp.guardia(pg_temp.u('a2'), (pg_temp.fila(c)).entrada_en);
  -- E3: ligables y ligar con lo de A, nada.
  assert app.cirugias_ligables('9500000045', '1M1985OR') = '[]'::jsonb;
  assert not exists (select from jsonb_array_elements(app.cirugias_ligables('9500000029', '2F1970OR')) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('u3'));
  assert pg_temp.error_de(format('select app.fn_ligar_cirugia(%L, %L)', pg_temp.k('e1'), pg_temp.k('ext1'))) like 'P0002:%';
  -- La lista de B: solo la suya.
  assert (select array_agg((x ->> 'cirugia_id')::uuid) from jsonb_array_elements(app.urgencias_de_la_guardia() -> 'urgencias') x)
         = array[c];
  -- Y A no ve la de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from public.cirugia_urgencias where cirugia_id = c);
  assert pg_temp.error_de(format('select app.fn_paquete_urgencia(%L)', c)) like 'P0002:%';
end $$;
reset role;

rollback;
