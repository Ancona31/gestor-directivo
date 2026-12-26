-- Pruebas de las decisiones del 29-nov-2026 (0044–0048, docs/decisiones/2026-11-29-embudos.md):
-- protocolo prequirúrgico por estancia, lado obligatorio, "Ir al resumen", posquirúrgico con
-- cirujano y suplencia, semáforo nuevo con TSH, Hb de control por cirugía mayor, "En evolución"
-- con motivo, actualización diaria de un toque, egreso con medio y decisión de pendientes,
-- quitar grave, preparación prequirúrgica, "Hoy en el piso" y entrega de guardia, y RLS.
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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
create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.abiertos(n text) returns text[]
language sql as $$
  select coalesce(array_agg(tipo::text order by tipo::text), '{}') from public.pendientes
   where estancia_id = pg_temp.k(n) and estado = 'abierto'
     -- Los que nacen solos de 0151–0152 se prueban en 150_otro_servicio_programar.sql.
     and tipo not in ('programar_cirugia', 'anotar_cama')
$$;
create or replace function pg_temp.claves(n text) returns text[]
language sql as $$
  select coalesce(array_agg(m ->> 'clave' order by o), '{}')
    from jsonb_array_elements(app.semaforo_prequirurgico(pg_temp.est(n)) -> 'motivos') with ordinality x (m, o)
$$;
-- Ingreso mínimo: nombre, NSS, agregado y diagnóstico (texto libre: no exige lado).
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso,
  protocolo boolean default null, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura',
    p_requiere_protocolo => protocolo, p_cama => cama) ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 20),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', null);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
-- M1, M2, M3 de base en el rol; M4 inactivo
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. Prueba M' || n, n < 4
    from generate_series(1, 4) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '9900000' || n, case when n < 4 then n end
    from generate_series(1, 4) n;
-- M3 de vacaciones (puede ser titular suplido)
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000103', 'vacaciones', app.fecha_merida(now()) - 1, app.fecha_merida(now()) + 3);
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000000d2', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000cb', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000cb', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000000cb' where id = '00000000-0000-0000-0000-0000000000d2';
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on k to anon;

-- Catálogos: lateralidad global y cirugía mayor por procedimiento (disparador)
do $$
begin
  assert (select admite_lado from public.cat_diagnosticos where cie10 = 'S72.0');
  assert (select admite_lado from public.cat_diagnosticos where cie10 = 'S32.4'), 'acetábulo';
  assert not (select admite_lado from public.cat_diagnosticos where cie10 = 'M54.5'), 'lumbago: sin lado';
  assert (select hb_control from public.cat_procedimientos where servicio_id = '00000000-0000-0000-0000-0000000000b1' and nombre = 'Clavo centromedular de fémur');
  assert not (select hb_control from public.cat_procedimientos where servicio_id = '00000000-0000-0000-0000-0000000000b1' and nombre = 'RAFI de clavícula');
  assert app.cie10_en_lista('S82.2', app.config_censo('00000000-0000-0000-0000-0000000000b1') -> 'hb_control_cie10');
  assert not app.cie10_en_lista('S82.6', app.config_censo('00000000-0000-0000-0000-0000000000b1') -> 'hb_control_cie10');
  assert app.cie10_en_lista('M51.1', app.config_censo('00000000-0000-0000-0000-0000000000b1') -> 'ambulancia_cie10'),
    'hernia discal: ambulancia';
  assert 'Manejo médico' = any (app.motivos_en_evolucion());
  assert app.protocolo_sugerido('urgencias') and not app.protocolo_sugerido('consulta_externa')
     and app.protocolo_sugerido('otro_servicio') is null and not app.protocolo_sugerido('posquirurgico');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000000c3');

