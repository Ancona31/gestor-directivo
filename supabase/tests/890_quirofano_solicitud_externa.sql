-- Pruebas de 0890 (Quirófano, solicitud de consulta externa). Dos unidades: A (Ortopedia A y
-- Cirugía A, otro servicio de la misma unidad) y B (Ortopedia B), la vecina.
-- 0. Forma: RLS forzada, solo lectura para la app, auditada; lo interno sin grant; ninguna firma
--    recibe unidad ni servicio.
-- 1. Vigencias: de fábrica 6/3/3 y 20; solo jefe y suplente las cambian (rango y versión); la
--    vecina conserva las suyas.
-- 2. Enviar: médico de base y jefe sí; residente, kiosko, proveedor y otro servicio no (42501).
--    Lo que falta o venció del protocolo, en llano y junto; NSS y agregado obligatorios; la misma
--    clave no duplica; el mismo paciente no entra dos veces; el NSS + agregado de la vecina no se
--    encuentra (se crea otro paciente en la unidad propia); vigencias propias de cada servicio.
-- 3. Cola externa: espera en días hábiles de la unidad, prolongada > 100 días, el punto que vence
--    primero, orden sugerido (RT y prolongadas → EG → sin); cada servicio la suya.
-- 4. Mis solicitudes: cada quien las suyas.
-- 5. Archivos: quien la mandó o la jefatura; tipo, cuota por punto; la vecina ni los ve ni reserva.
-- 6. Lo declarado no cambia; nadie escribe directo.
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
create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000890' || n)::uuid $$;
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
-- Hoy de la unidad A y B (las pruebas no dependen de la hora: todo es relativo a «hoy»).
-- llano: cuándo vence una VPA de hace 3 meses (hoy, o antes si el mes no tiene ese día).
create temp table hoyes (unidad text primary key, hoy date, llano text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql as $$ select h.hoy from hoyes h where h.unidad = $1 $$;
-- Una solicitud completa y vigente, con lo que se quiera cambiar encima.
create or replace function pg_temp.paciente(nss text, agregado text, nombre text default 'Paciente Prueba Externa')
returns jsonb language sql as $$
  select jsonb_build_object('nss', nss, 'agregado', agregado, 'nombre', nombre, 'edad', 41, 'telefono', '9990000001')
$$;
create or replace function pg_temp.cirugia(cambios jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                            'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                            'lado', 'derecho', 'prioritaria', true, 'ruta', 'ambulatoria') || cambios
$$;
create or replace function pg_temp.protocolo(hoy date, cambios jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object(
           'laboratorios', jsonb_build_object('ok', true, 'fecha', hoy - 20),
           'vpo', jsonb_build_object('ok', true, 'fecha', hoy - 30),
           'vpa', jsonb_build_object('ok', true, 'fecha', hoy - 10)) || cambios
$$;
-- Vencimiento esperado: fecha + meses, el último día del mes si no existe (como sumarMeses).
create or replace function pg_temp.vence(f date, meses integer) returns date
language sql as $$ select (f + make_interval(months => meses))::date $$;
create or replace function pg_temp.sin_incapacidad() returns jsonb
language sql as $$ select '{"tiene": false}'::jsonb $$;
create or replace function pg_temp.sin_material() returns jsonb
language sql as $$ select '{"requiere": false}'::jsonb $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b3): jefe e3 (cuenta f3); suplente c4 (cuenta f4); médicos de base c5
--         (equipo d5) y c7 (equipo d7); residente c6 (equipo d6); proveedor cb (equipo db);
--         kiosko (d9). Cirugía A (b1): médica de base ca (equipo da).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2); médico de base c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into hoyes select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.fecha_en_llano(app.vence_protocolo((app.hoy_de_la_unidad(pg_temp.u(x)) - interval '3 months')::date, 3))
  from unnest(array['a1', 'a2']) x;
grant select on hoyes to authenticated;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f2', 'f3', 'f4']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd7', 'd8', 'd9', 'da', 'db']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Siete', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho Vecino', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cirugía', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b3'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), '89000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '89000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '89000007'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '89000008'),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), '89000010');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c4'), pg_temp.hoy('a1') - 2, pg_temp.hoy('a1') + 2);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d7'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c7'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b3'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-890', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');

