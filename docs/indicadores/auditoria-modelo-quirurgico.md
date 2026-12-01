# Auditoría contra el manual: borrador del bloque quirúrgico

**Qué se revisó** (en `foundation` `610c5cf`):
- **ESP** = `docs/especificacion/quirurgico.md` (borrador), sobre todo §2, §5.4, §7, §8, §9, §15 y §16.2.
- **MOD** = `docs/propuestas/modelo-quirofano-y-agenda.md`, sobre todo §2, §3, §4.1, §5.6, §6 y §14.
- **PLAN** = `docs/propuestas/plan-de-construccion-quirofano.md`, tanda 7.

**Contra qué:** fichas CAISN 09 y 11; CUMAE 11, 12, 13, 14 y 15; IN_AAS 01 y 02.

## Veredicto

El modelo propuesto **sí guarda casi todo** lo que las fichas piden, y varias decisiones difíciles ya están bien resueltas. Faltan cuatro reglas que, sin ellas, darían un número distinto al del manual, y unos pocos datos pequeños. Nada obliga a rehacer el diseño.

| Indicador | ¿El modelo guarda lo necesario? |
|---|---|
| CAISN 09 / CUMAE 15 — uso de quirófano en días hábiles | Sí, con dos reglas de cálculo por precisar (hallazgos 1 y 2) y un dato pequeño (7) |
| CUMAE 13 — fin de semana | Sí, mismas reglas |
| CUMAE 12 — cirugías por sala | Sí; el denominador propuesto no es el del manual (5) |
| CAISN 11 / CUMAE 11 — oportunidad a 20 días hábiles | Sí; falta fijar cómo se cuentan los días y qué cancelaciones salen (6, 10) |
| CUMAE 14 — suspensión | Sí; hay tres huecos por donde una suspensión real no contaría (3, 4, 8) |
| IN_AAS 02 — infección de sitio quirúrgico | Sí; catálogo de herida incompleto y una restricción que estorba (9, 11) |
| IN_AAS 01 — infecciones por 1,000 días estancia | Sí; falta decir que el registro es solo de infecciones adquiridas en el hospital (12) |

**Lo que está bien y conviene no tocar:**
- La foto del día `salas_dia`, inmutable, como denominador (MOD §2.7): es exactamente lo que hacía falta.
- Cada fecha dada es un renglón con su desenlace (MOD §4.1) y las reprogramaciones se cuentan aparte (MOD §4.2).
- La regla de «mismo día» vive en la base (MOD §6.3).
- Defunción separable por cualquiera de los dos caminos (MOD §6.1).
- `concertada` nace falsa en piso sin preguntar (MOD §3.2), como dice el glosario del manual.
- `con_implante` guardado aparte del tipo de herida (ESP §8, pregunta 33/N10).
- Infección ligada a la cirugía, registrable tras el egreso, atribuida al mes de la cirugía (MOD §5.6 y §14).
- Festivo distinto de «día sin quirófano» (MOD §2.5): el primero no es hábil, el segundo sí.
- La oportunidad nunca reinicia la cuenta al reprogramar (MOD §14), como pide CAISN 11.

## Hallazgos, por gravedad

### Graves (darían un número distinto al del manual)

**1. El recorte a la ventana de 08:00 a 20:00 se aplica en distinto orden según el nivel, y el modelo usa uno solo.** (MOD §14, «Uso del tiempo de quirófano»)
- *Segundo nivel (CAISN 09):* la limpieza va **dentro** del recorte. El manual da los casos: si empezó antes de las 8, cuenta de las 8 a (salida + 20 min); si terminó después de las 20, cuenta de la entrada a las 20. Una cirugía que sale a las 19:55 aporta hasta las 20:00, no hasta las 20:15.
- *Tercer nivel (CUMAE 15 y 13):* primero se recorta el tiempo de cirugía y **después** se suman 50 minutos, sin recortar.
- El modelo dice «recortados a la ventana…, más 20 minutos», que es la regla de tercer nivel con el añadido de segundo. Debe haber dos fórmulas.

**2. Con solo entrada y salida de sala, la fórmula de tercer nivel cuenta dos veces la preparación.** (ESP §7 pregunta 29; MOD §3.2 `inicio_cirugia`, `fin_cirugia` opcionales; MOD §14 lo deja «por confirmar con la auditora»)
- CUMAE 15 mide de **inicio a fin de la cirugía** y suma 50 minutos (30 de preparación y anestesia + 20 de limpieza). La entrada a sala ya incluye esa preparación.
- *Respuesta:* en tercer nivel, si hay inicio y fin de cirugía → (fin − inicio) recortado + 50 min. Si solo hay entrada y salida de sala → (salida − entrada) recortado + **20** min. Es una adaptación y debe rotularse así.
- No hace falta volver obligatorios el inicio y el fin: la recomendación de la pregunta 29 (dos horas obligatorias, las otras opcionales) es compatible.

