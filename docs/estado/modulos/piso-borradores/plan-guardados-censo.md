# Piso: que cama, estado, alta y traslado no se pisen entre dos personas (fase 1, punto 3 del relevo)

Escrito el 26-dic-2026. Fuera de GitHub. Leído sobre `/home/user/piso-com` en 491ad318 (1345 y 1346 incluidas) y el PR 266 en 1f1d5d27 (abierto, sin unir).

Abreviaturas: `S/` = `src/componentes/censo/salidas/` · `P/` = `src/app/(personal)/_piso/` · `A/` = `src/app/(personal)/censo/[estancia]/acciones-salidas.ts` · `D/` = `src/lib/datos/censo/`.

**Cómo se comprobó.** Copia temporal de `piso_base` con las migraciones 1310 a 1346 y dos residentes, cada guardado en su propia conexión y con el rol `authenticated`.
- **R**: reproducido. **R2**: además, los dos a la vez (el primero sin confirmar mientras llega el segundo). **L**: solo leído.
- Se corrió también `guardados_piso.sh`: siguen perdiendo los 27 casos de la lista. Ninguna función de este plan consulta hoy el interruptor `piso`, así que encendido o apagado da lo mismo.
- Se probó un prototipo de la cama y el 266 completo encima. Las dos bases ya se borraron. No se probó nada en navegador.

## 0. Lo que más importa

1. **Dos pacientes sí pueden quedar en la misma cama (R).** Ana pasa a un paciente a Medicina interna, cama MI-4. Beto, con la pantalla de antes, le pone la B11 de Ortopedia: queda B11 marcada como «de otro servicio», que no cuenta como ocupada. Otro paciente entra a B11 sin aviso.
2. **La app dice «Egresado» con datos que no guardó (R).** Ana egresa a Medicina interna, cama MI1. Beto egresa a Cirugía general, cama CG9. La base contesta que sí y la pantalla de Beto dice «Cirugía general»; quedó Medicina interna. Si Beto toca «Deshacer», regresa al censo al paciente que egresó Ana.
3. **«Deshacer» de un egreso viejo deshace el nuevo (R).** Ana da de alta, Beto lo regresa y lo egresa por traslado, Ana toca «Deshacer»: vuelve al censo.
4. **«Liberar la S6» libera otra cama (R).** Si alguien ya lo había cambiado a la S7, se libera la S7.
5. **Comparar el estado tal cual daría rechazos falsos a una persona sola.** La prealta vencida pasa a «listo para alta» sin que nadie toque nada (R), y el protocolo mueve solo el estado. Solución en §2.0.

Los puntos 1, 2, 3 y 4 deben corregirse siempre, también con el interruptor apagado (§2.6).

## 1. Cada guardado

Última versión = migración que hoy manda en la base migrada.

### Cama y fuera de la unidad
| Guardado | Pantalla → acción | Función (última) | Cambia | Lo que ve antes | Qué se pierde hoy | ¿Protegido? |
|---|---|---|---|---|---|---|
| Cambiar de cama | `S/EmbudosSalida.tsx:798` → `A:252` → `D/salidas.ts:466` | `fn_cambiar_cama` (0151) | `cama` | Cama actual (`p.cama`, `p.camaAjena`) | Ana pone B2, Beto B3: queda B3 (R, R2). Tras pasar a otro servicio: punto 1 de §0 (R) | No |
| Deshacer cama | `:814` | La misma, con la cama que se veía al abrir | `cama` | — | Ana B8, Beto B9, Ana deshace: B7 (R) | No |
| Misma cama a dos pacientes | Igual | Disparador `censo_cama` (0151) | — | Camas libres | Nada: el segundo recibe «La cama ya está ocupada por…» (R2) | **Sí**, con candado por cama; salvo la cama ajena |
| «Liberar y usar» | `:773` y `:777`, dos llamadas | `fn_liberar_cama_fuera` (0191) y `fn_cambiar_cama` | Dos pacientes | Camas apartadas | Si la segunda llamada falla, el que está fuera se queda sin cama (R). Su «Deshacer» (`:786`) no le regresa la cama al otro (L) | A medias: tiene clave |
| Liberar su cama | `P/FueraDeUnidad.tsx:222` → `A:524` | `fn_liberar_cama_fuera` (0191) | `cama` | La cama, por nombre | Libera la que tenga, no la que dijo (R) | A medias |
| Sale de la unidad | `S/EmbudosFuera.tsx:94` → `A:482` | `fn_sale_de_unidad` (0191) | Salida nueva; `cama` si la libera | Su cama | Segunda salida: se rechaza, con hora y sin nombre (R). Con «se libera» y cama ya cambiada: libera la nueva (R) | Casi: clave y una sola abierta |
| Regresó | `S/EmbudosFuera.tsx:181`, `P/FueraDeUnidad.tsx:125` → `A:502` | `fn_regreso_a_unidad` (0191) | Cierra la salida; `cama` | Salida abierta | Nada: el segundo recibe «No está fuera de la unidad» (R) | **Sí** |
| Deshacer salida, regreso, liberación | `A:544`, `A:534` | `fn_deshacer_salida_unidad`, `fn_deshacer_liberar_cama` (0191) | Lo mismo | — | Nada: si otro le dio cama, se conserva (R) | **Sí**: por id, 10 min, solo lo propio |