-- Lo que se anota entre cambios de sesión.
create temp table anotado (k text primary key, v text);
create temp table ids (k text primary key, id uuid);
grant select, insert, update on anotado, ids to authenticated;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.solicitudes_externa'::regclass);
  assert has_table_privilege('authenticated', 'public.solicitudes_externa', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.solicitudes_externa', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.solicitudes_externa', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.solicitudes_externa', 'DELETE');
  assert not has_table_privilege('anon', 'public.solicitudes_externa', 'SELECT');
  assert not has_table_privilege('service_role', 'public.solicitudes_externa', 'SELECT');
  assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = 'public.solicitudes_externa'::regclass)
      or exists (select from pg_trigger where tgrelid = 'public.solicitudes_externa'::regclass
                  and tgfoid = 'auditoria.registrar'::regproc);
  foreach f in array array['app.vigencias_externa()',
                           'app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer, jsonb, uuid)',
                           'app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid)',
                           'app.fn_reservar_archivo_externa(uuid, text, text, bigint)',
                           'app.archivos_de_solicitud_externa(uuid)', 'app.cola_externa()',
                           'app.mis_solicitudes()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.config_externa(uuid)', 'app.externa_solicitante(uuid)',
                           'app.vence_protocolo(date, integer)', 'app.dias_de_incapacidad(date, date)',
                           'app.semaforo_espera(integer, integer)', 'app.estado_vigencia(date, date)',
                           'app.fecha_en_llano(date)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la app recibe unidad ni servicio (los uuid que reciben son de la solicitud).
  assert (select pronargs from pg_proc where oid = 'app.cola_externa()'::regprocedure) = 0;
  assert (select pronargs from pg_proc where oid = 'app.mis_solicitudes()'::regprocedure) = 0;
  -- Reglas puras, como el espejo en TS (vigencias.ts, incapacidad.ts, dias-habiles.ts).
  assert app.vence_protocolo('2026-08-31', 6) = '2027-02-28';
  assert app.vence_protocolo('2027-11-30', 3) = '2028-02-29';
  assert app.vence_protocolo('2026-12-11', 3) = '2027-03-11';
  assert app.estado_vigencia('2026-12-11', '2026-12-11') = 'vencida';
  assert app.estado_vigencia('2026-12-12', '2026-12-11') = 'por_vencer';
  assert app.estado_vigencia('2027-01-10', '2026-12-11') = 'por_vencer';
  assert app.estado_vigencia('2027-01-11', '2026-12-11') = 'vigente';
  assert app.dias_de_incapacidad('2026-12-11', '2026-12-11') = 0;
  assert app.dias_de_incapacidad('2026-12-12', '2026-12-11') = 0;
  assert app.semaforo_espera(11, 20) = 'verde' and app.semaforo_espera(12, 20) = 'naranja'
     and app.semaforo_espera(17, 20) = 'naranja' and app.semaforo_espera(18, 20) = 'rojo';
  assert app.fecha_en_llano('2026-12-06') = '6 de diciembre de 2026';
end $$;

-- ── 1. Vigencias ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare v jsonb := app.vigencias_externa();
begin
  assert (v ->> 'vpo')::int = 6 and (v ->> 'vpa')::int = 3 and (v ->> 'laboratorios')::int = 3
     and (v ->> 'espera')::int = 20 and (v ->> 'prolongada')::int = 100, v::text;
  assert not (v ->> 'puede_editar')::boolean;
  assert pg_temp.error_de('select app.fn_configurar_vigencias_externa(6, 3, 2, 20)') = '42501';
end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$ begin assert pg_temp.error_de('select app.fn_configurar_vigencias_externa(6, 3, 2, 20)') = '42501'; end $$;
select pg_temp.como(pg_temp.u('d9'));
do $$ begin assert pg_temp.error_de('select app.vigencias_externa()') = '42501'; end $$;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
declare v jsonb := app.vigencias_externa(); v2 jsonb;
begin
  assert (v ->> 'puede_editar')::boolean;
  assert pg_temp.error_de('select app.fn_configurar_vigencias_externa(13, 3, 2, 20)') = '22023';
  assert pg_temp.error_de('select app.fn_configurar_vigencias_externa(6, 0, 2, 20)') = '22023';
  assert pg_temp.error_de('select app.fn_configurar_vigencias_externa(6, 3, 2, 4)') = '22023';
  assert pg_temp.error_de(format('select app.fn_configurar_vigencias_externa(6, 3, 2, 20, %s)',
                                 (v ->> 'version')::int + 7)) = 'PT409';
  -- Laboratorios a 2 meses (para probar abajo que la vecina sigue con 3).
  v2 := app.fn_configurar_vigencias_externa(6, 3, 2, 20, (v ->> 'version')::int);
  assert (v2 ->> 'laboratorios')::int = 2, v2::text;
end $$;
-- El suplente también.
select pg_temp.cuenta(pg_temp.u('f4'));
do $$ begin assert (app.fn_configurar_vigencias_externa(6, 3, 2, 20) ->> 'laboratorios')::int = 2; end $$;
-- La vecina conserva las de fábrica.
select pg_temp.cuenta(pg_temp.u('f2'));
do $$ begin assert (app.vigencias_externa() ->> 'laboratorios')::int = 3; end $$;
reset role;
do $$
begin
  assert (select quirofano ->> 'vigencia_labs_meses' from public.configuracion_servicio where servicio_id = pg_temp.u('b3')) = '2';
  assert (select quirofano ? 'vigencia_labs_meses' from public.configuracion_servicio where servicio_id = pg_temp.u('b2')) is false;
  -- La forma de quirófano rechaza vigencias fuera de rango aunque se escriban por otro lado.
  assert pg_temp.error_de(format($q$update public.configuracion_servicio set quirofano = quirofano || '{"vigencia_vpa_meses": 30}'
                                   where servicio_id = %L$q$, pg_temp.u('b3'))) = '23514';
end $$;

-- ── 2. Enviar ──────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
-- Residente, kiosko, proveedor: no.
select pg_temp.como(pg_temp.u('d6'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(pg_temp.hoy('a1')),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '42501';
end $$;
select pg_temp.como(pg_temp.u('d9'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(pg_temp.hoy('a1')),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '42501';
end $$;
select pg_temp.como(pg_temp.u('db'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(pg_temp.hoy('a1')),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '42501';
end $$;
select pg_temp.como(null);
do $$ begin
  assert pg_temp.error_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(pg_temp.hoy('a1')),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '42501';
end $$;

-- El médico de base: lo que falta, en llano y todo junto.
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  h date := pg_temp.hoy('a1');
  m text;
begin
  m := pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(),
    pg_temp.protocolo(h, jsonb_build_object('laboratorios', jsonb_build_object('ok', false, 'fecha', h - 5),
                                            'vpo', jsonb_build_object('ok', false))),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid()));
  assert m like '22023 Todavía no se puede enviar.%', m;
  assert m like '%Laboratorios: falta la palomita%' and m like '%Valoración preoperatoria: palomita y fecha%', m;
  -- Vencida: la VPA de hace 3 meses y un día (vence el día de hoy o antes).
  m := pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(),
    pg_temp.protocolo(h, jsonb_build_object('vpa', jsonb_build_object('ok', true,
                                            'fecha', (h - interval '3 months')::date))),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid()));
  assert m like '%Valoración preanestésica: venció el ' || (select llano from hoyes where unidad = 'a1') || '; hace falta una nueva%', m;
  -- Laboratorios: aquí valen 2 meses (el jefe los cambió): de hace 2 meses ya vencieron.
  m := pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(),
    pg_temp.protocolo(h, jsonb_build_object('laboratorios', jsonb_build_object('ok', true,
                                            'fecha', (h - interval '2 months')::date))),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid()));
  assert m like '%Laboratorios: venció el%', m;
  -- Fecha futura.
  m := pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(),
    pg_temp.protocolo(h, jsonb_build_object('vpo', jsonb_build_object('ok', true, 'fecha', h + 1))),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid()));
  assert m like '%Valoración preoperatoria: la fecha no puede ser después de hoy%', m;
  -- NSS y agregado obligatorios; diagnóstico y operación del catálogo; prioridad, ruta, material e
  -- incapacidad contestados.
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '22023 Falta el NSS';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', ''), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) = '22023 Falta el agregado';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('431620775', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 El NSS no es válido%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1X1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 El agregado no es válido%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia('{"diagnostico_cie10": null}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta el diagnóstico%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia('{"procedimiento_cie9": "99.99.9"}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta la operación%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia('{"ruta": null}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta la ruta%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia('{"prioritaria": null}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta la prioridad%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia('{"sangre_paquetes": 2}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta el tipo de sangre%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    '{}', pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta decir si tiene incapacidad%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    '{"tiene": true, "tipo": "riesgo_trabajo"}', pg_temp.sin_material(), gen_random_uuid()))
    like '22023 Falta la fecha de inicio de la incapacidad%';
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('4316207758', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), '{"requiere": true}', gen_random_uuid())) like '22023 Falta qué material%';
  -- Nada quedó a medias.
  assert not exists (select from public.solicitudes_externa);