-- ── 1. Protocolo prequirúrgico por vía ─────────────────────────────────────────
do $$
declare e uuid; antes smallint;
begin
  e := pg_temp.guardar('urg', pg_temp.ingresar('Urgencias', '2000000001', 'urgencias'));
  assert (pg_temp.est('urg')).requiere_protocolo and (pg_temp.est('urg')).estado = 'recien_ingresado';
  assert pg_temp.abiertos('urg') @> array['ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax'], 'urgencias: sugerido sí';

  e := pg_temp.guardar('ce', pg_temp.ingresar('Externa', '2000000002', 'consulta_externa'));
  assert not (pg_temp.est('ce')).requiere_protocolo, 'consulta externa: sugerido no';
  assert (pg_temp.est('ce')).estado = 'en_evolucion' and (pg_temp.est('ce')).estado_motivo = 'Manejo médico'
     and (pg_temp.est('ce')).estado_manual;
  assert pg_temp.abiertos('ce') = '{}', 'sin protocolo: ningún pendiente de protocolo';

  e := pg_temp.guardar('otro', pg_temp.ingresar('Otro', '2000000003', 'otro_servicio'));
  assert (pg_temp.est('otro')).requiere_protocolo, 'otro servicio sin respuesta: sí';
  e := pg_temp.guardar('otro_no', pg_temp.ingresar('OtroNo', '2000000004', 'otro_servicio', false));
  assert not (pg_temp.est('otro_no')).requiere_protocolo and pg_temp.abiertos('otro_no') = '{}';

  -- Cambiar de opinión después: con protocolo vuelve al semáforo; sin protocolo cancela lo de protocolo
  perform app.fn_requiere_protocolo(pg_temp.k('ce'), true);
  assert (pg_temp.est('ce')).estado = 'recien_ingresado' and pg_temp.abiertos('ce') @> array['ecg'];
  perform app.fn_requiere_protocolo(pg_temp.k('ce'), false);
  assert (pg_temp.est('ce')).estado = 'en_evolucion' and pg_temp.abiertos('ce') = '{}';
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('ce') and estado = 'cancelado'
            and cierre_nota = 'Sin protocolo prequirúrgico') >= 3;
end $$;

-- ── 4. Lado obligatorio y "Ir al resumen" ──────────────────────────────────────
do $$
declare r jsonb;
begin
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Sin Lado', p_via_ingreso => 'urgencias', p_nss => '2000000010', p_agregado => '1M1970OR',
    p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de prueba')$q$) like '22023:%lado%';
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Lumbago',
    p_via_ingreso => 'urgencias', p_nss => '2000000011', p_agregado => '1M1970OR', p_diagnostico_cie10 => 'M54.5', p_diagnostico_texto => 'Fractura de prueba');
  assert r ->> 'resultado' = 'creada', 'sin lado si el diagnóstico no lo admite';
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Resumen',
    p_via_ingreso => 'urgencias', p_nss => '2000000012', p_agregado => '1M1970OR', p_diagnostico_cie10 => 'S82.6', p_diagnostico_texto => 'Fractura de prueba',
    p_lado => 'bilateral', p_sin_contestar => array['cronicas', 'alergias', 'anticoagulante'],
    p_manejo_inicial => 'Férula posterior', p_tratamiento_requerido => 'Analgesia');
  perform pg_temp.guardar('resumen', (r ->> 'estancia_id')::uuid);
  assert (pg_temp.est('resumen')).lado = 'bilateral' and (pg_temp.est('resumen')).manejo_inicial = 'Férula posterior';
  assert pg_temp.abiertos('resumen') @> array['preguntar_alergias', 'preguntar_anticoagulante', 'preguntar_cronicas'];
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Raro', p_via_ingreso => 'urgencias', p_nss => '2000000013', p_agregado => '1M1970OR',
    p_diagnostico_texto => 'Fractura de prueba', p_sin_contestar => array['tipo_sangre'])$q$) like '22023:%';
end $$;
reset role;

