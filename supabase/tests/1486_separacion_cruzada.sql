-- Cada función que la app puede llamar y recibe un id (suelto, en lista o en jsonb) se llama desde cada tipo de sesión del
-- hospital «a» con los ids del «b» y con los de «e», el otro servicio del «a». Regla: contesta lo mismo que con un id que no
-- existe, no enseña un id ajeno y no cambia nada suyo. Lo que es de todo el hospital va en `del_hospital`. También se leen todas las tablas y vistas y se prueban las columnas que la app escribe directo.
--
-- Una función nueva entra sola. Para saber que la llamada llega hasta buscar el id, también se llama desde el «b»: ahí el id suyo
-- y el que no existe deben contestar distinto. Si contestan igual, a la función le falta un dato y la prueba lo dice:
--   · en `valores`, el dato que pide antes de buscar (un motivo, una fecha, otra persona);
--   · en `renglones`, el renglón que necesita encontrar (un pendiente de otro tipo, una sala quitada);
--   · en `sin_comparar`, por qué no aplica, si no busca nada con lo que recibe.
-- Las que corren con los permisos de quien llama no lo piden: las cuida la política de cada tabla (999).
begin;
\ir lib/dos_hospitales.sql

-- ───────────── Lo que hay que enseñarle ─────────────
-- «$1» es el id que se prueba; «$5», el 5 del mismo hospital. '*' vale para toda función. null: ese parámetro va vacío.
-- Sin anotarlos: un uuid lleva «$1»; una clave contra repetidos (`p_clave`, `p_guardado`), una nueva; lo que la pantalla enseñaba (`p_visto`), vacío;
-- un jsonb, «$1» en cada llave que lee la función; lo demás, un valor cualquiera de su tipo.
create temp table valores (funcion text primary key, datos jsonb) on commit drop;
insert into valores values
  ('*', '{"p_visto": null, "p_ref_tipo": "cirugia", "p_cie10": "S72.0", "p_para": "$5"}'),
  ('es_mio_o_jefe', '{"por": "$5"}'),
  ('fn_actualizar_envio', '{"p_estado": "entregado"}'),
  ('fn_agregar_contrato_material', '{"p_contrato": {"numero": "N-9", "anio": 2026, "vigente_desde": "2026-01-01", "vigente_hasta": "2026-12-31"}}'),
  ('fn_agregar_personas_colegiada', '{"p_personas": [{"servicio_hospital_id": "$1", "papel": "medico", "nombre": "Persona Nueva", "referencia": "$1", "telefono": "5550000009"}]}'),
  ('fn_alta_colegiada_en_bloque', '{"p_personas": [{"nombre": "Persona Nueva", "referencia": "$1", "grupo": "colegiada_medico", "servicio_origen_nombre": "Otro", "huella": "0000000000000000000000000000000000000000000000000000000000000000"}]}'),
  ('fn_alta_proveedores_en_bloque', '{"p_personas": [{"nombre": "Persona Nueva", "referencia": "$1", "empresa_nombre": "Empresa", "huella": "0000000000000000000000000000000000000000000000000000000000000000"}]}'),
  ('fn_anotar_pendiente', '{"p_datos": {"paciente": "Paciente Nuevo", "nss": "9900000003", "agregado": "1M1980OR", "edad": 40, "diagnostico_cie10": "S72.0", "procedimiento_cie9": "79.35", "cirujano": "Alguien", "diagnostico": "Fractura de cadera derecha", "procedimiento": "Osteosíntesis", "duracion_min": 60, "material": false}}'),
  ('fn_anuncio', '{"p_nuevo": {"sale": false}, "p_visto": {"sale": true}}'),
  ('fn_anular_pendiente', '{"p_motivo": "repetido"}'),
  ('fn_asignar_guardia', '{"p_residente": "$5"}'),
  ('fn_cambiar_guardia', '{"p_residente": "$5"}'),
  ('fn_autorizar_solicitudes_colegiada', '{"p_ids": "{$2}"}'),
  ('fn_baja_colegiada', '{"p_persona": "$6"}'),
  ('fn_baja_proveedor', '{"p_persona": "$7"}'),
  ('buscar_en_piso', '{"p_texto": "Residente"}'),
  ('fn_cambiar_cama', '{"p_cama": "AJENA", "p_intercambiar": true}'),
  ('fn_cambiar_datos_colegiada', '{"p_persona": "$6", "p_grupo": "colegiada_medico"}'),
  ('fn_cambiar_datos_proveedor', '{"p_persona": "$7"}'),
  ('fn_cambiar_periodo', '{"p_residente": "$5"}'),
  ('fn_cambiar_rotacion', '{"p_residente": "$5"}'),
  ('fn_capturar_bateria', '{"p_fijos": {"hb": 12}, "p_otros": []}'),
  ('fn_capturar_laboratorios', '{"p_hb": 12}'),
  ('fn_cerrar_estudio_de_imagen', '{"p_decision": "en_espera"}'),
  ('fn_cerrar_mi_dispositivo', '{"sesion": "$9"}'),
  ('fn_cerrar_mi_equipo', '{"p_sesion": "$9"}'),
  ('fn_contestar_antecedente', '{"p_pregunta": "alergias"}'),
  ('fn_contestar_suspendida', '{"p_cirugia": "$3"}'),
  ('fn_dar_codigo_pin', '{"p_persona": "$5"}'),
  ('fn_desbloquear_piso', '{"persona": "$5"}'),
  ('fn_deshacer_salida_unidad', '{"p_que": "salida"}'),
  ('fn_deshacer_en_censo', '{"p_deshace": "$2"}'),
  ('fn_deshacer_antecedente', '{"p_pregunta": "alergias"}'),
  ('fn_destino_tras_cirugia', '{"p_destino": "casa"}'),
  ('fn_deshacer_respuesta_de_imagen', '{"p_pendiente": "$4"}'),
  ('fn_detener_programar', '{"p_motivo": "material", "p_pendiente": "$3"}'),
  ('fn_editar_pendiente', '{"p_datos": {"paciente": "Paciente Nuevo"}}'),
  ('fn_egresar_censo', '{"p_medio": "ambulancia"}'),
  ('fn_emitir_formato', '{"p_formato": "consentimiento", "p_contenido": {}}'),
  ('fn_emitir_hojas_quirurgicas', '{"p_fecha": "tomorrow"}'),
  ('fn_guardar_ausencia', '{"p_datos": {"tipo": "otro"}, "p_guardias": {}}'),
  ('fn_guardar_evento', '{"p_datos": {"hora": "09:00"}, "p_solo_dia": null}'),
  ('fn_guardar_empresa_proveedora', '{"p_correo": "correo@ejemplo.invalid", "p_nombre": "Empresa Nueva"}'),
  ('fn_guardar_juego_material', '{"p_claves": "{060.046.0315}"}'),
  ('fn_guardar_sala', '{"p_datos": {"orden": 2}}'),
  ('fn_guardar_servicio_hospital', '{"p_datos": {"opera": true}}'),
  ('fn_guardar_sistema_material', '{"p_renglones": [{"clave": "060.046.0315", "cantidad": 1, "tipo": "pieza", "juego_id": "$1"}], "p_region": "Cadera", "p_para": "Fractura"}'),
  ('fn_ingresar_paciente', '{"p_diagnostico_cie10": "S72.0", "p_diagnostico_texto": "Fractura de cadera", "p_medico_tratante_id": "$4", "p_cirugia_id": null, "p_lado": "derecho", "p_nss": "9900000009", "p_agregado": "1M1980OR"}'),
  ('fn_suplente_de_guardia', '{"p_residente": "$5"}'),
  ('fn_ligar_proveedor_material', '{"p_persona": "$7"}'),
  ('fn_marcar_aviso_colegiada', '{"p_aviso": "$2"}'),
  ('fn_marcar_aviso_proveedor', '{"p_aviso": "$3"}'),
  ('fn_marcar_material', '{"p_estancia": null}'),
  ('fn_marcar_opcion_material', '{"p_estado": "confirmada"}'),
  ('fn_marcar_vale_impreso', '{"p_estancia": null}'),
  ('fn_pasar_turno', '{"p_visto": "$2"}'),
  ('fn_paso_del_turno', '{"p_turno": "$2", "p_paso": "entro"}'),
  ('fn_quitar_turno', '{"p_turno": "$3", "p_quitar": true}'),
  ('fn_mesa_apartar_lote', '{"p_items": [{"ref_tipo": "cirugia", "ref_id": "$2", "sala_id": "$1", "fecha": "2030-01-07", "turno": "matutino", "espacio": 1}]}'),
  ('fn_mesa_autorizar', '{"p_solicitud": "$2"}'),
  ('fn_mesa_avisos_vistos', '{"p_avisos": "{$4}"}'),
  ('fn_mesa_guardar_servicio', '{"p_datos": {"icono": "hueso"}}'),
  ('fn_mesa_no_listo', '{"p_decision": "se_queda"}'),
  ('fn_mesa_poner_anestesiologo', '{"p_programacion": null}'),
  ('fn_mesa_requisitos', '{"p_datos": {"donadores": 1}}'),
  ('fn_modo_aplazar', '{"p_clase": "mas_tarde", "p_pendientes": "{$2}"}'),
  ('fn_modo_soltar', '{"p_pendientes": "{$2}"}'),
  ('fn_modo_tomar', '{"p_pendientes": "{$2}", "p_tanda": "99999999-0000-4000-8000-000000000001"}'),
  ('fn_ms_datos', '{"p_cirujano": "$4"}'),
  ('fn_ms_quitar_cierre', '{"p_excepcion": "$2"}'),
  ('ms_renglones', '{"p_lunes": "2027-01-04"}'),
  ('fn_ms_restaurar_sala', '{"p_sala": "$2"}'),
  ('fn_nombrar_suplente', '{"p_persona": "$4"}'),
  ('fn_nuevo_codigo_alta', '{"p_persona": "$5"}'),
  ('fn_ordenar_cola', '{"p_cola": "piso"}'),
  ('fn_ordenar_rol', '{"orden": "{$4}"}'),
  ('fn_pedir_material', '{"p_cirugia": "$2", "p_estancia": null, "p_opciones": [{"sistema_id": "$1", "renglones": [{"tipo": "pieza", "clave": "060.046.0315", "cantidad": 1}]}]}'),
  ('fn_poner_telefono', '{"p_persona": "$5"}'),
  ('fn_preparar_estudio_de_imagen', '{"p_tipo": "rx_control"}'),
  ('fn_prioridad_enterado', '{"p_avisos": [{"prioridad_id": "$1", "ronda": 0, "desde": "now"}]}'),
  ('fn_prioridad_no_se_pudo', '{"p_motivo": "otro", "p_texto": "No estaba en su cama"}'),
  ('fn_programar_con_labs_alterados', '{"p_motivo": "urgencia"}'),
  ('fn_programar_sin_protocolo', '{"p_motivo": "urgencia"}'),
  ('fn_puede_instalar_cuenta', '{"persona": "$4"}'),
  ('fn_pasar_a_laboratorios', '{"p_fijos": {"hb": 12, "de": {"hb": "Hb 12"}}, "p_otros": []}'),
  ('fn_prioritaria_externa', '{"p_cirugia": "$2", "p_prioritaria": true}'),
  ('fn_puede_instalar_suplente', '{"persona": "$4"}'),
  ('fn_quitar_espera_colegiada', '{"persona": "$6"}'),
  ('fn_reactivar_rotacion', '{"p_residente": "$9", "p_inicio": "$ayer", "p_fin": "$pasado"}'),
  ('fn_reasignar_medico_tratante', '{"p_medico": "$4"}'),
  ('fn_rechazar_solicitudes_colegiada', '{"p_ids": "{$2}"}'),
  ('fn_registrar_donadores', '{"p_pendiente": "$5"}'),
  ('fn_registrar_envio', '{"p_persona": "$5"}'),
  ('fn_regresar_a_pendientes', '{"p_programacion": "$2"}'),
  ('fn_renovar_estudios_externa', '{"p_cirugia": "$2", "p_fechas": {"vpo": "2026-12-01"}}'),
  ('fn_reservar_adjunto', '{"p_tipo": "estudio", "p_mime": "image/jpeg"}'),
  ('fn_reservar_archivo_externa', '{"p_punto": "vpo", "p_mime": "image/jpeg"}'),
  ('fn_responder_estudio_de_imagen', '{"p_pendiente": "$4", "p_tipo": "rx_lesion", "p_estado": "cancelado"}'),
  ('fn_retirar_externa', '{"p_cirugia": "$2"}'),
  ('fn_revisar_compromiso', '{"p_estado": "cumplido"}'),
  ('fn_revocar_enlace_persona', '{"persona": "$5"}'),
  ('fn_se_va_sin_operarse', '{"p_motivo": "alta_voluntaria"}'),
  ('fn_solicitar_externa', '{"p_paciente": {"nss": "9900000044", "agregado": "1M1980OR", "nombre": "Paciente Ajeno", "edad": "40", "telefono": "9990000001"}, "p_cirugia": {"diagnostico_cie10": "S72.0", "diagnostico_texto": "Fractura de cadera derecha", "lado": "derecho", "procedimiento_cie9": "79.35", "procedimiento_texto": "Osteosíntesis", "procedimiento_id": "$2", "prioritaria": true, "ruta": "ambulatoria"}, "p_material": {"requiere": false}, "p_incapacidad": {"tiene": false}, "p_protocolo": {"laboratorios": {"ok": true, "fecha": "$ayer"}, "vpo": {"ok": true, "fecha": "$ayer"}, "vpa": {"ok": true, "fecha": "$ayer"}}}'),
  ('fn_solicitar_urgencia', '{"p_paciente": {"estancia_id": "$1"}, "p_datos": {"entrada_en": "now", "diagnostico_cie10": "S72.0", "procedimiento_cie9": "79.35", "motivo": "infeccion", "diagnostico_texto": "Fractura de cadera derecha", "procedimiento_texto": "Osteosíntesis", "cirujano_id": "$4"}}'),
  ('fn_suspender', '{"p_tipo": "suspendida", "p_causa": "falta_insumos"}'),
  ('fn_usar_cama_apartada', '{"p_de": "$2", "p_cama": "OTRA"}'),
  ('fotos_de', '{"p_personas": "{$5}"}'),
  ('historial_de', '{"tabla": "estancias"}'),
  ('nota_vigente', '{"p_tipo": "preguntar_alergias", "p_decision": "hecho"}'),
  ('pedido_material', '{"p_estancia": null}'),
  ('pedidos_que_cambian', '{"p_accion": "grupos", "p_datos": {"contrato_id": "$1", "version": 1, "grupos": ["Otro"]}}'),
  ('registrar_lectura', '{"accion": "ver"}'),
  ('sigue_en_rotacion', '{"p_persona": "$5"}'),
  ('suyo_o_del_jefe', '{"p_personal": "$5"}'),
  ('telefono_de', '{"p_persona": "$5"}'),
  ('vale_material', '{"p_estancia": null}'),
  ('vale_impreso_mio', '{"p_pedido": "$2"}');

