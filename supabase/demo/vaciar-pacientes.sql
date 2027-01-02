-- Vacía el piso de STAGING de pacientes: deja la base como recién instalada y configurada, sin un
-- solo paciente, para empezar a probar los flujos desde cero (Ángel, 5 dic: «déjame limpia la
-- bitácora, déjame limpio el piso sin ningún paciente»; «déjame los residentes, los médicos de base,
-- mis configuraciones del piso y todo eso»). Lo corre scripts/demo.sh vaciar (en staging:
-- accion=vaciar con una corrida= nueva en supabase/demo/EJECUTAR), en UNA transacción.
--
-- Es un GUION DE OPERADOR, no código de la app: la regla «sin delete desde la app» no aplica aquí
-- (igual que supabase/demo/retirar.sql, que también es de operador). La app sigue sin poder borrar;
-- este guion borra con el rol dueño de las tablas, solo desde scripts/demo.sh, solo en local o en
-- staging (la huella de supabase/demo/staging.sha256 la comprueba el workflow), nunca en producción.
--
-- Qué borra, en TODAS las unidades y servicios de la base (lo de la demo y lo capturado a mano):
--   * pacientes, estancias y todo lo que cuelga de ellos (pendientes con sus ciclos, prioridades,
--     tomas, solicitudes, aplazamientos; laboratorios y baterías; valoraciones y su cierre; formatos
--     emitidos; altas iniciadas y diferidas; manejos conjuntos; esperas de cama; salidas; cambios de
--     servicio; cirugías, su preparación e incapacidades; adjuntos y la fila de sus archivos);
--   * el historial operativo ligado a pacientes, para que los contadores arranquen en cero: entregas
--     de guardia, acuses y pedidas; fotos diarias de ocupación; presencias del modo pendientes; el
--     turno del rol de tratantes; turnos de consulta; tokens de cirugía; la bitácora de lecturas
--     (impresos y exportaciones de datos de pacientes);
--   * de las tablas que mezclan, solo lo de pacientes: avisos (notificaciones) que apuntan a lo
--     borrado o a un paciente y sus mensajes salientes; vínculos de Telegram de pacientes;
--   * de la bitácora de cambios (auditoria.cambios), las filas de las tablas vaciadas y de los
--     registros borrados. La cadena de hashes de cada servicio se VUELVE A ENCADENAR desde la primera
--     fila borrada (posición, hash previo y hash), de modo que auditoria.verificar_cadena sigue en
--     verde; las filas que se conservan mantienen su contenido y su hora, cambian su posición y hash.
--   * Mensajes «en vivo» (realtime.messages del tema en-vivo:*), si el rol puede borrarlos; si no,
--     solo avisa: son señales sin datos de pacientes que Supabase purga solo a los pocos días.
--   * Los OBJETOS de Storage (fotos, estudios, documentos) no se borran desde SQL: Supabase pide
--     hacerlo por su API para que el archivo desaparezca de verdad. Después de confirmar, scripts/
--     demo.sh borra por la API los objetos de los buckets clínicos (evidencia, snapshots, temporal,
--     respaldos) que ya no tienen fila en public.archivos. El bucket «identidad» (logos) no se toca.
-- Qué conserva intacto: unidades, servicios, personal (residentes, médicos de base, jefe,
-- suplencias), cuentas, PIN, passkeys, sesiones de dispositivo, enlaces de acceso, camas, guardias,
-- rotaciones y asignaciones de guardia, ausencias, catálogos, configuración y banderas, identidad de
-- la unidad, preferencias de vista y la bitácora de accesos (eventos_acceso). La lista completa,
-- tabla por tabla, está abajo (vaciar_clase) y en docs/estado/reportes/v6-vaciar-pacientes.md.
--
-- Cómo actúa:
--   1. Clasifica CADA tabla de public, privado, auditoria y app. Una tabla nueva que nadie
--      clasificó: si tiene llave de paciente (estancia_id, paciente_id, pendiente_id, cirugia_id o
--      llave foránea a una tabla vaciada) se vacía; si no, se conserva (y se verifica que no cambie).
--      Lo dice en el registro. Con vaciar_estricto=1 (las pruebas locales) una tabla sin clasificar
--      detiene todo.
--   2. Toma candados: las tablas que se vacían, en modo que impide escribir (SHARE ROW EXCLUSIVE);
--      las que se conservan, en SHARE (se pueden leer, no escribir). Así los conteos de antes y
--      después son de la misma foto y nada se cuela a la mitad. La app espera unos segundos.
--   3. Cuenta filas de todas las tablas (antes), apaga dentro de la transacción los disparadores de
--      las tablas que toca (inmutabilidad, bitácora, «en vivo», reglas de egreso: el borrado no es una
--      operación de la app), borra y vuelve a encadenar, y los enciende otra vez. DDL transaccional:
--      si algo falla, todo vuelve como estaba, disparadores incluidos.
--   4. Cuenta otra vez (después), imprime la tabla de conteos y VERIFICA: ninguna fila en las tablas
--      vaciadas (pacientes, estancias, pendientes…), nada de pacientes en las mezcladas, el mismo
--      conteo en cada tabla que se conserva, las cadenas de la bitácora íntegras y todos los
--      disparadores como estaban. Cualquier diferencia: excepción y ROLLBACK.
-- Idempotente: sobre un piso ya vacío no borra nada y las verificaciones pasan igual.
-- No vuelve a sembrar nada: supabase/demo/sembrar.sql queda para una corrida manual futura.

-- Parámetros de la corrida (variables de psql que pasa scripts/demo.sh; sin ellas, error de sintaxis
-- y no corre nada) y límites de tiempo. El encadenado de la bitácora puede tomar un rato en staging.
select set_config('gestor.demo', :'demo_entorno', true) as demo_entorno_fijado,
       set_config('gestor.demo_corrida', :'demo_corrida', true) as demo_corrida_fijada,
       set_config('gestor.vaciar_estricto', :'vaciar_estricto', true) as vaciar_estricto_fijado,
       set_config('statement_timeout', '600s', true) as demo_tiempo,
       set_config('lock_timeout', '15s', true) as demo_candado,
       set_config('client_min_messages', 'notice', true) as demo_mensajes \gset

