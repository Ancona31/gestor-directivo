# Mapa: indicadores del manual contra los datos de Argus

Revisado contra las migraciones `0001`–`0179` (rama `foundation`, 1-dic-2026). Lo que aquí se llama «falta» es dato que hoy no se guarda; no es una orden de construir.

**Regla de fondo.** El manual mide **hospitales**; Argus mide **un servicio**. Todo indicador de Argus es una *versión de servicio*: misma fórmula, con los pacientes, camas y salas del servicio. No sustituye ni reproduce la cifra oficial, y Argus nunca la lee de los sistemas del Instituto.

## Lo que ya existe y sirve a varios indicadores

| Dato | Dónde está | Observación |
|---|---|---|
| Ingreso con fecha y hora | `estancias.ingreso_en` | Se puede mandar una hora pasada al ingresar. |
| Egreso con fecha y hora | `estancias.egreso_en` | Lo pone el servidor al momento de capturar; no admite hora pasada. Si el egreso se captura tarde, la estancia sale más larga de lo real. |
| Tipo de egreso | `estancias.egreso_tipo`: alta, defunción, traslado, alta voluntaria, registro inválido | «Registro inválido» (ingresos anulados o por error) debe **excluirse** de todo indicador. No hay «alta por mejoría» como tal. |
| Vía de ingreso | `estancias.via_ingreso`: urgencias, consulta externa, otro servicio, posquirúrgico | |
| Cama o falta de cama | `estancias.cama` (vacío = sin cama), `estancias.cama_ajena` (cama prestada por otro servicio) | Solo el valor **actual**; no hay historial de camas. |
| Camas censables del servicio | catálogo `camas` (activas) o, si no hay catálogo, `configuracion_servicio.camas_censables` | Tampoco tiene historia: no se sabe cuántas camas había el mes pasado si cambió. |
| Ocupación al momento | función `app.ocupacion_servicio`: a cargo, en cama ajena, en espera de cama, camas censables, porcentaje | Es foto del instante; no guarda la serie diaria. |
| Estados con fechas | `estancia_estados` (prealta, listo para alta, alta demorada…) | Sirve para días perdidos por alta demorada. |
| Diagnóstico de ingreso, edad, sexo, tratante | `estancias.diagnostico_cie10`, `edad_al_ingreso`, `pacientes.sexo`, `estancias.medico_tratante_id` | No hay diagnóstico de egreso. |
| Reingreso | `estancias.reingreso_de_id`, `reingreso_dias` | Se llena con cualquier egreso previo del mismo paciente en el servicio, sin ventana de 30 días ni relación de diagnóstico. |
| Cirugía (forma) | `cirugias`: `solicitada_en`, `origen` (piso, externa, urgencia), `estado`, `veces_suspendida`, `entrada_quirofano`, `salida_quirofano`, `modalidad`, procedimiento | **La tabla existe pero nada la llena todavía**: ninguna función ni pantalla crea cirugías ni registra sus horas. Es del bloque de Quirófano, aún sin construir. |
| Fecha de cirugía de un internado | `cirugia_preparacion.fecha_cirugia` | Única «fecha programada» que hay hoy. |
| Tipo de unidad | `unidades.nivel_atencion` (1–3) | Sirve para elegir CAISN o CUMAE. Falta el **tipo de hospital** (HGZ, HGR, HGS, UMAE de Traumatología…), del que dependen las metas. |

**No existe todavía:** historial de camas ni hora de asignación de cama, foto diaria del censo, tabla de programaciones de cirugía, suspensiones con causa, catálogo de quirófanos y sus turnos, registro de complicaciones o infecciones, clasificación de la herida, calendario de días festivos, diagnóstico de egreso, tablas de indicadores y metas.

## Indicador por indicador

### Espera en urgencias — CAISN 01 (más de 12 h) / CUMAE 02 (más de 8 h)
- **Hoy:** un paciente a cargo sin cama es una estancia con `cama` vacía; el reloj posible es `ingreso_en`. La función de ocupación ya cuenta los que esperan. El contador con aviso (decisión del 1-dic) **aún no está en las migraciones**.
- **Falta:** (1) guardar **la hora en que se le asigna cama** (o egresa sin haberla tenido): hoy solo queda en la bitácora de auditoría, que no está hecha para calcular; (2) si se quiere acercar al indicador oficial, la **hora de llegada a urgencias**, que es anterior al ingreso al censo de ortopedia; (3) el umbral según el tipo de unidad.
- **A nivel de servicio:** sí, como «% de pacientes de ortopedia que esperaron cama más de N horas», contando a cada paciente el mes en que **salió** de la espera (así lo hace el manual: por egresados del área).
- **No se puede:** el indicador oficial completo (todos los pacientes de observación, de todos los servicios).

