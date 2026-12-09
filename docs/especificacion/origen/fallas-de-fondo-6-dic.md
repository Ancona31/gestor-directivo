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

## Decisiones posteriores del 6 dic (transmitidas por el orquestador)

### 1. Qué detiene el camino normal y qué solo avisa

- Ángel: «sospecho que alguna regla no deja completarlo por el número de plaquetas abajo de 150 mil; está bien que avise que los labs están alterados pero eso no debe bloquear la programación si es que ya tiene el protocolo completo, ya será decisión del servicio si pasa así o no».
- Ángel: «deberá de ser solo aviso, de que tienen el protocolo completo pero con analíticas anormales».
- Aclaración de Ángel (sustituye una lectura anterior del orquestador que hacía aviso también a «grave» y «no apto»):
  - Detiene, «como ahora», si falta un laboratorio, estudio o valoración del protocolo (no capturado, vencido o pendiente abierto): «en dado caso de que el paciente no tenga plaquetas, tiempos o glucosa… no está capturado… no podemos entrar a la cirugía sin saber cómo está el paciente».
  - Detiene si una VPO/VPA dice «no apto»: «se puede bloquear por un protocolo no apto… por eso se puede detener de manera definitiva».
  - Solo avisa lo presente pero fuera de rango: «están alterados, no quiere decir que no existan»; «el problema fue que bloqueaba por plaquetas».
- **Aceptado:** FALTA (detiene «Listo para programar» y «Programar»): lo que no está o está vencido, «no apto» y lo que detiene a «Programar» (piel o infección, otro). AVISO (se ve, no detiene): Hb baja, TP prolongado, plaquetas bajas, glucosa no operable, TSH elevada, baja o crítica. Con todo presente y vigente y sin «no apto», queda «Listo para programar» con «Protocolo completo, con analíticas anormales» y cada valor con su número y su umbral («Plaquetas 132 mil, menor de 150 mil»), con su color, en la ficha, en «Completar protocolo» y en el paso de programar.
- **Grave (confirmado):** Ángel: «El paciente marcado como grave obviamente bloquea el camino normal… una cirugía programada no tiene por qué entrar de urgencia. Si el paciente está grave y se va a meter a operar, obviamente es por urgencia».
- **Lista final.** Bloquea el camino normal: falta o está vencido algo del protocolo, VPO/VPA «no apto», paciente grave. Solo avisan: laboratorios presentes fuera de rango. La única salida de lo bloqueado es el camino 2 (programar sin protocolo / de urgencia).
- La separación es UNA lista (`app.protocolo_es_aviso` en SQL y su espejo `AVISOS_DEL_PROTOCOLO` en TS), con su prueba: mover un motivo de lado es cambiar esa lista.
- Cuando el camino normal está detenido, la app dice exactamente por qué; nunca «Completar protocolo → no le falta nada».

### Estados: el paso y los avisos (aprobado por Ángel)

- El PASO solo avanza por hechos (Completar protocolo → Listo para programar → Programado → Operado → …). «Programado» es un hecho: ningún laboratorio nuevo, valoración o marca de grave lo regresa; solo cancelar la programación a propósito. Antes de programar, solo retrocede si algo del protocolo vence o falta o aparece un «no apto».
- Los AVISOS se calculan al leer, nunca se guardan como estado, y se muestran encima del paso.
- Programado al que después le sale algo serio: sigue «Programado» y la tarjeta muestra «Se sugiere reprogramar: <motivo>»: «un anuncio en la tarjeta del paciente… que no desordene todo, porque ya hay mucha información en la tarjeta». Sin pendiente automático.
- Después, sobre cómo se ve: «¿por qué no lo pones como una burbuja mejor? Que salga en la tarjeta y salga una burbuja arriba… y uno la pueda cerrar. Porque si la pones con un punto microscópico que nadie pele, nadie lo va a ver». **Aceptado:** burbuja visible arriba de la tarjeta, con «Cerrar»; cerrada queda una señal persistente («Reprogramar», con la burbuja de los íconos del censo al tocarla); vuelve a salir si aparece un motivo nuevo; el cierre es de quien mira, no borra el aviso para los demás.
- **Descartado:** la insignia discreta como única señal.

### 2. Material de osteosíntesis