**3. Mover una cirugía el mismo día la sacaría del indicador de suspensión.** (MOD §11 `fn_mover`; MOD §6.3; ESP §5.4)
- `fn_desprogramar` exige fecha futura; `fn_mover` no lo dice. Si se puede mover al día siguiente una cirugía de **hoy**, queda como `movida` y no entra ni al numerador ni al denominador de CUMAE 14.
- *Regla que falta:* una programación cuya fecha es hoy o anterior solo puede terminar como realizada, suspendida o cancelada. Mover y desprogramar, solo con fecha futura.

**4. Cancelar el mismo día también escapa.** (MOD §6.1 camino (a), §6.5; ESP §9 pregunta 43)
- Si «cancelada» es distinta de «suspendida», una cirugía que se cae hoy porque el paciente «ya no la desea» o pidió alta voluntaria se registraría como cancelada y no contaría. El manual solo excluye la **defunción** y la cirugía urgente.
- *Regla que falta:* para CUMAE 14, una programación que termina `cancelada` **en su día** cuenta como suspendida, salvo que el motivo sea defunción. Cancelar con anticipación no cuenta.

### Medios

**5. Denominador de «cirugías por sala» (CUMAE 12).** (MOD §14)
- El modelo propone «salas distintas con al menos una sala-turno en el mes». Una sala prestada un solo día contaría igual que una de todo el mes y hundiría el promedio.
- El manual divide entre las salas efectivas autorizadas. *Propuesta:* **salas equivalentes** = promedio, sobre los días hábiles del mes, del número de salas distintas con al menos un turno diurno ese día. Sale de `salas_dia`.
- El numerador debe ser coherente con ese denominador: cirugías realizadas **en salas del servicio** (con `sala_id`), de cualquier origen.

**6. «Días hábiles entre» no está definido con precisión.** (MOD §2.6)
- CAISN 11: diferencia en días hábiles entre la fecha en que se realizó y la fecha de solicitud. Falta fijar: el día de la solicitud es el día 0; se cuentan los días hábiles posteriores hasta el de la cirugía, inclusive; operado el mismo día = 0; «20 o menos» cumple.
- Falta también decir qué pasa si se solicita o se opera en día no hábil (se cuenta desde el siguiente hábil / hasta el último hábil anterior).

**7. La foto del día no guarda el tramo.** (MOD §2.7)
- El denominador son 6 horas por cada sala-turno **diurna** (matutino o vespertino). `salas_dia` guarda inicio y fin, pero no si el turno es matutino, vespertino o nocturno; habría que deducirlo del catálogo de turnos, que es editable.
- *Dato que falta:* `tramo` copiado en `salas_dia`. El nocturno no entra al denominador ni la jornada acumulada cambia las 6 horas aunque su tramo matutino dure 7.

**8. `cuenta_en_indicador` editable por el jefe.** (MOD §6.1)
- Permite sacar del indicador cualquier causa («fuerza mayor», «no hubo anestesiólogo»). El manual solo excluye defunción.
- *Sobra como dato editable:* dejarlo fijo en verdadero para todas las causas, falso solo en la de defunción de fábrica, y que el jefe no lo pueda cambiar. Para analizar «las que no fueron culpa del servicio» ya está el desglose por grupo.

**9. Catálogo de tipo de herida.** (MOD §3.2 `tipo_herida`; ESP §8 pregunta 33)
- Propuesto: limpia · limpia con implante · contaminada · infectada. La clasificación quirúrgica tiene cuatro clases: limpia, **limpia-contaminada**, contaminada y sucia o infectada. Sin la segunda, esos casos caerían en «limpia» e inflarían el denominador.
- Además «limpia con implante» repite lo que ya dice `con_implante`: dos lugares para el mismo dato.
- *Propuesta:* `tipo_herida` = limpia / limpia_contaminada / contaminada / sucia, y `con_implante` aparte. El botón precargado «limpia con implante» llena los dos. El toque sigue siendo uno.

**10. Qué cancelaciones salen del denominador de oportunidad.** (MOD §14, «por confirmar»)
- El manual no excluye ninguna. *Propuesta:* salen las canceladas porque la cirugía dejó de proceder (defunción, operado en otro lado, ya no la requiere, manejo conservador, traslado) y los registros por error; se muestran aparte. «Ya no la desea» y «no localizable» **se quedan** si la solicitud ya llevaba más de 20 días hábiles esperando (el servicio ya había fallado el plazo). Decisión del jefe.
- Riesgo a vigilar: cancelar y volver a solicitar reinicia el reloj. Mostrar cuántas solicitudes repiten paciente y procedimiento.

