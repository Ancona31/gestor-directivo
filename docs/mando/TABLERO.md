# Tablero

Solo escribe el PM. Lo terminado se queda hasta cerrar la fase; luego se borra de aquí y vive en el estado del módulo.

**Fase actual:** 1, proteger los guardados que pierden información. El montaje quedó completo. · **Actualizado:** 26-dic-2026 · Lo que sigue, paso a paso: `RELEVO-PM.md`

## Sesiones

| Sesión | Qué cuida | Situación | Siguiente paso | Id |
|---|---|---|---|---|
| Base | Separación entre hospitales, avisos en vivo, protección de guardados, cuenta del dueño | Trabajando | Revisar el PR 262; reportar los PR 258 a 261 | `session_01SFKuRUemeSW1rkjuQ37WxE` |
| Piso | Pacientes, pendientes, guardias, pase de visita, infecciones y egresados | Trabajando | Alergias con antecedentes; luego completar con la A y «Cirugías hoy» | `session_01SFKuRTpUWrqjzvWLP2onoG` (archivadas: `session_01SFKuRXH9DBpd3CVnVuTb31` y `session_01SFKuRXmfDNeWQUJhvYcqnJ`) |
| Quirófano | Programación, mesa, colegiada, moderador | Trabajando | PR 244 y comprobar el 263; fase 1 (PR 257, 1 de 5); luego el 247 | `session_01SFKuRWs5cd9RVzFAgmdX45` (anterior, archivada: `session_01SFKuRV82jVAox9jgV5VHiQ`) |
| Material | Pedidos, proveedores, contratos y hoja de consumo | Trabajando | PR 238 y fase 1 | `session_01SFKuRW25L3oviYkABm6fqp` (anterior, archivada: `session_01SFKuRUgfVKUJ9E6H4w4WyE`) |
| Acceso | Entradas, códigos, permisos, configuración de personas | Trabajando | Mensajes de error y su PR de la fase 2 (40) | `session_01SFKuRTtaKXYrWyQCigdLBY` (anterior, archivada: `session_01SFKuRTot3azC5UUBE1FMtK`) |
| Administrativo | Calendario del servicio, vacaciones, conflictos y contacto con pacientes, incapacidades, reportes | Falta crear | Fase 11 | — |
| Indicadores | Tablero con gráficas del manual metodológico | En espera | Fase 14 | `session_01SFKuRYBiZcGUvjX99YFA5v` |
| Telegram | Telegram, correo y centro de avisos | En espera | Fase 15 | `session_01SFKuRTt6JRRoKQJhGKnaqz` |
| Configuración inicial | Guía para arrancar un servicio | En espera hasta que la app esté completa | Fase 16 | `session_01SFKuRVpbGN38z97m3zVaho` |
| Estética | Que web y apps sigan las mismas reglas de diseño | Falta crear | Reunir las reglas actuales | — |
| Apps nativas | iPhone y Android con Expo | Falta crear, al terminar la app | Nada | — |
| Rendimiento | Mide cada fase: velocidad al usarla y con 50, 100 y 300 personas | Trabajando | Comprobar 249, 238 y 244; luego acortar la cola (37) | `session_01SFKuRXx8FkDXqgZiQSLRDy` (anterior, abierta otra vez por pedido de Ángel el 25-dic, sin pedidos: `session_01SFKuRVoDQqTGgsLZfjVSi9`) |
| Revisor independiente | Busca fallas e intenta cruzar de hospital; uno nuevo por fase | Falta crear | Cierre de la fase 1 | — |
| Producción y piloto | Ambiente real, respaldos, entrada de hospitales | Falta crear | Fase 17 | — |

Cada módulo tiene una sola sesión hasta terminar la aplicación: al llenarse guarda su relevo, se resume y sigue. Las demás sesiones viejas de Argus no reciben trabajo. Si tienen algo sin entregar, el PM lo pasa a la sesión que corresponde.

## En curso