do $$
begin
  if coalesce(current_setting('gestor.demo', true), '') not in ('local', 'staging') then
    raise exception 'Solo con scripts/demo.sh (falta gestor.demo)' using errcode = '42501';
  end if;
  if coalesce(current_setting('gestor.demo_corrida', true), '') !~ '^[1-9][0-9]?$' then
    raise exception 'Número de corrida inválido (1 a 99)' using errcode = '22023';
  end if;
  -- Red de seguridad, además de la huella de staging: una base con cientos de internamientos que
  -- no son de la demo está en uso de verdad y no se vacía.
  if (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
       where coalesce(p.nss, '') !~ '^99[0-9]{2}7[0-9]{5}$') > 300 then
    raise exception 'La base tiene más de 300 internamientos que no son de la demo: parece en uso real'
      using errcode = '42501';
  end if;
end $$;

-- ── 1. Clasificación ──────────────────────────────────────────────────────────
-- clase: vaciar (todas las filas) · parcial (solo lo de pacientes; ver filtros en el paso 3) ·
-- conservar (intacta, mismo conteo).
create temp table vaciar_clase (tabla text primary key, clase text not null, motivo text not null);
insert into vaciar_clase (tabla, clase, motivo) values
  -- Pacientes y estancias
  ('public.pacientes', 'vaciar', 'pacientes'),
  ('public.pacientes_agregados_cambiados', 'vaciar', 'cambios de agregado del paciente'),
  ('public.estancias', 'vaciar', 'internamientos'),
  ('public.estancia_estados', 'vaciar', 'historia de estados de la estancia'),
  ('public.estancia_egresos_deshechos', 'vaciar', 'egresos deshechos'),
  ('public.esperas_de_cama', 'vaciar', 'esperas de cama (urgencias, recuperación)'),
  ('public.camas_por_aclarar', 'vaciar', 'camas anotadas en alguien de otro servicio'),
  ('public.salidas_de_unidad', 'vaciar', 'fuera de la unidad'),
  ('public.salidas_operado', 'vaciar', 'salidas a quirófano'),
  ('public.cambios_de_servicio', 'vaciar', 'otro servicio / cambio de servicio'),
  ('public.altas_iniciadas', 'vaciar', 'altas iniciadas'),
  ('public.altas_diferidas', 'vaciar', 'altas diferidas'),
  ('public.manejos_conjuntos', 'vaciar', 'manejos conjuntos'),
  ('public.protocolo_inicios', 'vaciar', 'protocolos iniciados'),
  ('public.pase_vistos', 'vaciar', 'pase de visita: vistos'),
  ('public.entrega_vigilar', 'vaciar', 'entrega: pacientes a vigilar'),
  -- Pendientes y su ciclo
  ('public.pendientes', 'vaciar', 'pendientes'),
  ('public.pendiente_actualizaciones', 'vaciar', 'bitácora de pendientes'),
  ('public.pendiente_aplazamientos', 'vaciar', 'aplazamientos (modo pendientes)'),
  ('public.pendiente_asignaciones', 'vaciar', 'asignaciones de pendientes'),
  ('public.pendiente_envios', 'vaciar', 'claves de envío de «Agregar pendiente» (doble toque)'),
  ('public.pendiente_prioridades', 'vaciar', 'prioritarios del jefe'),
  ('public.pendiente_resultados', 'vaciar', 'resultado con que se cerró cada pendiente (batería o valoración)'),
  ('public.pendiente_resultados_agregados', 'vaciar', 'resultado agregado después al laboratorio especial (quién y cuándo)'),
  ('public.pendiente_donadores', 'vaciar', 'cuántos paquetes llegaron de los donadores (quién y cuándo)'),
  ('public.pendiente_series', 'vaciar', 'pendientes que se repiten'),
  ('public.pendiente_serie_vueltas', 'vaciar', 'vueltas de los pendientes que se repiten'),
  ('public.pendiente_serie_cambios', 'vaciar', 'cambios de los pendientes que se repiten'),
  ('public.pendiente_solicitudes', 'vaciar', 'solicitudes (segundo tiempo, folios)'),
  ('public.pendiente_tomas', 'vaciar', 'tomas de pendientes'),
  ('public.pendientes_vistos', 'vaciar', 'pendientes vistos'),
  ('public.prioridad_avisos_vistos', 'vaciar', 'avisos de prioritarios vistos'),
  ('public.prioridad_no_se_pudo', 'vaciar', 'prioritarios que no se pudieron'),
  ('public.programar_detenciones', 'vaciar', '«Programar»: lo detiene'),
  ('public.protocolo_excepciones', 'vaciar', 'programar sin protocolo completo (camino 2)'),
  ('public.programaciones_directas', 'vaciar', '«Programar sin protocolo quirúrgico», directo a Quirófano (1509)'),
  ('public.labs_alterados_excepciones', 'vaciar', 'programar de todos modos con laboratorios alterados (0960)'),
  ('public.programar_eventos', 'vaciar', '«Programar»: eventos'),
  ('public.pendientera_presencias', 'vaciar', 'presencia y relevos del modo pendientes'),
  -- Laboratorios, valoraciones, formatos, archivos
  ('public.laboratorios', 'vaciar', 'laboratorios'),
  ('public.laboratorios_personalizados', 'vaciar', 'laboratorios personalizados'),
  ('public.laboratorios_del_texto', 'vaciar', 'de qué texto salió cada laboratorio que se pasó a mano (1433)'),
  ('public.baterias_laboratorio', 'vaciar', 'baterías capturadas'),
  ('public.valoraciones', 'vaciar', 'valoraciones'),
  ('public.valoracion_vueltas', 'vaciar', 'vueltas de valoración'),
  ('public.valoracion_pedidos', 'vaciar', 'pedidos de valoración'),
  ('public.valoracion_pelotas', 'vaciar', 'la pelota de la valoración'),
  ('public.valoracion_decisiones', 'vaciar', 'decisiones del jefe sobre valoraciones'),
  ('public.formatos_emitidos', 'vaciar', 'formatos emitidos (folios)'),
  ('public.adjuntos', 'vaciar', 'fotos y documentos adjuntos'),
  ('public.miniaturas_de_adjuntos', 'vaciar', 'miniaturas de las fotos adjuntas'),
  ('public.archivos', 'vaciar', 'filas de archivos (todas clínicas; objetos: por la API)'),
  -- Quirófano
  ('public.cirugias', 'vaciar', 'cirugías'),
  ('public.procedimiento_correcciones', 'vaciar', 'procedimientos corregidos: qué decían (Quirófano, 1498)'),
  ('public.cirugia_preparacion', 'vaciar', 'preparación de cirugía'),
  ('public.incapacidades', 'vaciar', 'incapacidades'),
  ('privado.tokens_recurso', 'vaciar', 'tokens de cierre de cirugía y de proveedor'),
  ('public.solicitudes_material', 'vaciar', 'material de osteosíntesis pedido para cada cirugía (Quirófano, 0850)'),
  -- 0900 · Quirófano: la programación.
  ('public.programaciones_quirofano', 'vaciar', 'ocupación de las salas: cirugías programadas (Quirófano, 0900)'),
  ('public.programacion_cambios', 'vaciar', 'historial de la programación: quién movió qué (Quirófano, 0900)'),
  ('public.cola_orden', 'vaciar', 'acomodo a mano de las colas por programar (Quirófano, 0900)'),
  -- 0985 · Quirófano: la junta de la colegiada (E4B): lo que nombra pacientes o apunta a cirugías.
  ('public.colegiada_compromisos', 'vaciar', 'compromisos de la junta: a veces de una cirugía programada (Quirófano, 0985)'),
  ('public.colegiada_suspendidas_mano', 'vaciar', 'suspendidas de otros servicios anotadas a mano: pacientes (Quirófano, 0985)'),
  ('public.colegiada_solicitudes_cambio', 'vaciar', 'solicitudes de cambio tras el cierre: cirugías y pacientes (Quirófano, 0985)'),
  -- 1121 · Quirófano: las cirugías pendientes de programar de cada servicio del hospital (E4K).
  ('public.colegiada_pendientes', 'vaciar', 'cirugías pendientes de programar en la colegiada: pacientes (Quirófano, 1121)'),
  -- 1150 · Quirófano: la mesa de la colegiada (bloques).
  ('public.mesa_bloqueos', 'vaciar', 'lugares bloqueados por un movimiento por autorizar: cirugías (Quirófano, 1150)'),
  ('public.mesa_cirugia_datos', 'vaciar', 'requisitos, donadores y duración de cada cirugía de la cola: pacientes (Quirófano, 1150)'),
  ('public.mesa_peticiones', 'vaciar', '«Pedir este lugar» entre servicios: cirugías (Quirófano, 1150)'),
  ('public.mesa_prestamos', 'vaciar', 'espacios de salas propias prestados a la mesa, con la programación que los toma: cirugías (Quirófano, 1200)'),
  ('public.mesa_registro', 'vaciar', 'registro de la mesa (acta y programación oficial): cirugías (Quirófano, 1150)'),
  ('public.mesa_liberaciones', 'vaciar', 'programación oficial liberada: la copia de cada día lleva pacientes (1245)'),
  ('privado.oficial_enlaces', 'vaciar', 'enlaces públicos de la programación oficial del día: abren pacientes (1334)'),
  ('privado.programacion_enlaces', 'vaciar', 'las direcciones públicas de la programación y de la colegiada: abren pacientes (1394, 1415)'),
  ('public.mesa_anestesiologos', 'vaciar', 'anestesiólogo por sala y turno o de una cirugía de la programación (1245)'),
  ('public.cirugias_otros_servicios', 'vaciar', 'cirugías de otros servicios del hospital: pacientes (Quirófano, 0900)'),
  ('public.solicitudes_externa', 'vaciar', 'solicitudes de cirugía de consulta externa con su protocolo (Quirófano, 0890)'),
  -- 0930 · Quirófano: publicar el día y sus impresos.
  ('public.publicaciones_dia', 'vaciar', 'programación publicada de cada día con la hoja del día: pacientes (Quirófano, 0930)'),
  ('public.impresos_quirofano', 'vaciar', 'hojas del día y quirúrgicas impresas: pacientes (Quirófano, 0930)'),
  ('public.cirugia_suspensiones', 'vaciar', 'cirugías suspendidas o canceladas con su causa (Quirófano, 0940)'),
  ('public.solicitud_externa_estudios', 'vaciar', 'fechas de estudios que se actualizaron en una solicitud de consulta externa (Quirófano, 1416)'),
  ('public.cirugia_cierres_anulados', 'vaciar', 'cierres de cirugía que anuló el jefe, con lo que decían (Quirófano, 1260)'),
  ('public.cirugia_material_usado', 'vaciar', 'material que se usó en cada cirugía cerrada (Quirófano, 0940)'),
  -- 1283 y 1288 · Material: el pedido y lo usado (los contratos y el catálogo se conservan).
  ('public.solicitud_material_pedidos', 'vaciar', 'pedidos de material hechos con el panel: folio y observaciones (1283)'),
  ('public.solicitud_material_opciones', 'vaciar', 'opciones 1–3 de cada pedido de material (1283)'),
  ('public.solicitud_material_renglones', 'vaciar', 'piezas y juegos de cada opción pedida (1283)'),
  ('public.solicitud_material_claves', 'vaciar', 'claves de cada pedido con quién las trae y su respuesta (1283)'),
  ('public.material_usado', 'vaciar', 'qué opción de material se usó en cada cirugía (1288)'),
  ('public.material_usado_renglones', 'vaciar', 'piezas usadas en cada cirugía con sus medidas (1288)'),
  ('public.material_usado_costos', 'vaciar', 'contrato y precio del día de cada pieza usada (1288)'),
  ('public.cirugia_urgencias', 'vaciar', 'cirugías de urgencia: registro de la petición y su guardia (Quirófano, 0950)'),
  ('public.programaciones_guardadas', 'vaciar', 'copia fija de cada día de «Mi servicio», con sus pacientes (1470)'),
  ('public.colegiadas_guardadas', 'vaciar', 'copia fija de cada colegiada, con sus pacientes (1470)'),
  -- Historial operativo (contadores en cero)
  ('public.entregas_guardia', 'vaciar', 'entregas de guardia'),
  ('public.acuses_entrega', 'vaciar', 'acuses de entrega'),
  ('public.entregas_pedidas', 'vaciar', 'entregas pedidas por el jefe'),
  ('public.fotos_ocupacion', 'vaciar', 'fotos diarias de ocupación'),
  ('public.censos_diarios', 'vaciar', 'historial de censos: copias congeladas del censo de cada día (0680)'),
  ('public.exportaciones_censos', 'vaciar', 'exportaciones del historial de censos (0691): van con las copias que cubren'),
  ('public.depuraciones_censos', 'vaciar', 'depuraciones del historial de censos (0691): van con el historial que se vacía'),
  ('public.rol_tratante', 'vaciar', 'turno del rol de tratantes (el siguiente vuelve al primero)'),
  ('public.atencion_casos', 'vaciar', 'lo que piden los pacientes a jefatura (1439)'),
  ('public.atencion_comprobantes', 'vaciar', 'comprobantes de incapacidad de los pacientes (1440)'),
  ('public.atencion_quejas', 'vaciar', 'quejas de pacientes y su solicitud de cambio de médico (1451)'),
  ('public.atencion_fechas_vistas', 'vaciar', 'qué fecha de su cirugía ya vio cada paciente (1456)'),
  ('privado.atencion_piso_dicho', 'vaciar', 'lo último que se le enseñó a cada familiar en «Mi paciente está en piso» (1458)'),
  ('public.atencion_personas', 'vaciar', 'pacientes que usan su entrada: afiliación, CURP y teléfono (1439)'),
  ('public.turnos', 'vaciar', 'turnos de consulta (NSS y nombre)'),
  ('public.turnos_jornadas', 'vaciar', 'jornadas de turnos (contador del día)'),
  ('auditoria.lecturas', 'vaciar', 'bitácora de lecturas (impresos y exportaciones de pacientes)'),
  -- Mezcladas: solo lo de pacientes
  ('public.notificaciones', 'parcial', 'avisos que apuntan a pacientes o a lo borrado'),
  ('public.mensajes_salientes', 'parcial', 'mensajes de esos avisos o a pacientes'),
  ('public.telegram_vinculos', 'parcial', 'vínculos de Telegram de pacientes'),
  ('auditoria.cambios', 'parcial', 'bitácora: filas de tablas vaciadas y registros borrados; se reencadena'),
  ('auditoria.cadenas', 'parcial', 'cabeza de cada cadena: se reescribe (mismo número de filas)'),
  -- Se conservan
  ('public.unidades', 'conservar', 'unidades (identidad, logos, estilo del censo)'),
  ('public.servicios', 'conservar', 'servicios'),
  ('public.configuracion_servicio', 'conservar', 'configuración del piso y banderas'),
  ('public.configuracion_historial', 'conservar', 'historial de la configuración'),
  ('public.personal', 'conservar', 'personal'),
  ('public.residentes', 'conservar', 'residentes'),
  ('public.jefes', 'conservar', 'jefes de servicio'),
  ('public.rotaciones_residente', 'conservar', 'periodos anteriores de los residentes'),
  ('public.medicos_base', 'conservar', 'médicos de base'),
  ('public.suplencias_jefatura', 'conservar', 'suplencias del jefe'),
  ('public.atencion_anuncios', 'conservar', 'anuncios de la tele de turnos: nunca llevan pacientes (1447)'),
  ('privado.atencion_enlaces', 'conservar', 'la dirección fija del paciente: solo su huella (1439)'),
  ('privado.atencion_pagina', 'conservar', 'si la página de los pacientes está encendida, y quién la apagó (1526)'),
  ('privado.tele_enlaces', 'conservar', 'la dirección fija de la tele de turnos: solo su huella (1432)'),
  ('public.ausentismos', 'conservar', 'ausencias'),
  ('public.suplencias_guardia', 'conservar', 'suplentes de guardia'),
  ('public.eventos_servicio', 'conservar', 'eventos del servicio'),
  ('public.fechas_sin_vacaciones', 'conservar', 'fechas sin vacaciones'),
  ('public.reglas_residentes', 'conservar', 'reglas de vacaciones y guardias de residentes'),
  ('public.decisiones_r1', 'conservar', 'decisión de los R1 por año'),
  ('public.asignaciones_semanales', 'conservar', 'actividades semanales del personal'),
  ('public.camas', 'conservar', 'camas'),
  ('public.guardias', 'conservar', 'guardias'),
  ('public.guardia_rotaciones', 'conservar', 'rotaciones de guardia'),
  ('public.guardia_asignaciones', 'conservar', 'asignaciones de guardia'),
  ('public.cat_diagnosticos', 'conservar', 'catálogo CIE-10'),
  ('public.cat_cie9', 'conservar', 'catálogo CIE-9 de procedimientos'),
  -- Quirófano, el hospital (0860): configuración de la unidad, sin pacientes.
  ('public.servicios_hospital', 'conservar', 'catálogo de servicios del hospital (Quirófano)'),
  ('public.quirofano_unidad', 'conservar', 'quirófano de la unidad: preparación de sala'),
  ('public.quirofano_turnos', 'conservar', 'horario de los turnos quirúrgicos'),
  ('public.salas', 'conservar', 'salas de quirófano del hospital'),
  ('public.sala_servicios_permitidos', 'conservar', 'servicios que pueden usar cada sala'),
  ('public.sala_semana_tipo', 'conservar', 'semana tipo de cada sala'),
  ('public.sala_excepciones', 'conservar', 'excepciones por fecha al reparto de las salas'),
  ('public.mesa_horarios', 'conservar', 'horarios de la mesa de la colegiada por hospital y sala (1150)'),
  ('public.mesa_impresiones', 'conservar', 'impresiones de la programación oficial: quién y cuándo, sin pacientes (1150)'),
  ('public.cat_procedimientos', 'conservar', 'catálogo de procedimientos'),
  ('public.cat_servicios_interconsulta', 'conservar', 'catálogo de interconsultas'),
  ('public.estancia_esperada', 'conservar', 'días esperados por diagnóstico (catálogo)'),
  ('public.metas_tiempo', 'conservar', 'metas de tiempo (catálogo)'),
  ('public.preferencias_apariencia', 'conservar', 'preferencias de apariencia'),
  ('public.vistas_de_censo', 'conservar', 'vistas del censo e impreso'),
  ('public.sesiones_dispositivo', 'conservar', 'sesiones de dispositivo'),
  ('public.eventos_acceso', 'conservar', 'bitácora de accesos'),
  ('public.telegram_entrantes', 'conservar', 'entradas de Telegram (sin pacientes)'),
  ('privado.actividad_sesiones', 'conservar', 'actividad de sesiones'),
  ('privado.codigos_hospital', 'conservar', 'códigos del hospital (dirección /h/, 0800)'),
  ('privado.codigos_vinculo_telegram', 'conservar', 'códigos de vínculo de Telegram del personal'),
  ('privado.credenciales_webauthn', 'conservar', 'passkeys'),
  ('privado.enlaces_acceso', 'conservar', 'enlaces de acceso'),
  ('privado.instalaciones_cuenta', 'conservar', 'instalaciones de cuenta'),
  ('privado.limites_intentos', 'conservar', 'límites de intentos'),
  ('privado.personal_columnas_retiradas', 'conservar', 'columnas retiradas del personal'),
  ('privado.pin_intentos', 'conservar', 'intentos de PIN (en desuso desde 0802)'),
  ('privado.pin_fallos', 'conservar', 'fallos de PIN por persona y clase (0802)'),
  ('privado.boletos_acceso', 'conservar', 'boletos de un solo uso de la entrada (0803)'),
  ('privado.manejadores_webauthn', 'conservar', 'userHandle de passkeys por persona (0804)'),
  ('privado.codigos_acceso', 'conservar', 'códigos de alta y de PIN (huellas, 0805)'),
  -- 0808 · Acceso: transición desde los enlaces personales.
  ('privado.transicion_acceso', 'conservar', 'fecha en que se apagan los enlaces personales de cada servicio (0808)'),
  -- 0809: foto de perfil.
  ('public.fotos_perfil', 'conservar', 'fotos de perfil del personal (0809)'),
  -- 0810 · Acceso: colegiada y moderador.
  ('privado.colegiada_anfitrion', 'conservar', 'servicio anfitrión de la colegiada de cada unidad (0810)'),
  ('public.colegiada_miembros', 'conservar', 'personas de la colegiada y su referencia de Quirófano (0810)'),
  ('public.moderadores_colegiada', 'conservar', 'moderadores de la colegiada (0810)'),
  -- 0816 · Acceso: códigos por Telegram.
  ('privado.guardados_recibidos', 'vaciar', 'claves de guardados recibidos: apuntan a lo borrado (1308)'),
  ('privado.bajas_que_soltaron', 'vaciar', 'qué pendientes soltó cada baja: apunta a lo borrado (1573)'),
  ('privado.rotaciones_vencidas', 'conservar', 'cuándo venció la rotación de cada residente, sin pacientes (1578)'),
  ('public.proteccion_guardados', 'conservar', 'interruptor de la protección de guardados (1308)'),
  -- 1546 · Base: registro de cambios. Al vaciar cambia su época (abajo), y toda pantalla abierta vuelve a leer todo.
  ('privado.registro_cambios', 'vaciar', 'registro de cambios: apunta a lo borrado (1546)'),
  ('privado.lectura_por_cambios', 'conservar', 'interruptor de lectura por cambios de cada servicio, sin pacientes (1550)'),
  ('privado.registro_estado', 'parcial', 'época del registro de cambios de cada servicio, sin pacientes (1546)'),
  ('privado.codigo_fallos', 'conservar', 'fallos de código por persona (0816)'),
  ('privado.telefonos_personal', 'conservar', 'teléfono de cada persona para mandarle sus códigos (0816)'),
  ('public.envios_codigo', 'conservar', 'bitácora de envíos de códigos, sin el código ni el teléfono (0816)'),
  -- 1003 · Acceso: registro con un enlace o un QR y bandeja de autorización (personal, sin pacientes).
  ('privado.invitaciones_registro', 'conservar', 'enlace de invitación de cada servicio, como la dirección del hospital (1003)'),
  ('privado.solicitudes_acceso', 'conservar', 'solicitudes de acceso del personal por el enlace, sin pacientes; la tarea diaria las vence y limpia (1003)'),
  -- 0870 · Quirófano: festivos de la unidad.
  ('public.festivos', 'conservar', 'festivos de la unidad: cambios sobre los de fábrica (Quirófano, 0870)'),
  -- 0981 · Quirófano: el ciclo de la colegiada (sin pacientes: juntas, pausas y ciclos de la unidad).
  ('public.colegiada_juntas', 'conservar', 'juntas de la colegiada de cada semana (Quirófano, 0981)'),
  ('public.colegiada_pausas', 'conservar', 'pausas de la colegiada (Quirófano, 0981)'),
  ('public.colegiada_ciclos', 'conservar', 'ciclos semanales de la colegiada: horas y cierre, sin pacientes (Quirófano, 0981)'),
  -- 0985 · Quirófano: asistentes de cada junta (personas del directorio, sin pacientes).
  ('public.colegiada_asistencias', 'conservar', 'asistentes de cada junta de la colegiada, sin pacientes (Quirófano, 0985)'),
  -- 0990–0993 · Quirófano: personas, acta y enlace público de la colegiada.
  ('public.colegiada_personas', 'conservar', 'directorio de la colegiada: cargo, servicio del hospital, correo y Telegram, sin pacientes (Quirófano, 0990)'),
  ('public.colegiada_actas', 'vaciar', 'actas y anexos de la colegiada congelados: tablero con pacientes (Quirófano, 0992)'),
  ('privado.colegiada_enlaces', 'vaciar', 'enlaces públicos de la programación colegiada: abren pacientes (Quirófano, 0993)'),
  -- 0819 · Acceso: grupo «Proveedores».
  ('public.proveedores_miembros', 'conservar', 'proveedores de material de cada servicio, su empresa y su referencia de Quirófano (0819)'),
  -- 1265 · Material: catálogo de claves (sin pacientes).
  ('public.claves_material_nacional', 'conservar', 'catálogo nacional de claves de material de osteosíntesis (1265–1266)'),
  ('public.claves_material', 'conservar', 'nombre corto y otros nombres de cada clave que puso la jefatura del servicio (1265)'),
  ('public.claves_equivalentes', 'conservar', 'claves que la jefatura declaró la misma pieza (1265)'),
  ('public.claves_material_propias', 'conservar', 'claves propias que agregó la jefatura del servicio (1485)'),
  -- 1271 · Material: sistemas de osteosíntesis y juegos completos (sin pacientes).
  ('public.juegos_material', 'conservar', 'juegos completos de tornillería de cada servicio (1271)'),
  ('public.juego_claves', 'conservar', 'claves de cada juego completo (1271)'),
  ('public.sistemas_material', 'conservar', 'sistemas de osteosíntesis que se piden, sugeridos y propios del servicio (1271–1272)'),
  ('public.sistema_renglones', 'conservar', 'piezas y juegos de cada sistema de osteosíntesis (1271)'),
  -- 1268 · Material: proveedores y contratos (sin pacientes; datos ficticios en pruebas).
  ('public.empresas_proveedoras', 'conservar', 'empresas que traen material de osteosíntesis al servicio (1268)'),
  ('public.contratos_material', 'conservar', 'contratos de cada empresa con su vigencia (1268)'),
  ('public.contrato_extensiones', 'conservar', 'extensiones anotadas de cada contrato (1268)'),
  ('public.contrato_grupos', 'conservar', 'grupos con que viene cada contrato (1268)'),
  ('public.contrato_claves', 'conservar', 'claves contratadas con su precio unitario sin IVA (1268)'),
  -- 1276 · Material: Excel del contrato y su cotejo (sin pacientes; datos ficticios en pruebas).
  ('public.importaciones_contrato', 'conservar', 'cada Excel de contrato aplicado: acomodo, conteos y foto para deshacer (1276)'),
  ('public.importacion_renglones', 'conservar', 'lo que decía cada renglón del Excel aplicado y si entró (1276)'),
  ('public.contrato_discrepancias', 'conservar', 'discrepancias del Excel contra el catálogo y la decisión de la jefatura (1276)'),
  ('privado.pines_cuenta', 'conservar', 'PIN de la cuenta del jefe'),
  ('privado.pin_cuenta_equipos', 'conservar', 'equipos del PIN de la cuenta'),
  ('privado.pin_cuenta_fallos', 'conservar', 'fallos del PIN de la cuenta'),
  ('privado.pines', 'conservar', 'PIN'),
  ('privado.recuperaciones_usadas', 'conservar', 'recuperaciones usadas'),
  ('privado.retos_webauthn', 'conservar', 'retos de passkey'),
  ('privado.segundo_factor_sesiones', 'conservar', 'segundo factor verificado'),
  ('privado.servicio_de_tarea', 'conservar', 'contexto de la tarea del historial de censos (siempre vacía fuera de su transacción)'),
  ('privado.depuracion_en_curso', 'conservar', 'contexto de la depuración del historial de censos (siempre vacía fuera de su transacción, 0691)'),
  -- 1281 · Material: aviso de cambio de proveedor (sin pacientes).
  ('public.material_cambios_proveedor', 'conservar', 'bitácora de cambios de proveedor de las claves contratadas (1281)');

