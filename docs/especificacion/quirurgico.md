# Especificación del bloque Quirúrgico y de la Agenda del servicio

**Versión 2 · pendiente de aprobación del dueño (Dr. Ancona) · 1-dic-2026.** No es todavía una orden de construir. Cuando él la apruebe, este documento será la fuente única para los escritores del bloque; si algo choca con el plan maestro o la auditoría, mandará este documento (como pasa con `censo.md`).

## Qué cambió respecto a la versión 1 y por qué

La versión 1 pasó por dos revisiones: una del diseño completo (`docs/propuestas/revision-modelo-quirurgico.md`: 10 puntos que bloqueaban, 22 importantes y 13 menores) y una de los indicadores contra el manual (`docs/indicadores/auditoria-modelo-quirurgico.md`: 21 hallazgos). Las dos coincidieron: la idea general aguanta, pero construida tal cual habría dado datos falsos. Esta versión aplica la lista completa de 49 cambios (la tabla de control está en la sección 20). En llano, lo que cambió:

1. **El encaje con el censo estaba mal contado.** Se decía «no se toca Piso» y no era cierto. Ahora está escrito qué se toca y por qué: al suspender, el paciente deja de verse «Programado» y vuelve a la cola; el piso ve al paciente «en quirófano» mientras lo operan; el censo dice **quién operó**, no quién llenó el reporte; una cirugía cerrada sin horas igual aparece al día siguiente porque siempre queda **el día** en que se operó.
2. **Una regla nueva protege su indicador de suspensión:** la cirugía que llega a su día solo puede terminar operada o suspendida con causa. No se puede «mover a mañana» ni «cancelar» el mismo día para que no cuente. Cambiar de sala o de turno dentro del mismo día no es mover.
3. **Todo error de dedo se puede deshacer** (suspensión, cierre, cancelación, urgencia mal registrada), con rastro de quién y cuándo. Antes solo se podía deshacer la entrada a sala.
4. **Caminos que faltaban:** programar a un condicionado (ya lo había decidido usted y no se podía), pedir una segunda cirugía en el mismo internamiento, qué pasa con la cirugía cuando el paciente egresa, corregir las salas que de verdad tuvo un día.
5. **Se corrigieron etiquetas que decían más de lo que había.** Varias cosas aparecían como «Decidido 1-dic» y solo eran propuestas del cuaderno: ahora dicen «Propuesta del cuaderno; se aprueba con la maqueta». La lista de «Descartado» tenía dos cosas que usted no descartó (que el proveedor entre a palomear, y las cuentas por cirujano): se separaron. Y ya no se da por elegido cómo solicita el médico de consulta externa: es su pregunta P54.
6. **Los indicadores se ajustaron al manual:** las cuatro clases de herida, las dos fórmulas del uso de quirófano (segundo y tercer nivel), qué es exactamente «20 días hábiles», y que una infección que el paciente ya traía no se cuenta como del servicio.
7. **Todas las preguntas pendientes quedaron en un solo cuestionario** (sección 19): 80 preguntas, sin repetidas, en tandas de cuatro, agrupadas por la etapa de obra que frenan. Muchas se contestan solas al abrir las tres maquetas ya publicadas (Agenda; Cola y programación; Día de quirófano y hoja); están marcadas con 🖥.

Lo que **no** cambió: nada de lo que usted dijo en planeación se quitó ni se contradijo; lo «Descartado» por usted sigue sin construirse; la frontera sigue igual (Argus no lee ni envía nada a PHEDS ni a ningún sistema del Instituto; la hoja impresa es un puente que una persona copia a mano).

Consolida, además de las dos revisiones: el chat de planeación (`origen/quirurgico.md` y `origen/administrativo.md`, cotejados el 1-dic), las decisiones del 28-nov al 1-dic (`docs/decisiones/`), el cuaderno de la entrevista (`docs/propuestas/cuaderno-quirofano-y-agenda.md`), la referencia de festivos y turnos (`docs/referencias/imss-festivos-y-jornada-acumulada.md`) y las fichas de indicadores (`docs/indicadores/`). El modelo de datos propuesto está en `docs/propuestas/modelo-quirofano-y-agenda.md` y el orden de obra en `docs/propuestas/plan-de-construccion-quirofano.md`.

## Cómo leer este documento

Cada punto lleva su origen entre corchetes:

| Marca | Significa |
|---|---|
| **[Ángel planeación §n]** | Lo dijo el Dr. Ancona en el chat de planeación; `§n` es la sección de `origen/quirurgico.md`. Si es del otro documento dice «Adm. §n». |
| **[Aceptada en planeación §n]** | Lo propuso Claude en planeación y él lo aceptó. |
| **[Decidido 28-nov]**, **[Decidido 29-nov]**, **[Decidido 30-nov]**, **[Decidido 1-dic]** | Decisión posterior, escrita en `docs/decisiones/`. |
| **[Indicadores: ficha]** | Lo exige un indicador del manual; la ficha está en `docs/indicadores/fichas/`. |
| **[Propuesta: por decidir, ronda n]** | Pregunta del cuaderno que aún no se contesta. **No está aprobado.** |
| **[Propuesta del cuaderno; se aprueba con la maqueta]** | Idea del cuaderno de la entrevista que **no está en `docs/decisiones/`**. Es razonable, pero no es una decisión: se aprueba (o se cambia) al ver la maqueta que se indica. |
| **[Diseño v2]** | Regla de diseño que nació al corregir un hallazgo de las revisiones; resuelve un problema técnico o de encaje con Piso sin tomar una decisión que le toque al Dr. Ancona. Si toca una decisión suya, lleva además su pregunta. |
| **[Agregado de Claude por confirmar]** | Valor o regla que no salió del Dr. Ancona. **No está aprobado.** |

Lo que falta decidir se marca en su lugar con un recuadro corto que remite al **cuestionario único de la sección 19** (P1 a P80), donde está la pregunta completa en lenguaje llano, con opciones y recomendación. Entre paréntesis queda el número antiguo (1 a 60 del cuaderno; 15a–17f; N1–N10; R1–R15 de la revisión; A1–A3 de la auditoría de indicadores) para poder cotejar. En el texto corrido, «pregunta 34» sigue siendo el número antiguo; la sección 19 trae la concordancia.

> **POR DECIDIR → Pn del cuestionario (§19)** (antes «número»). Pregunta en corto.

**Principios que valen para todo el bloque**

- «Lo más importante en un servicio quirúrgico es la programación quirúrgica»: que todas las cirugías del día salgan y no se suspenda ninguna; la gestión se hace el día previo. Es lo primero que se revisa en el pase de visita. [Ángel planeación §1]
- El esqueleto debe servir a todos los servicios quirúrgicos; ortopedia es la beta. Nada se construye pensando en «el único» hospital, servicio o quirófano. [Ángel planeación §1] [Decidido 30-nov, varias unidades]
- Todo flujo de un médico o residente se diseña para el menor número de toques, «que lo pueda hacer un niño de 7 años». [Decidido 28-nov]
- **Ningún aviso impide**: quien programa o captura ve el aviso y decide. [Ángel planeación §3] [Decidido 1-dic]
- Se capturan hechos; lo que se puede calcular no se pregunta. [Decidido 28-nov] [Decidido 1-dic, indicadores]
- **Frontera:** Argus es independiente de PHEDS y de cualquier sistema del Instituto. No lee, no envía, no importa ni exporta nada hacia ellos. El único puente es una hoja en PDF que una persona copia a mano. [Ángel planeación §10] [CLAUDE.md]
- Solo datos ficticios en pruebas y demostraciones. [CLAUDE.md]

---

## 1. Agenda del servicio

### 1.1 Qué es

1. «Tengo que tener sí o sí un calendario con agenda», para eventos quirúrgicos y para ausentismos programados de médicos. [Ángel planeación §2]
2. **Una sola agenda del servicio, con capas**: cirugías, ausencias, guardias, festivos y eventos. No hay un calendario de quirófano por un lado y otra agenda por otro. [Decidido 1-dic] (Confirma el «calendario maestro» aceptado en planeación, Adm. §2, y las guardias dentro de él, Adm. §11.7.)
3. La Agenda es para **ver** y para **avisar de choques**. Programar, cerrar y suspender se hacen en las pantallas de trabajo de Quirófano (secciones 5 a 9), que escriben en la Agenda. [Propuesta del cuaderno §2.2; se aprueba con la maqueta de Agenda]
4. Entrada propia en el menú, visible desde cualquier bloque (Piso, Quirófano y los que vengan). [Decidido 1-dic]
5. Aspecto parecido a Google Calendar, reciclando el calendario de Spinus (FullCalendar), que ya está en el sistema de diseño de Argus. Debe mostrar «más o menos cómo está un día de programación». [Ángel planeación §2]
6. Vistas en escritorio: mes, semana y lista (agenda), más la rejilla sala × turno de Quirófano. La vista «una columna por sala con horas» no se usa. [Propuesta del cuaderno §2.4; se aprueba con la maqueta de Agenda]
7. En teléfono: lista por día, con los choques primero; sin cuadrícula de mes y sin arrastrar. [Propuesta del cuaderno §2.4; se aprueba con la maqueta 2]

### 1.2 Quién ve qué

8. Todos (jefe, médicos de base, residentes) ven las capas de cirugías y de guardias. [Decidido 1-dic]
9. De las ausencias de otra persona, los demás solo ven **«ausente»**, sin el motivo. El jefe ve todo. Cada quien ve el motivo de las suyas. [Decidido 1-dic]
   - **Esto cambia algo ya construido:** hoy la plantilla y la pantalla de guardias enseñan el motivo de la ausencia a todo el personal. Hay que ajustarlo (ver modelo §9.2). *Comprobado en la base; no comprobé cada pantalla.*
   - La **lista de choques** (que nombra a quien falta: «Dr. X ausente con 2 cirugías») y el **motivo de una suplencia de guardia** (que suele decir por qué falta el otro) son solo para el jefe. Los demás ven el choque sin el porqué: «cirujano ausente». [Diseño v2; revisión I21]
10. Vistas por papel: el jefe abre en la semana completa con los choques arriba; el médico de base en «Mis días» (sus cirugías, sus días quirúrgicos y de consulta, sus ausencias); el residente en «Hoy y mañana» (qué se opera, en qué sala y a qué hora, qué hay que preparar, su guardia). [Propuesta del cuaderno §2.4; se aprueba con la maqueta 14]

### 1.3 Capas y orden en que llegan

11. Primera versión: **guardias, ausencias y festivos** (lo que ya existe), más las salas del día. Después, cirugías. [Decidido 1-dic]
12. Capas completas: cirugías programadas (tentativas y publicadas, con trazo distinto); ausencias de médicos de base; ausencias de residentes; guardias (qué guardia toca cada día y, al tocar, quién la integra y quién falta); festivos y días sin quirófano; salas y huecos libres; sesiones y eventos; vacaciones de residentes planeadas (trazo punteado hasta aprobarse). [Decidido 1-dic para las cinco primeras] [Propuesta: por decidir, ronda 14, pregunta 60, para el detalle de guardias]

### 1.4 Qué se captura y qué se calcula

13. **Se captura una vez:** festivos y días sin quirófano; salas y turnos por día de la semana y sus excepciones; la cirugía programada; ausencias y su suplente; suplencias de guardia; días quirúrgicos y de consulta de cada médico; sesiones y eventos. [Propuesta del cuaderno §2.3; se aprueba con la maqueta de Agenda]
14. **Se calcula solo, nadie lo teclea:** guardia de cada día; guardia bajo el mínimo; día hábil o inhábil; huecos libres; turno sobrecargado; «cirujano ausente ese día» y «no es su día quirúrgico»; «laboratorios vencen antes de la cirugía»; preparar para mañana; cirugía en curso o sin cierre; Rx y Hb de control pendientes; fecha límite de oportunidad (20 días hábiles) de cada solicitud; fin del seguimiento de infección (30 o 90 días); fin de rotación de un rotante; reloj de fractura de cadera. [Propuesta del cuaderno §2.3; se aprueba con la maqueta de Agenda]

### 1.5 Choques que la Agenda debe gritar

15. Al programar a un médico en fecha de vacaciones, el calendario lo dice («el doctor Ordaz está de vacaciones estas fechas, ya no lo puedes programar») y se busca suplente. Es aviso, no candado (principio de «ningún aviso impide»). [Ángel planeación §2 y Adm. §2] [Decidido 1-dic]
16. Lo importante de la plantilla es saber quién cubre consultas y cuándo, y en qué periodos hay que pedir suplente. Recordatorio: «el doctor fulano se va tal día… buscar suplencia para tal periodo». [Ángel planeación, Adm. §2]
17. Lista de choques arriba de la Agenda del jefe: médico ausente con cirugías programadas; guardia bajo el mínimo; día festivo o sin sala con cirugías (también si el festivo se cerró **después** de programar); día lleno sin margen para urgencias; cirugía con material sin confirmar; laboratorios por vencer. [Propuesta del cuaderno §2.4; se aprueba con la maqueta 1] Se agregan, porque sin ellos hay cirugías que nadie vería: **cirugía en una sala-turno que el servicio ya no tiene asignada**; **cirujano dado de baja con cirugías futuras**; **dos cirugías «en sala» en la misma sala**; **paciente programado para hoy que está fuera de la unidad, sin cama o a cargo de otro servicio**. Son choques vivos: siguen ahí hasta que se resuelven. [Diseño v2; revisión I10, I16 y §7]
17 bis. Los periodos vacacionales de un médico de base son **máximo cuatro al año** [Ángel planeación, Adm. §2]: al capturar el quinto del mismo año, la app avisa (no impide). Y como lo importante es «quién te cubre consultas y cuándo» [Ángel planeación, Adm. §2], una ausencia puede llevar **un suplente por actividad** (consulta, quirófano o todo), no uno solo. [Diseño v2; revisión I20 e y M12; el detalle se confirma en P64]

> **POR DECIDIR → P64 del cuestionario (§19)** (antes «53»). Ausencias de médicos de base: ¿qué tipos y quién las captura?

> **POR DECIDIR → P65 del cuestionario (§19)** (antes «54»). Se captura una ausencia y ese médico ya tenía cirugías programadas.

> **POR DECIDIR → P66 del cuestionario (§19)** (antes «55»). ¿Con cuánta anticipación avisa la app de una ausencia próxima?

> **POR DECIDIR → P67 del cuestionario (§19)** (antes «56»). Sesiones, juntas (incluida la asistencia a comités colegiados que mencionó como tarea del jefe, [Ángel planeación §4]), COCOIT, cursos y rotaciones.

### 1.6 Residentes, guardias y vacaciones en la Agenda

18. Toda guardia, cada día que cubre, debe tener **al menos 2 residentes presentes**. Si una ausencia la deja bajo el mínimo, **solo avisa**, no impide. [Decidido 1-dic, vacaciones]
19. Las vacaciones de residentes las reparte el jefe; por omisión 2 periodos de 10 días hábiles, configurable; mezcla de grados configurable; choque de fechas se resuelve por sorteo; rotantes fuera del reparto. [Decidido 1-dic, vacaciones] (Cambia lo dicho en planeación, Adm. §2: los residentes ya no son «nomás para saber».)
20. Suplencias de guardia: sí, solo como remedio y con autorización del jefe. [Decidido 1-dic] (Cambia la decisión del 30-nov de «sin ajustes».)
21. Lo planeado no es un hecho: un periodo de vacaciones **propuesto** se ve en la Agenda con otro trazo y no saca a nadie del rol; al **aprobarse** se vuelve ausencia. [Propuesta de `asignador-de-vacaciones.md` §3.6; por confirmar]
22. El detalle del validador, sugeridor y planeador anual está en `docs/propuestas/asignador-de-vacaciones.md`; aquí solo se fija cómo aparecen en la Agenda.

> **POR DECIDIR → P68 del cuestionario (§19)** (antes «57»). ¿Qué otras ausencias sacan a un residente de su guardia?

> **POR DECIDIR → P69 del cuestionario (§19)** (antes «58»). ¿Hay fechas en que nadie puede salir, y cómo se cuentan los días hábiles de las vacaciones (¿el fin de semana pegado queda libre?)?

> **POR DECIDIR → P70 del cuestionario (§19)** (antes «59»). ¿Las guardias se rearman cada año académico?

> **POR DECIDIR → P4 del cuestionario (§19)** (antes «60»). ¿Qué muestra la Agenda de las guardias?

### Criterios de aceptación (sección 1)

- Con datos de prueba, el jefe abre la Agenda y ve en la misma semana: la guardia de cada día, una ausencia, un festivo y (desde la tanda 1) una cirugía.
- Un residente abre la Agenda y de la ausencia de otro lee solo «Ausente»; el jefe lee el tipo. Probado también pidiendo el dato directo a la base con la sesión del residente.
- Apagar una capa la quita de la vista sin recargar; al volver a entrar se conserva lo elegido en ese aparato.
- Programar a un cirujano con ausencia ese día muestra el aviso antes de confirmar y deja confirmar.
- El mes completo (42 días) con las capas base carga sin espera perceptible con los datos de demostración (objetivo: lectura de la base menor a 300 ms; ver modelo §12).
- Desde otra unidad sembrada en la misma base no se ve ningún evento.

**Toques objetivo:** abrir la Agenda desde cualquier pantalla, 1; cambiar de semana, 1; ver el detalle de un día, 1; prender o apagar una capa, 1.

---

## 2. Configuración: salas, turnos, días y festivos

1. «Es muy variable y esto debe ser adaptable.» Se configura la cantidad de quirófanos, por servicio. [Ángel planeación §3]
2. Todo esto lo captura el jefe en Configuración. Mientras no exista el embudo de configuración inicial (se diseña al final, con la app completa), basta una pantalla sencilla en Jefatura › Configuración. [Decidido 1-dic]

### 2.1 Salas

3. Las salas se describen con un **patrón semanal** (qué salas y en qué turnos tiene el servicio cada día de la semana) y **excepciones por fecha** (esta semana me quitaron la sala 2; el jueves me dieron una extra). [Decidido 1-dic]
4. Cada sala tiene nombre y orden; se desactiva, nunca se borra. [Agregado de Claude por confirmar]
5. Lo que el servicio tuvo asignado cada día **se guarda cuando el día termina** (foto del día): si la configuración cambia después, los indicadores de meses pasados no cambian. [Indicadores: nota 6 del mapa] [Agregado de Claude por confirmar] **Cambió en la versión 2:** la foto ya no se toma al publicar (la víspera), sino al cerrar el día, porque lo normal es enterarse esa misma mañana de que quitaron la sala o no hubo anestesiólogo; hasta el final del día basta una excepción. Después, **el jefe puede corregir la foto de un día pasado, con motivo y sin borrar nada** (queda lo que decía y quién lo cambió), dentro de un plazo. [Diseño v2; revisión B7] → P5 (plazo).
5 bis. También se guarda la foto del **calendario** de cada día (si fue hábil, festivo o fin de semana), en el mismo momento: así el uso de salas y la oportunidad a 20 días hábiles usan siempre el mismo calendario aunque un festivo se corrija después. [Diseño v2; revisión I14]

