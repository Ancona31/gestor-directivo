# Clasificación: qué se calcula solo, qué es mixto y qué es manual

**Regla del jefe (1-dic-2026):** todo indicador que pueda calcularse con lo que ya está en Argus se calcula **solo**, sin captura a mano. La calculadora manual es únicamente para lo que la app no puede saber. Objetivo: el menor número posible de datos tecleados.

Tres grupos:

1. **Automático** — todos sus datos nacen en Argus, hoy o con un bloque ya previsto.
2. **Mixto** — una parte sale sola; el jefe mete solo el dato externo que falta.
3. **Manual** — ningún dato nace en el servicio; calculadora con la fórmula del manual.

Dos aclaraciones que valen para todo:

- **Configuración no es captura manual.** Lo que el jefe define una vez y cambia rara vez (tipo de hospital, camas censables, salas por turno, días festivos, corte de mes) no cuenta como «dato a mano» del indicador.
- Lo «automático» es siempre la **versión del servicio**. Si el jefe quiere poner al lado la cifra oficial del hospital, esa se anota a mano y es opcional; nunca se lee de un sistema del Instituto.

## Grupo 1 — Automático

| Indicador | Desde cuándo | De dónde sale | Configuración que usa |
|---|---|---|---|
| **Promedio de días estancia** — CAISN 07 / CUMAE 06 | Hoy | Ingreso y egreso de cada estancia | — |
| **Mortalidad hospitalaria** — CAISN 08 / CUMAE 08 | Hoy | Tipo de egreso | — |
| **Ocupación hospitalaria** — CAISN 06 / CUMAE 07 (dos números: carga real y camas propias) | Carga real: hoy. Camas propias con exactitud: cuando se guarde la foto diaria del censo | Estancias y catálogo de camas | Camas censables |
| **Intervalo de sustitución** — CUMAE 10 | Hoy | Se deriva de ocupación y egresos | Camas censables |
| **Espera de cama en urgencias, adultos** — CAISN 01 / CUMAE 02 | Con «urgencias sin cama» (ya decidido) | Hora de llegada a urgencias y hora de asignación de cama | Tipo de unidad (12 u 8 h) |
| **Espera de cama en urgencias, pediátricos** — CAISN 02 | Igual; sale del mismo dato | Lo mismo, separando por edad (0 a 16 años) | Tipo de unidad |
| **Uso del tiempo de quirófano** — CAISN 09 / CUMAE 15 y fin de semana CUMAE 13 | Bloque de Quirófano | Inicio y término de cada cirugía al cierre | Salas por turno, festivos |
| **Cirugías por sala** — CUMAE 12 | Bloque de Quirófano | Cirugías cerradas como realizadas | Salas por turno |
| **Oportunidad quirúrgica a 20 días hábiles** — CAISN 11 / CUMAE 11 | Bloque de Quirófano | Fecha de solicitud, fecha de realización, marca concertada / no concertada (un toque al solicitar, ya decidido) | Festivos |
| **Suspensión de cirugías electivas** — CUMAE 14 | Bloque de Quirófano | Programaciones y suspensiones con causa al cierre | — |
| **Infección de sitio quirúrgico en cirugía limpia** — IN_AAS 02 | Bloque de Quirófano + registro de infección (ya decidido: lo anota el médico tratante) | Numerador: infecciones anotadas. Denominador: cirugías marcadas como limpias o limpias con implante | — |

Capturas de un toque que estos indicadores **dan por hechas** (todas dentro de embudos que ya existen o ya están previstos):

| Dato | En qué embudo | Estado |
|---|---|---|
| Hora de llegada a urgencias | Ingreso | Decidido 1-dic |
| Hora de asignación de cama | Se guarda sola al asignar cama | Decidido 1-dic |
| Hora real del egreso | Egreso | Anotado como pendiente de construir |
| Concertada / no concertada | Solicitud de cirugía | Decidido 1-dic |
| Inicio y término de la cirugía | Cierre de cirugía | Decidido 28-nov |
| Causa de suspensión | Cierre de cirugía | Aceptado en el chat de planeación |
| **Tipo de herida (limpia / limpia con implante / otra)** | Cierre de cirugía | **Propuesta nueva.** Puede venir precargado: si la cirugía lleva material de osteosíntesis o prótesis, «limpia con implante»; el médico solo corrige si fue contaminada o infectada. |
| Infección de sitio quirúrgico | Ficha del paciente o de la cirugía | Decidido 1-dic (médico tratante) |

## Grupo 2 — Mixto

| Indicador | Lo que sale solo | Lo único que mete el jefe | Cada cuánto | Captura mínima que lo volvería automático |
|---|---|---|---|---|
| **Infecciones por 1,000 días estancia** — IN_AAS 01 | Días estancia del mes | Número de infecciones asociadas a la atención confirmadas en pacientes del servicio | Mensual | **Sí hay:** que el registro de infección del médico tratante admita el **tipo** (herida quirúrgica, urinaria, neumonía, catéter, otra). Es el mismo toque ya decidido para la herida, con una opción más. Con eso sale solo, y además sale el **censo de infecciones nosocomiales** que pide la autoridad. Queda como vigilancia interna; la cifra confirmada por epidemiología se podría anotar aparte. |
| **Consultas diarias por consultorio** — CAISN 13 | Días hábiles del periodo (con los festivos de Configuración) | Consultas otorgadas en el mes y número de consultorios (este último, una vez) | Mensual | Ver «conteo diario de consulta» abajo. |
| **Consultas por hora/médico** — CAISN 14 / CUMAE 05 | Una estimación de las horas de consulta: días de consulta asignados a cada médico menos sus ausencias (la plantilla semanal y los ausentismos ya existen en Argus) | Consultas otorgadas en el mes | Mensual | Ver «conteo diario de consulta» abajo. |