### Estado y alta
| Guardado | Pantalla → acción | Función (última) | Cambia | Lo que ve antes | Qué se pierde hoy | ¿Protegido? |
|---|---|---|---|---|---|---|
| Alta demorada | `S/EmbudosSalida.tsx:500` → `A:142` | `fn_cambiar_estado` (0422) | `estado`, `estado_manual`, `estado_motivo` | Estado y motivo | Ana «Empeoró», Beto «Alta demorada»: queda de alta (R) | No |
| Deshacer estado | `:424`, `:513`, `:895` → `A:156` | La misma, con lo que se veía al abrir | Lo mismo | — | Borra la causa que corrigió Beto (R) | No |
| Actualizar hoy | `:627` → `A:187` | `fn_actualizacion_diaria` (0340; el cambio de estado, 0422) | Renglón nuevo; `estado` solo con «Ya puede irse» o «Empeoró» | Estado | Ana «Empeoró · Fiebre», Beto «Ya puede irse»: queda listo para alta (R) | El renglón sí (clave); el estado no |
| Sigue igual, de un toque | `P/SigueIgual.tsx` → `A:212` | La misma | Renglón nuevo | — | Nada | **Sí** |
| Deshacer actualización | `:646` → `A:220` | `fn_anular_actualizacion` (0422) | Regresa el estado si sigue el suyo | — | Con otro estado encima, lo respeta (R). Si solo cambió el motivo del mismo estado, lo pisa (L) | Casi |
| Salida del operado | `:317` → `A:109` | `fn_salida_operado` (0047) y hasta 4 llamadas más (Hb, pendiente libre, grave, otro servicio, traslado) | `estado*`, renglón en `salidas_operado` | Si ya tiene salida | Ana «Alta», Beto «Prealta»: prealta (R, R2: quedan dos renglones). Repetir por mala señal: dos (R). Si falla a la mitad, queda incompleta (L) | No |
| Grave, desde la salida | `D/salidas.ts:218` | `fn_marcar_grave` (1297), sin versión | `grave`, `grave_motivo` | — | «Choque séptico» pasa a «Sangrado» (R) | No |
| Grave, desde la ficha | `:704` → `A:234`; `P/acciones.ts:278` | La misma, con versión | Lo mismo | Gravedad | Rechaza de más: basta que alguien cambie la cama (R) | De más |
| Se va sin operarse | `D/salidas.ts:186` | `fn_se_va_sin_operarse` (0421), llamada aparte | Pendientes, `requiere_protocolo`, `estado*` | Protocolo abierto | Entre las dos llamadas otro puede tocarlo (L) | No |
| Dar de alta | `P/DarDeAlta.tsx:124` → `P/acciones.ts:416` | `fn_dar_de_alta` (0530) | `altas_iniciadas`, `estado*` | Al corriente | Nada: «Ya tiene el alta iniciada» (R2), sin quién ni qué día | **Sí**, clave y único vigente |
| Cambiar el día | `P/DarDeAlta.tsx:123` → `acciones.ts:428` | `fn_cambiar_fecha_alta` (0530) | `fecha`, `estado*` | Día actual | +3 y luego +5: queda +5 (R) | No |
| Deshacer el día | `:154` | La misma | `fecha` | — | Regresa a mañana y borra el +5 de Beto (R) | No |
| Deshacer «Dar de alta» | `:155` → `acciones.ts:438` | `fn_cancelar_alta` (0530) | Cancela, regresa `estado*` | — | Cancela el alta aunque Beto ya cambió el día (R), y borra «Sin ambulancia» de Beto (R) | No |
| Diferir | `:451` → `acciones.ts:475` | `fn_diferir_alta` (0550) | `estado*`, `grave*`, cancela el alta | Que está de alta | Nada: el segundo recibe «no está de alta» (R) | **Sí** |
| Deshacer diferir | `:477` → `acciones.ts:493` | `fn_deshacer_diferir_alta` (0550) | `estado*`, `grave*` | — | Le quita lo grave que puso Beto (R). Con manejo conjunto de Beto en medio, vuelve a «listo para alta» (R) | A medias |
| ¿Requiere cirugía? | `S/EmbudosSalida.tsx:1108` → `A:314` | `fn_responder_cirugia` (0151) y `fn_contestar_material` | Protocolo, `estado*` | Pregunta abierta | Ana sí, con material; Beto no: sin protocolo y con material (R) | No |

