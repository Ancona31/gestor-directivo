# Historial de pendientes en la ficha (30 nov)

Ángel, al probar en staging: al marcar un pendiente como realizado desaparece de la ficha y ya no se puede saber si el paciente lo tuvo. Decisión:

- **Un pendiente resuelto no desaparece.** Queda palomeado, con la fecha en que se completó (y quién lo hizo), como seguimiento del paciente.
- **Protocolo prequirúrgico siempre a la vista:** laboratorios, VPO, valoración preanestésica, electrocardiograma, rayos X y demás renglones del protocolo se muestran siempre en la ficha con su estado (pendiente o hecho con fecha), aunque ya estén completos.
- **Los demás pendientes** (los agregados a mano, "Otros"): al resolverse salen de la lista activa para no hacerla infinita en estancias largas (30 a 50 días o más), pero se consultan en "Otros pendientes" entrando a su historial de completados.
- **Foto después:** desde el renglón completado se ve la fecha y se puede agregar la foto aunque ya haya pasado el día en que se completó (por ejemplo, un electrocardiograma marcado sin foto).

## Foto en espejo con el teléfono plegable abierto (cerrado, sin cambios en la app)

Ángel lo aisló: con el teléfono plegable abierto, la vista de la cámara del sistema se pone en espejo después de que la pantalla rota; la foto guardada sale normal. Es comportamiento de la cámara del sistema, no de la app. Decisión: no se corrige desde la app ni se agregan botones de voltear o girar.

## Radiografías y antigüedad de los pendientes (Ángel, 30 nov)

- **Ninguna radiografía se da por hecha.** Llegue por la vía que llegue (incluido el posquirúrgico, que con frecuencia sube sin rayos X), la radiografía solo cuenta como hecha si el usuario la marca. Si no la marca, no está.
- **La radiografía de la lesión** es renglón del protocolo y nace pendiente siempre.
- **Radiografía de control posquirúrgica:** al completarse una cirugía aparece sola como pendiente. El residente la marca como completada y agrega la foto si la tiene; si no, sigue pendiente.
- **Antigüedad:** el sistema guarda fecha y hora en que nació cada pendiente y muestra cuánto tiempo lleva sin completarse.

## La antigüedad no se puede falsear; alerta de 72 horas (Ángel, 30 nov)

Para qué sirve la fecha de nacimiento: el jefe lleva el seguimiento (por ejemplo, desde cuándo se pidió una interconsulta a cardiología, para reclamar) y comprueba que el trabajo se hace. Por eso:

- **Posquirúrgico:** solo nace la radiografía de control, no la de la lesión (queda como está).
- **Deshacer conserva la fecha de nacimiento.** Deshacer un "hecho" reabre el mismo pendiente con su fecha original; el contador nunca vuelve a cero. No debe existir ninguna vía para reiniciar la antigüedad de un pendiente que sigue sin hacerse (ni deshacer, ni anular y volver a crear sin dejar rastro).
- **Pendiente agregado por error:** se puede quitar, pero como anulación con motivo y registro (sin borrar), visible para el jefe.
- **Alerta de 72 horas:** un pendiente con más de 72 horas sin resolver es alerta. En la consola del jefe (tablero del servicio) hay una vista de los pendientes más antiguos por completar, con esa alerta.

Criterio del orquestador, por confirmar con Ángel al verlo: el umbral de 72 h es configurable por el jefe; anula sin restricción quien creó el pendiente durante los primeros 10 minutos y después solo el jefe; los pendientes que nacen solos (protocolo, Rx de control) no se anulan por el personal; el jefe ve los anulados.