### Ocupación de observación de urgencias — CAISN 03 / CUMAE 01
- **No nace en el servicio.** Las camillas son de Urgencias. Argus puede, como dato de apoyo, sumar las horas-paciente de ortopedia en urgencias; no un porcentaje de ocupación.
- **Va como calculadora manual.**

### Ocupación hospitalaria — CAISN 06 / CUMAE 07
- **Hoy:** ingresos y egresos con hora, camas censables, cama propia / ajena / sin cama **del momento**.
- **Cálculo posible:** días-paciente del servicio reconstruidos con `ingreso_en` y `egreso_en` (un día por cada medianoche que el paciente pasó a cargo) ÷ camas censables × días del periodo.
- **Falta:** historial de cama para separar con exactitud los días en cama propia, en cama prestada y sin cama (hoy solo se sabe dónde está ahora), e historia del número de camas censables. Una **foto diaria** a la hora de corte resolvería las dos cosas y evita recalcular el pasado.
- **A nivel de servicio:** sí. Conviene mostrar dos cifras: **carga real** (todos los pacientes a cargo ÷ camas del servicio; es la que da 180–200 %) y **ocupación de camas propias** (lo más parecido a la oficial).

### Promedio de días estancia — CAISN 07 / CUMAE 06
- **Hoy:** todo lo necesario (`ingreso_en`, `egreso_en`, `egreso_tipo`).
- **Decisiones de cálculo:** usar los días de **los egresados del mes** (definición del glosario; no depende de fotos diarias); estancia = fecha de egreso − fecha de ingreso, con mínimo de 1 día; excluir registros inválidos. El paso temporal a cargo de otro servicio (`cambios_de_servicio`) no es egreso.
- **A nivel de servicio:** sí, sin captura nueva. Puede desglosarse por diagnóstico, tratante y vía de ingreso.
- **Meta:** la oficial es de la División de Cirugía; para ortopedia sirven de referencia 7 días (UMAE de Traumatología) y 8.5 (Villa Coapa).

### Mortalidad hospitalaria — CAISN 08 / CUMAE 08
- **Hoy:** `egreso_tipo = defunción` ÷ egresos válidos. Sin captura nueva.
- **A nivel de servicio:** sí; mostrar número absoluto junto al porcentaje.

### Intervalo de sustitución — CUMAE 10
- **Hoy:** se deriva de ocupación y egresos. Sin captura nueva.
- **Cuidado:** con sobreocupación sale negativo; mostrar «sin cama libre» en vez de un número negativo.

### Ocupación y utilización de salas — CAISN 09 / CUMAE 15 / CUMAE 13
- **Hoy:** las columnas `entrada_quirofano` y `salida_quirofano` existen, pero no se llenan. La configuración trae horarios de turno de quirófano.
- **Falta (bloque de Quirófano):** registrar entrada y salida de sala (o inicio y fin) de cada cirugía, en qué sala fue, **cuántas salas-turno tiene asignadas ortopedia cada día**, y el calendario de festivos.
- **A nivel de servicio:** sí, con denominador = salas-turno asignadas al servicio × 6 horas. Es más justo que el oficial, que divide entre todas las salas del hospital.
- **No se puede:** la ocupación de todas las salas del hospital.

### Promedio de cirugías por sala — CUMAE 12
- **Falta:** lo mismo (cirugías realizadas cerradas y salas asignadas). Sale junto con el anterior.

### Oportunidad quirúrgica a 20 días hábiles — CAISN 11 / CUMAE 11
- **Hoy:** `cirugias.solicitada_en` y `origen` (permite excluir urgencias). Para internados, el pendiente «programar cirugía» guarda cuándo nació.
- **Falta:** que las solicitudes y las cirugías realizadas de verdad se registren (incluidas las de **consulta externa**, que son las que esperan); la fecha de realización; calendario de festivos; y, para CUMAE 11, marcar si es **concertada o no concertada**.
- **A nivel de servicio:** sí, y es natural: la solicitud la hace el servicio.

### Suspensión de cirugías electivas — CUMAE 14
- **Hoy:** solo un contador `veces_suspendida` que nadie incrementa.
- **Falta:** cada programación con su fecha y su desenlace (realizada, suspendida, movida), la **causa** de suspensión y la regla de cuándo un cambio de fecha cuenta como suspensión. El modelo de datos ya lo tiene diseñado (`cirugia_programaciones`, `suspensiones`), sin construir.
- **A nivel de servicio:** sí; excluir urgencias y suspensiones por defunción.