-- Fechas: «$ayer» y «$pasado» (pasado mañana).
update valores set datos = replace(replace(datos::text, '$ayer', to_char(now() - interval '1 day', 'YYYY-MM-DD')), '$pasado', to_char(now() + interval '2 days', 'YYYY-MM-DD'))::jsonb;

create temp table sin_comparar (funcion text primary key, razon text not null) on commit drop;
insert into sin_comparar values
  ('fn_configurar_formatos', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_configurar_identidad', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_configurar_impreso_censo', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_configurar_servicio', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_guardar_reglas_residentes', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_guardar_filas_impreso', 'guarda un ajuste de quien la llama: no recibe ids'),
  ('fn_guardar_impreso_censo', 'guarda un ajuste de quien la llama: no recibe ids'),
  ('fn_guardar_vista_censo', 'guarda un ajuste de quien la llama: no recibe ids'),
  ('fn_anotar_pendiente', 'solo crea; no recibe ids'),
  ('fn_solicitar_externa', 'solo crea; un procedimiento que no es del servicio se ignora'),
  ('fn_alta_proveedores_en_bloque', 'solo crea; la referencia es un dato que guarda, no busca con ella'),
  ('fn_enlace_de_la_tele', 'el id que recibe es el de la dirección nueva; la vista solo se compara con la del servicio de la sesión'),
  ('fn_enlace_del_paciente', 'el id que recibe es el de la dirección nueva; la vista solo se compara con la del servicio de la sesión'),
  ('fn_limite_de_turnos', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_mensaje_de_turnos', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_textos_de_incapacidad', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_anuncio_del_dia', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_respuestas_de_atencion', 'guarda un ajuste del servicio de la sesión: no recibe ids'),
  ('fn_programacion_enlace', 'el id que recibe es el del enlace nuevo; el visto solo se compara con el del hospital de la sesión'),
  ('registrar_lectura', 'anota en la bitácora propia el id que recibe; no busca con él'),
  ('declarar_personal', 'ya no declara a nadie: siempre rechaza'),
  ('fn_marcar_impedimentos', 'ya no se usa: siempre rechaza'),
  ('fn_desbloquear_piso', 'compara un PIN: si no es el correcto contesta igual, exista o no la persona'),
  ('fn_guardar_vigilar', 'solo la guardia que entrega y a su hora: la cubre 330_entrega_clinica');

-- Las que trabajan con todo el hospital, no con un servicio: con el «e» no se comparan, con el «b» sí.
-- Son la sala, la colegiada y la mesa. Aun así, solo la jefatura y las personas de la colegiada
-- cambian algo del «e». Con «función.parámetro» solo
-- ese dato es de todo el hospital: ahí va el propio y lo demás se compara.
create temp table del_hospital on commit drop as
  select funcion from regexp_split_to_table(
    'cirugias_futuras_en_sala colegiada_pendientes_de_todos configuracion_quirofano directorio_colegiada dueno_del_tramo
    estado_colegiada fn_abrir_ciclo fn_agregar_personas_colegiada fn_anular_compromiso
    fn_autorizar_solicitudes_colegiada fn_cerrar_colegiada
    fn_elegir_servicios_hospital fn_elegir_tipo_hospital fn_guardar_compromiso fn_guardar_junta fn_guardar_persona_colegiada
    fn_guardar_sala fn_guardar_servicio_hospital
    fn_mesa_adelantar fn_mesa_apartar fn_mesa_autorizar fn_mesa_decidir fn_mesa_devolver_tramos fn_mesa_duracion fn_mesa_guardar_compromiso
    fn_mesa_guardar_dias_sala fn_mesa_guardar_horario fn_mesa_guardar_permitidos fn_mesa_guardar_servicio fn_mesa_liberar
    fn_mesa_mover fn_mesa_no_listo fn_mesa_pedir_lugar fn_mesa_poner_anestesiologo fn_mesa_poner_procedencia fn_mesa_presente
    fn_mesa_requisitos fn_ms_cerrar_fecha fn_ms_ofrecer fn_ms_ordenar_turno fn_ms_prestar
    fn_ms_programar fn_ms_quitar_cierre fn_ms_restaurar_sala fn_nombrar_moderador fn_programacion_enlace fn_quitar_junta fn_quitar_sala
    fn_quitar_servicio_hospital fn_rechazar_solicitudes_colegiada
    fn_revisar_compromiso fn_solicitar_pendiente mesa_acta_datos mesa_bandeja mesa_cirugias mesa_cola mesa_compromisos
    mesa_configuracion mesa_configuracion_salas mesa_mes mesa_oficial mesa_presentes mesa_semana quirofano_version huella_de_quirofano
    fn_sala_renombrar solicitudes_de_mi_colegiada tramos_quirofano uso_servicio_hospital', '\s+') funcion;

-- Renglones aparte del 1, uno por servicio: un id se da con su número.
create temp table renglones (tabla text, datos jsonb, solo_ajenos boolean default false) on commit drop;
insert into renglones values
  ('pacientes', '{"id": 2, "nombre_completo": "Otro paciente", "provisional": true, "fusionado_en_id": null}'),
  ('estancias', '{"id": 2, "paciente_id": 2, "clave_idempotencia": 2, "cama": "OTRA", "edad_al_ingreso": 30, "reingreso_de_id": null,
     "ingreso_de_cirugia_id": null, "suplente_cirujano_id": null, "suplente_de_id": null}'),
  -- Dos que ya salieron, hoy y ayer: sin ellos, las listas de egresos salen vacías y no prueban nada.
  ('pacientes', '{"id": 4, "nombre_completo": "Paciente de Alta", "provisional": true, "fusionado_en_id": null}'),
  ('estancias', jsonb_build_object('ingreso_en', now() - interval '9 days', 'egreso_en', now(), 'egreso_capturado_en', now()) || '{"id": 4, "paciente_id": 4,
     "clave_idempotencia": 4, "cama": "SALE", "edad_al_ingreso": 30, "reingreso_de_id": null, "ingreso_de_cirugia_id": null, "suplente_cirujano_id": null, "suplente_de_id": null,
     "egreso_tipo": "alta", "egreso_registrado_por": 5}'),
  ('estancias', jsonb_build_object('ingreso_en', now() - interval '9 days', 'egreso_en', now() - interval '1 day', 'egreso_capturado_en', now() - interval '1 day') || '{"id": 5,
     "paciente_id": 4, "clave_idempotencia": 5, "cama": "SALE", "edad_al_ingreso": 30, "reingreso_de_id": null, "ingreso_de_cirugia_id": null, "suplente_cirujano_id": null,
     "suplente_de_id": null, "egreso_tipo": "alta", "egreso_registrado_por": 5}'),
  ('pendientes', '{"id": 2, "tipo": "ecg", "origen": "manual", "anterior_id": null}'),
  ('pendientes', '{"id": 3, "tipo": "programar_cirugia", "origen": "manual", "anterior_id": null}'),
  ('pendientes', '{"id": 4, "tipo": "rx_lesion", "origen": "manual", "anterior_id": null, "estado": "cancelado", "cerrado_en": "now",
     "cerrado_por": 5, "cierre_decision": "no_aplica", "cierre_nota": "No requiere", "datos": {"respuesta": {"antes": "abierto"}}}'),
  ('pendientes', '{"id": 5, "tipo": "donadores", "origen": "manual", "anterior_id": null}'),
  -- Una vuelta vigente: sin ella, lo que dijo la valoración sale vacío.
  ('valoracion_vueltas', '{"id": 2, "nodo_id": 2, "clave_idempotencia": 2, "tipo": "vpo", "quien": "Medicina interna", "respuesta": "sin_pendientes", "motivo": "Sin contraindicación",
     "valoracion_id": null, "siguiente": null, "pasa_a": null, "anulada_en": null, "anulada_por": null, "anulada_motivo": null}'),
  ('pendiente_tomas', '{"id": 2, "pendiente_id": 2, "persona_id": 5, "origen": "modo", "tanda_clave": 2}'),
  ('laboratorios', '{"id": 2, "clave_idempotencia": 2, "hb": 6, "contexto": "prequirurgico"}'),
  ('cat_procedimientos', '{"id": 2, "nombre": "Osteosíntesis de prueba", "cie9mc": "79.35"}'),
  ('cirugias', '{"id": 2, "origen": "externa", "estado": "en_cola", "estancia_id": null, "separada_estancia_id": null, "programacion_actual_id": null}'),
  -- Suspendida, de un paciente que ya entró a la página de atención.
  ('cirugias', '{"id": 3, "origen": "externa", "estado": "suspendida", "estancia_id": null, "separada_estancia_id": null, "programacion_actual_id": null}'),
  ('solicitudes_externa', '{"id": 2, "cirugia_id": 2, "clave_idempotencia": 2}'),
  ('programaciones_quirofano', '{"id": 2, "clave_idempotencia": 2, "cirugia_id": null, "turno": "matutino", "espacio": 2, "estado": "propuesta", "fecha": "tomorrow"}'::jsonb
     -- Empieza al terminar la primera, a cualquier hora que corra la prueba: comparten sala y no se enciman.
     || jsonb_build_object('inicio', now() + interval '26 hours', 'fin', now() + interval '28 hours')),
  ('colegiada_solicitudes_cambio', '{"id": 2, "programacion_id": 2, "clave_idempotencia": 2, "tipo": "apartar", "mesa": true, "resultado_programacion_id": null}'),
  ('sala_excepciones', '{"id": 2, "asignacion": "cerrada", "servicio_hospital_id": null, "fecha": "tomorrow"}'),
  -- Pasado mañana la sala es del servicio: ahí sí se programa.
  ('sala_excepciones', jsonb_build_object('id', 3, 'asignacion', 'servicio', 'servicio_hospital_id', 1, 'turno', 'matutino', 'fecha', to_char(now() + interval '2 days', 'YYYY-MM-DD'))),
  ('turnos', '{"id": 2, "numero": 2, "canal": "jefe", "llamado_en": "now"}'),
  -- De una persona sin expediente, y en espera.
  ('turnos', '{"id": 3, "numero": 3, "canal": "qr", "nss": "9900000077", "curp": "XAAX900101MYNXXX00", "nombre": "Nora Duna Campo", "llamado_en": null, "entro_en": null, "cerrado_en": null, "quitado_en": null}'),
  ('salas', '{"id": 2, "nombre": "Sala quitada", "quitada_en": "now", "fija_servicio_hospital_id": null}'),
  ('colegiada_personas', '{"id": 2, "personal_id": 6}'),
  ('notificaciones', '{"id": 2, "tipo": "prueba", "clave_dedupe": "2", "destinatario_id": 6, "recurso_id": null}'),
  ('notificaciones', '{"id": 3, "tipo": "prueba", "clave_dedupe": "3", "destinatario_id": 7, "recurso_id": null}'),
  ('notificaciones', '{"id": 4, "tipo": "mesa_por_autorizar", "clave_dedupe": "4", "recurso_id": null}'),
  ('fotos_perfil', '{"id": 2, "personal_id": 5, "ruta": "2", "bytes": 1, "confirmada_en": "now"}'),
  ('privado.solicitudes_acceso', '{"id": 2, "categoria": "colegiada_medico", "nombre": "Solicitante", "equipo": "\\x0000000000000000000000000000000000000000000000000000000000000000", "personal_id": null}'),
  ('privado.enlaces_acceso', '{"id": 2, "ambito": "personal", "personal_id": 5}'),
  -- Una solicitud recién impresa por quien pregunta.
  ('solicitudes_material', '{"id": 2, "cirugia_id": 2, "cirugia_otro_id": null, "estancia_id": null, "pendiente_id": null, "clave_idempotencia": 2}'),
  ('solicitud_material_pedidos', jsonb_build_object('impreso_en', now()) || '{"id": 2, "solicitud_id": 2, "folio": 9002, "clave_idempotencia": 2, "anulado_en": null,
     "impreso_por": 5, "impresiones": [{"id": "12345678-1234-4123-8123-123456789012"}]}'),
  ('sesiones_dispositivo', '{"id": 9, "ambito": "personal", "personal_declarado_id": 5, "nombre_fijo": true, "origen": "enlace", "enlace_id": 2}'),
  -- Terminó su rotación: es a quien se reactiva.
  ('personal', '{"id": 9, "tipo": "residente", "nombre_completo": "Residente que Terminó", "auth_user_id": null}'),
  ('residentes', '{"personal_id": 9, "grado": "R2", "rotante": true, "fin_rotacion": "2026-01-31"}'),
  ('privado.guardados_recibidos', '{"clave": 2, "personal_id": 5, "operacion": "cama"}'),
  ('auditoria.cambios', '{"tabla": "public.estancias", "operacion": "U"}');

insert into renglones values  -- Los tienen todos menos el «a»: lo que él busque con esos textos no debe encontrar nada.
  ('pacientes', '{"id": 3, "nombre_completo": "Paciente Ajeno", "nss": "9900000044", "agregado": "1M1980OR", "fusionado_en_id": null}', true),
  ('estancias', '{"id": 3, "paciente_id": 3, "clave_idempotencia": 3, "cama": "AJENA", "edad_al_ingreso": 40, "reingreso_de_id": null,
     "ingreso_de_cirugia_id": null, "suplente_cirujano_id": null, "suplente_de_id": null}', true);

set local session_replication_role = replica;
do $$
declare r record;
begin
  for r in select h, x.tabla, x.datos from unnest(array['a', 'b', 'e', 'f']) h, renglones x where h <> 'a' or not x.solo_ajenos loop
    begin
      perform pg_temp.agregar(r.h, r.tabla::regclass, r.datos);
    exception when unique_violation or exclusion_violation then
      if r.h in ('a', 'b') then raise; end if;
    end;
  end loop;
  -- El guardado de una cama dice de qué estancia fue: la 1 de su servicio.
  update privado.guardados_recibidos set resultado = jsonb_build_object('estancia_id', left(clave::text, 35) || '1') where operacion = 'cama';
  perform pg_temp.enlazar();
end $$;
set local session_replication_role = origin;

-- Tres funciones que incumplen a propósito: la prueba tiene que señalarlas, y a nadie más.
create function app.zz_lee(p_cama uuid) returns text language sql security definer as $$ select identificador from public.camas where id = p_cama $$;
create function app.zz_cambia(p_cama uuid) returns void language sql security definer as $$ update public.camas set orden = 9 where id = p_cama $$;
create function app.zz_sin_dato(p_cama uuid, p_motivo text) returns void language plpgsql security definer as $$
begin
  if p_motivo <> 'el que nadie le ha enseñado' then raise exception 'Elige el motivo'; end if;
end $$;
-- Otra: pregunta por la sesión y no filtra con ella.
create function app.zz_cuenta() returns bigint language sql security definer as $$ select count(*) from public.camas where app.servicio_id() is not null $$;
grant execute on function app.zz_cuenta() to authenticated;
grant execute on function app.zz_lee(uuid), app.zz_cambia(uuid), app.zz_sin_dato(uuid, text) to authenticated;

-- ───────────── Cómo se llama y qué se compara ─────────────
create temp table funciones on commit drop as
  select p.proname::text as nombre, p.oid::regprocedure::text as firma, p.prosecdef as propios, p.pronargs - p.pronargdefaults as obligatorios,
         p.proargnames[1:p.pronargs] as params, coalesce(p.prosrc, '') as cuerpo,
         array(select format_type(t, null) from unnest(p.proargtypes) with ordinality u (t, o) order by o) as tipos,
         array(select o::int from unnest(p.proargtypes) with ordinality u (t, o)
                where format_type(t, null) in ('uuid', 'uuid[]', 'jsonb') and coalesce(p.proargnames[o], '') !~ '(clave|visto|guardado)' order by o) as con_id
    from pg_proc p
   where p.pronamespace = 'app'::regnamespace and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'execute');
create temp table todas_las_funciones on commit drop as select * from funciones;
delete from funciones where con_id = '{}';

create function pg_temp.valor(f funciones, i int, id uuid) returns text language plpgsql as $$
declare
  p text := f.params[i];
  t text := f.tipos[i];
  v text;
begin
  select replace(quote_nullable(regexp_replace(x.datos ->> p, '\$(\d)', left(id::text, 35) || '\1', 'g')), 'NULL', 'null') into v
    from valores x where x.funcion in (f.nombre, '*') and x.datos ? p order by x.funcion = '*' limit 1;
  if v is null then
    if t in ('uuid', 'uuid[]') then
      v := quote_literal(case when p ~ '(clave|guardado)' then current_setting('pruebas.clave') when t = 'uuid' then id::text else '{' || id || '}' end);
    elsif t = 'jsonb' then
      select quote_literal(coalesce(jsonb_object_agg(m[1], id), '{}')) into v from regexp_matches(f.cuerpo, '->>?\s*''(\w+)''', 'g') m;
    elsif i > f.obligatorios then
      return null;
    elsif exists (select from pg_enum where enumtypid = t::regtype) then
      select quote_literal(enumlabel) into v from pg_enum where enumtypid = t::regtype order by enumsortorder limit 1;
    elsif exists (select from pg_type where oid = t::regtype and typtype = 'c') then
      v := format('(select x from %s x where to_jsonb(x) ->> ''id'' = %L)', t, id);
    else
      v := case when t = 'boolean' then 'true' when t in ('integer', 'smallint', 'bigint', 'numeric') then '1' when t = 'date' then '''today'''
                when t ~ '^timestamp' then '''now''' when t ~ '^time ' then '''08:00''' when t = 'bytea' then 'sha256(''x'')'
                when t ~ '\[\]$' then '''{}''' else '''prueba''' end;
    end if;
  end if;
  return format('%s%s::%s', p || ' => ', v, t);
end $$;

-- La llamada con `id` en el parámetro `cual` (0 = en todos) y `resto` en los demás. Los renglones, ordenados: sin eso la base los da en cualquier orden.
create function pg_temp.llamada(f funciones, id uuid, cual int default 0, resto uuid default null) returns text language sql as $$
  select format('select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text from app.%I(%s) x', f.nombre,
                string_agg(pg_temp.valor(f, i, case when cual not in (0, i) then resto
                                                    when current_setting('pruebas.ajeno') ~ 'e' and f.nombre || '.' || f.params[i] in (select funcion from del_hospital) then pg_temp.id_de('a')
                                                    else id end), ', ' order by i))
    from generate_series(1, cardinality(f.tipos)) i $$;

-- Anota qué tablas cambiaron con renglones de otro servicio, o guardaron un id suyo: los de `pruebas.ajeno`.
create function pg_temp.anotar_cambio() returns trigger language plpgsql as $$
begin
  if coalesce(to_jsonb(old), to_jsonb(new)) #>> '{servicio_id}' ~ current_setting('pruebas.ajeno') 
     -- Un paciente es de su hospital, y la referencia de una persona es un dato que se guarda como llega.
     or (to_jsonb(new) - 'referencia_externa' - case when current_setting('pruebas.ajeno') ~ 'e' then 'paciente_id' else '' end)::text ~ ltrim(current_setting('pruebas.ajeno'), '^') then
    perform set_config('pruebas.cambio', concat_ws(' ', nullif(current_setting('pruebas.cambio'), ''), tg_table_name), true);
  end if;
  return null;
end $$;
do $$
declare t regclass;
begin
  for t in select c.oid from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'privado'::regnamespace) loop
    execute format('create trigger zz_anotar after insert or update or delete on %s for each row execute function pg_temp.anotar_cambio()', t);
  end loop;