-- Tablas que existen y nadie clasificó (una migración nueva): por su llave, o se detiene.
do $$
declare
  r record;
  v_estricto boolean := coalesce(current_setting('gestor.vaciar_estricto', true), '') = '1';
  v_pacientes boolean;
begin
  -- Lo clasificado que ya no existe se descarta (una migración que retiró la tabla).
  delete from vaciar_clase c where to_regclass(c.tabla) is null;
  for r in
    select n.nspname || '.' || c.relname as tabla, c.oid
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and not c.relispartition
       and n.nspname in ('public', 'privado', 'auditoria', 'app')
       and not exists (select from vaciar_clase k where k.tabla = n.nspname || '.' || c.relname)
     order by 1
  loop
    if v_estricto then
      raise exception 'Tabla sin clasificar en supabase/demo/vaciar-pacientes.sql: %', r.tabla using errcode = 'P0001';
    end if;
    v_pacientes := exists (select from pg_attribute a where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
                             and a.attname in ('estancia_id', 'paciente_id', 'pendiente_id', 'cirugia_id'))
                or exists (select from pg_constraint k
                            where k.conrelid = r.oid and k.contype = 'f'
                              and exists (select from vaciar_clase v
                                           where v.clase = 'vaciar' and to_regclass(v.tabla) = k.confrelid));
    insert into vaciar_clase values (r.tabla, case when v_pacientes then 'vaciar' else 'conservar' end,
                                     'SIN CLASIFICAR (por su llave)');
    raise warning 'Tabla sin clasificar: % → %', r.tabla, case when v_pacientes then 'se vacía' else 'se conserva' end;
  end loop;
