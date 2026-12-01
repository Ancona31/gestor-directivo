# Propuesta: primera tanda de indicadores para un jefe de ortopedia

Diez indicadores del manual, en el orden en que conviene construirlos, más cuatro propios que ya estaban previstos. En todos, lo que Argus muestra es la **versión del servicio**, calculada solo con lo capturado en Argus; la cifra oficial del hospital la arma el Instituto y puede no coincidir.

Con el «tipo de unidad» de Configuración se elige la columna: segundo nivel usa la meta CAISN; tercer nivel, la CUMAE.

## Grupo A — salen con lo que el censo ya captura

| # | Indicador | Segundo nivel | Tercer nivel (Traumatología) | Por qué primero |
|---|---|---|---|---|
| 1 | **Ocupación hospitalaria** | CAISN 06 · 80–90 % | CUMAE 07 · 85–95 % | Es la pregunta diaria del servicio. Pone número y tendencia a la sobreocupación. |
| 2 | **Promedio de días estancia** | CAISN 07 · ≤ 5.8 (HGZ) o ≤ 6.4 (HGR), meta de toda Cirugía | CUMAE 06 · ≤ 7 | Explica la ocupación. Se puede abrir por diagnóstico y por médico tratante. |
| 3 | **Mortalidad hospitalaria** | CAISN 08 · ≤ 4.8 % (todo el hospital) | CUMAE 08 · ≤ 2 % | No cuesta nada: ya se captura el tipo de egreso. |
| 4 | **Intervalo de sustitución de camas** | no existe en CAISN (se puede mostrar igual) | CUMAE 10 · menos de medio día | Se calcula solo a partir de los dos primeros. |
| 5 | **Espera de cama en urgencias** | CAISN 01 · más de **12 h**, meta ≤ 35 % | CUMAE 02 · más de **8 h**, meta ≤ 28 % | Ya hay contador decidido. Solo falta guardar la hora en que se asigna cama para tener el porcentaje del mes. |

Junto con ellos, el **movimiento** ya acordado el 29-nov (ingresos, egresos por tipo, traslados, altas voluntarias, por día y por mes): son los numeradores y denominadores de todo lo anterior.

## Grupo B — salen cuando exista el bloque de Quirófano

| # | Indicador | Segundo nivel | Tercer nivel | Por qué |
|---|---|---|---|---|
| 6 | **Suspensión de cirugías electivas** | no existe en CAISN (se recomienda igual) | CUMAE 14 · menos de 5 % | Con la causa capturada, es el que más decisiones permite tomar: material, valoración, tiempo de sala. |
| 7 | **Uso del tiempo de quirófano en días hábiles** | CAISN 09 · ≥ 75 % | CUMAE 15 · ≥ 75 % | Muestra inicio tardío y tiempos muertos. Pide registrar entrada y salida de sala. |
| 8 | **Cirugías por sala al mes** | no existe en CAISN | CUMAE 12 · ≥ 55 | Productividad simple; sale con el anterior. |
| 9 | **Oportunidad quirúrgica (20 días hábiles o menos desde la solicitud)** | CAISN 11 · ≥ 80 % | CUMAE 11 · ≥ 92 % | Mide la espera del paciente de consulta externa. Pide registrar la solicitud desde ese día. |

En tercer nivel se añade sin costo el **uso de quirófano en fin de semana** (CUMAE 13 · ≥ 75 %).

## Grupo C — pide una captura nueva y una decisión

| # | Indicador | Meta | Por qué |
|---|---|---|---|
| 10 | **Infección de sitio quirúrgico en cirugía limpia** (IN_AAS 02) | 1.5–3.5 por 100 cirugías | Es el indicador de calidad más propio de ortopedia. El caso oficial lo confirma epidemiología; Argus llevaría la vigilancia interna del servicio. |

## Propios del servicio (no vienen en el manual; ya previstos)

- Pacientes con **estancia mayor a 7 días** y lista de quiénes son.
- **Días-cama perdidos por alta demorada** (ya se guarda desde cuándo está cada paciente en ese estado).
- **Reingreso en menos de 30 días** (el glosario del manual lo define, pero no trae ficha ni meta).
- **Fractura de cadera operada en menos de 48 h** (el reloj ya existe en configuración).

## Lo que Argus no puede calcular solo: va como calculadora manual

> Actualización: la lista definitiva, reducida al mínimo de datos a mano, está en `clasificacion.md`. La tasa global de infecciones y parte de consulta externa pasan a «mixto» o «automático» con una captura de un toque.

El jefe pidió (origen administrativo §9) que estos **no se dejen fuera**: llevan una calculadora con la fórmula del manual, donde él escribe los datos cuando los consigue, y entran al reporte de la junta directiva marcados como «capturado a mano». El detalle de qué pide cada una está en `mapa-argus.md`, sección «Calculadoras manuales».

