# Indicadores — base de conocimiento

Resumen propio (no copia) del **Manual Metodológico de Indicadores Médicos 2019-2024** del IMSS (Dirección de Prestaciones Médicas; 548 páginas en PDF, fechado en septiembre de 2020). El PDF **no está en el repositorio** ni debe subirse: lo conserva el Dr. Ancona.

> **Frontera:** Argus calcula sus indicadores solo con lo que se captura en Argus. No se conecta, no lee ni envía nada a SIMO, IFU, DataMart, INDOQ, PHEDS ni a ningún sistema del IMSS. Las cifras de Argus son un **tablero interno del servicio**; la cifra oficial la construyen las áreas de información del Instituto y puede diferir.

## Cómo usar esta base

| Archivo | Para qué |
|---|---|
| `README.md` (este) | Cómo está hecho el manual e índice de todos los indicadores. |
| `fichas/<CLAVE>.md` | Una ficha por indicador prioritario: fórmula, fuente, meta, semáforo, página y dudas. |
| `mapa-argus.md` | Qué dato de Argus sirve para cada indicador, qué falta, y qué va como calculadora manual porque no nace en el servicio. |
| `clasificacion.md` | Cada indicador en uno de tres grupos: se calcula solo, mixto (un dato a mano) o manual, y qué captura de un toque lo volvería automático. |
| `auditoria-piso-urgencias.md` | Auditoría de lo construido (urgencias sin cama, ocupación, egreso, tipo de hospital) contra el manual, con archivo y línea. |
| `especificacion-grupo-a.md` | Especificación para construir los indicadores que salen del censo y de urgencias: consultas, periodos, metas, semáforo, tablero, casos límite y pruebas. |
| `auditoria-modelo-quirurgico.md` | Auditoría del borrador del bloque quirúrgico contra las fichas de quirófano e infecciones. |
| `especificacion-grupo-b.md` | Especificación de los indicadores quirúrgicos y de infecciones (pendiente de que exista la base). |
| `propuesta-primera-tanda.md` | Qué construir primero, cotejo contra lo pedido en el chat de planeación (`docs/especificacion/origen/administrativo.md` §7–§9) y decisiones del jefe. |

Las páginas citadas son las **del manual impreso** (número al pie). En el PDF, página del PDF = página del manual + 30.

Los umbrales y metas de las fichas son los del manual; en Argus deben vivir como **metas configurables por servicio**, no como números fijos en el código (el manual venció en 2024 y las metas cambian por tipo de hospital).

## Cómo está organizado el manual

| Capítulo | Contenido | Pág. |
|---|---|---|
| I–IV | Introducción, antecedentes, marco normativo, consideraciones generales | 1–36 |
| V | Procesos de salud-enfermedad (diabetes, hipertensión, cáncer de mama y cervicouterino, materna, neonatal, obesidad): 60 indicadores, casi todos de primer nivel | 37–205 |
| VI | **Indicadores de desempeño por coordinación normativa**: CAISPN, **CAISN**, CVE, CES, CIS, **CUMAE**, CDTOTC | 207–419 |
| VII | Programa IMSS-BIENESTAR (IB 01–17) | 421–454 |
| VIII | Transversales: **infecciones asociadas a la atención (IN_AAS)** y Salud en el Trabajo (CST) | 455–488 |
| IX–X | Glosario y anexo (periodicidad y ponderación por trimestre) | 489–518 |

Siglas confirmadas en el manual:

- **CAISN** — Coordinación de Atención Integral en el Segundo Nivel (lo que de palabra se oye «Kaizen»). 26 indicadores.
- **CUMAE** — Coordinación de Unidades Médicas de Alta Especialidad («Kumae»). 15 indicadores; sus metas van en las tablas CUMAE 1–4 (pág. 373–376) **por tipo de hospital**.

Cada ficha del manual trae: objetivo, fórmula, fuentes oficiales, interpretación, valor de referencia o meta, unidad, ponderación en la evaluación, periodicidad, rangos de desempeño (esperado / medio / bajo = verde / amarillo / rojo), observaciones (inclusiones y exclusiones), quién lo construye, dimensión y tipo.

Diferencias de forma entre coordinaciones:

- **CAISN** da tres rangos (esperado, medio, bajo).
- **CUMAE** da solo un «valor de referencia» por hospital, sin rango medio. El manual aclara que valor de referencia no es sinónimo de meta. Para el semáforo de tercer nivel habrá que decidir el amarillo.
- Casi todos se miden **por unidad médica y por delegación**, no por servicio. Llevarlos a un servicio de ortopedia es una adaptación de Argus (ver `mapa-argus.md`).

## Índice — CAISN (segundo nivel), pág. 237–299

