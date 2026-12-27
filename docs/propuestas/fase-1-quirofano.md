# Quirófano · orden de trabajo de la fase 1 (pedido 2026-12-26-22)

Sobre las 116 funciones de Quirófano de `scripts/guardados-permitidos.json` (115 después del PR 1). **14 PR.** Migraciones 1361 a 1363 (ya con su número final) y provisionales hasta 1479.
Orden: lo que pierde información, «Deshacer» que pisa, lo que rechaza de más, y al final lo de poco efecto o que solo pide un comentario.
**R** = reproducido en `guardados_quirofano.sh`; **L** = leído en el código. M = Mi servicio, C = Colegiada, A = Ajustes. «Comparte»: con qué otro módulo.
En cada PR: lo visto y la clave desde la pantalla, tarjeta de choque, dos personas a la vez, vecina, y quitar función y caso de las listas. Todo apagado.

**Se entregan en 5 PR, por pantalla** (Project Manager, 26-dic: los menos que se puedan revisar bien). Abajo, «PR n» es la pieza n:
A. Ficha, códigos y cola: piezas 1, 2 y 3 (PR 257). B. Ajustes: 4, 5, 11 y festivos de la 12. C. Colegiada: 6, 7, 8 y resto de la 12. D. Mover y deshacer, en Mi servicio y la mesa: 9 y 10. E. Decisiones de una vez, comentarios y permisos: 13 y 14.
**Decidido:** a las 20 funciones sin pantalla se les quita el permiso de la app, sin borrarlas, tras comprobar que no las usan una pantalla, una tarea programada, el sembrado ni una prueba de navegador. «Dejar…» aparte de la X lo agrega Base; no se espera.

## 1. Hoy se pierde información
**PR 1 · Datos de la ficha (1361) · hecho en `qx-fase1-datos-ficha`** · R
- `fn_ms_datos`. M: ficha en computadora y teléfono. Comparte: nada; `cirugias` la escriben también Piso y el cierre. Riesgo bajo.

**PR 2 · Códigos y datos de la cirugía (1362)** · R; que al segundo se le diga «guardado», R
- `fn_completar_codigo`, `fn_mesa_completar_codigo`, `fn_mesa_requisitos` (donadores), `fn_mesa_poner_anestesiologo`, `fn_mesa_poner_procedencia`.
- M, C, programación oficial, ficha de la mesa. Comparte: ninguna función; Piso lee el código en sus pantallas. Riesgo medio: diagnóstico y operación son clínicos.

**PR 3 · Orden de la cola (1363)** · R
- `fn_ordenar_cola`. M, computadora y teléfono. Comparte: nada. Riesgo bajo: el orden es un solo dato; si otro lo movió, choca.

**PR 4 · Horario, reglas y nombre de la sala (1425)** · R (6 casos)
- `fn_mesa_guardar_horario`, `fn_mesa_guardar_reglas`, `fn_guardar_sala`. A: Salas y horario. Comparte: nada.
- Riesgo alto: cambia los lugares de todo el hospital; se compara turno por turno y falta el renglón que apartar la primera vez.

**PR 5 · Servicios del hospital y vigencias (1426)** · R (4 casos)
- `fn_elegir_servicios_hospital` (lista: suma y quita), `fn_guardar_servicio_hospital`, `fn_mesa_guardar_servicio`, `fn_configurar_vigencias_externa`.
- A: Servicios, Vigencias. Comparte: `configuracion_servicio` con Piso y Acceso (su versión sube con cualquier ajuste). Riesgo medio.

**PR 6 · Compromisos de la junta (1465)** · R
- `fn_revisar_compromiso`, `fn_mesa_guardar_compromiso`, `fn_guardar_compromiso`, `fn_anular_compromiso`. C: junta y compromisos. Riesgo bajo.

**PR 7 · Personas de la colegiada (1466)** · R (2 casos)
- `fn_guardar_persona_colegiada`. C: Personas. **Comparte con Acceso:** por dentro llama a `fn_cambiar_datos_colegiada`; espera a que Acceso la cambie (1324–1326).
- Riesgo medio: nombre y cargo están en dos tablas; van en una sola operación.

**PR 8 · Acta y enlace público (1467)** · L: primero reproducirlo
- `fn_poner_foto_acta`, `fn_quitar_foto_acta`, `fn_reservar_foto_acta`, `fn_enlace_publico`, `fn_enlace_envio_automatico`.
- C: Enlace y actas. Riesgo medio: cambiar el enlace deja sin entrar a quien tenía el anterior. Depende de la 1334, que cambia el enlace.

## 2. «Deshacer» que pisa
**PR 9 · Mover en Mi servicio (1452)** · R todas, también que dos personas a la vez se esperen entre sí y una falle · hecho en `qx-fase1-mover`, con pantallas
- `fn_ms_mover`, `fn_ms_desprogramar`, `fn_ms_ordenar_turno`, `fn_ms_duracion`, `fn_ms_programar`, `fn_ms_reprogramar`, `fn_ms_prestar`, `fn_ms_recuperar`.
- M completo. Riesgo alto: una cirugía recorre a las demás y sube su versión; lo visto es el lugar, no la versión. También quita el rechazo de más «tiempo y mover».
- Comparte: nada; Piso solo lleva a Mi servicio para programar, pero la cama y el estado del paciente cambian con esto. Partirlo en dos si pasa de lo revisable: mover/tiempo y prestar/ordenar.