end $$;

-- Una completa: RT de hace 132 días (prolongada), con material y sangre.
do $$
declare
  h date := pg_temp.hoy('a1');
  k uuid := gen_random_uuid();
  s uuid;
begin
  s := app.fn_solicitar_externa(pg_temp.paciente('4316207758', '1m1985or', 'Paciente Prueba Uno'),
         pg_temp.cirugia('{"sangre_paquetes": 2, "sangre_tipo": "O-"}'), pg_temp.protocolo(h),
         jsonb_build_object('tiene', true, 'tipo', 'riesgo_trabajo', 'inicio', h - 132),
         '{"requiere": true, "texto": "Placa de compresión de radio"}', k);
  insert into ids values ('s1', s), ('k1', k);
  -- La misma clave devuelve la misma solicitud.
  assert app.fn_solicitar_externa(pg_temp.paciente('4316207758', '1M1985OR', 'Paciente Prueba Uno'),
         pg_temp.cirugia(), pg_temp.protocolo(h), pg_temp.sin_incapacidad(), pg_temp.sin_material(), k) = s;
  -- El mismo paciente no entra dos veces a la cola.
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('43162077580', '1M1985OR'), pg_temp.cirugia(), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like 'P0001 Este paciente ya está en la cola%';
  -- 1136: sin complemento del diagnóstico no entra (es lo que verán todos).
  assert pg_temp.mensaje_de(format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    pg_temp.paciente('1234567890', '2F1990OR', 'Paciente Prueba Dos'),
    pg_temp.cirugia('{"diagnostico_texto": ""}'), pg_temp.protocolo(h),
    pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid())) like '22023 Falta el complemento del diagnóstico%';
  -- EG de 100 días (todavía no prolongada), puede esperar, con ingreso.
  insert into ids values ('s2', app.fn_solicitar_externa(pg_temp.paciente('1234567890', '2F1990OR', 'Paciente Prueba Dos'),
         pg_temp.cirugia('{"prioritaria": false, "ruta": "con_ingreso"}'),
         pg_temp.protocolo(h, jsonb_build_object('vpa', jsonb_build_object('ok', true, 'fecha', h - 80))),
         jsonb_build_object('tiene', true, 'tipo', 'enfermedad_general', 'inicio', h - 100),
         pg_temp.sin_material(), gen_random_uuid()));