-- ── 2. Posquirúrgico: cirujano, suplencia, rol quieto ──────────────────────────
-- Persona con cirugía de urgencia ya cerrada por M1 (la registra Quirófano; aquí el superusuario).
-- Entró y salió de quirófano en ESTA guardia y antes de ahora (tercios del tramo guardia → ahora):
-- "Hoy en el piso" cuenta las realizadas por guardia (07:00 a 07:00); con "now() − 3 h" la
-- cirugía caía en la guardia anterior entre las 07:00 y las 10:00 de Mérida.
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
values ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1',
        '00000000-0000-0000-0000-0000000000b1', '3000000001', '1M1960OR', 'Paciente Operado', 'M'),
       ('00000000-0000-0000-0000-00000000aa02', '00000000-0000-0000-0000-0000000000a1',
        '00000000-0000-0000-0000-0000000000b1', '3000000002', '1M1960OR', 'Paciente Suplido', 'M');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, procedimiento_planeado_id,
                             cerrada_por, cirujano_id, entrada_quirofano, salida_quirofano, sangrado_ml, diagnostico_cie10)
select x.id, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', x.paciente, 'urgencia',
       'realizada', (select id from public.cat_procedimientos where servicio_id = '00000000-0000-0000-0000-0000000000b1' and nombre = x.proc), x.cirujano, x.cirujano,
       app.guardia_desde() + (now() - app.guardia_desde()) / 3, app.guardia_desde() + (now() - app.guardia_desde()) * 2 / 3,
       x.sangrado, x.cie10
  from (values ('00000000-0000-0000-0000-00000000cc01'::uuid, '00000000-0000-0000-0000-00000000aa01'::uuid,
                'Clavo centromedular de fémur', '00000000-0000-0000-0000-000000000101'::uuid, 50, 'S72.3'),
               ('00000000-0000-0000-0000-00000000cc02', '00000000-0000-0000-0000-00000000aa02',
                'RAFI de clavícula', '00000000-0000-0000-0000-000000000102', 50, 'S42.0')) x (id, paciente, proc, cirujano, sangrado, cie10);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb; antes smallint; e public.estancias;
begin
  antes := (select ultimo_orden from public.rol_tratante where servicio_id = '00000000-0000-0000-0000-0000000000b1');
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Operado', p_via_ingreso => 'posquirurgico', p_nss => '3000000001',
    p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.3', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'derecho',
    p_cirugia_id => '00000000-0000-0000-0000-00000000cc02')$q$) like '22023:%no es de este paciente%';
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Operado',
    p_via_ingreso => 'posquirurgico', p_nss => '3000000001', p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.3', p_diagnostico_texto => 'Fractura de prueba',
    p_lado => 'derecho', p_cirugia_id => '00000000-0000-0000-0000-00000000cc01', p_requiere_protocolo => true);
  perform pg_temp.guardar('posqx', (r ->> 'estancia_id')::uuid);
  e := pg_temp.est('posqx');
  assert e.medico_tratante_id = '00000000-0000-0000-0000-000000000101', 'tratante = cirujano';
  assert not e.requiere_protocolo and e.estado = 'en_evolucion' and e.estado_motivo = 'Vigilancia posquirúrgica',
    'posquirúrgico: nunca protocolo';
  -- Posquirúrgico: sin protocolo, pero con su radiografía de control (0139: nace al ligar la cirugía realizada).
  assert pg_temp.abiertos('posqx') = array['rx_control'], pg_temp.abiertos('posqx')::text;
  assert (select estancia_id from public.cirugias where id = '00000000-0000-0000-0000-00000000cc01') = e.id,
    'la cirugía queda ligada';
  assert e.suplente_cirujano_id is null;

  -- Suplencia: M2 operó en suplencia de M3 (ausente); el tratante es el titular
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Suplido', p_via_ingreso => 'posquirurgico', p_nss => '3000000002',
    p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S42.0', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo',
    p_cirugia_id => '00000000-0000-0000-0000-00000000cc02', p_tratante_suplido => true)$q$) like '22023:%titular%';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Suplido', p_via_ingreso => 'posquirurgico', p_nss => '3000000002',
    p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S42.0', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo',
    p_cirugia_id => '00000000-0000-0000-0000-00000000cc02', p_tratante_suplido => true,
    p_medico_tratante_id => '00000000-0000-0000-0000-000000000102')$q$) like '22023:%distintos%';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Suplido', p_via_ingreso => 'posquirurgico', p_nss => '3000000002',
    p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S42.0', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo',
    p_cirugia_id => '00000000-0000-0000-0000-00000000cc02', p_tratante_suplido => true,
    p_medico_tratante_id => '00000000-0000-0000-0000-000000000104')$q$) like '22023:%activo%', 'titular inactivo';
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Suplido',
    p_via_ingreso => 'posquirurgico', p_nss => '3000000002', p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S42.0', p_diagnostico_texto => 'Fractura de prueba',
    p_lado => 'izquierdo', p_cirugia_id => '00000000-0000-0000-0000-00000000cc02', p_tratante_suplido => true,
    p_medico_tratante_id => '00000000-0000-0000-0000-000000000103');
  perform pg_temp.guardar('suplido', (r ->> 'estancia_id')::uuid);
  e := pg_temp.est('suplido');
  assert e.medico_tratante_id = '00000000-0000-0000-0000-000000000103' and e.suplente_de_id = e.medico_tratante_id
     and e.suplente_cirujano_id = '00000000-0000-0000-0000-000000000102', 'titular ausente, suplido por M2';
  -- Sin registro de cirugía (urgencia sin programar): el cirujano indicado
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Sin Registro',
    p_via_ingreso => 'posquirurgico', p_nss => '3000000003', p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cirujano_id => '00000000-0000-0000-0000-000000000102');
  assert (r ->> 'medico_tratante_id')::uuid = '00000000-0000-0000-0000-000000000102';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'No Posqx', p_via_ingreso => 'urgencias', p_nss => '3000000004', p_agregado => '1M1960OR',
    p_diagnostico_texto => 'Fractura de prueba', p_cirujano_id => '00000000-0000-0000-0000-000000000102')$q$) like '22023:%posquirúrgico%';
  assert (select ultimo_orden from public.rol_tratante where servicio_id = '00000000-0000-0000-0000-0000000000b1')
         is not distinct from antes, 'el rol no avanza con posquirúrgicos';
  -- La lectura muestra la suplencia
  assert (select f #>> '{suplencia,cirujano}' = 'Dr. Prueba M2' and f #>> '{suplencia,titular}' = 'Dr. Prueba M3'
            from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
           where f ->> 'estancia_id' = pg_temp.k('suplido')::text);
