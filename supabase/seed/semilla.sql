-- Semilla de DATOS DE PRUEBA (F0-16). Todo es ficticio y evidente: "Paciente Prueba 01",
-- "Dr. Prueba Uno", NSS 99000000NN, correo @ejemplo.invalid. Nunca datos reales; nada copiado
-- de las bitácoras de referencia.
--
-- NO es una migración. Se corre solo con scripts/bd-semilla.sh (npm run bd:semilla), que la
-- envuelve en una transacción, fija gestor.semilla=local y solo acepta bases en esta máquina.
-- Aquí, además, se niega a correr sin esa marca o si la base tiene pacientes que no son de
-- prueba (ver la guarda de abajo).
--
-- Idempotente: identificadores y claves de idempotencia fijos, "on conflict do nothing" y
-- actualizaciones solo si algo cambia. Correrla otra vez no duplica nada ni deja filas nuevas en
-- la auditoría. Las fechas son relativas al día en que se siembra (el censo se ve "de hoy");
-- una segunda corrida otro día no las mueve.
--
-- Respeta la auditoría: no apaga disparadores. Lo clínico entra por app.fn_ingresar_paciente
-- como el jefe de prueba (request.jwt.claim.sub = su usuario), así que la bitácora lo registra a
-- su nombre con navegador "semilla", y el rol de médico tratante, el reingreso y los sellos de
-- estado los pone la base como en la app. Lo que la app aún no captura (cirugías cerradas, egresos
-- en días pasados) se escribe directo, también auditado.
--
-- Escenario (docs/especificacion/censo.md §2, §4, §9, §11, §12): un servicio de ortopedia con 24
-- camas censables; jefe, 6 médicos de base en el rol (uno de vacaciones), 8 residentes R1–R4 y
-- un rotante en cuatro guardias A–D (una residente de vacaciones); 24
-- pacientes internados en todos los estados del censo, con graves, en cama de otro servicio, en
-- espera de cama, prealta, alta demorada, envío a tercer nivel, consulta externa, reingreso,
-- operados de ayer con cirugía cerrada, programados, en cola y una suspendida, alergias,
-- anticoagulante y hemoglobina fuera de rango; y dos egresos recientes.
-- Laboratorios, valoraciones VPO/VPA, pendientes (automáticos y manuales), "a cargo de otro
-- servicio" con su actualización diaria y salidas del operado entran por las funciones del censo
-- (0040–0043). Interconsultas: cuando exista su tabla, se agregan aquí.

-- ── Guarda ─────────────────────────────────────────────────────────────────────
do $$
begin
  if coalesce(current_setting('gestor.semilla', true), '') <> 'local' then
    raise exception 'La semilla solo corre con scripts/bd-semilla.sh contra una base local (falta gestor.semilla=local)'
      using errcode = '42501';
  end if;
  -- Una base con pacientes que no son de prueba es una base real: no se toca.
  if exists (select from public.pacientes p join public.unidades u on u.id = p.unidad_id
              where p.unidad_id <> '5e3d0000-0000-4000-8000-000000000001'
                and u.nombre !~* '(prueba|e2e|concurrencia)') then
    raise exception 'La base tiene pacientes fuera de las unidades de prueba: la semilla no corre aquí'
      using errcode = '42501';
  end if;
end $$;

-- Actor de la bitácora mientras siembra el núcleo (antes de existir el jefe: "sistema").
select set_config('app.navegador', 'Semilla de datos de prueba (scripts/bd-semilla.sh)', true) as semilla_navegador \gset

-- ── Organización ───────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, nivel_atencion) values
  ('5e3d0000-0000-4000-8000-000000000001', 'Hospital General de Prueba (DATOS DE PRUEBA)', 2)
on conflict (id) do nothing;

insert into public.servicios (id, unidad_id, nombre, clave) values
  ('5e3d0000-0000-4000-8000-000000000101', '5e3d0000-0000-4000-8000-000000000001',
   'Ortopedia y Traumatología (prueba)', 'ortopedia-prueba')
on conflict (id) do nothing;

insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, membrete) values
  ('5e3d0000-0000-4000-8000-000000000101', '5e3d0000-0000-4000-8000-000000000001', 24,
   jsonb_build_object('institucion', 'Institución de prueba', 'unidad', 'Hospital General de Prueba',
                      'servicio', 'Ortopedia y Traumatología', 'leyenda', 'DATOS DE PRUEBA'))
on conflict (servicio_id) do nothing;

-- Catálogos del servicio (procedimientos, interconsultas, meta de cadera); CIE-10 ya es global.
do $$ begin perform app.sembrar_catalogos_servicio('5e3d0000-0000-4000-8000-000000000101'); end $$;

-- ── Plantilla ──────────────────────────────────────────────────────────────────
-- El jefe es la única cuenta con login (sin contraseña aquí: se le asigna en Auth si hace falta).
insert into auth.users (id, email, is_anonymous) values
  ('5e3d0000-0000-4000-8000-00000000a001', 'jefe.prueba@ejemplo.invalid', false)
on conflict (id) do nothing;

-- Identidad común en personal; lo propio de cada tipo en medicos_base y residentes (0171). El
-- disparador diferido exige las dos filas al confirmar (la semilla corre en una transacción).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select v.id::uuid, '5e3d0000-0000-4000-8000-000000000001', '5e3d0000-0000-4000-8000-000000000101',
       v.tipo::public.tipo_personal, v.nombre, v.usuario::uuid
  from (values
    ('5e3d0000-0000-4000-8000-000000000201', 'jefe', 'Dr. Prueba Jefe', '5e3d0000-0000-4000-8000-00000000a001'),
    ('5e3d0000-0000-4000-8000-000000000211', 'medico_base', 'Dr. Prueba Uno', null),
    ('5e3d0000-0000-4000-8000-000000000212', 'medico_base', 'Dra. Prueba Dos', null),
    ('5e3d0000-0000-4000-8000-000000000213', 'medico_base', 'Dr. Prueba Tres', null),
    ('5e3d0000-0000-4000-8000-000000000214', 'medico_base', 'Dra. Prueba Cuatro', null),
    ('5e3d0000-0000-4000-8000-000000000215', 'medico_base', 'Dr. Prueba Cinco', null),
    ('5e3d0000-0000-4000-8000-000000000216', 'medico_base', 'Dra. Prueba Seis', null),
    ('5e3d0000-0000-4000-8000-000000000221', 'residente', 'Residente Prueba Uno', null),
    ('5e3d0000-0000-4000-8000-000000000222', 'residente', 'Residente Prueba Dos', null),
    ('5e3d0000-0000-4000-8000-000000000223', 'residente', 'Residente Prueba Tres', null),
    ('5e3d0000-0000-4000-8000-000000000224', 'residente', 'Residente Prueba Cuatro', null),
    ('5e3d0000-0000-4000-8000-000000000225', 'residente', 'Residente Prueba Cinco', null),
    ('5e3d0000-0000-4000-8000-000000000226', 'residente', 'Residente Prueba Seis', null),
    ('5e3d0000-0000-4000-8000-000000000227', 'residente', 'Residente Prueba Siete', null),
    ('5e3d0000-0000-4000-8000-000000000228', 'residente', 'Residente Prueba Ocho', null),
    ('5e3d0000-0000-4000-8000-000000000229', 'residente', 'Residente Rotante Prueba', null)
  ) as v (id, tipo, nombre, usuario)