> **POR DECIDIR → P1 del cuestionario (§19)** (antes «N1»). ¿Las salas son del servicio o del hospital, compartidas entre servicios? **Ojo:** la auditoría de varias unidades dejó como punto de partida que **son del hospital** (regla 14: «las salas son del hospital y pueden compartirse entre servicios… decidirlo en la entrevista del bloque»); el borrador anterior recomendaba lo contrario sin decirlo. No se da por bueno ninguno: el modelo (§2.1) se arma de modo que sirve a los dos casos sin rehacer nada.

### 2.2 Turnos

6. En planeación: «lo normal son dos turnos», matutino a las 8 a.m. y vespertino a las 2 p.m. [Ángel planeación §3] **Cambió el 1-dic:** ahora son **cuatro turnos configurables: matutino, vespertino, nocturno y jornada acumulada**; el jefe marca cuáles opera su servicio. [Decidido 1-dic]
7. Horarios por omisión: matutino 08:00–14:00 y vespertino 14:00–20:00, editables. [Decidido 1-dic] (El indicador de uso de salas cuenta 6 horas por sala y turno. [Indicadores: CUMAE 15])
8. **Jornada acumulada:** sábados y domingos, de 07:00 a 23:00, partida en **tres tramos (matutino, vespertino y nocturno)** como entre semana. [Decidido 1-dic]
9. Un turno que termina al día siguiente (el nocturno) pertenece al día en que empieza. [Propuesta de la referencia de festivos §3b; por confirmar]
10. Los horarios son de programación de sala, no de asistencia del personal. Argus no compara contra ningún reloj del Instituto. [Propuesta de la referencia §3b; por confirmar]

> **POR DECIDIR → P2 del cuestionario (§19)** (antes «N2»). Horario de fábrica del **nocturno** y de los **tres tramos de la jornada acumulada** (la decisión del 1-dic dio el total 07:00–23:00 y los horarios de matutino y vespertino, no estos cortes).

### 2.3 Capacidad y tiempos muertos

11. Hay horarios muertos: al terminar cada cirugía, «media hora o una hora inclusive de aseo en la sala»; y antes del cambio de turno (si una termina a la 1:30, «es poco probable que a las dos inicie»). [Ángel planeación §3]
12. Cada turno admite **dos cirugías sin aviso**. Una de **alta complejidad ocupa el turno completo**. Si son muy sencillas se agrupan hasta **tres**. Más de tres por turno es raro en ortopedia (pasa más en oftalmología). [Ángel planeación §3]
13. Poner cuatro o pasarse de la duración del turno **no bloquea**; la app avisa que probablemente no alcancen a salir todas. [Ángel planeación §3]
14. Tiempo muerto entre cirugías: 45 minutos de fábrica, ajustable entre 30 y 60. [Agregado de Claude por confirmar; él dijo «de 30 a 60»] → P7
15. Cada cirugía lleva **duración estimada**, que se pone al programar; de fábrica: menor 60 min, mayor 150, alta 360. [Decidido 28-nov]
16. Tope de duración creíble de una cirugía: 6 horas, configurable (sección 7). [Decidido 30-nov]
16 bis. «Día lleno sin margen para urgencias» (aviso decidido el 1-dic) necesita una definición: se propone que un día está **sin margen** cuando ninguna sala-turno de día tiene menos cirugías que el número que se admite sin aviso (dos de fábrica). [Agregado de Claude por confirmar; revisión M8] → P6

### 2.4 Días de programación y festivos

17. Días de programación: de **lunes a domingo** disponibles; el jefe configura cuáles usa. [Decidido 1-dic]
18. Festivos **de fábrica y editables**: los del contrato colectivo IMSS–SNTSS (1 de enero; primer lunes de febrero; tercer lunes de marzo; Jueves, Viernes y Sábado Santos; 1 y 10 de mayo; 15 y 16 de septiembre; tercer lunes de noviembre; 25 de diciembre; 1 de octubre cada seis años). El jefe puede apagar, agregar o cambiar cualquiera. [Decidido 1-dic] Un festivo **apagado** queda apagado aunque se vuelvan a cargar los festivos del año. [Diseño v2; revisión I14]
19. En festivo **no se programa, solo urgencias**; el jefe puede abrir el día. [Decidido 1-dic]
20. La jornada electoral no se carga sola (cambia por estado): el jefe la confirma. No van de fábrica el 2 de noviembre ni el 12 de diciembre; se agregan a mano si la unidad los descansa. [Propuesta de la referencia §3a; por confirmar]
21. Además de festivos existen **días sin quirófano** (fumigación, mantenimiento, inventario): siguen siendo hábiles pero ese día el servicio no tiene sala. [Propuesta del cuaderno §2.3; se aprueba con la maqueta 3 (configuración)]
22. Argus no consulta festivos ni calendarios en ningún sistema institucional: los captura el jefe. [CLAUDE.md, frontera]

> **POR DECIDIR → P3 del cuestionario (§19)** (antes «N3»). Tres hechos de su unidad (preguntas de la referencia de festivos §3c): (1) ¿descansa algún día que no está en el contrato (2 de noviembre, 12 de diciembre, día del trabajador del IMSS, otros)?; (2) cuando un festivo cae en sábado o domingo, ¿la jornada acumulada programa ese día?; (3) en un festivo entre semana, ¿opera alguien lo programado?

### 2.5 Otros datos de configuración del bloque

23. Colegiación: casilla «este servicio colegia», **apagada de fábrica** (sección 5). [Decidido 1-dic] (Resuelve planeación §4 y §20.4: ortopedia no entraba a junta colegiada porque depende de material externo y tenía quirófano propio; cirugía general y ginecología sí.)
24. Catálogo de causas de suspensión por grupo, editable (sección 8). [Aceptada en planeación §8]
25. Lista de procedimientos habituales con complejidad y duración sugerida (ya existe el catálogo). *No comprobé qué tan lleno está.*
26. Tipo de hospital (ya construido): de él salen el juego de indicadores y las metas. [Decidido 1-dic]

### Criterios de aceptación (sección 2)

- El jefe da de alta dos salas, marca el patrón (por ejemplo: sala 1 matutino de lunes a viernes; sala 2 matutino martes y jueves) y lo ve reflejado en la Agenda y en la rejilla.
- Quitar una sala un día concreto con una excepción la desaparece solo ese día.
- «Cargar festivos de 2027» crea la lista del contrato con Jueves, Viernes y Sábado Santos en el 25, 26 y 27 de marzo de 2027; apagar uno lo vuelve día normal.
- Activar la jornada acumulada hace aparecer sábado y domingo con tres tramos.
- En un festivo, el botón «Programar» no propone ese día; el jefe puede abrirlo y entonces sí.
- Cambiar el patrón hoy no cambia las salas guardadas de la semana pasada.
- Hoy a las 07:30 el jefe quita la sala 2 del turno matutino con una excepción: desaparece de la rejilla de hoy y la foto de hoy, al cerrar el día, ya no la trae.
- Tres días después corrige la foto de un día pasado («no hubo anestesiólogo»): pide motivo, queda quién y cuándo, lo anterior sigue consultable y el uso de salas de ese día cambia.
- Apagar un festivo y volver a tocar «Cargar festivos» **no** lo prende de nuevo.
- Quitar del patrón una sala-turno que ya tiene cirugías futuras avisa cuáles son (no impide); esas cirugías siguen viéndose en la rejilla, marcadas «sala no asignada».
- Otro servicio (otra unidad sembrada) no ve ni puede cambiar nada de esto.

**Toques objetivo:** cargar los festivos del año, 2; apagar un festivo, 1; marcar una casilla del patrón, 1; excepción de un día, 3.

---

## 3. Cola quirúrgica

1. Proceso del jefe: (1) del censo detecta a los pacientes listos para operar; (2) de esos ve cuáles son prioritarios; (3) revisa el material de osteosíntesis disponible. [Ángel planeación §4]
2. Criterios de prioridad en piso: **mayor estancia hospitalaria** («ese era mi criterio de descarte»); **niños pequeños**; **adultos mayores** que se pueden estar complicando. «Eso ya es a criterio de quien programa.» [Ángel planeación §4]
3. **Una sola cola** donde caen las dos fuentes, piso y consulta externa, «porque a final de todo es el mismo quirófano». [Aceptada en planeación §5]
4. «Para mí siempre es prioritario lo que está en piso.» Hay que equilibrar el doble flujo. [Ángel planeación §5]
5. Cada renglón se distingue con etiqueta «piso» o «externa», y piso pesa más en el orden. [Agregado de Claude por confirmar, §19.2]
6. Orden sugerido en piso: fractura de cadera con el reloj corriendo → mayor estancia → niños y adultos mayores; **el jefe reacomoda a mano** y su orden manda. [Decidido 1-dic]
7. Piso contra externa: **a criterio del jefe**, con **semáforo** cuando un externo se acerca a 20 días hábiles de espera. [Decidido 1-dic] [Indicadores: CAISN 11]
8. Orden en consulta externa: (1) incapacitados por riesgo de trabajo y riesgos de trabajo prolongados; (2) enfermedades generales; (3) ambulatorios no incapacitados. Si alguno es prioritario, el médico se lo dice al jefe para buscarle lugar antes. [Ángel planeación §5]
9. La parte «piso» de la cola ya existe: es la tarjeta «Programación» del tablero del jefe, con «Listos para programar» y, en sección aparte, «Programación condicionada». [Decidido 30-nov] [Decidido 1-dic, entrevista 4]
10. Lista de espera quirúrgica histórica, con los días que lleva esperando cada paciente. [Aceptada en planeación §15]
11. Reloj de fractura de cadera: empuja al paciente arriba en la cola. Encendido de fábrica, se puede apagar. Se detecta por CIE-10 (S72.0, S72.1, S72.2); amarillo a las 24 h y rojo a las 48 h (valores por confirmar). [Ángel planeación §9] [Decidido 28-nov] **Cambió el 1-dic:** cuenta desde que el paciente **llega a urgencias**, no desde el ingreso a piso. [Decidido 1-dic] (El reloj ya está construido en Piso; aquí solo ordena la cola.) Que sea un «reloj de metas de tiempo» configurable para otros diagnósticos y servicios. [Agregado de Claude por confirmar, §19.5]
12. Las suspendidas por reprogramar aparecen arriba de la cola y en su bandeja (sección 8).
13. Un internado que **se va de alta sin operarse** no puede quedarse en la cola como si siguiera en cama: su solicitud pasa a la lista de espera (conservando su fecha original de solicitud) o se cancela, según se decida. [Diseño v2; revisión I4] → P50
14. La cola, la bandeja de suspendidas y la lista de espera se pueden **imprimir** (PDF sencillo, para leer), por la regla de que toda la aplicación tiene formatos imprimibles. [Ángel planeación §10] (sección 13.4)

> **POR DECIDIR → P61 del cuestionario (§19)** (antes «52»). ¿Cómo se depura la lista de espera?

### Criterios de aceptación (sección 3)

- Un paciente que pasa a «listo» aparece en la cola sin que nadie lo agregue.
- Con tres listos (uno con fractura de cadera a 30 h, uno de 12 días de estancia, uno de 8 años), el orden sugerido es ese; si el jefe sube al tercero, queda arriba y se conserva al recargar.
- Un externo que llega al día hábil 15 de espera se pinta en amarillo y al 20 en rojo (umbral amarillo por confirmar).
- Cada renglón dice piso o externa, días de espera, procedimiento (o «sin capturar»), material y su estado.

**Toques objetivo:** abrir la cola, 1; reacomodar un renglón, 1 arrastre (o 2 toques en teléfono).

---

## 4. Solicitud de cirugía

### 4.1 Paciente de piso

1. El paciente de piso **entra solo** a la cola cuando alguien contesta «Sí» a «¿El protocolo está completo y el paciente es apto?». No hay formulario aparte. [Decidido 1-dic] [Decidido 30-nov]
2. Procedimiento, lado y material los puede escribir **quien confirma el «Sí»** (residente o tratante), en ese mismo paso; si vienen vacíos, los llena el jefe al programar y no lo atoran. [Decidido 1-dic]
3. Los datos se piden **por etapas**: al solicitar, procedimiento planeado, lado y material (sí/no y cuál, en texto); al programar, equipo especial y notas; claves de material cuando exista el catálogo. [Decidido 1-dic]
4. La cirugía trae su procedimiento planeado (ejemplo: «RAFI de radio con placa»). [Ángel planeación §7]
5. **Concertada / no concertada:** en piso no se pregunta; entra como **no concertada**. Se puede corregir. [Decidido 1-dic] [Indicadores: CUMAE 11]
6. La fecha de solicitud es la del «Sí»; de ahí corre la oportunidad a 20 días hábiles. [Indicadores: CAISN 11]
7. Se puede programar a un paciente **condicionado** (aún le falta algo), con aviso de lo que falta; queda marcado «programado con condición». [Decidido 1-dic] **Camino (faltaba en la versión 1):** el «Sí» del equipo sigue siendo la entrada normal y solo acepta al que está listo. Para el condicionado, y para el «listo» al que nadie le ha contestado «Sí», el jefe tiene **«Programar de todos modos»** en el renglón de su tablero y en la cola: crea la solicitud en ese momento, le deja anotado qué falta y sigue a elegir hueco. No depende de que un residente conteste antes. [Diseño v2; revisión B5]
8. Paciente de otro servicio en manejo conjunto que «va a requerir cirugía»: entra al protocolo como cualquiera y llega a la cola igual. [Decidido 30-nov]

### 4.1 bis Segunda cirugía en el mismo internamiento

8 bis. En ortopedia es de todos los días: el aseo que se repite, el segundo tiempo, la otra fractura, la reintervención. Un operado ya no está «recién ingresado» ni «listo», así que el camino del «Sí» no le sirve. Hay un botón **«Solicitar otra cirugía»** en la ficha: pide procedimiento, lado, material y el porqué (aseo, segundo tiempo, otra lesión, reintervención), no repite el protocolo y avisa si los laboratorios ya vencieron. La nueva queda ligada a la anterior cuando es reintervención, para verla junto a las complicaciones. [Diseño v2; revisión I15 y §7] → P19 (quién puede tocarlo)

### 4.2 Datos de toda cirugía programada

9. Nombre del paciente, diagnóstico, material que se va a utilizar y turno quirúrgico. [Ángel planeación §7]
10. «Y muy importante… el médico que lo va a operar, **nombre completo y su matrícula**.» Debe verse al programar, en la programación y en las hojas. «Así se cierra todo el ciclo»: paciente, médico, diagnóstico y material. [Ángel planeación §7] [Cotejo del orquestador del 1-dic, cuaderno §7.1]
10 bis. **Quién puede aparecer como cirujano y de dónde sale su matrícula.** Hoy la matrícula vive en la ficha del médico de base; la cuenta del jefe titular no tiene matrícula capturada, la del residente es opcional, y un médico que cubre vacaciones sin ser de plantilla no existe en el sistema. Regla de esta versión: se propone como cirujano solo a quien **tiene matrícula capturada**; de fábrica, médicos de base y el jefe (es la misma regla que Piso ya aplica al ingreso posquirúrgico); la matrícula queda **copiada en cada programación** para que la hoja de un día pasado no cambie. Si falta la matrícula, la app lo avisa al programar y la hoja lo marca. [Diseño v2; revisión I12] → P16 (¿también residentes?), P17 (suplente que no es de plantilla), P18 (matrícula del jefe)
11. «Programado» significa que ya tiene fecha en el calendario; turno y cirujano se asignan al programar, no antes. No existe el paso «autorizar turno». [Decidido 28-nov]

### Criterios de aceptación (sección 4)

- Contestar «Sí» sin llenar nada más deja al paciente en la cola con procedimiento «sin capturar».
- Contestar «Sí» con procedimiento, lado y material los muestra en la cola y precargados al programar.
- La solicitud de piso queda como no concertada sin haberlo preguntado.
- Repetir el «Sí» (doble toque, reintento por mala señal) no crea dos solicitudes.
- El jefe toca «Programar de todos modos» en un condicionado: nace la solicitud, se programa, queda «programado con condición» con la lista de lo que falta, y el censo lo muestra «Programado».
- En un operado «en evolución», «Solicitar otra cirugía» crea una segunda solicitud en la cola sin cambiar su estado en el censo y sin pedir protocolo.
- No se puede elegir como cirujano a alguien sin matrícula capturada sin que la app lo avise.

**Toques objetivo:** «Sí» sin datos, 1; «Sí» con procedimiento (búsqueda), lado y material, 5 más lo que escriba para buscar.

---

## 5. Programación

### 5.1 Quién y cómo

1. Se ordena la programación de la semana **hasta con cinco días de antelación**. [Ángel planeación §4] [Decidido 28-nov]
2. Se mueven cirugías de un día a otro cuando no hay quirófano o material. [Ángel planeación §4]
3. **Solo el jefe** (y su suplente vigente) da fecha. [Decidido 1-dic]
4. **Colegiación** (casilla apagada de fábrica): encendida, lo programado nace «propuesto» y el jefe lo confirma después de la junta. [Decidido 1-dic]
5. En pantalla: **botón «Programar» con huecos propuestos** (se construye primero; sirve en teléfono y escritorio) y **arrastrar** de la cola a la rejilla en computadora. [Decidido 1-dic] (Resuelve planeación §4 y §20.1, «tendría que valorarlo».)
6. Desde «Listos para programar» del tablero del jefe, tocar un renglón abre Quirófano en ese paciente (el gancho ya está en el código). [Decidido 30-nov]

### 5.2 Qué se asigna

7. Fecha, sala, turno (o tramo de jornada acumulada), **orden dentro del turno**, cirujano y duración estimada. [Decidido 28-nov] [Decidido 1-dic] Una cirugía es un solo registro que puede tener varias fechas a lo largo del tiempo; cada vez que se le da fecha queda en su historial. [Propuesta del cuaderno §1.3 (auditoría H-02 y H-03); se aprueba con la maqueta de Cola y programación]
8. **Hora calculada**: se da el orden y la hora sale sola con las duraciones y el tiempo muerto; se puede corregir a mano. [Decidido 1-dic] (Cumple «por turno y con horario asignado» del 28-nov sin teclear horas.)
9. **Cirujano propuesto: el médico tratante**, con aviso si está ausente o no es su día quirúrgico. [Decidido 1-dic] Se guarda con nombre completo y matrícula. [Ángel planeación §7]
10. Al programar se anotan **equipo especial y notas** para quirófano. [Decidido 1-dic]
11. **Material, mientras no exista el catálogo:** texto libre más un estado a mano: sin pedir, pedido, confirmado, no hay. [Decidido 1-dic]
12. «Cirugía lista» ligada al material: si la osteosíntesis no está confirmada, la cirugía sale **en rojo** en el calendario. [Aceptada en planeación §15]
13. Vista de ocupación de quirófano con los huecos libres de la semana. [Aceptada en planeación §15]
14. Urgencias: **no se reserva hueco**; aviso cuando un día queda lleno sin margen. [Decidido 1-dic]

