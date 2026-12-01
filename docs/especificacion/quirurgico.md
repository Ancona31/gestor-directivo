# Especificación del bloque Quirúrgico y de la Agenda del servicio — BORRADOR

**Estado: borrador para aprobación del Dr. Ancona (1-dic-2026). No es todavía una orden de construir.** Cuando él lo apruebe, este documento será la fuente única para los escritores del bloque; si algo choca con el plan maestro o la auditoría, mandará este documento (como pasa con `censo.md`).

Consolida: el chat de planeación (`origen/quirurgico.md` y `origen/administrativo.md`, cotejados el 1-dic), las decisiones del 28-nov al 1-dic (`docs/decisiones/`), el cuaderno de la entrevista (`docs/propuestas/cuaderno-quirofano-y-agenda.md`), la referencia de festivos y turnos (`docs/referencias/imss-festivos-y-jornada-acumulada.md`) y las fichas de indicadores (`docs/indicadores/`). El modelo de datos propuesto está en `docs/propuestas/modelo-quirofano-y-agenda.md` y el orden de obra en `docs/propuestas/plan-de-construccion-quirofano.md`.

## Cómo leer este documento

Cada punto lleva su origen entre corchetes:

| Marca | Significa |
|---|---|
| **[Ángel planeación §n]** | Lo dijo el Dr. Ancona en el chat de planeación; `§n` es la sección de `origen/quirurgico.md`. Si es del otro documento dice «Adm. §n». |
| **[Aceptada en planeación §n]** | Lo propuso Claude en planeación y él lo aceptó. |
| **[Decidido 28-nov]**, **[Decidido 29-nov]**, **[Decidido 30-nov]**, **[Decidido 1-dic]** | Decisión posterior, escrita en `docs/decisiones/`. |
| **[Indicadores: ficha]** | Lo exige un indicador del manual; la ficha está en `docs/indicadores/fichas/`. |
| **[Propuesta: por decidir, ronda n]** | Pregunta del cuaderno que aún no se contesta. **No está aprobado.** |
| **[Agregado de Claude por confirmar]** | Valor o regla que no salió del Dr. Ancona. **No está aprobado.** |

Lo que falta decidir va en un recuadro así, con la pregunta exacta y la recomendación. Los números son los del cuaderno (1 a 60); las preguntas sin número del cuaderno se citan como 15a–15d, 16a–16d y 17a–17f; las que nacieron al escribir este borrador, como N1, N2…

> **POR DECIDIR (número).** Pregunta. **Recomendación:** …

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
3. La Agenda es para **ver** y para **avisar de choques**. Programar, cerrar y suspender se hacen en las pantallas de trabajo de Quirófano (secciones 5 a 9), que escriben en la Agenda. [Decidido 1-dic, vía cuaderno §2.2]
4. Entrada propia en el menú, visible desde cualquier bloque (Piso, Quirófano y los que vengan). [Decidido 1-dic]
5. Aspecto parecido a Google Calendar, reciclando el calendario de Spinus (FullCalendar), que ya está en el sistema de diseño de Argus. Debe mostrar «más o menos cómo está un día de programación». [Ángel planeación §2]
6. Vistas en escritorio: mes, semana y lista (agenda), más la rejilla sala × turno de Quirófano. La vista «una columna por sala con horas» no se usa. [Decidido 1-dic, vía cuaderno §2.4]
7. En teléfono: lista por día, con los choques primero; sin cuadrícula de mes y sin arrastrar. [Propuesta del cuaderno §2.4; se aprueba con la maqueta 2]

### 1.2 Quién ve qué

8. Todos (jefe, médicos de base, residentes) ven las capas de cirugías y de guardias. [Decidido 1-dic]
9. De las ausencias de otra persona, los demás solo ven **«ausente»**, sin el motivo. El jefe ve todo. Cada quien ve el motivo de las suyas. [Decidido 1-dic]
   - **Esto cambia algo ya construido:** hoy la plantilla y la pantalla de guardias enseñan el motivo de la ausencia a todo el personal. Hay que ajustarlo (ver modelo §9.2). *Comprobado en la base; no comprobé cada pantalla.*
10. Vistas por papel: el jefe abre en la semana completa con los choques arriba; el médico de base en «Mis días» (sus cirugías, sus días quirúrgicos y de consulta, sus ausencias); el residente en «Hoy y mañana» (qué se opera, en qué sala y a qué hora, qué hay que preparar, su guardia). [Propuesta del cuaderno §2.4; se aprueba con la maqueta 14]

### 1.3 Capas y orden en que llegan

11. Primera versión: **guardias, ausencias y festivos** (lo que ya existe), más las salas del día. Después, cirugías. [Decidido 1-dic]
12. Capas completas: cirugías programadas (tentativas y publicadas, con trazo distinto); ausencias de médicos de base; ausencias de residentes; guardias (qué guardia toca cada día y, al tocar, quién la integra y quién falta); festivos y días sin quirófano; salas y huecos libres; sesiones y eventos; vacaciones de residentes planeadas (trazo punteado hasta aprobarse). [Decidido 1-dic para las cinco primeras] [Propuesta: por decidir, ronda 14, pregunta 60, para el detalle de guardias]

### 1.4 Qué se captura y qué se calcula

13. **Se captura una vez:** festivos y días sin quirófano; salas y turnos por día de la semana y sus excepciones; la cirugía programada; ausencias y su suplente; suplencias de guardia; días quirúrgicos y de consulta de cada médico; sesiones y eventos. [Decidido 1-dic, vía cuaderno §2.3]
14. **Se calcula solo, nadie lo teclea:** guardia de cada día; guardia bajo el mínimo; día hábil o inhábil; huecos libres; turno sobrecargado; «cirujano ausente ese día» y «no es su día quirúrgico»; «laboratorios vencen antes de la cirugía»; preparar para mañana; cirugía en curso o sin cierre; Rx y Hb de control pendientes; fecha límite de oportunidad (20 días hábiles) de cada solicitud; fin del seguimiento de infección (30 o 90 días); fin de rotación de un rotante; reloj de fractura de cadera. [Decidido 1-dic, vía cuaderno §2.3]

### 1.5 Choques que la Agenda debe gritar

15. Al programar a un médico en fecha de vacaciones, el calendario lo dice («el doctor Ordaz está de vacaciones estas fechas, ya no lo puedes programar») y se busca suplente. Es aviso, no candado (principio de «ningún aviso impide»). [Ángel planeación §2 y Adm. §2] [Decidido 1-dic]
16. Lo importante de la plantilla es saber quién cubre consultas y cuándo, y en qué periodos hay que pedir suplente. Recordatorio: «el doctor fulano se va tal día… buscar suplencia para tal periodo». [Ángel planeación, Adm. §2]
17. Lista de choques arriba de la Agenda del jefe: médico ausente con cirugías programadas; guardia bajo el mínimo; día festivo o sin sala con cirugías; día lleno sin margen para urgencias; cirugía con material sin confirmar; laboratorios por vencer. [Propuesta del cuaderno §2.4; se aprueba con la maqueta 1]