### Egreso, traslado y otro servicio
| Guardado | Pantalla → acción | Función (última) | Cambia | Lo que ve antes | Qué se pierde hoy | ¿Protegido? |
|---|---|---|---|---|---|---|
| Egreso | `S/EmbudosSalida.tsx:408` → `A:120` | `fn_egresar_censo` (1313) | `egreso_*`; cierra pendientes | Pendientes, estado | Cierra un pendiente que Ana no vio (R). Egresa «alta» a quien Beto acaba de marcar grave o «Empeoró» (R). Tipo distinto: se rechaza (R, R2). Mismo tipo: §0.2 (R) | A medias |
| Egreso sin ambulancia | Igual, `ambulancia` no lista | La misma | `estado*` | Causa actual | «Papeleo» de Beto pasa a «Sin ambulancia» (R) | No |
| Pasa a su cargo | Igual, `cambio_servicio` | `fn_egresar_cambio_servicio` (0556) | Igual y cama destino | — | §0.2 (R) | No |
| Deshacer egreso | `:459` → `A:135` | `fn_deshacer_egreso` (1313) | Regresa al censo, reabre | — | §0.3 (R) | No |
| Traslado | `:866` → `A:263` | `fn_envio_tercer_nivel` (0094) y `fn_cambiar_estado`, dos llamadas | Fecha, folio, destino, `estado*` | **Nada**: el embudo no enseña el traslado que ya hay | Queda el destino de Beto con el folio de Ana (R) | No |
| Cancelar el traslado | `:891` → `A:273`, y luego `:895` | Las mismas | Borra los tres | — | Borra lo que corrigió Ana (R) | No |
| Manejo conjunto | `:978` → `A:281` | `fn_pasa_a_otro_servicio` (0556) | Manejo, `cama`, `cama_ajena`, `estado*` | Servicio actual, cama | Ana Medicina interna, Beto Cirugía general: termina el de Ana sin aviso (R) | No |
| Regresa a Ortopedia | `:1047` → `A:289` | `fn_regresa_ortopedia` (0556; la 1346 solo la menciona) | Lo contrario | Servicio, cama | Nada: «Ya está a cargo de Ortopedia» (R) | **Sí** |
| Deshacer los dos | `:1001`, `:1064` → `A:300` | `fn_deshacer_cambio_servicio` (0556) | `cama*`, `estado*`, manejo | — | Borra la cama y el estado que puso Beto, aunque el paciente conservara su cama (R) | A medias: id, 10 min, el más reciente |
| Ya no hay manejo conjunto, y reabrir | `P/ManejoConjunto.tsx:66` → `acciones.ts:450,463` | `fn_concluir_…`, `fn_reabrir_manejo_conjunto` (0556) | Manejo y su motivo | Servicio | Si ya cambió a otro servicio, concluye el nuevo (L) | Casi |

`fn_a_cargo_otro_servicio` ya no la llama ninguna pantalla: se queda en la lista permitida y se anota para el cierre de la fase.

## 2. Qué comparar, qué preguntar y qué pasa con «Deshacer»