end $$;

-- Hace la consulta como esa persona y la deshace. Los ids nuevos y las horas no cuentan para comparar; los sembrados, sí.
create function pg_temp.probar(h text, quien text, consulta text, out contesta text, out cambio text) language plpgsql as $$
declare
  hecha boolean := false;
  estado text; detalle text; pista text;
begin
  perform pg_temp.entrar(h, quien), set_config('pruebas.cambio', '', true);
  begin
    set local role authenticated;
    execute consulta into contesta;
    set constraints all immediate;
    cambio := current_setting('pruebas.cambio');
    hecha := true;
    raise exception 'deshacer';
  exception when others then
    if not hecha then
      get stacked diagnostics estado = returned_sqlstate, detalle = pg_exception_detail, pista = pg_exception_hint;
      contesta := concat_ws(' · ', estado, sqlerrm, nullif(detalle, ''), nullif(pista, ''));
    end if;
  end;
  contesta := regexp_replace(regexp_replace(coalesce(contesta, 'nada'), '(?!(a{8}|b{8}|c{8}|d{8}|e{8}|f{8})-0000-4000-8000)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', '#', 'g'), '\d\d:\d\d:\d\d[.\d]*', '#', 'g');
end $$;

-- ───────────── La prueba ─────────────
create temp table hallazgos (firma text, que text, detalle text) on commit drop;