end $$;

-- ── 2. Hb de control: cirugía mayor o sangrado ─────────────────────────────────
do $$
declare r jsonb;
begin
  r := app.fn_salida_operado(pg_temp.k('posqx'), 'prealta');
  assert (r ->> 'cirugia_mayor')::boolean and (r ->> 'sugerir_hb')::boolean, 'fémur con 50 ml: se sugiere igual';
  r := app.fn_salida_operado(pg_temp.k('suplido'), 'alta');
  assert not (r ->> 'cirugia_mayor')::boolean and not (r ->> 'sugerir_hb')::boolean, 'clavícula con 50 ml: no';
  -- Laboratorios especiales y Hb posquirúrgica al completar el ingreso
  r := app.fn_completar_ingreso(pg_temp.k('posqx'), p_pedir_hb_posquirurgica => true,
         p_labs_especiales => array['Tiempos de coagulación', 'Enzimas hepáticas', 'tiempos de coagulación ']);
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('posqx') and tipo = 'lab_especial'
            and estado = 'abierto') = 2, 'uno por texto';
  assert 'hb_posquirurgica' = any (pg_temp.abiertos('posqx'));
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'lab_especial')$q$, pg_temp.k('posqx'))) like '22023:%';
end $$;

-- ── 3. Semáforo con TSH ────────────────────────────────────────────────────────
do $$
begin
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_hb => 12, p_tp_seg => 12, p_plaquetas => 200000);
  perform app.fn_completar_ingreso(pg_temp.k('urg'), p_protocolo => array['ecg', 'rx_lesion', 'rx_torax']);
  perform app.fn_cancelar_pendiente(id, 'Ya no lo necesita') from public.pendientes where estancia_id = pg_temp.k('urg') and tipo = 'vpo'
     and estado = 'abierto';
  -- 0598: la VPA no se cancela para quedar listo; se captura.
  assert (pg_temp.est('urg')).estado = 'recien_ingresado' and pg_temp.claves('urg') = array['falta_vpa'], pg_temp.claves('urg')::text;
  perform app.fn_capturar_valoracion(pg_temp.k('urg'), 'vpa', 'apto');
  assert (pg_temp.est('urg')).estado = 'listo_para_programar', pg_temp.claves('urg')::text;
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 4.5);
  assert pg_temp.claves('urg') = '{}', '4.5: normal';
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 4.6);
  -- 0640: la TSH anormal avisa, no bloquea.
  assert pg_temp.claves('urg') = array['tsh_elevada'] and (pg_temp.est('urg')).estado = 'listo_para_programar';
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 10);
  assert pg_temp.claves('urg') = array['tsh_elevada'], '10: aún amarillo';
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 10.1);
  assert (app.semaforo_prequirurgico(pg_temp.est('urg')) ->> 'color') = 'rojo' and pg_temp.claves('urg') = array['tsh_critica'];
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 0.3);
  assert pg_temp.claves('urg') = array['tsh_baja'];
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_tsh => 1.5, p_hb => 9.5);
  -- 0960 (Ángel, 11 dic): la Hb menor de 10 ya no es amarilla: detiene, roja, con su número.
  assert (app.semaforo_prequirurgico(pg_temp.est('urg')) ->> 'color') = 'rojo' and pg_temp.claves('urg') = array['hb_baja'];
  perform app.fn_capturar_laboratorios(pg_temp.k('urg'), p_tomado_en => now(), p_hb => 12);
  -- Con recomendaciones cuenta como hecha
  perform app.fn_capturar_valoracion(pg_temp.k('urg'), 'vpa', 'apto_con_recomendaciones', p_nota => 'Con monitoreo invasivo');
  assert (pg_temp.est('urg')).estado = 'listo_para_programar';