end $$;

-- ── 2. Candados y conteo de antes ─────────────────────────────────────────────
do $$
declare r record;
begin
  -- Mismo orden siempre (por nombre); las que se borran no admiten escrituras, las demás tampoco.
  for r in select tabla, clase from vaciar_clase order by tabla loop
    execute format('lock table %s in %s mode', r.tabla,
                   case r.clase when 'conservar' then 'share' else 'share row exclusive' end);
  end loop;
end $$;

create temp table vaciar_conteo (tabla text primary key, antes bigint not null, despues bigint);
do $$
declare r record; v_n bigint;
begin
  for r in select tabla from vaciar_clase loop
    execute format('select count(*) from %s', r.tabla) into v_n;
    insert into vaciar_conteo (tabla, antes) values (r.tabla, v_n);
  end loop;
end $$;

-- Ids de todo lo que se va a borrar (para quitar sus avisos, su bitácora y sus lecturas).
create temp table vaciar_ids (id uuid primary key);
do $$
declare r record;
begin
  for r in
    select k.tabla from vaciar_clase k
     where k.clase = 'vaciar'
       and exists (select from pg_attribute a where a.attrelid = to_regclass(k.tabla) and a.attname = 'id'
                     and a.atttypid = 'uuid'::regtype and not a.attisdropped)
  loop
    execute format('insert into vaciar_ids select id from %s on conflict do nothing', r.tabla);
  end loop;