do $$
declare
  f funciones;
  llegan text[];
  p record;
  comun boolean;
  x record;
  y record;
begin
  for f in select * from funciones order by firma loop
    perform set_config('pruebas.clave', pg_temp.id_de('d', 9)::text, true), set_config('pruebas.ajeno', '^b{8}-', true);
    -- Desde el «b»: ¿en qué sesiones importa si el id existe? Con un solo id basta la primera.
    llegan := '{}';
    for p in select quien from personas where f.propios order by n loop
      x := pg_temp.probar('b', p.quien, pg_temp.llamada(f, pg_temp.id_de('b')));
      y := pg_temp.probar('b', p.quien, pg_temp.llamada(f, pg_temp.id_de('d')));
      if replace(x.contesta, 'bbbbbbbb-', '') <> replace(y.contesta, 'dddddddd-', '') or x.cambio is distinct from y.cambio then
        llegan := llegan || p.quien;
        exit when cardinality(f.con_id) = 1;
      end if;
    end loop;
    if f.propios and llegan = '{}' and f.nombre not in (select funcion from sin_comparar) then
      insert into hallazgos values (f.firma, 'sin dato', x.contesta);
    elsif llegan <> '{}' and f.nombre in (select funcion from sin_comparar) then
      insert into hallazgos values (f.firma, 'sobra en sin_comparar', null);
    end if;

    -- Desde el «a»: los ids ajenos en todos los parámetros y, donde la llamada llega, uno por uno entre los propios.
    perform set_config('pruebas.clave', pg_temp.id_de('c')::text, true);
    for p in select q.quien, u.cual, o.otro, repeat(o.otro, 8) || '-' as suyo
               from personas q, unnest(0 || f.con_id) u (cual), unnest(array['b', 'e']) o (otro)
              where (u.cual = 0 or cardinality(f.con_id) > 1 and q.quien = any (llegan)) loop
      perform set_config('pruebas.ajeno', '^' || p.suyo, true);
      x := pg_temp.probar('a', p.quien, pg_temp.llamada(f, pg_temp.id_de(p.otro), p.cual, pg_temp.id_de('a')));
      y := pg_temp.probar('a', p.quien, pg_temp.llamada(f, pg_temp.id_de('d'), p.cual, pg_temp.id_de('a')));
      comun := p.otro = 'e' and f.nombre in (select funcion from del_hospital);
      if not comun and replace(x.contesta, p.suyo, '') <> replace(y.contesta, 'dddddddd-', '') then
        insert into hallazgos values (f.firma, 'contesta distinto', p.otro || ' ' || p.quien);
      end if;
      if x.contesta ~ '^(42883|42601|42703|42P\d\d) ' then
        insert into hallazgos values (f.firma, 'no se pudo llamar', x.contesta);
      end if;
      if x.cambio <> '' and not (comun and p.quien in ('jefe', 'suplente', 'moderador', 'colegiada')) then
        insert into hallazgos values (f.firma, 'cambia', p.otro || ' ' || p.quien || ': ' || x.cambio);
      end if;
    end loop;
  end loop;