on conflict (id) do nothing;

insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select v.id::uuid, '5e3d0000-0000-4000-8000-000000000001', '5e3d0000-0000-4000-8000-000000000101',
       v.matricula, v.turno::public.turno_laboral, v.orden::smallint
  from (values
    ('5e3d0000-0000-4000-8000-000000000211', '99000011', 'matutino', 1),
    ('5e3d0000-0000-4000-8000-000000000212', '99000012', 'matutino', 2),
    ('5e3d0000-0000-4000-8000-000000000213', '99000013', 'matutino', 3),
    ('5e3d0000-0000-4000-8000-000000000214', '99000014', 'vespertino', 4),
    ('5e3d0000-0000-4000-8000-000000000215', '99000015', 'vespertino', 5),
    ('5e3d0000-0000-4000-8000-000000000216', '99000016', 'nocturno', 6)
  ) as v (id, matricula, turno, orden)
on conflict (personal_id) do nothing;

-- Residentes R1–R4 y un rotante (de otro hospital, con fecha de fin).
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado, rotante, fin_rotacion)
select v.id::uuid, '5e3d0000-0000-4000-8000-000000000001', '5e3d0000-0000-4000-8000-000000000101',
       v.matricula, v.grado, v.fin is not null, app.fecha_merida(now()) + v.fin
  from (values
    ('5e3d0000-0000-4000-8000-000000000221', '99100021', 'R1', null::integer),
    ('5e3d0000-0000-4000-8000-000000000222', '99100022', 'R1', null),
    ('5e3d0000-0000-4000-8000-000000000223', '99100023', 'R2', null),
    ('5e3d0000-0000-4000-8000-000000000224', '99100024', 'R2', null),
    ('5e3d0000-0000-4000-8000-000000000225', '99100025', 'R3', null),
    ('5e3d0000-0000-4000-8000-000000000226', '99100026', 'R3', null),
    ('5e3d0000-0000-4000-8000-000000000227', '99100027', 'R4', null),
    ('5e3d0000-0000-4000-8000-000000000228', '99100028', 'R4', null),
    ('5e3d0000-0000-4000-8000-000000000229', null, 'R2', 40)
  ) as v (id, matricula, grado, fin)
on conflict (personal_id) do nothing;

-- ── Guardias (0172) ─────────────────────────────────────────────────────────────
-- Cuatro guardias A–D en rotación desde hace 8 días de guardia: hoy cubre A (8 mod 4 = 0),
-- mañana B. Todo residente tiene guardia; el rotante está en B.
insert into public.guardias (id, unidad_id, servicio_id, nombre)
select v.id::uuid, '5e3d0000-0000-4000-8000-000000000001', '5e3d0000-0000-4000-8000-000000000101', v.nombre
  from (values ('5e3d0000-0000-4000-8000-000000000501', 'A'), ('5e3d0000-0000-4000-8000-000000000502', 'B'),
               ('5e3d0000-0000-4000-8000-000000000503', 'C'), ('5e3d0000-0000-4000-8000-000000000504', 'D')) v (id, nombre)
on conflict (id) do nothing;

insert into public.guardia_rotaciones (id, unidad_id, servicio_id, desde, orden) values
  ('5e3d0000-0000-4000-8000-000000000511', '5e3d0000-0000-4000-8000-000000000001',
   '5e3d0000-0000-4000-8000-000000000101', app.dia_de_guardia(now()) - 8,
   array['5e3d0000-0000-4000-8000-000000000501', '5e3d0000-0000-4000-8000-000000000502',
         '5e3d0000-0000-4000-8000-000000000503', '5e3d0000-0000-4000-8000-000000000504']::uuid[])
on conflict (id) do nothing;

insert into public.guardia_asignaciones (id, unidad_id, servicio_id, residente_id, guardia_id, desde)
select ('5e3d0000-0000-4000-8000-0000000005' || v.n)::uuid, '5e3d0000-0000-4000-8000-000000000001',
       '5e3d0000-0000-4000-8000-000000000101', v.residente::uuid, v.guardia::uuid, app.dia_de_guardia(now()) - 60
  from (values
    ('21', '5e3d0000-0000-4000-8000-000000000227', '5e3d0000-0000-4000-8000-000000000501'),
    ('22', '5e3d0000-0000-4000-8000-000000000223', '5e3d0000-0000-4000-8000-000000000501'),
    ('23', '5e3d0000-0000-4000-8000-000000000221', '5e3d0000-0000-4000-8000-000000000501'),
    ('24', '5e3d0000-0000-4000-8000-000000000228', '5e3d0000-0000-4000-8000-000000000502'),
    ('25', '5e3d0000-0000-4000-8000-000000000224', '5e3d0000-0000-4000-8000-000000000502'),
    ('26', '5e3d0000-0000-4000-8000-000000000229', '5e3d0000-0000-4000-8000-000000000502'),
    ('27', '5e3d0000-0000-4000-8000-000000000225', '5e3d0000-0000-4000-8000-000000000503'),
    ('28', '5e3d0000-0000-4000-8000-000000000222', '5e3d0000-0000-4000-8000-000000000503'),
    ('29', '5e3d0000-0000-4000-8000-000000000226', '5e3d0000-0000-4000-8000-000000000504')
  ) as v (n, residente, guardia)
on conflict (id) do nothing;