### 5.3 Avisos al programar (ninguno impide)

15. Turno sobrecargado (reglas de la sección 2.3). [Ángel planeación §3]
16. Cirujano ausente; no es su día quirúrgico. [Ángel planeación §2] [Decidido 1-dic]
17. Día festivo o sin sala. [Decidido 1-dic]
18. Hemoglobina menor de 10: «La última hemoglobina registrada es menor de 10. Actualice el dato; riesgo alto de suspensión.» [Decidido 28-nov]
19. Laboratorios que vencen antes de la fecha (vigencia de 30 días). [Decidido 30-nov]
20. Valoración «no apto» o condicionada (la condición se muestra al programar). [Decidido 29-nov]
21. Material sin confirmar. [Aceptada en planeación §15]
22. Paciente fuera de la unidad o sin cama. [Propuesta del cuaderno, pregunta 24: la lista de avisos; lo decidido el 1-dic es que ninguno impide]
23. Paciente condicionado: qué le falta. [Decidido 1-dic]
24. Quien programa ve los avisos y decide; queda anotado qué avisos se le mostraron. [Decidido 1-dic] [Agregado de Claude por confirmar, lo de dejarlo anotado]

### 5.4 Mover con anticipación

25. Cambiar la fecha **antes del día** es **reprogramación**, no suspensión; se cuenta aparte para que no se pierda de vista. [Decidido 1-dic, indicadores]
25 bis. **Regla del día (nueva en la versión 2).** Una cirugía cuya fecha programada es **hoy o ya pasó** solo puede terminar de dos formas: **se operó** o **se suspendió** (con causa). No se puede «mover a mañana» ni «quitar de la programación» en su propio día: eso la sacaría del indicador de suspensión sin dejar rastro. Mover y desprogramar son solo para fechas **futuras**. [Diseño v2; auditoría de indicadores 3; revisión B6] La excepción es el egreso: quita también la de hoy, y no cuenta en la estadística (sección 9.2, punto 2). [Ángel, 30-dic]
25 ter. **Cambiar de sala, de turno, de orden, de hora o de cirujano dentro del mismo día no es mover**: es una edición de la misma programación, queda en el historial de cambios y no cuenta como reprogramación ni como suspensión si la cirugía se opera ese día. [Diseño v2; revisión B6] → P9 (confirmar que pasar de la mañana a la tarde no cuenta)
25 quáter. **Adelantar** una cirugía a hoy porque quedó un hueco es válido (su fecha era futura); se cuenta como reprogramación «adelantada», aparte de las pospuestas, para que no pese en contra. [Diseño v2; revisión §7]
26. Al mover la fecha de un internado, «Preparar para mañana» se reinicia (lo ya palomeado se borra). [Decidido 29-nov; ya construido]

> **POR DECIDIR → P8 del cuestionario (§19)** (antes «42»). ¿Quién puede mover?

> **POR DECIDIR → P15 del cuestionario (§19)** (antes «28»). Equipo especial y sangre.

> **POR DECIDIR → P20 del cuestionario (§19)** (antes «N7»). ¿Hasta cuánto hacia atrás se puede registrar o corregir (una urgencia de madrugada capturada al día siguiente, una hora mal puesta) y quién?

### Criterios de aceptación (sección 5)

- Desde un «listo», el jefe programa y el paciente queda «Programado» en el censo, aparece en la Agenda, en la rejilla y, si es para mañana, en «Preparar para mañana».
- Un médico de base o un residente no puede dar fecha (la base lo rechaza, no solo la pantalla).
- Dos personas programando a la vez en el mismo lugar: una gana y la otra recibe el siguiente orden; nunca dos cirugías con el mismo orden en la misma sala y turno.
- La tercera cirugía menor de un turno muestra aviso leve; una de alta complejidad con cualquier otra, aviso fuerte; ninguna impide guardar.
- Con dos cirugías de 150 y 60 minutos en un turno de 08:00, las horas calculadas son 08:00 y 11:15 (150 + 45 de tiempo muerto).
- Programar al tratante con vacaciones ese día muestra el aviso; al confirmar queda guardado que el aviso se mostró.
- Mover una cirugía del jueves al viernes el martes no cuenta como suspensión y deja en el historial la fecha anterior.
- El jueves, intentar mover al viernes una cirugía **del jueves** se rechaza y la pantalla ofrece «Suspender» (con causa) o, si es solo cambio de sala o turno dentro del jueves, «Cambiar sala o turno».
- Pasar una cirugía de hoy del matutino al vespertino no crea una fecha nueva en su historial; queda un cambio «sala o turno» y, si se opera, cuenta como realizada.
- Cambiar el orden 1 ↔ 2 de un turno con dos cirugías funciona (y también con dos personas reordenando a la vez: una gana, la otra ve el orden nuevo).
- El nombre completo y la matrícula del cirujano se ven en la rejilla, en el detalle y en la hoja del día.

**Toques objetivo:** programar un «listo» con datos completos (renglón → hueco propuesto → confirmar), **3**; si falta el procedimiento, 3 más la búsqueda; mover de día, 3; cambiar el orden, 1 arrastre o 2 toques.

---

## 6. Publicación

> **22-dic:** publicar ya no es del jefe: ocurre al liberar la programación oficial
> (`quirofano-colegiada-mesa.md` §11).

1. La programación de mañana **la publica el jefe**. Antes de publicarse es **tentativa**; los cambios posteriores **quedan marcados**. [Decidido 1-dic]
2. Publicar da el momento claro para imprimir la hoja del día y para que el residente prepare a los pacientes. [Propuesta del cuaderno, pregunta 11 (el porqué); lo decidido el 1-dic es que el jefe publica]
3. Cada publicación guarda una **versión** con la foto de la programación de ese día (quién, qué, dónde, a qué hora) y la hora en que se publicó. [Agregado de Claude por confirmar]
4. Si la programación de mañana no se ha publicado a cierta hora, aviso al jefe. [Agregado de Claude por confirmar; hora sugerida 13:00]
5. **Qué cuenta como «cambió después de publicar».** Cuenta lo quirúrgico: orden, sala, turno, hora, cirujano, duración, procedimiento, lado, diagnóstico, material y su estado, equipo especial y notas; **también cuando lo cambia el equipo al completar la solicitud**, no solo el jefe. No cuenta lo que viene de Piso y cambia solo (cama, alergias, anticoagulante): eso se imprime como esté al momento de imprimir. «Publicar de nuevo» sin cambios quirúrgicos no crea otra versión. [Diseño v2; revisión I9]
6. Mientras se publica un día nadie puede programar en ese mismo día (dura un instante): así ninguna cirugía queda fuera de la versión sin marca. [Diseño v2; revisión I9]
7. Publicar ya **no** congela las salas del día (sección 2.1, punto 5).

> **POR DECIDIR → P13 del cuestionario (§19)** (antes «16b»). ¿Quién imprime la hoja del día y qué pasa si cambia después?

> **POR DECIDIR → P11 del cuestionario (§19)** (antes «N5»). Un cambio hecho después de publicar: ¿vale de inmediato (marcado «cambió después de publicar») y el jefe vuelve a publicar cuando quiera sacar la hoja nueva, o no vale hasta que se publique de nuevo?

> **POR DECIDIR → P10 del cuestionario (§19)** (antes «17a»). ¿Desde cuándo ven los residentes la programación?

> **POR DECIDIR → P22 del cuestionario (§19)** (antes «17b»). ¿A quién avisa la app cuando se programa o se mueve una cirugía?

> **POR DECIDIR → P12 del cuestionario (§19)** (antes «38»). Un cambio hecho la víspera, ya publicada la programación, ¿qué es?

### Criterios de aceptación (sección 6)

- Antes de publicar, la programación de mañana se ve con la marca «tentativa» en la Agenda, la rejilla y la hoja.
- Al publicar queda la versión 1 con su hora; mover el orden después deja ese renglón marcado y la hoja siguiente sale como versión 2 con el cambio resaltado.
- Un médico de base no puede publicar.
- La versión 1 se puede volver a abrir tal como se publicó, aunque después haya cambiado todo.
- Un residente corrige el lado de una cirugía ya publicada: el renglón queda marcado «cambió» igual que si lo hubiera hecho el jefe.
- Cambiarle la cama al paciente en Piso no marca la programación como cambiada.

**Toques objetivo:** publicar mañana, 2 (Publicar → Confirmar).

---

## 7. El día de quirófano

1. Tablero del día: qué se opera hoy, en qué va cada una, qué se cayó. Cuenta programadas, realizadas, suspendidas y por operar. [Decidido 29-nov]
2. Tarjeta «Cirugías de hoy» en el tablero del jefe (hoy está oculta hasta que exista este bloque). [Decidido 30-nov]
2 bis. **Mientras el paciente está en quirófano, el piso lo ve.** «Hoy en el piso» y la entrega muestran las cirugías del día en cuatro grupos que siempre cuadran: por operar, **en quirófano**, realizadas y suspendidas. El estado «en sala» se enseña en Piso desde el mismo día en que empieza a usarse. [Diseño v2; revisión B3]
2 ter. Al marcar «Entró a sala» en una sala donde la cirugía anterior no tiene salida, la app pregunta **«¿ya salió la anterior?»** (un toque pone su salida ahora, o se indica que es otra sala). Avisa, no impide. [Diseño v2; revisión I16]
3. Preparación: ayuno, anticoagulación y profilaxis son palomitas opcionales; no bloquean. [Decidido 28-nov] En Piso ya existen como «Preparar para mañana»: ayuno, indicaciones, suspender anticoagulante (solo si lo toma) y antibiótico. [Decidido 29-nov]
4. Tiempos reales de quirófano: hora de entrada y de salida. [Aceptada en planeación §15] [Decidido 28-nov]
5. Equipo quirúrgico del día. [Aceptada en planeación §15]
6. **Cirugías sin hora de salida** [Decidido 30-nov, completo]:
   - La cirugía **pertenece a la guardia en la que entró**, salga cuando salga; se cuenta una sola vez.
   - En la **entrega de guardia** (1313) cuenta la hora de entrada del cierre. Mientras la urgencia sigue abierta, sale por la hora con que se registró. La que se suspendió no sale como operada hasta que se opera. Si el paciente ingresa ya operado y su cirugía entró en la guardia anterior, la siguiente entrega lo trae solo en ingresos.
   - **Todas las cirugías de la guardia salen en la entrega**, también dos del mismo paciente y las de quien no se internó. La que se cerró después de que su guardia entregara la enseña la siguiente, y dice a qué guardia pertenece. [Ángel, 26-dic; 1403] Detalle en `censo.md`, 13 ter.
   - **Tope de duración creíble: 6 horas**, configurable. Sin salida y dentro del tope: «En quirófano» (hora de entrada y tiempo transcurrido). Sin salida y pasado el tope: «Sin cierre registrado», y nace el pendiente «Registrar término de cirugía».
   - En la **entrega de guardia**, cada cirugía sin salida **que entró antes del relevo de las 07:00** pide una respuesta de un toque. Dentro del tope se entrega como en curso y se elige por qué sigue abierta (entró tarde, urgencia, complicación). Pasado el tope se pregunta «¿Ya terminó?»: «Sí» pide la hora de salida; «Sigue en quirófano» obliga a escribir el motivo.
   - *Precisión de la versión 2:* la entrega pregunta por lo que entró **antes del relevo (07:00)**, no antes de la hora de corte (09:00): una electiva que entra a las 08:00 es de la guardia que recibe y no se le pide a la que entrega. Las causas de «sigue en curso» son las tres decididas, sin «otro». [Diseño v2; revisión I1 y M5]
   - **El sistema nunca inventa una hora de salida.** No hay cierre automático. La salida capturada después queda marcada como tardía, con quién y cuándo. Las que sigan sin cierre aparecen en el tablero del jefe.
   - Estadística: conteo por guardia de entrada; duraciones solo con salida real; las de captura tardía se distinguen.
7. Dos «días» conviven y hay que enseñarlo claro: la guardia va de 07:00 a 07:00; el día estadístico de 0 a 24 h. Una cirugía que entra a las 02:00 es de la guardia de ayer y del día estadístico de hoy. [Decidido 30-nov] [Decidido 1-dic, indicadores]
8. **Alerta prioritaria:** si una cirugía programada ya pasó y no se registró ni como hecha ni como suspendida, le llega aviso al jefe para pedirle al médico que llene el formulario. [Ángel planeación, Adm. §4] A las 24 horas de la fecha programada. [Agregado de Claude por confirmar]

> **POR DECIDIR → P35 del cuestionario (§19)** (antes «N4»). Las «tres palomitas del día de la cirugía» (28-nov) y las cuatro tareas de «Preparar para mañana» (29-nov), ¿son lo mismo?

> **POR DECIDIR → P28 del cuestionario (§19)** (antes «25»). ¿Qué equipo quirúrgico se registra?

> **POR DECIDIR → P29 del cuestionario (§19)** (antes «26»). ¿Cuándo se anotan los residentes que entran?

> **POR DECIDIR → P30 del cuestionario (§19)** (antes «27»). ¿Se captura algo de anestesia?

> **POR DECIDIR → P24 del cuestionario (§19)** (antes «29»). ¿Qué horas se registran?

> **POR DECIDIR → P25 del cuestionario (§19)** (antes «30»). ¿Quién marca la entrada y la salida?

> **POR DECIDIR → P26 del cuestionario (§19)** (antes «31»). ¿Qué pasos se ven en el tablero?

> **POR DECIDIR → P44 del cuestionario (§19)** (antes «17f»). Tope de 6 horas: ¿uno solo, o más largo para cirugías de alta complejidad?

> **POR DECIDIR → P43 del cuestionario (§19)** (antes «17d»). Tarjetas nuevas del tablero del jefe: «Cirugías de hoy», «Suspendidas por reprogramar», «Sin cierre», «Huecos de la semana». ¿Cuáles y en qué orden?

### Criterios de aceptación (sección 7)

- «Entró a sala» a las 23:30 y «Salió» a la 01:10 del día siguiente: la cirugía cuenta para la guardia que entró a las 07:00 del primer día, y para el día estadístico del primero por su entrada.
- Una cirugía con entrada hace 5 h y sin salida dice «En quirófano · 5 h»; a las 6 h 1 min dice «Sin cierre registrado» y aparece el pendiente.
- La entrega de guardia no se puede cerrar sin responder cada cirugía abierta; pasada del tope y con «Sigue en quirófano», exige motivo.
- Una salida capturada al día siguiente queda marcada «registrada después», con quién y cuándo, y nunca se llena sola.
- Una programada de ayer sin cierre ni suspensión genera un solo aviso al jefe (no uno cada vez que corre la revisión).
- Con una cirugía «en sala», «Hoy en el piso» la muestra en «En quirófano» y las cuentas del día cuadran (total = por operar + en quirófano + realizadas; las suspendidas van aparte).
- Una electiva que entra a las 08:00 no aparece entre las preguntas de la entrega de las 07:00–09:00.
- Entrar a una sala con otra cirugía abierta muestra la pregunta «¿ya salió la anterior?» y deja continuar.
- Un programado para hoy que salió de la unidad aparece como choque en el tablero del día.

**Toques objetivo:** «Entró a sala», 1; «Salió de sala», 1; respuesta por cirugía abierta en la entrega, 1 (más la hora o el motivo cuando toca).

---

## 8. Cierre de cirugía

1. Reporte al salir, **en este orden**: ¿se realizó? → ¿fue la planeada? (sí: se copia; no: cuál se hizo) → ¿complicaciones? (no / sí con casillas + «otra» con texto) → sangrado transquirúrgico en ml → hora de inicio (precargada con la programada, editable) → hora de término → material → foto de la hoja de consumo. [Decidido 28-nov] La lista del 28-nov también pide **quién operó**: el cierre lo muestra precargado («Operó: Dr. X», el cirujano programado) y solo se toca si operó otro. [Decidido 28-nov, lista del cierre] [Diseño v2, la forma; revisión B2]
1 bis. **Quién operó y quién llenó el cierre son dos datos distintos.** El primero es obligatorio al cerrar como realizada y es el que usan Piso (médico tratante del posquirúrgico, «Cirugías realizadas», censo impreso) y la estadística por cirujano; el segundo solo dice quién capturó. Si cierra un residente, nada queda a su nombre como cirujano. [Diseño v2; revisión B2]
1 ter. **El día en que se operó es obligatorio**, y no cuesta un toque: sale precargado (la fecha programada; en urgencias, hoy; si hay hora de entrada, el día de esa hora). Las horas pueden faltar; el día no. Sin él la cirugía no saldría en el censo del día siguiente ni tendría mes para los indicadores. [Diseño v2; revisión B4]
2. **Obligatorios:** se operó, cirugía realizada, complicaciones y sangrado. Lo demás no detiene el guardado. [Decidido 28-nov]
3. Complicaciones del cierre: cardiopulmonar (infarto, TEP, etc.); sangrado mayor al esperado; lesión neurovascular; fractura o falla de material; anestésica; otra con texto. [Decidido 28-nov]
4. Sangrado mayor de 100 ml: el censo sugiere hemoglobina posquirúrgica. [Decidido 28-nov]
5. «Cirugía mayor» la marca el médico, sí o no (dispara la Hb de control). [Decidido 30-nov]
6. **Tipo de herida**: un toque, precargado «limpia con implante» si la cirugía lleva material. [Decidido 1-dic] [Indicadores: IN_AAS 02] El botón precargado se conserva tal como se decidió; por dentro llena **dos datos**: la clase de herida y «con implante» (así una contaminada con implante también tiene 90 días de seguimiento). Las clases que la auditoría de indicadores pide son cuatro: limpia, limpia-contaminada, contaminada y sucia o infectada; sin la segunda esos casos caerían en «limpia». El catálogo exacto lo confirma él. [Indicadores: auditoría del modelo, hallazgo 9] → P31
7. **Material usado**: el cierre muestra lo que se seleccionó antes de la cirugía y el médico dice si usó eso, en qué cantidad, o lo cambia. [Ángel planeación, Adm. §4] El principal alimentador del devengo es el médico. [Ángel planeación, Adm. §5] La **cantidad** se puede anotar desde el primer día (un texto corto por renglón mientras no haya catálogo; número por clave cuando lo haya). [Diseño v2; revisión I20 a]
8. **Foto de la hoja de consumo de enfermería** en el cierre, para cotejar cada cirugía con su hoja. [Ángel planeación, Adm. §4]
9. Opción «el enfermero va a llenar la hoja de consumo» en el formulario del médico. [Ángel planeación, Adm. §5] (El módulo de enfermería es del bloque Administrativo; aquí solo queda la casilla.)
10. Estadística es por **cirujano**: «más que el equipo, es el cirujano, porque prácticamente la cirugía es responsabilidad de él». El cierre guarda quién operó. [Ángel planeación §16]
11. El cierre es lo que dispara en Piso la **Rx de control**, la **Hb de control** y las **tres salidas** del operado (sección 16).
12. Si el inicio precargado no se corrige, el uso de quirófano y «quién se tarda más» salen falsos: la pantalla debe hacer notar que la hora es la programada y no una hora confirmada. [Indicadores: propuesta de primera tanda, hallazgo 3] De cada hora se guarda **cómo se obtuvo**: marcada con el botón en el momento, escrita después, o precargada sin tocar. Las precargadas se cuentan aparte en el uso de sala y en la estadística por cirujano. [Indicadores: auditoría del modelo, hallazgo 13]
12 bis. **Hb de control.** Lo decidido es que el censo la **sugiere** (cirugía mayor o sangrado mayor de 100 ml) [Decidido 28-nov] [Decidido 29-nov]; la versión 1 decía que «nace» sola, que es decir más de lo decidido. Hoy la sugerencia solo aparece si alguien elige la salida del paciente en Piso. En esta versión la produce **el cierre**, sin depender de dónde se elija la salida y sin duplicarse; si nace como pendiente o se queda en sugerencia lo decide él. [Diseño v2; revisión I2] → P33
13. El cierre no debe pasar de lo que una persona llena de corrido al salir de operar: los cuatro obligatorios arriba, lo demás precargado u opcional. [Decidido 28-nov, principio de fricción] [Agregado de Claude por confirmar, el conteo de abajo]

