# Cuaderno de preparación: Quirófano y Agenda del servicio

Preparado el 1-dic-2026 para la entrevista de estandarización con el Dr. Ancona. **No es una especificación ni una orden de construir.** Reúne lo que ya está decidido, lo que falta decidir y una propuesta de orden. El resultado de la entrevista irá a `docs/especificacion/quirurgico.md`, que es lo que seguirán los escritores.

Revisado contra la rama `foundation` (migraciones hasta la 0190). Frontera de siempre: Argus es independiente de PHEDS y de cualquier sistema del Instituto; el único puente es un PDF que una persona copia a mano.

## En corto

- **El módulo tiene 12 piezas** (sección 1). Cuatro ya tienen sus reglas decididas casi completas (cierre de cirugía, suspensión, cirugías sin hora de salida, capacidad por turno); el resto tiene huecos que solo el jefe puede llenar.
- **Agenda: se recomienda una sola agenda del servicio, con capas**, que se construye como cimiento delgado y de la que la programación quirúrgica es la primera capa que se captura. No un calendario de quirófano por un lado y otra agenda después (sección 2).
- **Orden propuesto: ocho tandas** (sección 3). La primera que el jefe puede probar es «configuro mis salas y festivos y veo la agenda con guardias y ausencias»; la segunda, «programo a un paciente listo y sale en el censo, en la agenda y en la hoja del día».
- **El cuestionario tiene 74 preguntas en 17 rondas** (sección 4): 60 numeradas y 14 más cortas al final. Las primeras 6 rondas (24 preguntas) y la primera de la ronda 16 (la hoja del día) son las que frenan el arranque; las demás pueden contestarse cuando se acerque su tanda.
- **Carencia principal de hoy:** la tabla de cirugías existe, pero ninguna pantalla ni función crea una cirugía. Todo lo que el censo muestra de cirugías («Programado», «Preparar para mañana», «Cirugías realizadas») solo funciona con datos sembrados de demostración (sección 6).

---

## 1. Mapa del módulo

### 1.1 Las piezas

Clave de la columna «Decisión»: **Decidido** (hay regla escrita), **Parcial** (hay idea aceptada pero faltan reglas), **Abierto** (no se ha hablado).

| # | Pieza | Qué hace | Decisión | Dónde está escrito | Qué existe hoy en Argus |
|---|---|---|---|---|---|
| 1 | **Cola de espera quirúrgica** | Una sola lista con dos entradas: pacientes de piso listos y pacientes de consulta externa. Piso pesa más. | Parcial | Plan §5.3; origen quirúrgico §4–5 | La parte de piso ya existe como tarjeta «Programación» del tablero (listos y condicionados). No hay cola de externa. |
| 2 | **Solicitud de cirugía** | El dato con que nace una cirugía: qué se va a hacer, a quién, si lleva material, si es concertada. | Parcial | Plan §5.3–5.4; dec. indicadores 1-dic («concertada / no concertada, un toque») | Nada. El renglón «listo» del tablero hoy solo abre la ficha. |
| 3 | **Programación** | Dar fecha, sala, turno, orden, cirujano y duración. Una cirugía puede programarse varias veces. | Parcial | Plan §5.2 y §11.3; dec. censo 28-nov («por turno y con horario asignado; la duración se pone al programar»); auditoría H-03 | Solo una fecha suelta por cirugía (`cirugia_preparacion.fecha_cirugia`), que solo el jefe puede poner y solo sobre una cirugía que ya exista. |
| 4 | **Salas y turnos** | Cuántas salas tiene el servicio, en qué turnos y qué días. | Parcial | Plan §5.2; dec. indicadores 1-dic («salas por turno y festivos: los captura el jefe en Configuración») | Solo tres cifras en la configuración (inicio de turnos 08:00 y 14:00, tiempo muerto 45 min, 2 cirugías sin aviso). No hay catálogo de salas. |
| 5 | **Calendario / Agenda** | Ver la programación junto con ausencias, guardias y festivos. | Abierto (arquitectura) | Plan §5.1 y §6.2 («calendario maestro»); dec. 1-dic vacaciones («planearla con cuidado») | Componente de calendario y rejilla de quirófano del sistema de diseño, con datos de muestra. Sin conectar a datos reales. |
| 6 | **Tablero del día de quirófano** | Qué se opera hoy, en qué va cada una, qué se cayó. | Parcial | Dec. embudos 29-nov («cirugías del día: programadas, realizadas, suspendidas, por operar»); dec. navegación 30-nov (tarjeta «Cirugías de hoy» oculta hasta que exista el bloque) | «Hoy en el piso» ya cuenta cirugías por guardia de entrada, pero no hay quien las registre. |
| 7 | **Cierre de cirugía con tiempos** | Reporte al salir: se hizo, cuál, complicaciones, sangrado, horas, material. | Decidido (casi todo) | Dec. censo 28-nov (orden y obligatorios); dec. cirugías sin salida 30-nov (tope de 6 h) | Columnas listas en `cirugias`. Ninguna pantalla. |
| 8 | **Suspensiones con causa** | Registrar la que se cayó y por qué; bandeja para reprogramar sin recapturar. | Decidido (regla) / Parcial (flujo) | Plan §5.5; dec. indicadores 1-dic («suspendida = la que se cae el mismo día; mover antes es reprogramación») | Solo un contador que nadie mueve. |
| 9 | **Material** | Catálogo con claves del contrato, plantillas por cirugía, confirmación con el proveedor. | Parcial; depende de insumos | Plan §5.7–5.8; ESTADO («Insumos: Exceles de contratos», pendiente de Ángel) | Solo la casilla «requiere material» en `cirugias`. |
| 10 | **Hojas impresas** | Hoja de programación del día (puente manual) y hoja por cirugía con QR. | Parcial | Plan §5.9–5.10; origen quirúrgico §10–11 | Plantilla PDF de la hoja **por cirugía** (con QR y código de barras) hecha con datos de demostración. La hoja **del día** no existe. |
| 11 | **Lo que alimenta al censo** | Estado «Programado», preparar para mañana, cirugías realizadas de ayer, Rx de control, Hb de control, tres salidas tras la cirugía. | Decidido | `docs/especificacion/censo.md` §4; dec. censo 28-nov; dec. historial de pendientes 30-nov | Construido del lado de Piso; espera a que Quirófano le mande cirugías reales. |
| 12 | **Lo que alimenta a los indicadores** | Uso de salas, cirugías por sala, oportunidad a 20 días hábiles, suspensión, infección de sitio quirúrgico. | Decidido qué medir; falta capturarlo | `docs/indicadores/mapa-argus.md`; dec. indicadores 1-dic | Nada se captura todavía. |

Piezas vecinas que el plan ubica en este bloque y conviene no perder de vista: **urgencia fuera de programa** (plan §5.12), **reloj de fractura de cadera** (plan §5.6; se detecta por CIE-10 S72.0–S72.2 y cuenta desde el ingreso a piso, dec. 28-nov), **estadística por cirujano** (plan §5.12), **aviso al paciente** (plan §5.11; Telegram va al final, ESTADO).

### 1.2 Cómo se conecta con lo ya construido en Piso

| Lo que ya hace Piso | Cómo lo usa Quirófano | Estado |
|---|---|---|
| **Protocolo prequirúrgico** siempre a la vista (laboratorios, ECG, Rx de la lesión, tele de tórax, VPO, VPA) | Es la «llave» para entrar a la cola. Quirófano no lo vuelve a preguntar. | Construido (dec. historial 30-nov) |
| **«Programar cirugía»** nace solo cuando el paciente cumple; se cierra solo al programarse | Es el punto de enganche: tocar «Programar» en un listo abrirá la solicitud y la programación. El código ya dejó el gancho (`rutaProgramar`). | Construido el pendiente; el destino es de este bloque (dec. 30-nov: «al tocar Programar ahí se abrirá el módulo de Quirófano») |
| **Listos y condicionados** en la tarjeta «Programación» del tablero del jefe | Son la mitad «piso» de la cola. Falta decidir si un condicionado se puede programar (pregunta 20). | Construido |
| **Vigencia de laboratorios: 30 días** | Al programar hay que avisar si vencen antes de la fecha; y falta la regla del paciente ya programado al que se le vencen. | Vigencia construida; lo segundo quedó «para el bloque de Quirófano» (entrevista 4) |
| **Estado «Programado»** del paciente | Lo pone solo la programación. | Construido, pero hoy solo se alcanza con datos sembrados |
| **Preparar para mañana** (ayuno, indicaciones, suspender anticoagulante, antibiótico) | Sale sola de las cirugías programadas para el día siguiente. Si la fecha cambia, se reinicia. | Construido |
| **Rx de control automática** al completarse una cirugía | La dispara el cierre de cirugía. | Construido del lado de Piso |
| **Hb de control** (cirugía mayor o sangrado > 100 ml) | La dispara el cierre (sangrado en ml y «cirugía mayor sí/no»). | Construido del lado de Piso |
| **Tres salidas tras la cirugía** (alta, prealta, en evolución) | El cierre o el piso eligen la salida (pregunta 34). | Construido |
| **Ingreso posquirúrgico** (el tratante es el cirujano; casilla «el médico fue suplido») | Debe ligarse a la cirugía registrada; hoy puede ingresarse un posquirúrgico sin cirugía en el sistema. | Construido; el enlace con una cirugía real falta |
| **Cama** (propia, prestada, sin cama, fuera de la unidad) | La hoja del día y el tablero deben decir dónde está el paciente; un «fuera de la unidad» o «sin cama» programado necesita aviso. | Construido |
| **Guardias** (A→B→C→D, entrega de guardia a guardia) | La cirugía pertenece a la guardia en la que entró; la entrega pregunta por cada cirugía sin salida. | Guardias construidas; la parte de cirugías sin salida está decidida y sin construir (dec. 30-nov) |
| **Ausencias de médicos** (el ausente no entra al rol de tratante) | Aviso «está ausente, busca suplente» al programar. | Tabla y captura por el jefe construidas |
| **Días quirúrgicos y de consulta por médico** | Sirven para proponer cirujano y avisar «no es su día». | Tabla construida (`asignaciones_semanales`); *no comprobé qué tan completa está la pantalla* |