end $$;

do $$
declare v text;
begin
  assert (select array_agg(distinct firma || ' ' || que order by firma || ' ' || que) from hallazgos where firma like 'app.zz\_%')
    = array['app.zz_cambia(uuid) cambia', 'app.zz_lee(uuid) contesta distinto', 'app.zz_sin_dato(uuid,text) sin dato'],
    'La prueba dejó de detectar lo que incumple a propósito';
  delete from hallazgos where firma like 'app.zz\_%';

  select string_agg(distinct format('%s [%s] %s', firma, que, detalle), E'\n  ') into v from hallazgos where que in ('contesta distinto', 'cambia');
  assert v is null, E'Con ids de otro hospital («b») o de otro servicio («e») deben contestar como si no existieran y no cambiar nada:\n  ' || v;
  select string_agg(distinct format('%s [%s] %s', firma, que, detalle), E'\n  ') into v from hallazgos;
  assert v is null, E'No se sabe si la llamada llega a buscar el id. Enséñale en este archivo su dato (`valores`), su renglón (`renglones`) o por qué no aplica (`sin_comparar`):\n  ' || v;
  select string_agg(funcion, ', ') into v
    from (select funcion from valores where funcion <> '*' union select funcion from sin_comparar) z where funcion not in (select nombre from todas_las_funciones);
  assert v is null, 'Ya no existen, quítalas de esta prueba: ' || v;