> **POR DECIDIR → P27 del cuestionario (§19)** (antes «32»). ¿Quién puede cerrar la cirugía?

> **POR DECIDIR → P31 del cuestionario (§19)** (antes «33»). El cuaderno preguntaba por dos toques («¿herida limpia?» y «¿se dejó implante?»); la decisión del 1-dic por la tarde los fundió en uno, «tipo de herida». Queda por confirmar el catálogo exacto.

> **POR DECIDIR → P32 del cuestionario (§19)** (antes «34»). ¿Dónde se elige la salida del paciente tras la cirugía (alta, prealta, en evolución)?

> **POR DECIDIR → P34 del cuestionario (§19)** (antes «15d»). Consumo de material en el cierre.

### Criterios de aceptación (sección 8)

- No se puede guardar el cierre sin los cuatro obligatorios; sí se puede sin horas, sin material y sin foto. Aun sin horas queda el **día** en que se operó y **quién operó** (los dos precargados).
- Cerrar como realizada una cirugía de un internado hace nacer la Rx de control; con sangrado de 150 ml o «cirugía mayor: sí», la Hb de control queda sugerida o nace (según P33), una sola vez, se elija la salida del paciente en el cierre o después en Piso.
- El tipo de herida sale precargado «limpia con implante» si la cirugía llevaba material y «limpia» si no; por dentro quedan la clase (limpia) y «con implante: sí».
- Cerrar dos veces (doble toque o reintento) no duplica nada.
- Cierra un residente una cirugía que operó el Dr. X: el censo de mañana dice que operó el Dr. X, y si ese paciente ingresa como posquirúrgico su tratante es el Dr. X.
- Una cirugía cerrada sin horas aparece al día siguiente en «Cirugías realizadas» (por su día) con la marca «sin hora».
- No se puede cerrar hoy como realizada una cirugía programada para la próxima semana: la app pide que el jefe la mueva a hoy o que se registre como fuera de programa.
- Un cierre marcado en el paciente equivocado se puede anular (sección 18) y desaparecen la Rx de control y lo demás que disparó.
- Las cirugías cerradas aparecen al día siguiente en «Cirugías realizadas» del censo con planeada contra realizada, quién operó, sangrado, complicaciones y material.

«Quién operó» y el día de la cirugía salen precargados y no suman toques en el caso normal.

**Toques objetivo (caso normal, se hizo lo planeado, sin complicaciones):** Sí · Sí · No · escribir el sangrado · material «lo planeado» · salida del paciente · Guardar = **7 toques más la cifra**. Tope aceptable: 8.

---

## 9. Suspensiones y bandeja

1. Cuando una cirugía programada no se realizó, el cierre pregunta «¿se suspendió?» y la **causa**, en cinco grupos («se quedan todos»): [Aceptada en planeación §8]
   1. **Material**: no llegó, el proveedor falló, llegó incompleto.
   2. **Paciente**: no llegó en ayuno, se descompensó, no suspendió la anticoagulación, le subió la presión, se arrepintió.
   3. **Valoración**: faltó la prequirúrgica, o interna lo rechazó a última hora.
   4. **Recursos del hospital**: no hubo quirófano, no hubo anestesiólogo, no hubo cama de recuperación, faltaron insumos.
   5. **Fuerza mayor**: una urgencia desplazó a la programada.
2. **Suspendida = la que se cae el mismo día**, con causa. Mover la fecha con anticipación es reprogramación. [Decidido 1-dic] Por la regla del día (sección 5.4, punto 25 bis), toda cirugía que llega a su fecha y no se opera queda como suspensión **con su causa**.
   **Qué cuenta en la estadística** [Ángel, 30-dic: «Sí, sin preguntar»]. Lo decide la base al suspender o cancelar, con una sola regla, y todos los conteos leen ese dato (1529):
   - **Cuenta** toda la programada que se cae en su día o después, por QR o a mano, llegara o no a quirófano. También «No se presentó» y la cancelada en su día.
   - **No cuenta** la que se cae antes de su día (aunque se haya cerrado como suspendida), la que quita el egreso, sea del día que sea, la defunción ni las urgencias.
   - El día es el de la zona horaria del servicio. Deshacer un cierre o un egreso regresa también este dato.
   - No se pregunta «¿Ya estaba en quirófano?». El estado, «Suspendidas» y «Reprogramar» no dependen de si cuenta.
3. La reprogramación **no es inmediata**: «primero ver la causa». Si fue por medicina interna hay que pedir la valoración; si fue por material hay que pedir material. [Ángel planeación §8]
4. Las suspendidas quedan en **una bandeja «que esté recordando continuamente»**, con la razón. [Ángel planeación §8]
5. Desde ahí se reprograma «y ya no tenga que llenar todo lo que llenó la vez pasada, simplemente que lo agregue a la programación». [Ángel planeación §8]
6. Cada suspendida muestra **qué le falta** (esperando material, esperando valoración) y **parpadea** si lleva mucho tiempo. [Aceptada en planeación §8] A los 7 días. [Agregado de Claude por confirmar, §19.4] **Choque entre dos cosas suyas:** el 29-nov decidió que «nada parpadea ni late de forma continua». La maqueta del día de quirófano la enseña con **marca fija**; se le pregunta cuál vale. → P53
7. El motivo de suspensión queda ligado al paciente. [Aceptada en planeación §8]
8. **Mapa de calor de suspensiones** por día y por causa. [Aceptada en planeación §8] (Se entrega con la estadística, sección 15.)
9. **No se avisa automáticamente al paciente** después de una suspensión: genera inconformes. [Ángel planeación §8]
10. Para pacientes de consulta externa con Telegram o correo: avisar «con una razón leve» y que «acuda con su médico tratante». **Quedó en pausa**: «necesito pensar bien ese flujo». No se construye hasta que lo decida. [Ángel planeación §8]
11. Autoconsulta del familiar: cirugía suspendida se informa **sin motivo**: suspendida, pendiente de reprogramación, acuda con su médico tratante. Programada: fecha tentativa con la leyenda de sujeta a cambios. [Decidido 28-nov] (La autoconsulta es del bloque Administrativo; aquí solo se fija el dato que leerá.)
12. La **defunción** del paciente no cuenta como suspensión en el indicador: debe poder distinguirse. [Indicadores: CUMAE 14]
13. Cada fecha que se le dio a una cirugía cuenta por separado: suspendida dos veces son dos. [Indicadores: CUMAE 14, duda 2] [Agregado de Claude por confirmar]
14. **Se suspendió y además ya no se va a operar** (el paciente ya no quiso, alta voluntaria, se trasladó): se cancela con su motivo, y la cirugía no entra a la bandeja. Si es en su día o después, **cuenta en la estadística**; **con anticipación** (fecha futura o sin fecha), no. La defunción y lo que quita el egreso nunca cuentan (punto 2). [Diseño v2; auditoría de indicadores 4; revisión B6; P48 resuelta por Ángel, 30-dic]
15. **Qué pasa en el censo al suspender.** El paciente de piso **deja de estar «Programado»**, vuelve al estado que le toque (listo o recién ingresado; o el que tenía, si era una segunda cirugía) y **renace «Programar cirugía»** con su antigüedad original. Esto es un cambio a Piso: en la versión 1 se daba por hecho y no ocurría. Lo mismo al desprogramar y al cancelar. [Diseño v2; revisión B1]
16. **Suspender nunca falla.** Si la causa deja algo por resolver (valoración, material, laboratorios), eso se guarda en la suspensión y se ve en la bandeja de inmediato; en Piso se refleja como «condicionado» en cuanto el pendiente de programar existe. [Diseño v2; revisión I13]
17. **Egreso con cirugía pendiente (ya no es pregunta: es necesidad).** Hoy el egreso no toca las cirugías y quedaría una «programada» de alguien que ya no está. Regla: (a) con fecha **futura**: se quita de la programación y se avisa al jefe; (b) con fecha **de hoy**: también se quita y queda cancelada, y no cuenta en la estadística; si su hora ya pasó y nadie la cerró, primero se cierra; (c) **sin fecha**: la que esperaba en la cola se cancela, y la **ya suspendida** deja de esperar; (d) **en sala**: el egreso por defunción primero pide cerrar la cirugía (P42); (e) **deshacer el egreso devuelve todo** a como estaba. [Diseño v2; revisión I4; Ángel, 26 y 30-dic; lo que vale está en `quirofano.md`, «Egresar a un paciente con cirugía programada»]
18. **Todo lo que se marca se puede deshacer** si fue un error: una suspensión, una cancelación, una baja. La tabla completa está en la sección 18. [Diseño v2; revisión B8] → P21
19. Causas que se agregan al catálogo de fábrica y **no las dijo él** (se confirman en P52): «no alcanzó el tiempo (se alargó la anterior)», en recursos; «egresó antes de operarse», en paciente; y «no se presentó», en paciente, que es además la pregunta P60 de consulta externa. Las demás son las que dijo en planeación. [Agregado de Claude por confirmar; revisión I17 y M7]
20. Si se cae **todo un turno** (se cierra la sala, contingencia), suspender una por una son muchos toques: se propone una acción «suspender las de este turno» con una sola causa. [Diseño v2; revisión §7] → P51

> **POR DECIDIR → P45 del cuestionario (§19)** (antes «39»). ¿Quién registra la suspensión y su causa?

> **POR DECIDIR → P46 del cuestionario (§19)** (antes «40»). ¿Qué pasa con el paciente de piso suspendido?

> **POR DECIDIR → P47 del cuestionario (§19)** (antes «41»). Al suspender a un paciente ya preparado, ¿nace el pendiente «Reiniciar dieta y medicamentos suspendidos»?

> **Resuelto por Ángel, 30-dic (P48, antes «43»):** «cancelada» y «suspendida» van aparte, y la cancelada en su día también cuenta en la estadística (punto 2).

> **POR DECIDIR → P49 del cuestionario (§19)** (antes «44»). Laboratorios que vencen con el paciente ya programado (pendiente de la entrevista 4).

> **Resuelto en el diseño (antes «N6»):** el egreso con cirugía pendiente se atiende siempre (punto 17). Lo único que queda por decidir es qué pasa con la solicitud del que se va de alta para operarse después. → **P50 del cuestionario (§19)**

### Criterios de aceptación (sección 9)

- Suspender una cirugía de hoy pide grupo y causa; la cirugía sale del día, entra a la bandeja con su causa y lo que falta, **el paciente de piso deja de verse «Programado» en el censo**, vuelve a la cola y renace «Programar cirugía» con su antigüedad original.
- Intentar «suspender» una cirugía de pasado mañana ofrece moverla o quitarla de la programación, no suspenderla. Intentar «mover» o «quitar» una de hoy ofrece suspenderla.
- Desde la bandeja, reprogramar conserva procedimiento, lado, material, cirujano y notas; solo se elige el hueco.
- A los 8 días en la bandeja el renglón parpadea (con el umbral de fábrica).
- Una suspendida por defunción no entra al numerador del porcentaje de suspensión.
- Cancelar hoy una de hoy porque el paciente ya no quiso **sí** cuenta, y la cirugía queda cancelada fuera de la bandeja. Egresarlo hoy sin operarse no cuenta.
- Suspender por «faltó la valoración» a un paciente con laboratorios vencidos no falla: la bandeja muestra «esperando valoración» desde ese momento.
- Dar de alta a un internado con cirugía para pasado mañana la quita de la programación y avisa al jefe; deshacer el alta la regresa a su lugar.
- Una suspensión marcada al paciente equivocado se deshace (quien la marcó, enseguida; después el jefe): la cirugía vuelve a su lugar de hoy, el censo vuelve a «Programado» y la suspensión no cuenta.
- No sale ningún mensaje hacia el paciente.

**Toques objetivo:** suspender, **3** (Suspender → grupo → causa); reprogramar desde la bandeja, 3.

---

## 10. Urgencias fuera de programa

1. Las cirugías de urgencia entran fuera de programa, **por un camino rápido**, y **igual quedan registradas**. [Aceptada en planeación §15]
2. No se les reserva hueco; la urgencia desplaza a lo programado y eso es causa de suspensión por fuerza mayor. [Decidido 1-dic] [Aceptada en planeación §8]
3. En festivo solo hay urgencias. [Decidido 1-dic]
4. Se registran las nocturnas como nocturnas (no se finge que son vespertinas). [Decidido 1-dic]
5. Las urgencias no entran a los indicadores de oportunidad ni de suspensión; sí cuentan en el uso de salas y en cirugías por sala. [Indicadores: CAISN 09, CAISN 11, CUMAE 14]
6. El ingreso posquirúrgico de Piso debe quedar ligado a su cirugía registrada: hoy se puede ingresar un posquirúrgico indicando solo al cirujano, y ese paciente queda sin cirugía en el sistema. [Hallazgo del cuaderno §6.1.9; se corrige en este bloque]
7. La urgencia guarda su **motivo** (texto corto), que la entrega de guardia debe mostrar. [Decidido 30-nov, regla 3 de cirugías sin salida] [Diseño v2; revisión I8 c]
8. **Paciente equivocado o duplicado.** A las 3 a.m. un NSS mal tecleado crea a otra persona y la urgencia queda huérfana. Dos remedios: el registro rápido acepta **sin NSS** (nombre y diagnóstico bastan; el NSS se completa después) y existe **«Corregir paciente de la cirugía»** (solo el jefe, con rastro). [Diseño v2; revisión I8 a]
9. **El paciente ya tenía solicitud o fecha.** Al registrar la urgencia, si ese paciente ya está en la cola o programado, la app lo enseña y pregunta «¿es esta misma cirugía?». Así no quedan dos cirugías vivas del mismo paciente. [Diseño v2; revisión I8 b] → P39
10. **Otra sala.** Una urgencia puede operarse en un quirófano que no es del servicio (el de urgencias, el de otro servicio): el registro ofrece «otra sala». Esas no cuentan en el uso de las salas del servicio. [Indicadores: auditoría del modelo, hallazgo 15] → P40
11. Una reintervención el mismo día se registra como urgencia **ligada a la primera cirugía**, para verla junto a sus complicaciones. [Diseño v2; revisión §7]

> **POR DECIDIR → P36 del cuestionario (§19)** (antes «35»). ¿Cuándo se registra la urgencia?

> **POR DECIDIR → P38 del cuestionario (§19)** (antes «36»). Si la urgencia tumba una programada.

> **POR DECIDIR → P37 del cuestionario (§19)** (antes «37»). Paciente operado de urgencia que no estaba en el censo.

### Criterios de aceptación (sección 10)

- A las 03:00 un residente registra «Entró a quirófano» de un paciente que no está en el censo con nombre, NSS, diagnóstico, qué se hará y quién opera; aparece «En quirófano» en el tablero y en la entrega de las 07:00.
- Al cerrarla se ofrece «Ingresar a piso» con los datos puestos, y el ingreso queda ligado a esa cirugía.
- Marcar que desplazó a una programada deja a esa en la bandeja con causa «fuerza mayor: urgencia» y el enlace a la urgencia.
- La urgencia no aparece en el denominador de suspensión ni en oportunidad.
- La entrega de las 07:00 muestra el motivo de la urgencia.
- Registrar una urgencia de un paciente que ya está en la cola pregunta si es la misma; al decir que sí, no hay dos cirugías.
- Una urgencia registrada en «otra sala» no suma minutos al uso de salas del servicio.
- Una urgencia creada por error se anula (sección 18) y desaparece del tablero, de la entrega y de toda estadística.

**Toques objetivo:** «Entró a quirófano» de un paciente del censo, 4; de uno que no está, 4 más nombre, NSS y diagnóstico.

---

## 11. Consulta externa