| Clave | Nombre | Meta | Ficha |
|---|---|---|---|
| CAISN 01 | % de pacientes con estancia prolongada (más de 12 h) en Observación Adultos de Urgencias | ≤ 35 % | [ficha](fichas/CAISN-01.md) |
| CAISN 02 | Igual que el 01, Observación Pediátrica (0–16 años) | ≤ 35 % | misma ficha que el 01, separando por edad; sale solo |
| CAISN 03 | % de ocupación de Observación Adultos de Urgencias | ≤ 85 % | [ficha](fichas/CAISN-03.md) |
| CAISN 04 | % de ocupación de Observación Pediátrica de Urgencias | ≤ 85 % | pendiente |
| CAISN 05 | Consultas de urgencia por 1,000 derechohabientes (solo por delegación) | 200–249.9 al año | pendiente |
| CAISN 06 | % de ocupación hospitalaria | 80–90 % | [ficha](fichas/CAISN-06.md) |
| CAISN 07 | Promedio de días estancia por división médica y tipo de unidad | tabla por hospital | [ficha](fichas/CAISN-07.md) |
| CAISN 08 | Tasa de mortalidad hospitalaria | ≤ 4.8 % | [ficha](fichas/CAISN-08.md) |
| CAISN 09 | % de ocupación de las salas quirúrgicas | ≥ 75 % | [ficha](fichas/CAISN-09.md) |
| CAISN 10 | Tasa de cirugía de catarata con lente intraocular | ≥ 3,000 por millón | no aplica |
| CAISN 11 | Oportunidad quirúrgica en cirugía electiva (20 días hábiles o menos desde la solicitud) | ≥ 80 % | [ficha](fichas/CAISN-11.md) |
| CAISN 12 | Oportunidad en la programación de la consulta de especialidades (20 días hábiles) | ≥ 95 % | fuera de Argus por decisión del 1 dic |
| CAISN 13 | Promedio de consultas diarias por consultorio de especialidad | ≥ 28 | fuera de Argus por decisión del 1 dic |
| CAISN 14 | Promedio de consultas de especialidad por hora/médico | 2.5–4.0 | fuera de Argus por decisión del 1 dic |
| CAISN 15–19, 26 | Utilización de áreas en Unidades Médicas de Atención Ambulatoria (quirúrgicas, endoscopia, quimioterapia, hemodiálisis, inhaloterapia) | — | no aplica |
| CAISN 20–22 | Medicina Física y Rehabilitación en los tres niveles (subsecuencia, consultas por hora, sesiones por terapista) | — | pendiente |
| CAISN 23–25 | Muerte materna, mortalidad perinatal y neonatal | — | no aplica |

## Índice — CUMAE (tercer nivel), pág. 367–409

Las metas de la columna son las de los **hospitales de Traumatología y Ortopedia** (tablas CUMAE 1–4); otros tipos de hospital tienen otras.

| Clave | Nombre | Meta (Traumatología) | Ficha |
|---|---|---|---|
| CUMAE 01 | % de ocupación del área de observación de Admisión Continua o Urgencias | < 80 % | [ficha](fichas/CUMAE-01.md) |
| CUMAE 02 | % de pacientes con estancia prolongada (más de 8 h) en el área de observación | ≤ 28 % | [ficha](fichas/CUMAE-02.md) |
| CUMAE 03 | % de pacientes con consulta de especialidad programada a 20 días hábiles o menos | ≥ 95 % | fuera de Argus por decisión del 1 dic |
| CUMAE 04 | Índice de subsecuencia en consulta de especialidad | 1–3 | fuera de Argus por decisión del 1 dic |
| CUMAE 05 | Promedio de consultas de especialidad por hora/médico | 2–4 | fuera de Argus por decisión del 1 dic |
| CUMAE 06 | Promedio de días estancia | ≤ 7 | [ficha](fichas/CUMAE-06.md) |
| CUMAE 07 | % de ocupación hospitalaria | 85–95 % | [ficha](fichas/CUMAE-07.md) |
| CUMAE 08 | Tasa de mortalidad hospitalaria | ≤ 2 % | [ficha](fichas/CUMAE-08.md) |
| CUMAE 09 | Tasa de letalidad en neonatos | — | no aplica |
| CUMAE 10 | Intervalo de sustitución de camas | < 0.5 día | [ficha](fichas/CUMAE-10.md) |
| CUMAE 11 | % de pacientes con cirugía electiva no concertada a 20 días hábiles o menos | ≥ 92 % | [ficha](fichas/CUMAE-11.md) |
| CUMAE 12 | Promedio de cirugías por sala | ≥ 55 al mes | [ficha](fichas/CUMAE-12.md) |
| CUMAE 13 | % de utilización de salas de cirugía efectiva en fin de semana | ≥ 75 % | [ficha](fichas/CUMAE-13.md) |
| CUMAE 14 | % de suspensión de cirugías electivas programadas | < 5 % | [ficha](fichas/CUMAE-14.md) |
| CUMAE 15 | % de utilización de salas de cirugía efectiva en días hábiles | ≥ 75 % | [ficha](fichas/CUMAE-15.md) |

## Índice — Transversales (segundo y tercer nivel), pág. 455–488

