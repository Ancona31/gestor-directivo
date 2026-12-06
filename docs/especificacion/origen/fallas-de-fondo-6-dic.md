# Fallas de fondo del 6 dic: protocolo atorado, cancelar que no cancela, posquirúrgico sin cirugía

Origen: prueba de Ángel en staging (6 dic 2026) y entrevista posterior. Guiones de reproducción en
`docs/estado/diagnosticos/` (`cabecera.sql`, `r1.sql`, `r2.sql`, `deteccion.sql`).

## Lo que dijo Ángel

- A un paciente del censo «le quité lo grave, lo cambié de cama y le completé lo que hacía falta». Después: apareció un pendiente de Hb posquirúrgica sin estar operado ni programado; al picar «Cancelar» solo se cierra la ventana y el pendiente sigue ahí (no pregunta el motivo); «Completar protocolo» abre una pantalla que dice «no le falta nada» pero el estado no cambia a programar.
- «No quiero una corrección por encima… quiero que encuentren cuál es el pedo… seguramente ya venía de atrás… No quiero que me destraben este paciente.»
- «Necesito que esto deje de pasar»: no quiere tener que reinstalar ni recargar la app tras cada cambio.

## Diagnóstico (demostrado en base local)

1. **Cancelar:** el «Cancelar» de `HojaAsignar` solo cierra la hoja. Anular (con motivo) vive tras «⋯», que se esconde si `app.pendiente_nace_solo`, y esa función clasifica por **tipo** (`hb_posquirurgica`, `rx_control`…), no por origen. Lo escrito a mano de esos tipos no lo puede quitar nadie desde la ficha. Antiguo (0141, 30 nov); agravado por 0565 y 0604.
2. **Protocolo atorado:** tres cálculos de «qué falta» (`app.semaforo_de`/`estado_derivado`, `app.protocolo_de`, y `faltaDelProtocolo` en TS). La página `/protocolo` solo usa el último, que ignora: grave, glucosa no operable, TSH crítica o alterada, VPO/VPA «no apto», Hb/TP/plaquetas fuera de rango, VPA sin resultado aunque su pendiente esté cancelado (0598), estado manual. Antiguo (29 nov).
3. **Hb posquirúrgica en no operado:** ninguna regla la crea sola; se puede pedir a mano para cualquier paciente (n1) y el ingreso posquirúrgico de urgencia la sugiere sin registrar cirugía. No hay invariante de «operado».
4. **Versión vieja abierta:** no fue la causa, pero puede pasar: sin `deploymentId`, sin sondeo de versión, y 46 `.catch(() => null)` sobre acciones que callan el error de cliente desactualizado.

## Decisiones de Ángel (entrevista, 6 dic)

| Tema | Decisión |
|---|---|
| Correcciones de fondo | Las cuatro: una sola fuente de «qué le falta», cancelar según origen real, «posquirúrgico» solo con cirugía, actualización sola de versión |
| Anular lo escrito a mano | Quien lo escribió (10 min) y el jefe siempre; con motivo |
| «No aplica» a lo nacido por regla | **Cualquiera, con motivo**; queda registrado quién y por qué |
| «Hb posquirúrgica» en no operado | Apagada con el porqué («No está operado») |
| Versión nueva | Se recarga sola en momento seguro (nunca con diálogo abierto o texto a medias) |
| «Completar protocolo» con algo que no se captura ahí | Dice el motivo con su número y da acceso directo a lo que lo resuelve |
| Dos Hb posquirúrgicas abiertas y una captura | Cierra solo la más antigua |
| Hoja de transfusión impresa con varios pedidos | Cuenta para todos los abiertos (como está) |
| Serie nueva con un suelto del mismo tipo abierto | Quedan las dos (como está) |
| «Devolver al censo» | No revive series (como está) |
| Tira plegada del teléfono | No cuenta como «visto» (como está) |
| PIN del jefe | Tope de 7 días se queda; sin aviso; regla de PIN obvios solo para el jefe («no es seguridad nacional») |
| Varios pendientes del mismo tipo | Sí; el rechazo era defecto (q1, 0605) |
| Reporte del piso, «Esperan envío a otra unidad» | Aprobado |

## No se habló

- Qué hacer con los pacientes que las consultas de detección encuentren atorados en staging (no destrabar a mano sin preguntar).