### 2.0 Reglas para todos
- **Lo visto** se congela al abrir con `useVisto`. Los parámetros nuevos van al final y opcionales: `p_visto jsonb`, `p_clave uuid`.
- **Un dato que ocupa varias columnas viaja como uno solo.** La cama es `{cama, ajena}`; el estado, `{estado, motivo}`. Así la tarjeta tiene un renglón. Las columnas van en `p_columnas` para saber quién y cuándo. (El prototipo con dos datos separados pintaba dos renglones.)
- **El estado se compara por lo que decidió una persona,** con un ayudante nuevo, `app.estado_visto(estancia)`:
  - prealta con su hora cumplida = «listo para alta», y no se compara el motivo que pone la tarea;
  - «recién ingresado» y «listo para programar» = «en protocolo», porque se mueven solos;
  - nunca el estado que la pantalla deduce (`estadoEfectivo`, que a las 24 h dice «alta demorada»): se manda `f.estado` y `f.estado_motivo`.
- **Borradores.** Los embudos se reabren solos tras un bloqueo (`S/EmbudoPasos.tsx:151`), con respuestas viejas y datos nuevos. Lo visto debe ir en el borrador (sube `VERSION_BORRADOR_SALIDA`); si no, pisaría sin avisar.
- **La misma persona, dos veces seguidas.** Tras guardar, la pantalla puede abrir con la lectura anterior. Como en antecedentes, lo que contestó la base manda sobre el censo leído antes. Es la prueba que más importa contra rechazos falsos.
- **Tarjeta:** la de Base, `ChoqueDeGuardado`. «Dejar…» quita lo no guardado y sale del embudo; la X la cierra y conserva lo elegido.
- **Deshacer:** una función nueva, `app.fn_deshacer_en_censo(p_estancia, p_deshace, p_clave)`, para cama, estado, salida y traslado. `p_deshace` es la clave del guardado, como en la 1345. Lee en la bitácora qué reemplazó ese guardado y lo regresa. Si ya no está lo que dejó, no escribe y dice quién y cuándo («Ya no se puede deshacer»). 10 minutos, solo lo propio o el jefe. La bitácora no guarda la hora en que vence la prealta: esa va en el resultado de la clave (es una hora, no un dato del paciente).
- **No se ofrece «Deshacer»** si la base contesta `cambio: false`.
- **Versión anterior de la app** (sin lo visto): guarda como hoy, y su «Deshacer» también. No necesita recargar. Al agregar parámetros hay que hacer `drop` y `create` (si quedan dos versiones, la llamada vieja es ambigua) y volver a dar los permisos.
- **Paciente ya egresado:** `app.avisar_egreso` antes de todo; tarjeta con quién, cuándo y «Copiar». La versión anterior ve el mensaje de siempre.

### 2.1 Cama y fuera de la unidad
| Guardado | Compara | Pregunta | Opciones | Deshacer |
|---|---|---|---|---|
| Cambiar de cama | `{cama, ajena}` | «Ya lo cambiaron de cama». Ahora: B2, R2 Ana, 10:42. Lo tuyo: B3 | «Dejar B2» · «Poner B3» | A la cama que reemplazó. Si ya la ocupa otro: «La B1 ya la ocupa…», sin moverlo |
| Si ya pasó a otro servicio | Igual | «Ya está con Medicina interna, cama MI-4» | «Dejar MI-4» · «Regresarlo a Ortopedia» (abre ese embudo). **Nunca** «Poner B11» | — |
| Cama ocupada | — | El mensaje de hoy, con el nombre | Elegir otra | — |
| Liberar y usar | Una sola función, `fn_usar_cama_apartada`: la cama de los dos | «La 305 ya no está apartada» | Elegir otra | Regresa las dos camas, o ninguna |
| Liberar su cama; sale y se libera | `{cama}`: la que dijo la pantalla | «Ya lo cambiaron a la S7» | «Dejar la S7» · «Liberar la S7» | Como hoy |
| Segunda salida o segundo regreso | Ya se rechaza | Agregar quién lo registró | «Entendido» | — |

### 2.2 Estado
| Guardado | Compara | Pregunta | Opciones |
|---|---|---|---|
| Alta demorada | `{estado, motivo}` | «Ya cambió: En evolución · Empeoró» | «Dejar En evolución» · «Poner Alta demorada» |
| Actualizar hoy | Estado, **solo** con «Ya puede irse» o «Empeoró». «Sigue igual» y «Mejoró» nunca preguntan | Igual | Igual. Si deja lo que hay, tampoco se agrega el renglón del día |
| Grave (ficha y salida) | `{grave, motivo}`, no la versión de la fila | «Ya está grave: Choque séptico» | «Dejar…» · «Poner Sangrado». «Guardar los dos» si cabe en 200 letras |
| Salida del operado | La salida de **esa cirugía** y el estado; con clave | «Ya marcaron su salida: Alta» | «Dejar Alta» · «Poner Prealta» |
| ¿Requiere cirugía? | Si la pregunta sigue abierta y `requiere_protocolo` | «Ya contestaron que sí» | «Dejar Sí» · «Poner No». Con «No» se pregunta también por el material (función de Material) |

