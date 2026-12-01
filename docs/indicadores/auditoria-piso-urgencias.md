# Auditoría contra el manual: urgencias sin cama, ocupación, egreso y tipo de hospital

**Qué se revisó:** `foundation` en `36dc1aa`, migraciones `0191`–`0195`, `0205`, `0215`, `0217`, `0220` y el cálculo del tablero (`src/lib/dominio/tablero.ts`).
**Contra qué:** fichas CAISN 01/02, CUMAE 02, CAISN 06/CUMAE 07, CAISN 07/CUMAE 06, CAISN 08/CUMAE 08 y CUMAE 10 de esta carpeta.
**Cómo:** lectura de las migraciones y prueba de las consultas de `especificacion-grupo-a.md` sobre la base de demostración local (datos ficticios).

## Veredicto por indicador

| Indicador | ¿Se puede calcular hoy, exacto, con lo que se guarda? |
|---|---|
| Promedio de días estancia (CAISN 07 / CUMAE 06) | **Sí.** |
| Mortalidad (CAISN 08 / CUMAE 08) | **Sí.** |
| Ocupación, carga real (CAISN 06 / CUMAE 07) | **Sí, reconstruida**, mientras no cambie el número de camas censables. |
| Ocupación, camas propias | **No del todo:** falta historia (hallazgo 3). |
| Intervalo de sustitución (CUMAE 10) | Depende de camas propias: **igual que la anterior**. |
| Espera de cama en urgencias (CAISN 01, 02 / CUMAE 02) | **No todavía:** el denominador no tiene hora de llegada (hallazgo 1). |

Lo que quedó bien y no hay que tocar: un tramo por espera con inicio y fin (`0193:27-53`); la marca de llegada aproximada (`0195:13`); la hora real del egreso con su marca «registrado después» (`0215:20-24`); el tipo de hospital en la unidad con el nivel derivado (`0205:27-61`); horas negativas imposibles por restricción (`0193:50`); edad siempre presente para separar adultos y niños.

## Hallazgos, por gravedad

### Graves (impiden el cálculo correcto)

**1. La hora de llegada a urgencias solo se guarda si el paciente se queda sin cama.**
`app.llegada_urgencias` la toma de la espera de cama del ingreso (`0194:13-21`), y esa espera solo existe cuando la estancia nace sin cama (`0193:103`). El paciente que entra por urgencias y recibe cama al ingresarlo no deja hora de llegada, aunque haya pasado 20 horas en urgencias antes.
- *Efecto en CAISN 01 / CUMAE 02:* el indicador divide entre **todos** los que salieron de urgencias. Esos pacientes son la mayoría del denominador y hoy contarían como «cero horas». En la base de demostración, 31 de 31 salidas de urgencias quedan sin hora de llegada. El porcentaje sale más bajo de lo real.
- *Efecto en el reloj de cadera:* para ese mismo paciente el reloj arranca en el ingreso (`0194:6`), no en la llegada, contra lo decidido el 1-dic.
- *Arreglo propuesto (un toque):* en el ingreso por vía «urgencias», preguntar siempre la llegada («Ahora», otra hora, «no sé»), también cuando se asigna cama. Guardarla como una espera ya cerrada (inicio = llegada, fin = ingreso, cierre «cama»); así `app.llegada_urgencias`, el reloj de cadera y el indicador la leen sin cambios.

**2. El umbral que usaría el indicador puede no ser el oficial.**
`app.umbral_espera_cama` (`0217:15-25`) devuelve primero el ajuste a mano del jefe, luego el del tipo de hospital y, sin tipo, **8 horas**. Sirve para el aviso, pero:
- el indicador del manual tiene umbral fijo (12 h en segundo nivel, 8 h en tercero); si el jefe ajusta el aviso a 6 h, el indicador no debe moverse;
- sin tipo elegido la unidad es de segundo nivel de fábrica (`0205:11-12`) y aun así el umbral queda en 8, que es el de tercer nivel;
- la decisión del 1-dic dice que el umbral «se asigna solo según el tipo de unidad», pero el jefe puede cambiarlo otra vez (`0193:199-217`; `0205:23-25` lo permite expresamente). Confirmar con el jefe si eso es lo que quiere **para el aviso**.
- *Arreglo propuesto:* el indicador lee `app.umbral_urgencias_por_tipo` (`0205:64-70`) y, sin tipo, el del nivel guardado (2 → 12 h). Nunca `umbral_espera_cama`.

**3. No hay historia para la ocupación de un mes.**
`app.ocupacion_servicio` (`0192:35-50`) y los «dos números» del tablero (`tablero.ts:267-290`) son la foto del instante. Para el mes hacen falta días-paciente y días-cama, y hoy no se guarda:
- cuántas camas censables había cada día (`public.camas` solo tiene «activa», `0073`; el parámetro de respaldo tampoco tiene historia);
- si cada paciente estaba ese día en cama propia, prestada o fuera del catálogo (`estancias.cama` y `cama_ajena` son solo el valor actual).
Lo que sí se puede reconstruir: pacientes a cargo cada medianoche (ingreso y egreso), cuántos esperaban cama (`esperas_de_cama`) y cuántos estaban fuera sin cama (`salidas_de_unidad.cama_liberada_en` a `cerrada_en`).
- *Arreglo propuesto:* una **foto diaria automática** por servicio al cerrar el día (0–24 h en la zona de la unidad): a cargo, en cama propia, prestadas, en urgencias, fuera sin cama y camas censables. No es captura de nadie. Ver la especificación.

### Medios (el cálculo sale, pero con sesgo o con dos versiones)