> **POR DECIDIR (53).** Ausencias de médicos de base: ¿qué tipos y quién las captura? a) El jefe; tipos: vacaciones, incapacidad, permiso, comisión, curso o congreso, otro; con suplente opcional. b) Además el médico puede pedir un permiso en la app. c) Solo vacaciones. **Recomendación: a.** (Los periodos vacacionales los da personal con casi un año de antelación, máximo cuatro al año, y los captura el jefe: [Ángel planeación, Adm. §2].)

> **POR DECIDIR (54).** Se captura una ausencia y ese médico ya tenía cirugías programadas: a) aviso en el tablero con la lista, para reasignar o mover una por una; b) se reasignan solas al suplente; c) solo se pinta. **Recomendación: a.**

> **POR DECIDIR (55).** ¿Con cuánta anticipación avisa la app de una ausencia próxima? a) una quincena («busca suplencia»); b) una semana; c) sin aviso. **Recomendación: a**, porque el servicio «se rige por quincenas» [Ángel planeación, Adm. §3].

> **POR DECIDIR (56).** Sesiones, juntas (incluida la asistencia a comités colegiados que mencionó como tarea del jefe, [Ángel planeación §4]), COCOIT, cursos y rotaciones: a) los captura el jefe o quien él autorice, con repetición semanal sencilla; b) solo el jefe, sin repetición; c) no se llevan. **Recomendación: a.**

### 1.6 Residentes, guardias y vacaciones en la Agenda

18. Toda guardia, cada día que cubre, debe tener **al menos 2 residentes presentes**. Si una ausencia la deja bajo el mínimo, **solo avisa**, no impide. [Decidido 1-dic, vacaciones]
19. Las vacaciones de residentes las reparte el jefe; por omisión 2 periodos de 10 días hábiles, configurable; mezcla de grados configurable; choque de fechas se resuelve por sorteo; rotantes fuera del reparto. [Decidido 1-dic, vacaciones] (Cambia lo dicho en planeación, Adm. §2: los residentes ya no son «nomás para saber».)
20. Suplencias de guardia: sí, solo como remedio y con autorización del jefe. [Decidido 1-dic] (Cambia la decisión del 30-nov de «sin ajustes».)
21. Lo planeado no es un hecho: un periodo de vacaciones **propuesto** se ve en la Agenda con otro trazo y no saca a nadie del rol; al **aprobarse** se vuelve ausencia. [Propuesta de `asignador-de-vacaciones.md` §3.6; por confirmar]
22. El detalle del validador, sugeridor y planeador anual está en `docs/propuestas/asignador-de-vacaciones.md`; aquí solo se fija cómo aparecen en la Agenda.

> **POR DECIDIR (57).** ¿Qué otras ausencias sacan a un residente de su guardia? a) Toda ausencia capturada, con casilla «sigue cubriendo su guardia»; b) solo vacaciones e incapacidad; c) todas, sin excepción. **Recomendación: a.**

> **POR DECIDIR (58).** ¿Hay fechas en que nadie puede salir, y cómo se cuentan los días hábiles de las vacaciones (¿el fin de semana pegado queda libre?)? **Recomendación:** bloqueos definidos por el jefe cada año; el conteo lo dicta él.

> **POR DECIDIR (59).** ¿Las guardias se rearman cada año académico? **Recomendación:** contestar el hecho; de eso depende cuándo puede hacerse el plan anual.

> **POR DECIDIR (60).** ¿Qué muestra la Agenda de las guardias? a) Qué guardia toca cada día y, al tocar, quién la integra y quién falta; b) solo la letra; c) nada. **Recomendación: a.**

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
5. Lo que el servicio tuvo asignado cada día **se guarda cuando ocurre** (foto del día): si la configuración cambia después, los indicadores de meses pasados no cambian. [Indicadores: nota 6 del mapa] [Agregado de Claude por confirmar]

> **POR DECIDIR (N1).** ¿Las salas son del servicio o del hospital compartidas entre servicios? Hoy cada servicio capturaría las suyas. La auditoría de varias unidades pidió decidirlo aquí. **Recomendación:** del servicio (cada jefe captura las salas-turno que le asignan); si algún día dos servicios de un mismo hospital usan Argus, se revisa.

### 2.2 Turnos

6. En planeación: «lo normal son dos turnos», matutino a las 8 a.m. y vespertino a las 2 p.m. [Ángel planeación §3] **Cambió el 1-dic:** ahora son **cuatro turnos configurables: matutino, vespertino, nocturno y jornada acumulada**; el jefe marca cuáles opera su servicio. [Decidido 1-dic]
7. Horarios por omisión: matutino 08:00–14:00 y vespertino 14:00–20:00, editables. [Decidido 1-dic] (El indicador de uso de salas cuenta 6 horas por sala y turno. [Indicadores: CUMAE 15])
8. **Jornada acumulada:** sábados y domingos, de 07:00 a 23:00, partida en **tres tramos (matutino, vespertino y nocturno)** como entre semana. [Decidido 1-dic]
9. Un turno que termina al día siguiente (el nocturno) pertenece al día en que empieza. [Propuesta de la referencia de festivos §3b; por confirmar]
10. Los horarios son de programación de sala, no de asistencia del personal. Argus no compara contra ningún reloj del Instituto. [Propuesta de la referencia §3b; por confirmar]

> **POR DECIDIR (N2).** Horario de fábrica del **nocturno** y de los **tres tramos de la jornada acumulada** (la decisión del 1-dic dio el total 07:00–23:00 y los horarios de matutino y vespertino, no estos cortes). **Recomendación:** nocturno 20:00–07:00 del día siguiente (cuadra con el cambio de guardia de las 07:00 y con lo que describió: la primera nocturna hacia las 20:00, la segunda hacia las 00:00, salida hacia las 06:00); jornada acumulada 07:00–14:00, 14:00–20:00 y 20:00–23:00. Todo editable.

### 2.3 Capacidad y tiempos muertos

11. Hay horarios muertos: al terminar cada cirugía, «media hora o una hora inclusive de aseo en la sala»; y antes del cambio de turno (si una termina a la 1:30, «es poco probable que a las dos inicie»). [Ángel planeación §3]
12. Cada turno admite **dos cirugías sin aviso**. Una de **alta complejidad ocupa el turno completo**. Si son muy sencillas se agrupan hasta **tres**. Más de tres por turno es raro en ortopedia (pasa más en oftalmología). [Ángel planeación §3]
13. Poner cuatro o pasarse de la duración del turno **no bloquea**; la app avisa que probablemente no alcancen a salir todas. [Ángel planeación §3]
14. Tiempo muerto entre cirugías: 45 minutos de fábrica, ajustable entre 30 y 60. [Agregado de Claude por confirmar; él dijo «de 30 a 60»]
15. Cada cirugía lleva **duración estimada**, que se pone al programar; de fábrica: menor 60 min, mayor 150, alta 360. [Decidido 28-nov]
16. Tope de duración creíble de una cirugía: 6 horas, configurable (sección 7). [Decidido 30-nov]

### 2.4 Días de programación y festivos