end $$;
-- Otro médico de base: sin incapacidad.
select pg_temp.como(pg_temp.u('d7'));
do $$ begin
  insert into ids values ('s3', app.fn_solicitar_externa(pg_temp.paciente('1111111116', '1M1970OR', 'Paciente Prueba Tres'),
         pg_temp.cirugia('{"prioritaria": true}'), pg_temp.protocolo(pg_temp.hoy('a1')),
         pg_temp.sin_incapacidad(), pg_temp.sin_material(), gen_random_uuid()));
end $$;
-- El jefe también manda (EG prolongada: 101 días).
select pg_temp.cuenta(pg_temp.u('f3'));
do $$ begin
  insert into ids values ('s4', app.fn_solicitar_externa(pg_temp.paciente('2222222222', '3F2001OR', 'Paciente Prueba Cuatro'),
         pg_temp.cirugia('{"prioritaria": false}'), pg_temp.protocolo(pg_temp.hoy('a1')),
         jsonb_build_object('tiene', true, 'tipo', 'enfermedad_general', 'inicio', pg_temp.hoy('a1') - 101),
         pg_temp.sin_material(), gen_random_uuid()));
end $$;
-- Otro servicio de la misma unidad (Cirugía A) manda a su propia cola, no a la de Ortopedia.
select pg_temp.como(pg_temp.u('da'));
do $$ begin
  insert into ids values ('sc', app.fn_solicitar_externa(pg_temp.paciente('3333333338', '1M1960OR', 'Paciente Prueba Cirugía'),
         pg_temp.cirugia(), pg_temp.protocolo(pg_temp.hoy('a1')), pg_temp.sin_incapacidad(), pg_temp.sin_material(),
         gen_random_uuid()));