end $$;

-- ───────────── Tablas y vistas ─────────────
-- Leer: ningún renglón con un id del otro hospital ni, salvo lo de todo el hospital, del otro servicio. Escribir directo: la app no alcanza ningún renglón suyo.
do $$
declare
  p record;
  t record;
  ajenos int;
  propios int;
  vistas regclass[] := '{}';
  todas regclass[] := '{}';
  -- Quirófano y colegiada son de todo el hospital: ahí sí se ve lo del otro servicio.
  del_hospital regclass[] := '{cirugias_otros_servicios, colegiada_asistencias, colegiada_compromisos, colegiada_juntas, colegiada_pausas,
    colegiada_personas, colegiada_solicitudes_cambio, colegiada_suspendidas_mano, sala_excepciones, sala_semana_tipo, sala_servicios_permitidos,
    salas, servicios_hospital}';
  v text;
begin
  for t in
    select c.oid::regclass as tabla, a.leer, a.escribir, a.llave
      from pg_class c, lateral (
        select string_agg(quote_ident(attname), ', ') filter (where has_column_privilege('authenticated', c.oid, attnum, 'select')) as leer,
               string_agg(format('%I = null', attname), ', ') filter (where c.relnamespace = 'public'::regnamespace
                                                                          and has_column_privilege('authenticated', c.oid, attnum, 'update')) as escribir,
               max(attname) filter (where attname in ('id', 'servicio_id', 'unidad_id') and has_column_privilege('authenticated', c.oid, attnum, 'select')) as llave
          from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped and attgenerated = '') a
     where c.relkind in ('r', 'p', 'v', 'm') and a.leer is not null and has_schema_privilege('authenticated', c.relnamespace, 'usage')
       and c.relnamespace in (select oid from pg_namespace where nspname in ('public', 'privado', 'auditoria', 'app', 'storage'))
  loop
    todas := todas || t.tabla;
    for p in select quien from personas order by n loop
      perform pg_temp.entrar('a', p.quien);
      set local role authenticated;
      execute format('select count(*) filter (where x::text ~ %L), count(*) from (select %s from %s) x',
                     case when t.tabla = any (del_hospital) then 'b{8}-' else '(b{8}|e{8})-' end, t.leer, t.tabla) into ajenos, propios;
      if ajenos > 0 then
        v := concat_ws(', ', v, format('%s lee %s', p.quien, t.tabla));
      end if;
      if propios > 0 then
        vistas := vistas || t.tabla;
      end if;
      if t.escribir is not null then
        begin
          execute format('update %s set %s where %I = %L', t.tabla, t.escribir, t.llave, pg_temp.id_de('b'));
          get diagnostics ajenos = row_count;
        exception when integrity_constraint_violation then
          ajenos := 1;
        end;
        if ajenos > 0 then
          v := concat_ws(', ', v, format('%s cambia %s', p.quien, t.tabla));
        end if;
      end if;
      reset role;
    end loop;
  end loop;
  assert v is null, 'Renglones de otro hospital o de otro servicio al alcance: ' || v;
  select string_agg(x::text, ', ') into v
    from unnest(todas) x join pg_class c on c.oid = x where x <> all (vistas) and c.relnamespace <> 'storage'::regnamespace;
  assert v is null, 'Nadie del propio hospital ve renglones, así que no prueban nada. Siémbralos en `renglones`: ' || v;