**PR 10 · Mover en la mesa (1453)** · R mover, tiempo y regresar a la cola; subir y adelantar no pierden nada · hecho en `qx-fase1-mover`, con pantallas
- `fn_mesa_mover`, `fn_mesa_liberar`, `fn_mesa_duracion`, `fn_mesa_apartar`, `fn_mesa_apartar_lote`, `fn_mesa_subir`, `fn_mesa_adelantar`.
- C, computadora y teléfono. Entre servicios distintos. Riesgo alto, igual que el 9.

**PR 11 · Días, servicios y cierres de la sala (1427)** · R (3 casos); «Restaurar sala», L
- `fn_mesa_guardar_dias_sala`, `fn_mesa_guardar_permitidos`, `fn_mesa_devolver_tramos`, `fn_quitar_sala`, `fn_ms_restaurar_sala`, `fn_ms_cerrar_fecha`, `fn_ms_quitar_cierre`, `fn_ms_ofrecer`.
- A: Salas. Deshacer los servicios son hoy dos pasos: van en uno. También quita el rechazo de más de los días. Riesgo medio.

## 3. Rechaza de más
**PR 12 · Junta, pendientes y festivos (1471; festivos, en la de Ajustes, 1427)** · R hora de la junta; L lo demás
- `fn_guardar_junta`, `fn_mover_junta`, `fn_quitar_junta`, `fn_pausar_colegiada`, `fn_editar_pendiente`, `fn_quitar_pendiente`, `fn_restaurar_pendiente`, `fn_guardar_festivo`, `fn_anular_festivo`.
- C: configuración y pendientes; A: Festivos. Riesgo bajo.

## 4. Poco efecto o solo un comentario
**PR 13 · Decisiones de una vez (1454)** · L: «gana el primero», y al segundo se le dice quién y a qué hora. «Abrir la carga» abre solo la semana que se veía; «ya no está lista» compara el lugar que se veía · hecho en `qx-fase1-decisiones`
- Cierre: `fn_cerrar_cirugia`, `fn_suspender`, `fn_anular_cierre`, `fn_destino_tras_cirugia`, `fn_reprogramar`, `fn_ligar_cirugia`.
- Mesa: `fn_mesa_autorizar`, `fn_mesa_decidir`, `fn_mesa_no_listo`, `fn_mesa_pedir_lugar`, `fn_mesa_responder_peticion`, `fn_mesa_responder_propuesta`, `fn_mesa_presente`, `fn_mesa_llegue`, `fn_mesa_liberar_oficial`, `fn_mesa_version_oficial`.
- Ciclo: `fn_abrir_ciclo`, `fn_iniciar_junta`, `fn_cerrar_colegiada`, `fn_programar_pendiente`, `fn_solicitar_pendiente`, `fn_regresar_a_pendientes`, `fn_quitar_persona_colegiada` (llama a `fn_baja_colegiada`, de Acceso), `fn_quitar_servicio_hospital`.
- Consulta externa: `fn_renovar_estudio_externa`, `fn_retirar_externa`.
- **Comparte con Piso** el cierre y `fn_ligar_cirugia` (la llama `fn_urgencia_del_ingreso`). Riesgo medio por el cierre: si alguna pierde algo, sube a la parte 1 con su caso.

**PR 14 · Solo comentario `guardado: …` (1454, junto con la 13)** · riesgo bajo; se leyó cada función · hecho en `qx-fase1-decisiones`
- «Solo agrega» y con clave: `fn_anotar_pendiente`, `fn_solicitar_externa`, `fn_solicitar_urgencia`, `fn_generar_anexo`, `fn_emitir_hoja_del_dia`, `fn_emitir_hojas_quirurgicas`, `fn_reimprimir_hoja_quirurgica`, `fn_paquete_urgencia`.
- «Solo agrega»: `fn_agregar_personas_colegiada` (llama a una de Acceso), `fn_mesa_agregar_apoyo`, `fn_mesa_servicio_otro`, `fn_reservar_archivo_externa`. «Repetirla deja lo mismo»: `fn_estrenar_quirofano`, `fn_mesa_avisos_vistos`.
- Ninguna pantalla las llama: `fn_programar`, `fn_mover_programacion`, `fn_recorrer`, `fn_intercambiar`, `fn_desprogramar`, `fn_deshacer_cambio`, `fn_guardar_excepcion`, `fn_anular_excepcion`, `fn_guardar_semana_tipo`, `fn_guardar_turnos`, `fn_marcar_asistencia`, `fn_anotar_suspendida`, `fn_anular_suspendida`, `fn_cancelar_colegiada`, `fn_cargar_colegiada`, `fn_mover_colegiada`, `fn_recorrer_colegiada`, `fn_intercambiar_colegiada`, `fn_solicitar_cambio`, `fn_resolver_cambio`.
- A estas 20 un comentario no las vuelve seguras. Se les quita el permiso a la app (salen de la lista solas); las otras funciones las siguen llamando. Ninguna pantalla, tarea programada ni sembrado las usa. Las pruebas que preparaban su escenario con ellas las llaman por dentro (`e2e/apoyo/por-dentro.ts`, `supabase/tests/lib/sin_pantalla.sql`).

## Encender
Cuando estén unidos los PR 1 a 11, en todos los servicios del hospital a la vez: comparten salas y programación. Antes, medir guardar y abrir con Rendimiento.
