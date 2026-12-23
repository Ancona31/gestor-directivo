-- Pruebas de 1134–1135 (Quirófano: código y complemento; decisión de Ángel, 18-dic-2026). De cada
-- cirugía se guardan el CÓDIGO (CIE-10 del diagnóstico, CIE-9 de la operación) y el COMPLEMENTO del
-- médico; el nombre del catálogo NO se copia: sale por el código. Desde 1136 el complemento es
-- obligatorio al capturar (las pruebas de eso, en 1136): aquí, las cirugías «sin complemento» son
-- datos de antes (se capturan con complemento y se vacían como superusuario). Dos unidades: A
-- (Ortopedia A, la que se prueba) y B (Ortopedia B, la vecina, en otra zona horaria).
-- 0. Forma: disparador en las tres tablas; el complemento de las pendientes ya no es obligatorio;
--    la función nueva es pura y sin tablas.
-- 1. Solicitud de consulta externa: con complemento, tal cual; vacío o igual al catálogo (sin
--    acentos ni mayúsculas), rechazado (1136); código inválido o sin código, rechazado. Lo que se lee: código, complemento y nombre del
--    catálogo por separado; lo que se muestra, el complemento o, sin él, el nombre del catálogo.
-- 2. Urgencia: igual.
-- 3. Cierre (1135): «no fue la planeada» exige el código; el complemento vacío no se rellena.
-- 4. Colegiada: el formulario corto ya no rellena; pendientes y cirugías de otros servicios
--    guardan el complemento vacío.
-- 5. Datos existentes: el texto igual al nombre del catálogo de su código queda vacío; el distinto
--    se conserva (lo que hace la migración, fila por fila).
-- 6. La vecina no ve nada de A.
-- 7. Con 1133 (Piso pinta desde el catálogo): una cirugía SIN complemento se lee en Piso con el
--    nombre del catálogo, nunca vacía (auxiliares de Piso y el ingreso posquirúrgico, como Piso
--    las tenga). La tarjeta del paso de consulta externa a Piso (Quirófano, 1136) dice el nombre
--    OFICIAL CIE-9, nunca el de la lista del servicio. La vecina no lee el nombre de la lista de A.
-- Sin depender de la hora: lo «de hoy» es el hoy de cada unidad y lo demás es relativo a now().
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001131' || n)::uuid $$;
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
create temp table hoyes (unidad text primary key, hoy date);
create or replace function pg_temp.hoy(unidad text) returns date
language sql as $$ select h.hoy from hoyes h where h.unidad = $1 $$;
create temp table ids (k text primary key, id uuid);
-- Nombres del catálogo de los códigos que se usan.
create or replace function pg_temp.cat10(c text) returns text
language sql stable security definer as $$ select descripcion from public.cat_diagnosticos where cie10 = c $$;
create or replace function pg_temp.cat9(c text) returns text
language sql stable security definer as $$ select descripcion from public.cat_cie9 where codigo = c $$;
-- Una cirugía «de antes», sin complemento (desde 1136 no se puede capturar así).
create or replace function pg_temp.vaciar(cirugia uuid) returns void
language sql security definer as $$
  update public.cirugias set diagnostico_texto = null, procedimiento_planeado_texto = null where id = cirugia
$$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
-- Una solicitud de consulta externa completa y vigente con el diagnóstico y la operación dados.
create or replace function pg_temp.externa(nss text, dx_texto text, op_texto text,
                                           dx text default 'S52.3', op text default '79.32',
                                           op_id uuid default null) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Código ' || nss, 'edad', 41),
    jsonb_build_object('diagnostico_cie10', dx, 'diagnostico_texto', dx_texto,
                       'procedimiento_cie9', op, 'procedimiento_texto', op_texto, 'procedimiento_id', op_id,
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy('a1') - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.urgencia(dx_texto text, op_texto text, op text default '78.17') returns uuid
language sql as $$
  select app.fn_solicitar_urgencia(
    '{"nombre": "Paciente Urgencia Código", "edad": "30", "sexo": "M"}'::jsonb,
    jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', dx_texto,
                       'procedimiento_cie9', op, 'procedimiento_texto', op_texto,
                       'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('c5'),
                       'entrada_en', now() - interval '1 hour'),
    gen_random_uuid())