### 1.3 Ya decidido — solo confirmar (no se vuelve a preguntar)

Se listan para leerlos de corrido al inicio de la entrevista; si alguno ya no le convence, ahí se corrige.

**Capacidad y horarios**
1. Turnos de fábrica: matutino 08:00, vespertino 14:00 (plan §11.3).
2. Dos cirugías por turno sin aviso; aviso desde la 3.ª pequeña o la 4.ª cualquiera; una de alta complejidad ocupa el turno. **Nunca bloquea** (plan §5.2 y §11.3).
3. Tiempo muerto entre cirugías: 45 min, ajustable entre 30 y 60 (plan §11.3).
4. Duración estimada de fábrica: menor 60 min, mayor 150, alta 360; se ajusta por cirugía al programar (dec. 28-nov, tercera ronda).
5. La programación va por turno y con horario asignado (dec. 28-nov).
6. Se programa hasta con 5 días de antelación (plan §5.3; dec. 28-nov).

**Quién y cómo**
7. «Programado» = ya tiene fecha en el calendario; turno y cirujano se asignan al programar, no antes (dec. 28-nov, E-06).
8. No hay paso aparte de «autorizar turno»: quien programa es el jefe (auditoría H-48). *Se pregunta de nuevo en la ronda 3 porque ahora existen suplente del jefe y médicos con acceso propio.*
9. Una cirugía es un solo registro con vida propia (en cola → programada → realizada / suspendida / cancelada) y puede tener varias fechas a lo largo del tiempo (auditoría H-02, H-03).
10. Cola única; piso pesa más que externa (plan §5.3).
11. Prioridad sugerida en piso: mayor estancia, niños, adultos mayores, a criterio de quien programa (plan §5.3). En externa: riesgo de trabajo, enfermedad general, ambulatorios sin incapacidad (plan §5.3).

**El día de la cirugía y el cierre**
12. Ayuno, anticoagulación y profilaxis: tres palomitas opcionales el día de la cirugía; no bloquean (dec. 28-nov).
13. Cierre, en este orden: ¿se realizó? → ¿la planeada? → ¿complicaciones? → sangrado en ml → hora de inicio (precargada) → hora de término → material → foto de hoja de consumo. Obligatorios: se operó, cirugía realizada, complicaciones, sangrado (dec. 28-nov).
14. Complicaciones del cierre: cardiopulmonar, sangrado mayor al esperado, lesión neurovascular, fractura o falla de material, anestésica, otra (dec. 28-nov).
15. «Cirugía mayor» la marca el médico, sí/no (entrevista 3).
16. Hb < 10 al programar: aviso que no bloquea (dec. 28-nov).
17. Valoración condicionada cuenta como hecha y la condición se muestra al programar (dec. embudos 29-nov).

**Cirugías sin hora de salida** (dec. 30-nov, completa)
18. La cirugía pertenece a la guardia en que entró. Tope creíble de 6 h, ajustable. Dentro del tope: «En quirófano». Pasado: «Sin cierre registrado» y pendiente «Registrar término de cirugía». La entrega de guardia pide una respuesta de un toque por cada una. El sistema nunca inventa una hora de salida; la capturada después queda marcada como tardía.

**Suspensiones**
19. Suspendida = la que se cae el mismo día, con causa. Mover la fecha con anticipación es reprogramación (dec. indicadores 1-dic).
20. Cinco grupos de causa: material, paciente, valoración, recursos del hospital, fuerza mayor (plan §5.5).
21. Bandeja de suspendidas siempre visible, con qué le falta; parpadea a los 7 días; se reprograma sin volver a llenar (plan §5.5 y §11.3).
22. No se avisa automáticamente al paciente de piso tras una suspensión (plan §5.5 y §5.13).

**Hojas y frontera**
23. La hoja de programación del día es solo PDF para copiar a mano; nada importable ni «copiar campo por campo» (auditoría, sección de frontera).
24. Hoja por cirugía con QR que abre el cierre y deja de servir al cerrarse (plan §5.9 y §11.2).

**Indicadores**
25. Al solicitar se marca concertada / no concertada. Salas por turno y festivos los captura el jefe. Tipo de hospital lo elige el jefe en Configuración (dec. indicadores 1-dic).
26. Infección de sitio quirúrgico: vigilancia interna, la anota el médico tratante, 30 días de seguimiento y 90 con implante (dec. indicadores 1-dic).
27. Cirugía programada sin cierre: alerta a las 24 h (plan §11.3).

**Autoconsulta del familiar**
28. Programado: muestra la fecha tentativa con la leyenda de «sujeta a cambios». Suspendida: sin motivo, «acuda con su médico tratante» (dec. 28-nov). *Ojo: en el mismo documento, la fila E-10 dice «nunca fechas» y más abajo se corrige a «la fecha tentativa sí se muestra». Vale la segunda; conviene que el jefe lo confirme de viva voz.*

**Descartado** (no retomar): devolución de material, consentimiento informado, lotes de implantes, cuentas por cirujano, portal de proveedor con cuenta (plan §5.13 y §8.3).

### 1.4 Dos cosas escritas que hoy chocan entre sí

1. **Horas del cierre.** La decisión del 28-nov habla de «hora de inicio y hora de término»; los indicadores (CAISN 09, CUMAE 15) piden **entrada y salida de sala**; y la decisión del 30-nov habla de «hora de entrada / hora de salida». No son lo mismo (entre entrar a sala e incidir pueden pasar 40 minutos). Pregunta 29.
2. **Turno nocturno.** La configuración y el calendario solo conocen matutino y vespertino; la decisión del 30-nov describe cirugías nocturnas (20:00 y 00:00), y la hoja por cirugía ya acepta «nocturno». Pregunta 6.

---

## 2. La Agenda del servicio

### 2.1 La pregunta

¿Se hace **una agenda única del servicio, con capas**, como cimiento, y Quirófano es su primera capa? ¿O **un calendario propio de quirófano ahora** y otra agenda general después?

### 2.2 Recomendación: una sola agenda con capas, construida delgada

**Una agenda, muchas capas, y las pantallas de trabajo de Quirófano aparte.** Conviene separar dos cosas que suelen confundirse:

- **La Agenda** responde «¿qué pasa y quién está tal día?». Es para *ver* y para *avisar de choques*. Tiene capas que se prenden y apagan: cirugías, ausencias de médicos de base, ausencias de residentes, guardias, festivos y días sin quirófano, sesiones y eventos.
- **Las herramientas de Quirófano** (la cola, la rejilla sala × turno para programar, el tablero del día, el cierre) son para *trabajar*. Escriben en la agenda, pero no son la agenda.

Así, el jefe programa en la rejilla de Quirófano, y esa cirugía aparece sola en la Agenda junto a quién está de vacaciones y qué guardia toca. No hay dos calendarios que mantener.

**Por qué una sola:**

1. **El valor está en el cruce.** Lo que el jefe pidió desde el primer día es que el calendario le diga «ese médico está de vacaciones, ya no lo puedes programar» (origen quirúrgico §2). Eso exige que cirugías y ausencias vivan en el mismo lugar. Con dos calendarios, el cruce se hace de memoria, que es justo lo que Argus quiere evitar.
2. **Casi todo ya existe como dato.** Las ausencias de médicos ya se capturan; las guardias ya se calculan solas; los días quirúrgicos por médico ya tienen tabla. Solo faltan festivos, salas por día y la programación. La agenda es más *juntar* que *construir*.
3. **Los indicadores necesitan el mismo calendario.** «20 días hábiles» y «uso de salas en días hábiles» dependen de festivos y de salas por día. Si eso vive en la agenda, se captura una vez.
4. **Ya estaba aceptado.** El plan trae un «calendario maestro del servicio: cirugías, vacaciones, guardias, COCOIT» (plan §6.2; origen administrativo, «Aceptada»). Esto solo lo adelanta y lo vuelve el cimiento.
5. **Hacer dos sale más caro.** Un calendario de quirófano hecho aparte habría que deshacerlo o duplicarlo al llegar la agenda general.