-- Dra. Prueba Seis de vacaciones: el rol la salta.
insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, nota) values
  ('5e3d0000-0000-4000-8000-000000000301', '5e3d0000-0000-4000-8000-000000000001',
   '5e3d0000-0000-4000-8000-000000000101', '5e3d0000-0000-4000-8000-000000000216', 'vacaciones',
   app.fecha_merida(now()) - 30, app.fecha_merida(now()) + 10, 'Primer periodo vacacional (prueba)'),
  -- Residente Prueba Tres (guardia A) de vacaciones: hoy falta en su guardia.
  ('5e3d0000-0000-4000-8000-000000000302', '5e3d0000-0000-4000-8000-000000000001',
   '5e3d0000-0000-4000-8000-000000000101', '5e3d0000-0000-4000-8000-000000000223', 'vacaciones',
   app.fecha_merida(now()) - 2, app.fecha_merida(now()) + 5, 'Vacaciones de residente (prueba)')
on conflict (id) do nothing;

-- De aquí en adelante actúa el jefe de prueba.
select set_config('request.jwt.claim.sub', '5e3d0000-0000-4000-8000-00000000a001', true) as semilla_actor \gset

-- ── Pacientes ──────────────────────────────────────────────────────────────────
-- n · nombre (de la serie) · NSS · agregado · edad · vía · detalle de vía · cama · días desde el
-- ingreso y hora · CIE-10 · comorbilidades · alergias (nulo = sin alergias conocidas; vacío = no
-- se preguntó) · anticoagulante · grave · estado y motivo · envío a 3.er nivel · médico de base
-- de consulta externa · Hb.
drop table if exists pg_temp.semilla_pacientes cascade;  -- (cascade: también semilla_ingresar)
create temp table semilla_pacientes (
  n int primary key, nss text, agregado text, edad int, via public.via_ingreso, via_detalle text,
  cama text, dias int, hora time, cie10 text, comorbilidades text[], alergias text[],
  anticoagulante text, grave text, estado public.estado_estancia, motivo text, envio_folio text,
  medico_ce uuid, hb numeric(4,1), estudios text[]
);
insert into semilla_pacientes values
  ( 1, '9900000001', '2F1944OR', 82, 'urgencias', null, '301-A', 0, '06:40', 'S72.0', '{hipertension,diabetes}', '{penicilina}', 'Rivaroxabán', null, 'recien_ingresado', null, null, null, 9.1, '{radiografia}'),
  ( 2, '9900000002', '1M1992OR', 34, 'urgencias', null, null, 0, '03:15', 'S82.6', '{}', null, null, null, 'recien_ingresado', null, null, null, null, '{radiografia}'),
  ( 3, '9900000003', '2F1968ES', 58, 'urgencias', null, '302-B', 2, '11:20', 'S52.5', '{tiroides}', null, null, null, 'listo_para_programar', null, null, null, 12.4, '{radiografia}'),
  ( 4, '9900000004', '1M1999OR', 27, 'urgencias', null, '303-A', 1, '22:05', 'S82.2', '{}', null, null, null, 'listo_para_programar', null, null, null, 14.2, '{radiografia,tac}'),
  ( 5, '9900000005', '1M1981OR', 45, 'urgencias', null, '304-A', 3, '09:00', 'S72.3', '{}', null, null, null, 'programado', null, null, null, 11.8, '{radiografia}'),
  ( 6, '9900000006', '3F1959PE', 67, 'urgencias', null, '304-B', 4, '16:30', 'S42.2', '{hipertension}', '{sulfas}', null, null, 'programado', null, null, null, 12.0, '{radiografia,tac}'),
  ( 7, '9900000007', '1M1974OR', 52, 'urgencias', null, '305-A', 9, '10:10', 'T84.6', '{diabetes}', null, null, null, 'en_evolucion', 'Infección de herida quirúrgica; antibiótico intravenoso', null, null, 8.7, '{radiografia}'),
  ( 8, '9900000008', '1M1952ES', 74, 'otro_servicio', 'Medicina Interna, cama MI-12', null, 5, '13:00', 'S32.4', '{cardiopatia,hipertension}', null, null, null, 'en_evolucion', 'Manejo conjunto con Medicina Interna; manejo conservador', null, null, 10.6, '{radiografia,tac}'),
  ( 9, '9900000009', '1M2003OR', 23, 'urgencias', null, '306-A', 0, '01:45', 'S72.3', '{}', null, null, 'Traumatismo craneoencefálico', 'recien_ingresado', null, null, null, 7.9, '{radiografia,tac}'),
  (10, '9900000010', '2F1957OR', 69, 'urgencias', null, '306-B', 6, '08:15', 'S72.1', '{hipertension,cardiopatia}', null, 'Enoxaparina', 'Tromboembolia pulmonar en manejo', 'en_evolucion', 'Tromboembolia pulmonar posquirúrgica', null, null, 9.6, '{radiografia,tac}'),
  (11, '9900000011', '2F1985OR', 41, 'urgencias', null, '307-A', 2, '12:30', 'S82.6', '{}', null, null, null, 'prealta', null, null, null, 11.2, '{radiografia}'),
  (12, '9900000012', '1M1963PE', 63, 'urgencias', null, '307-B', 3, '17:50', 'S52.5', '{diabetes}', null, null, null, 'prealta', null, null, null, 12.9, '{radiografia}'),
  (13, '9900000013', '1M1990OR', 36, 'urgencias', null, '308-A', 2, '19:40', 'S83.2', '{}', null, null, null, 'listo_para_alta', 'Operado ayer; buenas condiciones', null, null, 13.5, '{radiografia,rm}'),
  (14, '9900000014', '2F1971OR', 55, 'urgencias', null, '308-B', 5, '10:00', 'S42.0', '{}', '{aine}', null, null, 'listo_para_alta', null, null, null, 12.2, '{radiografia}'),
  (15, '9900000015', '2F1938ES', 88, 'urgencias', null, '309-A', 12, '07:30', 'S72.0', '{hipertension,tiroides}', null, null, null, 'alta_demorada', 'Sin ambulancia', null, null, 10.1, '{radiografia}'),
  (16, '9900000016', '1M1947OR', 79, 'urgencias', null, '309-B', 8, '14:45', 'S72.1', '{diabetes,hipertension}', null, 'Apixabán', null, 'alta_demorada', 'Familiar no ha acudido por el paciente', null, null, 10.8, '{radiografia}'),
  (17, '9900000017', '1M1977OR', 49, 'urgencias', null, '310-A', 4, '15:20', 'S32.0', '{}', null, null, null, 'en_evolucion', 'Espera de envío a tercer nivel (columna)', 'ENVIO-PRUEBA-0001', null, 13.1, '{radiografia,tac,rm}'),
  (18, '9900000018', '2F1960OR', 66, 'consulta_externa', null, '310-B', 1, '12:00', 'M16.1', '{hipertension}', null, null, null, 'listo_para_programar', null, null, '5e3d0000-0000-4000-8000-000000000212', 13.0, '{radiografia}'),
  (19, '9900000019', '1M1968OR', 58, 'urgencias', null, '311-A', 0, '05:10', 'T81.4', '{diabetes}', null, null, null, 'recien_ingresado', null, null, null, 11.0, '{radiografia}'),
  (20, '9900000020', '2F1949OR', 77, 'posquirurgico', null, '311-B', 1, '04:30', 'S72.0', '{hipertension,otra}', null, null, null, 'en_evolucion', 'Vigilancia neurovascular posquirúrgica', null, null, 9.4, '{radiografia}'),
  (21, '9900000021', '1M1965OR', 61, 'urgencias', null, '312-A', 10, '09:40', 'S72.1', '{cardiopatia}', null, null, null, 'listo_para_programar', null, null, null, 11.5, '{radiografia}'),
  (22, '9900000022', '2F1982ES', 44, 'urgencias', null, '312-B', 2, '20:10', 'S42.0', '{}', '{latex,aine}', null, null, 'listo_para_programar', null, null, null, 12.7, '{radiografia}'),
  (23, '9900000023', '1M1987OR', 39, 'urgencias', null, null, 0, '02:30', null, '{diabetes}', null, null, null, 'recien_ingresado', null, null, null, null, '{}'),
  (24, '9900000024', '2F1976PE', 50, 'urgencias', null, '313-A', 2, '18:00', 'S82.0', '{tiroides}', null, null, null, 'programado', null, null, null, 12.3, '{radiografia}');