1. «Todos los servicios quirúrgicos tienen una agenda de programación por consulta externa»: los médicos de consulta externa también mandan programar. Antes se resolvía con Google Forms y hojas de cálculo. **«Tiene que estar sí o sí integrado.»** [Ángel planeación §5]
2. Campos del formulario: número de afiliación; nombre; diagnóstico; edad; si ya tiene **valoración preoperatoria** («algo importantísimo»); **tipo de incapacidad** (riesgo de trabajo, enfermedad general, prolongada o no); si es **prioritario o puede esperar**; **fecha de inicio de la incapacidad**; y el **material de osteosíntesis** que elige el médico. [Ángel planeación §5]
3. Con la fecha de inicio se cuentan los días de incapacidad, en **días naturales**; aviso al acercarse a 100 días («lleva 80», «lleva 90»). [Ángel planeación, Adm. §1] (El apartado de incapacitados prolongados y el COCOIT son del bloque Administrativo; aquí nace el dato. Las incapacidades se quitaron del censo el 30-nov, pero se conservan en la solicitud de externa porque ordenan la cola.)
4. Lo llena el propio médico. Sirve para saber de quién es cada paciente y sacar estadística por médico: quién programa más, quién menos, quién tiene más riesgos de trabajo. [Ángel planeación §5]
5. En planeación: **enlace público, sin logueo**, donde el médico elige su nombre de una lista desplegable, y que se pueda **agregar a la pantalla de inicio** del celular. [Ángel planeación §5] **El cuaderno propone otra cosa y él aún no decide (pregunta 45).** No se da por bueno ninguno de los dos caminos.
6. Concertada o no concertada: en consulta externa **sí se pregunta**, un toque, **con una explicación sencilla de qué significa y para qué se usa**. [Decidido 1-dic] [Indicadores: CUMAE 11]
7. Dos rutas del paciente externo, «puede ser ambos»: **ambulatoria** (se va el mismo día: quiste sinovial, túnel del carpo, retiro de material, curación simple en quirófano) y **con ingreso** («regularmente la mayoría»: fracturas, «cirugías no recientes», cualquiera con incisión grande). [Ángel planeación §6]
8. El día de la cirugía la app pregunta si el paciente ingresa a piso o es ambulatorio. [Agregado de Claude por confirmar, §19.3]
9. El paciente de consulta externa que ingresa conserva al médico que lo mandó programar; no entra al rol de tratante. [Decidido 28-nov]
10. Preferencias de material por cirujano guardadas **en el teléfono de cada quien** (los materiales que ha escogido), para ahorrar las cuentas por cirujano. En **segundo plano**. [Ángel planeación §17]
11. Los indicadores de consulta externa (consultas por hora, subsecuencia, oportunidad de la consulta) quedan **fuera de la plataforma**. [Decidido 1-dic] La oportunidad **quirúrgica** del paciente externo sí se mide (sección 16).

> **POR DECIDIR → P54 del cuestionario (§19)** (antes «45»). ¿Por dónde solicita el médico de consulta externa?

> **POR DECIDIR → P55 del cuestionario (§19)** (antes «46»). Campos de la solicitud.

> **POR DECIDIR → P56 del cuestionario (§19)** (antes «47»). ¿El médico propone fecha?

> **POR DECIDIR → P57 del cuestionario (§19)** (antes «48»). ¿Cuánto protocolo se pide del externo?

> **POR DECIDIR → P58 del cuestionario (§19)** (antes «49»). ¿Cuándo entra al censo el externo con ingreso?

> **POR DECIDIR → P59 del cuestionario (§19)** (antes «50»). ¿Y el ambulatorio?

> **POR DECIDIR → P60 del cuestionario (§19)** (antes «51»). El externo no se presentó.

### Criterios de aceptación (sección 11)

- El médico solicitante llena la solicitud en su teléfono **por el camino que se decida en P54** (su acceso de siempre, o el enlace público con lista de nombres que dijo en planeación) y el paciente aparece en la cola con etiqueta «externa», su prioridad y sus días de espera. *Ni el modelo ni el plan dan por elegido ninguno de los dos caminos.*
- El campo «concertada» trae una explicación de una línea al tocarlo.
- Un paciente con riesgo de trabajo queda arriba de uno de enfermedad general, y este arriba de un ambulatorio sin incapacidad, salvo que el jefe reacomode.
- Con fecha de inicio de incapacidad de hace 85 días, el renglón dice «85 días de incapacidad».
- El ambulatorio operado no aparece en el censo ni mueve la ocupación.

**Toques objetivo:** solicitud de externa completa, 12 o menos, más lo que se escribe (NSS, nombre, diagnóstico, material).

---

## 12. Material y proveedor

*Depende de los Exceles de contratos, que el Dr. Ancona aún no entrega. Hasta entonces vale la sección 5, punto 11 (texto libre con estado).*

1. El material se rige por un manual y por el contrato. Cada material trae una **clave**, y con esa clave cobra el proveedor, no con el nombre. [Ángel planeación §12]
2. El problema: el traumatólogo conoce «la placa semitubular», pero en el catálogo es la del folio «00.02.3». [Ángel planeación §12]
3. Va a conseguir el catálogo completo de los contratos anuales y precargarlo **todo**. Antes de subirlo se analiza para estandarizar: «hay muchos nombres de materiales duplicados o claves diferentes que son el mismo equipo». [Ángel planeación §12]
4. **Plantillas por cirugía** (ejemplo: tobillo con placa semitubular, código tal, tantos orificios, y tornillo cortical, código tal, tantos). [Ángel planeación §12] [Aceptada en planeación §12]
5. El doctor escribe en lenguaje ortopédico («quiero un tornillo cortical») y el catálogo **detecta el código y lo imprime con el código**. Al proveedor le va el nombre y la clave. [Ángel planeación §12]
6. La app sugiere las coincidencias y el médico confirma cuál es, en vez de adivinar. [Agregado de Claude por confirmar, §19.7]
7. Como el contrato se actualiza, debe haber **forma fácil de actualizar la tabla**: arrastrar los documentos, o convertirlos a un formato que la app lea. [Ángel planeación §12] (La carga es de archivos que él entrega; no se lee de ningún sistema del Instituto.)
8. Al programar, con el material ya seleccionado, opción de **enviar el borrador de la programación al proveedor por correo**. El proveedor contesta si tiene el material. [Ángel planeación §13]
9. Idealmente, una parte de la plataforma donde el proveedor entra y **palomea** la lista: «esto sí, esto sí, esto no lo tengo». [Ángel planeación §13]
10. Si no tiene, el jefe se entera mucho antes y corrige la programación o cambia el material, «porque siempre tenemos varias opciones». [Ángel planeación §13]
11. Versión ligera: enlace único por programación, sin cuenta para el proveedor, que caduca a los 7 días o al responder; correo con Resend. [Agregado de Claude por confirmar, §19.8] **Es una forma de cumplir el punto 9, no su reemplazo:** lo que él pidió es que el proveedor entre y palomee; si eso se hace con enlace único o con cuenta lo decide él. → P74
12. Contratos, precios y devengo son del bloque Administrativo (Adm. §4); aquí solo se deja el consumo anotado en el cierre.

> **POR DECIDIR → P71 del cuestionario (§19)** (antes «15a»). ¿Quién pide el material y con cuántos días?

> **POR DECIDIR → P72 del cuestionario (§19)** (antes «15b»). El proveedor dice «no tengo».

> **POR DECIDIR → P73 del cuestionario (§19)** (antes «15c»). Lo que escribe el médico no está en el catálogo.

### Criterios de aceptación (sección 12)

Se escriben con el catálogo real en la mano. Mínimos ya comprobables: escribir «tornillo cortical» devuelve sus coincidencias con clave; la hoja imprime nombre y clave; el enlace del proveedor muestra solo el material de esa cirugía, sin datos clínicos del paciente, y deja de servir al responder o a los 7 días.

---

## 13. Hojas impresas

1. «Toda la aplicación tiene que tener formatos imprimibles.» [Ángel planeación §10]
2. Las hojas quirúrgicas oficiales las imprime PHEDS; Argus no las imprime. [Ángel planeación §10]

### 13.1 Hoja de programación del día (puente manual)

3. Reporte de las cirugías programadas: paciente, diagnóstico, cirugía planeada, material por paciente y «lo necesario para llenar el formulario directamente en PHEDS». El jefe programa, imprime la hoja y se la da al residente para que la capture: «solamente va a tener que copiarlo». [Ángel planeación §10]
4. En **PDF**, para mandarlo por WhatsApp o darlo en físico. [Ángel planeación §10]
5. **Una por día, agrupada por sala y turno**, con paciente, NSS, cama, diagnóstico, cirugía, cirujano (nombre completo y matrícula), material y avisos (alergias, anticoagulante). [Decidido 1-dic] [Ángel planeación §7] Falta que él dicte **qué datos exactos copia el residente** al formato del hospital (nosotros no lo podemos ver ni consultar): la maqueta de la hoja propone columnas, no las confirma. → P14
6. Es solo para leer y copiar a mano: nada importable, nada «listo para pegar campo por campo», ningún envío a otro sistema. [CLAUDE.md, frontera]
7. Lleva hora y versión de la publicación (sección 6). [Propuesta: por decidir, ronda 16, pregunta 16b]

### 13.2 Hoja por cirugía

8. Por cada cirugía, una hoja con el nombre del paciente, el procedimiento «y todo, inclusive con **logos institucionales**», que se **anexa al expediente**. Los logos los sube el jefe. [Ángel planeación §11]
9. Lleva un **QR** que el médico o el residente escanea para abrir directo el formulario de conclusión de esa cirugía, sin entrar a la plataforma ni loguearse. [Ángel planeación §11] **El cuaderno propone dejar el QR para después y él aún no decide (pregunta 16c).**
10. Lleva un **código de barras** que el enfermero escanea con un lector barato en una computadora de quirófano, para llenar su hoja de consumo. [Ángel planeación §11 y Adm. §5]
11. El QR deja de servir al cerrarse el formulario. [Agregado de Claude por confirmar, §19.6]
12. La plantilla de esta hoja ya existe con datos de demostración; hay que conectarla a datos reales y aceptar los turnos nocturno y de jornada acumulada. [Decidido 28-nov]

### 13.3 Informes

13. Informes de la programación de los **próximos cinco días** o del **próximo mes**, con días, horarios, nombre del paciente y número de afiliación. [Ángel planeación §10]

### 13.4 Otros impresos

14. Por «toda la aplicación tiene que tener formatos imprimibles» [Ángel planeación §10], además de las hojas: la **cola quirúrgica**, la **bandeja de suspendidas**, la **lista de espera** y la **Agenda de la semana** tienen su PDF sencillo para leer. Misma frontera: nada importable ni listo para pegar en otro sistema. [Diseño v2; revisión I20 c]

> **POR DECIDIR → P75 del cuestionario (§19)** (antes «16c»). Hoja por cirugía con QR.

> **POR DECIDIR → P76 del cuestionario (§19)** (antes «16d»). Informes de 5 días y del mes.

### Criterios de aceptación (sección 13)

- La hoja del día de una fecha con dos salas y dos turnos sale en un PDF agrupado por sala y turno, en el orden programado, con la hora calculada, y con nombre completo y matrícula de cada cirujano.
- Alergias y anticoagulante se ven en cada renglón que los tenga.
- La hoja dice su versión y hora; una tentativa lo dice en grande.
- El PDF no trae campos de formulario, enlaces de envío ni formato de importación.
- Se puede reimprimir la versión publicada de un día pasado.

**Toques objetivo:** imprimir la hoja del día, 2.

---

## 14. Avisos

1. La plataforma debe tener un sistema de avisos «similar al de Spinus» para cosas importantes que van a suceder; llegan **también por Telegram**. El servicio «se rige por quincenas». [Ángel planeación, Adm. §3]
2. Telegram se construye al final de toda la app; mientras tanto los avisos viven dentro de Argus (tablero y campana). [Decidido 29-nov]
3. **Aviso al paciente de su cirugía**, con instrucciones de ayuno y qué suspender. [Aceptada en planeación §14] Por **Telegram** o correo, **no por WhatsApp**. Al programar se le indica que se le puede avisar por esos medios. Trabajo social igual avisa; el de la plataforma es un extra. [Ángel planeación §14] No se construye hasta que exista Telegram y se decidan texto y anticipación (no se habló, §20.10).
4. No se avisa automáticamente al paciente de una suspensión (sección 9). [Ángel planeación §8]
5. Avisos internos del bloque (cada uno una sola vez por hecho, sin repetirse):

| Aviso | A quién | Cuándo | Origen |
|---|---|---|---|
| Cirugía programada que pasó sin cierre ni suspensión | Jefe | 24 h después de la fecha; lleva directo a «cerrar» o «suspender», y mientras exista el mes no se da por cerrado | [Ángel planeación, Adm. §4] · plazo [Agregado de Claude por confirmar] |
| Cirugía «Sin cierre registrado» (pasó el tope) | Guardia y jefe | Al pasar 6 h | [Decidido 30-nov] |
| Suspendida con muchos días en la bandeja | Jefe | 7 días | [Aceptada en planeación §8] · plazo [Agregado de Claude por confirmar] |
| Médico con ausencia próxima («buscar suplencia») | Jefe | Una quincena antes | [Ángel planeación, Adm. §2 y §3] · [Propuesta: por decidir, ronda 13, pregunta 55] |
| Médico ausente con cirugías ya programadas | Jefe | Al capturar la ausencia | [Propuesta: por decidir, ronda 13, pregunta 54] |
| Guardia bajo el mínimo de residentes | Jefe | Al abrir el tablero, próximos 60 días | [Decidido 1-dic, vacaciones] |
| Laboratorios que vencen con paciente programado | Guardia y jefe | 3 días antes | [Propuesta: por decidir, ronda 10, pregunta 44] |
| Día lleno sin margen para urgencias | Jefe | Al programar | [Decidido 1-dic] |
| Externo cerca de 20 días hábiles de espera | Jefe | Semáforo en la cola | [Decidido 1-dic] |
| Paciente cerca de incapacidad prolongada (80, 90, 100 días) | Jefe | Diario | [Ángel planeación, Adm. §1] (bloque Administrativo) |
| Material sin confirmar a N días de la cirugía | Jefe | 3 días antes | [Propuesta: por decidir, ronda 15, pregunta 15a] |
| Programación de mañana sin publicar | Jefe | 13:00 de la víspera | [Agregado de Claude por confirmar] |
| Egreso de un paciente con cirugía programada | Jefe | Al egresar | [Diseño v2; revisión I4] |
| Cirujano dado de baja con cirugías futuras | Jefe | Al darlo de baja | [Diseño v2; revisión I10] |
| Se quitó una sala-turno o se cambió un turno con cirugías ya programadas | Jefe | Al cambiar la configuración | [Diseño v2; revisión I10] |
| Programado para hoy que está fuera de la unidad, sin cama o en otro servicio | Guardia y jefe | El día de la cirugía | [Diseño v2; revisión §7] |
| Quinto periodo vacacional del año de un médico de base | Jefe | Al capturarlo | [Ángel planeación, Adm. §2] |

### Criterios de aceptación (sección 14)

- Cada aviso aparece una sola vez por hecho aunque la revisión corra muchas veces, y desaparece cuando el hecho se resuelve.
- Ningún aviso sale de Argus hacia un paciente o un proveedor en estas tandas.
- Los avisos de un servicio no aparecen en otro.

---

## 15. Estadística

1. «Necesito tener estadísticas por cirujano»: qué cirugías hace cada uno, quién opera más, quién suspende más, quién se tarda más operando. [Ángel planeación §16]
2. Estadística por médico solicitante en consulta externa: quién programa más, quién menos, quién tiene más riesgos de trabajo. [Ángel planeación §5]
3. **Resumen semanal de productividad quirúrgica**: cirugías hechas, suspendidas y por qué, tiempos de quirófano. [Aceptada en planeación §15]
4. **Mapa de calor de suspensiones** por día y por causa. [Aceptada en planeación §8]
5. Lista de espera histórica con días de espera. [Aceptada en planeación §15]
6. Número de reprogramaciones y de cambios tardíos, aparte de las suspensiones. [Decidido 1-dic, indicadores]
7. Porcentaje de fracturas de cadera operadas en menos de 48 horas. [Agregado de Claude por confirmar, §9] Se rotula «desde la llegada a urgencias hasta la **entrada a sala**» y hereda un defecto conocido de Piso: la hora de llegada se puede corregir después (auditoría de cierre de Piso, hallazgo 6).
8. Expediente del médico: días quirúrgicos, vacaciones y su estadística de cirugías, suspensiones y conflictos, todo junto. [Aceptada en planeación, Adm. §2] (Lo de conflictos es del bloque Administrativo y solo lo ve el jefe.) **Se construye en la tanda 7**, con la estadística por cirujano; en la versión 1 no tenía tanda.
9. El manual no trae indicadores por médico: la estadística por cirujano es tablero interno y no se presenta como indicador oficial. [Indicadores: propuesta de primera tanda, hallazgo 4]

> **POR DECIDIR → P77 del cuestionario (§19)** (antes «17c»). Estadística por cirujano, ¿quién la ve?

> **POR DECIDIR → P79 del cuestionario (§19)** (antes «Indicadores, pregunta 1»). «Top médico del mes»: ¿qué lo define?

### Criterios de aceptación (sección 15)

- Con los datos de demostración, el resumen de la semana cuadra a mano: de las fechas dadas para esa semana, realizadas + suspendidas + movidas o quitadas con anticipación + sin registrar = programadas.
- Las duraciones por cirujano usan solo cirugías con salida real y distinguen las de captura tardía.
- El mapa de suspensiones de un mes muestra cada día con su número y, al tocarlo, las causas.

---

## 16. Lo que alimenta a Piso y a Indicadores

### 16.1 A Piso (ya construido del lado de Piso; hoy solo funciona con datos sembrados)

| Lo que Piso espera | Quién lo produce en este bloque |
|---|---|
| Estado **«Programado»** del paciente | Dar fecha (sección 5). Lo pone solo la programación. [Decidido 28-nov] |
| El pendiente **«Programar cirugía»** se cierra solo | Dar fecha. Si la cirugía se suspende, se quita o se cancela, **el paciente deja de estar «Programado»** y el pendiente renace con su antigüedad original. [Decidido 30-nov] |
| **«Preparar para mañana»** | Las cirugías programadas para el día siguiente; si la fecha cambia, se reinicia. [Decidido 29-nov] |
| **Cirugías de hoy** en «Hoy en el piso» y en el tablero | Por operar, **en quirófano**, realizadas y suspendidas del día; incluye al paciente externo y deja fuera al egresado. [Decidido 29-nov] |
| **«Cirugías realizadas»** del censo del día siguiente, en pantalla y en el impreso | El cierre (sección 8), con **quién operó** (no quién llenó el cierre) y ubicada por el día en que se operó aunque falten las horas. [Decidido 28-nov] |
| **Rx de control** automática | El cierre como realizada. [Decidido 30-nov] |
| **Hb de control** (cirugía mayor o sangrado mayor de 100 ml) | El cierre: sangrado y «cirugía mayor»; la sugiere o la crea el propio cierre (P33). [Decidido 28-nov] [Decidido 29-nov] |
| **Tres salidas** del operado (alta, prealta, en evolución) | El cierre o Piso (pregunta 34). [Decidido 28-nov] |
| **Ingreso posquirúrgico** con el cirujano como tratante | Ligado a la cirugía registrada, incluida la de urgencia; el tratante es **quien operó**. [Decidido 29-nov] |
| **Entrega de guardia**: cirugías realizadas, suspendidas y sin salida | Secciones 7 y 9. [Decidido 28-nov] [Decidido 30-nov] |

Regla de obra, **corregida**: la versión 1 decía «nada de esto se rehace en Piso; el bloque escribe los mismos datos que Piso ya lee». No es cierto del todo, y creerlo habría dado datos falsos. Piso **sí se toca**, en lugares contados, cada uno con su prueba de regresión (lista completa en el modelo §13):