| Pedido | Sesión | Desde | Situación | Espera a |
|---|---|---|---|---|
| 2026-12-24-1 · Estado y relevo de Piso (ensayo) | Piso anterior | 24-dic-2026 | Retirado: no lo empezó porque el cambio de mando solo le llegó por otra sesión y tenía pedido no escribir documentos sin que Ángel lo pidiera | — |
| 2026-12-24-2 · Estado y relevo de Piso (ensayo) | Piso | 24-dic-2026 | Terminado y unido (PR 219). **Ensayo:** salió bien con la sesión nueva; la anterior no aceptó el pedido. El candado detuvo el cambio en `src/` | — |
| 2026-12-24-3 · Estado y relevo de Quirófano | Quirófano | 24-dic-2026 | Terminado y unido (PR 224) | — |
| 2026-12-24-4 · Estado y relevo de Material | Material | 24-dic-2026 | Terminado y unido (PR 223) | — |
| 2026-12-24-5 · Estado y relevo de Acceso | Acceso | 24-dic-2026 | Terminado y unido (PR 222) | — |
| 2026-12-24-8 · Rescatar las maquetas aprobadas el 22 y 23-dic | Quirófano anterior | 24-dic-2026 | Terminado y unido (PR 226): oficial, vista concentrada, acta y celular | — |
| 2026-12-24-6 · Estado y relevo de Rendimiento | Rendimiento | 24-dic-2026 | Terminado y unido (PR 221) | — |
| 2026-12-24-7 · Guardar en el repositorio los guiones de medición | Rendimiento anterior | 24-dic-2026 | Terminado y unido (PR 225), con el relevo corregido (PR 227) | — |
| 2026-12-24-9 · Medir el punto de partida | Rendimiento | 24-dic-2026 | Terminado y unido (PR 229). 15 de 17 acciones con meta cumplen con la base cerca. No cumplen: volver a Mi servicio o colegiada (fases 7 y 8) y la radiografía completa en Android básico. Con la base lejos, la primera entrada pasa de 1 s: tenerlo en cuenta al elegir dónde queda (fase 17) | — |
| 2026-12-25-1 · Que los guiones midan lo que ve la persona, y punto de partida de los guardados de la fase 1 | Rendimiento | 25-dic-2026 | Terminado y unido (PR 230). Para la fase 3: con la base lejos, otra persona ve lo guardado en 2.0 s de mediana, justo en la meta | — |
| 2026-12-24-10 · Fase 1: plan de la regla que protege los guardados, pérdida de alergias reproducida y maqueta del aviso | Base | 24-dic-2026 | Plan revisado, aceptado y unido (PR 228). Reparto de dueños de `base.md` confirmado. Los guardados de poco efecto van al final, dentro de la fase. Maqueta aprobada el 25-dic | — |
| 2026-12-25-2 · Fase 1: construir las piezas comunes, con el interruptor apagado (dos PR) | Base | 25-dic-2026 | Terminado y unido (PR 233 y 234). Cada módulo la aplica en su pedido | — |
| 2026-12-25-3 · Ajuste de permisos entre jefes. Migración final: 1310 | Acceso | 25-dic-2026 | Terminado, revisado y unido (PR 231) | — |
| 2026-12-25-4 · Regla del código de Telegram de un jefe titular. Migración final: 1311 | Acceso | 25-dic-2026 | Terminado, revisado y unido (PR 232) | — |
| 2026-12-25-5 · El guion que mide los guardados se atora en el egreso | Rendimiento | 25-dic-2026 | Terminado y unido (PR 235); egreso medido en 0.27 s, 0.47 s con la base lejos. Halló que un aviso tapa «Deshacer» al egresar: corregido en el PR 240 | — |
| 2026-12-26-1 · Correcciones de Piso: radiografías, evidencia e impresión; «Cómo va la guardia»; foto obligatoria (tres PR) | Piso | 25-dic-2026 | A (PR 240) y C (PR 242) pasaron la segunda revisión de Rendimiento. Las dos se unen por el 242, que incluye el 240, al ponerlo al día con el 234. Con «No aplica» la foto se queda en el expediente. B en PR 241: pasó la segunda revisión de Quirófano (2026-12-26-8). Falta un caso menor (urgencia desprogramada), que se une con su prueba en verde, sin otra revisión. Decidido por el PM: un prioritario del jefe «Con foto» detiene el alta hasta tener la foto o «No aplica». Luego un PR con la entrega de guardia y «Cirugías hoy» del jefe, que ya hace la sesión de relevo. Alergias, de la fase 1, tiene prioridad cuando Base una sus piezas | Piso |
| 2026-12-26-2 · Maqueta: completar pendientes con menos toques y antecedentes en un toque | Piso | 25-dic-2026 | Maqueta lista: https://claude.ai/artifact/Fmn6ZE4cNkHdENBJ2sA8yR. Aprobadas la A para completar y los antecedentes en el renglón. Las construye Piso: antecedentes junto con alergias de la fase 1, porque tocan lo mismo; luego la A | Piso |
| 2026-12-26-3 · Maqueta: liberar la programación y enlace público del día | Quirófano | 25-dic-2026 | Terminado. Aprobadas la franja y el enlace con nombre completo: https://claude.ai/artifact/52y6N2hFPSDWMpsV8sEnv3 | — |
| 2026-12-26-7 · Construir el enlace público del día | Quirófano | 25-dic-2026 | Terminado, revisado y unido (PR 244). Decidido por el PM: también se comparte y se apaga desde Programación oficial, y la hoja de compartir sale al cerrar la de impresión. Falta que Ángel lo abra desde su WhatsApp | Ángel |
| 2026-12-26-6 · Construir la franja para liberar la programación | Quirófano | 25-dic-2026 | Terminado, revisado y unido (PR 243). Dos detalles de celular van en el PR 244, el del enlace | — |
| 2026-12-26-4 · «Sin contrato» solo en gestión, y no pedir material a un operado (dos PR) | Material | 25-dic-2026 | PR 236 («sin contrato») revisado y unido. PR 238 (operado) revisado y unido. Tres casos raros van en el siguiente PR de Material. Decidido por el PM, a propuesta de Material: si la cirugía aún no tiene pedido, lo elegido es suyo; si ya lo tiene y pasó su hora, un pendiente nuevo es un pedido aparte. Los pendientes viejos de operados se cancelan en el primer PR del 2026-12-26-21 | — |
| Control para que las sesiones no se llenen (PR 239). Al unirlo, cada sesión lo recibe con su siguiente pedido | Rendimiento anterior, por encargo directo de Ángel | 26-dic-2026 | Terminado y unido | — |
| 2026-12-26-14 · Comprobar lo corregido de los PR 240 y 242 | Rendimiento | 26-dic-2026 | Terminado: los dos pasan | — |
| 2026-12-26-16 · Entrega de guardia: reproducir si una cirugía sale dos veces y, si pasa, corregirlo | Piso | 26-dic-2026 | Reproducido: sí pasa, en dos casos. Causa y pasos ya los tiene Piso; PR 248 (7acf3ae8, incluye el 241): pasa la revisión de Quirófano (2026-12-26-26); se une en su turno. Una falla menor nueva, de una captura tardía, va en el siguiente PR de la entrega. Lo de dos cirugías espera a Ángel; la consulta está lista en `piso/entrega-dos-cirugias`. Decidido por el PM: cuenta la hora de entrada con la que se cierra la cirugía | Pruebas automáticas |
| 2026-12-26-38 · Juntar en un solo PR el 240, 241, 242 y 248, ya revisados, porque chocan con `develop` uno tras otro | Piso | 26-dic-2026 | Terminado, revisado y unido (PR 263) | — |
| 2026-12-26-18 · Fase 1 en Piso: alergias, crónicas y anticoagulante, con los antecedentes en su renglón. Provisionales 1400 a 1419 | Piso | 26-dic-2026 | Terminado, revisado por Acceso (48) y unido (PR 269). Decidido por el PM: «Ninguna» nunca borra lo que otra persona anotó, ni con la protección apagada. Decidido por el PM: al quitar una crónica, las valoraciones que nacieron con ella se cierran a mano. Al quitar la última alergia queda «Sin preguntar». La protección se enciende en pruebas para Piso cuando también estén adaptados cama, estado, alta y traslado | Piso |
| 2026-12-26-19 · Completar pendientes, opción A | Piso | 26-dic-2026 | Terminado; corrige tres fallas graves al deshacer (una ya está en `develop`: el paciente detenido queda «listo para programar»). PR 281 (1360): no pasa la revisión de Acceso (2026-12-26-65), por cuatro casos graves al deshacer cuando otra persona cambió algo en medio; Piso corrige, después de camas y egresos, y Acceso comprueba. Regla: «Deshacer» regresa exactamente lo que cambió ese toque; si algo cambió después, no toca nada y lo enseña. Decidido por el PM: solo jefe y médico de base asignan; el círculo completa directo si no pide foto ni números; quien tomó una foto la deshace en 10 minutos | Piso |
| 2026-12-26-20 · Fase 1 en Acceso. Provisionales 1420 a 1439 | Acceso | 26-dic-2026 | En curso, en dos PR. El primero, revisado y unido (PR 251). El segundo, revisado y unido (PR 262). Terminado; falta encender la protección de Acceso en pruebas. Quitar la escritura directa va en un PR aparte, días después de publicarse el 262. Logo y foto cambiados por dos personas a la vez se quedan como hoy. La regla de «Deshacer» ya se avisó a todos los módulos | Base |
| 2026-12-26-40 · Mensajes de Acceso que culpan a lo que no es, «Contratos y precios · Pronto» y su PR de la fase 2. Provisionales 1500 a 1519 | Acceso | 26-dic-2026 | Los mensajes, con «Deshacer» una guardia a su lugar en la rotación, PR 273: terminado, revisado por Material (53) y unido. Decidido por el PM: si otra persona movió la rotación antes de deshacer, se respeta lo que movió. Aprobados los textos, menos el del freno del PIN; lo de Contratos, hecho. El de la fase 2, PR 289 (1372 a 1375): lo revisa Base (2026-12-26-79) | Base |
| 2026-12-26-21 · Fase 1 en Material. Provisionales 1440 a 1459 | Material | 26-dic-2026 | Primer PR de 4, con los tres casos raros del 238: revisado y unido (PR 266). El segundo, contratos: revisado por Quirófano (64) y unido (PR 279). Siguen catálogo (1364, lo revisa Quirófano, 2026-12-26-69) y pedido (1365). Decidido por el PM: con dos pedidos esperando, la siguiente cirugía toma el primero que se pidió y el otro se sigue viendo; un pedido que pasa a la siguiente vuelve a «Solicitado», aunque la jefatura lo haya confirmado | Material |
| 2026-12-26-22 · Fase 1 en Quirófano. Provisionales 1460 a 1479 | Quirófano | 26-dic-2026 | En curso. Primer PR de 5 (257): pasa la segunda revisión de Material (2026-12-26-47); falló dos veces e2e 4 y Quirófano busca la causa, ya con números 1361 a 1363. El nombre de quien modera ya está unido. El segundo, Ajustes, y el tercero, Colegiada, construidos y subidos sin PR: esperan al 257. Las 20 funciones que ninguna pantalla usa pierden el permiso, sin borrarse. Las personas de la colegiada esperan a Acceso | Quirófano |
| Tres pruebas inestables y el hueco en vivo de Configuración (PR 247) | Quirófano | 26-dic-2026 | Material (2026-12-26-34) halló cuatro fallas medias en Configuración: Quirófano corrige, después del 244 y del 257, y Material comprueba. Las pruebas corregidas pasan al PR 257 | Quirófano |
| 2026-12-26-32 · Revisar el PR 252 de Base, que reparte `base-de-datos-horas` en varias máquinas | Rendimiento | 26-dic-2026 | Pasa, pero solo alarga la cola: se une dentro del 37 | — |
| 2026-12-26-35 · Proponer cómo acortar la cola de pruebas, sin quitar ninguna y sin costo | Rendimiento | 26-dic-2026 | Terminado y aceptado | — |
| 2026-12-26-37 · Acortar la cola (A, E, F y C de su propuesta), con el PR 252 incluido. Aparte y después: e2e con tres trabajadores, y no cancelar las pruebas de `develop` | Rendimiento | 26-dic-2026 | Terminado, revisado por Base (42) y unido (PR 264). Sigue: un PR de Rendimiento con e2e en tres trabajadores. En pruebas, la app puede publicarse minutos antes que su base: el PM avisa a Ángel cuando ya entró. Para la fase 17: en producción la app nunca se publica antes que su base; y Base corrige que `bd:todo` no marque error con una migración rota | Rendimiento y Base |
| 2026-12-26-36 · Revisar el PR 256 de Rendimiento, ajuste del control de sesiones | Acceso | 26-dic-2026 | Terminado: pasa, y el 256 ya está unido | — |
| 2026-12-26-49 · Una prueba del encabezado en teléfono (`encabezado-telefono.spec.ts:44`) falla en `develop` y detiene a todos los PR | Base | 26-dic-2026 | Terminado, revisado por Rendimiento y unido (PR 270). Era la prueba, no la app | — |
| Pase en teléfono: al pasar de paciente con el botón regresaba un instante al anterior (no era un dato viejo) | Base | 26-dic-2026 | PR 282, con que un doble toque en «Visto» no marque a dos pacientes (decidido por el PM); lo revisa Piso (2026-12-26-68) | Base |
| 2026-12-26-72 · Maqueta: al egresar a un paciente programado, alerta con el motivo; al confirmar se cancela la cirugía, se libera la sala y se cancela el material | Piso, con Quirófano y Material | 26-dic-2026 | Maqueta aprobada: https://claude.ai/artifact/CxT3FboNmbbz9UCFVkcN9s. La sala queda libre al confirmar el egreso. Tres PR, en este orden: Material, cancelar y regresar el pedido (2026-12-26-74, 1368; después de catálogo y pedido; revisa Quirófano); Quirófano, leer, quitar y regresar la cirugía (2026-12-26-73, 1369; revisa Material); Piso, la pantalla (1370; después del 283 y del 281; revisa Material). Decidido por el PM: «Deshacer» regresa la cirugía si su lugar sigue libre; si no, queda por programar; en ambulancia se cancela cuando el paciente se va, no al pedirla; el aviso al proveedor no dice el motivo ni que se egresó. Al jefe le avisa Quirófano; al proveedor, Material | Material, Quirófano y Piso |
| 2026-12-26-77 · `acceso-textos-de-falla.test.ts` en rojo en `develop`, por unir seguidos el 273 y el 259. Es la prueba, no la app | Quirófano; revisa Acceso | 26-dic-2026 | Terminado, revisado y unido (PR 286) | — |
| 2026-12-26-76 · Maqueta: alergias a la vista en las cirugías del día y en el detalle | Quirófano | 26-dic-2026 | Maqueta lista, sin aprobar: https://claude.ai/artifact/NnFCqKMTDH8JWX1HtSSQVi. Falta dibujar la lista «Cirugías», el Mes y la semana de la colegiada | Ángel |
| 2026-12-26-75 · La entrega de guardia enseña todas las cirugías: dos de un paciente, el que no se interna, la que se cerró después de las 07:00 y la capturada tarde. También, «Recibido» en una entrega atrasada | Piso | 26-dic-2026 | Mandado, después del 283 y del 281 (1371). Lo revisa Quirófano | Piso |
| 2026-12-26-70 · «es inaceptable el tiempo que están tardando»: en cada PR solo las pruebas rápidas; las largas, cada noche a la 01:30 de Mérida sobre `develop` | Rendimiento | 26-dic-2026 | Aprobado por Ángel; la regla ya se aplica al unir. PR 284, lo revisa Base (2026-12-26-78): de unos 28 minutos por PR a unos 11, sin contar la cola. Hoy las largas hallaron seis fallas reales que las rápidas no ven: por eso no se quita la corrida de noche. Rendimiento lee el resultado cada mañana y reparte lo que falle | Base |
| 2026-12-26-66 · Sin red, la app pasa a «Sin conexión» y se pierde la hoja abierta. Visto por Piso, sin confirmar | Base | 26-dic-2026 | Mandado, después del pase que no se actualiza | Base |
| 2026-12-26-62 · 267: tocar otro módulo no respondía mientras la pantalla recibía lo de otra persona | Base | 26-dic-2026 | No pasa la revisión de Rendimiento: con «atrás» quedaba un dato viejo sin aviso. Base corrige, después del 284 y de la 1367, y Rendimiento comprueba | Base |
| 2026-12-26-63 · Tres pruebas de Quirófano que fallan a ratos | Quirófano | 26-dic-2026 | Mandado; van en Ajustes | Quirófano |
| 2026-12-26-61 · Fase 1 en Piso: cama, estado, alta y traslado, en cuatro PR. El primero impide, también con la protección apagada, cuatro fallas graves que ya están en `develop`: dos pacientes en una cama, dos egresos a la vez, «Deshacer» que toca otro egreso y liberar otra cama | Piso | 26-dic-2026 | El primero, PR 283 (1359): no pasa la revisión de Material, por una grave (al deshacer un alta voluntaria no volvía el protocolo; también en `develop`) y siete medias; ya corregido (a6f3f513) y Material lo comprueba. Decidido por el PM: al deshacer «Pasa a otro servicio» con la cama tomada, regresa en espera de cama; al jefe le sale aparte, sin contarla, la guardia anterior. «Egresos de hoy» enseña desde el último corte. Quirófano dice qué pasa hoy con la cirugía programada de quien egresa, para preguntarle a Ángel. Un egreso equivocado lo regresa quien lo hizo desde el aviso, o cualquiera desde «Egresos de hoy» hasta el corte, viendo de quién es y confirmando (`censo.md`). Decidido por el PM, por parecido con «Preguntar por el nuevo»: si marcaron grave o «Empeoró» después de abrir el egreso, se pregunta, sin impedir el alta. «Deshacer» nunca toca lo de otra persona, ni apagada. Quirófano corrige que su cierre repita una salida ya marcada | Piso |
| 2026-12-26-60 · Repetir un guardado sin haber visto el cambio de otra persona enseña el choque, nunca «listo» sin guardar. Necesario antes de encender cada módulo | Base | 26-dic-2026 | También con la protección apagada, donde ningún PR puede quedar peor que `develop`. Hecho en Material (266 y 279); Quirófano lo lleva en el 257, y el resto en Ajustes. En `develop` falta en 23 funciones de Acceso y 16 de Piso, o más: Base hace la pieza común (1367; la revisa Material, 2026-12-26-71) y cada dueño la aplica. Ningún módulo se enciende antes | Base |
| 2026-12-26-58 · «Hoy», «Ayer» y «Antier» de Piso con la hora del servidor (rama `piso/dia-del-servidor`, sin migración) | Piso | 26-dic-2026 | Terminado, revisado por Quirófano y unido (PR 276). Quirófano, Acceso y Base usan después la misma pieza en lo suyo | Piso |
| 2026-12-26-59 · Cinco pruebas de `residentes-guardias.spec.ts` fallan de 05:00 a 07:00 de Mérida y detienen PR ajenos (e2e 4) | Piso | 26-dic-2026 | Terminado, revisado por Piso y unido (PR 277). Lo de «Recibido» va en el 75 | — |
| 2026-12-26-55 · Prueba inestable de la tarjeta de choque en guardias (`choque-dejar-y-conservar.spec.ts:333`), que llegó con el 262 | Acceso | 26-dic-2026 | Causa hallada: la tarjeta se repetía, también para quien usa teclado. Terminado, corregido por Base, revisado por Acceso y unido (PR 278) | — |
| 2026-12-26-43 · Que las piezas de guardado reconozcan a todos los tipos de cuenta que guardan, empezando por el moderador de la colegiada. Necesario antes de encender Quirófano | Base | 26-dic-2026 | Terminado, revisado y unido (PR 268, que incluye el 265). El nombre de quien modera en el aviso y la bitácora, revisado por Quirófano (54) y unido (PR 274) | — |
| 2026-12-26-31 · «Dejar…» en la tarjeta de choque quita lo que no se guardó | Base | 26-dic-2026 | Terminado, revisado por Material (45) y unido (PR 258). Cada módulo lo conecta en sus tarjetas y lo prueba | — |
| 2026-12-26-17 · Plan de la fase 2 (candados entre hospitales y hora propia), sin construir | Base | 26-dic-2026 | Entregado, PR 250: 11 PR (Base 3, Piso 3, Acceso 2, Quirófano 2, Material 1). Ángel ya contestó las dos preguntas; Base las escribe y se une | Base |
| 2026-12-26-27 · Los dos primeros PR de la fase 2, a la vez que la fase 1. Provisionales 1480 a 1499. Antes, partir `base-de-datos-horas` en tres máquinas | Base | 26-dic-2026 | Construidos: PR 259 (zona) y 260 (candados). Los revisa Rendimiento (2026-12-26-46). El 267 (`bd:todo`) pasa. El 260 regresa a Base: su prueba debe cubrir más, y una parte sale a un PR chico que entra antes. El 259 pasa como cimiento; se parte en dos: la base, revisada por Rendimiento (56) y unida (PR 275), y la app, revisada por Rendimiento (67) y unida (PR 259); tres ajustes van en el siguiente PR de Base, antes de que una pantalla use `useZona`. «Hoy» del calendario va en un PR chico de Base, después del 276. Ningún hospital con otra hora entra hasta que guardar, las pantallas, los PDF y las funciones de la base usen la suya. El 260 al final | Base |
| 2026-12-26-30 · Fase 2: al salir o cambiar de persona, la pestaña no conserva nada de la cuenta anterior. Acceso cede la salida del jefe | Base | 26-dic-2026 | Terminado, revisado por Acceso y unido (PR 261). Un caso menor va con el 66. Regla: se borra al entrar otra persona o al salir a propósito, y nunca se pierde sin decirlo | Base |
| 2026-12-26-28 · Comprobar el PR 249 de Base, solo por mensaje | Rendimiento | 26-dic-2026 | Terminado: pasa, con detalles menores que corrige Base | — |
| 2026-12-26-25 · Ajuste corto de Base antes de la fase 2. El detalle se pide por mensaje a Base | Base | 26-dic-2026 | Terminado, revisado y unido (PR 249). Para la fase 17: confirmar que no haya dispositivos con acceso solo de quirófano; Base tiene cómo | — |
| 2026-12-26-15 · Que cada sesión guarde su relevo antes de llenarse, se resuma y siga en la misma sesión (`.claude/`) | Rendimiento | 26-dic-2026 | Terminado, revisado por Acceso (29) y unido (PR 246). A las seis se les pidió guardar su relevo y traer `develop`. No llevar ese `settings.json` a `mando`. Falta un ajuste menor, de Rendimiento, sin prisa | — |
| 2026-12-26-24 · Revisar el enlace público del día, PR 244 | Rendimiento | 26-dic-2026 | Terminado: pasa en la quinta vuelta (2f7ff681), 0.7 s en 4G lento. Dos detalles menores van en el siguiente PR de Quirófano | — |
| Una sola sesión de Piso: archivar la nueva, ya con el sí de Ángel | PM | 26-dic-2026 | Terminado: archivada | — |
| 2026-12-26-5 · (PR 237) En celular, el botón «Autorizar» de la mesa cuenta uno de más; su prueba detiene los PR 231 a 235 | Quirófano | 25-dic-2026 | Terminado y unido. Avisado a todos para poner al día sus PR | — |
| Archivar las cinco sesiones anteriores, con el sí de Ángel | PM | 25-dic-2026 | Terminado: las cinco archivadas. No borrar la rama `qx-maqueta-ingreso`: tiene la maqueta y la propuesta del ingreso tras la cirugía, que no están en `develop` | — |
| Pruebas automáticas más cortas para cambios de puro texto (PR 220). Ángel se lo encargó directo a Rendimiento | Rendimiento | 24-dic-2026 | Terminado y unido. Un PR que solo cambia `.md` corre solo la revisión rápida | — |
| Aclarar el trabajo sin subir de las sesiones anteriores de Quirófano y Material, antes de archivarlas | PM | 24-dic-2026 | Material: dice que no hay nada pendiente; una rama (`material-excel`) la comparó por archivos, no línea por línea. Quirófano: nada que se pierda; la rama `qx-ajustes-autorizados` está completa en `develop`. `material-excel` ya se comparó por renglón y está completa en `develop`. Terminado: las maquetas ya están unidas. No borrar la rama `quirofano` | — |