-- Complemento diagnóstico (decisión del 30-nov): el diagnóstico como lo maneja el servicio. En
-- pantalla sale "CÓDIGO - Complemento". El 2 es un paciente "de antes" (código sin complemento:
-- se ve el código y su descripción y tiene el pendiente de escribirlo); el 23 dejó el código para
-- "Después" (solo complemento, con el pendiente de anotar el código). El lado de la tabla de
-- arriba (pares derecho, nones izquierdo) coincide con el que dice el texto.
-- Desde 1127 la base exige el complemento al ingresar, así que el 2 también ingresa con uno y,
-- ya ingresado, se le vacía (más abajo) para que quede como las estancias anteriores a la regla.
-- Desde 1137 la base también exige el código, así que el 23 ingresa con uno de paso (T14.2) y,
-- ya ingresado, se le quita (más abajo): queda como las estancias anteriores a esa regla.
drop table if exists pg_temp.semilla_complementos;
create temp table semilla_complementos (n int primary key, complemento text);
insert into semilla_complementos values
  (  1, 'Fractura subcapital de cadera izquierda, Garden IV'),
  (  2, 'Fractura de peroné distal derecho'),
  (  3, 'Fractura de radio distal izquierdo tipo Colles'),
  (  4, 'Fractura de diáfisis de tibia derecha expuesta, Gustilo II'),
  (  5, 'Fractura de diáfisis femoral izquierda'),
  (  6, 'Fractura de húmero proximal derecho en tres partes'),
  (  7, 'Infección de material de osteosíntesis de tibia izquierda'),
  (  8, 'Fractura de acetábulo derecho, pared posterior'),
  (  9, 'Fractura conminuta de diáfisis femoral izquierda'),
  ( 10, 'Fractura intertrocantérica de cadera derecha'),
  ( 11, 'Fractura de peroné distal izquierdo, Weber B'),
  ( 12, 'Fractura de radio distal derecho tipo Smith'),
  ( 13, 'Lesión de menisco medial de rodilla izquierda'),
  ( 14, 'Fractura de tercio medio de clavícula derecha'),
  ( 15, 'Fractura de cuello femoral izquierdo'),
  ( 16, 'Fractura pertrocantérea de cadera derecha'),
  ( 17, 'Fractura de L1 por estallamiento, sin déficit neurológico'),
  ( 18, 'Coxartrosis derecha grado IV'),
  ( 19, 'Infección de herida quirúrgica de tobillo izquierdo'),
  ( 20, 'Fractura de cuello femoral derecho'),
  ( 21, 'Fractura intertrocantérica de cadera izquierda'),
  ( 22, 'Fractura de clavícula derecha, tercio distal'),
  ( 23, 'Osteomielitis aguda de calcáneo izquierdo'),
  ( 24, 'Fractura transversa de rótula derecha'),
  (119, 'Fractura de peroné distal izquierdo'),
  (125, 'Fractura bimaleolar de tobillo derecho');

create or replace function pg_temp.semilla_clave(n int) returns uuid
language sql immutable as $$ select ('5e3d0000-0000-4000-8000-0000000c' || lpad(n::text, 4, '0'))::uuid $$;
create or replace function pg_temp.semilla_estancia(n int) returns uuid
language sql stable as $$ select id from public.estancias where clave_idempotencia = pg_temp.semilla_clave(n) $$;
create or replace function pg_temp.semilla_paciente(n int) returns uuid
language sql stable as $$ select paciente_id from public.estancias where clave_idempotencia = pg_temp.semilla_clave(n) $$;
-- Hora de Mérida de hace `dias` días (nunca en el futuro: la base rechaza ingresos futuros).
-- El tope "ahora − 10 min" nunca baja de la medianoche de hoy en Mérida: si no, entre las 00:00 y
-- las 00:10 una hora de "hoy" caía en el día anterior y los días del reingreso daban 11 y no 12
-- (falla según la hora; corregida el 29-nov-2026). Todas las fechas salen del mismo reloj y zona.
create or replace function pg_temp.semilla_hora(dias int, hora time) returns timestamptz
language sql stable as $$
  select least(((app.fecha_merida(now()) - dias)::timestamp + hora) at time zone 'America/Merida',
               greatest(now() - interval '10 minutes',
                        app.fecha_merida(now())::timestamp at time zone 'America/Merida'))
$$;

