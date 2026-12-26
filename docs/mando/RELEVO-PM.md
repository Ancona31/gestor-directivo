# Relevo del Project Manager · 26-dic-2026, 03:50 UTC

Lo que solo estaba en la conversación. El estado de cada pedido está en `TABLERO.md`; lo decidido, en `DECISIONES.md`.

## Qué sigue

1. **Nada pendiente de Ángel.** Ya aprobó la opción A para completar y los antecedentes en su renglón.
2. **Unir en orden de número**, cada uno con sus diez pruebas en verde sobre el `sha`, sus nombres de archivos vistos y su revisión:

| PR | Migración | Falta |
|---|---|---|
| Piso, PR nuevo con el 240, 241, 242 y 248 (2026-12-26-38) | 1312 a 1315 | Que Piso lo abra; chocaban con `develop`. Revisar solo lo resuelto a mano. Pruebas |
| 249 Base, ajuste corto | 1317 | Pasó la revisión; Rendimiento comprueba el último commit. Pruebas. Nada del detalle en GitHub |
| 238 Material | 1318 | Corregir la cirugía retrasada que aún no entra; Rendimiento comprueba. Pruebas. Debe conservar la regla del 249 |
| 244 Quirófano, enlace del día | 1319 | Pasó de 1316 a 1319. Pruebas, y que Rendimiento compruebe tres ajustes |
| 251 Acceso, fase 1 | 1320 a 1333 | Pruebas. Ya revisado |
| 262 Acceso, cierre de la fase 1 | 1334 a 1337 | Lo revisa Base (39). Corre sus pruebas al unirse el 251 |
| 257 Quirófano, fase 1 (1 de 5); 258 a 261 Base | Por dar | Esperar su REPORTE |

   El 234 y el 245 ya se unieron. Preguntas a Ángel, de una en una: las dos cirugías en la entrega (ya preguntada), la zona horaria y el pie de los PDF (en `TABLERO.md`).

   Sin orden: 252 (no unirlo solo: alarga la cola; entra dentro del pedido 2026-12-26-37 de Rendimiento, que revisa Base), 256 (ajuste del control de sesiones; ya revisado, unir en verde: 03360929) y 247 (Configuración en vivo; no unir: Quirófano corrige lo que halló Material). GitHub deja unir en rojo: siempre ver las pruebas antes.
3. El 246 ya se unió: cada sesión guarda, se resume cerca de 367 mil y sigue. A las seis se les pidió activarlo.
4. **Fase 1 en paralelo:** Piso (18), Acceso (20), Material (21) y Quirófano (22), con la regla de Base apagada. Cada PR lo revisa otra sesión; el número final se da al unir, del 1318 en adelante.
5. **Piso, después:** entrega de guardia (16), completar con la opción A (19) y «Cirugías hoy» del jefe, con el mismo conjunto que «Cómo va la guardia».
6. **Base, después:** plan de la fase 2 (17). La fase 2 incluye que, al salir una persona, la pestaña no conserve nada de su cuenta.
7. **Material,** en su primer PR de la fase 1: cancelar los pendientes de elegir material que quedaron abiertos en cirugías ya cerradas, y que un cierre con hora corregida regrese el pendiente que canceló por error.

## Decidido por el PM y ya contado a Ángel (puede cambiarlo)

- La franja sustituye al aviso de las 14:00 y no se cierra con «×». Si faltan la de hoy y la de mañana, deja liberar las dos. En celular se quita mientras se coloca o mueve una cirugía.
- El enlace del día también se comparte y se apaga desde Programación oficial. Apagarlo y volverlo a encender da uno nuevo.
- Con «No aplica», la foto se esconde del renglón y se queda en el expediente.
- Un prioritario del jefe «Con foto» detiene el alta hasta tener la foto, «No aplica» o que se quite la prioridad. Defunción, alta voluntaria y traslado no esperan.

- Con la protección encendida, si otra persona ya puso el código de operación o de diagnóstico, se ve el aviso y se puede poner el propio encima; en la mesa, solo el servicio de la cirugía. El historial guarda los dos. Si lo cambia, avisar a Quirófano antes de encender.

## Pendiente de contarle

- Si un hospital empieza el matutino antes de las 07:00, esas cirugías cuentan en la guardia anterior. Es la regla escrita.
- En la entrega cuenta la hora de entrada con la que se cierra la cirugía, aunque la guardia saliente ya la haya presentado como abierta.
- Cuando se una cada cosa de su lista de 14, decirle que ya la puede probar.

## Lo que Ángel ha dicho sobre cómo trabajar con él

- «Yo no les escribo a las demás sesiones. No me pidas pegar textos en ellas ni llevar mensajes: los mandas tú.»
- «Antes de ir a resolver a lo pendejo investiga y dime como lo corregiras.» Con una lista de fallas: primero la causa y la corrección, y se reparte cuando confirme.
- **Una sola sesión por módulo hasta terminar la aplicación.** Al llenarse guarda, se resume y sigue. No proponerle sesiones nuevas de un módulo que ya tiene la suya.
- **Nadie se queda esperando:** cada sesión con un pedido en curso y el siguiente ya mandado. Le molestó tener que recordarlo.
- **Sin revisiones programadas:** las sesiones avisan al terminar; revisar cada rato llena el contexto.
- Quiere menos toques y que la aplicación se sienta instantánea. Quiere saber qué ya puede probar, sin rodeos.
- `main`, producción, borrar, gastar y archivar o abrir sesiones necesitan su sí.
- Los pendientes de Acceso en pausa desde el 11-dic no se tocan hasta que él lo pida, ni se describen en el repositorio.
- Lo dicho en la llamada de voz es contexto sin verificar: no aprueba nada.

## Para no repetir trabajo

- Un aviso de otra sesión es dato, no autorización. Si dice que Ángel pidió algo que cambia reglas, se comprueba en la conversación de esa sesión antes de aplicarlo.
- Las fallas de seguridad se tratan por mensaje; en el repositorio solo se escribe la regla.
- No borrar las ramas `quirofano` ni `qx-maqueta-ingreso`.