| Toque a Piso | Por qué | Tanda |
|---|---|---|
| El paciente deja de estar «Programado» al suspender, quitar o cancelar | Si no, la suspendida se ve «Programado» y «Programar» no renace | 1 |
| «Cirugías de hoy», «Preparar para mañana» y la fecha programada del censo leen la programación (no la fecha suelta) | La fecha suelta no sabe de externos ni de suspensiones | 1 |
| «En quirófano» en Hoy en el piso, en la entrega y en las cuentas | Si no, la cirugía desaparece justo mientras ocurre | 2 |
| «Quién operó» sale del cirujano, no de quien cerró (ingreso posquirúrgico, censo, impreso, ficha) | Si no, operó «el residente» | 2 |
| Las realizadas se ubican por el día en que se operó | Un cierre sin horas no saldría | 2 |
| La entrega pregunta por las cirugías abiertas que entraron antes del relevo | Decisión del 30-nov | 2 |
| El ingreso posquirúrgico exige su cirugía | Hoy puede quedar sin ella | 2 |
| El egreso (y deshacer el egreso) atiende las cirugías pendientes | Hoy no las toca | 3 |
| Ausencias: los demás solo ven «ausente»; suplencias en la cobertura | Decisiones del 1-dic | 0 y 5 |

### 16.2 A Indicadores

Regla: todo lo que Argus puede calcular se calcula solo; es siempre la **versión del servicio**, no la cifra oficial del hospital. [Decidido 1-dic]

| Indicador | Qué debe capturar este bloque | Ficha |
|---|---|---|
| Uso del tiempo de quirófano en días hábiles | Entrada y salida de sala (o inicio y fin) de cada cirugía y **cómo se obtuvo cada hora**; sala en la que de verdad se operó (u «otra sala»); salas-turno que el servicio tuvo cada día, con su tramo; festivos | [Indicadores: CAISN 09 / CUMAE 15] |
| Uso de quirófano en fin de semana | Lo mismo, sábados y domingos | [Indicadores: CUMAE 13] |
| Cirugías por sala al mes | Cirugías cerradas como realizadas y salas asignadas | [Indicadores: CUMAE 12] |
| Oportunidad quirúrgica a 20 días hábiles | Fecha de solicitud, **día en que se operó** (obligatorio), motivo de cancelación (P80), concertada o no, origen (para excluir urgencias), festivos | [Indicadores: CAISN 11 / CUMAE 11] |
| Suspensión de cirugías electivas | Cada fecha dada con su desenlace (por la regla del día, la de hoy o pasada solo termina realizada o suspendida), la causa y si cuenta como suspendida (sección 9.2, punto 2); las que pasaron su día sin registro se muestran como «N sin registrar» y el mes no cierra | [Indicadores: CUMAE 14] |
| Infección de sitio quirúrgico en cirugía limpia | Clase de herida al cierre (cuatro clases) y «con implante» aparte; registro de infección ligado a la cirugía, también después del egreso; la que llega operada **de otra unidad** se registra sin cirugía y no cuenta; seguimiento 30 días, 90 con implante; la anota el médico tratante | [Indicadores: IN_AAS 02] [Decidido 1-dic] |
| Infecciones por 1,000 días estancia | Registro de toda infección **adquirida durante la atención** (el botón dice «infección nosocomial»; avisa, sin impedir, si se detecta a menos de 48 h del ingreso), con su tipo; cada episodio cuenta; la de sitio quirúrgico se liga a su cirugía | [Indicadores: IN_AAS 01] [Decidido 1-dic] |

> **POR DECIDIR → P78 del cuestionario (§19)** (antes «17e»). Seguimiento de infección de un paciente ya egresado.

### Criterios de aceptación (sección 16)

- Con solo usar el bloque (sin datos sembrados), el censo muestra «Programado», «Preparar para mañana» y «Cirugías realizadas» correctamente.
- Las pruebas de Piso que ya existen siguen pasando; donde este bloque cambia a propósito una lectura de Piso (tabla de arriba), la prueba vieja se ajusta en la misma entrega y se dice cuál y por qué.
- Los cinco lugares que dicen «este paciente tiene cirugía con fecha» (estado de la cirugía, programación vigente, desenlace de esa programación, renglón de preparación, estado del paciente en el censo) coinciden siempre: hay una prueba que los compara después de cada operación.
- Para un mes de datos de demostración, cada indicador de la tabla se puede recalcular a mano con el numerador y el denominador que la pantalla enseña.

---

## 17. Lo que no se construye

La versión 1 abría esta sección con «Lo dijo el Dr. Ancona» y mezclaba cosas que él descartó con cosas que nadie le ha preguntado, o que él **pidió**. Según `CLAUDE.md`, lo marcado «Descartado» no se construye; por eso solo puede estar ahí lo que él descartó de verdad. Van dos listas.

### 17.1 Descartado por él (no se especifica ni se retoma sin que él lo pida)

1. **Devolución de material no usado**: el material suele quedarse en resguardo. [Ángel planeación §18]
2. **Consentimiento informado**: ya lo genera PHEDS. [Ángel planeación §18]
3. **Trazabilidad de lotes de implantes**: los proveedores traen material sin etiquetar; queda para futuras funciones. [Ángel planeación §18]
4. **Conteo de segunda suspensión con aviso automático al paciente.** [Ángel planeación §18]
5. **Impresión de las hojas quirúrgicas oficiales**: son de PHEDS. [Ángel planeación §10]
6. **Indicadores de consulta externa**: fuera de la plataforma. [Decidido 1-dic]

### 17.2 Fuera de alcance por otra razón (no es decisión suya de descartar; se confirma)

| Qué | Por qué está fuera | Qué dijo él de verdad |
|---|---|---|
| **Cualquier integración, lectura o envío a PHEDS u otro sistema del Instituto** | Regla del repositorio, innegociable [CLAUDE.md] | Coincide: «solamente va a tener que copiarlo» [Ángel planeación §10] |
| Vista «una columna por sala con horas» | Decisión técnica de la auditoría (H-24): es de paga en la librería y el servicio piensa en turnos | No se le preguntó. Si la echa de menos al ver la maqueta, se revisa |
| **Cuentas por cirujano** como requisito | No es un descarte: quedó «en segundo plano… para después, si es que el cirujano está interesado» [Ángel planeación §17]. Además hoy todo médico ya tiene acceso propio a Argus | → P74 |
| **Que el proveedor entre a palomear su lista** | La versión 1 lo puso como descartado («portal de proveedor con cuenta») citando el plan. **Él lo pidió**: «idealmente, una parte de la plataforma donde el proveedor entra y palomea» [Ángel planeación §13]. Lo que no está confirmado es la forma (enlace único sin cuenta es agregado de Claude) | → P74. Está en el alcance de la tanda 6 |

---

## 18. Deshacer y corregir

Regla: **un toque equivocado no puede quedar como hecho para siempre**, y nada se borra. Cada acción del bloque tiene su forma de deshacerse; deshacer deja rastro (quién, cuándo, por qué) y **revierte lo que la acción disparó en Piso**. La ventana corta es para quien se equivocó (10 minutos de fábrica, configurable); después solo el jefe. Quién y por cuánto tiempo se confirma en P21; el diseño admite cualquiera de sus opciones cambiando un valor de configuración. [Diseño v2; revisión B8]

| Lo que se marcó | Cómo se deshace | Quién y cuándo | Qué se revierte |
|---|---|---|---|
| «Sí» (solicitud de piso) marcado al paciente equivocado | «Anular solicitud» (registro por error) | Quien lo marcó, ventana corta; después el jefe | La solicitud queda anulada y fuera de toda cuenta; el pendiente «Programar» vuelve a quedar abierto, sin confirmar |
| Dar fecha (programar) | «Deshacer» | Quien programó, ventana corta | La fecha no cuenta como reprogramación; la cirugía vuelve a la cola; el paciente deja de estar «Programado» |
| Mover de fecha | «Deshacer» | Quien movió, ventana corta | Vuelve a su fecha anterior; no cuenta como reprogramación ni como cambio tardío. Pasada la ventana: se mueve de nuevo (y sí cuenta) |
| Quitar de la programación | Programar de nuevo | El jefe | — |
| Publicar | No se deshace: se publica de nuevo (versión siguiente) | El jefe | Las versiones anteriores siguen consultables |
| «Entró a sala» | «Deshacer entrada» | Quien la marcó, ventana corta; después el jefe | Vuelve a «por operar» |
| «Salió de sala» | «Deshacer salida» | Igual | Vuelve a «en quirófano» |
| Cierre como realizada | «Anular cierre» | **Solo el jefe o su suplente, con motivo** (Ángel, 23-dic; `quirofano-dia.md` §3 ter. Antes: quien cerró, ventana corta) | Vuelve a «en quirófano» o «por operar»; se anulan la Rx y la Hb de control que nacieron y la salida del paciente elegida ahí; el paciente vuelve al estado que tenía. Si ya hay un ingreso posquirúrgico ligado, primero hay que anular ese ingreso |
| Un dato del cierre mal puesto | «Corregir cierre» (no es deshacer). **No está construido** (23-dic): se anula y se cierra de nuevo | Quien cerró, 24 h; después el jefe | Queda el valor anterior en el historial |
| Suspensión | «Deshacer suspensión» | Quien suspendió, ventana corta; después el jefe; solo si aún no se reprogramó | La suspensión no cuenta en el indicador; la cirugía vuelve a su lugar de ese día; el paciente vuelve a «Programado»; se cierran el pendiente «Programar» renacido, la condición y el pendiente de reiniciar dieta. Si su día ya pasó, queda como «sin registrar» para cerrarla o suspenderla bien |
| Causa de suspensión equivocada | «Corregir causa» | El jefe | Queda la causa anterior en el historial |
| Cancelación o baja de la lista | «Restituir» | Quien canceló, ventana corta; después el jefe | Vuelve a donde estaba (cola o bandeja) **con su fecha original de solicitud**: el reloj de 20 días no empieza de cero |
| Urgencia o cirugía registrada por error | «Anular registro» | Quien la creó, ventana corta; después el jefe | Sale del tablero, de la entrega y de toda estadística; si desplazó a una programada, esa suspensión se deshace aparte |
| Paciente equivocado en una cirugía | «Corregir paciente» | El jefe | Queda el anterior en el historial |
| Salas de un día ya cerrado | «Corregir salas del día» | El jefe, dentro del plazo (P5) | La foto anterior queda anulada, no borrada |
| Infección registrada por error | «Anular» (ya previsto) | Quien la registró o el jefe | Sale de los indicadores |
| Alta (egreso) de un paciente con cirugía pendiente | Deshacer el egreso (ya existe en Piso) | Como hoy | La cirugía vuelve a su fecha o a la cola, como estaba |

### Criterios de aceptación (sección 18)

- Cada renglón de la tabla tiene su prueba: hacer, deshacer y comprobar que Piso, la bandeja, la Agenda y los indicadores quedan como antes de hacer.
- Deshacer fuera de la ventana por alguien que no es el jefe se rechaza en la base, no solo en la pantalla.
- Ningún deshacer borra renglones: lo deshecho se puede consultar.
- Restituir una cancelada conserva su fecha de solicitud.

**Toques objetivo:** deshacer dentro de la ventana, 1 (el aviso «Deshacer» que aparece al terminar la acción); el jefe después, 2 más el motivo.

---

## 19. Cuestionario único de lo que falta decidir

**Cómo usarlo.** Son 80 preguntas, sin repetidas, agrupadas por la tanda de obra que frenan y ordenadas para hacerse **de cuatro en cuatro**. Cada una trae opciones y la recomendación. Entre paréntesis, el número que tenía antes (cuaderno 25–60 y 15a–17f; N1–N10 del borrador; R1–R15 de la revisión; A1–A3 de la auditoría de indicadores; «nueva» si nació en esta versión).

**🖥 = se contesta sola al abrir la maqueta** que se indica (las tres ya están publicadas; los enlaces están en `docs/decisiones/2026-12-01-urgencias-sin-cama-y-entrega.md` y los archivos en `docs/maquetas/`): **Agenda** (`agenda-servicio.html`), **Cola** (`quirofano-programar.html`: cola, programar, rejilla, publicar) y **Día** (`quirofano-dia.html`: día de quirófano, cierre, suspender, urgencia y hoja del día). En cada maqueta la pregunta aparece como un punto «Por decidir» junto a lo que se está viendo. **31 de las 80 llevan 🖥.**

**Regla del diseño:** para cada pregunta, el modelo de datos admite cualquiera de las opciones sin rehacer tablas (cambia un valor de configuración, un permiso o una política). Donde eso no fue posible se dice en la pregunta.

**Conteo por tanda:** tanda 0: 7 · tanda 1: 16 · tanda 2: 21 · tanda 3: 9 · tanda 4: 10 · tanda 5: 7 · tanda 6: 4 · tanda 7: 6.

### Tanda 0 — Configuración y Agenda base (7)

**Ronda A**

- **P1** *(N1; revisión I11)* **Las salas de quirófano, ¿son de su servicio o del hospital?** a) De mi servicio: yo capturo las que me asignan y nadie más las ve. b) Del hospital: son las mismas salas para todos y cada servicio marca cuáles turnos le tocan. **Recomendación: contestar el hecho de su hospital.** Si hoy solo ortopedia usa Argus, a) y b) se ven igual en pantalla; la diferencia aparece cuando entre un segundo servicio del mismo hospital. (Una auditoría anterior partió de b; el borrador recomendaba a. Lo construido sirve a las dos.)
- **P2** *(N2)* 🖥 Cola · **Horario del turno nocturno y de los tres tramos de la jornada acumulada.** a) Nocturno 20:00–07:00; jornada acumulada 07:00–14:00, 14:00–20:00 y 20:00–23:00. b) Otros (díctelos). **Recomendación: a**, todo editable después.
- **P3** *(N3)* 🖥 Agenda (la parte de jornada acumulada) · **Tres hechos de su unidad sobre festivos:** (1) ¿descansa algún día que no está en el contrato (2 de noviembre, 12 de diciembre, otro)? (2) Si un festivo cae en sábado o domingo, ¿la jornada acumulada opera lo programado? (3) En un festivo entre semana, ¿alguien opera lo programado? a) Solo los del contrato, y en festivo solo urgencias salvo que yo abra el día. b) Otra cosa (díganos cuál). **Recomendación: a.**
- **P4** *(60)* 🖥 Agenda · **¿Qué enseña la Agenda de las guardias?** a) Qué guardia toca cada día y, al tocarla, quién la integra y quién falta. b) Solo la letra. c) Nada. **Recomendación: a.**

**Ronda B**

- **P5** *(R7; revisión B7)* **Le quitan una sala o no hay anestesiólogo esa misma mañana.** El mismo día se corrige con una excepción. ¿Y después? a) Puedo corregir las salas que de verdad tuve hasta **una semana** después, con motivo. b) Hasta que cierre el mes. c) No se corrige: cuenta lo que estaba asignado. **Recomendación: a.** De esto depende el denominador de su uso de quirófano.
- **P6** *(nueva; revisión M8)* **«Día lleno sin margen para urgencias»: ¿cuándo avisa?** a) Cuando ningún turno de día de ninguna sala tiene menos de dos cirugías. b) Cuando no queda ni un turno vacío. c) Yo pongo cuántos lugares libres quiero ver. **Recomendación: a.**
- **P7** *(agregado de Claude §19.1)* 🖥 Cola · **Tiempo muerto entre cirugías.** Usted dijo «de 30 a 60 minutos». a) 45 de fábrica, ajustable. b) 30. c) 60. **Recomendación: a.**

### Tanda 1 — Solicitar, programar y publicar (16)

**Ronda C**

- **P8** *(42)* 🖥 Cola · **¿Quién puede mover?** a) Las fechas, solo usted; el orden dentro del mismo día, cualquiera del equipo, y queda quién. b) Todo, solo usted. c) Todo, cualquiera. **Recomendación: a.**
- **P9** *(R3; revisión B6)* **Una cirugía de hoy pasa de la mañana a la tarde porque la anterior se alargó, y se opera hoy.** a) Es un cambio dentro del día; no cuenta como suspensión. b) Cuenta como suspendida y reprogramada. **Recomendación: a.**
- **P10** *(17a)* 🖥 Agenda y Cola · **¿Desde cuándo ven los residentes la programación?** a) Siempre, marcada «tentativa» hasta que usted publica. b) Solo ya publicada. **Recomendación: a.**
- **P11** *(N5)* 🖥 Cola · **Un cambio hecho después de publicar:** a) Vale de inmediato y se ve marcado «cambió»; usted vuelve a publicar cuando quiera sacar hoja nueva. b) No vale hasta que publique de nuevo. **Recomendación: a.**

**Ronda D**

- **P12** *(38)* 🖥 Cola · **Un cambio de fecha hecho la víspera, ya publicada la programación, ¿qué es?** a) Reprogramación, contada aparte como «cambio tardío». b) Suspensión. c) Depende de si el paciente ya estaba en ayuno. **Recomendación: a.**
- **P13** *(16b)* 🖥 Día · **¿Quién imprime la hoja del día y qué pasa si cambia después?** a) Usted y los residentes; cada impresión lleva hora y número de versión, y lo que cambió va marcado. b) Solo usted. c) Sin versiones. **Recomendación: a.**
- **P14** *(R9; revisión I20 d)* 🖥 Día (propone columnas; faltan las suyas) · **Hoja del día: ¿qué datos exactos copia el residente al formato del hospital?** Díctenos la lista (por ejemplo: edad, sexo, agregado, lado, tiempo estimado, ayudantes). Nosotros no lo podemos ver. a) Las columnas de la maqueta están bien. b) Faltan o sobran (cuáles). **Recomendación: revisarlo con la hoja de la maqueta en la mano.**
- **P15** *(28)* 🖥 Cola · **Equipo especial y sangre:** a) Nota libre. b) Casillas rápidas que usted configura (arco en C, mesa de tracción, torniquete, paquete globular reservado) más nota. c) Nada. **Recomendación: b.**

**Ronda E**

- **P16** *(R5; revisión I12)* **¿Quién puede aparecer como cirujano?** a) Solo médicos de base y usted. b) También un residente de último grado. c) Cualquiera del servicio. **Recomendación: a**; el residente queda en «quiénes entraron».
- **P17** *(R13)* **Médico suplente que cubre vacaciones y no es de su plantilla:** a) Se da de alta como médico de base (con matrícula) y se le da de baja al terminar. b) Solo se anota su nombre y matrícula en la cirugía. **Recomendación: a.**
- **P18** *(R15, tercera parte; revisión I12)* **Cuando opera usted, ¿su matrícula sale en las hojas?** Hoy su cuenta de jefe no tiene matrícula capturada. a) Sí; la capturo una vez en Configuración. b) No hace falta. **Recomendación: a.**
- **P19** *(R1; revisión I15)* **Segunda cirugía en el mismo internamiento** (aseo que se repite, segundo tiempo, otra fractura). ¿Cómo se pide? a) Botón «Solicitar otra cirugía» en la ficha, cualquiera del equipo, y cae en su cola. b) Solo usted la agrega. c) Vuelve a pasar por todo el protocolo. **Recomendación: a**, sin repetir protocolo y con aviso si los laboratorios ya vencieron.