- **Salida del operado pasa a una sola función** con todos sus pasos: `fn_guardar_salida_operado(p_estancia, p_cirugia, p_ops, p_visto, p_clave)`. O se guarda todo o nada. `fn_salida_operado` se conserva porque la llama el cierre de Quirófano.
- **Alta demorada y «Ya puede irse» con «se va sin operarse»** también en una sola función: `p_sin_cirugia` opcional en `fn_cambiar_estado` y `fn_actualizacion_diaria`.

### 2.3 Alta iniciada
| Guardado | Compara | Pregunta | Deshacer |
|---|---|---|---|
| Dar de alta | Ya protegido | Decir quién y para cuándo: «Ya la inició R2 Ana, para hoy», con «Cambiar día» | Solo cancela si siguen su día y su estado; si Beto cambió el día: «R3 Beto la cambió al viernes» |
| Cambiar el día | `{fecha}` | «Ya la cambiaron al jueves 29» · «Dejar jueves 29» · «Poner sábado 31» | Al día que reemplazó, si sigue el suyo |
| Diferir | Ya protegido | Decir quién la difirió | Solo si estado, motivo y gravedad siguen como los dejó |

- «Hoy» y «Mañana» viajan como días: se comparan **fechas**, para que a medianoche no choque consigo mismo.

### 2.4 Egreso
- **Pendientes (Ángel, 25-dic, «Preguntar por el nuevo»):** lo visto son los ids de **todos** los pendientes abiertos. La pantalla hoy **omite las vueltas de los que se repiten** (`S/PaginaSalida.tsx`, `case "egreso"`); si no se mandan o la base no las aparta, cada egreso con una serie preguntaría sin razón. Lo correcto: la base las ignora, porque el egreso las termina sola.
  - Pregunta solo por el nuevo: «Agregaron un pendiente: Avisar resultado. ¿Ya se resolvió?» · «Ya se resolvió» · «Ya no aplica» · «No egresar todavía».
  - Prioritario nuevo: sigue mandando el candado que ya existe (0602).
- **Estado o gravedad nuevos:** ver la duda 1 de §6.
- **Ambulancia no lista:** compara `{estado, motivo}`, como alta demorada.
- **Ya egresado por otra persona:** tarjeta de solo lectura, también con el mismo tipo. «Repetido» queda solo para la misma persona con los mismos datos.
- **Deshacer:** lleva cuál egreso (`egreso_capturado_en`, que la base ya devuelve; se manda como texto, sin pasar por `Date`, que pierde microsegundos). Si ya es otro: «Ya no se puede deshacer: R3 Beto lo egresó por traslado a las 11:20». Sin ese dato, como hoy, porque cualquiera puede deshacer hasta el corte (`docs/especificacion/censo.md` §10; `docs/decisiones/2026-11-29-embudos.md`, «Deshacer egreso»).

### 2.5 Traslado y otro servicio
- **Traslado:** compara fecha, folio y destino por separado, solo los que la persona llenó. Folio de Ana y destino de Beto se guardan los dos si ninguno había puesto lo del otro. «Ya anotaron el destino: Hospital Dos» · «Dejar» · «Poner Hospital Tres». El embudo debe enseñar lo que ya hay; hoy abre vacío. Traslado y estado, en una sola función.
- **Cancelar el traslado (su Deshacer):** regresa los tres datos a lo de antes, solo si siguen los suyos. Hoy borra todo aunque ya hubiera un traslado anterior.
- **Manejo conjunto:** compara servicio y `{cama, ajena}`. «Ya está en manejo conjunto con Medicina interna» · «Dejar Medicina interna» · «Cambiar a Cirugía general».
- **Deshacer cambio de servicio:** regresa cama y estado **por separado**, cada uno solo si sigue como lo dejó. Si el paciente conservó su cama, la cama ni se toca.
- **Ya no hay manejo conjunto:** compara el servicio.