17. Días de programación: de **lunes a domingo** disponibles; el jefe configura cuáles usa. [Decidido 1-dic]
18. Festivos **de fábrica y editables**: los del contrato colectivo IMSS–SNTSS (1 de enero; primer lunes de febrero; tercer lunes de marzo; Jueves, Viernes y Sábado Santos; 1 y 10 de mayo; 15 y 16 de septiembre; tercer lunes de noviembre; 25 de diciembre; 1 de octubre cada seis años). El jefe puede apagar, agregar o cambiar cualquiera. [Decidido 1-dic]
19. En festivo **no se programa, solo urgencias**; el jefe puede abrir el día. [Decidido 1-dic]
20. La jornada electoral no se carga sola (cambia por estado): el jefe la confirma. No van de fábrica el 2 de noviembre ni el 12 de diciembre; se agregan a mano si la unidad los descansa. [Propuesta de la referencia §3a; por confirmar]
21. Además de festivos existen **días sin quirófano** (fumigación, mantenimiento, inventario): siguen siendo hábiles pero ese día el servicio no tiene sala. [Decidido 1-dic, vía cuaderno §2.3]
22. Argus no consulta festivos ni calendarios en ningún sistema institucional: los captura el jefe. [CLAUDE.md, frontera]

> **POR DECIDIR (N3).** Tres hechos de su unidad (preguntas de la referencia de festivos §3c): (1) ¿descansa algún día que no está en el contrato (2 de noviembre, 12 de diciembre, día del trabajador del IMSS, otros)?; (2) cuando un festivo cae en sábado o domingo, ¿la jornada acumulada programa ese día?; (3) en un festivo entre semana, ¿opera alguien lo programado? **Recomendación:** (1) solo los del contrato, y él agrega los suyos; (2) y (3) no: el festivo gana y ese día solo urgencias, salvo que él abra el día (ya decidido el 1-dic como regla general).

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

> **POR DECIDIR (52).** ¿Cómo se depura la lista de espera? a) Baja con motivo (ya no desea, se operó fuera, ya no la requiere, no localizable), solo el jefe o su médico; b) nunca; c) baja automática. **Recomendación: a.**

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
7. Se puede programar a un paciente **condicionado** (aún le falta algo), con aviso de lo que falta; queda marcado «programado con condición». [Decidido 1-dic]
8. Paciente de otro servicio en manejo conjunto que «va a requerir cirugía»: entra al protocolo como cualquiera y llega a la cola igual. [Decidido 30-nov]

### 4.2 Datos de toda cirugía programada

9. Nombre del paciente, diagnóstico, material que se va a utilizar y turno quirúrgico. [Ángel planeación §7]
10. «Y muy importante… el médico que lo va a operar, **nombre completo y su matrícula**.» Debe verse al programar, en la programación y en las hojas. «Así se cierra todo el ciclo»: paciente, médico, diagnóstico y material. [Ángel planeación §7] [Decidido 1-dic, cotejo §7.1]
11. «Programado» significa que ya tiene fecha en el calendario; turno y cirujano se asignan al programar, no antes. No existe el paso «autorizar turno». [Decidido 28-nov]

### Criterios de aceptación (sección 4)

- Contestar «Sí» sin llenar nada más deja al paciente en la cola con procedimiento «sin capturar».
- Contestar «Sí» con procedimiento, lado y material los muestra en la cola y precargados al programar.
- La solicitud de piso queda como no concertada sin haberlo preguntado.
- Repetir el «Sí» (doble toque, reintento por mala señal) no crea dos solicitudes.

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

7. Fecha, sala, turno (o tramo de jornada acumulada), **orden dentro del turno**, cirujano y duración estimada. Una cirugía es un solo registro que puede tener varias fechas a lo largo del tiempo; cada vez que se le da fecha queda en su historial. [Decidido 28-nov] [Decidido 1-dic, vía cuaderno §1.3]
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
22. Paciente fuera de la unidad o sin cama. [Decidido 1-dic, lista de la pregunta 24]
23. Paciente condicionado: qué le falta. [Decidido 1-dic]
24. Quien programa ve los avisos y decide; queda anotado qué avisos se le mostraron. [Decidido 1-dic] [Agregado de Claude por confirmar, lo de dejarlo anotado]

### 5.4 Mover con anticipación

25. Cambiar la fecha **antes del día** es **reprogramación**, no suspensión; se cuenta aparte para que no se pierda de vista. [Decidido 1-dic, indicadores]
26. Al mover la fecha de un internado, «Preparar para mañana» se reinicia (lo ya palomeado se borra). [Decidido 29-nov; ya construido]

> **POR DECIDIR (42).** ¿Quién puede mover? a) Fechas, solo el jefe; el orden dentro del mismo día, cualquiera del equipo con registro; b) todo, solo el jefe; c) todo, cualquiera. **Recomendación: a.**

> **POR DECIDIR (28).** Equipo especial y sangre: a) nota libre; b) casillas rápidas que el jefe configura (arco en C, mesa de tracción, torniquete, paquete globular reservado) más nota; c) nada. **Recomendación: b.** Mientras no se decida, se construye como nota libre.

> **POR DECIDIR (N7).** ¿Hasta cuánto hacia atrás se puede registrar o corregir (una urgencia de madrugada capturada al día siguiente, una hora mal puesta) y quién? **Recomendación:** cualquiera del equipo hasta 72 horas hacia atrás (igual que la hora real del egreso, ya decidida); después, solo el jefe; nunca fechas futuras para un hecho.

### Criterios de aceptación (sección 5)

- Desde un «listo», el jefe programa y el paciente queda «Programado» en el censo, aparece en la Agenda, en la rejilla y, si es para mañana, en «Preparar para mañana».
- Un médico de base o un residente no puede dar fecha (la base lo rechaza, no solo la pantalla).
- Dos personas programando a la vez en el mismo lugar: una gana y la otra recibe el siguiente orden; nunca dos cirugías con el mismo orden en la misma sala y turno.
- La tercera cirugía menor de un turno muestra aviso leve; una de alta complejidad con cualquier otra, aviso fuerte; ninguna impide guardar.
- Con dos cirugías de 150 y 60 minutos en un turno de 08:00, las horas calculadas son 08:00 y 11:15 (150 + 45 de tiempo muerto).
- Programar al tratante con vacaciones ese día muestra el aviso; al confirmar queda guardado que el aviso se mostró.
- Mover una cirugía del jueves al viernes el martes no cuenta como suspensión y deja en el historial la fecha anterior.
- El nombre completo y la matrícula del cirujano se ven en la rejilla, en el detalle y en la hoja del día.

**Toques objetivo:** programar un «listo» con datos completos (renglón → hueco propuesto → confirmar), **3**; si falta el procedimiento, 3 más la búsqueda; mover de día, 3; cambiar el orden, 1 arrastre o 2 toques.

---

## 6. Publicación

1. La programación de mañana **la publica el jefe**. Antes de publicarse es **tentativa**; los cambios posteriores **quedan marcados**. [Decidido 1-dic]
2. Publicar da el momento claro para imprimir la hoja del día y para que el residente prepare a los pacientes. [Decidido 1-dic, vía cuaderno pregunta 11]
3. Cada publicación guarda una **versión** con la foto de la programación de ese día (quién, qué, dónde, a qué hora) y la hora en que se publicó. [Agregado de Claude por confirmar]
4. Si la programación de mañana no se ha publicado a cierta hora, aviso al jefe. [Agregado de Claude por confirmar; hora sugerida 13:00]