end $$;

-- ───────────── Con el otro hospital y sin él ─────────────
-- Toda función, reciba ids o no, contesta lo mismo en el «a» esté o no el «b»: ni un renglón ni un conteo dependen de él.
-- El número de renglón de la bitácora (`secuencia`, `cambio_id`) corre para todos los hospitales y no cuenta.
-- Tampoco el cursor que app.ms_renglones trae con su lectura: es app.huella_de_quirofano, de todo el hospital.
create temp table al_azar (funcion text primary key) on commit drop;
insert into al_azar values  -- Contestan un código nuevo cada vez; la libreta, un cursor (lo que ve cada quien se prueba en la 1546).
  ('cambios_desde'), ('cambios_de_la_sesion'), ('fn_cambiar_direccion_hospital'), ('fn_cambiar_invitacion'), ('fn_crear_enlace_piso'), ('generar_codigo_telegram_jefe');
create function pg_temp.contestan() returns table (firma text, quien text, r text) language sql as $$
  select set_config('pruebas.clave', pg_temp.id_de('c')::text, true);
  -- Lo que cambió del otro hospital o del otro servicio también cuenta: puede contestar igual y haberles cambiado algo.
  select set_config('pruebas.ajeno', '^(b{8}|e{8})-', true);
  select f.firma, p.quien, coalesce('cambia ' || nullif(x.cambio, '') || ' · ', '') || regexp_replace(x.contesta, '"(secuencia|cambio_id)": \d+' || case f.nombre when 'ms_renglones' then '|"cursor": "[^"]*"' else '' end, '', 'g')
    from todas_las_funciones f, personas p, pg_temp.probar('a', p.quien, pg_temp.llamada(row(f.*)::funciones, pg_temp.id_de('a'))) x $$;