end $$;

-- Disparadores de usuario encendidos de las tablas que se tocan: se apagan aquí y se encienden al
-- final (solo los que estaban encendidos).
create temp table vaciar_disparadores as
select k.tabla, t.tgname::text as disparador, t.tgenabled
  from vaciar_clase k
  join pg_trigger t on t.tgrelid = to_regclass(k.tabla) and not t.tgisinternal and t.tgenabled <> 'D'
 where k.clase in ('vaciar', 'parcial');
do $$
declare r record;
begin
  for r in select * from vaciar_disparadores loop
    execute format('alter table %s disable trigger %I', r.tabla, r.disparador);
  end loop;
end $$;

-- ── 3. Borrado ────────────────────────────────────────────────────────────────
-- Mezcladas: primero lo que depende de los avisos.
create temp table vaciar_notificaciones as
select n.id from public.notificaciones n
 where n.recurso_id in (select id from vaciar_ids)
    or n.recurso_tipo in ('estancia', 'paciente', 'pendiente', 'cirugia', 'laboratorio', 'bateria', 'valoracion',
                          'formato', 'adjunto', 'archivo')
    or n.tipo in ('egreso_alta', 'hb_posquirurgica_baja', 'valorar_transfusion');
with b as (
  delete from public.mensajes_salientes m
   where m.notificacion_id in (select id from vaciar_notificaciones) or m.destinatario_tipo = 'paciente'
  returning m.id)