end $$;

-- ── 5. "En evolución" exige motivo; 8. quitar grave cualquier médico ────────────
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'en_evolucion')$q$, pg_temp.k('urg')))
    like '22023:%motivo%';
  assert pg_temp.error_de(format($q$select app.fn_salida_operado(%L, 'en_evolucion')$q$, pg_temp.k('posqx')))
    like '22023:%motivo%';
  perform app.fn_marcar_grave(pg_temp.k('urg'), true, 'Choque');
  perform app.fn_marcar_grave(pg_temp.k('urg'), false);
  assert not (pg_temp.est('urg')).grave, 'el residente quita grave';
end $$;
reset role;
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('urg')
                    and despues ->> 'grave' = 'false' and personal_declarado_id = '00000000-0000-0000-0000-0000000000c3'),
    'quitar grave queda a nombre de quien lo hizo';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');

-- ── 6. Actualización diaria de un toque ────────────────────────────────────────
do $$
declare r jsonb;
begin
  perform app.fn_a_cargo_otro_servicio(pg_temp.k('otro'), 'Infarto', 'Medicina interna');
  r := app.fn_actualizacion_diaria(pg_temp.k('otro'), 'sigue_igual');
  assert r #>> '{actualizacion,valor}' = 'sigue_igual' and r #>> '{actualizacion,texto}' is null, 'nota opcional';
  -- "Regresa a Ortopedia" pide la cama (0151): fn_regresa_ortopedia, con la misma actualización.
  r := app.fn_regresa_ortopedia(pg_temp.k('otro'), 'R-1', false, 'Ya estable');
  assert not ('a_cargo_otro_servicio' = any (pg_temp.abiertos('otro'))), 'regresa: se resuelve';
  assert exists (select from public.pendiente_actualizaciones u where u.estancia_id = pg_temp.k('otro')
                    and u.valor = 'regresa_ortopedia' and u.texto = 'Ya estable');
  assert (pg_temp.est('otro')).estado = 'en_evolucion';
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'regresa_ortopedia')$q$, pg_temp.k('otro')))
    like '22023:%';
  -- En evolución sin otro servicio también se actualiza; "ya puede irse" → listo para alta.
  -- 0421: con el protocolo abierto, primero «¿por qué se va sin operarse?».
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'puede_irse')$q$, pg_temp.k('otro')))
    like 'P0001:%protocolo prequirúrgico abierto%', 'candado de alta en «ya puede irse»';
  perform app.fn_se_va_sin_operarse(pg_temp.k('otro'), 'manejo_conservador');
  r := app.fn_actualizacion_diaria(pg_temp.k('otro'), 'puede_irse');
  assert r ->> 'estado' = 'listo_para_alta' and (pg_temp.est('otro')).estado_manual;