## Por repartir

Salió de los relevos. El detalle está en `docs/estado/modulos/`.

| Qué | Sesión |
|---|---|
| Llevar a `develop` las decisiones de Ángel del 12 al 17-dic que solo están en la rama `quirofano` | Quirófano |
| La pantalla dice que el enlace de la programación se manda solo, y no se manda | Quirófano |
| Retirar de la base las funciones viejas que programan por hora | Quirófano, con Base |
| Un código que vence después de las 18:00 se muestra con la fecha del día siguiente | Quirófano |
| Revisar los datos de contacto del directorio de la colegiada, antes de conectar el correo. El PM tiene el detalle con Acceso | Quirófano, con Acceso |
| Falla al corregir el material usado después de anular un cierre (hallada por lectura) | Material |
| En iPhone, si se desliza justo mientras carga, la barra de arriba se ve transparente un instante. Menor | Estética, o Piso si se atiende antes |
| El Censo dice «Sin laboratorios» si solo hay estudios no básicos | Piso |
| Si algún día se permite cambiar el hospital anfitrión de una colegiada, guardar quién lo era en cada momento, para que el historial no cambie de nombre | Quirófano, con Base |
| Desde la app solo se puede dar de alta el primer hospital (fase 6). Esa pantalla lleva el aviso importante para elegir bien la hora del hospital, con maqueta | Base, con Acceso |