| Clave | Nombre | Meta | Ficha |
|---|---|---|---|
| IN_AAS 01 | Infecciones asociadas a la atención por 1,000 días estancia | 7–12 (HGR/HGZ); 3.85–8.26 (UMAE Traumatología) | [ficha](fichas/IN_AAS-01.md) |
| IN_AAS 02 | Infección de sitio quirúrgico en cirugías limpias (por 100) | 1.5–3.5 | [ficha](fichas/IN_AAS-02.md) |
| IN_AAS 03 | Neumonía asociada a ventilador por 1,000 días ventilador | por hospital | no nace en ortopedia; pendiente |
| IN_AAS 04 | Infección del torrente sanguíneo por catéter central por 1,000 días catéter | — | pendiente |
| IN_AAS 05 | Infección urinaria por sonda vesical por 1,000 días sonda | — | pendiente |
| IN_AAS 06 | Infecciones en Cuidados Intensivos por 1,000 días estancia | — | no aplica |
| CST 01–03 | Promedio de días de incapacidad temporal (enfermedad general por trabajador; riesgo de trabajo por caso; enfermedad general por caso) | — | pendiente; los construye Prestaciones Económicas, no el servicio |

## Índice — el resto del manual (una línea; fichas después si hicieran falta)

Ninguno nace en un servicio de ortopedia de hospital.

- **Capítulo V, procesos (pág. 37–205):** DM 01–10 (diabetes), EH 01–08 (hipertensión), CA_MAma 01–09 (cáncer de mama), CA_CU 01–09 (cáncer cervicouterino), Materna 01–12, Neonatal 01–07, S_Ob 01–05 (sobrepeso y obesidad). Cobertura, incidencia, control, oportunidad y mortalidad; primer nivel y población.
- **CAISPN 01–14 (pág. 211–236):** primer nivel — chequeo PrevenIMSS, vacunación, planificación familiar, referencia a segundo nivel, consultas de medicina familiar por hora, tamiz neonatal, lactancia, estomatología.
- **CVE 01–03 (pág. 301–311):** notificación epidemiológica, mortalidad infantil, egresos por complicaciones de hipertensión.
- **CES 01–09 (pág. 313–332):** educación — posgrados de calidad, satisfacción de alumnos, **eficiencia terminal de residencias médicas (CES 03)**, formación, publicaciones, capacitación y educación continua.
- **CIS 01–13 (pág. 333–366):** investigación — publicaciones, investigadores, protocolos, financiamiento, patentes, tesis publicadas.
- **CDTOTC 01–03 (pág. 411–419):** trasplante renal y corneal exitoso a un año, tasa de donación.
- **IB 01–17 (pág. 421–454):** IMSS-BIENESTAR; espejo de varios anteriores para hospitales rurales (ocupación IB 15, días estancia IB 16, mortalidad IB 17).

## Términos del glosario que mandan en los cálculos (pág. 489–508)

- **Día-cama:** un día (de 0:00 a 23:59) en que una cama está disponible para hospitalizar.
- **Día-paciente:** periodo de 24 horas en que una cama está ocupada, por el mismo o por distintos pacientes.
- **Días estancia:** suma de los días que estuvieron internados los pacientes **egresados** en el periodo, entre los egresos del periodo.
- **Cirugía electiva concertada:** no urgente, cumple criterios prequirúrgicos y se agenda de acuerdo con el paciente (por lo general de consulta externa).
- **Cirugía no concertada programada:** no se agenda con antelación pero se programa lo antes posible; incluye al **paciente hospitalizado** que requiere cirugía no urgente pero prioritaria. Casi toda la cirugía de trauma de piso cae aquí.
- **Cirugía electiva suspendida:** la que, por motivo médico o no médico, no se realiza.
- **Cirugía ambulatoria:** se hace en sala, solo requiere cama no censable y egresa en menos de 24 horas.
- **Sala de cirugía efectiva:** sala con equipo quirúrgico completo (cirujano, anestesiólogo, instrumentista y circulante) en turno diurno.
- **Reingreso hospitalario:** nueva hospitalización en menos de 30 días del ingreso índice, con diagnóstico relacionado. Está en el glosario, pero **no tiene ficha de indicador** en este manual.
- **Evento adverso / evento centinela:** definidos en el glosario, también sin ficha.

## Dudas generales del manual

1. **Vigencia:** cubre 2019–2024; el Dr. Ancona confirmó el 1-dic-2026 que es el vigente.
2. **Mes estadístico:** varias fichas dicen que los «días calendario» los fija cada año la División de Información en Salud. Es decir, el mes oficial puede no coincidir con el mes de calendario. Argus debe decidir qué corte usa.
3. **Días hábiles:** el manual excluye sábados, domingos y festivos, pero no lista los festivos (remite al «Registro del Día Típico»).
4. El texto de CUMAE se rotula «V.» en los encabezados aunque en el índice es el capítulo VI; no afecta.