end $$;

-- ── 7. Egreso con medio y decisión de pendientes ───────────────────────────────
do $$
declare r jsonb; p1 public.pendientes; p2 public.pendientes; e public.estancias;
begin
  -- mayor de cadera: ambulancia sugerida
  e := pg_temp.est('posqx');
  assert (select (f ->> 'ambulancia_sugerida')::boolean from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
           where f ->> 'estancia_id' = e.id::text), 'fémur: ambulancia sugerida';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta')$q$, e.id)) like '22023:%medio%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'defuncion', 'ambulancia')$q$, e.id))
    like '22023:%no aplica%';
  -- Sin ambulancia y no pedida: no egresa; alta demorada y pendiente
  r := app.fn_egresar_censo(e.id, 'alta', 'ambulancia', 'no_solicitada');
  assert not (r ->> 'egresado')::boolean and r ->> 'estado' = 'alta_demorada';
  assert (pg_temp.est('posqx')).estado_motivo = 'Sin ambulancia' and 'solicitar_ambulancia' = any (pg_temp.abiertos('posqx'));
  -- Ya llegó: uno por uno
  select * into p1 from public.pendientes where estancia_id = e.id and tipo = 'lab_especial' and estado = 'abierto' limit 1;
  select * into p2 from public.pendientes where estancia_id = e.id and tipo = 'hb_posquirurgica' and estado = 'abierto';
  -- 0593: decidir solo algunos ya no egresa; los demás se tienen que decidir (antes quedaban abiertos).
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta', 'ambulancia', 'disponible', 'uno_por_uno', %L::jsonb)$q$,
           e.id, jsonb_build_array(jsonb_build_object('pendiente_id', p1.id, 'decision', 'consulta_externa'),
                                   jsonb_build_object('pendiente_id', p2.id, 'decision', 'no_aplica'))))
    like 'P0001: Todavía tiene pendientes abiertos%', 'sin decidir todos no egresa';
  assert (select estado = 'abierto' from public.pendientes where id = p1.id), 'el rechazo no cierra nada';
  r := app.fn_egresar_censo(e.id, 'alta', 'ambulancia', 'disponible', 'uno_por_uno',
         jsonb_build_array(jsonb_build_object('pendiente_id', p1.id, 'decision', 'consulta_externa'),
                           jsonb_build_object('pendiente_id', p2.id, 'decision', 'no_aplica'))
         || (select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'decision', 'no_aplica'))
               from public.pendientes x where x.estancia_id = e.id and x.estado = 'abierto'
                and x.id not in (p1.id, p2.id) and x.tipo <> 'solicitar_ambulancia'));
  assert (r ->> 'egresado')::boolean and (r ->> 'pendientes_cerrados')::int >= 2, r::text;
  assert (pg_temp.est('posqx')).egreso_medio = 'ambulancia';
  assert (select cierre_decision = 'consulta_externa' and estado = 'resuelto' from public.pendientes where id = p1.id);
  assert (select cierre_decision = 'no_aplica' and estado = 'cancelado' from public.pendientes where id = p2.id);
  assert (select estado = 'resuelto' from public.pendientes where estancia_id = e.id and tipo = 'solicitar_ambulancia'),
    'la ambulancia ya está';
  assert (select count(*) from public.pendientes where estancia_id = e.id and estado = 'abierto') = 0,
    '0593: ningún egreso deja pendientes sin decidir';
  assert (app.fn_egresar_censo(e.id, 'alta', 'ambulancia') ->> 'repetido')::boolean, 'doble toque';
  e := app.fn_deshacer_egreso(e.id);
  assert e.egreso_medio is null, 'deshacer borra el medio';
  -- Todos de un toque
  r := app.fn_egresar_censo(e.id, 'alta', 'propios_medios', null, 'resueltos');
  assert (select count(*) from public.pendientes where estancia_id = e.id and estado = 'abierto') = 0;
  -- Defunción: sin medio
  r := app.fn_egresar_censo(pg_temp.k('suplido'), 'defuncion', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean and (pg_temp.est('suplido')).egreso_medio is null;
  -- Decidir uno por uno fuera del egreso (0970: la pregunta del ingreso ya no se da por hecha, se
  -- contesta; lo escrito a mano sí).
  begin
    perform app.fn_decidir_pendiente((select id from public.pendientes where estancia_id = pg_temp.k('resumen')
                                        and tipo = 'preguntar_alergias'), 'hecho');
    raise exception 'debió rechazarse';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'Se cumple al contestar la pregunta', sqlerrm;
  end;
  r := app.fn_decidir_pendiente((app.fn_crear_pendiente(pg_temp.k('resumen'), 'otro', 'Llamar a familiar')).id,
                                'hecho');
  assert r #>> '{pendiente,cierre_decision}' = 'hecho';
end $$;

-- ── 10. Preparación prequirúrgica (la fecha la pone el jefe) ───────────────────
reset role;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto)
select '00000000-0000-0000-0000-00000000cc10', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada',
       'RAFI de tobillo'
  from public.estancias e where e.id = pg_temp.k('urg');