**Riesgos y cómo se acotan:**

| Riesgo | Cómo se acota |
|---|---|
| Que «la agenda» se vuelva un proyecto enorme que retrase Quirófano | Se construye **delgada**: la primera versión solo *muestra* lo que ya existe (guardias, ausencias, festivos, salas). Cada capa nueva llega con la tanda que la necesita. |
| Mezclar planes con hechos (un borrador de vacaciones que saque a un médico del rol) | Regla ya propuesta en el análisis de vacaciones: lo planeado y lo aprobado van aparte de la ausencia real, y se pintan con otro trazo (`docs/propuestas/asignador-de-vacaciones.md` §3.6). Igual para la programación: «tentativa» hasta publicarse (pregunta 11). |
| Demasiada información en una pantalla, sobre todo en teléfono | Capas apagadas por omisión según el papel; en teléfono, vista de lista por día, no cuadrícula de mes. |
| Que cada quien vea cosas que no le tocan | Se decide por papel qué capas ve cada uno (pregunta 3). No se opina aquí sobre reglas de privacidad; es decisión del jefe. |
| Que se intente programar *desde* la agenda en teléfono arrastrando | Programar se hace en la rejilla o con el botón «Programar»; la agenda en teléfono es de lectura y de atajos. |
| Que nazca atada a un solo hospital | Reglas del repositorio: todo con unidad y servicio, zona horaria del servicio, sin configuraciones de una sola fila. |

### 2.3 Qué se captura y qué se calcula

Principio del proyecto: se capturan hechos, el sistema deduce (plan §2.2). En la agenda, casi la mitad de lo que se ve **no lo teclea nadie**.

**Capturados** (alguien los escribe una vez):

| Evento | Quién | Cuándo se construye |
|---|---|---|
| Festivos y días sin quirófano (fumigación, mantenimiento, inventario) | Jefe | Tanda 0 |
| Salas y turnos que tiene el servicio cada día de la semana, y excepciones por fecha | Jefe | Tanda 0 |
| Cirugía programada (fecha, sala, turno, orden, cirujano) | Jefe o quien él autorice | Tanda 1 |
| Ausencias de médicos de base (vacaciones que fija el Instituto, incapacidad, permiso, comisión) y su suplente | Jefe | Ya existe la captura; el suplente es nuevo |
| Ausencias de residentes | Jefe | Ya existe la tabla; reglas en el análisis de vacaciones |
| Suplencias de guardia autorizadas | Jefe | Con vacaciones de residentes |
| Días quirúrgicos y de consulta de cada médico | Jefe | Ya existe la tabla |
| Sesiones, juntas, COCOIT, cursos, rotaciones | Jefe o quien delegue | Tanda 5 |

**Derivados** (se calculan solos de lo anterior o de Piso):

| Lo que se ve en la agenda | De dónde sale |
|---|---|
| Qué guardia toca cada día y quién la integra | Ancla de la rotación + orden fijo (ya construido) |
| Guardia que queda bajo el mínimo de residentes | Guardia del día − ausencias (decidido: solo avisa) |
| Día hábil o inhábil | Día de la semana + festivos |
| Huecos libres de quirófano | Salas del día − cirugías programadas |
| Turno sobrecargado | Número, complejidad y duración de las cirugías + tiempo muerto |
| «Cirujano ausente ese día» y «no es su día quirúrgico» | Cirugía × ausencias × días quirúrgicos |
| «Laboratorios vencen antes de la cirugía» | Fecha de toma + 30 días × fecha programada |
| Preparar para mañana | Cirugías de mañana |
| Cirugía en curso / sin cierre registrado | Hora de entrada + tope de 6 h |
| Rx de control y Hb de control pendientes | Cierre de cirugía |
| Fecha límite de oportunidad (20 días hábiles) de cada solicitud | Fecha de solicitud + calendario de días hábiles |
| Fin del seguimiento de infección (30 o 90 días) | Fecha de cirugía + si llevó implante |
| Fin de rotación de un rotante | Fecha de fin ya capturada en su ficha |
| Reloj de fractura de cadera (24 y 48 h) | Ingreso a piso + diagnóstico |

Regla práctica para la entrevista: **si algo se puede calcular, no se pregunta ni se captura**; solo se decide si se muestra y a quién.

### 2.4 Cómo la ve cada papel

| Papel | Qué ve al abrir | Qué puede hacer | En teléfono |
|---|---|---|---|
| **Jefe** | La semana completa con todas las capas; arriba, los choques («Dr. X ausente con 2 cirugías el jueves», «Guardia C con 1 residente el 14», «martes sin sala»). | Todo: programar, mover, capturar ausencias, festivos y eventos. | Lista por día con los choques primero; tocar un día abre su detalle. Programar con botón y huecos sugeridos, no arrastrando. |
| **Médico de base** | «Mis días»: sus cirugías programadas, sus días quirúrgicos y de consulta, sus ausencias; debajo, la programación general del servicio. | Leer; solicitar cirugía de consulta externa; cerrar sus cirugías. No mueve fechas (pregunta 9). | Lo mismo en lista; es su pantalla principal del bloque. |
| **Residente** | «Hoy y mañana»: qué se opera, en qué sala y a qué hora, qué hay que preparar; su guardia y cuándo le toca; sus vacaciones. | Leer; marcar preparación; marcar entrada y salida de sala; cerrar cirugía (preguntas 28 y 32). | Tarjetas por cirugía con botones grandes. Sin vista de mes. |

En escritorio, las tres vistas del calendario que ya tiene el sistema de diseño (mes, semana, agenda) más la rejilla sala × turno. La vista «una columna por sala con horas» no se usa: es de paga en la librería y el servicio piensa en turnos, no en líneas de tiempo (auditoría H-24).

### 2.5 Qué se construiría primero de la agenda

1. **Agenda base, de solo lectura:** festivos, salas por día, guardias y ausencias que ya existen. Entregable pequeño que ya sirve por sí solo (el jefe ve de un vistazo quién falta y qué guardia toca) y que valida la idea de capas antes de meterle cirugías.
2. **Capa de cirugías**, al construir la programación.
3. **Avisos de choque** (ausente, sin sala, festivo, laboratorios por vencer).
4. **Vistas por papel** («Mis días», «Hoy y mañana»).
5. **Vacaciones de residentes con validador**, suplencias y eventos del servicio.

---

## 3. Propuesta de orden de construcción por tandas

Cada tanda termina en algo que el jefe puede abrir y probar en staging con datos ficticios.

### 3.1 Datos mínimos de configuración que hacen falta antes

| Dato | Para qué | ¿Existe? |
|---|---|---|
| Tipo de hospital (HGZ, HGR, HGS, UMAE…) | Juego de indicadores y metas | No; solo hay «nivel de atención» 1–3 |
| Salas del servicio (nombre y orden) | Rejilla, hoja del día, cirugías por sala | No |
| Qué salas y turnos tiene el servicio cada día de la semana, y excepciones por fecha | Huecos, avisos, denominador del uso de salas | No |
| Horario de cada turno (inicio **y fin**) | Avisos de «no alcanza»; el indicador usa 6 h por sala-turno | Solo el inicio |
| Días en que se opera lo programado | Proponer fechas; días hábiles | No |
| Festivos y días inhábiles | Oportunidad a 20 días hábiles, uso de salas | No |
| Tope de duración creíble (6 h) | Cirugías sin salida | No |
| Causas de suspensión por grupo (editable) | Suspender en 3 toques | No |
| Lista de procedimientos habituales con su complejidad | Solicitud rápida y duración sugerida | Hay catálogo de procedimientos; *no comprobé qué tan lleno está ni si trae complejidad en todos* |
| Días quirúrgicos por médico | Proponer cirujano | Tabla sí |
| Zona horaria del servicio | Todas las fechas | Hoy la lógica usa la de Mérida; la regla del repositorio pide que lo nuevo reciba el servicio |

El **embudo de configuración inicial** se diseña al final con la app completa (dec. 1-dic). Para estas tandas basta una pantalla sencilla en Jefatura › Configuración; después el embudo la absorbe.

### 3.2 Las tandas