> **POR DECIDIR (16b).** ¿Quién imprime la hoja del día y qué pasa si cambia después? a) Jefe y residentes; cada impresión lleva hora y número de versión y lo que cambió va resaltado; b) solo el jefe; c) sin versiones. **Recomendación: a.**

> **POR DECIDIR (N5).** Un cambio hecho después de publicar: ¿vale de inmediato (marcado «cambió después de publicar») y el jefe vuelve a publicar cuando quiera sacar la hoja nueva, o no vale hasta que se publique de nuevo? **Recomendación:** vale de inmediato y se ve marcado; «Publicar de nuevo» genera la versión siguiente de la hoja.

> **POR DECIDIR (17a).** ¿Desde cuándo ven los residentes la programación? a) Siempre, marcada «tentativa» hasta que se publica; b) solo ya publicada. **Recomendación: a.**

> **POR DECIDIR (17b).** ¿A quién avisa la app cuando se programa o se mueve una cirugía? a) Al cirujano, dentro de la app; b) a cirujano y residentes de la guardia; c) a nadie. **Recomendación: a.**

> **POR DECIDIR (38).** Un cambio hecho la víspera, ya publicada la programación, ¿qué es? a) Reprogramación, contada aparte como «cambio tardío»; b) suspensión; c) depende de si el paciente ya estaba en ayuno. **Recomendación: a.**

### Criterios de aceptación (sección 6)

- Antes de publicar, la programación de mañana se ve con la marca «tentativa» en la Agenda, la rejilla y la hoja.
- Al publicar queda la versión 1 con su hora; mover el orden después deja ese renglón marcado y la hoja siguiente sale como versión 2 con el cambio resaltado.
- Un médico de base no puede publicar.
- La versión 1 se puede volver a abrir tal como se publicó, aunque después haya cambiado todo.

**Toques objetivo:** publicar mañana, 2 (Publicar → Confirmar).

---

## 7. El día de quirófano

1. Tablero del día: qué se opera hoy, en qué va cada una, qué se cayó. Cuenta programadas, realizadas, suspendidas y por operar. [Decidido 29-nov]
2. Tarjeta «Cirugías de hoy» en el tablero del jefe (hoy está oculta hasta que exista este bloque). [Decidido 30-nov]
3. Preparación: ayuno, anticoagulación y profilaxis son palomitas opcionales; no bloquean. [Decidido 28-nov] En Piso ya existen como «Preparar para mañana»: ayuno, indicaciones, suspender anticoagulante (solo si lo toma) y antibiótico. [Decidido 29-nov]
4. Tiempos reales de quirófano: hora de entrada y de salida. [Aceptada en planeación §15] [Decidido 28-nov]
5. Equipo quirúrgico del día. [Aceptada en planeación §15]
6. **Cirugías sin hora de salida** [Decidido 30-nov, completo]:
   - La cirugía **pertenece a la guardia en la que entró**, salga cuando salga; se cuenta una sola vez.
   - **Tope de duración creíble: 6 horas**, configurable. Sin salida y dentro del tope: «En quirófano» (hora de entrada y tiempo transcurrido). Sin salida y pasado el tope: «Sin cierre registrado», y nace el pendiente «Registrar término de cirugía».
   - En la **entrega de guardia**, cada cirugía sin salida pide una respuesta de un toque. Dentro del tope se entrega como en curso y se elige por qué sigue abierta (entró tarde, urgencia, complicación). Pasado el tope se pregunta «¿Ya terminó?»: «Sí» pide la hora de salida; «Sigue en quirófano» obliga a escribir el motivo.
   - **El sistema nunca inventa una hora de salida.** No hay cierre automático. La salida capturada después queda marcada como tardía, con quién y cuándo. Las que sigan sin cierre aparecen en el tablero del jefe.
   - Estadística: conteo por guardia de entrada; duraciones solo con salida real; las de captura tardía se distinguen.
7. Dos «días» conviven y hay que enseñarlo claro: la guardia va de 07:00 a 07:00; el día estadístico de 0 a 24 h. Una cirugía que entra a las 02:00 es de la guardia de ayer y del día estadístico de hoy. [Decidido 30-nov] [Decidido 1-dic, indicadores]
8. **Alerta prioritaria:** si una cirugía programada ya pasó y no se registró ni como hecha ni como suspendida, le llega aviso al jefe para pedirle al médico que llene el formulario. [Ángel planeación, Adm. §4] A las 24 horas de la fecha programada. [Agregado de Claude por confirmar]

> **POR DECIDIR (N4).** Las «tres palomitas del día de la cirugía» (28-nov) y las cuatro tareas de «Preparar para mañana» (29-nov), ¿son lo mismo? **Recomendación:** sí; el tablero del día enseña y deja palomear las mismas cuatro, sin crear una segunda lista.

> **POR DECIDIR (25).** ¿Qué equipo quirúrgico se registra? a) Solo el cirujano; b) cirujano obligatorio, ayudante y residentes opcionales; c) además anestesiólogo y enfermería. **Recomendación: b.**

> **POR DECIDIR (26).** ¿Cuándo se anotan los residentes que entran? a) Al programar; b) en el cierre («quiénes entraron»), un toque por nombre; c) no se anotan. **Recomendación: b.**

> **POR DECIDIR (27).** ¿Se captura algo de anestesia? a) Nada; b) tipo de anestesia en el cierre, un toque; c) también el nombre del anestesiólogo. **Recomendación: b.**

> **POR DECIDIR (29).** ¿Qué horas se registran? a) Dos: entra a sala y sale de sala; b) cuatro: además inicio y fin de la cirugía; c) seis. **Recomendación: a obligatorias, las de b opcionales.** Aquí se resuelve un choque entre textos: el 28-nov dice «hora de inicio y de término», los indicadores de segundo nivel piden entrada y salida de sala, y los de tercero inicio y fin de la cirugía.

> **POR DECIDIR (30).** ¿Quién marca la entrada y la salida? a) Un botón de un toque en el tablero del día, cualquier residente o médico; b) solo quien cierra, al final, de memoria; c) enfermería. **Recomendación: a, corregible en el cierre.**

> **POR DECIDIR (31).** ¿Qué pasos se ven en el tablero? a) Programada → en sala → terminada; b) además «en recuperación» y «ya subió a piso»; c) además «bajó a quirófano». **Recomendación: a**, con «ya subió a piso» como toque opcional.

> **POR DECIDIR (17f).** Tope de 6 horas: ¿uno solo, o más largo para cirugías de alta complejidad? **Recomendación:** uno solo, a partir de la entrada.

> **POR DECIDIR (17d).** Tarjetas nuevas del tablero del jefe: «Cirugías de hoy», «Suspendidas por reprogramar», «Sin cierre», «Huecos de la semana». ¿Cuáles y en qué orden? **Recomendación:** las cuatro; primero lo que pide acción hoy.

### Criterios de aceptación (sección 7)

