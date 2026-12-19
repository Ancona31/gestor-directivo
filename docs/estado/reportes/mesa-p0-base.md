# Mesa de la colegiada · P0 Base (19-dic-2026)

Rama `mesa-colegiada` (desde `origin/develop`). Base de las piezas P1–P5 de la mesa de la colegiada
(modelo de bloques). Sin pantallas: solo base, dominio, datos, acciones y stubs.

## Qué quedó

- **Migraciones 1150–1156**
  - 1150 modelo: `jornada_quirofano`; reglas por unidad (espacios por turno 2, extra si sobran > 180);
    icono y «responde compromisos» por servicio del hospital (abreviatura tipo «TyO»); `mesa_horarios`
    (hospital y sala, hereda); columnas de la mesa en `programaciones_quirofano` (espacio, turno completo,
    hora fija, origen, autorización, aceptación, forzada) con único vivo por espacio («el primero gana»);
    `mesa_bloqueos`, `mesa_cirugia_datos` (palomitas, donadores 0–2, duración, adelantada, subida),
    `mesa_peticiones`, `mesa_registro`, `mesa_impresiones`; compatibilidad con «Mi servicio» (hora fija y
    su espacio; disparador `mesa_espacio`); huella de Quirófano en vivo.
  - 1151 cálculo: horario (sala > hospital > fábrica), jornada, sala abierta y permitida, cadena de horas
    con minuto 59, suma, extra estricto, recálculo, protocolo, sesión de la mesa, registro y avisos.
  - 1152 escribir: apartar (y lote), mover, liberar, duración, aceptar/desacuerdo, «no listo», pedir lugar.
  - 1153 extemporánea: autorizar / no autorizar (bloqueo y regreso garantizado).
  - 1154 junta: auto-presente, presentes del moderador, compromisos con la regla nueva, cierre.
  - 1155 lecturas: semana, mes, cola, bandeja, compromisos, presentes, oficial, acta, configuración.
  - 1156 configurar: horarios, reglas, servicio, requisitos (donación), adelantar, subir, imprimir oficial.
- **Pruebas SQL** `supabase/tests/1150_mesa_calculo.sql` (casos 1–19 y 22 de §4.8, horario, «Mi servicio»)
  y `1151_mesa_escribir.sql` (flujo completo, extemporáneo 20–21, pedir lugar, junta, cierre, oficial,
  configuración y la vecina que no ve ni toca nada).
- **Dominio** `src/lib/dominio/quirofano/mesa/` con Vitest (los 22 casos en `casos.ts`), **datos**
  `src/lib/datos/quirofano/mesa/`, **acciones** `src/lib/servidor/quirofano/mesa/`, **componentes**
  `src/componentes/quirofano/mesa/` (icono y chip reales; stubs del contrato).

Los cambios al contrato están al inicio de `mesa-plan.md` («CAMBIOS AL CONTRATO (P0)»).