end $$;
-- La vecina: el MISMO NSS y agregado que «Paciente Prueba Uno» de A; laboratorios de hace 2 meses y
-- medio valen allá (3 meses de fábrica).
select pg_temp.como(pg_temp.u('d8'));
do $$
declare h date := pg_temp.hoy('a2');
begin
  -- Con la MISMA clave que usó A: la clave es por servicio.
  insert into ids values ('sb', app.fn_solicitar_externa(pg_temp.paciente('4316207758', '1M1985OR', 'Paciente Prueba Vecina'),
         pg_temp.cirugia(), pg_temp.protocolo(h, jsonb_build_object('laboratorios', jsonb_build_object('ok', true,
         'fecha', (h - interval '2 months' - interval '15 days')::date))),
         jsonb_build_object('tiene', true, 'tipo', 'riesgo_trabajo', 'inicio', h - 5),
         pg_temp.sin_material(), (select id from ids where k = 'k1')));
end $$;
reset role;
do $$
declare
  s1 public.solicitudes_externa;
  cx public.cirugias;
  pa public.pacientes;
begin
  select * into s1 from public.solicitudes_externa where id = (select id from ids where k = 's1');
  select * into cx from public.cirugias where id = s1.cirugia_id;
  select * into pa from public.pacientes where id = cx.paciente_id;
  assert s1.servicio_id = pg_temp.u('b3') and s1.unidad_id = pg_temp.u('a1') and s1.declarado_por = pg_temp.u('c5');
  assert s1.edad = 41 and s1.enviada_el = pg_temp.hoy('a1');
  assert cx.origen = 'externa' and cx.estado = 'en_cola' and cx.estancia_id is null and cx.solicitante_id = pg_temp.u('c5');
  assert cx.diagnostico_cie10 = 'S52.3' and cx.procedimiento_planeado_cie9 = '79.32';
  assert cx.prioridad_solicitada and cx.modalidad = 'ambulatoria' and cx.requiere_material;
  assert cx.sangre_paquetes = 2 and cx.sangre_tipo = 'O-';
  assert pa.unidad_id = pg_temp.u('a1') and pa.nss = '4316207758' and pa.agregado = '1M1985OR' and not pa.provisional;
  assert (select count(*) from public.incapacidades i where i.cirugia_id = cx.id and i.tipo = 'riesgo_trabajo') = 1;
  assert (select nombre from public.solicitudes_material m where m.cirugia_id = cx.id and m.origen = 'externa'
            and m.estado = 'solicitado' and m.solicitada_por = pg_temp.u('c5')) = 'Placa de compresión de radio';
  -- Una sola solicitud con esa clave; el diagnóstico, con su complemento (1136: obligatorio).
  assert (select count(*) from public.solicitudes_externa where clave_idempotencia = (select id from ids where k = 'k1')) = 2;
  assert (select count(*) from public.solicitudes_externa where clave_idempotencia = (select id from ids where k = 'k1')
            and servicio_id = pg_temp.u('b3')) = 1;
  assert (select c.diagnostico_texto from public.cirugias c join public.solicitudes_externa s on s.cirugia_id = c.id
           where s.id = (select id from ids where k = 's2')) = 'Fractura de radio derecho';
  -- El NSS + agregado de la vecina no se encontró: cada unidad tiene a su paciente.
  assert (select count(*) from public.pacientes where nss = '4316207758' and agregado = '1M1985OR'
            and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'))) = 2;
  assert (select p.unidad_id from public.pacientes p join public.cirugias c on c.paciente_id = p.id
            join public.solicitudes_externa s on s.cirugia_id = c.id where s.id = (select id from ids where k = 'sb'))
         = pg_temp.u('a2');
  -- Lo declarado no cambia.
  assert pg_temp.error_de(format('update public.solicitudes_externa set declarado_por = %L where id = %L',
                                 pg_temp.u('c7'), s1.id)) = 'P0001';
end $$;

-- ── 3. Cola externa ────────────────────────────────────────────────────────────────────────────
-- La espera corre en días hábiles desde que se mandó: a la 1 se le pone una fecha de hace 30 días.
alter table public.solicitudes_externa disable trigger fija;
update public.solicitudes_externa set enviada_el = pg_temp.hoy('a1') - 30 where id = (select id from ids where k = 's1');
update public.solicitudes_externa set enviada_el = pg_temp.hoy('a1') - 3 where id = (select id from ids where k = 's3');
alter table public.solicitudes_externa enable trigger fija;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
declare
  h date := pg_temp.hoy('a1');
  r record;
  n integer;
begin
  select count(*) into n from app.cola_externa();
  assert n = 4, 'Ortopedia A ve sus 4: ' || n;
  -- Nada de Cirugía A ni de la vecina.
  assert not exists (select from app.cola_externa() c where c.solicitud_id in
                       ((select id from ids where k = 'sc'), (select id from ids where k = 'sb')));
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 's1');
  assert r.paciente = 'Paciente Prueba Uno' and r.nss = '4316207758' and r.agregado = '1M1985OR' and r.edad = 41;
  assert r.mandada_por = 'Base Cinco' and r.prioritaria and r.ruta = 'ambulatoria';
  assert r.incapacidad_tipo = 'RT' and r.dias_incapacidad = 132 and r.prolongada;
  assert r.espera_dias_habiles = (select app.dias_habiles_entre(h - 30, h)), r.espera_dias_habiles::text;
  assert r.espera_dias_habiles between 15 and 23 and r.espera_semaforo in ('naranja', 'rojo');
  assert r.material_nombre = 'Placa de compresión de radio' and r.material_estado = 'solicitado' and r.requiere_material;
  assert r.sangre_paquetes = 2 and r.sangre_tipo = 'O-' and r.archivos = 0;
  -- Laboratorios a 2 meses vencen primero.
  assert r.vence_punto = 'laboratorios' and r.vence_el = pg_temp.vence(h - 20, 2)
     and r.vence_en_dias = pg_temp.vence(h - 20, 2) - h, r::text;
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 's2');
  assert r.incapacidad_tipo = 'EG' and r.dias_incapacidad = 100 and not r.prolongada and r.ruta = 'con_ingreso';
  assert r.espera_dias_habiles = 0 and r.espera_semaforo = 'verde';
  -- La VPA de hace 80 días (3 meses) vence antes que los laboratorios de hace 20 (2 meses)?
  assert r.vence_el = least(pg_temp.vence(h - 20, 2), pg_temp.vence(h - 30, 6), pg_temp.vence(h - 80, 3));
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 's4');
  assert r.incapacidad_tipo = 'EG' and r.prolongada and r.mandada_por = 'Jefe Ortopedia A';
  select * into r from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 's3');
  assert r.incapacidad_tipo is null and r.dias_incapacidad is null and not r.prolongada;
  -- Orden sugerido: RT y prolongadas (s1, s4: prioritaria primero) → EG (s2) → sin incapacidad (s3).
  assert (select array_agg(c.solicitud_id order by c.orden_sugerido) from app.cola_externa() c)
       = array[(select id from ids where k = 's1'), (select id from ids where k = 's4'),
               (select id from ids where k = 's2'), (select id from ids where k = 's3')],
         (select array_agg(c.paciente order by c.orden_sugerido) from app.cola_externa() c)::text;
  -- Y llega ya en ese orden.
  assert (select array_agg(c.orden_sugerido) from app.cola_externa() c) = array[1, 2, 3, 4];