- «Entró a sala» a las 23:30 y «Salió» a la 01:10 del día siguiente: la cirugía cuenta para la guardia que entró a las 07:00 del primer día, y para el día estadístico del primero por su entrada.
- Una cirugía con entrada hace 5 h y sin salida dice «En quirófano · 5 h»; a las 6 h 1 min dice «Sin cierre registrado» y aparece el pendiente.
- La entrega de guardia no se puede cerrar sin responder cada cirugía abierta; pasada del tope y con «Sigue en quirófano», exige motivo.
- Una salida capturada al día siguiente queda marcada «registrada después», con quién y cuándo, y nunca se llena sola.
- Una programada de ayer sin cierre ni suspensión genera un solo aviso al jefe (no uno cada vez que corre la revisión).

**Toques objetivo:** «Entró a sala», 1; «Salió de sala», 1; respuesta por cirugía abierta en la entrega, 1 (más la hora o el motivo cuando toca).

---

## 8. Cierre de cirugía

1. Reporte al salir, **en este orden**: ¿se realizó? → ¿fue la planeada? (sí: se copia; no: cuál se hizo) → ¿complicaciones? (no / sí con casillas + «otra» con texto) → sangrado transquirúrgico en ml → hora de inicio (precargada con la programada, editable) → hora de término → material → foto de la hoja de consumo. [Decidido 28-nov]
2. **Obligatorios:** se operó, cirugía realizada, complicaciones y sangrado. Lo demás no detiene el guardado. [Decidido 28-nov]
3. Complicaciones del cierre: cardiopulmonar (infarto, TEP, etc.); sangrado mayor al esperado; lesión neurovascular; fractura o falla de material; anestésica; otra con texto. [Decidido 28-nov]
4. Sangrado mayor de 100 ml: el censo sugiere hemoglobina posquirúrgica. [Decidido 28-nov]
5. «Cirugía mayor» la marca el médico, sí o no (dispara la Hb de control). [Decidido 30-nov]
6. **Tipo de herida**: un toque, precargado «limpia con implante» si la cirugía lleva material; el médico solo corrige si fue contaminada o infectada. [Decidido 1-dic] [Indicadores: IN_AAS 02]
7. **Material usado**: el cierre muestra lo que se seleccionó antes de la cirugía y el médico dice si usó eso, en qué cantidad, o lo cambia. [Ángel planeación, Adm. §4] El principal alimentador del devengo es el médico. [Ángel planeación, Adm. §5]
8. **Foto de la hoja de consumo de enfermería** en el cierre, para cotejar cada cirugía con su hoja. [Ángel planeación, Adm. §4]
9. Opción «el enfermero va a llenar la hoja de consumo» en el formulario del médico. [Ángel planeación, Adm. §5] (El módulo de enfermería es del bloque Administrativo; aquí solo queda la casilla.)
10. Estadística es por **cirujano**: «más que el equipo, es el cirujano, porque prácticamente la cirugía es responsabilidad de él». El cierre guarda quién operó. [Ángel planeación §16]
11. El cierre es lo que dispara en Piso la **Rx de control**, la **Hb de control** y las **tres salidas** del operado (sección 16).
12. Si el inicio precargado no se corrige, el uso de quirófano y «quién se tarda más» salen falsos: la pantalla debe hacer notar que la hora es la programada y no una hora confirmada. [Indicadores: propuesta de primera tanda, hallazgo 3] [Agregado de Claude por confirmar, la forma de hacerlo notar]
13. El cierre no debe pasar de lo que una persona llena de corrido al salir de operar: los cuatro obligatorios arriba, lo demás precargado u opcional. [Decidido 28-nov, principio de fricción] [Agregado de Claude por confirmar, el conteo de abajo]

> **POR DECIDIR (32).** ¿Quién puede cerrar la cirugía? a) Solo el cirujano; b) cualquiera que haya entrado (cirujano o residente), y queda quién la cerró; c) cualquiera del servicio. **Recomendación: b.**

> **POR DECIDIR (33).** El cuaderno preguntaba por dos toques («¿herida limpia?» y «¿se dejó implante?»); la decisión del 1-dic por la tarde los fundió en uno, «tipo de herida». Queda por confirmar el catálogo exacto. **Recomendación (N10):** limpia · limpia con implante · contaminada · infectada, y que «con implante» se guarde aparte (precargado por el material) para que una cirugía contaminada con implante también tenga 90 días de seguimiento.

> **POR DECIDIR (34).** ¿Dónde se elige la salida del paciente tras la cirugía (alta, prealta, en evolución)? a) En el cierre, un toque, y Piso lo puede cambiar; b) solo en Piso, después; c) la propone el sistema. **Recomendación: a.**

> **POR DECIDIR (15d).** Consumo de material en el cierre: a) desde la tanda 2 como confirmación sencilla de lo planeado («usé lo planeado / cambió / no se usó», con texto) y foto de la hoja; el cálculo contra contrato llega con Administrativo; b) todo hasta tener contratos. **Recomendación: a.**

### Criterios de aceptación (sección 8)

- No se puede guardar el cierre sin los cuatro obligatorios; sí se puede sin horas, sin material y sin foto.
- Cerrar como realizada una cirugía de un internado hace nacer la Rx de control; con sangrado de 150 ml o «cirugía mayor: sí», también la Hb de control.
- El tipo de herida sale precargado «limpia con implante» si la cirugía llevaba material y «limpia» si no.
- Cerrar dos veces (doble toque o reintento) no duplica nada.
- El cierre guarda quién lo llenó y quién operó; pueden ser personas distintas.
- Las cirugías cerradas aparecen al día siguiente en «Cirugías realizadas» del censo con planeada contra realizada, quién operó, sangrado, complicaciones y material.

**Toques objetivo (caso normal, se hizo lo planeado, sin complicaciones):** Sí · Sí · No · escribir el sangrado · material «lo planeado» · salida del paciente · Guardar = **7 toques más la cifra**. Tope aceptable: 8.

---

## 9. Suspensiones y bandeja

1. Cuando una cirugía programada no se realizó, el cierre pregunta «¿se suspendió?» y la **causa**, en cinco grupos («se quedan todos»): [Aceptada en planeación §8]
   1. **Material**: no llegó, el proveedor falló, llegó incompleto.
   2. **Paciente**: no llegó en ayuno, se descompensó, no suspendió la anticoagulación, le subió la presión, se arrepintió.
   3. **Valoración**: faltó la prequirúrgica, o interna lo rechazó a última hora.
   4. **Recursos del hospital**: no hubo quirófano, no hubo anestesiólogo, no hubo cama de recuperación, faltaron insumos.
   5. **Fuerza mayor**: una urgencia desplazó a la programada.
