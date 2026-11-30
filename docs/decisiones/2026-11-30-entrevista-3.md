# Entrevista 3 con Ángel (30 nov)

Decisiones tomadas por Ángel. Pendientes de construir salvo que se indique.

| Tema | Decisión |
|---|---|
| "Anular ingreso" | Solo lo ven quien ingresó al paciente y el jefe. |
| Alta con ambulancia por pedir | Queda como alta demorada (motivo: espera ambulancia) y se egresa cuando se va. |
| Prealta | No se pide hora estimada. |
| Entrega de guardia | Quien entrega elige de la lista a quien recibe; queda registrado. |
| Unidad de destino en traslados | Lista que teclea el jefe, más "Otra" con texto libre. |
| Alta voluntaria | Foto del formato firmado opcional; no bloquea el egreso. |
| Lateralidad | Derecho, Izquierdo, Bilateral, No aplica. |
| Cirugía mayor | La marca el médico (Sí/No) al capturar el posquirúrgico. |
| Incapacidades (E-18) | **Se quita del censo**: sin contador ni alertas. Los días siguen después de la cirugía y el censo no es el lugar para darles seguimiento. Si se ocupa, se agrega después. |
| Logos institucionales (E-16) | Los sube Ángel al membrete; el sistema sale sin logos. |
| Respaldo (E-14) | Diario de Supabase más volcado nocturno propio; sin recuperación a punto en el tiempo. |
| Datos reales (E-01) | Puerta formal antes de producción: se construye con datos de prueba; antes del primer paciente real, autorización escrita y aviso de privacidad. |

Siguen abiertas: E-02 (titularidad y licencia; el repo ya es público), E-21 (contratos; se ve con los Exceles al estandarizar el bloque administrativo), detalles de turnos y ausencias, y "cirugías de hoy" (se resuelve con el bloque quirúrgico).

## Diagnóstico: código CIE-10 más complemento (prueba de Ángel, 30 nov)

- El diagnóstico tiene dos partes: el **código CIE-10** del catálogo y el **complemento diagnóstico**, texto libre con el diagnóstico como lo maneja el servicio (ejemplo: S52.0 y "Fractura de olécranon derecho").
- En el censo en pantalla e impreso se muestra **código, guion y complemento**: `S52.0 - Fractura de olécranon derecho`. La descripción oficial del CIE-10 no se muestra en el censo; solo sirve para buscar el código.
- Si no hay código CIE-10, el diagnóstico es solo el complemento.
- Criterio del orquestador, por confirmar con Ángel: el complemento es obligatorio; el código se puede dejar para después y queda como pendiente.