insert into vaciar_ids select id from b on conflict do nothing;
with b as (delete from public.notificaciones where id in (select id from vaciar_notificaciones) returning id)
insert into vaciar_ids select id from b on conflict do nothing;
delete from public.telegram_vinculos where tipo = 'paciente' or paciente_id is not null;

-- Las que se vacían completas, en el orden que permitan sus llaves foráneas: cada vuelta borra las
-- que ya no tienen quién las apunte. Si una tabla que se CONSERVA apuntara a una vaciada, no hay
-- avance y se detiene (nunca se deja una llave colgando ni se borra en cascada).
do $$
declare
  r record;
  v_faltan text[];
  v_avance boolean;
  v_ultimo text;
begin
  select array_agg(tabla order by tabla) into v_faltan from vaciar_clase where clase = 'vaciar';
  loop
    exit when cardinality(v_faltan) = 0;
    v_avance := false;
    foreach v_ultimo in array v_faltan loop
      begin
        execute format('delete from %s', v_ultimo);
        v_faltan := array_remove(v_faltan, v_ultimo);
        v_avance := true;
      exception when foreign_key_violation then
        null; -- alguien la apunta todavía: en otra vuelta
      end;
    end loop;
    if not v_avance then
      raise exception 'No se pueden vaciar (alguien las apunta): %', array_to_string(v_faltan, ', ');
    end if;
  end loop;