2. **Suspendida = la que se cae el mismo día**, con causa. Mover la fecha con anticipación es reprogramación. [Decidido 1-dic]
3. La reprogramación **no es inmediata**: «primero ver la causa». Si fue por medicina interna hay que pedir la valoración; si fue por material hay que pedir material. [Ángel planeación §8]
4. Las suspendidas quedan en **una bandeja «que esté recordando continuamente»**, con la razón. [Ángel planeación §8]
5. Desde ahí se reprograma «y ya no tenga que llenar todo lo que llenó la vez pasada, simplemente que lo agregue a la programación». [Ángel planeación §8]
6. Cada suspendida muestra **qué le falta** (esperando material, esperando valoración) y **parpadea** si lleva mucho tiempo. [Aceptada en planeación §8] A los 7 días. [Agregado de Claude por confirmar, §19.4]
7. El motivo de suspensión queda ligado al paciente. [Aceptada en planeación §8]
8. **Mapa de calor de suspensiones** por día y por causa. [Aceptada en planeación §8] (Se entrega con la estadística, sección 15.)
9. **No se avisa automáticamente al paciente** después de una suspensión: genera inconformes. [Ángel planeación §8]
10. Para pacientes de consulta externa con Telegram o correo: avisar «con una razón leve» y que «acuda con su médico tratante». **Quedó en pausa**: «necesito pensar bien ese flujo». No se construye hasta que lo decida. [Ángel planeación §8]
11. Autoconsulta del familiar: cirugía suspendida se informa **sin motivo**: suspendida, pendiente de reprogramación, acuda con su médico tratante. Programada: fecha tentativa con la leyenda de sujeta a cambios. [Decidido 28-nov] (La autoconsulta es del bloque Administrativo; aquí solo se fija el dato que leerá.)
12. La **defunción** del paciente no cuenta como suspensión en el indicador: debe poder distinguirse. [Indicadores: CUMAE 14]
13. Cada fecha que se le dio a una cirugía cuenta por separado: suspendida dos veces son dos. [Indicadores: CUMAE 14, duda 2] [Agregado de Claude por confirmar]

> **POR DECIDIR (39).** ¿Quién registra la suspensión y su causa? a) Solo el jefe; b) cualquiera del equipo en tres toques, y el jefe puede corregir la causa; c) el cirujano. **Recomendación: b.**

> **POR DECIDIR (40).** ¿Qué pasa con el paciente de piso suspendido? a) Vuelve a la cola arriba, con etiqueta «suspendida × N»; si la causa deja algo por resolver nace condicionado a eso; b) estado propio «suspendido» en el censo; c) vuelve a «listo» sin más. **Recomendación: a** (usa lo ya construido de «condicionados»; no agrega estados al censo).

> **POR DECIDIR (41).** Al suspender a un paciente ya preparado, ¿nace el pendiente «Reiniciar dieta y medicamentos suspendidos»? a) Sí; b) no; c) solo si tenía anticoagulante suspendido. **Recomendación: a.**

> **POR DECIDIR (43).** ¿«Cancelada» distinta de «suspendida»? a) Sí: ya no se va a operar (alta voluntaria, manejo conservador, se operó en otro lado, defunción), con motivo, y no cuenta como suspensión; b) no. **Recomendación: a.**

> **POR DECIDIR (44).** Laboratorios que vencen con el paciente ya programado (pendiente de la entrevista 4): a) unos días antes nace «Actualizar laboratorios», la cirugía se pinta en amarillo y la fecha se conserva; b) pasa a condicionada y pierde su lugar; c) solo se avisa al programar. **Recomendación: a**, con 3 días de anticipación ajustables.

> **POR DECIDIR (N6).** Un internado con cirugía programada egresa (alta voluntaria, traslado, defunción): ¿la app la quita sola de la programación, con ese motivo, y le avisa al jefe? **Recomendación:** sí; si no, queda una cirugía «programada» de alguien que ya no está.

### Criterios de aceptación (sección 9)

- Suspender una cirugía de hoy pide grupo y causa; la cirugía sale del día, entra a la bandeja con su causa y lo que falta, y el paciente de piso vuelve a la cola.
- Intentar «suspender» una cirugía de pasado mañana ofrece moverla o quitarla de la programación, no suspenderla.
- Desde la bandeja, reprogramar conserva procedimiento, lado, material, cirujano y notas; solo se elige el hueco.
- A los 8 días en la bandeja el renglón parpadea (con el umbral de fábrica).
- Una suspendida por defunción no entra al numerador del porcentaje de suspensión.
- No sale ningún mensaje hacia el paciente.

**Toques objetivo:** suspender, **3** (Suspender → grupo → causa); reprogramar desde la bandeja, 3.

---

## 10. Urgencias fuera de programa

1. Las cirugías de urgencia entran fuera de programa, **por un camino rápido**, y **igual quedan registradas**. [Aceptada en planeación §15]
2. No se les reserva hueco; la urgencia desplaza a lo programado y eso es causa de suspensión por fuerza mayor. [Decidido 1-dic] [Aceptada en planeación §8]
3. En festivo solo hay urgencias. [Decidido 1-dic]
4. Se registran las nocturnas como nocturnas (no se finge que son vespertinas). [Decidido 1-dic]
5. Las urgencias no entran a los indicadores de oportunidad ni de suspensión; sí cuentan en el uso de salas y en cirugías por sala. [Indicadores: CAISN 09, CAISN 11, CUMAE 14]
6. El ingreso posquirúrgico de Piso debe quedar ligado a su cirugía registrada: hoy se puede ingresar un posquirúrgico indicando solo al cirujano, y ese paciente queda sin cirugía en el sistema. [Hallazgo del cuaderno §6.1.9; se corrige en este bloque] *No comprobé la función de ingreso completa.*

> **POR DECIDIR (35).** ¿Cuándo se registra la urgencia? a) Al entrar: «Entró a quirófano» rápido (paciente, qué se hará, quién opera) y se cierra al salir; b) solo al salir, en un paso; c) las dos formas. **Recomendación: c, empujando la primera** (si no existe mientras ocurre, no hay «En quirófano» ni regla de 6 h en la entrega).

> **POR DECIDIR (36).** Si la urgencia tumba una programada: a) la app pregunta «¿desplazó a alguna?» y con un toque la marca suspendida por fuerza mayor; b) nada; c) la mueve sola. **Recomendación: a.**

> **POR DECIDIR (37).** Paciente operado de urgencia que no estaba en el censo: a) el registro rápido pide lo mínimo (nombre, NSS, diagnóstico) y al salir ofrece «Ingresar a piso» con los datos puestos; b) primero se ingresa y luego se registra; c) se registra sin paciente y se liga después. **Recomendación: a.**

### Criterios de aceptación (sección 10)

- A las 03:00 un residente registra «Entró a quirófano» de un paciente que no está en el censo con nombre, NSS, diagnóstico, qué se hará y quién opera; aparece «En quirófano» en el tablero y en la entrega de las 07:00.
- Al cerrarla se ofrece «Ingresar a piso» con los datos puestos, y el ingreso queda ligado a esa cirugía.
- Marcar que desplazó a una programada deja a esa en la bandeja con causa «fuerza mayor: urgencia» y el enlace a la urgencia.
- La urgencia no aparece en el denominador de suspensión ni en oportunidad.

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

> **POR DECIDIR (45).** ¿Por dónde solicita el médico de consulta externa? a) Dentro de Argus, con su acceso de siempre (ya está identificado; no elige nombre); b) enlace público donde elige su nombre, como dijo en planeación. **Recomendación: a.** Cuando se habló de enlace público no existía el acceso por persona; hoy cada médico ya entra con su enlace y su huella, y la app ya se puede agregar a la pantalla de inicio. **Si elige b, se respeta lo dicho en planeación tal cual.**