end $$;
-- El médico de base y el residente también la leen (ven el tablero); el kiosko no.
select pg_temp.como(pg_temp.u('d6'));
do $$ begin assert (select count(*) from app.cola_externa()) = 4; end $$;
select pg_temp.como(pg_temp.u('d9'));
do $$ begin assert pg_temp.error_de('select * from app.cola_externa()') = '42501'; end $$;
select pg_temp.como(pg_temp.u('db'));
do $$ begin assert pg_temp.error_de('select * from app.cola_externa()') = '42501'; end $$;
-- La vecina: solo la suya; las filas de A no se ven directo.
select pg_temp.cuenta(pg_temp.u('f2'));
do $$
declare r record;
begin
  assert (select count(*) from app.cola_externa()) = 1;
  select * into r from app.cola_externa();
  assert r.solicitud_id = (select id from ids where k = 'sb') and r.paciente = 'Paciente Prueba Vecina';
  -- Allá los laboratorios valen 3 meses: los de hace 2 meses y medio siguen vigentes.
  assert r.vigencia <> 'vencida';
  assert (select count(*) from public.solicitudes_externa) = 1;
  assert not exists (select from public.solicitudes_externa where servicio_id = pg_temp.u('b3'));
  assert (select count(*) from app.mis_solicitudes()) = 0;