end $$;

-- Bitácora de cambios: fuera las filas de las tablas vaciadas y de los registros borrados; luego se
-- vuelve a encadenar cada cadena desde la primera fila que se fue.
create temp table vaciar_cadenas as
select c.cadena_id, min(c.posicion) as desde, count(*) as borradas
  from auditoria.cambios c
 where c.tabla in (select tabla from vaciar_clase where clase = 'vaciar')
    or c.registro_id in (select id from vaciar_ids)
    or (c.tabla = 'public.telegram_vinculos' and coalesce(c.despues, c.antes) ->> 'tipo' = 'paciente')
 group by c.cadena_id;
delete from auditoria.cambios c
 where c.tabla in (select tabla from vaciar_clase where clase = 'vaciar')
    or c.registro_id in (select id from vaciar_ids)
    or (c.tabla = 'public.telegram_vinculos' and coalesce(c.despues, c.antes) ->> 'tipo' = 'paciente');

do $$
declare
  k record;
  r auditoria.cambios;
  v_pos bigint;
  v_previo bytea;
begin
  for k in select * from vaciar_cadenas order by cadena_id loop
    if k.desde is null then
      raise exception 'Cadena % con filas sin encadenar: vuelve a correr', k.cadena_id;
    end if;
    v_pos := k.desde - 1;
    v_previo := null;
    if v_pos > 0 then
      select c.hash into strict v_previo from auditoria.cambios c where c.cadena_id = k.cadena_id and c.posicion = v_pos;
    end if;
    for r in select * from auditoria.cambios c where c.cadena_id = k.cadena_id and c.posicion > v_pos
              order by c.posicion loop
      v_pos := v_pos + 1;
      r.posicion := v_pos;
      r.hash_previo := v_previo;
      r.hash := auditoria.hash_fila(r);
      update auditoria.cambios set posicion = r.posicion, hash_previo = r.hash_previo, hash = r.hash where id = r.id;
      v_previo := r.hash;
    end loop;
    update auditoria.cadenas set posicion = v_pos, ultimo_hash = v_previo where cadena_id = k.cadena_id;
    raise notice 'Bitácora: cadena % sin % filas de pacientes; queda en la posición %', k.cadena_id, k.borradas, v_pos;
  end loop;