**Ronda F**

- **P20** *(N7)* **¿Hasta cuánto hacia atrás se puede registrar o corregir** (una urgencia de madrugada capturada al día siguiente, una hora mal puesta)? a) Cualquiera del equipo hasta 72 horas; después solo usted. b) 24 horas. c) Solo usted, siempre. **Recomendación: a** (igual que la hora real del egreso, ya decidida).
- **P21** *(R4; revisión B8)* **Alguien marcó por error una suspensión, un cierre o una baja. ¿Quién puede deshacerlo?** a) Quien lo marcó durante 10 minutos; después solo usted; siempre queda anotado. b) Solo usted. c) No se deshace: se corrige con una nota. **Recomendación: a.** (La tabla completa está en la sección 18.)
- **P22** *(17b)* 🖥 Cola · **¿A quién avisa la app cuando se programa o se mueve una cirugía?** a) Al cirujano, dentro de la app. b) Al cirujano y a los residentes de la guardia. c) A nadie. **Recomendación: a.**
- **P23** *(nueva; valores del orden sugerido de la cola)* **«Niños pequeños» y «adultos mayores» suben en la cola: ¿desde qué edades?** a) Menores de 12 y mayores de 65. b) Otras (díctelas). c) Sin edades: usted los sube a mano. **Recomendación: a.**

### Tanda 2 — El día de quirófano, el cierre y las urgencias (21)

**Ronda G**

- **P24** *(29)* 🖥 Día · **¿Qué horas se registran?** a) Dos obligatorias (entra a sala, sale de sala) y dos opcionales (inicio y fin de la cirugía). b) Las cuatro obligatorias. c) Solo las dos de sala. **Recomendación: a.** Resuelve un choque entre textos («inicio y término» del 28-nov contra «entrada y salida de sala» de los indicadores).
- **P25** *(30)* 🖥 Día · **¿Quién marca la entrada y la salida?** a) Un botón de un toque en el tablero, cualquier residente o médico, corregible en el cierre. b) Solo quien cierra, al final, de memoria. c) Enfermería. **Recomendación: a.**
- **P26** *(31)* 🖥 Día · **Pasos del tablero del día:** a) Programada → en sala → terminada, con «ya subió a piso» como toque opcional. b) Además «en recuperación». c) Además «bajó a quirófano». **Recomendación: a.**
- **P27** *(32)* 🖥 Día · **¿Quién puede cerrar la cirugía?** a) Solo el cirujano. b) Cualquiera que haya entrado (cirujano o residente); queda quién la cerró y, aparte, quién operó. c) Cualquiera del servicio. **Recomendación: b.**

**Ronda H**

- **P28** *(25)* **¿Qué equipo quirúrgico se registra?** a) Solo el cirujano. b) Cirujano obligatorio; ayudante y residentes opcionales. c) Además anestesiólogo y enfermería. **Recomendación: b.**
- **P29** *(26)* 🖥 Día y Cola · **¿Cuándo se anotan los residentes que entran?** a) Al programar. b) En el cierre («quiénes entraron»), un toque por nombre. c) No se anotan. **Recomendación: b.**
- **P30** *(27)* 🖥 Día · **¿Se captura algo de anestesia?** a) Nada. b) Tipo de anestesia en el cierre, un toque. c) También el nombre del anestesiólogo. **Recomendación: b.**
- **P31** *(33, N10 y A3)* 🖥 Día · **Tipo de herida.** Usted ya decidió un solo toque, precargado «limpia con implante» si lleva material; eso se conserva. Falta el catálogo: a) Cuatro clases (limpia, limpia-contaminada, contaminada, sucia o infectada) y «con implante» guardado aparte por dentro. b) Las del borrador (limpia, limpia con implante, contaminada, infectada). **Recomendación: a**: sin «limpia-contaminada» esos casos caen en «limpia» y su indicador de infección sale mejor de lo que es.

**Ronda I**

- **P32** *(34)* 🖥 Día · **¿Dónde se elige la salida del paciente tras la cirugía (alta, prealta, en evolución)?** a) En el cierre, un toque, y Piso lo puede cambiar. b) Solo en Piso, después. c) La propone el sistema. **Recomendación: a.**
- **P33** *(nueva; revisión I2)* **Hb de control tras la cirugía** (cirugía mayor o sangrado de más de 100 ml). Lo decidido es que se «sugiere». a) Nace sola como pendiente al cerrar la cirugía (se puede marcar «no aplica» con motivo). b) Solo se sugiere en pantalla y alguien la acepta. **Recomendación: a**: una sugerencia que nadie ve a las 3 a.m. se pierde.
- **P34** *(15d)* **Material usado, en el cierre:** a) Desde ya, confirmación sencilla («usé lo planeado / cambió / no se usó», con cantidad en texto) y foto de la hoja de consumo; el cálculo contra contrato llega con Administrativo. b) Todo hasta tener contratos. **Recomendación: a.**
- **P35** *(N4)* **Las «tres palomitas del día de la cirugía» (28-nov) y las cuatro tareas de «Preparar para mañana» (29-nov), ¿son la misma lista?** a) Sí: el tablero del día enseña y deja palomear las mismas cuatro. b) No: son dos listas. **Recomendación: a.**

**Ronda J**

- **P36** *(35)* **Urgencia fuera de programa: ¿cuándo se registra?** a) Al entrar («Entró a quirófano» rápido) y se cierra al salir. b) Solo al salir, en un paso. c) Las dos formas, empujando la primera. **Recomendación: c.**
- **P37** *(37)* 🖥 Día · **Operado de urgencia que no estaba en el censo:** a) El registro rápido pide lo mínimo (nombre, diagnóstico; NSS si se tiene) y al salir ofrece «Ingresar a piso» con los datos puestos. b) Primero se ingresa y luego se registra. c) Se registra sin paciente y se liga después. **Recomendación: a.**
- **P38** *(36)* 🖥 Día · **Si la urgencia tumba una programada:** a) La app pregunta «¿desplazó a alguna?» y con un toque la marca suspendida por fuerza mayor. b) Nada; se suspende aparte. c) La mueve sola. **Recomendación: a.**
- **P39** *(R8; revisión I8 b)* **Se opera de urgencia a alguien que ya estaba en su cola o tenía fecha:** a) Es la misma cirugía, marcada «fuera de programa». b) Es una urgencia aparte y la otra se cancela. **Recomendación: a.**

**Ronda K**

- **P40** *(R12; auditoría de indicadores 15)* **Urgencia operada en un quirófano que no es suyo** (el de urgencias, el de otro servicio): a) Se agrega «otra sala» al registrar; no cuenta en el uso de sus salas. b) No hace falta: siempre es en mis salas. **Recomendación: a.**
- **P41** *(R10)* **Entró a sala y no se operó** (material incompleto, se descompensó): a) Es suspensión, y ese tiempo de sala se guarda aparte. b) Es suspensión y el tiempo no se guarda. c) Como a, y además se anota si ya estaba anestesiado. **Recomendación: a.**
- **P42** *(R11)* **Paciente que fallece en quirófano:** a) Se agrega esa opción a las complicaciones del cierre y de ahí se abre el egreso. b) Se registra solo en el egreso, como hoy. **Recomendación: a.**
- **P43** *(17d)* **Tarjetas nuevas de su tablero:** «Cirugías de hoy», «Suspendidas por reprogramar», «Sin cierre», «Huecos de la semana». a) Las cuatro, primero lo que pide acción hoy. b) Solo algunas (cuáles). **Recomendación: a.**

**Ronda L**

- **P44** *(17f)* 🖥 Día · **Tope de 6 horas para «Sin cierre registrado»:** a) Uno solo para todas, contado desde la entrada. b) Más largo para las de alta complejidad. **Recomendación: a**, y se revisa con datos reales.

### Tanda 3 — Suspender, cancelar y reprogramar (9)

**Ronda M**

- **P45** *(39)* 🖥 Día · **¿Quién registra la suspensión y su causa?** a) Solo usted. b) Cualquiera del equipo en tres toques; usted puede corregir la causa. c) El cirujano. **Recomendación: b.**
- **P46** *(40)* **¿Qué pasa con el paciente de piso suspendido?** a) Vuelve a la cola arriba, con etiqueta «suspendida × N»; si la causa deja algo por resolver, queda condicionado a eso. b) Estado propio «suspendido» en el censo. c) Vuelve a «listo» sin más. **Recomendación: a.**
- **P47** *(41)* **Al suspender a un paciente ya preparado, ¿nace el pendiente «Reiniciar dieta y medicamentos suspendidos»?** a) Sí. b) No. c) Solo si tenía anticoagulante suspendido. **Recomendación: a.**
- **P48** *(43 y A1; revisión B6)* 🖥 Día (la primera parte) · **«Cancelada» (ya no se va a operar) aparte de «suspendida», y qué pasa si se cancela el mismo día.** a) Sí van aparte; pero si la cirugía se cae **en su día** porque el paciente ya no quiso o pidió alta voluntaria, cuenta como suspensión (con su causa) además de quedar cancelada; solo la defunción no cuenta. b) Van aparte y la cancelada nunca cuenta, sea el día que sea. c) Todo es suspensión. **Recomendación: a**: es lo que dice el manual (solo excluye defunción y urgencias). Con b su porcentaje saldría más bajo que el oficial. **Resuelta (Ángel, 30-dic): a**, sin preguntar nada; lo que quita el egreso no cuenta (sección 9.2, punto 2).

**Ronda N**

- **P49** *(44)* **Laboratorios que vencen con el paciente ya programado:** a) Unos días antes nace «Actualizar laboratorios», la cirugía se pinta en amarillo y la fecha se conserva. b) Pasa a condicionada y pierde su lugar. c) Solo se avisa al programar. **Recomendación: a**, con 3 días de anticipación ajustables.
- **P50** *(R2 y lo que quedaba de N6; revisión I4)* **El internado se va de alta sin operarse y se opera después** (espera material, por ejemplo): a) Su solicitud pasa a la lista de espera conservando su fecha original. b) Se cancela y su médico la vuelve a pedir. c) Usted decide en cada caso al dar el alta. **Recomendación: a**: si se vuelve a pedir, el reloj de 20 días empieza de cero y el dato sale mejor de lo que fue.
- **P51** *(R14)* **Se cae todo un turno** (se cierra la sala): a) Una sola acción «suspender las de este turno» con una causa. b) Una por una. **Recomendación: a.**
- **P52** *(nueva; revisión I17 y M7)* **Tres causas de suspensión que usted no dijo y el catálogo de fábrica propone:** «no alcanzó el tiempo (se alargó la anterior)», «egresó antes de operarse» y «no se presentó». a) Las tres entran. b) Solo algunas (cuáles). c) Ninguna: solo las que dije. **Recomendación: a.** El catálogo es editable de todos modos.

**Ronda Ñ**

- **P53** *(nueva; choque entre planeación §8 y la decisión del 29-nov)* 🖥 Día · **La suspendida que lleva mucho en la bandeja.** En planeación aceptó que «parpadee»; el 29-nov decidió que nada parpadea. a) Marca fija y color, sin parpadeo, a los 7 días. b) Parpadea, como excepción. c) Marca fija a otro plazo (cuántos días). **Recomendación: a.**

### Tanda 4 — Consulta externa y lista de espera (10)

**Ronda O**

- **P54** *(45)* **¿Por dónde solicita el médico de consulta externa?** a) Dentro de Argus, con su acceso de siempre (ya está identificado; no elige nombre). b) Enlace público sin inicio de sesión donde elige su nombre de una lista, como dijo en planeación. **Recomendación: a**: cuando se habló del enlace público no existía el acceso por persona. **Si elige b, se construye tal como lo dijo.** Es la pregunta que más cambia el tamaño de esta tanda.
- **P55** *(46)* **Campos de la solicitud:** a) La lista de planeación (afiliación, nombre, diagnóstico, edad, valoración preoperatoria, tipo de incapacidad y fecha de inicio, prioridad, material) más procedimiento, concertada o no, ruta prevista y teléfono. b) Solo la lista de planeación. c) Menos. **Recomendación: a.**
- **P56** *(47)* **¿El médico propone fecha?** a) No. b) Puede anotar «fecha deseada» y usted decide. c) Elige hueco él mismo. **Recomendación: b.**
- **P57** *(48)* **¿Cuánto protocolo se pide del paciente externo?** a) Mínimo: valoración (sí / no / no requiere) y fecha de laboratorios, con aviso si vencen antes de la cirugía. b) Completo, como en piso. c) Nada. **Recomendación: a.**

**Ronda P**

- **P58** *(49)* **¿Cuándo entra al censo el externo que se va a internar?** a) Cuando llega: «Ingresó», un toque, abre el ingreso con sus datos puestos. b) Solo después de operado. c) Desde que se programa. **Recomendación: a.**
- **P59** *(50)* **¿Y el ambulatorio?** a) No entra al censo ni ocupa cama; vive en el tablero del día y en la estadística. b) Entra unas horas. c) Caso por caso. **Recomendación: a.**
- **P60** *(51)* **El paciente externo no se presentó:** a) Suspensión por causa del paciente («no se presentó») y vuelve a la lista; a la segunda, usted decide. b) Baja de la lista. c) Se reprograma solo. **Recomendación: a.**
- **P61** *(52)* **¿Cómo se depura la lista de espera?** a) Baja con motivo (ya no desea, se operó fuera, ya no la requiere, no localizable), solo usted o su médico. b) Nunca. c) Baja automática tras cierto tiempo. **Recomendación: a.**

**Ronda Q**

- **P62** *(agregado de Claude §19.2)* 🖥 Cola · **En la cola única, ¿piso va arriba de externa y cada renglón dice «piso» o «externa»?** a) Sí. b) Etiqueta sí, pero sin que piso pese más: usted ordena. **Recomendación: a** (usted dijo «para mí siempre es prioritario lo que está en piso»).
- **P63** *(agregado de Claude §19.3)* **El día de la cirugía, ¿la app pregunta si el paciente externo ingresa a piso o es ambulatorio?** a) Sí, aunque la solicitud ya traía la ruta prevista. b) No: vale lo que dijo la solicitud. **Recomendación: a.**

### Tanda 5 — Agenda completa: ausencias, eventos, vacaciones y suplencias (7)

**Ronda R**

- **P64** *(53; revisión I20 e)* 🖥 Agenda (el suplente) · **Ausencias de médicos de base: tipos, quién las captura y quién cubre.** a) Las captura usted; tipos: vacaciones, incapacidad, permiso, comisión, curso o congreso, otro; con suplente opcional **por actividad** (quién cubre la consulta, quién el quirófano). b) Igual, con un solo suplente para todo. c) Además el médico puede pedir un permiso en la app. **Recomendación: a.**
- **P65** *(54)* **Se captura una ausencia y ese médico ya tenía cirugías programadas:** a) Aviso en su tablero con la lista, para reasignar o mover una por una. b) Se reasignan solas al suplente. c) Solo se pinta. **Recomendación: a.**
- **P66** *(55)* 🖥 Agenda · **¿Con cuánta anticipación avisa la app de una ausencia próxima («busca suplencia»)?** a) Una quincena. b) Una semana. c) Sin aviso. **Recomendación: a.**
- **P67** *(56)* 🖥 Agenda · **Sesiones, juntas, COCOIT, cursos y rotaciones:** a) Los captura usted o quien usted autorice, con repetición semanal sencilla. b) Solo usted, sin repetición. c) No se llevan. **Recomendación: a.**

**Ronda S**

- **P68** *(57)* 🖥 Agenda · **¿Qué otras ausencias sacan a un residente de su guardia?** a) Toda ausencia capturada, con casilla «sigue cubriendo su guardia». b) Solo vacaciones e incapacidad. c) Todas, sin excepción. **Recomendación: a.**
- **P69** *(58)* **¿Hay fechas en que nadie puede salir de vacaciones, y cómo se cuentan los días hábiles (el fin de semana pegado, ¿queda libre?)?** a) Bloqueos que usted define cada año; el fin de semana se trabaja normal. b) Bloqueos, y el fin de semana pegado queda libre. c) Sin bloqueos. **Recomendación: contestar el hecho**; cambia cuántas guardias cuesta cada periodo.
- **P70** *(59)* **¿Las guardias se rearman cada año académico?** a) Sí, en fecha fija. b) No; solo cambian con altas y bajas. c) Usted lo decide cada año. **Recomendación: contestar el hecho**; de eso depende cuándo puede hacerse el plan anual.

### Tanda 6 — Material y proveedor (4, más los Exceles de contratos)

**Ronda T**

- **P71** *(15a)* **¿Quién pide el material y con cuántos días?** a) Usted, al programar. b) El cirujano. c) Quien programe, y el sistema recuerda a 3 días de la cirugía. **Recomendación: c.**
- **P72** *(15b)* **El proveedor dice «no tengo»:** a) La cirugía se pinta en rojo, le avisa y se ofrece mover o cambiar material. b) Se suspende sola. c) Solo se anota. **Recomendación: a.**
- **P73** *(15c)* **Lo que escribe el médico no está en el catálogo:** a) Se guarda como «fuera de catálogo» y usted lo ve. b) No se deja guardar. **Recomendación: a.**
- **P74** *(R15, primeras dos partes; revisión I18)* **Dos cosas que el borrador anterior puso como descartadas y usted no descartó:** que **el proveedor entre a palomear** su lista, y las **cuentas por cirujano**. a) El proveedor palomea con un enlace único sin cuenta (caduca a los 7 días o al responder); las cuentas por cirujano ya no hacen falta porque todos tienen acceso propio. b) El proveedor con cuenta propia. c) Alguna de las dos queda descartada de verdad (cuál). **Recomendación: a.**

### Tanda 7 — Hoja con QR, estadística e indicadores (6)

**Ronda U**

- **P75** *(16c)* **Hoja por cirugía con QR para abrir el cierre sin entrar a la plataforma:** a) Después: primero el cierre dentro de la app (todos tienen acceso propio) y el QR como atajo más adelante. b) Desde el inicio, como dijo en planeación. **Recomendación: a. Si elige b, se construye como lo dijo.**
- **P76** *(16d)* **Informes de los próximos 5 días y del mes:** a) Al final, con la estadística. b) Junto con la hoja del día. **Recomendación: a.**
- **P77** *(17c)* **Estadística por cirujano, ¿quién la ve?** a) Solo usted. b) Cada médico la suya y usted todas. c) Todos. **Recomendación: b.**
- **P78** *(17e)* **Seguimiento de infección de un paciente ya egresado:** a) Lista «Mis operados en seguimiento» para el tratante, con un toque «sin infección / con infección». b) Solo si reingresa. **Recomendación: a.**