> **POR DECIDIR (46).** Campos de la solicitud: a) la lista de planeación más procedimiento, concertada o no, ruta prevista (ambulatoria / con ingreso) y teléfono; b) solo la lista de planeación; c) menos. **Recomendación: a.**

> **POR DECIDIR (47).** ¿El médico propone fecha? a) No; b) puede anotar «fecha deseada» y el jefe decide; c) elige hueco él mismo. **Recomendación: b.**

> **POR DECIDIR (48).** ¿Cuánto protocolo se pide del externo? a) Mínimo: valoración (sí / no / no requiere) y fecha de laboratorios, con aviso si vencen antes de la cirugía; b) completo, como en piso; c) nada. **Recomendación: a.**

> **POR DECIDIR (49).** ¿Cuándo entra al censo el externo con ingreso? a) Cuando llega: «Ingresó» de un toque abre el ingreso con sus datos puestos; b) solo después de operado; c) desde que se programa. **Recomendación: a.** (Resuelve planeación §6 y §20.5.)

> **POR DECIDIR (50).** ¿Y el ambulatorio? a) No entra al censo ni ocupa cama; vive en el tablero del día y en la estadística; b) entra unas horas; c) caso por caso. **Recomendación: a.**

> **POR DECIDIR (51).** El externo no se presentó: a) suspensión por causa del paciente («no se presentó») y vuelve a la lista; a la segunda, el jefe decide; b) baja; c) se reprograma solo. **Recomendación: a.**

### Criterios de aceptación (sección 11)

- Un médico de base llena la solicitud en su teléfono y el paciente aparece en la cola con etiqueta «externa», su prioridad y sus días de espera.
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
11. Versión ligera: enlace único por programación, sin cuenta para el proveedor, que caduca a los 7 días o al responder; correo con Resend. [Agregado de Claude por confirmar, §19.8]
12. Contratos, precios y devengo son del bloque Administrativo (Adm. §4); aquí solo se deja el consumo anotado en el cierre.

> **POR DECIDIR (15a).** ¿Quién pide el material y con cuántos días? a) El jefe al programar; b) el cirujano; c) quien programe, y el sistema recuerda a N días de la cirugía. **Recomendación: c con 3 días** (depende de cómo trabaje el proveedor).

> **POR DECIDIR (15b).** El proveedor dice «no tengo»: a) la cirugía se pinta en rojo, aviso al jefe y se ofrece mover o cambiar material; b) se suspende sola; c) solo se anota. **Recomendación: a.**

> **POR DECIDIR (15c).** Lo que escribe el médico no está en el catálogo: a) se guarda como «fuera de catálogo» y el jefe lo ve; b) no se deja guardar. **Recomendación: a.**

### Criterios de aceptación (sección 12)

Se escriben con el catálogo real en la mano. Mínimos ya comprobables: escribir «tornillo cortical» devuelve sus coincidencias con clave; la hoja imprime nombre y clave; el enlace del proveedor muestra solo el material de esa cirugía, sin datos clínicos del paciente, y deja de servir al responder o a los 7 días.

---

## 13. Hojas impresas

1. «Toda la aplicación tiene que tener formatos imprimibles.» [Ángel planeación §10]
2. Las hojas quirúrgicas oficiales las imprime PHEDS; Argus no las imprime. [Ángel planeación §10]

### 13.1 Hoja de programación del día (puente manual)

3. Reporte de las cirugías programadas: paciente, diagnóstico, cirugía planeada, material por paciente y «lo necesario para llenar el formulario directamente en PHEDS». El jefe programa, imprime la hoja y se la da al residente para que la capture: «solamente va a tener que copiarlo». [Ángel planeación §10]
4. En **PDF**, para mandarlo por WhatsApp o darlo en físico. [Ángel planeación §10]
5. **Una por día, agrupada por sala y turno**, con paciente, NSS, cama, diagnóstico, cirugía, cirujano (nombre completo y matrícula), material y avisos (alergias, anticoagulante). [Decidido 1-dic] [Ángel planeación §7]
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

> **POR DECIDIR (16c).** Hoja por cirugía con QR: a) después: primero el cierre dentro de la app (todos tienen acceso propio) y el QR como atajo más adelante; b) desde el inicio. **Recomendación: a.** El QR nació para evitar el inicio de sesión, que hoy está resuelto de otra forma. **Si elige b, se construye como dijo en planeación.**

> **POR DECIDIR (16d).** Informes de 5 días y del mes: a) al final, con la estadística; b) junto con la hoja del día. **Recomendación: a.**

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
| Cirugía programada que pasó sin cierre ni suspensión | Jefe | 24 h después de la fecha | [Ángel planeación, Adm. §4] · plazo [Agregado de Claude por confirmar] |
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
7. Porcentaje de fracturas de cadera operadas en menos de 48 horas. [Agregado de Claude por confirmar, §9]
8. Expediente del médico: días quirúrgicos, vacaciones y su estadística de cirugías, suspensiones y conflictos, todo junto. [Aceptada en planeación, Adm. §2] (Lo de conflictos es del bloque Administrativo y solo lo ve el jefe.)
9. El manual no trae indicadores por médico: la estadística por cirujano es tablero interno y no se presenta como indicador oficial. [Indicadores: propuesta de primera tanda, hallazgo 4]

> **POR DECIDIR (17c).** Estadística por cirujano, ¿quién la ve? a) Solo el jefe; b) cada médico la suya y el jefe todas; c) todos. **Recomendación: b.**

> **POR DECIDIR (Indicadores, pregunta 1).** «Top médico del mes»: ¿qué lo define? **Recomendación:** un tablero con varias columnas (cirugías, suspensiones atribuibles, tiempo) sin ganador único.

### Criterios de aceptación (sección 15)

- Con los datos de demostración, el resumen de la semana cuadra a mano: hechas + suspendidas + movidas = programadas.
- Las duraciones por cirujano usan solo cirugías con salida real y distinguen las de captura tardía.
- El mapa de suspensiones de un mes muestra cada día con su número y, al tocarlo, las causas.

---

## 16. Lo que alimenta a Piso y a Indicadores

### 16.1 A Piso (ya construido del lado de Piso; hoy solo funciona con datos sembrados)

| Lo que Piso espera | Quién lo produce en este bloque |
|---|---|
| Estado **«Programado»** del paciente | Dar fecha (sección 5). Lo pone solo la programación. [Decidido 28-nov] |
| El pendiente **«Programar cirugía»** se cierra solo | Dar fecha. Si la cirugía se suspende o se quita, renace con su antigüedad original. [Decidido 30-nov] |
| **«Preparar para mañana»** | Las cirugías programadas para el día siguiente; si la fecha cambia, se reinicia. [Decidido 29-nov] |
| **Cirugías de hoy** en «Hoy en el piso» y en el tablero | Programadas, realizadas y suspendidas del día. [Decidido 29-nov] |
| **«Cirugías realizadas»** del censo del día siguiente, en pantalla y en el impreso | El cierre (sección 8). [Decidido 28-nov] |
| **Rx de control** automática | El cierre como realizada. [Decidido 30-nov] |
| **Hb de control** (cirugía mayor o sangrado mayor de 100 ml) | El cierre: sangrado y «cirugía mayor». [Decidido 28-nov] [Decidido 29-nov] |
| **Tres salidas** del operado (alta, prealta, en evolución) | El cierre o Piso (pregunta 34). [Decidido 28-nov] |
| **Ingreso posquirúrgico** con el cirujano como tratante | Ligado a la cirugía registrada, incluida la de urgencia. [Decidido 29-nov] |
| **Entrega de guardia**: cirugías realizadas, suspendidas y sin salida | Secciones 7 y 9. [Decidido 28-nov] [Decidido 30-nov] |