end $$;

-- ── 4. Mis solicitudes ─────────────────────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d5'));
do $$
declare r record;
begin
  assert (select count(*) from app.mis_solicitudes()) = 2;
  select * into r from app.mis_solicitudes() m where m.solicitud_id = (select id from ids where k = 's1');
  assert r.estado = 'en_cola' and r.paciente = 'Paciente Prueba Uno' and r.incapacidad_tipo = 'RT' and r.prolongada;
  assert r.espera_dias_habiles = (select app.dias_habiles_entre(pg_temp.hoy('a1') - 30, pg_temp.hoy('a1')));
  assert r.programada is null;
end $$;
select pg_temp.como(pg_temp.u('d7'));
do $$ begin assert (select array_agg(m.solicitud_id) from app.mis_solicitudes() m) = array[(select id from ids where k = 's3')]; end $$;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$ begin assert (select array_agg(m.solicitud_id) from app.mis_solicitudes() m) = array[(select id from ids where k = 's4')]; end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$ begin assert (select count(*) from app.mis_solicitudes()) = 0; end $$;

-- ── 5. Archivos del protocolo ──────────────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  s uuid := (select id from ids where k = 's1');
  r jsonb;
begin
  r := app.fn_reservar_archivo_externa(s, 'laboratorios', 'application/pdf', 120000);
  insert into ids values ('a1', (r ->> 'archivo_id')::uuid);
  assert r ->> 'bucket' = 'evidencia';
  assert r ->> 'ruta' like pg_temp.u('b3')::text || '/documento/%/' || (r ->> 'archivo_id') || '.pdf', r::text;
  perform app.fn_reservar_archivo_externa(s, 'laboratorios', 'application/pdf', 1000);
  perform app.fn_reservar_archivo_externa(s, 'laboratorios', 'application/pdf', 1000);
  -- Cuarto en el mismo punto: no.
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
                                 s, 'laboratorios', 'application/pdf', 1000)) = '22023';
  -- Otro punto sí; 30 MB por solicitud.
  perform app.fn_reservar_archivo_externa(s, 'vpa', 'application/pdf', 10485760);
  perform app.fn_reservar_archivo_externa(s, 'vpa', 'application/pdf', 10485760);
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
                                 s, 'vpo', 'application/pdf', 10485760)) = '22023';
  -- Solo PDF (la captura se convierte en el teléfono); punto conocido; de 1 byte a 10 MB.
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
                                 s, 'vpo', 'image/jpeg', 1000)) = '22023';
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
                                 s, 'rx', 'application/pdf', 1000)) = '22023';
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
                                 s, 'vpo', 'application/pdf', 0)) = '22023';