-- Antecedentes: la estancia previa del paciente 19 (para que su ingreso sea un reingreso) y el
-- paciente 25, egresado ayer. Claves 0119 y 0125; se ingresan, operan y egresan en días pasados.
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => pg_temp.semilla_clave(119), p_nombre_completo => 'Paciente Prueba 19',
    p_via_ingreso => 'urgencias', p_nss => '9900000019', p_agregado => '1M1968OR', p_edad_al_ingreso => 58,
    p_cama => '305-B', p_ingreso_en => pg_temp.semilla_hora(25, '10:00'), p_diagnostico_cie10 => 'S82.6', p_lado => 'izquierdo',
    p_diagnostico_texto => (select complemento from semilla_complementos where n = 119),
    p_comorbilidades => '{diabetes}', p_sin_alergias_conocidas => true);
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => pg_temp.semilla_clave(125), p_nombre_completo => 'Paciente Prueba 25',
    p_via_ingreso => 'urgencias', p_nss => '9900000025', p_agregado => '1M1980OR', p_edad_al_ingreso => 46,
    p_cama => '313-B', p_ingreso_en => pg_temp.semilla_hora(5, '11:00'), p_diagnostico_cie10 => 'S82.6', p_lado => 'derecho',
    p_diagnostico_texto => (select complemento from semilla_complementos where n = 125),
    p_sin_alergias_conocidas => true);
end $$;

-- Ingreso de uno de la tabla por la misma función que usa la app.
create or replace function pg_temp.semilla_ingresar(p semilla_pacientes) returns void
language plpgsql as $f$
begin
    perform app.fn_ingresar_paciente(
      p_clave_idempotencia => pg_temp.semilla_clave(p.n),
      p_nombre_completo => 'Paciente Prueba ' || lpad(p.n::text, 2, '0'),
      p_via_ingreso => p.via, p_via_ingreso_detalle => p.via_detalle,
      p_nss => p.nss, p_agregado => p.agregado, p_edad_al_ingreso => p.edad,
      p_cama => p.cama, p_ingreso_en => pg_temp.semilla_hora(p.dias, p.hora),
      p_diagnostico_cie10 => coalesce(p.cie10, 'T14.2'),
      p_diagnostico_texto => (select c.complemento from semilla_complementos c where c.n = p.n),
      p_comorbilidades => p.comorbilidades,
      p_comorbilidad_otra => case when 'otra' = any (p.comorbilidades) then 'Enfermedad renal crónica' end,
      p_alergias => coalesce(p.alergias, '{}'), p_sin_alergias_conocidas => p.alergias is null and p.n % 3 <> 0,
      p_anticoagulante => p.anticoagulante is not null, p_anticoagulante_detalle => p.anticoagulante,
      p_grave => p.grave is not null, p_grave_motivo => p.grave,
      p_estudios_imagen => p.estudios,
      p_envio_tercer_nivel => p.envio_folio is not null,
      p_envio_tercer_nivel_en => case when p.envio_folio is not null then pg_temp.semilla_hora(1, '12:00') end,
      p_envio_tercer_nivel_folio => p.envio_folio,
      p_lado => case when exists (select from public.cat_diagnosticos d
                                   where d.cie10 = app.normalizar_cie10(p.cie10) and d.admite_lado)
                     then (case when p.n % 2 = 0 then 'derecho' else 'izquierdo' end)::public.lado_diagnostico end,
      -- Consulta externa que se va a operar: con protocolo (la sugerencia de la vía es "no").
      p_requiere_protocolo => case when p.via = 'consulta_externa' then true end,
      -- Posquirúrgico (20): operó el Dr. Prueba Cinco en suplencia de la titular, Dra. Prueba Cuatro.
      p_cirujano_id => case when p.n = 20 then '5e3d0000-0000-4000-8000-000000000215'::uuid end,
      p_tratante_suplido => p.n = 20,
      p_medico_tratante_id => case when p.n = 20 then '5e3d0000-0000-4000-8000-000000000214'::uuid else p.medico_ce end,
      p_manejo_inicial => case when p.n in (1, 2, 9, 19, 23) then 'Inmovilización con férula; analgesia' end,
      p_tratamiento_requerido => case when p.n = 7 then 'Antibiótico intravenoso' end,
      -- Ingreso con "Ir al resumen": lo saltado queda como pregunta pendiente.
      p_sin_contestar => case when p.n = 23 then array['alergias', 'anticoagulante'] end);
end $f$;

-- Los internados, en orden (el rol asigna el médico tratante; repetir no lo avanza). El 19 entra
-- después de egresar su estancia previa (más abajo), para que la base lo vea como reingreso.
do $$
declare p semilla_pacientes;
begin
  for p in select * from semilla_pacientes where n <> 19 order by n loop
    perform pg_temp.semilla_ingresar(p);
    -- El 2, paciente "de antes" de 1127: código sin complemento. Ya no se puede ingresar así; se
    -- vacía aquí, directo y auditado (solo si lo tiene: otra corrida no escribe nada).
    if p.n = 2 then
      update public.estancias set diagnostico_texto = null
       where id = pg_temp.semilla_estancia(2) and diagnostico_texto is not null;
    end if;
    -- El 23, paciente "de antes" de 1137: complemento sin código (igual, solo si lo tiene).
    if p.n = 23 then
      update public.estancias set diagnostico_cie10 = null, lado = null
       where id = pg_temp.semilla_estancia(23) and diagnostico_cie10 is not null;
    end if;
    -- Lo que falte del diagnóstico (código o complemento) queda como pendiente, como en la app.
    perform app.fn_pendientes_diagnostico(pg_temp.semilla_estancia(p.n));
  end loop;
end $$;