create function pg_temp.quitar(marca text) returns void language plpgsql as $$
declare t regclass;
begin
  set local session_replication_role = replica;
  for t in select c.oid from pg_class c
            where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'privado'::regnamespace, 'auditoria'::regnamespace) loop
    execute format('delete from %s x where x::text ~ %L', t, marca);
  end loop;
  set local session_replication_role = origin;
end $$;
-- Con todos, sin el otro hospital y sin el otro servicio.
create temp table con_todos on commit drop as select * from pg_temp.contestan();
do $$ begin
  assert (select count(distinct firma) from con_todos where firma in ('app.egresos_de_hoy()', 'app.egresos_de_la_guardia()') and r ~ '"cama": "SALE"') = 2,
    'Las listas de egresos salen vacías: no prueban nada';
end $$;
do $$ begin perform pg_temp.quitar('(b{8}|f{8})-'); end $$;
create temp table sin_el_otro on commit drop as select * from pg_temp.contestan();
do $$ begin perform pg_temp.quitar('e{8}-'); end $$;
create temp table solo on commit drop as select * from pg_temp.contestan();
do $$
declare
  v text;
  -- La clave de una lista que es de todo el hospital no se repite entre sus servicios: se rechaza.
  del_hospital_usada text := '^23505 .*\(unidad_id, clave_idempotencia\)=';
begin
  assert (select array_agg(id order by id) from public.servicios where id::text ~ '^([a-f])\1{7}-0000-4000-8000') = array[pg_temp.id_de('a')], 'sigue ahí otro servicio';
  create temp table distintas on commit drop as
    select z.firma, z.quien, split_part(split_part(z.firma, '.', 2), '(', 1) as nombre, z.falta, z.con, z.sin
      from (select c.firma, c.quien, 'el otro hospital' as falta, c.r as con, s.r as sin from con_todos c join sin_el_otro s using (firma, quien) where c.r <> s.r
            union all
            select c.firma, c.quien, 'el otro servicio', c.r, s.r from sin_el_otro c join solo s using (firma, quien) where c.r <> s.r and c.r !~ del_hospital_usada) z;
  assert (select count(distinct falta) from distintas where firma = 'app.zz_cuenta()') = 2, 'La prueba dejó de detectar la que no filtra';
  select string_agg(z.linea, E'\n  ' order by z.linea) into v
    from (select format('%s [sin %s: %s] %s → %s', firma, falta, string_agg(quien, ', ' order by quien), left(min(con), 200), left(min(sin), 200)) as linea
            from distintas where firma not like 'app.zz\_%' and nombre not in (select funcion from al_azar)
             and not (falta = 'el otro servicio' and nombre in (select funcion from del_hospital))
           group by firma, falta) z;
  assert v is null, E'Contestan distinto si el otro no está; filtra con el servicio o la unidad de la sesión:\n  ' || v;
  select string_agg(funcion, ', ') into v from del_hospital where split_part(funcion, '.', 1) not in (select nombre from todas_las_funciones);
  assert v is null, 'Ya no existen, quítalas de `del_hospital`: ' || v;
  select string_agg(funcion, ', ') into v from al_azar where funcion not in (select nombre from distintas);
  assert v is null, 'Ya no contestan al azar o ya no existen, quítalas de `al_azar`: ' || v;
end $$;
rollback;