| Tanda | Qué entrega (lo que el jefe prueba) | Depende de | Preguntas que la frenan |
|---|---|---|---|
| **0. Configuración de quirófano y Agenda base** | Captura salas, turnos, días que se opera y festivos. Abre la Agenda y ve guardias, ausencias y festivos de la semana y del mes. | Nada nuevo | Rondas 1 y 2 |
| **1. Solicitar y programar (piso)** | Desde un «listo» del tablero: solicitud corta → elegir hueco en la rejilla → queda Programado. Lo ve en el censo, en la Agenda, en «Preparar para mañana» y en la **hoja de programación del día** (PDF). Mover de fecha con anticipación. | Tanda 0 | Rondas 3 a 6 |
| **2. El día de quirófano** | Tablero del día; «Entró a sala» y «Salió de sala»; cierre de cirugía; urgencia fuera de programa; «En quirófano» y «Sin cierre registrado» con el tope de 6 h; la entrega de guardia pregunta por las abiertas; el cierre dispara Rx y Hb de control y las tres salidas. Tarjeta «Cirugías de hoy» en el tablero del jefe. | Tanda 1 | Rondas 7 a 9 |
| **3. Suspender y reprogramar** | Suspensión con causa en 3 toques; bandeja de suspendidas con qué falta; reprogramar sin recapturar; cancelada aparte de suspendida; regla de laboratorios que vencen con paciente programado. | Tanda 2 | Ronda 10 |
| **4. Consulta externa y lista de espera** | El médico de base solicita desde su teléfono; cola única con etiqueta piso / externa y días de espera; ruta ambulatoria o con ingreso; el día de la cirugía, ingreso al censo precargado. | Tandas 1 y 2 | Rondas 11 y 12 |
| **5. Agenda completa** | «Mis días» y «Hoy y mañana»; suplente en ausencias; aviso de médico ausente con cirugías; vacaciones de residentes con validador (etapa 1 del análisis); suplencias de guardia; sesiones y eventos. | Tanda 0; se puede adelantar o correr en paralelo desde la tanda 2 | Rondas 13 y 14 |
| **6. Material** | Catálogo con claves, búsqueda en lenguaje del médico, plantillas por cirugía, confirmación con el proveedor por enlace, rojo en la agenda si no está confirmado. | Tanda 1 y **los Exceles de contratos** (insumo pendiente del jefe) | Ronda 15 |
| **7. Hoja con QR, estadística e indicadores** | Hoja por cirugía con QR; informes de 5 días y del mes; estadística por cirujano; mapa de suspensiones; indicadores de quirófano (uso de salas, cirugías por sala, oportunidad, suspensión); lista de seguimiento de infección. | Tandas 2 a 4, con unos meses de datos | Rondas 16 y 17 |

Notas de orden:

- **Material no frena la tanda 1** si se acepta llevarlo primero como texto libre con un estado a mano (pregunta 22). Es la decisión que más cambia el calendario de obra.
- **Los avisos al paciente** quedan con Telegram, al final de toda la app (ESTADO).
- **La tanda 5 es la más movible:** si el jefe quiere ver pronto las vacaciones, puede ir justo después de la 1.
- Cada tanda lleva su maqueta aprobada antes (sección 5).

---

## 4. Cuestionario de la entrevista

**Cómo usarlo.** Rondas de 3 o 4 preguntas. Cada pregunta trae opciones, la **recomendación** y el porqué en una línea. Marcas:

- **[FRENA EL ARRANQUE]** — hace falta para las tandas 0 y 1.
- **[ANTES DE TANDA n]** — puede esperar hasta que se acerque esa tanda.
- **[PUEDE ESPERAR]** — no frena ninguna tanda cercana.

### Ronda 1 — La Agenda **[FRENA EL ARRANQUE]**

**1. ¿Una sola agenda del servicio con capas, o un calendario de quirófano y otra agenda después?**
a) Una sola con capas (cirugías, ausencias, guardias, festivos, eventos). b) Calendario de quirófano ahora, agenda general después. c) Solo calendario de quirófano; vacaciones y guardias se quedan en sus pantallas.
**Recomendación: a.** El valor está en ver el choque (médico ausente, guardia corta, día festivo) en la misma pantalla donde se programa.

**2. ¿Dónde vive la Agenda en el menú?**
a) Entrada propia, visible desde cualquier bloque (Piso, Quirófano…). b) Dentro del bloque Quirófano. c) Dentro de Jefatura.
**Recomendación: a.** Sirve a Piso (guardias), a Quirófano (cirugías) y a Administrativo (vacaciones); metida en un bloque, los otros la pierden.

**3. ¿Quién ve qué en la Agenda?**
a) Todos ven todas las capas, solo lectura. b) Todos ven cirugías y guardias; de las ausencias de otros solo «ausente», sin el motivo; el jefe ve todo. c) Cada quien solo lo suyo; el jefe ve todo.
**Recomendación: b.** El residente necesita saber quién opera y quién no está, no por qué falta.

**4. ¿Qué capas trae la primera versión?**
a) Guardias, ausencias y festivos (lo que ya existe) y después cirugías. b) Esperar a tener también cirugías para enseñarla. c) Todo de una vez, incluidos eventos y vacaciones planeadas.
**Recomendación: a.** Es barata, ya sirve sola y prueba la idea antes de cargarla.

### Ronda 2 — Salas, turnos y días **[FRENA EL ARRANQUE]**

**5. ¿Cómo tiene quirófano el servicio?**
a) Sala o salas propias todos los días. b) Un patrón fijo por día de la semana (p. ej. lunes y miércoles sala 2 matutino, viernes sala 1 los dos turnos). c) Se lo asignan semana a semana, sin patrón.
**Recomendación: capturar un patrón semanal con excepciones por fecha.** Cubre los tres casos: el de sala propia llena igual todos los días, y el de asignación variable corrige la semana.

**6. ¿Qué turnos se manejan?**
a) Solo matutino y vespertino. b) Matutino y vespertino para lo programado; nocturno y fin de semana existen solo para registrar urgencias. c) También se programa en nocturno o en fin de semana (jornada acumulada).
**Recomendación: b, configurable.** Ya está dicho que hay cirugías nocturnas de urgencia; hay que poder registrarlas sin fingir que son vespertinas.

**7. ¿A qué hora termina cada turno para efectos de aviso?**
a) Matutino 08:00–14:00, vespertino 14:00–20:00. b) Otros horarios (los dicta el jefe). c) No importa el fin, solo el número de cirugías.
**Recomendación: a, editable.** El indicador de uso de salas cuenta 6 horas por sala y turno; conviene que coincida.

**8. ¿Qué días se opera lo programado, y los festivos?**
a) Lunes a viernes; festivos no. b) Lunes a sábado. c) Todos los días.
Y los festivos: i) Argus propone una lista de fábrica que el jefe corrige cada año; ii) el jefe los captura todos a mano.
**Recomendación: a + i.** Menos captura; el jefe solo quita o agrega. *No comprobé qué días cuenta como inhábiles el Instituto; lo dicta el jefe.*

### Ronda 3 — Quién programa **[FRENA EL ARRANQUE]**

**9. ¿Quién puede dar fecha a una cirugía?**
a) Solo el jefe (y su suplente cuando esté vigente). b) El jefe, y además los médicos de base pueden proponer una fecha que el jefe acepta. c) Cualquier médico de base programa lo suyo en los huecos libres.
**Recomendación: a.** La agenda la lleva jefatura, no el médico (plan §6.6); una sola mano evita pleitos por huecos.

**10. ¿El servicio entra a junta colegiada de programación?**
a) No se modela: lo programado es lo que vale. b) Casilla en Configuración «este servicio colegia»: si se prende, lo programado nace «propuesto» y el jefe lo confirma después de la junta. c) Paso completo de junta con acta.
**Recomendación: b, apagada de fábrica.** Ortopedia no colegiaba; otros servicios sí, y el esqueleto debe servirles sin estorbar a este.

**11. ¿La programación del día siguiente se «publica»?**
a) No: siempre está viva y cualquiera ve lo último. b) Sí: el jefe toca «Publicar programación de mañana»; antes de eso se ve como tentativa, y lo que cambie después queda marcado. c) Se publica sola a una hora fija (p. ej. 13:00 de la víspera).
**Recomendación: b.** Da un momento claro para imprimir la hoja, para que el residente prepare a los pacientes y para distinguir cambio de último momento.

**12. ¿Cómo se programa en pantalla?**
a) Botón «Programar» que propone los huecos libres de los próximos días. b) Arrastrar al paciente de la cola a la rejilla. c) Las dos: botón en teléfono, arrastrar en escritorio.
**Recomendación: c, construyendo primero el botón.** Arrastrar en teléfono es incómodo; el botón sirve en ambos.

### Ronda 4 — La solicitud **[FRENA EL ARRANQUE]**

**13. ¿Cómo entra a la cola un paciente de piso que ya está listo?**
a) Entra solo en cuanto alguien contesta «Sí» a «¿protocolo completo y apto?». b) Alguien debe llenar además una solicitud. c) Lo mete el jefe a mano.
**Recomendación: a.** Ya está capturado todo lo necesario; pedir otro formulario es fricción.