**11. La infección de sitio quirúrgico exige `cirugia_id` siempre.** (MOD §5.6, `check`)
- Un paciente operado en otra unidad que llega con la herida infectada no tiene cirugía en Argus: no se podría registrar, y el censo de infecciones del servicio debe incluirlo (marcado como adquirida en otra unidad).
- *Ajuste:* exigir `cirugia_id` salvo cuando `adquirida_en_otra_unidad` es verdadero.

**12. No se distingue infección adquirida en el hospital de la que el paciente ya traía.** (MOD §5.6)
- IN_AAS 01 cuenta solo infecciones **asociadas a la atención**. El registro tiene tipo, pero no dice eso; una infección urinaria presente al ingreso no cuenta.
- *Lo más simple:* declarar que la tabla es solo de infecciones adquiridas durante la atención (nombre del botón: «infección nosocomial») y avisar, sin impedir, si la fecha de detección es de menos de 48 horas tras el ingreso.

**13. No queda marca de si la hora es confirmada o precargada.** (ESP §8 puntos 1 y 12; MOD §3.2)
- El cierre precarga la hora de inicio con la programada. El modelo guarda cuándo se capturó, pero no **cómo**: no se puede saber después si la hora se confirmó.
- *Dato que falta:* `entrada_origen` y `salida_origen` (botón en el momento / escrita después / precargada sin cambio). Las precargadas se cuentan aparte en uso de sala y en la estadística por cirujano.

**14. Programaciones que pasaron su día sin desenlace.** (MOD §14, suspensión)
- El denominador toma solo las que quedaron `realizada` o `suspendida`. Las que siguen `pendiente` después de su fecha desaparecen sin aviso y el porcentaje sale bajo.
- *Regla:* el indicador muestra «N sin registrar» y el mes no se da por cerrado mientras existan.

### Menores

**15. Cirugías fuera de las salas del servicio.** Una urgencia operada en el quirófano de urgencias del hospital no debe sumar tiempo al uso de salas (el manual excluye esos quirófanos). `sala_id` nulo o una sala no asignada ese día → fuera del numerador, contada aparte. (MOD §3.2, §7)

**16. Más del 100 %.** Operar en una sala del servicio fuera de los turnos asignados suma al numerador sin sumar al denominador. Aceptarlo y mostrarlo; no topar a 100.

**17. «Día sin quirófano».** Es hábil pero sin salas: ese día no aporta denominador. Es una adaptación razonable (el oficial sí lo contaría); rotularla.

**18. Sala «efectiva».** El manual pide equipo completo (cirujano, anestesiólogo, instrumentista, circulante). Aquí se usa «sala-turno asignada». Si un día no hubo anestesiólogo, el jefe puede quitar la sala con una excepción; si no, cuenta. Rotular.

**19. Festivos editados después.** Si el jefe corrige festivos, la oportunidad de meses pasados cambiaría. Los resultados de un mes cerrado deben guardarse (pieza del bloque de indicadores, no de este).

**20. Varias infecciones de la misma cirugía** (superficial y luego profunda): la cirugía cuenta una vez en IN_AAS 02 (el modelo ya cuenta cirugías); en IN_AAS 01 cuenta cada episodio.

**21. `isq_revisada_en` es un solo sello.** Sirve para «sin infección al cierre del seguimiento». Si se quiere saber que se revisó a los 30 y a los 90 días harían falta dos; no es necesario para el indicador.

## Dato exacto que falta o sobra, por tabla

| Tabla propuesta | Falta | Sobra o cambia |
|---|---|---|
| `salas_dia` | `tramo` copiado | — |
| `cirugias` | `entrada_origen`, `salida_origen` | `tipo_herida`: agregar `limpia_contaminada`, quitar `limpia_con_implante` (queda en `con_implante`), `infectada` → `sucia` |
| `cirugia_programaciones` | Regla: con fecha de hoy o anterior, solo realizada / suspendida / cancelada | — |
| `cat_causas_suspension` | — | `cuenta_en_indicador` no editable |
| `suspensiones` | — | — |
| `infecciones` | Regla: solo infecciones adquiridas en la atención | `check`: `cirugia_id` obligatorio salvo adquirida en otra unidad |
| `dias_especiales`, `sala_patron`, `sala_excepciones`, `turnos_quirurgicos` | — | — |
| Funciones de calendario | Definición exacta de `dias_habiles_entre` | — |

## Preguntas para el jefe

1. **Cancelar el mismo día:** si una cirugía programada para hoy se cancela hoy (el paciente ya no quiso, alta voluntaria), ¿cuenta como suspendida en su indicador? Recomendación: sí, salvo defunción.
2. **Oportunidad:** las solicitudes que se cancelan, ¿salen de la cuenta? Recomendación: salen las que ya no procedían; se quedan las del paciente que desistió después de esperar más de 20 días hábiles.
3. **Tipo de herida:** ¿de acuerdo con las cuatro clases (limpia, limpia-contaminada, contaminada, sucia) más «con implante» aparte, conservando el toque único precargado?
