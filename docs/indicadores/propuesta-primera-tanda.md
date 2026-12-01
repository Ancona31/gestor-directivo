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

## Lo que se deja fuera, y por qué

- **Ocupación del área de urgencias** (CAISN 03, CUMAE 01): las camillas son de Urgencias, no del servicio.
- **Consulta externa** (CAISN 12–14, CUMAE 03–05): Argus no captura consulta.
- **Tasa global de infecciones** (IN_AAS 01) y las de dispositivos (03–05): las dictamina epidemiología.
- **Incapacidades** (CST 01–03): las construye Prestaciones Económicas con otra población.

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