**14. ¿Quién escribe qué cirugía se va a hacer?**
a) Quien confirma el «Sí» (residente o tratante), en ese mismo paso: procedimiento, lado y si lleva material. b) El jefe, al programar. c) Cualquiera de los dos; si viene vacío, el jefe lo llena.
**Recomendación: c.** Quien conoce al paciente suele saberlo; si no lo puso, no debe atorar al jefe.

**15. ¿Qué es lo mínimo que lleva la solicitud?**
a) Procedimiento planeado, lado, ¿lleva material? (sí/no y cuál, en texto). b) Lo anterior más equipo especial y notas para quirófano. c) Lo anterior más material detallado con claves.
**Recomendación: a al solicitar; b al programar; c cuando exista el catálogo.** Se pide cada dato cuando ya se sabe.

**16. Concertada o no concertada: ¿se pregunta siempre?**
a) Siempre, un toque. b) Piso entra como «no concertada» sin preguntar; consulta externa pregunta. c) Nunca; se deduce del origen.
**Recomendación: b.** El manual define al hospitalizado como no concertado; preguntarlo en piso es un toque de sobra. Se puede corregir.

### Ronda 5 — Orden de la cola **[FRENA EL ARRANQUE]**

**17. ¿Cómo se ordena la cola de piso?**
a) El sistema sugiere (fractura de cadera con reloj corriendo → mayor estancia → niños y adultos mayores) y el jefe reacomoda a mano. b) Solo por estancia. c) Sin orden sugerido; el jefe decide viendo la lista.
**Recomendación: a.** Es su criterio escrito; el sistema lo acomoda y él manda.

**18. ¿Cómo se reparte entre piso y consulta externa?**
a) A criterio del jefe; la cola solo muestra cuántos días lleva esperando cada externo. b) Se reserva un cupo fijo para externa (p. ej. un turno a la semana). c) Piso siempre primero; externa solo en huecos.
**Recomendación: a, con semáforo al acercarse a 20 días hábiles.** Un cupo fijo estorba en semanas de piso saturado; el semáforo evita que externa se olvide.

**19. ¿Se guarda un hueco para urgencias?**
a) No; la urgencia desplaza a lo programado. b) Se puede marcar un turno o un lugar como «reservado para urgencias». c) Aviso si un día queda lleno sin margen.
**Recomendación: c.** Reservar desperdicia sala; el aviso basta para decidir.

**20. ¿Se puede programar a un paciente condicionado o que aún no está listo?**
a) No. b) Sí, con aviso de lo que le falta; queda marcado «programado con condición». c) Solo si lo que falta es material.
**Recomendación: b.** Nada clínico bloquea en Argus; en la práctica se aparta lugar mientras llega la valoración.

### Ronda 6 — Al programar **[FRENA EL ARRANQUE]**

**21. ¿Hora exacta u orden dentro del turno?**
a) Solo orden (1.ª, 2.ª, 3.ª). b) Orden, y la hora se calcula sola con duraciones y tiempo muerto; se puede corregir. c) Hora exacta escrita a mano siempre.
**Recomendación: b.** Cumple «con horario asignado» sin obligar a teclear horas.

**22. Material, mientras no exista el catálogo: ¿cómo se lleva?**
a) Texto libre más un estado a mano: sin pedir / pedido / confirmado / no hay. b) No se lleva hasta tener catálogo. c) Se espera al catálogo para construir la programación.
**Recomendación: a.** Deja programar ya y da desde el primer día el «rojo si no hay material»; el catálogo llega después sin rehacer nada.

**23. ¿Qué cirujano se propone?**
a) El médico tratante. b) El que tenga día quirúrgico ese día. c) Ninguno; siempre se elige.
**Recomendación: a, con aviso si está ausente o no es su día.** En piso, casi siempre opera el tratante.

**24. De estos avisos al programar, ¿alguno debe impedir en vez de avisar?**
Turno sobrecargado · cirujano ausente · día festivo o sin sala · Hb < 10 · laboratorios que vencen antes de la fecha · valoración «no apto» o condicionada · material sin confirmar · paciente fuera de la unidad o sin cama.
a) Ninguno impide. b) Solo «día sin sala». c) El jefe elige cuáles.
**Recomendación: a.** Es la regla de toda la app; quien programa ve el aviso y decide.

*Hasta aquí, lo que frena el arranque (24 preguntas), más la primera de la ronda 16 sobre la hoja del día. Lo siguiente puede contestarse cuando se acerque cada tanda.*

### Ronda 7 — Equipo y anestesia **[ANTES DE TANDA 2]**

**25. ¿Qué equipo quirúrgico se registra?**
a) Solo el cirujano. b) Cirujano obligatorio; ayudante y residentes opcionales. c) Además anestesiólogo y enfermería.
**Recomendación: b.** La estadística que pidió es por cirujano; anestesia y enfermería no son del servicio.

**26. ¿Cuándo se anotan los residentes que entran?**
a) Al programar (los asigna el jefe o el residente de mayor grado). b) En el cierre («quiénes entraron»), un toque por nombre. c) No se anotan.
**Recomendación: b.** Lo planeado cambia en la mañana; lo que sirve es quién entró de verdad.

**27. ¿Se captura algo de anestesia?**
a) Nada. b) Tipo de anestesia en el cierre, un toque (regional, general, local, sedación). c) También el nombre del anestesiólogo.
**Recomendación: b.** Un toque que explica tiempos y suspensiones; el nombre es de otro servicio.

**28. ¿Equipo especial y sangre?**
a) Nota libre. b) Casillas rápidas que el jefe configura (arco en C, mesa de tracción, torniquete, paquete globular reservado) más nota. c) Nada.
**Recomendación: b.** Sale en la hoja del día y evita la suspensión por «no había arco».

### Ronda 8 — El día de quirófano **[ANTES DE TANDA 2]**

**29. ¿Qué horas se registran?**
a) Dos: entra a sala y sale de sala. b) Cuatro: además inicio y fin de la cirugía. c) Seis: además inicio y fin de anestesia.
**Recomendación: a obligatorias; las de b opcionales.** El indicador pide las de sala. *Aquí se resuelve el choque de la sección 1.4: definir si «inicio y término» del cierre son de sala o de cirugía.*

**30. ¿Quién marca la entrada y la salida?**
a) Un botón de un toque en el tablero del día, cualquier residente o médico. b) Solo quien cierra la cirugía, al final, de memoria. c) Enfermería en la computadora de la sala.
**Recomendación: a, corregible en el cierre.** Marcar en el momento da horas reales; de memoria salen redondeadas.

**31. ¿Qué pasos se ven en el tablero del día?**
a) Programada → en sala → terminada. b) Además «en recuperación» y «ya subió a piso». c) Además «paciente bajó a quirófano» antes de entrar.
**Recomendación: a; «ya subió a piso» como toque opcional.** Más pasos son más toques que nadie dará.

**32. ¿Quién puede cerrar la cirugía?**
a) Solo el cirujano. b) Cualquiera que haya entrado (cirujano o residente); queda quién la cerró. c) Cualquiera del servicio.
**Recomendación: b.** El residente es quien de verdad lo llena; el cirujano responde por el contenido.

### Ronda 9 — Cierre y urgencias **[ANTES DE TANDA 2]**

**33. Para la vigilancia de infección, ¿se agregan dos toques al cierre?**
«¿Herida limpia?» y «¿Se dejó implante?» (este último se propone solo si hubo material).
a) Sí, los dos. b) Solo implante. c) Ninguno; se anota después si hay infección.
**Recomendación: a.** Sin ellos no hay denominador para el indicador ni plazo de seguimiento (30 o 90 días).

**34. ¿Dónde se elige la salida del paciente tras la cirugía (alta, prealta, en evolución)?**
a) En el cierre, un toque, y Piso lo puede cambiar. b) Solo en Piso, después. c) El sistema la propone por tamaño de cirugía.
**Recomendación: a.** Quien sale de operar sabe cómo le fue; es el mejor momento.

**35. Urgencia fuera de programa: ¿cuándo se registra?**
a) Al entrar: «Entró a quirófano» rápido (paciente, qué se hará, quién opera) y se cierra al salir. b) Solo al salir: se crea y se cierra en un paso. c) Las dos formas.
**Recomendación: c, empujando la primera.** Si no existe mientras ocurre, no hay «En quirófano» ni regla de 6 h en la entrega de guardia.

**36. Si la urgencia tumba una programada, ¿qué hace la app?**
a) Pregunta «¿desplazó a alguna?» y con un toque la marca suspendida por fuerza mayor. b) Nada; se suspende aparte. c) La mueve sola al siguiente hueco.
**Recomendación: a.** Liga causa y efecto sin trabajo; mover sola sería decidir por el jefe.