### 2.6 Lo que la base debe impedir siempre, también apagada
| Qué | ¿Ya lo impide? |
|---|---|
| Dos pacientes en la misma cama, a la vez | Sí (R2). La excepción es `cama_unica = false`, sin pantalla que lo cambie |
| Cama de Ortopedia puesta a quien ya está en cama ajena | **No** (R). Con lo visto, se rechaza siempre. Sin lo visto (versión anterior), se propone rechazar si esa cama está en el catálogo activo del servicio; antes, comprobar que no estorbe a quien ingresó de otro servicio en una cama así |
| Cambiar algo de quien ya egresó | Sí (`tras-egreso`, R) |
| Dos egresos distintos | Sí (R2) |
| Contestar «egresado» con datos ajenos | **No** (R). Siempre: tarjeta o el mensaje de hoy |
| Deshacer un egreso que no es el suyo | **No** (R). Siempre que la pantalla diga cuál |
| Liberar una cama distinta de la que se nombró | **No** (R). Siempre que la pantalla diga cuál |
| Doble alta, doble salida, doble regreso | Sí (R) |
| Egresar con un prioritario (alta y cambio de servicio) | Sí (0593, 0602) |
| Que «Deshacer» borre lo de otra persona | **No.** La función nueva protege siempre, como la 1345 y la 1346 |

El último renglón se aparta de «con ella apagada, todo guarda como hoy». Es lo que ya se hizo en 1345 y 1346 (`docs/estado/modulos/piso.md`: «no depende del interruptor»). **Que lo confirme el PM.**

## 3. Lo de otro dueño, que no se toca
| Dueño | Qué | Lo que hay que avisar |
|---|---|---|
| Quirófano | `fn_cerrar_cirugia` e `ingreso_tras_cirugia`, que llaman a `fn_salida_operado`; `src/lib/datos/quirofano/cierre-operaciones.ts:225-245`; `soltar_programado`, `retirar_ingreso_de_cirugia`, `fn_anular_cierre` | El cierre revisa «ya dicho» y luego guarda, en dos viajes: puede duplicar la salida que marca Piso a la vez (R2 en la base). Se les ofrece mandar `p_visto` y `p_clave`; su firma vieja sigue sirviendo |
| Material | `fn_contestar_material`, `fn_material_no_requiere`, `PanelMaterial.tsx`, `ChoqueNoRequiere` | Piso solo la llama (§3.1) |
| Acceso | Orden del rol; `fn_reasignar_medico_tratante` es de Piso, pero no entra aquí | Nada |
| Base | `revisar_guardado`, `useVisto`, `ChoqueDeGuardado`, `guardado_ambito` | Si `BarraSigue` necesita algo de la tarjeta, se le pide |

`fn_marcar_cirugia_mayor` es de Piso (reparto de la fase 1), pero va en el siguiente cambio.

### 3.1 Material, cuando el 266 esté unido
- **Tres lugares:** `D/ingreso-completo.ts:354`, `D/salidas.ts:565` (¿requiere cirugía?) y `D/salidas.ts:610` (iniciar protocolo). Los tres pasan por `D/operaciones.ts:1758`, que recibe `visto` y `clave`.
- **Lo visto es siempre `{"requiere_material": null}`,** porque la pregunta solo sale si nadie la ha contestado. No hace falta leer nada más. Debe salir de la pantalla con `congelar`, no de la acción (`as Visto` lo bloquea el CI).
- **Clave:** una propia. En el ingreso, `ClavesIngreso` (`ingreso-completo.ts:135`) gana `material`, opcional para borradores viejos.
- **Orden:** material **primero**, y luego cirugía o protocolo. Si choca, no quedó nada a medias. Comprobado con el 266: contestar «Sí» y después empezar el protocolo deja un solo pendiente de material.
- **Interruptor:** lo decide `material`, no `piso`. Apagado, gana el último (R); encendido, choca y dice quién (R).
- **Pregunta:** la tarjeta `ChoqueNoRequiere` cubre «No» contra «Sí». Falta «Sí» contra «No»: «Ya contestaron que no requiere» · «Dejar No» · «Poner Sí». En el ingreso no detiene nada: sale como aviso al terminar.