$$;
create or replace function pg_temp.urgencia_json(cirugia uuid) returns jsonb
language sql security definer as $$
  select app.urgencia_json(u) from public.cirugia_urgencias u where u.cirugia_id = cirugia
$$;
create or replace function pg_temp.ligable(cirugia uuid) returns jsonb
language sql security definer as $$ select app.cirugia_ligable_json(c) from public.cirugias c where c.id = cirugia $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b3): jefe e3 (cuenta f3); médico de base c5 (equipo d5); residente c6
--         (equipo d6). B (a2): Ortopedia B (b2): jefe e2 (cuenta f2); médico de base c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1131', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1131', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into hoyes select x, app.hoy_de_la_unidad(pg_temp.u(x)) from unnest(array['a1', 'a2']) x;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b3'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f2', 'f3']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '89113105'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '89113108');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant select on hoyes to authenticated;
grant select, insert, update on ids to authenticated;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['public.cirugias', 'public.cirugias_otros_servicios', 'public.colegiada_pendientes'] loop
    assert exists (select from pg_trigger where tgname = 'complemento_aparte' and tgrelid = t::regclass
                                             and not tgisinternal and tgenabled = 'O'), t;
  end loop;
  -- La guarda de las canceladas de otros servicios quedó encendida tras la limpieza.
  assert (select tgenabled from pg_trigger where tgname = 'fija'
                                             and tgrelid = 'public.cirugias_otros_servicios'::regclass) = 'O';
  assert (select bool_and(not a.attnotnull) from pg_attribute a
           where a.attrelid = 'public.colegiada_pendientes'::regclass
             and a.attname in ('diagnostico_texto', 'procedimiento_texto'));
  -- Pura: el mismo texto, sin acentos, mayúsculas ni espacios de sobra, es el nombre (no un
  -- complemento). 1136: la comparación es la de Piso (complementoDeCodigoValido): los signos cuentan.
  assert app.complemento_limpio(' ESTENÓSIS  espinal ', array['Estenosis espinal']) is null;
  assert app.complemento_limpio('Estenosis espinal.', array['Estenosis espinal']) = 'Estenosis espinal.';
  assert app.complemento_limpio('  ', array['Estenosis espinal']) is null;
  assert app.complemento_limpio('Estenosis L4-L5 Schizas C', array['Estenosis espinal'])
         = 'Estenosis L4-L5 Schizas C';
  assert app.complemento_limpio('Algo', array[null]::text[]) = 'Algo';
  assert (select provolatile from pg_proc where oid = 'app.complemento_limpio(text, text[])'::regprocedure) = 'i';
  assert not has_function_privilege('anon', 'app.complemento_limpio(text, text[])', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.complemento_aparte()', 'EXECUTE');
end $$;

-- ── 1. Solicitud de consulta externa ──────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  s uuid;
  c public.cirugias;
begin
  -- Sin complemento (dato de antes): código, y el texto VACÍO.
  s := pg_temp.externa('4316207758', 'Fractura de radio provisional', 'RAFI provisional');
  insert into ids values ('sin', s);
  perform pg_temp.vaciar(pg_temp.cirugia_de(s));
  c := pg_temp.cx(pg_temp.cirugia_de(s));
  assert c.diagnostico_cie10 = 'S52.3' and c.diagnostico_texto is null, row(c.diagnostico_cie10, c.diagnostico_texto)::text;
  assert c.procedimiento_planeado_cie9 = '79.32' and c.procedimiento_planeado_texto is null,
         row(c.procedimiento_planeado_cie9, c.procedimiento_planeado_texto)::text;
  -- Con complemento: tal cual.
  s := pg_temp.externa('4316207766', 'Fractura de radio distal derecho, AO 23-C2', 'RAFI de radio con placa volar');
  insert into ids values ('con', s);
  c := pg_temp.cx(pg_temp.cirugia_de(s));
  assert c.diagnostico_texto = 'Fractura de radio distal derecho, AO 23-C2', c.diagnostico_texto;
  assert c.procedimiento_planeado_texto = 'RAFI de radio con placa volar', c.procedimiento_planeado_texto;
  -- Lo mismo que el nombre del catálogo (con otras mayúsculas y sin acentos): no es complemento
  -- y, desde 1136, se rechaza (antes se guardaba vacío).
  assert pg_temp.error_de(format('select pg_temp.externa(%L, %L, %L)', '4316207774', upper(pg_temp.cat10('S52.3')),
                                 'RAFI de radio')) like '22023:%complemento del diagnóstico%';
  assert pg_temp.error_de(format('select pg_temp.externa(%L, %L, %L)', '4316207774', 'Fx de radio',
                                 translate(pg_temp.cat9('79.32'), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')))
         like '22023:%complemento de la operación%';
  -- Código obligatorio: inválido o ausente, rechazado.
  assert pg_temp.error_de(format('select pg_temp.externa(%L, %L, %L, %L, %L)', '4316207782', '', 'RAFI', 'S52.3', '79.9Z'))
         like '22023:%';
  assert pg_temp.error_de(format('select pg_temp.externa(%L, %L, %L, %L, %L)', '4316207782', 'Fx', '', 'ZZZ.9', '79.32'))
         like '22023:%';
  assert pg_temp.error_de(format('select pg_temp.externa(%L, %L, %L, %L, %L)', '4316207782', 'Fx', 'RAFI', 'S52.3', ''))
         like '22023:%';
end $$;

-- Lo que se lee: mis solicitudes y la cola muestran el complemento o, sin él, el nombre del
-- catálogo (nunca vacío); el concentrado da los tres datos por separado.
do $$
declare r record;
begin
  select * into r from app.mis_solicitudes() m where m.solicitud_id = (select id from ids where k = 'sin');
  assert r.diagnostico = pg_temp.cat10('S52.3') and r.procedimiento = pg_temp.cat9('79.32'),
         row(r.diagnostico, r.procedimiento)::text;
  select * into r from app.mis_solicitudes() m where m.solicitud_id = (select id from ids where k = 'con');
  assert r.procedimiento = 'RAFI de radio con placa volar', r.procedimiento;
end $$;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
declare r record;
begin
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 'sin');
  assert r.diagnostico = pg_temp.cat10('S52.3') and r.diagnostico_cie10 = 'S52.3', row(r.diagnostico)::text;
  assert r.procedimiento = pg_temp.cat9('79.32') and r.procedimiento_cie9 = '79.32', row(r.procedimiento)::text;
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 'con');
  assert r.procedimiento = 'RAFI de radio con placa volar' and r.procedimiento_cie9 = '79.32';

  select * into r from app.solicitudes_del_servicio() x where x.solicitud_id = (select id from ids where k = 'sin');
  assert r.diagnostico_cie10 = 'S52.3' and r.diagnostico = '' and r.diagnostico_catalogo = pg_temp.cat10('S52.3'),
         row(r.diagnostico_cie10, r.diagnostico, r.diagnostico_catalogo)::text;
  assert r.procedimiento_cie9 = '79.32' and r.procedimiento = '' and r.procedimiento_catalogo = pg_temp.cat9('79.32');
  select * into r from app.solicitudes_del_servicio() x where x.solicitud_id = (select id from ids where k = 'con');
  assert r.diagnostico = 'Fractura de radio distal derecho, AO 23-C2' and r.diagnostico_catalogo = pg_temp.cat10('S52.3');
  assert r.procedimiento = 'RAFI de radio con placa volar' and r.procedimiento_catalogo = pg_temp.cat9('79.32');
end $$;

-- El paso a Piso conserva su contrato: «texto» es lo que se muestra; aparte, complemento y catálogo.
reset role;
do $$
declare j jsonb;
begin
  j := pg_temp.ligable(pg_temp.cirugia_de((select id from ids where k = 'sin')));
  assert j -> 'diagnostico' ->> 'texto' = pg_temp.cat10('S52.3') and j -> 'diagnostico' -> 'complemento' = 'null'
         and j -> 'diagnostico' ->> 'catalogo' = pg_temp.cat10('S52.3'), j::text;
  assert j -> 'procedimiento' ->> 'cie9' = '79.32' and j -> 'procedimiento' ->> 'texto' = pg_temp.cat9('79.32')
         and j -> 'procedimiento' -> 'complemento' = 'null', j::text;
  j := pg_temp.ligable(pg_temp.cirugia_de((select id from ids where k = 'con')));
  assert j -> 'procedimiento' ->> 'texto' = 'RAFI de radio con placa volar'
         and j -> 'procedimiento' ->> 'complemento' = 'RAFI de radio con placa volar'
         and j -> 'procedimiento' ->> 'catalogo' = pg_temp.cat9('79.32'), j::text;
end $$;

-- ── 2. Urgencia ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d6'));
do $$
declare
  c uuid;
  x public.cirugias;
begin
  c := pg_temp.urgencia('Expuesta provisional', 'Lavado provisional');
  insert into ids values ('urg_sin', c);
  perform pg_temp.vaciar(c);
  x := pg_temp.cx(c);
  assert x.diagnostico_cie10 = 'S82.2' and x.diagnostico_texto is null, row(x.diagnostico_texto)::text;
  assert x.procedimiento_planeado_cie9 = '78.17' and x.procedimiento_planeado_texto is null,
         row(x.procedimiento_planeado_texto)::text;
  c := pg_temp.urgencia('Expuesta Gustilo IIIA', 'Lavado y fijación externa de tibia');
  insert into ids values ('urg_con', c);
  x := pg_temp.cx(c);
  assert x.diagnostico_texto = 'Expuesta Gustilo IIIA' and x.procedimiento_planeado_texto = 'Lavado y fijación externa de tibia';
  assert pg_temp.error_de('select pg_temp.urgencia('''', '''', ''79.9Z'')') like '22023:%';
end $$;
reset role;
do $$
declare j jsonb;
begin
  j := pg_temp.urgencia_json((select id from ids where k = 'urg_sin'));
  assert j -> 'procedimiento' ->> 'texto' = pg_temp.cat9('78.17') and j -> 'procedimiento' -> 'complemento' = 'null'
         and j -> 'procedimiento' ->> 'catalogo' = pg_temp.cat9('78.17'), j::text;
  assert j -> 'diagnostico' ->> 'texto' = pg_temp.cat10('S82.2'), j::text;
  j := pg_temp.urgencia_json((select id from ids where k = 'urg_con'));
  assert j -> 'procedimiento' ->> 'texto' = 'Lavado y fijación externa de tibia'
         and j -> 'procedimiento' ->> 'complemento' = 'Lavado y fijación externa de tibia', j::text;
end $$;

-- ── 3. Cierre (1135) ───────────────────────────────────────────────────────────────────────────
-- La regla del cuerpo: «no fue la planeada» exige el código y ya no rellena el complemento.
do $$
declare d text := pg_get_functiondef('app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)'::regprocedure);
begin
  assert d like '%if v_cie9 is null then%Falta buscar la cirugía que se hizo%', 'el código es obligatorio';
  assert d not like '%v_texto := coalesce(v_texto, (select x.descripcion from public.cat_cie9%', 'no rellena';
end $$;
-- Lo realizado guardado con el nombre del catálogo de su código (como lo dejaba el cierre) queda
-- vacío; un complemento propio, no.
do $$
declare x public.cirugias;
begin
  update public.cirugias
     set procedimiento_realizado_cie9 = '79.35', procedimiento_realizado_texto = lower(pg_temp.cat9('79.35'))
   where id = (select id from ids where k = 'urg_sin');
  x := pg_temp.cx((select id from ids where k = 'urg_sin'));
  assert x.procedimiento_realizado_cie9 = '79.35' and x.procedimiento_realizado_texto is null,
         row(x.procedimiento_realizado_texto)::text;
  update public.cirugias set procedimiento_realizado_texto = 'Clavo centromedular bloqueado'
   where id = (select id from ids where k = 'urg_sin');
  assert (pg_temp.cx((select id from ids where k = 'urg_sin'))).procedimiento_realizado_texto = 'Clavo centromedular bloqueado';
  -- Cambiar el código no deja el nombre de otro código: si el texto era el nombre del NUEVO, se vacía.
  update public.cirugias set procedimiento_realizado_cie9 = '79.36',
                             procedimiento_realizado_texto = pg_temp.cat9('79.36')
   where id = (select id from ids where k = 'urg_sin');
  assert (pg_temp.cx((select id from ids where k = 'urg_sin'))).procedimiento_realizado_texto is null;
end $$;

-- ── 4. Colegiada ───────────────────────────────────────────────────────────────────────────────
do $$
declare j jsonb;
begin
  -- El formulario corto (lo que validan la carga del tablero y las pendientes) ya no rellena.
  j := app.colegiada_cirugia_corta(jsonb_build_object(
         'paciente', 'Paciente Corto Código', 'nss', '9800011310', 'agregado', '1F1980OR',
         'diagnostico_cie10', 'N20.0', 'procedimiento_cie9', '55.04',
         'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', 90));
  assert j ? 'diagnostico' and j -> 'diagnostico' = 'null' and j -> 'procedimiento' = 'null', j::text;
  assert j ->> 'diagnostico_cie10' = 'N20.0' and j ->> 'procedimiento_cie9' = '55.04', j::text;
  j := app.colegiada_cirugia_corta(jsonb_build_object(
         'paciente', 'Paciente Corto Código', 'nss', '9800011310', 'agregado', '1F1980OR',
         'diagnostico_cie10', 'N20.0', 'diagnostico', 'Lito coraliforme izquierdo',
         'procedimiento_cie9', '55.04', 'procedimiento', 'NLPC izquierda',
         'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', 90));
  assert j ->> 'diagnostico' = 'Lito coraliforme izquierdo' and j ->> 'procedimiento' = 'NLPC izquierda', j::text;
  -- Código inválido: rechazado.
  assert pg_temp.error_de(format('select app.colegiada_cirugia_corta(%L)', jsonb_build_object(
           'paciente', 'Paciente Corto Código', 'nss', '9800011310', 'agregado', '1F1980OR',
           'diagnostico_cie10', 'N20.0', 'procedimiento_cie9', '79.9Z',
           'cirujano', 'Dr. Prueba Urólogo', 'duracion_min', 90))) like '22023:%';
end $$;

-- Pendientes y cirugías de otros servicios: complemento vacío (null), o el del médico, nunca el
-- nombre del catálogo.
insert into public.servicios_hospital (id, unidad_id, servicio_id, nombre, abreviatura, color, opera)
values (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b3'), 'Urología 1131', 'UQX', 3, true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
values (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b3'), 'colegiada_medico', 'Urología Uno 1131');
do $$
declare p public.colegiada_pendientes;
begin
  insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por,
                                           paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                           procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min)
  values (pg_temp.u('b7'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('e5'), pg_temp.u('ca'),
          'Paciente Pendiente Uno', '9800011311', '1F1980OR', 45, 'N20.0', null, '55.04', null, 'Dr. Prueba', 60),
         (pg_temp.u('b8'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('e5'), pg_temp.u('ca'),
          'Paciente Pendiente Dos', '9800011312', '1F1980OR', 45, 'N20.0', pg_temp.cat10('N20.0'), '55.04',
          'NLPC derecha', 'Dr. Prueba', 60);
  select * into p from public.colegiada_pendientes where id = pg_temp.u('b7');
  assert p.diagnostico_texto is null and p.procedimiento_texto is null;
  select * into p from public.colegiada_pendientes where id = pg_temp.u('b8');
  assert p.diagnostico_texto is null and p.procedimiento_texto = 'NLPC derecha',
         row(p.diagnostico_texto, p.procedimiento_texto)::text;
  -- Lo que lee la pantalla: el complemento (vacío) y el nombre del catálogo aparte.
  assert app.colegiada_pendiente_json(p) ->> 'diagnostico_catalogo' = pg_temp.cat10('N20.0');
  assert app.colegiada_pendiente_json(p) -> 'diagnostico' = 'null';
  assert app.colegiada_pendiente_json(p) ->> 'procedimiento' = 'NLPC derecha';
end $$;

-- ── 5. Datos existentes: la limpieza de la migración ───────────────────────────────────────────
-- Filas «de antes» (sin la regla): el nombre del catálogo copiado y un complemento propio.
alter table public.cirugias disable trigger complemento_aparte;
update public.cirugias
   set diagnostico_texto = pg_temp.cat10('S52.3'), procedimiento_planeado_texto = upper(pg_temp.cat9('79.32'))
 where id = pg_temp.cirugia_de((select id from ids where k = 'sin'));
alter table public.cirugias enable trigger complemento_aparte;
do $$
declare x public.cirugias;
begin
  x := pg_temp.cx(pg_temp.cirugia_de((select id from ids where k = 'sin')));
  assert x.diagnostico_texto = pg_temp.cat10('S52.3'), 'la fila vieja trae el nombre copiado';
  -- Lo mismo que hace 1134 (el disparador limpia fila por fila).
  update public.cirugias c set diagnostico_texto = c.diagnostico_texto
   where c.id in (pg_temp.cirugia_de((select id from ids where k = 'sin')),
                  pg_temp.cirugia_de((select id from ids where k = 'con')));
  x := pg_temp.cx(pg_temp.cirugia_de((select id from ids where k = 'sin')));
  assert x.diagnostico_texto is null and x.procedimiento_planeado_texto is null,
         row(x.diagnostico_texto, x.procedimiento_planeado_texto)::text;
  -- Distinto del catálogo: se conserva como complemento.
  x := pg_temp.cx(pg_temp.cirugia_de((select id from ids where k = 'con')));
  assert x.diagnostico_texto = 'Fractura de radio distal derecho, AO 23-C2'
         and x.procedimiento_planeado_texto = 'RAFI de radio con placa volar';
end $$;

-- ── 6. La vecina no ve nada de A ───────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'));
do $$
begin
  assert not exists (select from app.solicitudes_del_servicio() x
                      where x.solicitud_id in (select id from ids where k in ('sin', 'con')));
  assert not exists (select from app.cola_externa() c
                      where c.solicitud_id in (select id from ids where k in ('sin', 'con')));
  assert not exists (select from public.cirugias where id in (select id from ids));
  assert not exists (select from public.cirugias
                      where id in (select pg_temp.cirugia_de(id) from ids where k in ('sin', 'con')));
end $$;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert not exists (select from app.mis_solicitudes() m
                      where m.solicitud_id in (select id from ids where k in ('sin', 'con')));
  -- Lo suyo, igual: código y complemento.
  perform pg_temp.externa('4316207790', 'Fractura vecina', 'RAFI vecina');
  assert (select count(*) from app.mis_solicitudes() m where m.procedimiento = 'RAFI vecina') = 1;
end $$;
reset role;

-- ── 7. Lo que lee Piso (1133) de una cirugía sin complemento ──────────────────────────────────
-- Un procedimiento del catálogo propio de A con el código 79.32 (su nombre no es el del CIE-9).
insert into public.cat_procedimientos (id, unidad_id, servicio_id, nombre, cie9mc, region_anatomica, complejidad)
values (pg_temp.u('ee'), pg_temp.u('a1'), pg_temp.u('b3'), 'RAFI de radio distal ficticia 1134', '79.32',
        'antebrazo', 'mayor');
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare s uuid;
begin
  -- Sin complemento, con el procedimiento del catálogo del servicio.
  s := pg_temp.externa('4316207808', 'Fractura provisional', 'RAFI provisional', 'S52.3', '79.32', pg_temp.u('ee'));
  insert into ids values ('piso', s);
  perform pg_temp.vaciar(pg_temp.cirugia_de(s));
end $$;
reset role;
do $$
declare x public.cirugias := pg_temp.cx(pg_temp.cirugia_de((select id from ids where k = 'piso')));
begin
  assert x.procedimiento_planeado_id = pg_temp.u('ee') and x.procedimiento_planeado_texto is null
         and x.diagnostico_texto is null, row(x.procedimiento_planeado_id, x.procedimiento_planeado_texto)::text;
  -- Pasa por el quirófano y queda realizada sin internamiento (lo que elige el ingreso de Piso).
  alter table public.cirugias disable trigger user;
  update public.cirugias set estado = 'realizada', entrada_quirofano = now() - interval '3 hours',
                             salida_quirofano = now() - interval '2 hours', cerrada_en = now() - interval '2 hours'
   where id = x.id;
  alter table public.cirugias enable trigger user;
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  x public.cirugias := pg_temp.cx(pg_temp.cirugia_de((select id from ids where k = 'piso')));
  ing jsonb;
  f jsonb;
  j jsonb;
begin
  -- Las auxiliares de Piso: desde 1137, el nombre oficial del código (nunca el de la lista), no vacío.
  assert app.procedimiento_de_cirugia(x.procedimiento_planeado_texto, x.procedimiento_planeado_id,
                                      x.procedimiento_planeado_cie9) = pg_temp.cat9('79.32');
  assert app.procedimiento_de_cirugia(x.procedimiento_planeado_texto, null, x.procedimiento_planeado_cie9)
         = pg_temp.cat9('79.32');
  assert app.diagnostico_de_cirugia(x.diagnostico_texto, x.diagnostico_cie10) = pg_temp.cat10('S52.3');
  -- El ingreso posquirúrgico de Piso: el nombre oficial del código (1137); diagnóstico con su descripción
  -- y el complemento vacío (el embudo lo pregunta).
  ing := app.datos_para_ingreso();
  select c into f from jsonb_array_elements(ing -> 'cirugias') c where c ->> 'id' = x.id::text;
  assert f is not null, ing::text;
  assert f ->> 'procedimiento' = pg_temp.cat9('79.32') and f ->> 'procedimiento_cie9' = '79.32', f::text;
  assert f #>> '{diagnostico,descripcion}' = pg_temp.cat10('S52.3') and f #> '{diagnostico,texto}' = 'null', f::text;
  -- La tarjeta del paso a Piso (1136): el nombre oficial CIE-9, nunca el de la lista del servicio.
  j := pg_temp.ligable(x.id);
  assert j #>> '{procedimiento,texto}' = pg_temp.cat9('79.32')
         and j #>> '{procedimiento,catalogo}' = pg_temp.cat9('79.32')
         and j #> '{procedimiento,complemento}' = 'null', j::text;
  assert j::text not like '%ficticia 1134%', j::text;
  assert j #>> '{diagnostico,texto}' = f #>> '{diagnostico,descripcion}', j::text;
end $$;
-- La vecina: ni la cirugía en su ingreso ni el nombre del catálogo de A.
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert app.datos_para_ingreso()::text not like '%ficticia 1134%';
  assert app.procedimiento_de_cirugia(null, pg_temp.u('ee'), '79.32') = pg_temp.cat9('79.32');
end $$;
reset role;

rollback;