**37. Paciente operado de urgencia que no estaba en el censo: ¿cómo entra?**
a) El registro rápido pide lo mínimo (nombre, NSS, diagnóstico) y al salir ofrece «Ingresar a piso» con los datos puestos. b) Primero se ingresa al censo y luego se registra la cirugía. c) Se registra la cirugía sin paciente y se liga después.
**Recomendación: a.** Es el orden en que pasan las cosas de madrugada.

### Ronda 10 — Suspender, mover y cancelar **[ANTES DE TANDA 3]**

**38. Un cambio hecho la víspera, ya publicada la programación, ¿qué es?**
a) Reprogramación (se respeta «suspendida = mismo día»), contada aparte como «cambio tardío». b) Suspensión. c) Depende de si el paciente ya estaba en ayuno.
**Recomendación: a.** Mantiene limpia la regla ya decidida y no esconde los cambios de última hora.

**39. ¿Quién registra la suspensión y su causa?**
a) Solo el jefe. b) Cualquiera del equipo en tres toques; el jefe puede corregir la causa. c) El cirujano.
**Recomendación: b.** Si espera al jefe, no se registra el día que pasa.

**40. ¿Qué pasa con el paciente de piso suspendido?**
a) Vuelve a la cola arriba, con etiqueta «suspendida × N»; si la causa deja algo por resolver (valoración, material, control), nace condicionado a eso. b) Estado propio «suspendido» en el censo. c) Vuelve a «listo para programar» sin más.
**Recomendación: a.** Reusa lo ya construido (condicionados con su faltante) y no agrega un estado nuevo al censo.

**41. Al suspender a un paciente ya preparado, ¿nace un pendiente?**
a) Sí: «Reiniciar dieta y medicamentos suspendidos». b) No. c) Solo si tenía anticoagulante suspendido.
**Recomendación: a.** Es justo lo que se escapa cuando el día se complica.

**42. ¿Quién puede mover?**
a) Fechas, solo el jefe; el orden dentro del mismo día, cualquiera del equipo con registro. b) Todo, solo el jefe. c) Todo, cualquiera.
**Recomendación: a.** El orden del día cambia en la mañana por causas menores; la fecha es decisión de jefatura.

**43. ¿«Cancelada» distinta de «suspendida»?**
a) Sí: ya no se va a operar (alta voluntaria, manejo conservador, se operó en otro lado, defunción), con motivo, y no cuenta como suspensión. b) No; todo es suspensión.
**Recomendación: a.** El manual excluye, por ejemplo, la defunción; mezclarlas infla el indicador.

**44. Laboratorios que vencen con el paciente ya programado** (pendiente de la entrevista 4):
a) Unos días antes de la cirugía nace «Actualizar laboratorios», la cirugía se pinta en amarillo y la fecha se conserva. b) La cirugía pasa a condicionada y pierde su lugar. c) Solo se avisa al programar.
**Recomendación: a, con 3 días de anticipación ajustables.** Avisa a tiempo sin tumbar una fecha por algo que se resuelve con una toma.

### Ronda 11 — Consulta externa **[ANTES DE TANDA 4]**

**45. ¿Por dónde solicita el médico de consulta externa?**
a) Dentro de Argus, con su acceso de siempre (ya está identificado). b) Enlace público donde elige su nombre, como en el plan original.
**Recomendación: a.** El plan es anterior al acceso por persona; hoy cada médico ya entra con su enlace y su huella, y elegir nombre sería un paso atrás.

**46. ¿Qué campos lleva la solicitud de externa?**
Lista del plan: NSS, nombre, diagnóstico, edad, valoración preoperatoria (sí / no / no requiere), tipo de incapacidad y fecha de inicio, prioridad, material.
a) Esa lista más: procedimiento, concertada o no, ruta prevista (ambulatoria / con ingreso), teléfono. b) Solo la lista del plan. c) Menos: quitar incapacidad (el censo ya la quitó).
**Recomendación: a.** Incapacidad se conserva aquí porque ordena la cola; su seguimiento de 100 días se decide en Administrativo.

**47. ¿El médico propone fecha?**
a) No; solo solicita y ve en qué va. b) Puede anotar «fecha deseada» y el jefe decide. c) Elige hueco él mismo.
**Recomendación: b.** «Concertada» implica acordar con el paciente; el jefe conserva la última palabra.

**48. ¿Cuánto protocolo se pide del paciente externo?**
a) Mínimo: valoración (sí / no / no requiere) y fecha de laboratorios; aviso si vencen antes de la cirugía. b) El protocolo completo, como en piso. c) Nada.
**Recomendación: a.** El expediente lo lleva su médico; a Argus le basta saber si se va a caer por eso.

### Ronda 12 — El externo el día de su cirugía y la lista de espera **[ANTES DE TANDA 4]**

**49. ¿Cuándo entra al censo el paciente externo con ingreso?**
a) Cuando llega: «Ingresó» de un toque abre el ingreso con sus datos ya puestos (sea la víspera o el mismo día). b) Solo después de operado, como posquirúrgico. c) Desde que se programa.
**Recomendación: a.** Sigue el hecho real y no ensucia el censo con quien aún no llega.

**50. ¿Y el ambulatorio?**
a) No entra al censo ni ocupa cama; vive en el tablero del día y en la estadística. b) Entra al censo unas horas. c) El jefe decide caso por caso.
**Recomendación: a.** Por definición no usa cama censable; meterlo movería la ocupación.

**51. El paciente externo no se presentó:**
a) Suspensión por causa del paciente («no se presentó») y vuelve a la lista; a la segunda, el jefe decide si sigue. b) Se da de baja de la lista. c) Se reprograma solo.
**Recomendación: a.** Queda medido y no se pierde al paciente por una falta.

**52. ¿Cómo se depura la lista de espera?**
a) Baja con motivo (ya no desea, se operó fuera, ya no la requiere, no localizable), solo el jefe o su médico. b) Nunca se depura. c) Baja automática tras cierto tiempo.
**Recomendación: a.** Una lista con fantasmas da un rezago falso; la baja automática borraría a quien sí espera.

### Ronda 13 — La Agenda: médicos de base **[ANTES DE TANDA 5]**

**53. Ausencias de médicos de base: ¿qué tipos y quién las captura?**
a) El jefe; tipos: vacaciones, incapacidad, permiso, comisión, curso o congreso, otro; con suplente opcional. b) Además, el médico puede pedir un permiso desde la app y el jefe lo aprueba. c) Solo vacaciones.
**Recomendación: a.** Las fechas las fija el Instituto y hoy ya las captura el jefe; solo se agrega el suplente.

**54. Se captura una ausencia y ese médico ya tenía cirugías programadas:**
a) Aviso en el tablero con la lista, para reasignar o mover una por una. b) Se reasignan solas al suplente. c) Solo se pinta en la agenda.
**Recomendación: a.** Cambiar de cirujano es decisión del jefe, pero no puede pasar inadvertido.

**55. ¿Con cuánta anticipación avisa la app de una ausencia próxima?**
a) Una quincena antes («busca suplencia»). b) Una semana. c) Sin aviso; se ve en la agenda.
**Recomendación: a.** El servicio se rige por quincenas (plan §6.3).

**56. Sesiones, juntas y otros eventos del servicio:**
a) Los captura el jefe o quien él autorice, con repetición semanal sencilla. b) Solo el jefe, sin repetición. c) No se llevan en Argus.
**Recomendación: a.** Una sesión semanal capturada una vez evita programar encima de ella.

### Ronda 14 — La Agenda: residentes y guardias **[ANTES DE TANDA 5]**

Las reglas de vacaciones de residentes ya contestadas están en `docs/decisiones/2026-12-01-vacaciones-quirofano-configuracion.md`. Aquí van solo las que ese documento dejó **sin contestar**.

**57. ¿Qué otras ausencias sacan a un residente de su guardia?**
a) Toda ausencia capturada cuenta; con una casilla «sigue cubriendo su guardia» para rotaciones de día. b) Solo vacaciones e incapacidad. c) Todas, sin excepción.
**Recomendación: a.** Cubre el caso del que rota de día y regresa a su guardia.

**58. ¿Hay fechas en que nadie puede salir, y cómo se cuentan los días hábiles?**
Bloqueos: a) ninguno; b) los define el jefe cada año. Conteo: i) lunes a viernes y los fines de semana se trabajan normal; ii) el fin de semana pegado también queda libre.
**Recomendación: b; el conteo lo dicta el jefe.** Cambia de 3 a 4 las guardias que cuesta cada periodo (análisis de vacaciones §1.6).

**59. ¿Las guardias se rearman cada año académico?**
a) Sí, en fecha fija. b) No; solo cambian con altas y bajas. c) Lo decide el jefe cada año.
**Recomendación: preguntar el hecho.** De esto depende cuándo puede hacerse el plan anual.