## Esperando a Ángel

Las preguntas sin prisa de cada módulo están en su relevo, en `docs/estado/modulos/`; se le hacen antes de la fase que las necesite.

| Qué | De quién | Desde |
|---|---|---|
| Alergias en Quirófano (76), de una en una: aprobar la maqueta, preguntado; si se preguntan al pedir una cirugía de consulta externa, que hoy no tiene dónde anotarlas (se recomienda que sí); si quien modera ve las de otros servicios (el PM recomienda que sí, solo en el detalle; revisar antes la regla de los datos de otro servicio); si la hoja impresa dice «Sin alergias conocidas» y «Sin preguntar», que hoy salen igual, en blanco (se recomienda que sí) | Quirófano | 26-dic-2026 |
| Poner en GitHub un candado para que nada entre a `main` con pruebas en rojo. Se recomienda que sí. Falta preguntarle, sin prisa | Rendimiento | 26-dic-2026 |
| Si los pendientes de Acceso que Ángel dejó en pausa el 11-dic se corrigen en la fase 5 | Acceso | 24-dic-2026 |
| Quitar o no del repaso uno por uno las interconsultas en espera | Piso | 24-dic-2026 |
| Si al suspender una cirugía por falta de material el paciente queda en «Espera material». Hoy no queda. Sin prisa | Piso y Quirófano | 24-dic-2026 |
| Si los días de un paciente que pasa a cargo de otro servicio siguen contando para Ortopedia | Indicadores | 1-dic-2026 |
| Primera tanda de decisiones de Telegram | Telegram | 17-dic-2026 |
| Si los hospitales exigen que los datos estén en México. Se necesita antes de la fase 17 | Producción | 30-nov-2026 |
| Entregar el formato oficial de la hoja de consumo y los Excel que pide la autoridad. Se necesitan en las fases 12 y 13 | Material y Administrativo | 24-dic-2026 |

## Números de migración apartados

La última en `develop` es la 1358.

| Del | Al | Sesión | Pedido |
|---|---|---|---|
| 1359 | 1359 | Piso | Camas y egresos (61) |
| 1360 | 1360 | Piso | Completar con la A (19) |
| 1361 | 1363 | Quirófano | PR 257 |
| 1364 | 1365 | Material | Catálogo y pedido, fase 1 (3 y 4 de 4) |
| 1366 | 1366 | Base | De una persona de otro servicio se da solo el nombre |

El 1316, el 1319, el 1335, del 1346 al 1350 no se usan. El 1367 es de Base, pieza para repetir un guardado (60). Del 1368 al 1370, del egreso de un programado (74, 73 y 72). El 1371, de la entrega de guardia (75). Del 1372 al 1375, de Acceso (PR 289): si está listo antes que los del 1364 al 1371, se une y a esos se les dan números nuevos. Del 1376 en adelante está libre: el número se da al ir a unir, en el orden en que cada PR quede listo.