## 4. Toques
| Flujo de una persona sola | Hoy | Después |
|---|---|---|
| Cama, alta demorada, actualizar hoy, grave | igual | igual |
| Dar de alta (2 toques), cambiar el día, diferir | igual | igual |
| Egreso, traslado, manejo conjunto, salida del operado | igual | igual |
| Deshacer | 1 | 1 |
| Si otra persona cambió lo mismo | 0, y se perdía | 1, para elegir |

Lo visto y la clave van en el mismo viaje. Las operaciones de varios pasos bajan a un viaje. El traslado enseña el dato que ya había, sin preguntar más.

## 5. Tres PR, en este orden
Uno encima del otro, sobre `piso/completar-circulo`. Migraciones: se piden al unir; hoy está libre desde la 1358. Trabajar con provisionales. El interruptor `piso` no se enciende en ninguno.

### PR 1 · Cama y fuera de la unidad, con las piezas de pantalla
- **Base:** `fn_cambiar_cama`, `fn_usar_cama_apartada` (nueva), `fn_liberar_cama_fuera`, `fn_sale_de_unidad`, `fn_deshacer_en_censo` (nueva, solo cama). `fn_regreso_a_unidad` y los dos deshacer: solo su comentario «guardado: …» que explica por qué no chocan.
- **Pantalla:** `S/EmbudoPasos.tsx` (el choque como resultado, tarjeta, lo visto en el borrador), `P/BarraSigue.tsx` y `P/barra-sigue.ts` («Ya no se puede deshacer»), `S/EmbudosSalida.tsx` (cama), `S/EmbudosFuera.tsx`, `P/FueraDeUnidad.tsx`, `S/CamasApartadas.tsx`, `S/PaginaSalida.tsx`, `A/`, `D/{salidas,operaciones,fuera}.ts`.
- **Salen de la lista:** cama, cama-a-la-vez, cama-deshacer, cama-tras-otro-servicio (4).

### PR 2 · Estado, alta iniciada y material
- **Base:** `app.estado_visto` (nueva), `fn_cambiar_estado`, `fn_actualizacion_diaria`, `fn_anular_actualizacion`, `fn_guardar_salida_operado` (nueva), `fn_salida_operado`, `fn_marcar_grave`, `fn_cambiar_fecha_alta`, `fn_cancelar_alta`, `fn_deshacer_diferir_alta`, `fn_responder_cirugia`; se amplía `fn_deshacer_en_censo`. Comentario en `fn_dar_de_alta`, `fn_diferir_alta`.
- **Pantalla:** `S/EmbudosSalida.tsx` (salida, alta demorada, actualizar, grave, requiere cirugía), `P/DarDeAlta.tsx`, `P/acciones.ts`, `S/EmbudoIniciarProtocolo.tsx`, `D/{salidas,operaciones,ingreso-completo}.ts`.
- **Material:** en su propio commit y solo si el 266 ya se unió. Si no, pasa al PR 3.
- **Salen:** estado, estado-deshacer, grave-desde-salida, grave-tras-cama, fecha-alta, fecha-alta-deshacer, diferir-alta-deshacer, salida-operado, salida-operado-reintento, requiere-cirugia (10).

### PR 3 · Egreso, traslado y otro servicio
- **Base:** `fn_egresar_censo`, `fn_egresar_cambio_servicio`, `fn_deshacer_egreso`, `fn_envio_tercer_nivel` (con el estado adentro), `fn_pasa_a_otro_servicio`, `fn_deshacer_cambio_servicio`, `fn_concluir_manejo_conjunto`. Comentario en `fn_regresa_ortopedia`.
- **Pantalla:** `S/EmbudosSalida.tsx` (egreso, traslado, otro servicio), `S/flujo-salidas.ts`, `S/PaginaSalida.tsx`, `P/ManejoConjunto.tsx`, `D/salidas.ts`.
- **Salen:** egreso-pendiente-nuevo, traslado, traslado-deshacer, otro-servicio-deshacer (4).
- Va al final porque usa el deshacer de estado del PR 2. Si se quiere antes lo de §0.2 y §0.3, cabe solo en un PR de una migración: no depende de nada.

**Quedan 9 de los 27** y el interruptor los tocaría a medias: cirugia-mayor, columnas, cuota-adjuntos, cama-renombrar, diagnostico-tras-cama, espera-lugar, espera-detalle, unidades-destino, vigilar. El relevo dice encender `piso` al terminar este punto 3; se puede, porque los 9 siguen como hoy, pero hay que decírselo a Base.