**60. ¿Qué muestra la Agenda de las guardias?**
a) Qué guardia toca cada día y, al tocar, quién la integra y quién falta. b) Solo la letra. c) Nada; se queda en su pantalla.
**Recomendación: a.** No cuesta captura (se calcula sola) y contesta la pregunta diaria «¿quién está hoy?».

### Ronda 15 — Material y proveedor **[ANTES DE TANDA 6]**

- **¿Quién pide el material y con cuántos días?** a) El jefe, al programar; b) el cirujano; c) quien programe, y el sistema recuerda a N días de la cirugía. **Recomendación: c con 3 días.** *Depende de cómo trabaje el proveedor; lo dicta el jefe.*
- **El proveedor dice «no tengo»:** a) la cirugía se pinta en rojo, aviso al jefe y se ofrece mover o cambiar material; b) se suspende sola; c) solo se anota. **Recomendación: a.** Siempre hay varias opciones de material; decide el jefe.
- **Lo que escribe el médico no está en el catálogo:** a) se guarda como texto «fuera de catálogo» y el jefe lo ve para resolverlo; b) no se deja guardar. **Recomendación: a.** No se frena la solicitud por un nombre.
- **Consumo de material en el cierre:** a) desde la tanda 2 como confirmación sencilla de lo planeado (y foto de la hoja de consumo), y el cálculo contra contrato llega con Administrativo; b) todo hasta tener contratos. **Recomendación: a.** Se empieza a juntar evidencia desde el primer día.

*(Estas cuatro no se numeran porque dependen de ver los Exceles de contratos; se afinan con ellos en la mano.)*

### Ronda 16 — Hojas e impresión **[la primera, ANTES DE TANDA 1; el resto PUEDE ESPERAR]**

- **Hoja de programación del día — ¿cómo se arma?** a) Una por día, agrupada por sala y turno, con paciente, NSS, cama, diagnóstico, cirugía, cirujano, material y avisos (alergias, anticoagulante); b) una hoja por sala; c) una lista corrida. **Recomendación: a.** Es como se lee en el pase de visita. **[ANTES DE TANDA 1]**
- **¿Quién la imprime y qué pasa si cambia después?** a) Jefe y residentes; cada impresión lleva hora y número de versión, y lo que cambió va resaltado; b) solo el jefe; c) sin versiones. **Recomendación: a.** Evita trabajar con una hoja vieja sin saberlo.
- **Hoja por cirugía con QR — ¿desde cuándo?** a) Después: primero el cierre dentro de la app (todos tienen acceso propio) y el QR como atajo más adelante; b) desde el inicio. **Recomendación: a.** El QR nació para evitar el inicio de sesión, que hoy ya está resuelto de otra forma.
- **Informes de 5 días y del mes:** a) al final, con la estadística; b) junto con la hoja del día. **Recomendación: a.**

### Ronda 17 — Visibilidad, avisos y estadística **[PUEDE ESPERAR]**

- **¿Desde cuándo ven los residentes la programación?** a) Siempre, marcada «tentativa» hasta que se publica; b) solo ya publicada. **Recomendación: a.** Les deja adelantar preparación sin tomar lo tentativo por firme.
- **¿A quién avisa la app cuando se programa o se mueve una cirugía?** a) Al cirujano, dentro de la app; b) a cirujano y residentes de la guardia; c) a nadie. **Recomendación: a.** Telegram llega al final.
- **Estadística por cirujano — ¿quién la ve?** a) Solo el jefe; b) cada médico la suya y el jefe todas; c) todos. **Recomendación: b.** Ver lo propio motiva sin exhibir a nadie.
- **Tarjetas nuevas del tablero del jefe:** «Cirugías de hoy», «Suspendidas por reprogramar», «Sin cierre», «Huecos de la semana». ¿Cuáles y en qué orden? **Recomendación: las cuatro; primero lo que pide acción hoy.**
- **Seguimiento de infección de un paciente ya egresado:** a) lista «Mis operados en seguimiento» para el tratante, con un toque «sin infección / con infección»; b) solo si reingresa. **Recomendación: a.** La mayoría de las infecciones se ven en consulta, ya fuera del censo.
- **Tope de 6 h:** ¿uno solo para todo, o más largo para cirugías de alta complejidad (cuya duración de fábrica ya es de 6 h)? **Recomendación: uno solo, de 6 h a partir de la entrada; revisarlo con datos reales.**

---

## 5. Maquetas que conviene mostrar antes de construir

Como se acordó: artifacts interactivos en el chat, no rutas de la app (ESTADO). En orden de uso.

| # | Maqueta | Qué debe decidir el jefe al verla | Para la tanda |
|---|---|---|---|
| 1 | **Agenda del servicio — semana y mes, escritorio** con capas que se prenden y apagan | Si una sola agenda le funciona; qué capas vienen prendidas; cómo se ve un choque | 0 |
| 2 | **Agenda en teléfono — lista por día** | Si la lista sustituye bien a la cuadrícula; qué va primero en cada día | 0 |
| 3 | **Configuración de quirófano**: salas, patrón semanal, turnos, festivos | Si el patrón semanal con excepciones refleja cómo le asignan sala | 0 |
| 4 | **Cola de espera quirúrgica** (piso y, en gris, externa) | El orden sugerido, qué datos trae cada renglón, cómo se distingue un condicionado | 1 |
| 5 | **Programar**: del paciente listo al hueco (botón con huecos sugeridos y rejilla sala × turno) | Botón o arrastrar; cómo se leen los avisos; cuántos toques son aceptables | 1 |
| 6 | **Solicitud corta** dentro del «Sí» de Programar | Si los tres datos (cirugía, lado, material) caben sin estorbar al residente | 1 |
| 7 | **Hoja de programación del día (PDF)** | Columnas, orden, tamaño de letra, qué avisos van; cómo se marca una versión nueva | 1 |
| 8 | **Tablero del día de quirófano**, teléfono y escritorio | Los pasos (programada / en sala / terminada), los botones de entrada y salida, cómo se ve una urgencia | 2 |
| 9 | **Cierre de cirugía** (embudo) | Orden de las preguntas, las dos de infección, dónde va la salida del paciente; contar toques del caso normal | 2 |
| 10 | **Urgencia fuera de programa** («Entró a quirófano» rápido) | Lo mínimo que acepta pedir a las 3 de la mañana | 2 |
| 11 | **Cirugías sin salida en la entrega de guardia** | Las respuestas de un toque dentro y fuera del tope de 6 h | 2 |
| 12 | **Suspender** (3 toques) y **bandeja de suspendidas** | Las causas de cada grupo; qué se ve de «qué le falta»; cómo se reprograma | 3 |
| 13 | **Solicitud de consulta externa** en teléfono | Campos y orden; que un médico de base la llene sin pensar | 4 |
| 14 | **«Mis días»** (médico de base) y **«Hoy y mañana»** (residente) | Qué necesita ver cada quien al abrir | 5 |
| 15 | **Calendario de cobertura de guardias con vacaciones** | Ya hay boceto en texto en el análisis de vacaciones §5; verlo dibujado | 5 |
| 16 | **Material**: búsqueda, plantilla por cirugía y la pantalla del proveedor | Con el catálogo real en la mano | 6 |

Las maquetas 1, 4, 5, 7, 8 y 9 son las que más decisiones destraban; si hay que escoger, esas primero.

---

## 6. Riesgos y carencias del modelo actual

Comprobado leyendo migraciones y código en `foundation`, salvo donde se indica.

### 6.1 Carencias