end $$;
-- Otro médico de base (no la mandó) y el residente: no. El jefe: sí.
select pg_temp.como(pg_temp.u('d7'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
    (select id from ids where k = 's1'), 'vpo', 'application/pdf', 1000)) = '42501';
end $$;
select pg_temp.como(pg_temp.u('d6'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
    (select id from ids where k = 's1'), 'vpo', 'application/pdf', 1000)) = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$ begin
  perform app.fn_reservar_archivo_externa((select id from ids where k = 's3'), 'vpo', 'application/pdf', 1000);
end $$;
-- La vecina no reserva en una solicitud de A (ni con su id real), ni Cirugía A.
select pg_temp.cuenta(pg_temp.u('f2'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
    (select id from ids where k = 's1'), 'vpo', 'application/pdf', 1000)) = 'P0002';
end $$;
select pg_temp.como(pg_temp.u('da'));
do $$ begin
  assert pg_temp.error_de(format('select app.fn_reservar_archivo_externa(%L, %L, %L, %s)',
    (select id from ids where k = 's1'), 'vpo', 'application/pdf', 1000)) = 'P0002';
end $$;
-- El servidor confirma uno (como app.fn_confirmar_archivo con el objeto en Storage).
reset role;
update public.archivos set subido_en = now(), sha256 = sha256('pdf de prueba'::bytea)
 where id = (select id from ids where k = 'a1');
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
declare r record;
begin
  select * into r from app.archivos_de_solicitud_externa((select id from ids where k = 's1'));
  assert r.archivo_id = (select id from ids where k = 'a1') and r.punto = 'laboratorios' and not r.anulado;
  assert (select count(*) from app.archivos_de_solicitud_externa((select id from ids where k = 's1'))) = 1;
  assert (select c.archivos from app.cola_externa() c where c.solicitud_id = (select id from ids where k = 's1')) = 1;
end $$;
select pg_temp.como(pg_temp.u('d5'));
do $$ begin
  assert (select m.archivos from app.mis_solicitudes() m where m.solicitud_id = (select id from ids where k = 's1')) = 1;
end $$;
select pg_temp.cuenta(pg_temp.u('f2'));
do $$ begin
  assert (select count(*) from app.archivos_de_solicitud_externa((select id from ids where k = 's1'))) = 0;
  assert not exists (select from public.archivos where id = (select id from ids where k = 'a1'));
end $$;

-- ── 6. Nadie escribe directo ───────────────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d5'));
do $$ begin
  assert pg_temp.error_de(format('update public.solicitudes_externa set edad = 50 where id = %L',
                                 (select id from ids where k = 's1'))) = '42501';
  assert pg_temp.error_de(format($q$insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad,
      labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el, clave_idempotencia)
    select unidad_id, servicio_id, cirugia_id, 1, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
           gen_random_uuid() from public.solicitudes_externa where id = %L$q$, (select id from ids where k = 's1'))) = '42501';
end $$;
reset role;

rollback;