### Choques con otras ramas
- **Completar (1346):** casi ninguno. No toca `S/EmbudosSalida`, `S/EmbudoPasos`, `A/`, `D/salidas.ts`, `P/DarDeAlta`, `P/FueraDeUnidad` ni `P/BarraSigue`. Sí `D/operaciones.ts`, `P/acciones.ts`, `D/errores.ts` (ya lleva `choque`: reutilizarlo) y `src/tipos/bd.ts` (se regenera). En la base no redefine ninguna función de este plan; `fn_deshacer_egreso` reabre pendientes y dispara los suyos: correr `1346_deshacer_regresa_todo.sh`.
- **PR 276 (`piso/dia-del-servidor`):** toca `DarDeAlta`, `FueraDeUnidad`, `CamasApartadas`, `EmbudoIniciarProtocolo` y `Ficha`. Conviene que entre antes.
- **PR 266:** `pedido.ts` y `bd.ts`; con Piso solo comparte la función. **PR 275 (zona en la base):** puede redefinir funciones de fecha; partir siempre de `pg_get_functiondef` en una base ya migrada.

### Pruebas
| Qué | Dónde |
|---|---|
| Dos conexiones, seguidas y a la vez: mismo dato, otro dato, mismo valor, repetir clave, deshacer después de otro, egreso a la mitad | `guardados_piso.sh`, más una `.sh` por PR |
| Encendida y apagada: la misma lista. Apagada solo cambia §2.6 | Igual |
| Versión anterior: las llamadas de hoy, sin lo visto ni clave, y su «Deshacer» | Una por función, con los argumentos exactos de hoy |
| Dos hospitales: el vecino no cambia, no deshace y no aparece en «quién»; una misma clave y una misma cama (B1) en los dos | `.sql` por migración |
| Sin rechazos falsos: prealta vencida a media captura, tarea `avanzar_prealtas`, protocolo que se completa solo, serie abierta al egresar, medianoche | Cada una con la protección encendida |
| Todo o nada: error provocado en el segundo paso de liberar y usar, salida y traslado | `.sql` |
| Candados: intercambio cruzado y «Liberar y usar» cruzado, por orden de id | `.sh` |
| Navegador, 390 y 1280, dos sesiones: tarjeta, dejar, poner, X; borrador tras bloqueo; la misma persona dos veces seguidas; doble toque | Un spec nuevo por PR, y `salidas`, `salidas-bloqueo`, `embudos-cortos`, `dar-de-alta`, `diferir-alta-donadores-protocolo`, `fuera-cama`, `otro-servicio-conjunto`, `prioritarios-al-egreso`, `egreso-hora`, `estados-automaticos` |
| `verificar-guardados`, `verificar-capas`, 999 (permisos tras `drop`), lint, tipos, build | CI |

## 6. Dudas del dueño

**1. Al dar de alta, ¿avisar si alguien lo marcó grave o «Empeoró» mientras la persona tenía abierto el egreso?** Hoy sale sin aviso (R). No se habló: se buscó en `docs/especificacion/` (con `origen/`) y `docs/decisiones/`. Lo más cercano es de Ángel, sobre complicarse estando de alta: debe poder diferirse y preguntar si está grave (`origen/dar-de-alta-al-corriente.md`, «Diferir alta»).
**Recomendación:** sí, una pregunta y solo en ese caso: «R3 Beto lo marcó grave hace 2 min: Choque séptico» · «No egresar» · «Egresar de todos modos». No impide el alta ni pregunta si la marca ya estaba al abrir. En defunción, no.

Ya contestadas, no volver a preguntar:
- Pendiente nuevo al egresar: «Preguntar por el nuevo» (25-dic, `DECISIONES.md`).
- Prioritario al egresar: bloquea alta y cambio de servicio; defunción, alta voluntaria y traslado no (`origen/hb-posquirurgica-y-prioritarios-al-egreso.md` y 0602, 6-dic).
- Cama única, obligatoria (`docs/decisiones/2026-11-29-embudos.md`).
- Con dos a la vez, uno gana y al otro se le dice quién y cuándo (`origen/tiempo-real-pase.md`).

**Para el PM, no para el dueño:** que el «Deshacer» proteja también con el interruptor apagado (§2.6). Recomendación: sí, igual que en 1345 y 1346.