| Indicador | Por qué no sale solo | Qué teclea el jefe |
|---|---|---|
| Ocupación del área de urgencias (CAISN 03, CUMAE 01) | Las camillas y los pacientes son de Urgencias | Horas-paciente, número de camillas, días del mes |
| Consulta externa: oportunidad a 20 días hábiles (CAISN 12, CUMAE 03) | Argus no captura consulta ni agendas | Pacientes con cita oportuna, pacientes referidos |
| Consulta externa: consultas por consultorio (CAISN 13) | Igual | Consultas, consultorios, días hábiles |
| Consulta externa: consultas por hora/médico (CAISN 14, CUMAE 05) | Igual | Consultas, horas trabajadas en consulta |
| Consulta externa: subsecuencia (CUMAE 04) | Igual | Consultas subsecuentes, consultas de primera vez |
| Tasa global de infecciones (IN_AAS 01) | El caso lo confirma epidemiología | Número de infecciones (los días estancia los pone Argus) |
| Cifras oficiales del hospital de los indicadores que Argus mide por servicio | Las construye el área de información | El valor oficial, para verlo junto al del servicio |

**Fuera del todo** (no aplican a un servicio de ortopedia ni llevan calculadora, salvo que el jefe lo pida): los de primer nivel, materno-infantil, neonatal, catarata, unidades ambulatorias, educación, investigación y trasplantes. Los de incapacidad temporal (CST 01–03) los construye Prestaciones Económicas con otra población; podrían llevar calculadora si la junta los pide.

## Cómo encaja con el tablero pedido (origen administrativo §7–§9)

Cotejo de esta propuesta contra lo que el jefe pidió en el chat de planeación.

### Las cuatro familias aceptadas

| Familia | Indicadores del manual | Propios del servicio |
|---|---|---|
| 1. Eficiencia quirúrgica | Uso de quirófano (CAISN 09 / CUMAE 15, 13), cirugías por sala (CUMAE 12), suspensión (CUMAE 14), oportunidad quirúrgica (CAISN 11 / CUMAE 11) | Mapa de suspensiones por día y causa, reprogramaciones, cadera en menos de 48 h |
| 2. Flujo de pacientes | Ocupación (CAISN 06 / CUMAE 07), días estancia (CAISN 07 / CUMAE 06), intervalo de sustitución (CUMAE 10), espera en urgencias (CAISN 01 / CUMAE 02) | Movimiento diario y mensual, estancia mayor a 7 días, días perdidos por alta demorada |
| 3. Calidad y seguridad | Mortalidad (CAISN 08 / CUMAE 08), infección de sitio quirúrgico (IN_AAS 02), infecciones totales (IN_AAS 01, calculadora) | Reingreso en menos de 30 días |
| 4. Productividad por médico | **El manual no trae ninguno por médico** (solo consultas por hora/médico, de consulta externa, vía calculadora) | Todo es propio: cirugías por cirujano, suspensiones por cirujano, tiempo quirúrgico por cirujano, egresos y estancia por tratante, «top médico del mes» |

### Lo que faltaba en la primera versión de esta propuesta

1. **Calculadoras manuales** (ya incorporadas arriba).
2. **Productividad por médico y «top médico del mes».** No sale del manual; hay que definirlo con el jefe (pregunta 1 abajo). Los datos nacerán en el bloque de Quirófano (cirujano de cada cirugía, horas de sala) y ya existen para hospitalización (médico tratante).
3. **Censos que pide la autoridad**, exportables en la plantilla oficial de Excel:
   - *Estancia prolongada (más de 7 días):* sale del censo hoy mismo. Ojo: **el manual no define «estancia prolongada» hospitalaria**; solo usa ese término para urgencias (12 y 8 horas). Los 7 días son una regla del censo que pide la autoridad, no un indicador del manual, y deben seguir siendo configurables.
   - *Infecciones nosocomiales:* pide un registro que hoy no existe (ver pregunta 2).
   - *Productividad del servicio* y *procedimientos mensuales:* dependen del bloque de Quirófano; el manual no dice qué columnas llevan.
   - Para los cuatro falta el insumo: **las plantillas oficiales de Excel** y la periodicidad de cada una.
4. **Dos vistas** (ejecutiva para el director, operativa para el jefe), **comparador de periodos** y **alertas fuera de rango:** compatibles con todo lo anterior. La vista ejecutiva debería mostrar por omisión los indicadores del manual con su meta; la operativa, además, los propios y el detalle por médico.
5. **Proyecciones:** quedan apagadas hasta tener de 6 a 12 meses de datos, como estaba advertido.

### Dónde hay roce entre el manual y lo ya hablado