- Ángel: «en el flujo de pendiente de material de osteosíntesis, al imprimir la hoja o al entregarla ahí se termina el pendiente, debe salir como material solicitado, no es necesario recabar nada; también esta solicitud saldrá en el flujo de programación cuando programemos cirugía».
- **Aceptado:** el pendiente termina al imprimir la hoja o al marcarla entregada (lo primero que pase); se muestra «Material solicitado» con quién y cuándo; no tiene paso «recabar». El dato (solicitado sí/no, cuándo, quién) queda consultable para Quirófano; el flujo de Quirófano no se construye aquí.

### 3. Camino 2: programar sin protocolo completo (la única salida)

- Ángel: «recuerda que dijimos que debe de haber una forma de programar sin protocolo completo, en casos excepcionales, evidentemente con un aviso de que al paciente le hacen falta cosas… en ningún lado veo esa opción… la excepción la pueden usar el jefe y los médicos de base, y el motivo sí obligatorio».
- Ángel: «No puede haber ningún candado» sin salida, pero tampoco se liberan los candados del camino normal.
- **Aceptado:** «Programar sin protocolo / de urgencia», acción aparte y discreta (no el botón principal), solo jefe y médicos de base (comprobado en la base desde la sesión). Muestra TODO lo que falta o está «no apto» (de la misma fuente), pide motivo obligatorio de un toque (Urgencia · Indicación de la dirección o del servicio · No hay especialista en la unidad · Otro con texto) y registra quién, cuándo, motivo y qué faltaba (sin borrar). El paciente queda en el punto de «Listo para programar» marcado «Sin protocolo completo», con la lista de faltantes, en ficha, censo y pase de visita; los pendientes del protocolo siguen abiertos y la marca se va sola al completarse. Se deshace (quien la puso o el jefe). Es la única puerta para saltar el protocolo: se unifica con la «urgencia aceptada» (0467).

## No se habló

- Qué hacer con los pacientes que las consultas de detección encuentren atorados en staging (no destrabar a mano sin preguntar).

## Decisiones de la noche del 6 dic (entrevista con el jefe; construido en g1)

Transmitidas por el orquestador; texto de las decisiones tal como llegó. Construido en g1:
migraciones `0670_vpa_se_cierra_con_su_resultado.sql` y `0671_resultado_agregado_al_lab_especial.sql`,
reporte `docs/estado/reportes/g1-decisiones-vpa-curacion-lab.md`.

### A construir

- [Ángel] **Quitar «Ya está» en la VPA.** «Problema: una valoración preanestésica cerrada con "Ya
  está" sin capturar apto/no apto queda cerrada como pendiente pero el protocolo sigue diciendo
  "Falta VPA". Decisión: la VPA ya no se puede cerrar con "Ya está"; solo capturando su resultado
  (apto / no apto, como ya hace la captura de valoración). La foto de la hoja puede acompañar, pero
  una VPA no se da por hecha sin resultado.» Si algún camino (foto sola, modo pendientes, cierre en
  lote, atajos de teclado, embudo) la cerraba sin resultado, se cierra también, salvo el egreso (que
  cierra todo) y anular/«No aplica» por sus propias reglas. Se impone en la base, no solo en la
  interfaz. «Las VPA ya cerradas con "Ya está" sin resultado no se tocan: siguen diciendo "Falta
  VPA" y se capturan desde "Completar protocolo".» Sin hacer renacer pendientes (lección de r2).
- [Claude] La base lo impone con un disparador en el cambio de estado del pendiente: la VPA solo pasa
  a «hecha» si en la misma operación se capturó su valoración con resultado (apto o apto con
  recomendaciones; «no apto» la deja abierta para revalorar), si se anuló un «no apto» y vale la
  apta anterior, o si es el egreso (que la base marca, no el texto de la nota). «No aplica», anular y
  «consulta externa» siguen su camino. En el modo pendientes el botón de la VPO/VPA en recabar dice
  «Capturar valoración» (antes «Ya está», aunque ya abría la hoja de la valoración).
- [Claude] **VPO: no se cambió.** El semáforo solo dice «Falta VPO» mientras su pendiente está
  abierto (no la exige por estar en protocolo, como a la VPA), así que cerrarla sin resultado no deja
  al protocolo contradiciéndose; la pantalla ya la cierra solo con su resultado. A confirmar con el
  jefe si la quiere igual que la VPA.