-- ── Cirugías ───────────────────────────────────────────────────────────────────
-- Operados de ayer (cerradas), uno de urgencia, una de hace días con complicación, programadas
-- (sin fecha: la programación con quirófano y turno es del equipo B), en cola y una suspendida por
-- falta de material. Las dos de los pacientes en prealta se fechan en horas antes de "ahora"
-- (hace_horas) para que su reloj de 24 h siga corriendo a cualquier hora en que se siembre.
drop table if exists pg_temp.semilla_cirugias;
create temp table semilla_cirugias (
  id uuid primary key, n int, origen public.origen_cirugia, estado public.estado_cirugia,
  procedimiento text, dias int, entrada time, minutos int, sangrado public.sangrado_cirugia,
  sangrado_ml int, cirujano uuid, hace_horas int
);
insert into semilla_cirugias values
  ('5e3d0000-0000-4000-8000-00000000c101', 11, 'piso', 'realizada', 'RAFI de tobillo', null, null, 90, 'minimo', 80, '5e3d0000-0000-4000-8000-000000000211', 21),
  ('5e3d0000-0000-4000-8000-00000000c102', 12, 'piso', 'realizada', 'RAFI de húmero', null, null, 100, 'moderado', 150, '5e3d0000-0000-4000-8000-000000000213', 17),
  ('5e3d0000-0000-4000-8000-00000000c103', 13, 'piso', 'realizada', 'Artroscopia de rodilla', 1, '08:30', 75, 'minimo', 20, '5e3d0000-0000-4000-8000-000000000212', null),
  ('5e3d0000-0000-4000-8000-00000000c104', 14, 'piso', 'realizada', 'RAFI de clavícula', 3, '09:00', 90, 'minimo', 60, '5e3d0000-0000-4000-8000-000000000214', null),
  ('5e3d0000-0000-4000-8000-00000000c105', 20, 'urgencia', 'realizada', 'Hemiartroplastia de cadera', 1, '02:00', 120, 'importante', 450, '5e3d0000-0000-4000-8000-000000000215', null),
  ('5e3d0000-0000-4000-8000-00000000c106', 7, 'piso', 'realizada', 'Clavo centromedular de tibia', 8, '10:00', 120, 'moderado', 200, '5e3d0000-0000-4000-8000-000000000211', null),
  ('5e3d0000-0000-4000-8000-00000000c107', 10, 'piso', 'realizada', 'Clavo cefalomedular de fémur proximal', 5, '09:30', 110, 'moderado', 250, '5e3d0000-0000-4000-8000-000000000213', null),
  ('5e3d0000-0000-4000-8000-00000000c108', 15, 'piso', 'realizada', 'Hemiartroplastia de cadera', 10, '09:00', 120, 'moderado', 300, '5e3d0000-0000-4000-8000-000000000212', null),
  ('5e3d0000-0000-4000-8000-00000000c109', 16, 'piso', 'realizada', 'RAFI de cadera con tornillo dinámico (DHS)', 6, '11:00', 120, 'moderado', 250, '5e3d0000-0000-4000-8000-000000000214', null),
  ('5e3d0000-0000-4000-8000-00000000c110', 5, 'piso', 'programada', 'Clavo centromedular de fémur', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c111', 6, 'piso', 'programada', 'RAFI de húmero', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c112', 24, 'piso', 'programada', 'RAFI de rótula', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c113', 3, 'piso', 'en_cola', 'RAFI de húmero', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c114', 4, 'piso', 'en_cola', 'Clavo centromedular de tibia', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c115', 18, 'piso', 'en_cola', 'Artroplastia total de cadera', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c116', 22, 'piso', 'en_cola', 'RAFI de clavícula', null, null, null, null, null, null, null),
  ('5e3d0000-0000-4000-8000-00000000c117', 21, 'piso', 'suspendida', 'Clavo cefalomedular de fémur proximal', null, null, null, null, null, null, null);

insert into public.cirugias
  (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, solicitante_id,
   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_id, requiere_material, valoracion_preop, estado,
   veces_suspendida, cerrada_en, cerrada_por, cirujano_id, fue_la_planeada, procedimiento_realizado_id, sangrado,
   sangrado_ml, paciente_estable, entrada_quirofano, salida_quirofano, modalidad, notas)
select c.id, e.unidad_id, e.servicio_id, e.paciente_id, e.id, c.origen,
       greatest(e.ingreso_en, least(now(), e.ingreso_en + interval '2 hours')),
       '5e3d0000-0000-4000-8000-000000000225', e.diagnostico_cie10, e.diagnostico_texto, pr.id, true,
       case when e.edad_al_ingreso > 45 or cardinality(e.comorbilidades) > 0 then 'si' else 'no_requiere' end::public.valoracion_preop,
       c.estado, case when c.estado = 'suspendida' then 1 else 0 end,
       case when c.estado = 'realizada' then t.salida + interval '30 minutes' end,
       c.cirujano, c.cirujano, case when c.estado = 'realizada' then true end,
       case when c.estado = 'realizada' then pr.id end,
       c.sangrado, c.sangrado_ml, case when c.estado = 'realizada' then true end,
       t.entrada, t.salida,
       case when c.estado = 'realizada' then 'hospitalizacion' end::public.modalidad_cirugia,
       case when c.estado = 'suspendida' then 'Suspendida: material de osteosíntesis no disponible (prueba)' end
  from semilla_cirugias c
  join public.estancias e on e.id = pg_temp.semilla_estancia(c.n)
  join public.cat_procedimientos pr on pr.servicio_id = e.servicio_id and pr.nombre = c.procedimiento
  cross join lateral (
    select h.entrada, h.entrada + make_interval(mins => c.minutos) as salida
      from (select case when c.hace_horas is not null then now() - make_interval(hours => c.hace_horas)
                        else pg_temp.semilla_hora(c.dias, c.entrada) end as entrada) h) t
on conflict (id) do nothing;

-- Cirugía de la estancia previa del paciente 19 (antes de su egreso)
insert into public.cirugias
  (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, diagnostico_cie10,
   diagnostico_texto, procedimiento_planeado_id, estado, cerrada_en, cerrada_por, cirujano_id, fue_la_planeada, procedimiento_realizado_id,
   sangrado, sangrado_ml, paciente_estable, entrada_quirofano, salida_quirofano, modalidad)
select '5e3d0000-0000-4000-8000-00000000c119', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso',
       e.ingreso_en + interval '1 hour', e.diagnostico_cie10, e.diagnostico_texto, pr.id, 'realizada',
       pg_temp.semilla_hora(23, '12:00'), '5e3d0000-0000-4000-8000-000000000211', '5e3d0000-0000-4000-8000-000000000211', true, pr.id, 'minimo', 50,
       true, pg_temp.semilla_hora(23, '10:00'), pg_temp.semilla_hora(23, '11:30'), 'hospitalizacion'
  from public.estancias e
  join public.cat_procedimientos pr on pr.servicio_id = e.servicio_id and pr.nombre = 'RAFI de tobillo'
 where e.id = pg_temp.semilla_estancia(119)
on conflict (id) do nothing;

-- ── Egresos pasados ────────────────────────────────────────────────────────────
-- Directo (no por fn_egresar, que siempre egresa "ahora"); el disparador cierra el historial y
-- la auditoría lo registra. Solo si aún no están egresadas.
update public.estancias set egreso_en = pg_temp.semilla_hora(12, '12:00'), egreso_tipo = 'alta',
       egreso_medio = 'propios_medios'
 where id = pg_temp.semilla_estancia(119) and egreso_en is null;
update public.estancias set egreso_en = pg_temp.semilla_hora(1, '12:00'), egreso_tipo = 'alta',
       egreso_medio = 'ambulancia'
 where id = pg_temp.semilla_estancia(125) and egreso_en is null;