1. **Reloj de cadera.** El 28-nov se decidió que cuenta desde el ingreso a piso. Con la decisión del 1-dic, el reloj de urgencias cuenta desde la llegada a urgencias. Un paciente con fractura de cadera que espera cama dos días en urgencias tendría el reloj de 48 h sin arrancar. Conviene revisar esa regla (pregunta 3).
2. **Suspensiones por defunción.** CUMAE 14 las excluye. Las cinco familias de causas del bloque quirúrgico no traen esa causa por separado; hace falta poder distinguirla para excluirla.
3. **Entrada y salida de quirófano.** Lo decidido para el cierre (inicio precargado con la hora programada, editable, y término) alcanza para el cálculo «de dos tiempos» del manual (inicio y fin, con 30 minutos de preparación y 20 de limpieza añadidos). Si el inicio precargado no se corrige, el uso de quirófano y el «quién se tarda más» salen falsos: conviene que la pantalla lo haga notar.
4. **Estadística por cirujano contra indicador oficial.** El manual mide salas, no personas. El «top médico» es un tablero interno; no debe presentarse en la vista ejecutiva como indicador del manual.
5. **Familias en el modelo de datos.** `indicadores_def.familia` lista las cuatro familias más `manual_imss`. Un indicador del manual también pertenece a una de las cuatro; son dos cosas distintas (familia y origen). Sugerencia para quien construya: separar familia, origen (manual / propio) y forma de cálculo (automático / calculadora).

### Preguntas nuevas para el jefe

Resueltas el 1-dic: el **reloj de cadera** cuenta desde la llegada a urgencias, y el **censo de infecciones nosocomiales** abarca todas las infecciones de los pacientes del servicio (registro con tipo, anotado por el médico tratante). Siguen abiertas la 1, la 4 y la 5.

1. **«Top médico del mes»:** ¿qué lo define? Opciones: más cirugías realizadas, menos suspensiones atribuibles, más egresos, o un tablero con varias columnas sin ganador único (recomendado: varias columnas; un solo número premia operar mucho y rápido).
2. **Censo de infecciones nosocomiales:** ¿incluye solo la infección de herida quirúrgica o todas las infecciones de los pacientes del servicio (urinaria, neumonía, catéter)? De eso depende cómo se hace el registro.
3. **Reloj de cadera:** ¿debe contar desde la llegada a urgencias, igual que la espera de cama?
4. **Plantillas oficiales de Excel** de los cuatro censos y cada cuánto se entregan (insumo pendiente).
5. **Reporte de junta directiva:** ¿tiene un formato fijo que debamos reproducir, o basta la lista de indicadores con valor, meta y semáforo?

## Decisiones tomadas (1-dic-2026)

Las doce preguntas de esta propuesta ya tienen respuesta; el registro oficial es `docs/decisiones/2026-12-01-indicadores.md`.

| # | Tema | Decisión |
|---|---|---|
| 1 | Umbral de la espera en urgencias | Se asigna solo según el tipo de unidad, para el aviso y para el indicador: 12 h en segundo nivel, 8 h en tercero. |
| 2 | Inicio del reloj | Desde la llegada a urgencias (la anota quien ingresa al paciente). Se guarda además cuándo se le asigna cama. |
| 3 | Ocupación | Dos números: carga real y camas propias ocupadas. |
| 4 | Tipo de hospital y metas | El jefe elige el tipo de hospital; de ahí salen nivel, juego de indicadores y metas del manual, que puede ajustar. |
| 5 | Semáforo de tercer nivel | Dos colores: cumple / no cumple. |
| 6 | Corte de mes | Configurable; por omisión, mes de calendario. |
| 7 | Día estadístico | De 0 a 24 horas. |
| 8 | Suspensión | La que se cae el mismo día, con causa. Mover la fecha con anticipación es reprogramación. |
| 9 | Salas y festivos | Los captura el jefe en Configuración (salas por turno). |
| 10 | Concertada / no concertada | Se marca con un toque al solicitar la cirugía. |
| 11 | Infección de sitio quirúrgico | Vigilancia interna; la anota el médico tratante; seguimiento de 30 días, 90 con implante. |
| 12 | Vigencia del manual | El 2019–2024 es el vigente. |

También quedó anotado como pendiente de construir: poder capturar la **hora real del egreso**.

## Puntos finos que siguen abiertos (para cuando se construya cada uno)

1. **Hora de llegada a urgencias desconocida.** Si quien ingresa no la sabe, ¿se deja vacía y el reloj corre desde el ingreso al censo, marcando el dato como aproximado?
2. **Suspendida «el mismo día».** El indicador divide entre las cirugías *programadas*. Con la regla decidida, una cirugía que se mueve la víspera no cuenta como suspendida ni deja de contar como programada para su nueva fecha; conviene mostrar aparte el número de reprogramaciones para que no se pierdan de vista.
3. **Oportunidad quirúrgica con reprogramación.** El manual suma los días de la reprogramación a la espera: se mide de la solicitud a la cirugía **realizada**, sin importar cuántas veces cambió de fecha.
4. **Infección detectada después del egreso.** El médico tratante necesita poder anotarla sobre una cirugía de un paciente que ya no está en el censo (consulta externa o reingreso).
5. **Qué mes se atribuye la infección:** el de la cirugía (recomendado: así la tasa de cada mes compara infecciones contra las cirugías de ese mismo mes, y queda firme al cerrar el seguimiento).