**4. El fin de la espera es la hora de captura, no la real.**
Al cerrarse la espera se anota `now()` (`0193:123`). Si la cama se registra horas después, la espera sale más larga. Caso seguro: un egreso con hora declarada anterior (`0215`) cierra la espera con la hora en que se capturó, posterior al egreso.
- *Arreglo en el cálculo:* cuando el cierre es «egreso», usar la menor entre el fin de la espera y `egreso_en` (ya está así en la especificación).
- *Captura opcional:* en «Asignar cama», la misma opción «Ahora / otra hora» del egreso. Recomendación: no agregarla todavía; ver primero cuántas camas se registran tarde.

**5. Salir de la unidad y volver junta dos esperas en una.**
Si el paciente que espera cama sale de la unidad y regresa sin cama, se reabre la misma espera con su inicio original (`0193:108-116`) y se borra el cierre anterior. El tiempo fuera cuenta como espera en urgencias. Es defendible para el aviso; para el indicador hay que saberlo. Queda rastro solo en la auditoría.

**6. La tabla mezcla esperas que no son de urgencias.**
También abren espera el regreso de otro servicio sin cama, el regreso de fuera con la cama liberada y un cambio de cama a «en espera» (`0193:5-7`). La ubicación es texto libre con «URG» por omisión (`0193:33`), así que no sirve para distinguirlas.
- *Regla para el indicador:* solo la **espera del ingreso** (la misma regla de `0194:18`). Las demás se muestran en el tablero operativo, no en CAISN 01 / CUMAE 02.

**7. «Cama ajena» junta dos situaciones distintas.**
`estancias.cama_ajena` es verdadero tanto para el paciente de ortopedia en una cama **prestada** por otro piso como para el que **pasó a cargo de otro servicio** (`0151:7-13, 22-27`). El tablero cuenta a ambos como «prestadas» dentro de la carga real (`tablero.ts:276`), mientras `app.ocupacion_servicio` los saca de la ocupación (`0192:43-44`).
- Para días-paciente y para días estancia importa: ¿los días a cargo de otro servicio son de ortopedia? El intervalo se puede sacar de `cambios_de_servicio`, pero hace falta la regla. **Pregunta para el jefe** (abajo).

**8. Dos definiciones de ocupación.**
En SQL, «porcentaje» = (en cama propia + en espera) ÷ camas censables, sin prestadas (`0192:39-46`). En la aplicación, «carga real» = todos a cargo menos fuera sin cama, con prestadas (`tablero.ts:268-278`), y «camas propias» aparte. El indicador mensual necesita una sola definición, en la base, y que el tablero la lea de ahí.

**9. El día de calendario está fijo a Mérida.**
`app.dias_estancia` usa `app.fecha_merida` (`0013:456-459`, `0001:17-19`). Para otra unidad en otra zona horaria el día cambia a otra hora. El indicador debe usar la zona de la unidad (`unidades.zona_horaria`; ya existe `app.zona_horaria_servicio`, `0191:33-37`). No es código nuevo con el literal, pero el indicador no debe apoyarse en esas funciones.

### Menores

**10. Estancia de un mismo día.** `app.dias_estancia` da 0 si ingresa y egresa el mismo día (`0013:458`). Para el promedio, la costumbre estadística es contar 1. La especificación usa mínimo 1; confirmar con el jefe.

**11. Límite de 72 horas hacia atrás.** Ni la llegada (`0195:48-50`) ni el egreso (`0220:19-21`) aceptan una hora de hace más de 72 h. Un paciente que lleva cuatro días esperando y cuya llegada no se anotó ya no se puede corregir: se queda como aproximada. Aceptable; conviene mostrar cuántas llegadas del mes son aproximadas.

**12. Tipos de hospital.** El catálogo (`0205:27-36`) cubre los tipos con meta en el manual. Falta, si algún día hiciera falta, el grupo «HGR 2 Villa Coapa» (único hospital de segundo nivel con meta propia de ortopedia, 8.5 días) y los hospitales de ginecoobstetricia y pediatría de segundo nivel, que no aplican a ortopedia. Sin acción.

**13. No existen todavía:** corte de mes configurable, metas por tipo de hospital, ni tablas de indicadores. Es trabajo del bloque de indicadores, no un defecto de lo construido.

## Capturas mínimas que aún faltan

| # | Qué | Dónde | Tipo |
|---|---|---|---|
| 1 | **Hora de llegada a urgencias en todo ingreso por urgencias**, también con cama asignada | Embudo de ingreso, paso de la cama | Un toque («Ahora» / otra hora / «no sé») |
| 2 | Foto diaria del censo por servicio | Tarea automática | Ninguna captura |
| 3 | Corte de mes y metas ajustables | Configuración | Una vez |
| 4 | (Opcional) hora real al asignar cama | «Asignar cama» | Un toque; no recomendado por ahora |

## Preguntas para el jefe

1. **Paciente que pasa a cargo de otro servicio:** mientras está allá, ¿sus días cuentan para ortopedia (ocupación y días de estancia) o se dejan de contar hasta que regresa? Recomendación: cuentan en la estancia (sigue siendo un solo internamiento de ortopedia) pero **no** en la ocupación de ortopedia mientras está a cargo de otro.
2. **Aviso de espera de cama:** el indicador usará siempre 12 u 8 h. ¿El aviso puede seguir siendo ajustable por usted, o lo dejamos fijo al tipo de hospital?
3. **Ingreso y egreso el mismo día:** ¿cuenta como un día de estancia? Recomendación: sí.