set local role authenticated;
do $$
begin
  assert pg_temp.error_de($q$select app.fn_preparar_cirugia('00000000-0000-0000-0000-00000000cc10',
    app.fecha_merida(app.guardia_desde()) + 1)$q$) like '42501:%jefe%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare r public.cirugia_preparacion; h jsonb;
begin
  r := app.fn_preparar_cirugia('00000000-0000-0000-0000-00000000cc10', app.fecha_merida(app.guardia_desde()) + 1);
  assert (pg_temp.est('urg')).estado = 'programado', 'con fecha: programado';
  -- p3 (0974): la fecha crea los pendientes reales (sin anticoagulante: tres; 0978) y la casilla los palomea.
  assert (select count(*) from public.pendientes where estado = 'abierto'
            and datos #>> '{preparacion,cirugia_id}' = '00000000-0000-0000-0000-00000000cc10') = 3;
  r := app.fn_marcar_preparacion('00000000-0000-0000-0000-00000000cc10', 'ayuno');
  assert exists (select from public.pendientes where datos #>> '{preparacion,tarea}' = 'ayuno'
                   and datos #>> '{preparacion,cirugia_id}' = '00000000-0000-0000-0000-00000000cc10'
                   and cierre_decision = 'hecho' and cerrado_por = '00000000-0000-0000-0000-0000000000c1');
  assert pg_temp.error_de($q$select app.fn_marcar_preparacion('00000000-0000-0000-0000-00000000cc10',
    'suspender_anticoagulante')$q$) like '22023:%no aplica%', 'solo si lo toma';
  r := app.fn_marcar_preparacion('00000000-0000-0000-0000-00000000cc10', 'cruzar_paquetes');
  r := app.fn_marcar_preparacion('00000000-0000-0000-0000-00000000cc10', 'cruzar_paquetes', false);
  assert exists (select from public.pendientes where datos #>> '{preparacion,tarea}' = 'cruzar_paquetes'
                   and datos #>> '{preparacion,cirugia_id}' = '00000000-0000-0000-0000-00000000cc10'
                   and estado = 'abierto'), 'se desmarca (Deshacer)';
  h := app.hoy_en_el_piso();
  assert jsonb_array_length(h -> 'preparar_manana') = 1
     and h #> '{preparar_manana,0,tareas}' = '{"ayuno": true, "preparar_quirofano": false, "cruzar_paquetes": false}'::jsonb,
    h -> 'preparar_manana';
end $$;
reset role;
do $$
begin
  assert (select count(*) from auditoria.cambios where tabla = 'public.pendientes') >= 3, 'marcas auditadas';
end $$;

-- ── 9. Hoy en el piso y entrega de guardia ─────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare h jsonb := app.hoy_en_el_piso(); g jsonb := app.entrega_de_guardia(); grupos text[];
begin
  assert h ?& array['guardia', 'graves', 'ingresos', 'cirugias_hoy', 'pendientes_por_tipo', 'salidas',
                    'preparar_manana', 'ocupacion'], h::text;
  assert ((h #>> '{guardia,desde}')::timestamptz at time zone 'America/Merida')::time = time '07:00';
  assert (h #>> '{ingresos,total}')::int >= 9 and (h #>> '{ingresos,sin_cama}')::int >= 1, h -> 'ingresos';
  assert (h #>> '{cirugias_hoy,realizadas}')::int = 2 and (h #>> '{cirugias_hoy,total}')::int = 2
     and (h #>> '{cirugias_hoy,por_operar}')::int = 0, h -> 'cirugias_hoy';  -- 1390: 2 de 2
  grupos := array(select x ->> 'grupo' from jsonb_array_elements(h -> 'pendientes_por_tipo') x);
  assert grupos @> array['laboratorios', 'rayos_x', 'ecg', 'preguntas'], grupos::text;
  assert (select (x ->> 'conteo')::int = jsonb_array_length(x -> 'pacientes')
            from jsonb_array_elements(h -> 'pendientes_por_tipo') x where x ->> 'grupo' = 'laboratorios');
  assert jsonb_array_length(h #> '{salidas,por_egresar}') >= 1, 'otro: ya puede irse';
  assert (select array_agg(x ->> 'clave' order by o) from jsonb_array_elements(g -> 'secciones') with ordinality s (x, o))
       = array['graves', 'ingresos', 'posoperados', 'programados', 'altas', 'prealtas', 'detenidos', 'fuera',
               'laboratorios'], 'orden fijo';
  -- 0330: «graves» va primero; el ingreso, en la suya (o en graves si está grave).
  -- 0331: el ingreso de ahora es de la guardia que se entrega solo antes de las 07:00 del corte;
  -- de 07:00 a 19:00 es de la guardia entrante (la siguiente entrega).
  assert coalesce((select bool_or(p ->> 'manejo_inicial' = 'Férula posterior')
            from jsonb_array_elements(g -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p
           where s ->> 'clave' in ('graves', 'ingresos')), false)
         = (now() < (select hasta from app.periodo_de_la_entrega())), 'presentación del ingreso';
end $$;
-- Otro servicio, jefe ajeno y anónimo: nada
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
declare h jsonb := app.hoy_en_el_piso();
begin
  assert (h #>> '{ingresos,total}')::int = 0 and jsonb_array_length(h -> 'pendientes_por_tipo') = 0
     and jsonb_array_length(h -> 'graves') = 0 and jsonb_array_length(h -> 'preparar_manana') = 0;
  assert jsonb_array_length(app.entrega_de_guardia() #> '{secciones,0,pacientes}') = 0;
  assert (select count(*) from public.cirugia_preparacion) = 0;
  assert pg_temp.error_de($q$select app.fn_marcar_preparacion('00000000-0000-0000-0000-00000000cc10', 'ayuno')$q$)
    like 'P0002:%';
end $$;
select pg_temp.como(null);
do $$
begin
  assert (app.hoy_en_el_piso() #>> '{ingresos,total}')::int = 0;
end $$;
reset role;
set local role anon;
select pg_temp.debe_fallar($q$select app.hoy_en_el_piso()$q$, 'anon');
select pg_temp.debe_fallar($q$select app.entrega_de_guardia()$q$, 'anon');
select pg_temp.debe_fallar($q$select count(*) from public.cirugia_preparacion$q$, 'anon');
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.debe_fallar($q$update public.cirugia_preparacion set ayuno_en = now()$q$, 'sin escritura directa');
reset role;

do $$
begin
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'cadena íntegra';
end $$;

rollback;