### Infecciones — IN_AAS 01 / IN_AAS 02
- **Hoy:** nada. No hay registro de complicaciones ni de clasificación de la herida.
- **No nace en el servicio:** el caso oficial lo confirma epidemiología del hospital. 
- **Lo que sí podría hacer Argus:** un registro propio de «sospecha o diagnóstico de infección de sitio quirúrgico» ligado a la cirugía (fecha de detección, superficial / profunda, con o sin implante) y marcar al cerrar la cirugía si fue limpia con implante. Daría una tasa del servicio para vigilancia interna. Requiere también poder registrar infecciones detectadas **después del egreso** (consulta externa o reingreso).
- IN_AAS 01 (todas las infecciones por 1,000 días estancia): el numerador oficial es de epidemiología; va como **calculadora manual**, con el denominador (días estancia del servicio) ya puesto por Argus.
- El jefe pidió además un **censo de infecciones nosocomiales** exportable (origen administrativo §7). Para que ese censo salga de Argus, el registro propio no debería limitarse a la herida quirúrgica: conviene que admita el **tipo de infección** (sitio quirúrgico, urinaria, neumonía, catéter, otra). Pregunta abierta en la propuesta.

### Indicadores de consulta externa — CAISN 12–14, CUMAE 03–05
- **No se pueden calcular solos:** Argus no captura consulta de especialidad, agendas ni horas-médico de consulta.
- **Van como calculadora manual** (ver la sección «Calculadoras manuales»).

## Calculadoras manuales

> La clasificación vigente de cada indicador (automático, mixto o manual) y las capturas de un toque que reducen lo manual están en `clasificacion.md`. La regla del jefe: lo que Argus puede calcular, lo calcula solo; la calculadora es solo para lo que la app no puede saber.

Pedido del jefe (origen administrativo §9): los indicadores que no se pueden sacar con datos de Argus **no se dejan fuera**; llevan una calculadora con la fórmula del manual, donde él escribe los datos cuando los consigue, para armar el reporte de la junta directiva.

Cómo deben comportarse (propuesta del auditor):

- La fórmula y la meta son las de la ficha; **no se inventan**. El jefe solo escribe numerador y denominador (o sus componentes) y el periodo; Argus divide, pone el semáforo y guarda.
- Cada valor queda marcado como **«capturado a mano»**, con quién, cuándo y una nota de dónde salió el dato. En el tablero y en el reporte se distingue de lo calculado por Argus.
- Los datos los **teclea el jefe**: Argus no los lee de ningún sistema del Instituto ni acepta archivos para extraerlos de ahí.
- Acumulado: suma de numeradores ÷ suma de denominadores de los meses capturados.
- También sirven para anotar la **cifra oficial del hospital** de un indicador que Argus sí calcula por servicio (por ejemplo, la ocupación oficial junto a la del servicio), sin mezclarlas.
- El modelo de datos ya lo prevé: `indicadores_def.tipo = calculadora` e `indicadores_capturas` (numerador, denominador, periodo, nota de fuente).

### Qué pide cada calculadora

| Indicador | Dato 1 (numerador) | Dato 2 (denominador) | Operación | Meta 2.º nivel | Meta 3.er nivel (Traumatología) |
|---|---|---|---|---|---|
| **Ocupación de observación de urgencias** — CAISN 03 / CUMAE 01 | Horas-paciente en observación (adultos, en segundo nivel) | Camillas de observación × días del mes × 24 (se piden camillas y días; Argus multiplica) | × 100 | ≤ 85 % | < 80 % |
| **Estancia prolongada en observación, cifra del hospital** — CAISN 01 / CUMAE 02 | Egresados de observación con más de 12 h (8 h en tercer nivel) | Egresados de observación | × 100 | ≤ 35 % | ≤ 28 % |
| **Oportunidad de la consulta de especialidad** — CAISN 12 / CUMAE 03 | Pacientes de primera vez con cita programada a 20 días hábiles o menos de la solicitud | Pacientes referidos para consulta de primera vez | × 100 | ≥ 95 % | ≥ 95 % |
| **Consultas diarias por consultorio** — CAISN 13 | Consultas de especialidad otorgadas | Consultorios de la especialidad y días hábiles del periodo (dos datos) | consultas ÷ consultorios ÷ días hábiles | ≥ 28 | no existe |
| **Índice de subsecuencia** — CUMAE 04 | Consultas subsecuentes | Consultas de primera vez | división simple | no existe en CAISN para especialidades | 1–3 |
| **Consultas por hora/médico** — CAISN 14 / CUMAE 05 | Consultas de especialidad otorgadas | Horas trabajadas por los médicos en consulta | división simple | 2.5–4.0 | 2–4 |
| **Infecciones por 1,000 días estancia** — IN_AAS 01 | Infecciones asociadas a la atención confirmadas (dato de epidemiología) | Días estancia del mes (**lo propone Argus**; editable) | × 1,000 | 7–12 (HGZ/HGR); 4–7 (HGS) | 3.85–8.26 |
| **Infección de sitio quirúrgico, cifra oficial** — IN_AAS 02 | Infecciones de sitio quirúrgico confirmadas por epidemiología | Cirugías limpias y limpias con implante (**lo propone Argus** cuando exista el tipo de herida) | × 100 | 1.5–3.5 | 1.5–3.5 |
| **Cifra oficial del hospital** de ocupación, días estancia, mortalidad, uso de salas (CAISN 06–09 / CUMAE 06–08, 15) | la que entregue el área de información | — | se anota el valor ya calculado, con su nota de fuente | las de cada ficha | las de cada ficha |