**Conteo diario de consulta (propuesta opcional).** Los indicadores de consulta externa piden, en el fondo, dos números por médico y por día de consulta: cuántas consultas dio y cuántas fueron de primera vez. Si el médico los anota al terminar su consulta (dos números, una vez al día, en su pantalla de «hoy»), CAISN 13, CAISN 14, CUMAE 04 y CUMAE 05 pasan a **automáticos**, y de paso alimentan la productividad por médico. Costo: es un embudo nuevo, no un toque dentro de uno existente, y depende de que cada médico lo llene. Si el jefe prefiere no cargar a los médicos, quedan como están: un par de números al mes tecleados por él.

## Grupo 3 — Manual

| Indicador | Qué teclea el jefe | Cada cuánto | ¿Hay captura mínima que lo evite? |
|---|---|---|---|
| **Ocupación de observación de urgencias** — CAISN 03 (adultos), CAISN 04 (pediátrica), CUMAE 01 | Horas-paciente del área en el mes; número de camillas (una vez por semestre). Los días del mes y la multiplicación los pone Argus | Mensual | **No.** Los pacientes y las camillas son de todos los servicios. Lo que Argus sí da solo, como dato de apoyo, son las horas que los pacientes de ortopedia pasaron en urgencias. |
| **Oportunidad de la consulta de especialidad a 20 días hábiles** — CAISN 12 / CUMAE 03 | Pacientes con cita oportuna y pacientes referidos | Mensual | **No.** Habría que capturar cada referencia y su cita, y eso es la agenda de consulta externa, que Argus no lleva. |
| **Índice de subsecuencia** — CUMAE 04 | Consultas subsecuentes y de primera vez | Mensual | Solo con el conteo diario de consulta (arriba). |
| **Cifras oficiales del hospital** de cualquier indicador del grupo 1 | El valor que entregue el área de información | Cuando lo tenga | No aplica: es opcional y sirve solo para comparar. |

## El resto del manual, en una línea

| Indicadores | Grupo | Motivo |
|---|---|---|
| CAISN 05 (consultas de urgencia por 1,000 derechohabientes) | Manual, solo si se pide | Se mide por delegación; pide población adscrita |
| CAISN 10 (catarata), CAISN 15–19 y 26 (unidades ambulatorias), CAISN 23–25 (materna, perinatal, neonatal), CUMAE 09 (neonatos) | No aplica | Otros servicios |
| CAISN 20–22 (Medicina Física y Rehabilitación) | Manual, solo si se pide | Datos de otro servicio |
| IN_AAS 03 (neumonía por ventilador), 04 (catéter central), 05 (sonda vesical) | Manual, solo si se pide | Piden días-ventilador, días-catéter y días-sonda, que nadie captura en Argus |
| IN_AAS 06 (cuidados intensivos) | No aplica | Otro servicio |
| CST 02 y 03 (promedio de días de incapacidad por caso) | Posible automático en versión del servicio, por confirmar | Argus ya guarda las incapacidades de sus pacientes con fecha de inicio y cierre; falta redactar la ficha para ver si la fórmula oficial admite una versión de servicio |
| CST 01 (días de incapacidad por trabajador) | Manual, solo si se pide | Pide el total de trabajadores de las empresas afiliadas |
| Capítulo V (diabetes, hipertensión, cáncer, materna, neonatal, obesidad), CAISPN, CVE, CES, CIS, CDTOTC, IMSS-BIENESTAR | No aplica | Primer nivel, población, educación, investigación, trasplantes |

## Cuenta final

Si se aceptan las dos propuestas de un toque (tipo de herida al cierre y tipo de infección en el registro del tratante):

- **Automáticos:** 11 renglones, que cubren 20 claves del manual (CAISN 01, 02, 06, 07, 08, 09, 11; CUMAE 02, 06, 07, 08, 10, 11, 12, 13, 14, 15; IN_AAS 01, 02) y todos los propios del servicio.
- **A mano cada mes, como máximo cuatro datos:** consultas otorgadas, consultas de primera vez, pacientes con cita oportuna / referidos, y horas-paciente de urgencias. Los dos primeros desaparecen si se adopta el conteo diario de consulta.
- **Una vez (configuración):** tipo de hospital, camas censables, salas por turno, festivos, corte de mes, número de consultorios y de camillas de urgencias.

## Preguntas para el jefe

1. **Tipo de herida al cierre de la cirugía**, precargado como «limpia con implante» cuando lleva material: ¿de acuerdo?
2. **Registro de infección con tipo** (no solo herida quirúrgica), para que salgan solos la tasa global y el censo de infecciones nosocomiales: ¿de acuerdo?
3. **Conteo diario de consulta** por médico (dos números al terminar la consulta): ¿lo quiere, o prefiere teclear usted el total del mes?