-- El paciente 19 regresa con infección posquirúrgica: reingreso detectado por la base (con su
-- médico tratante anterior, sin avanzar el rol).
do $$ begin
  perform pg_temp.semilla_ingresar(s) from semilla_pacientes s where s.n = 19;
  perform app.fn_pendientes_diagnostico(pg_temp.semilla_estancia(19));
end $$;

-- ── Lo del censo (0040–0043), por sus funciones ────────────────────────────────
-- Antes de fijar los estados: estas funciones recalculan "recién ingresado / listo para
-- programar" con el semáforo, y abajo se fijan los estados del escenario. Idempotente: claves
-- fijas en laboratorios y valoraciones, pendientes que ya existen abiertos, y salidas, "a cargo"
-- solo si faltan (cada UPDATE sube la versión de la estancia, aunque no cambie).
-- Los internados que no son "recién ingresado" tienen el protocolo completo: Hb (la de la
-- tabla), TP, plaquetas, glucosa del diabético, TSH del tiroideo, ECG, tele de tórax y VPO/VPA
-- aptas cuando se requieren. Los recién ingresados conservan sus pendientes automáticos.
create or replace function pg_temp.semilla_uuid(tipo text, n int) returns uuid
language sql immutable as $$ select md5('semilla:' || tipo || ':' || n)::uuid $$;

do $$
declare
  p semilla_pacientes;
  e public.estancias;
  completo boolean;
begin
  for p in select * from semilla_pacientes order by n loop
    select * into e from public.estancias where id = pg_temp.semilla_estancia(p.n);
    completo := p.estado <> 'recien_ingresado' and e.requiere_protocolo;
    if p.hb is not null then
      perform app.fn_capturar_laboratorios(
        p_estancia => e.id, p_hb => p.hb,
        p_tp_seg => case when completo then 12.5 end,
        p_plaquetas => case when completo then 240000 end,
        p_glucosa => case when completo and 'diabetes' = any (p.comorbilidades) then 145 end,
        p_tsh => case when completo and 'tiroides' = any (p.comorbilidades) then 2.4 end,
        p_tomado_en => least(e.ingreso_en + interval '1 hour', now()),
        p_clave_idempotencia => pg_temp.semilla_uuid('labs', p.n));
    end if;
    if completo then
      perform app.fn_completar_ingreso(e.id, p_protocolo => array['ecg', 'rx_lesion', 'rx_torax']);
      if e.edad_al_ingreso > 45 or cardinality(e.comorbilidades) > 0 then
        perform app.fn_capturar_valoracion(e.id, 'vpo',
          case when 'hipertension' = any (e.comorbilidades) then 'apto_con_recomendaciones' else 'apto' end::public.resultado_valoracion,
          app.fecha_merida(e.ingreso_en),
          p_riesgo => 'Goldman I',
          -- «Apto» va sin texto; si dejó indicaciones, es «Apto con recomendaciones» (0450).
          p_nota => case when 'hipertension' = any (e.comorbilidades) then 'Continuar antihipertensivo hasta la cirugía' end,
          p_clave_idempotencia => pg_temp.semilla_uuid('vpo', p.n));
      end if;
      -- La VPA, para todos los del protocolo (0598); la VPO, solo con la regla de edad o crónicas.
      perform app.fn_capturar_valoracion(e.id, 'vpa',
        case when e.edad_al_ingreso > 75 then 'apto_con_recomendaciones' else 'apto' end::public.resultado_valoracion,
        app.fecha_merida(e.ingreso_en), p_riesgo => 'ASA II',
        p_nota => case when e.edad_al_ingreso > 75 then 'Manejo cuidadoso de líquidos; vigilar presión arterial' end,
        p_clave_idempotencia => pg_temp.semilla_uuid('vpa', p.n));
    end if;
  end loop;

  -- Pendientes manuales rápidos (si ya están abiertos, la función devuelve el mismo)
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(1), 'otro', 'Ecocardiograma (lo pidió medicina interna)');
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(7), 'curacion');
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(10), 'donadores');
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(20), 'rx_control');
  -- «Actualizar laboratorios» detiene el protocolo (0640: un solo juez): va en uno que aún lo completa.
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(19), 'actualizar_labs');


  -- Manejo conjunto con Medicina Interna (0556: una marca, no un pendiente), con su actualización de hoy
  if not exists (select from public.manejos_conjuntos
                  where estancia_id = pg_temp.semilla_estancia(8)) then
    perform app.fn_manejo_conjunto(pg_temp.semilla_estancia(8), 'Medicina Interna', 'Descompensación cardiaca',
                                   'pasa', pg_temp.semilla_uuid('manejo_conjunto', 8));
  end if;
  perform app.fn_actualizacion_diaria(pg_temp.semilla_estancia(8), 'sigue_igual',
    'Estable; interna ajusta diurético (prueba)', pg_temp.semilla_uuid('actualizacion', 8));

  -- Ronda 2: catálogo de camas censables del piso (24: 301-A a 312-B; la 313-A del paciente 24
  -- queda como cama escrita a mano, no censable), una tarea libre del jefe (nueva para el equipo)
  -- y un ingreso retirado por error (no cuenta en nada).
  perform app.fn_alta_camas(array(select lpad(c::text, 3, '0') || '-' || l
                                    from generate_series(301, 312) c cross join unnest(array['A', 'B']) l
                                   order by 1));
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(3), 'otro', 'Solicitar interconsulta a Hematología');
  perform app.fn_ingresar_paciente(
    p_clave_idempotencia => pg_temp.semilla_clave(126), p_nombre_completo => 'Paciente Prueba 26',
    p_via_ingreso => 'urgencias', p_nss => '9900000026', p_agregado => '1M1975OR', p_edad_al_ingreso => 51,
    p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Captura duplicada (prueba)',
    p_sin_alergias_conocidas => true);
  if exists (select from public.estancias where id = pg_temp.semilla_estancia(126) and invalidada_en is null) then
    perform app.fn_retirar_por_error(pg_temp.semilla_estancia(126), 'Captura duplicada del paciente 2 (prueba)');
  end if;

  -- Laboratorio especial pedido por anestesia al posoperado de cadera
  perform app.fn_crear_pendiente(pg_temp.semilla_estancia(20), 'lab_especial', 'Tiempos de coagulación');

  -- Preparación para mañana de dos programados (la fecha se fija una sola vez); el ayuno de uno ya está
  if not exists (select from public.cirugia_preparacion where cirugia_id = '5e3d0000-0000-4000-8000-00000000c110') then
    perform app.fn_preparar_cirugia('5e3d0000-0000-4000-8000-00000000c110', app.fecha_merida(app.guardia_desde()) + 1);
  end if;
  if not exists (select from public.cirugia_preparacion where cirugia_id = '5e3d0000-0000-4000-8000-00000000c112') then
    perform app.fn_preparar_cirugia('5e3d0000-0000-4000-8000-00000000c112', app.fecha_merida(app.guardia_desde()) + 1);
  end if;
  perform app.fn_marcar_preparacion('5e3d0000-0000-4000-8000-00000000c110', 'ayuno');

  -- Salida de los operados (una por cirugía; el estado final lo fija la sección de abajo)
  for p in select s.* from semilla_pacientes s where s.n in (7, 10, 11, 12, 13, 14, 15, 16, 20) order by s.n loop
    if not exists (select from public.salidas_operado where estancia_id = pg_temp.semilla_estancia(p.n)) then
      perform app.fn_salida_operado(pg_temp.semilla_estancia(p.n),
        case when p.estado = 'prealta' then 'prealta' when p.estado = 'en_evolucion' then 'en_evolucion'
             else 'alta' end::public.salida_operado,
        case when p.estado = 'en_evolucion' then p.motivo end);
    end if;
  end loop;