1. **Nada crea cirugías.** La tabla `cirugias` existe desde el cimiento, pero ninguna función ni pantalla inserta una; solo la semilla, la siembra de demostración y las pruebas. Por eso «Programado», «Preparar para mañana», «Cirugías realizadas» y «Cirugías de hoy» en staging muestran únicamente datos sembrados.
2. **La única «programación» es una fecha suelta.** `cirugia_preparacion.fecha_cirugia`: una fecha por cirugía, sin sala, turno, orden, cirujano ni historial. Solo la pone el jefe, solo sobre una cirugía ya «programada» de un internado, y **no acepta fechas pasadas**. Al llegar la programación de verdad habrá que decidir si esa tabla se conserva solo para la preparación o se funde.
3. **No existen:** salas, programaciones con historial, suspensiones, catálogo de causas, equipo quirúrgico, material por cirugía, festivos, salas por día, eventos del servicio, registro de complicaciones. Están diseñadas en `docs/auditoria/MODELO-DE-DATOS.md` §5–6, sin construir (también lo dice `docs/indicadores/mapa-argus.md`).
4. **A `cirugias` le faltan datos que ya se decidieron:** concertada / no concertada, sala, tipo de anestesia, herida limpia, implante, hora de inicio y fin de la cirugía (si se decide llevarlas), marca de «salida capturada tarde», motivo de por qué sigue abierta, guardia de entrada guardada, lado, ruta prevista del externo.
5. **Los estados de la cirugía se quedan cortos.** Hay cinco (en cola, programada, realizada, suspendida, cancelada). Faltan, según lo que se decida: tentativa / publicada, en sala, condicionada. «Suspendida» como estado de la cirugía choca con la idea de que lo suspendido es *una fecha* y la cirugía vuelve a la cola.
6. **El contador `veces_suspendida` no lo mueve nadie**, y con historial de programaciones sobra (se cuenta).
7. **Turnos:** la configuración y el calendario solo conocen matutino y vespertino, sin hora de fin. La hoja por cirugía ya admite «nocturno». Hay que unificar.
8. **Tipo de hospital:** solo existe el nivel de atención (1–3); el tipo (HGZ, HGR, UMAE…) del que salen las metas no existe.
9. **Posquirúrgico sin cirugía.** El ingreso posquirúrgico acepta indicar solo al cirujano cuando no hay cirugía registrada; ese paciente queda sin registro de su cirugía y fuera de toda estadística quirúrgica. Con el bloque construido, ese camino debería crear o ligar la cirugía. *Leí la función de ingreso solo en esa parte; conviene que el escritor la revise completa.*
10. **Hoja de programación del día:** no existe plantilla. Lo que hay es la hoja **por cirugía**. (ESTADO la nombra «hoja de programación quirúrgica», lo que puede confundir.)
11. **Ausencias sin suplente.** La tabla mínima de ausencias no guarda suplente (el diseño original sí lo traía), y no permite dos ausencias traslapadas de la misma persona. El suplente del posquirúrgico se guarda en otro lado (en la estancia).
12. **Lo planeado no tiene dónde vivir.** Hoy una ausencia es un hecho que saca al médico del rol de inmediato; no hay «propuesta» ni «aprobada». Lo mismo para una programación tentativa.

### 6.2 Riesgos

1. **Fechas pasadas.** Tres caras: (a) hoy no se puede dar fecha de cirugía anterior a hoy, pero hará falta registrar al día siguiente una urgencia de madrugada o corregir una hora; hay que decidir hasta cuánto hacia atrás y quién. (b) El egreso aún no admite hora real (pendiente ya anotado en indicadores); el cierre de cirugía no debe repetir ese defecto. (c) Los datos de muestra del calendario usan una semana fija (30-nov a 4-dic-2026) que pronto quedará en el pasado.
2. **Lo que no se guarda el día que ocurre no se reconstruye.** Salas asignadas ese día, a qué sala entró, qué guardia estaba: si la configuración cambia después, el indicador del mes pasado cambia con ella. Hay que guardar la foto del día (nota 6 del mapa de indicadores).
3. **Zona horaria.** La lógica existente está atada a la hora de Mérida. Todo lo nuevo de este bloque (día de la cirugía, corte del día estadístico de 0 a 24 h, guardia de entrada a las 07:00) debe recibir el servicio, por regla del repositorio.
4. **Dos «días» distintos.** El censo corta a las 07:00; la estadística, de 0 a 24 h; la guardia, de 07:00 a 07:00. Una cirugía que entra a las 02:00 pertenece a la guardia de ayer y al día estadístico de hoy. Está decidido así, pero hay que enseñarlo claro en pantalla para que no parezca error.
5. **Dos cirugías en el mismo hueco.** Dos personas programando a la vez (o el jefe en dos aparatos) pueden pisarse; la asignación debe hacerse con candado en la base (ya previsto en la auditoría).
6. **Material sin insumos.** El catálogo depende de los Exceles de contratos que el jefe aún no entrega. Si la programación se ata al catálogo, todo el bloque se detiene; de ahí la pregunta 22.
7. **Fricción en el cierre.** Entre lo decidido y lo que piden los indicadores, el cierre puede pasar de 10 preguntas. La auditoría ya lo marcó (H-18). Hay que contar toques en la maqueta y dejar opcional lo que no sea de los cuatro obligatorios.
8. **Que la agenda se coma al bloque.** Riesgo real de alcance; se acota construyéndola por capas y de solo lectura al inicio (sección 2.2).
9. **Acceso: el plan quedó atrás.** El plan habla de enlace público y de elegir nombre; hoy cada persona tiene su enlace y su aparato registrado. El formulario de externa, el QR de cierre y el enlace del proveedor hay que repensarlos con el acceso actual (pregunta 45 y ronda 16), no copiarlos del plan.
10. **Varias unidades.** Todo lo nuevo debe nacer con unidad y servicio, sin «la única sala» ni «el único calendario», y con pruebas de que el servicio vecino no ve nada. No es trabajo extra si se hace desde el primer día; sí lo es si se corrige después.
11. **Frontera.** La hoja del día es para copiar a mano; no debe derivar en exportaciones «listas para pegar». Los festivos y días inhábiles los captura el jefe; no se consultan en ningún sistema institucional.

### 6.3 Lo que no comprobé

- Qué tan lleno está el catálogo de procedimientos y si todos traen complejidad.
- El estado real de la pantalla de días quirúrgicos y de consulta por médico (la tabla existe y el código de Jefatura la usa).
- La función de ingreso posquirúrgico completa (solo la parte del cirujano y la cirugía).
- Cómo se comportan en pantalla el calendario y la rejilla de muestra; solo leí sus tipos y sus reglas de ocupación.
- No se ejecutó nada: ni pruebas, ni base de datos, ni la aplicación. Todo lo anterior sale de leer documentos, migraciones y código.
- Las metas y definiciones de indicadores se toman de `docs/indicadores/`, no del manual original.
- Cómo asigna salas, cuenta días hábiles o colegia el hospital de destino: son hechos que solo conoce el jefe y por eso van como preguntas.

---

## 7. Cotejo contra el chat de planeación (orquestador, 1 dic)

Ángel volvió a pegar la especificación de origen del bloque quirúrgico; es la misma que está en `docs/especificacion/origen/quirurgico.md` (cotejada). Estos puntos de ese documento **no aparecen en este cuaderno** y son obligatorios en `docs/especificacion/quirurgico.md` y en las maquetas:

1. **Matrícula del cirujano** (§7): cada cirugía programada lleva «el médico que lo va a operar, nombre completo y su matrícula»; debe verse en la programación y en las hojas.
2. **Mapa de calor de suspensiones** por día y por causa (§8, aceptada).
3. **Resumen semanal de productividad quirúrgica** (§15, aceptada): cirugías hechas, suspendidas y por qué, tiempos de quirófano.
4. **Preferencias de material por cirujano** guardadas en el teléfono de cada quien (§17), en segundo plano.
5. **Calendario estilo Google Calendar, reciclando el de Spinus (FullCalendar)** (§2).
6. **Logos institucionales en la hoja por cirugía**, que se anexa al expediente (§11). Los logos los sube el jefe.
7. **Lector de código de barras** en la computadora de quirófano para la hoja de consumo del enfermero (§11; Administrativo §5).
8. **Formulario de consulta externa** (§5): se puede agregar a la pantalla de inicio del teléfono; el médico marca si el paciente es **prioritario o puede esperar**; orden de prioridad en externa: riesgo de trabajo (y prolongados) → enfermedad general → ambulatorios no incapacitados; lleva si ya tiene valoración preoperatoria, tipo de incapacidad y fecha de inicio.
9. **Catálogo de material** (§12): actualización fácil cuando cambia el contrato (arrastrar los documentos o convertirlos a un formato que la app lea); antes de subirlo se estandariza (nombres duplicados, claves distintas del mismo equipo).
10. **Proveedor** (§13): idealmente entra y palomea de la lista «esto sí, esto no lo tengo».
11. **Hoja de programación diaria** (§10): en PDF para mandar por WhatsApp o dar en físico; trae lo necesario para que el residente lo copie a mano en el sistema institucional (puente manual: Argus nunca envía nada).
12. **Avisos al paciente** (§14): por Telegram o correo, no por WhatsApp; trabajo social igual avisa.

**Lo que hoy cambió respecto del chat de planeación** (decisiones de Ángel del 1 dic, que mandan):
- §3 decía «lo normal son dos turnos»; ahora son cuatro configurables (matutino, vespertino, nocturno, jornada acumulada).
- §20.1 y §20.4 quedaron resueltos: botón y arrastrar; colegiación como casilla apagada.

**Lo que el cuaderno propone distinto del chat de planeación y Ángel aún no decide** (se le pregunta, no se asume):
- §5 pedía enlace público sin inicio de sesión para consulta externa, con el médico eligiendo su nombre de una lista; el cuaderno recomienda hacerlo dentro de Argus con el acceso personal (ronda 11).
- §11 pedía el QR para abrir el cierre sin entrar a la plataforma; el cuaderno recomienda dejarlo para después (ronda 16).
- Los 8 «agregados de Claude» de §19 siguen sin confirmar.