Notas:
- En consulta externa, las cifras oficiales son **de todo el hospital**; si el jefe captura solo las consultas de ortopedia, la calculadora da la versión del servicio con la misma fórmula. Conviene que la nota diga cuál de las dos es.
- CAISN 12–14 y CUMAE 03–05 **no tienen ficha completa todavía** en esta base (solo índice y esta tabla). Se redactan antes de construir sus calculadoras; las exclusiones (medicina del trabajo, interconsultas, etc.) importan.
- Otros indicadores del manual sin relación con el servicio (primer nivel, materno-infantil, educación, investigación) no llevan calculadora salvo que el jefe lo pida.

## Resumen

| Indicador | Datos hoy | Captura nueva | ¿Medible por servicio? |
|---|---|---|---|
| Días estancia (CAISN 07 / CUMAE 06) | completos | ninguna | Sí |
| Mortalidad (CAISN 08 / CUMAE 08) | completos | ninguna | Sí |
| Ocupación (CAISN 06 / CUMAE 07) | suficientes para la carga real | foto diaria o historial de cama para el desglose | Sí |
| Intervalo de sustitución (CUMAE 10) | derivado | ninguna | Sí, con reserva |
| Espera en urgencias (CAISN 01 / CUMAE 02) | parciales | hora de asignación de cama; opcional hora de llegada | Sí, versión de servicio |
| Oportunidad quirúrgica (CAISN 11 / CUMAE 11) | forma lista, sin datos | bloque de Quirófano, festivos, concertada o no | Sí |
| Suspensión (CUMAE 14) | no | programaciones y causas | Sí |
| Uso de salas (CAISN 09 / CUMAE 13, 15) y cirugías por sala (CUMAE 12) | no | horas de sala, salas asignadas, festivos | Sí, con salas del servicio |
| Infección de sitio quirúrgico (IN_AAS 02) | no | registro propio y tipo de herida | Solo como vigilancia interna |
| Infecciones totales (IN_AAS 01) | solo el denominador | — | **Calculadora manual** |
| Ocupación de urgencias (CAISN 03 / CUMAE 01) | no | — | **Calculadora manual** |
| Consulta externa (CAISN 12–14 / CUMAE 03–05) | no | — | **Calculadora manual** |

## Notas para quien construya

Las decisiones del jefe sobre estos puntos están en `docs/decisiones/2026-12-01-indicadores.md` (tipo de hospital, umbral y reloj de urgencias, ocupación con dos números, semáforo de dos colores en tercer nivel, corte de mes configurable, día de 0 a 24 h, regla de suspensión, hora real de egreso).

1. **Metas como datos, no como código:** por servicio, con vigencia, y con el tipo de hospital elegido en Configuración. Sembrar las del manual como punto de partida editable.
2. **Semáforo de tercer nivel:** el manual no da amarillo; decidido: dos colores.
3. **Periodo:** corte de mes configurable (por omisión, calendario); día estadístico de 0 a 24 h.
4. **Acumulados:** siempre suma de numeradores ÷ suma de denominadores, nunca promedio de porcentajes mensuales.
5. **Números pequeños:** mostrar numerador y denominador junto al porcentaje.
6. **Historia:** lo que dependa del estado «de ese día» (camas censables, cama de cada paciente, salas asignadas) necesita guardarse cuando ocurre; no se puede reconstruir después.
7. **Reglas del repo:** cada cálculo recibe el servicio de la sesión, nunca del cliente; zona horaria del servicio, no fija; tablas nuevas con unidad y servicio.