end $$;

-- ── Ronda 3: laboratorios personalizados y adjuntos (0076–0079) ───────────────
-- Laboratorios con nombre, valor y unidad libres (claves fijas: idempotente). Adjuntos con
-- metadatos FICTICIOS y SIN archivo real: la fila de archivos queda confirmada con el SHA-256
-- de un texto fijo (no hay objeto en Storage; abrirlo en un Supabase local no firma nada).
-- Nunca una imagen real.
do $$
declare
  r jsonb;
  adj record;
begin
  perform app.fn_agregar_laboratorio(pg_temp.semilla_estancia(8), 'NT-proBNP', '1450', 'pg/mL',
    p_tomado_en => least(now(), greatest(app.guardia_desde() + interval '30 minutes', now() - interval '6 hours')),
    p_clave_idempotencia => pg_temp.semilla_uuid('lab_libre', 1));
  perform app.fn_agregar_laboratorio(pg_temp.semilla_estancia(3), 'Anticuerpos antinucleares', '1:160', null,
    p_tomado_en => (select least(ingreso_en + interval '3 hours', now()) from public.estancias where id = pg_temp.semilla_estancia(3)),
    p_clave_idempotencia => pg_temp.semilla_uuid('lab_libre', 2));
  perform app.fn_agregar_laboratorio(pg_temp.semilla_estancia(1), 'Troponina I', '< 0.01', 'ng/mL',
    p_tomado_en => (select least(ingreso_en + interval '2 hours', now()) from public.estancias where id = pg_temp.semilla_estancia(1)),
    p_clave_idempotencia => pg_temp.semilla_uuid('lab_libre', 3));

  for adj in
    select * from (values
      (9, 'estudio'::public.tipo_archivo, 'tac'::public.modalidad_estudio, 'Cráneo simple', null::text, 'image/jpeg', 412000::bigint, null::smallint),
      (20, 'estudio', 'rx', 'Cadera derecha AP', null, 'image/jpeg', 356000, null),
      (8, 'documento', null, null, 'Valoración de Medicina Interna (manuscrita)', 'application/pdf', 734000, 2)
    ) v (n, tipo, modalidad, descripcion, titulo, mime, bytes, paginas)
  loop
    if not exists (select from public.adjuntos j
                    where j.estancia_id = pg_temp.semilla_estancia(adj.n)
                      and coalesce(j.descripcion, j.titulo) = coalesce(adj.descripcion, adj.titulo)) then
      r := app.fn_reservar_adjunto(pg_temp.semilla_estancia(adj.n), adj.tipo, adj.mime, adj.bytes,
             p_modalidad => adj.modalidad, p_descripcion => adj.descripcion, p_titulo => adj.titulo,
             p_paginas => adj.paginas);
      update public.archivos
         set subido_en = now(), sha256 = sha256(convert_to('semilla: adjunto ficticio ' || adj.n, 'UTF8'))
       where id = (r ->> 'archivo_id')::uuid;
    end if;
  end loop;
end $$;

-- ── Estados y hemoglobina ──────────────────────────────────────────────────────
-- Los de juicio clínico (en evolución, prealta, listo para alta, alta demorada) van marcados a
-- mano; listo para programar y programado son de los que deduce el sistema.
update public.estancias e
   set estado = s.estado,
       estado_manual = s.estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada'),
       estado_motivo = s.motivo
  from semilla_pacientes s
 where e.id = pg_temp.semilla_estancia(s.n) and e.egreso_en is null
   and (e.estado, e.estado_motivo) is distinct from (s.estado, s.motivo);

update public.estancias e
   set hb_ultima = s.hb, hb_ultima_en = e.ingreso_en + interval '1 hour'
  from semilla_pacientes s
 where e.id = pg_temp.semilla_estancia(s.n) and s.hb is not null
   and e.hb_ultima is distinct from s.hb;

-- ── Entregas de guardia (0185) ─────────────────────────────────────────────────
-- De guardia a guardia, según la rotación: la de ayer en la mañana (C → D, la cerró una
-- residente de la C) y la de hoy (D → A, la cerró un residente de la D). Quien tocó el botón es
-- solo un dato de auditoría. La base pone las guardias (disparador de 0177).
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                     pacientes, secciones, entregada_en, cierre_fuera_del_relevo)
select '5e3d0000-0000-4000-8000-000000000001', '5e3d0000-0000-4000-8000-000000000101',
       pg_temp.semilla_uuid('entrega', v.n), app.guardia_desde() - make_interval(days => 2 - v.n), v.por::uuid, v.pacientes,
       v.secciones::jsonb, v.en, false
  from (values
    (1, app.guardia_desde() - interval '1 day' + interval '9 minutes', '5e3d0000-0000-4000-8000-000000000225',
     22, '{"ingresos": 3, "posoperados": 2, "altas": 2, "prealtas": 1, "detenidos": 0, "laboratorios": 4}'),
    (2, least(now() - interval '1 minute', app.guardia_desde() + interval '12 minutes'),
     '5e3d0000-0000-4000-8000-000000000226',
     24, '{"ingresos": 4, "posoperados": 3, "altas": 2, "prealtas": 2, "detenidos": 1, "laboratorios": 5}')
  ) v (n, en, por, pacientes, secciones)
on conflict (servicio_id, clave_idempotencia) do nothing;

-- ── Fin ────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claim.sub', '', true) as semilla_actor,
       set_config('app.navegador', '', true) as semilla_navegador \gset