### Confirmadas, no cambian

- [Ángel] La VPA del protocolo sigue obligatoria y sin «No aplica»: el caso raro entra por
  «Programar sin protocolo / de urgencia».

## Respuestas del jefe a g1 (6 dic; construido en h1)

Transmitidas por el orquestador; las frases entre comillas son textuales. Construido en h1:
migración `0672_vpo_se_cierra_con_su_resultado.sql`, reporte
`docs/estado/reportes/h1-vpo-candado-y-series-hecho.md`.

### A construir

- [Ángel] **VPO igual que la VPA.** «que vpo sea igual que la preanestesica». Reemplaza la nota
  «VPO: no se cambió» de g1.
- [Claude] Mismo candado en la base, con el disparador de 0670 generalizado
  (`app.valoracion_pide_resultado`, para VPA y VPO): la VPO solo pasa a «hecha» si en la misma
  operación se capturó su valoración apto o apto con recomendaciones; «No apto» la deja abierta para
  revalorar; anular un «No apto» con la anterior apta la cierra; el egreso la cierra; «No aplica»,
  anular, «consulta externa», «Sin protocolo prequirúrgico» y «se operó de urgencia sin valoración»
  siguen su camino con su motivo. Mensaje: «La VPO se cierra con su resultado: apto, apto con
  recomendaciones o no apto». En la pantalla la VPO ya iba por la misma hoja que la VPA (solo
  resultado, sin «Ya está») y su botón en el modo pendientes ya decía «Capturar valoración». Lo ya
  cerrado no se toca y nada renace. Sigue naciendo igual (por edad o crónicas, según la configuración
  del servicio) y la dan Medicina interna o Cardiología.
- [Ángel] **Quitar «Completado sin resultado capturado» donde no tenga sentido.** «quita el
  completado sin resultado capturado donde no tenga sentido». Acordado con él: las **vueltas de una
  serie** de tipo «otro» y «transfundir», cerradas sin foto ni nota, dicen solo «Hecho» (como la
  curación), sin el aviso naranja. Los pendientes **sueltos** de «otro» y «transfundir» conservan el
  aviso.
- [Claude] La regla vive en un solo lugar (`src/lib/dominio/censo/resultado.ts`,
  `TIPOS_QUE_ESPERAN_RESULTADO` + `esperaResultado`); la base solo dice en el resultado del pendiente
  que es la vuelta de una serie. Otros casos donde el aviso podría no tener sentido quedan listados en
  el reporte h1 para que el jefe decida; no se cambiaron.

### Confirmadas, no se construyen

- [Ángel] **Resultado tardío de egresados.** «el resultado tardío ya no es necesario si el paciente
  se egresó del censo de manera definitiva». No se construye «Agregar resultado» para egresados
  (respuesta a la pregunta 4 de g1). La base ya aceptaba el texto después del egreso (0671) y se deja
  como está; en pantalla solo se ofrece mientras el paciente sigue en el censo.
- [Ángel] **«Capturar valoración».** El texto del botón de la VPA (y la VPO) en el modo pendientes
  quedó aprobado.

## Aviso naranja de lo que pidió una valoración (8 dic; construido en m1)

Rama `m1-censos-exportar-depurar-limite`, migración `0691_censos_exportar_depurar_limite.sql`.

- [Ángel] «el aviso naranja quitalo». Se refiere a los pendientes **sueltos** de tipo «otro» que
  nacen de lo que pide una valoración («Actualizar indicaciones: …» y el «Otro» de texto libre):
  cerrados sin nota dicen solo «Hecho», sin «Completado sin resultado capturado».
- [Aceptada] Los demás «otro» sueltos conservan el aviso (lo decidido en h1 no cambia).
- [Claude] La regla sigue en un solo lugar (`src/lib/dominio/censo/resultado.ts`,
  `esperaResultado`). La base solo dice de dónde nació: el resultado del pendiente lleva
  `de_valoracion` cuando el pendiente es hijo de un pedido de valoración
  (`valoracion_pedidos.hijo_id`) del mismo servicio.