end $$;

-- «En vivo»: las señales ya enviadas (solo ids). Si el rol no puede borrarlas, se dejan: caducan solas.
do $$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;
  if has_table_privilege('realtime.messages', 'delete') then
    execute $q$delete from realtime.messages where topic like 'en-vivo:%'$q$;
  else
    raise notice 'realtime.messages: sin permiso de borrar; las señales «en vivo» caducan solas';
  end if;
end $$;

-- Registro de cambios (1546): lo borrado aquí no se anota (disparadores apagados), así que cambia la
-- época. Si no se borró nada, se queda como está: vaciar dos veces no cambia nada.
do $$
declare r record; v_n bigint; v_borro boolean := false;
begin
  for r in select c.tabla, c.antes from vaciar_conteo c join vaciar_clase k using (tabla) where k.clase <> 'conservar' loop
    execute format('select count(*) from %s', r.tabla) into v_n;
    v_borro := v_borro or v_n <> r.antes;
  end loop;
  if v_borro and to_regprocedure('app.cambiar_epoca_del_registro()') is not null then
    perform app.cambiar_epoca_del_registro();
  end if;
end $$;

-- Disparadores como estaban.
do $$
declare r record;
begin
  for r in select * from vaciar_disparadores loop
    execute format('alter table %s enable %s trigger %I', r.tabla,
                   case r.tgenabled when 'A' then 'always' when 'R' then 'replica' else '' end, r.disparador);
  end loop;
end $$;

-- ── 4. Conteo de después y verificación (cualquier falla: rollback) ───────────
do $$
declare
  r record;
  v_n bigint;
  v_malas text[] := '{}';
  v_rota auditoria.ruptura;
  v_c uuid;
begin
  for r in select k.tabla, k.clase, k.motivo, c.antes from vaciar_clase k join vaciar_conteo c using (tabla) order by k.clase desc, k.tabla loop
    execute format('select count(*) from %s', r.tabla) into v_n;
    update vaciar_conteo set despues = v_n where tabla = r.tabla;
    raise notice '%', format('%-10s %-42s %9s → %-9s %s', r.clase, r.tabla, r.antes, v_n, r.motivo);
    if r.clase = 'vaciar' and v_n <> 0 then
      v_malas := v_malas || format('%s quedó con %s filas', r.tabla, v_n);
    elsif r.clase = 'conservar' and v_n <> r.antes then
      v_malas := v_malas || format('%s cambió de %s a %s filas', r.tabla, r.antes, v_n);
    end if;
  end loop;

  if exists (select from public.pacientes) or exists (select from public.estancias)
     or exists (select from public.pendientes) then
    v_malas := v_malas || 'quedan pacientes, estancias o pendientes'::text;
  end if;
  if exists (select from public.notificaciones n
              where n.recurso_tipo in ('estancia', 'paciente', 'pendiente', 'cirugia')
                 or n.tipo in ('egreso_alta', 'hb_posquirurgica_baja', 'valorar_transfusion')) then
    v_malas := v_malas || 'quedan avisos de pacientes'::text;
  end if;
  if exists (select from public.telegram_vinculos where tipo = 'paciente' or paciente_id is not null) then
    v_malas := v_malas || 'quedan vínculos de Telegram de pacientes'::text;
  end if;
  if exists (select from auditoria.cambios where tabla in (select tabla from vaciar_clase where clase = 'vaciar')) then
    v_malas := v_malas || 'quedan filas de la bitácora de tablas vaciadas'::text;
  end if;
  -- Disparadores: los mismos encendidos que antes.
  if exists (select from vaciar_disparadores d
               join pg_trigger t on t.tgrelid = to_regclass(d.tabla) and t.tgname = d.disparador
              where t.tgenabled <> d.tgenabled) then
    v_malas := v_malas || 'quedó un disparador apagado'::text;
  end if;
  -- Cadenas de la bitácora íntegras (todas, no solo las que se reencadenaron).
  for v_c in select distinct cadena_id from auditoria.cadenas loop
    v_rota := auditoria.verificar_cadena(nullif(v_c, '00000000-0000-0000-0000-000000000000'));
    if v_rota is not null then
      v_malas := v_malas || format('cadena %s rota: %s', v_c, v_rota);
    end if;
  end loop;

  if cardinality(v_malas) > 0 then
    raise exception 'Vaciado rechazado (rollback): %', array_to_string(v_malas, '; ');
  end if;
  raise notice 'Piso vacío: % filas borradas en % tablas; % tablas conservadas con el mismo conteo',
    (select sum(antes - despues) from vaciar_conteo), (select count(*) from vaciar_conteo c join vaciar_clase k using (tabla)
                                                       where k.clase <> 'conservar' and c.antes <> c.despues),
    (select count(*) from vaciar_clase where clase = 'conservar');
end $$;

-- Objetos de Storage que quedaron sin fila (los borra scripts/demo.sh por la API después de confirmar).
do $$
declare v_n bigint;
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  execute $q$select count(*) from storage.objects o
              where o.bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')
                and not exists (select from public.archivos a where a.bucket = o.bucket_id and a.ruta = o.name)$q$
    into v_n;
  raise notice 'Storage: % objetos clínicos sin fila (se borran por la API al confirmar)', v_n;
end $$;