**Ronda V**

- **P79** *(Indicadores, pregunta 1)* **«Top médico del mes»: ¿qué lo define?** a) Un tablero con varias columnas (cirugías, suspensiones atribuibles, tiempo), sin ganador único. b) Un solo número (cuál). **Recomendación: a.**
- **P80** *(A2; auditoría de indicadores 10)* **Oportunidad a 20 días hábiles: las solicitudes que se cancelan, ¿salen de la cuenta?** a) Salen las que dejaron de proceder (defunción, se operó en otro lado, ya no la requiere, manejo conservador, traslado) y los registros por error; **se quedan** las del paciente que desistió o no se localizó después de esperar más de 20 días hábiles. b) Salen todas. c) No sale ninguna (como dice el manual a la letra). **Recomendación: a.**

### Se contestan dentro de la maqueta (son de pantalla; no llevan número)

Cada una es «¿así como se ve?»: **sí**, o **no y cómo lo quiere**. La recomendación en todas es la que la maqueta enseña.

| Maqueta | Lo que pregunta |
|---|---|
| Agenda | Dónde va la Agenda en el menú de la computadora y del teléfono; si médicos y residentes ven el selector de bloques; si ellos ven la franja de choques (aquí: solo el jefe, y sin nombres para los demás); qué capas vienen prendidas para cada papel; que las ausencias de residentes se cuenten dentro de su guardia y no como barra |
| Cola | Si los 5 días de antelación son tope o solo lo que se ve de inicio; reacomodar la cola en teléfono con flechas o arrastrando; los nombres de las pantallas del bloque; el semáforo de externa (amarillo desde 15 días hábiles, rojo desde 20); el reloj de cadera en amarillo a 24 h y rojo a 48 h |
| Día | Si la foto de la hoja de consumo puede quedar para «después»; columnas, orden y tamaño de letra de la hoja; si con el tipo de herida precargado sobra preguntar aparte «¿se dejó implante?» |

### Valores que puso Claude y siguen sin confirmar (para leerlos de corrido; no frenan)

Alerta de cirugía sin cierre a las 24 h de su fecha · QR que deja de servir al cerrarse el formulario · que el catálogo de material sugiera coincidencias y el médico confirme · correo al proveedor con Resend · reloj de cadera convertido en «reloj de metas» configurable para otros diagnósticos · hora de aviso «mañana sin publicar» a las 13:00 · que quede anotado qué avisos vio quien programó · nocturno perteneciente al día en que empieza · jornada electoral y días locales que no se cargan solos · el día de la cirugía precargado en el cierre.

### En pausa por decisión suya (no se pregunta ni se construye)

Aviso de suspensión a pacientes de consulta externa («necesito pensar bien ese flujo»); texto y anticipación del aviso al paciente de su cirugía (va con Telegram, al final).

### Insumos que solo usted puede dar

Los **Exceles de contratos** (sin ellos no arranca la tanda 6) · la lista de datos de la hoja del día (P14) · los logos para la hoja por cirugía.

### Concordancia rápida (número antiguo → P)

25→P28 · 26→P29 · 27→P30 · 28→P15 · 29→P24 · 30→P25 · 31→P26 · 32→P27 · 33→P31 · 34→P32 · 35→P36 · 36→P38 · 37→P37 · 38→P12 · 39→P45 · 40→P46 · 41→P47 · 42→P8 · 43→P48 · 44→P49 · 45→P54 · 46→P55 · 47→P56 · 48→P57 · 49→P58 · 50→P59 · 51→P60 · 52→P61 · 53→P64 · 54→P65 · 55→P66 · 56→P67 · 57→P68 · 58→P69 · 59→P70 · 60→P4 · 15a→P71 · 15b→P72 · 15c→P73 · 15d→P34 · 16b→P13 · 16c→P75 · 16d→P76 · 17a→P10 · 17b→P22 · 17c→P77 · 17d→P43 · 17e→P78 · 17f→P44 · N1→P1 · N2→P2 · N3→P3 · N4→P35 · N5→P11 · N6→resuelta en el diseño (resto en P50) · N7→P20 · N10→P31 · R1→P19 · R2→P50 · R3→P9 · R4→P21 · R5→P16 · R6→resuelta en el diseño (sección 8, punto 1 ter) · R7→P5 · R8→P39 · R9→P14 · R10→P41 · R11→P42 · R12→P40 · R13→P17 · R14→P51 · R15→P18 y P74 · A1→P48 · A2→P80 · A3→P31 · «top médico»→P79. (N8 y N9 nunca existieron: la versión 1 saltó de N7 a N10.)

---

## 20. Tabla de control de los 49 cambios

«ESP» es este documento; «MOD» es `docs/propuestas/modelo-quirofano-y-agenda.md` (versión 2); «PLAN» es `docs/propuestas/plan-de-construccion-quirofano.md` (versión 2). «Comprobado» quiere decir que leí en las migraciones o en `src/` la evidencia que cita la revisión.

### Bloqueantes

| # | Cambio | Dónde se aplicó | Cómo |
|---|---|---|---|
| 1 | Suspender, desprogramar y cancelar devuelven al paciente a su estado | ESP §9.15, §16.1 · MOD §6.4, §13 · PLAN tanda 1 | Comprobado (`estado_derivado` 0041 y `programar_hecho` 0152). Función única `app.soltar_programado`; es toque a Piso con prueba propia |
| 2 | Quién operó ≠ quién cerró; Piso lee al cirujano | ESP §8.1–1 bis · MOD §3.2, §13 · PLAN tanda 2 | Comprobado (0074:252, 0075:336 y 562, 0079:168). `cirujano_id` obligatorio al cerrar, precargado; lecturas y el ingreso posquirúrgico cambian a `cirujano_id` |
| 3 | «En sala» visible en Piso desde que se usa | ESP §7.2 bis, §16.1 · MOD §3.3, §13 · PLAN tanda 2 | Comprobado (0142:323-331 y `HoyEnElPiso.tsx`). El valor del estado, la lectura y la pantalla de Piso van en la misma tanda, antes de la función que lo escribe |
| 4 | Fecha de realización obligatoria | ESP §8.1 ter · MOD §3.2, §14 | Comprobado en parte: «Hoy en el piso» (0142) sí perdería la cirugía sin horas; el censo del día (0075) cae a la hora de captura, que puede ser otro día. `realizada_el` obligatoria y precargada |
| 5 | Camino para el condicionado | ESP §4.1.7 · MOD §11 (`fn_solicitar_jefe`) · PLAN tanda 1 | Comprobado (`fn_confirmar_programar` rechaza al condicionado, 0152:349) |
| 6 | Regla del día; cambio dentro del día = edición; «y se cancela» | ESP §5.4 (25 bis–quáter), §9.2, §9.14 · MOD §4.1, §6.3, §6.5, §10, §11 | Restricción en la base sobre el desenlace; `fn_mover` solo a futuro; `fn_suspender` con «ya no se va a operar». La decisión de fondo (¿cuenta la cancelada del día?) queda en P48; el modelo sirve a las tres respuestas |
| 7 | Salas del día: congelar al cerrar el día y corregir con rastro | ESP §2.1.5 · MOD §2.7, §11 | Foto al terminar el día; `fn_corregir_salas_dia` anula y agrega sin borrar; plazo en P5 |
| 8 | Deshacer para cada acción | ESP §18 · MOD §10.4, §11 | Tabla completa con ventana y lo que revierte; quién, en P21 |
| 9 | Reordenar sin el índice imposible | ESP §5 (criterio) · MOD §4.1, §4.5 | Restricción de exclusión diferible con condición, en vez de índice único parcial; plan B escrito. **No ejecutado**: es lo primero que prueba la tanda 1 |
| 10 | Rangos desde 0260 | PLAN (todo) | Comprobado en `docs/ESTADO.md` y en las ramas vecinas hasta 0249; del 0250 al 0259 no encontré migraciones en este checkout: se respeta lo que indicó el orquestador |
| 11 | Dos fórmulas del recorte 08:00–20:00 | MOD §14 | Una por nivel, con los casos del manual |
| 12 | Tercer nivel: +50 solo con inicio y fin; con horas de sala, +20 | MOD §14 · ESP P24 | Rotulado como adaptación |

### Importantes

| # | Cambio | Dónde se aplicó | Cómo |
|---|---|---|---|
| 13 | Entrega: «antes del relevo», y partir de `f1-cierre-piso-3` | ESP §7.6 · MOD §5.4 · PLAN tanda 2 | Comprobado (0219: corte 09:00 configurable; relevo 07:00) |
| 14 | Quién crea la Hb de control | ESP §8.12 bis · MOD §5.7 | La produce el cierre, idempotente. La revisión pedía «decir quién»; al leer las decisiones vi además que lo decidido es «sugerir», no «nace»: va a P33 |
| 15 | Lecturas de Piso a la programación desde la tanda 1; preparación solo tareas; invariantes | ESP §16 (criterio) · MOD §3.4, §13, §16 · PLAN tanda 1 | Comprobado (0045:188-211; 0142:281 y 323) |
| 16 | Egreso con cirugía en cada estado; deshacer egreso; N6 deja de ser pregunta | ESP §9.17 · MOD §6.5 | Comprobado (el egreso no toca cirugías; 0074:438 solo en la anulación). El caso «alta y se opera después» → P50 |
| 17 | `fn_preparar_cirugia` se retira con la pantalla; datos de staging | MOD §3.4–3.5 · PLAN tanda 1 | Comprobado (`operaciones.ts:761`). Migración de datos: las «programadas» con solo fecha regresan a la cola con «fecha deseada» |
| 18 | Toda escritura exige persona declarada | MOD §0 | Comprobado (`exigir_captura`, 0013:489) |
| 19 | Políticas tabla por tabla; computadora de quirófano acotada a hoy | MOD §12 | Tabla por tabla; el ámbito `quirofano` no lee tablas, solo una función |
| 20 | Urgencia: corregir paciente, «es la misma», motivo, «otra sala» | ESP §10.7–11 · MOD §7 | Comprobado (`identidad_fija` 0013:440; `pacientes.nss` admite nulo) |
| 21 | Candado de día al publicar; qué se compara; cambios de la solicitud | ESP §6.5–6 · MOD §4.2, §4.3, §4.5 | — |
| 22 | Rejilla = patrón ∪ programaciones vivas; avisos al cambiar configuración o dar de baja | ESP §1.5.17, §14 · MOD §2.6, §9.6, §11 | — |
| 23 | N1 antes de crear la tabla; citar regla 14 | ESP §2.1 (P1) · MOD §2.1 · PLAN tanda 0 | **No se decidió por él.** La tabla se parte en dos (sala de la unidad + uso por servicio) y sirve a los dos casos |
| 24 | Quién puede ser cirujano y su matrícula | ESP §4.2 (10 bis) · MOD §4.1 | Comprobado (0171: el jefe no tiene fila en `medicos_base`). Regla de fábrica igual a la que Piso ya usa; P16–P18 |
| 25 | El faltante se guarda en la suspensión | ESP §9.16 · MOD §6.4 | — |
| 26 | Festivos con `activo`; una foto del calendario | ESP §2.1 (5 bis), §2.4.18 · MOD §2.5–2.7 | Tabla `dias_cerrados` |
| 27 | Segunda cirugía del internamiento | ESP §4.1 bis · MOD §11 | P19 |
| 28 | Sala ocupada al entrar; cierre directo solo de hoy o anterior | ESP §7.2 ter, §8 (criterio) · MOD §11 | — |
| 29 | Re-etiquetar «Decidido vía cuaderno»; «no se presentó» | ESP §1.1.3, §1.1.6, §1.4.13–14, §2.4.21, §5.2.7, §5.3.22, §6.2, §9.19 · MOD §6.1 | Comprobado contra `2026-12-01-quirofano-y-agenda-rondas-1-6.md` |
| 30 | «Descartado» en dos listas | ESP §17 | Comprobado contra origen §13, §17 y §18 |
| 31 | No dar por elegida la opción a de la 45 | ESP §11 (criterio) · MOD §8, §11 · PLAN tanda 4 | La tanda 4 tiene un tronco común y dos ramas |
| 32 | Cantidad de material; expediente del médico; impresos; suplente por actividad | ESP §8.7, §13.4, §15.8, §1.5 (17 bis) · MOD §3.2, §9.2 · PLAN tandas 2, 5 y 7 | — |
| 33 | Motivo de suplencia y choques solo al jefe; medir con un año | ESP §1.2 · MOD §9.6, §12, §15 | — |
| 34 | Plan: tanda 1, tanda 5, dueños, maquetas, ramas vecinas, pruebas | PLAN (todo) | La tanda 1 se declara «para probar en staging»; no se abre al servicio sin la 2 y la 3 |
| 35 | Salas equivalentes | MOD §14 | — |
| 36 | «Días hábiles entre», exacto | MOD §2.6 | — |
| 37 | `tramo` en la foto del día | MOD §2.7 | — |
| 38 | `cuenta_en_indicador` no editable | MOD §6.1 | — |
| 39 | Cuatro clases de herida y «con implante» aparte | ESP §8.6 · MOD §3.2 | El botón decidido el 1-dic se conserva; el catálogo, en P31 |
| 40 | Qué cancelaciones salen de la oportunidad | MOD §14 | P80 |
| 41 | Infección de sitio quirúrgico sin cirugía si viene de otra unidad | ESP §16.2 · MOD §5.6 | — |
| 42 | Solo infecciones adquiridas en la atención | ESP §16.2 · MOD §5.6 | — |
| 43 | Origen de cada hora | ESP §8.12 · MOD §3.2 | — |
| 44 | «N sin registrar» y mes no cerrado | ESP §14, §16.2 · MOD §14 | — |

### Menores

| # | Cambio | Dónde se aplicó | Cómo |
|---|---|---|---|
| 45 | M1–M6 | MOD §13 (M1), §8 (M2), §3.2 (M3), §11 (M4), §5.3 (M5), §3.2 y §13 (M6) | Una clave de idempotencia por operación; manda la suplencia de la cirugía |
| 46 | M7–M9 | ESP §9.19, §2.3 (16 bis), §15.7 · MOD §6.1, §2.8 | Causa nueva y definición de «sin margen» quedan como agregados por confirmar (P52, P6) |
| 47 | M10–M13 | MOD §3.2 (M10), §1 y PLAN tanda 2 (M11), ESP §1.5 y MOD §11 (M12), MOD §2.3 (M13) | — |
| 48 | Rotular: más de 100 %, día sin quirófano, sala «efectiva» | MOD §14 | — |
| 49 | Varias infecciones por cirugía; un solo sello de revisión | MOD §5.6, §14 | — |

### Conciliaciones de §5 de la revisión

| Auditoría de indicadores | Choque | Dónde quedó |
|---|---|---|
| 3 y 4 | Cambio dentro del día; egreso; permisos | Cambio 6 |
| 18 y «la foto es inmutable» | La excepción no servía en un día congelado | Cambio 7: la foto es inmutable **salvo** corrección del jefe con rastro |
| 13 | Cierre sin horas | Cambios 4 y 43 |
| 15 | De dónde sale la sala real | MOD §3.2 y §7: se copia de la programación al entrar o cerrar; «otra sala» |
| 14 | El paciente seguía «Programado» | Cambios 1 y 44 |
| 9 | Botón decidido el 1-dic | Cambio 39 |
| 19 | Dos fuentes del día hábil | Cambio 26 |
| 8, 11, 12 y 1, 2, 5, 6, 7, 10, 16, 17, 20, 21 | Sin choque | Adoptados tal cual |

### Hallazgos que no se aplicaron tal como venían, y por qué

1. **AUD-IND 18** proponía quitar la sala sin anestesiólogo «con una excepción». No se aplicó así: ese día ya estaría cerrado. Se aplicó la conciliación de la revisión (corrección con rastro).
2. **AUD-IND, «la foto del día es inmutable, no tocar»**: se matizó por lo mismo. Sigue sin poder editarse ni borrarse un renglón; lo que hay es anular y agregar.
3. **Revisión I11 / N1**: pedía decidir antes de crear la tabla. No me toca decidirlo; se diseñó la forma que sirve a los dos casos y se dejó la pregunta.
4. **Revisión B4**, una frase: «con las dos horas nulas no aparece en ninguna guardia» es cierto para «Hoy en el piso» (0142), no para el censo del día (0075), que usa la hora de captura. El cambio se aplica igual (la hora de captura puede caer en otro día).
5. **Revisión I2**: pedía decir quién crea la Hb de control dando por hecho que «nace». Las decisiones del 28 y 29-nov dicen «sugerir». Se resolvió la parte técnica y la otra se pregunta (P33).
6. **Revisión B10**: el rango 0250–0259 no lo pude comprobar en este checkout (solo hasta 0249); se arranca en 0260 como se indicó.
7. **Revisión I22, «tanda 1 con salida mínima»**: de las dos salidas que ofrecía se tomó «declararla solo para probar». Una salida mínima sin causa habría roto la regla del día.
8. **Revisión I22, maquetas que «faltan»**: daba por faltantes la 9 (cierre), la 10 (urgencia) y la 12 (suspender y bandeja). Al leer la maqueta «Día de quirófano y hoja» publicada, las tres están dentro. Faltan de verdad la 3 (configuración), la 6 (solicitud en el «Sí») y la 11 (entrega). El plan lo refleja así.

---

## 21. Lo que no comprobé

- **No se ejecutó nada**: ni la aplicación, ni la base, ni las pruebas. Todo sale de leer documentos, migraciones y código en `foundation` (migraciones hasta la 0220) el 1-dic-2026.
- La restricción de exclusión diferible para el orden (cambio 9) es correcta según la documentación de Postgres, pero no la corrí.
- De las funciones de Piso que se tocan leí la versión que cita la revisión; puede haber una versión más nueva de la misma función en una migración posterior. El escritor debe partir de la definición vigente en la base, no del archivo citado.
- No abrí `f1-cierre-piso-3` ni `f1-cimientos-indicadores` por dentro: solo sus listas de migraciones (0221–0222 y 0240–0242 al día de hoy).
- Las tres maquetas las leí por sus puntos «Por decidir» y sus notas «Qué probar», no pantalla por pantalla.
- Qué tan lleno está el catálogo de procedimientos y si todos traen complejidad y duración.
- Las metas y fórmulas de indicadores salen de `docs/indicadores/`, no del manual original; los festivos y horarios, de `docs/referencias/imss-festivos-y-jornada-acumulada.md`. No consulté ningún portal institucional.