Regla de obra: **nada de esto se rehace en Piso**; el bloque escribe los mismos datos que Piso ya lee. Lo que se retira o migra está en el modelo §3.

### 16.2 A Indicadores

Regla: todo lo que Argus puede calcular se calcula solo; es siempre la **versión del servicio**, no la cifra oficial del hospital. [Decidido 1-dic]

| Indicador | Qué debe capturar este bloque | Ficha |
|---|---|---|
| Uso del tiempo de quirófano en días hábiles | Entrada y salida de sala (o inicio y fin) de cada cirugía, sala, salas-turno asignadas cada día, festivos | [Indicadores: CAISN 09 / CUMAE 15] |
| Uso de quirófano en fin de semana | Lo mismo, sábados y domingos | [Indicadores: CUMAE 13] |
| Cirugías por sala al mes | Cirugías cerradas como realizadas y salas asignadas | [Indicadores: CUMAE 12] |
| Oportunidad quirúrgica a 20 días hábiles | Fecha de solicitud, fecha de realización, concertada o no, origen (para excluir urgencias), festivos | [Indicadores: CAISN 11 / CUMAE 11] |
| Suspensión de cirugías electivas | Cada fecha dada con su desenlace, la causa, y la marca de defunción | [Indicadores: CUMAE 14] |
| Infección de sitio quirúrgico en cirugía limpia | Tipo de herida al cierre; registro de infección ligado a la cirugía, también después del egreso; seguimiento 30 días, 90 con implante; la anota el médico tratante | [Indicadores: IN_AAS 02] [Decidido 1-dic] |
| Infecciones por 1,000 días estancia | Registro de toda infección con su tipo (de Piso); la de sitio quirúrgico se liga a su cirugía | [Indicadores: IN_AAS 01] [Decidido 1-dic] |

> **POR DECIDIR (17e).** Seguimiento de infección de un paciente ya egresado: a) lista «Mis operados en seguimiento» para el tratante, con un toque «sin infección / con infección»; b) solo si reingresa. **Recomendación: a.**

### Criterios de aceptación (sección 16)

- Con solo usar el bloque (sin datos sembrados), el censo muestra «Programado», «Preparar para mañana» y «Cirugías realizadas» correctamente.
- Las pruebas de Piso que ya existen siguen pasando sin cambiar lo que comprueban.
- Para un mes de datos de demostración, cada indicador de la tabla se puede recalcular a mano con el numerador y el denominador que la pantalla enseña.

---

## 17. Descartado (no se construye)

Lo dijo el Dr. Ancona; no se especifica ni se retoma sin que él lo pida.

1. **Devolución de material no usado**: el material suele quedarse en resguardo. [Ángel planeación §18]
2. **Consentimiento informado**: ya lo genera PHEDS. [Ángel planeación §18]
3. **Trazabilidad de lotes de implantes**: los proveedores traen material sin etiquetar; queda para futuras funciones. [Ángel planeación §18]
4. **Conteo de segunda suspensión con aviso automático al paciente.** [Ángel planeación §18]
5. **Impresión de las hojas quirúrgicas oficiales**: son de PHEDS. [Ángel planeación §10]
6. **Cuentas por cirujano** como requisito: en segundo plano, «si es que el cirujano está interesado». [Ángel planeación §17] (Nota: hoy todo médico ya tiene acceso propio a Argus; eso no revive esta idea, solo cambia el contexto de las preguntas 45 y 16c.)
7. **Portal de proveedor con cuenta**: se queda en el enlace único. [Decidido en el plan, §5.13]
8. **Indicadores de consulta externa**: fuera de la plataforma. [Decidido 1-dic]
9. **Cualquier integración, lectura o envío a PHEDS u otro sistema del Instituto.** [CLAUDE.md]
10. Vista «una columna por sala con horas». [Auditoría H-24]

---

## 18. Resumen de lo que falta decidir

**Frenan la tanda 0:** N1 (salas del servicio o del hospital), N2 (horarios del nocturno y de los tramos), N3 (festivos locales y jornada acumulada en festivo). Las tres tienen valor recomendado editable; si se aceptan, la tanda 0 no espera a nadie.

**Frenan la tanda 1:** 16b y N5 (versiones y cambios tras publicar), 42 (quién mueve), 38 (cambio tardío), 17a (residentes ven lo tentativo), 28 (equipo especial), N7 (fechas pasadas).

**Antes de la tanda 2:** 25, 26, 27, 29, 30, 31, 32, 33/N10, 34, 35, 36, 37, N4, 15d, 17d, 17f.

**Antes de la tanda 3:** 39, 40, 41, 43, 44, N6.

**Antes de la tanda 4:** 45 (enlace público o acceso propio), 46, 47, 48, 49, 50, 51, 52.

**Antes de la tanda 5:** 53 a 60, 17b, y las preguntas abiertas del análisis de vacaciones.

**Antes de la tanda 6:** 15a, 15b, 15c, y la entrega de los Exceles de contratos.

**Antes de la tanda 7:** 16c (QR), 16d, 17c, 17e, y qué define el «top médico».

**Agregados de Claude de planeación (§19) que siguen sin confirmar:** tiempo muerto de 45 min; etiqueta piso/externa con piso pesando más; preguntar el día de la cirugía si el externo ingresa; parpadeo de la bandeja a los 7 días; reloj de cadera amarillo a 24 h y rojo a 48 h; QR que deja de servir al cerrar; catálogo que sugiere y el médico confirma; enlace único del proveedor con caducidad de 7 días. Más el de Administrativo: alerta de cirugía sin cierre a las 24 h.

**En pausa por decisión suya:** aviso de suspensión a pacientes de consulta externa; texto y anticipación del aviso al paciente de su cirugía.

## 19. Lo que no comprobé

- No se ejecutó nada: ni la aplicación, ni la base, ni las pruebas. Todo sale de leer documentos, migraciones y código en la rama `foundation` (migraciones hasta la 0220).
- Qué tan lleno está el catálogo de procedimientos y si todos traen complejidad y duración.
- El estado de la pantalla de días quirúrgicos y de consulta por médico (la tabla existe).
- La función de ingreso posquirúrgico completa; solo la parte que liga la cirugía.
- Que cada pantalla que hoy enseña el motivo de una ausencia sea la que creo (plantilla y guardias); lo comprobado es que la base se lo entrega a todo el personal.
- Las metas y fórmulas de indicadores salen de `docs/indicadores/`, no del manual original.
- Los horarios y festivos de la referencia del IMSS se toman de ese documento, no los volví a cotejar con sus fuentes.
