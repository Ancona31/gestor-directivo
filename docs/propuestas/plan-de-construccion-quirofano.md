# Plan de construcción por tandas: Quirófano y Agenda del servicio — PROPUESTA

1-dic-2026. Acompaña a `docs/especificacion/quirurgico.md` (qué se construye y por qué) y a `docs/propuestas/modelo-quirofano-y-agenda.md` (con qué tablas y reglas). **No autoriza a construir**: ordena la obra para cuando el Dr. Ancona apruebe la especificación y conteste lo que cada tanda necesita.

Las tandas son las ocho del cuaderno (`docs/propuestas/cuaderno-quirofano-y-agenda.md` §3.2), con el mismo número. Los números de pregunta son los de la especificación: 1 a 60 del cuaderno; 15a–15d, 16a–16d y 17a–17f (las que el cuaderno dejó sin número); N1 a N10 (las que nacieron al redactar). Los números de maqueta son los del cuaderno §5.

## En corto

- **La tanda 0 y casi toda la base de la tanda 1 no esperan ninguna respuesta**: lo que las frenaba se decidió el 1-dic (rondas 1 a 6). Lo que sí esperan es la **aprobación de maquetas** para las pantallas.
- **Lo que más destraba es mostrar siete maquetas** (1, 3, 4, 5, 7, 8 y 9): con ellas se cierran de paso varias preguntas pendientes.
- **Dos insumos del dueño** frenan cosas concretas: los Exceles de contratos (tanda 6 entera) y sus respuestas de las rondas 7 a 9 (tanda 2).
- **Cuatro puntos tocan funciones ya construidas de Piso** (ausencias, entrega de guardia, ingreso posquirúrgico, cobertura de guardias). Cada uno va en migración propia, con prueba de regresión, y con una sola mano.
- Rangos de migraciones: del **0240 al 0349**, repartidos por tanda y por escritor para que nadie se pise.

## Reglas de la obra (valen para todas las tandas)

1. **Una mano por archivo compartido.** En cada tanda se nombra al dueño de: `supabase/tests/999_guardas_globales.sql` (lista blanca de la guarda 12), `src/tipos/bd.ts` (se regenera, no se edita), `src/lib/navegacion/bloques.ts`, `supabase/seed/semilla.sql` y `scripts/demo.sh`. Los demás escritores le pasan sus renglones; no los editan.
2. **Rangos de migración por escritor**, dentro del rango de la tanda. Un valor nuevo de un tipo enumerado va en una migración aparte y anterior a la que lo usa (así se hizo en 0044, 0137, 0150). Dos cuidados que impone `scripts/verificar-migraciones.mjs`: (a) una migración nueva debe quedar numerada **después de la última ya integrada**, así que los rangos se integran en orden de número (el rango bajo primero) o el integrador renumera al fusionar; los huecos solo se avisan; (b) en ramas llamadas `feat/quirurgico…` el verificador exige el prefijo de equipo tras el número (`0250_b_…`); en ramas con otro nombre, no.
3. **Base local por escritor:** `BD_LOCAL=<nombre> npm run bd:todo`, para no chocar con otro.
4. **Antes de entregar:** `npm run lint`, `npm run tipos`, `npm run pruebas`, `npm run build` y, si se tocó SQL, `npm run bd:todo`.
5. **Cada archivo de pruebas SQL nuevo siembra dos unidades** y comprueba que la vecina no ve ni toca nada. El archivo de pruebas lleva el número de su migración principal (como `219_entrega_unica_corte.sql`).
6. **Reglas de `CLAUDE.md` en cada tabla y función**: `unidad_id` y `servicio_id`, llaves compuestas, RLS activo y forzado, únicos con servicio, sin `delete`, servicio de la sesión en la primera línea, ni un `'America/Merida'` nuevo, nada de caché sobre datos, nada de «el único».
7. **Frontera:** ninguna tanda agrega lecturas, envíos ni formatos de intercambio con PHEDS u otro sistema del Instituto. La hoja del día es un PDF para copiar a mano.
8. **Datos:** solo ficticios, también en maquetas y capturas.
9. **Pantallas:** ninguna se construye sin su maqueta aprobada (artifact en el chat, no ruta de la app). Base de datos, dominio puro y plantillas PDF con datos de demostración sí pueden adelantarse.
10. **Diseño:** tokens y movimiento según la skill `apple-design`; contar toques contra el objetivo de la especificación antes de entregar.
11. **Next.js 16:** leer `AGENTS.md` y la guía en `node_modules/next/dist/docs/` antes de escribir rutas.

### Carpetas nuevas propuestas (para repartir sin pisarse)

| Carpeta | Contenido |
|---|---|
| `src/lib/dominio/quirofano/` | Reglas puras con sus pruebas: festivos, días hábiles, hora calculada, avisos, estados |
| `src/lib/datos/quirofano/` y `src/lib/datos/agenda/` | Lecturas y operaciones (llamadas a funciones de la base) |
| `src/app/(personal)/agenda/` | La Agenda |
| `src/app/(personal)/quirofano/` | Cola, rejilla, tablero del día, cierre, bandeja |
| `src/app/(personal)/jefatura/quirofano/` | Configuración de salas, turnos, días y festivos |
| `src/lib/pdf/plantillas/` | `hoja-del-dia*.tsx` (nueva) junto a `hoja-cirugia*.tsx` (existente) |
| `src/componentes/calendario/` | Calendario y rejilla ya existentes; un solo dueño por tanda |

---

## Trabajo que puede hacerse YA, sin ninguna decisión pendiente

«Ya» quiere decir que no depende de ninguna pregunta abierta. Si además se espera o no a que la especificación esté aprobada lo decide el orquestador; todo lo de esta lista sale de decisiones **ya escritas** en `docs/decisiones/`. En orden de prioridad:

| # | Trabajo | De qué decisión sale | Por qué primero |
|---|---|---|---|
| 1 | **Maquetas 1, 3, 4, 5, 7, 8 y 9** (Agenda de escritorio, configuración de quirófano, cola, programar, hoja del día, tablero del día, cierre) | Rondas 1–6 (1-dic) y cierre del 28-nov | Es lo único que frena las pantallas de las tandas 0 a 2, y al verlas se contestan varias pendientes (17a, 16b, N5, 29–34) |
| 2 | **Fechas por servicio y días hábiles** en la base: `hoy_del_servicio`, `fecha_del_servicio`, y la tabla de festivos con la lista de fábrica | Festivos del contrato (1-dic); regla de zona de `CLAUDE.md` | Todo lo demás lo usa; es chico y no tiene pantalla |
| 3 | **Dominio puro con pruebas**: festivos de fábrica (con Semana Santa), días hábiles, hora calculada con tiempo muerto, avisos de carga del turno; ampliar `ocupacion.ts` de dos turnos a los que se configuren | Capacidad (planeación §3), hora calculada (1-dic) | No toca base ni pantallas; lo usan la rejilla, la hoja y la Agenda |
| 4 | **Base de la tanda 0**: salas, turnos y tramos, patrón semanal con excepciones, días sin quirófano, foto del día | Ronda 2 (1-dic) | Nota: N1 (salas del servicio o del hospital) solo cambia un índice; N2 solo cambia horarios de fábrica, que son datos editables |
| 5 | **Ausencias: los demás solo ven «ausente»** (política, función `ausentes`, cobertura sin motivo) | Ronda 1 (1-dic) | Es una corrección a lo construido, decidida; toca Piso, va sola y con regresión |
| 6 | **Lectura de la Agenda base** (guardias, ausencias, festivos, salas) | Ronda 1 (1-dic) | La pantalla espera las maquetas 1 y 2; la lectura no |
| 7 | **Base de solicitud y programación**: ampliar `cirugias` (lado, concertada, material con estado, equipo y notas, duración), `cirugia_programaciones`, historial de cambios, `fn_solicitar`, `fn_programar` (solo el jefe; avisos que no impiden; condicionado), mover con anticipación (solo el jefe), mantener la fecha de `cirugia_preparacion`, retirar `fn_preparar_cirugia` y los permisos de escritura directa | Rondas 3–6 (1-dic) | Es el corazón; sin esto Piso sigue viviendo de datos sembrados |
| 8 | **Publicar** la programación de un día con su versión y foto | Ronda 3 (1-dic) | La primera versión no depende de 16b ni de N5; el resaltado de cambios sí |
| 9 | **Plantilla PDF de la hoja del día** con datos de demostración | «Hoja del día» (1-dic) | La forma está decidida; se afina con la maqueta 7 |
| 10 | **Reglas de cirugías sin hora de salida** en la base: tope, «En quirófano» / «Sin cierre registrado», pendiente, respuestas de la entrega, salida tardía, guardia de entrada | Decisión del 30-nov, completa | No tiene preguntas abiertas propias (17f solo afina el tope) |
| 11 | **Núcleo del cierre** en la base: cuatro obligatorios, complicaciones, sangrado, tipo de herida precargado, cirugía mayor; y lo que dispara en Piso | 28-nov, 30-nov, 1-dic | Lo opcional (horas extra, anestesia, equipo, salida del paciente) espera las rondas 7–9 |
| 12 | **Catálogo de causas de suspensión** y la regla de «mismo día» en la base | Planeación §8; 1-dic | Quién suspende y qué pasa después esperan la ronda 10 |
| 13 | **Siembra de demostración ampliada** (un mes de programación, una urgencia nocturna, una sin cierre) y el andamio de pruebas con dos unidades para el bloque | Datos de demostración (1-dic) | Para que las maquetas aprobadas se prueben pronto en staging |
| 14 | Aceptar turno nocturno y de jornada acumulada en la hoja por cirugía existente | Ronda 2 (1-dic) | Cambio menor; hoy el tipo solo admite tres turnos |

Lo que **no** puede hacerse ya: cualquier pantalla (falta su maqueta); todo lo de consulta externa (ronda 11, empezando por la 45); material con claves (faltan los Exceles); suplencias, eventos y vacaciones (rondas 13 y 14); estadística e indicadores (necesitan datos y la revisión de la sesión auditora de indicadores).

---

## Tanda 0 — Configuración de quirófano y Agenda base

**Lo que el jefe prueba:** captura sus salas, turnos, días que opera y festivos; abre la Agenda y ve guardias, ausencias y festivos de la semana y del mes.

**Alcance exacto**

- Funciones de fecha por servicio y días hábiles.
- Tablas `salas_quirurgicas`, `turnos_quirurgicos` (seis renglones de fábrica por servicio, migrando los horarios que hoy están en la configuración), `sala_patron`, `sala_excepciones`, `dias_especiales`, `salas_dia`; `fn_cargar_festivos`; tarea diaria que congela el día, servicio por servicio.
- Llaves nuevas de `configuracion_servicio.quirofano` con su lector único.
- Ausencias: lectura sin motivo para quien no es jefe; escritura por función; `suplente_id` puede esperar a la tanda 5.
- `agenda_rango` y `agenda_dia` con las capas base (guardias, ausencias, festivos y días sin quirófano, salas del día).
- Pantalla Jefatura › Configuración › Quirófano. Pantalla Agenda (mes, semana, lista; lista por día en teléfono), con entrada propia en el menú para todos.
- **Fuera:** cirugías en la Agenda (tanda 1), eventos, suplencias y vacaciones (tanda 5).

**Migraciones: 0240–0249**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Calendario (base)** — dueño de la guarda 12 y de `bd.ts` en esta tanda | 0240–0244 | `supabase/migrations/0240…0244`, `supabase/tests/240…244`, `supabase/tests/999_guardas_globales.sql`, `supabase/seed/semilla.sql`, `scripts/demo.sh` |
| **B · Ausencias y lectura de Agenda (base)** | 0245–0249 | `supabase/migrations/0245…0249`, `supabase/tests/245…249` (0245 ausencias puede ir en paralelo con A; 0246 Agenda necesita 0241–0242 integradas) |
| **C · Dominio** | — | `src/lib/dominio/quirofano/{festivos,dias-habiles,horario,avisos}.ts` y sus pruebas; `src/componentes/calendario/ocupacion.ts` y su prueba |
| **D · Pantalla de configuración** | — | `src/app/(personal)/jefatura/quirofano/**`, `src/lib/datos/quirofano/configuracion.ts`, enlace desde `src/app/(personal)/jefatura/configuracion/page.tsx` |
| **E · Pantalla Agenda** — dueño de `bloques.ts` y de `src/componentes/calendario/` (salvo `ocupacion.ts`) | — | `src/app/(personal)/agenda/**`, `src/lib/datos/agenda/**`, `src/lib/navegacion/bloques.ts` y su prueba |
| **F · Ajuste de pantallas de Piso por ausencias** | — | Solo las pantallas de plantilla y de guardias que hoy enseñan el motivo (`src/app/(personal)/jefatura/plantilla/**`, `.../guardias/**`, `src/lib/datos/guardias.ts`) |

A, B (0245) y C arrancan a la vez. D y E esperan sus maquetas y la integración de A y B. F va detrás de B.

**Pruebas obligatorias**

- Dos unidades en cada archivo; mismo nombre de sala y mismo festivo en las dos sin chocar.
- Festivos de fábrica de 2026 y 2027 contra la tabla de `docs/referencias/imss-festivos-y-jornada-acumulada.md` §3a (Semana Santa incluida); cargar dos veces no duplica.
- Días hábiles cruzando fin de año y un festivo entre semana.
- Patrón: jornada acumulada solo en sábado y domingo; cambiar el patrón no altera `salas_dia` de días pasados.
- Un servicio sembrado con otra zona horaria obtiene su propio «hoy».
- Ausencias: una sesión de residente no obtiene el tipo ni la nota de la ausencia de otro, ni por la Agenda ni leyendo la tabla; el jefe sí; cada quien las suyas. Las pruebas existentes de guardias y del rol de tratante siguen pasando.
- Agenda del mes con la siembra de demostración: medir el tiempo de la lectura y dejarlo anotado en el reporte.
- Guardas 12, 17, 18 y 19 sin excepciones nuevas.

**Decisiones que la bloquean:** ninguna de las rondas 1 y 2 (contestadas el 1-dic). Abiertas que conviene cerrar antes de integrar, todas con valor recomendado: **N1** (salas del servicio o del hospital), **N2** (horario del nocturno y de los tramos de jornada acumulada), **N3** (festivos locales; jornada acumulada en festivo), **60** (qué muestra la Agenda de las guardias; se construye la opción recomendada, que es la que ya existe como dato).

**Maquetas que debe aprobar antes:** 1 (Agenda en escritorio), 2 (Agenda en teléfono), 3 (configuración de quirófano).

**Se puede adelantar sin decisión:** todo lo de A, B y C.

---

## Tanda 1 — Solicitar y programar (piso)

**Lo que el jefe prueba:** desde un «listo» del tablero: solicitud corta → elige hueco → queda Programado. Lo ve en el censo, en la Agenda, en «Preparar para mañana» y en la hoja del día en PDF. Mueve una fecha con anticipación. Publica la programación de mañana.

**Alcance exacto**

- `cirugias`: estado `en_sala` (solo el valor), columnas de solicitud y programación, clave de idempotencia por servicio, llave a la programación vigente; **se retiran** los permisos de escritura directa y `fn_preparar_cirugia`.
- `cirugia_programaciones`, `programacion_cambios`, `programacion_publicaciones`.
- `fn_solicitar` (dentro del «Sí»), `fn_solicitud_completar`, `fn_programar`, `fn_mover`, `fn_reordenar`, `fn_programacion_editar`, `fn_desprogramar`, `fn_material_estado`, `fn_confirmar_propuestas` (colegiación), `fn_publicar_dia`.
- Lecturas: cola (solo piso), rejilla, huecos propuestos, avisos de programar, hoja del día.
- Capa de cirugías en la Agenda (tentativa y publicada con trazo distinto; rojo si el material no está confirmado).
- Pantallas: cola; «Programar» con huecos propuestos; rejilla sala × turno (leer primero, arrastrar después); solicitud corta dentro del «Sí»; publicar; hoja del día.
- Bloque «Quirófano» en el selector de bloques.
- Siembra de demostración: las cirugías sembradas reciben su programación.
- **Fuera:** entrada y salida de sala, cierre, suspensión (el botón no existe todavía; una cirugía de hoy que no se hizo se resuelve en la tanda 2–3), consulta externa, material con claves.

**Migraciones: 0250–0264**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Solicitud y programación (base)** — dueño de la guarda 12, `bd.ts`, semilla y demo | 0250–0257 | Migraciones y pruebas de ese rango |
| **B · Publicación y capa de cirugías de la Agenda (base)** | 0258–0261 | Migraciones y pruebas; arranca cuando 0252 (programaciones) esté integrada |
| **C · Hoja del día (PDF)** | — | `src/lib/pdf/plantillas/hoja-del-dia.tsx`, `hoja-del-dia-datos.ts`, su prueba, y la ruta `src/app/api/pdf/...` que la sirve. Arranca ya con datos de demostración |
| **D · Cola y «Programar» con botón** — dueño de `src/app/(personal)/quirofano/` y de `bloques.ts` | — | `src/app/(personal)/quirofano/**`, `src/lib/datos/quirofano/{cola,programacion}.ts`, `src/lib/dominio/quirofano/estados.ts` |
| **E · Enganche con Piso** | 0262 (si hace falta re-crear una lectura) | `src/lib/dominio/censo/programacion.ts` (`rutaProgramar`), el paso del «Sí» en `src/app/(personal)/_piso/**`, `src/lib/datos/censo/operaciones.ts` (quitar la llamada a `fn_preparar_cirugia`), `src/app/(personal)/jefatura/_componentes/Programacion.tsx` |
| **F · Rejilla y arrastrar; capa de cirugías en la pantalla Agenda** | — | `src/componentes/calendario/**`, `src/app/(personal)/agenda/**` |

A y C arrancan a la vez. B tras 0252. D y E tras A. F tras D (el botón va primero, por decisión del 1-dic).

**Pruebas obligatorias**

- Solo el jefe (o su suplente vigente) programa, mueve y publica; un médico de base y un residente reciben rechazo de la base.
- Dos programaciones simultáneas al mismo hueco (guion de concurrencia) y dos a la misma cirugía.
- Hora calculada: casos de la especificación §5 (08:00 y 11:15) y con hora corregida a mano; espejo en TypeScript con los mismos casos.
- Avisos: cada uno se devuelve y ninguno impide (ausente, no es su día, festivo, sin sala, sobrecarga, Hb menor de 10, laboratorios por vencer, valoración condicionada, material sin confirmar, fuera de la unidad, sin cama, condicionado).
- Invariante: `cirugia_preparacion.fecha_cirugia` es siempre la fecha de la programación vigente; mover la fecha borra lo palomeado.
- Programar deja la estancia en «Programado» y cierra «Programar cirugía»; desprogramar lo hace renacer con su antigüedad original.
- Idempotencia del «Sí» y de programar.
- Publicar: versión 1, cambio marcado, versión 2 con la diferencia; publicar sin cambios no crea versión.
- Colegiación prendida: nace «propuesta» y pasa a tentativa al confirmar.
- **Todas las pruebas SQL de Piso existentes pasan sin cambiar lo que comprueban.**
- Dos unidades: cirugía propia con sala, turno o cirujano de la otra unidad falla sin dejar rastro allá.
- PDF: la hoja del día de la siembra sale agrupada por sala y turno, con nombre completo y matrícula del cirujano, alergias y anticoagulante, y sin enlaces ni campos de formulario.

**Decisiones que la bloquean:** las rondas 3 a 6 y la 16a ya están contestadas. Abiertas que afectan partes concretas:

| Pregunta | Qué parte frena | Qué se construye mientras |
|---|---|---|
| **16b** y **N5** (versiones; cambios tras publicar) | El resaltado de cambios en la hoja y si hace falta «publicar de nuevo» | Versión 1 con foto e historial de cambios; el resaltado se agrega después |
| **42** (quién mueve) | Que el equipo reordene el día | Todo solo el jefe (opción más restrictiva, se abre después sin migrar datos) |
| **38** (cambio tardío) | Cómo se nombra y cuenta | Se guarda la marca `cambio_tardio`; el nombre es de pantalla |
| **17a** (residentes ven lo tentativo) | La política de lectura de lo no publicado | Se construye «lo ven, marcado tentativa» (recomendada); cambiarlo es una política |
| **28** (equipo especial en casillas) | Las casillas configurables | Nota libre |
| **N7** (hasta cuánto hacia atrás) | Registrar con fecha pasada | 72 h para el equipo y sin tope para el jefe, como valor de configuración |

**Maquetas que debe aprobar antes:** 4 (cola), 5 (programar: botón y rejilla), 6 (solicitud corta en el «Sí»), 7 (hoja del día).

**Se puede adelantar sin decisión:** todo A, la versión 1 de B, C con datos de demostración.

---

## Tanda 2 — El día de quirófano

**Lo que el jefe prueba:** tablero del día; «Entró a sala» y «Salió de sala»; cierre de cirugía; urgencia fuera de programa; «En quirófano» y «Sin cierre registrado»; la entrega de guardia pregunta por las abiertas; el cierre dispara Rx y Hb de control y las tres salidas. Tarjeta «Cirugías de hoy» en su tablero.

**Alcance exacto**

- Columnas de día y cierre en `cirugias`; `cirugia_equipo`, `cirugia_complicaciones`, `cirugia_abiertas`; valor nuevo de pendiente «Registrar término de cirugía».
- `fn_entro_a_sala`, `fn_salio_de_sala`, `fn_deshacer_entrada`, `fn_cerrar_cirugia`, `fn_corregir_cierre`, `fn_responder_cirugia_abierta`, `fn_urgencia_entro`, `fn_urgencia_registrar`.
- Lecturas `tablero_quirofano`, `cirugias_sin_cierre`; tarea de avisos (sin cierre a 24 h; sin cierre pasado el tope).
- **Toques a Piso:** `fn_entregar_guardia` y `estado_entrega` (exigir respuesta por cirugía abierta); `fn_ingresar_paciente` (ningún posquirúrgico sin cirugía); `programar_hecho` (contar `en_sala`).
- Foto de la hoja de consumo en el cierre (el tipo de archivo ya existe).
- Pantallas: tablero del día (teléfono y escritorio), cierre (embudo), urgencia rápida, sección de cirugías abiertas en la entrega de guardia, tarjetas del tablero del jefe.
- `infecciones`: la tabla y el registro pueden entrar aquí o esperar a la tanda 7; se recomienda **aquí la tabla y el tipo de herida**, y la lista de seguimiento en la 7.
- **Fuera:** suspender (tanda 3; si en el cierre se contesta «no se realizó», mientras tanto se guarda con causa en texto y se convierte al llegar la tanda 3 — o se construyen juntas las tandas 2 y 3, que es lo recomendable), consumo contra contrato, QR.

**Migraciones: 0265–0279**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Día y cierre (base)** — dueño de guarda 12, `bd.ts`, semilla y demo | 0265–0271 | Migraciones y pruebas |
| **B · Toques a Piso (base)**: entrega, ingreso posquirúrgico, pendiente nuevo | 0272–0276 | Migraciones y pruebas de regresión; **lo revisa quien cuida Piso** |
| **C · Urgencias (base)** | 0277–0279 | Migraciones y pruebas; tras A |
| **D · Tablero del día y botones de entrada y salida** | — | `src/app/(personal)/quirofano/hoy/**`, `src/lib/datos/quirofano/dia.ts` |
| **E · Cierre (embudo) y urgencia rápida** | — | `src/app/(personal)/quirofano/cierre/**`, `.../urgencia/**`, `src/lib/dominio/quirofano/cierre.ts` |
| **F · Entrega de guardia y tablero del jefe** | — | `src/app/(personal)/hoy/entrega/**`, `src/app/(personal)/jefatura/Tablero.tsx` y sus datos, `src/lib/dominio/tablero.ts` |

A y B arrancan a la vez (B solo depende de las columnas de 0265). C, D y E tras A. F tras B.

**Pruebas obligatorias**

- Los casos límite del modelo §16.1: medianoche, cruza las 07:00, pasa el tope, salida capturada después, turno nocturno, zona horaria.
- Guardia de entrada sellada y estable aunque cambie la rotación después.
- La entrega no se cierra con una cirugía abierta sin respuesta; «sigue en quirófano» exige motivo; «ya terminó» exige hora. Las pruebas de entrega existentes (185, 186, 219) siguen pasando.
- Cierre: no guarda sin los cuatro obligatorios; idempotente; nace la Rx de control; nace la Hb de control con sangrado mayor de 100 ml o cirugía mayor; tipo de herida precargado según material.
- Urgencia de un paciente fuera del censo: se crea con lo mínimo, aparece «En quirófano», el ingreso posterior queda ligado. Un posquirúrgico ya no puede quedar sin cirugía.
- El aviso de «sin cierre a 24 h» sale una sola vez.
- Dos unidades en todo lo anterior.
- Conteo de toques del cierre normal contra el objetivo (7 más la cifra; tope 8), medido en la pantalla construida.

**Decisiones que la bloquean (rondas 7 a 9 y afines):**

| Pregunta | Qué frena |
|---|---|
| **29** (qué horas) | Las columnas opcionales de inicio y fin, y la fórmula de uso de salas |
| **30** (quién marca entrada y salida) | Permisos de `fn_entro_a_sala` y diseño del tablero |
| **31** (pasos del tablero) | El tablero |
| **32** (quién cierra) | Permiso de `fn_cerrar_cirugia` |
| **33 / N10** (catálogo de tipo de herida; «con implante» aparte) | Dos columnas del cierre |
| **34** (dónde se elige la salida del paciente) | El último paso del embudo |
| **25, 26** (equipo y cuándo se anotan residentes) | `cirugia_equipo` y un paso del cierre |
| **27** (anestesia) | Un toque del cierre |
| **35, 36, 37** (urgencias) | Todo el escritor C y la pantalla de urgencia |
| **15d** (consumo sencillo en el cierre) | El paso de material |
| **N4** (¿las palomitas del día son las de «Preparar para mañana»?) | Si el tablero reutiliza la preparación |
| **17d** (tarjetas del tablero del jefe), **17f** (tope único) | Escritor F; un valor de configuración |

**Maquetas que debe aprobar antes:** 8 (tablero del día), 9 (cierre), 10 (urgencia), 11 (cirugías sin salida en la entrega).

**Se puede adelantar sin decisión:** en la base, las reglas de cirugías sin salida completas (30-nov), el núcleo del cierre (cuatro obligatorios, complicaciones, sangrado, tipo de herida, cirugía mayor), el sello de guardia de entrada y los disparos hacia Piso. Con los permisos más restrictivos y lo opcional fuera; se abren al contestarse.

---

## Tanda 3 — Suspender y reprogramar

**Lo que el jefe prueba:** suspensión con causa en 3 toques; bandeja de suspendidas con qué falta; reprogramar sin recapturar; cancelada aparte de suspendida; aviso de laboratorios que vencen con paciente programado.

**Alcance exacto**

- `cat_causas_suspension` (sembrado por servicio) y `suspensiones`; columnas de cancelación en `cirugias`.
- `fn_suspender` (regla de «hoy o antes» en la base), `fn_corregir_suspension`, `fn_cancelar_cirugia`, `fn_causa_suspension_guardar`; `bandeja_suspendidas`.
- Efectos en Piso por lo ya construido: renace «Programar cirugía» con su antigüedad; condicionado al faltante de la causa; se borra la preparación.
- Pendiente «Reiniciar dieta y medicamentos suspendidos» (si se aprueba).
- Laboratorios por vencer con paciente programado: pendiente «Actualizar laboratorios» y cirugía en amarillo (si se aprueba).
- Egreso con cirugía programada: se retira sola (si se aprueba).
- Re-apuntar «suspendidas de hoy» de «Hoy en el piso» a `suspensiones`.
- Pantallas: suspender, bandeja, reprogramar; tarjeta «Suspendidas por reprogramar»; editor de causas en Configuración.
- **Limpieza que cierra la migración de la tanda 1:** las lecturas de Piso pasan a leer la programación y se retira `cirugia_preparacion.fecha_cirugia` (puede quedar para el rango de limpieza 0345–0349 si se prefiere no mezclar).

**Migraciones: 0280–0289**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Suspensión y cancelación (base)** — dueño de guarda 12 y `bd.ts` | 0280–0284 | Migraciones y pruebas |
| **B · Toques a Piso (base)**: lectura de suspendidas del día, pendientes nuevos, egreso | 0285–0289 | Migraciones y pruebas de regresión |
| **C · Suspender, bandeja y reprogramar** | — | `src/app/(personal)/quirofano/suspendidas/**`, `src/lib/datos/quirofano/suspension.ts` |
| **D · Causas en Configuración y tarjeta del tablero** | — | `src/app/(personal)/jefatura/quirofano/causas/**`, `src/app/(personal)/jefatura/Tablero.tsx` |

**Pruebas obligatorias**

- Suspender una fecha futura se rechaza; la de hoy y la de ayer (nocturno, o sin registro) se aceptan.
- Una suspensión por programación; idempotente.
- Suspender por valoración: renace «Programar» con antigüedad original y condicionado a la valoración; al resolverse vuelve a «listo».
- Reprogramar desde la bandeja conserva procedimiento, lado, material, cirujano y notas; la suspensión queda resuelta.
- Defunción fuera del numerador del indicador, por cualquiera de los dos caminos.
- Renombrar una causa no cambia el grupo de las suspensiones ya registradas.
- Urgencia que desplaza: la suspendida queda ligada a ella.
- Parpadeo a los 8 días con el reloj movido (`scripts/bd-reloj.sh`).
- Dos unidades: suspender con una causa de la otra unidad falla.

**Decisiones que la bloquean:** **39** (quién suspende), **40** (qué pasa con el paciente de piso), **41** (pendiente de reiniciar dieta), **43** (cancelada distinta de suspendida; decide el camino de la defunción), **44** (laboratorios que vencen), **N6** (egreso con cirugía programada). La 38 (cambio tardío) si no se contestó en la tanda 1.

**Maquetas que debe aprobar antes:** 12 (suspender y bandeja).

**Se puede adelantar sin decisión:** el catálogo de causas con los cinco grupos y las causas dichas en planeación, la tabla de suspensiones y la regla de «mismo día».

---

## Tanda 4 — Consulta externa y lista de espera

**Lo que el jefe prueba:** un médico de base solicita desde su teléfono; cola única con etiqueta piso / externa y días de espera; ruta ambulatoria o con ingreso; el día de la cirugía, ingreso al censo precargado.

**Alcance exacto**

- Columnas de externa en `cirugias` (`ruta_prevista`, y `fecha_deseada`, `labs_fecha` si se aprueban); uso de `incapacidades` para tipo y fecha de inicio.
- `fn_solicitar_externa`; cola con las dos fuentes, orden sugerido y semáforo de 20 días hábiles; baja de la lista con motivo.
- «Ingresó» (ingreso precargado por la vía de consulta externa, conservando al solicitante como tratante); ambulatorio sin estancia en el tablero del día.
- «No se presentó» como causa de suspensión del grupo paciente.
- Lista de espera histórica con días.
- Preferencias de material guardadas en el teléfono (segundo plano; solo si sobra tiempo).
- Pantallas: solicitud de externa en teléfono; cola completa; aviso el día de la cirugía «¿ingresa o es ambulatorio?».
- **Fuera:** aviso de suspensión al paciente externo (en pausa por decisión suya); seguimiento de los 100 días y COCOIT (bloque Administrativo).

**Migraciones: 0290–0299**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Solicitud de externa y cola (base)** — dueño de guarda 12 y `bd.ts` | 0290–0295 | Migraciones y pruebas |
| **B · Ingreso del externo y ambulatorio (base, toca Piso)** | 0296–0299 | Migraciones y pruebas de regresión |
| **C · Solicitud en teléfono** | — | `src/app/(personal)/quirofano/solicitar/**` |
| **D · Cola con externa y lista de espera** | — | `src/app/(personal)/quirofano/cola/**`, `src/lib/dominio/quirofano/cola.ts` |

Si se elige el enlace público (pregunta 45, opción b) se agrega un escritor **E · Acceso público de solicitud**: ámbito nuevo de enlace, función en `src/lib/servidor/privilegiado/` (sin identificadores libres: primero comprueba el enlace, de él sale el servicio), ruta en `src/app/(publico)/`, límite de intentos y su batería de pruebas de aislamiento. Es trabajo aparte y más delicado.

**Pruebas obligatorias**

- Paciente nuevo y paciente ya existente en la unidad (mismo NSS y agregado): no se duplica.
- Orden: riesgo de trabajo → enfermedad general → sin incapacidad; el orden manual del jefe manda.
- Días hábiles de espera y semáforo cruzando un festivo.
- Días naturales de incapacidad desde la fecha de inicio.
- El ambulatorio operado no crea estancia ni mueve la ocupación.
- El externo que ingresa conserva a su médico y no avanza el rol de tratante (regla ya construida; prueba de regresión).
- La oportunidad a 20 días hábiles de una solicitud reprogramada cuenta desde la solicitud original.
- Dos unidades; y que un médico de base no vea solicitudes de otro servicio.

**Decisiones que la bloquean:** **45** (acceso propio o enlace público: cambia el alcance), **46** (campos), **47** (fecha deseada), **48** (protocolo del externo), **49** (cuándo entra al censo), **50** (ambulatorio), **51** (no se presentó), **52** (depurar la lista). Agregados sin confirmar: etiqueta piso / externa; preguntar el día de la cirugía si ingresa.

**Maquetas que debe aprobar antes:** 13 (solicitud de consulta externa en teléfono); la cola completa es la maqueta 4 con la parte de externa encendida.

**Se puede adelantar sin decisión:** nada de pantalla ni de función. Solo el cálculo puro del orden sugerido y del semáforo, con pruebas.

---

## Tanda 5 — Agenda completa

**Lo que el jefe prueba:** «Mis días» y «Hoy y mañana»; suplente en ausencias; aviso de médico ausente con cirugías; vacaciones de residentes con validador; suplencias de guardia; sesiones y eventos.

Es la más movible: depende solo de la tanda 0 y puede correr en paralelo desde la tanda 2 con escritores distintos.

**Alcance exacto**

- `ausentismos`: `suplente_id`, `sigue_cubriendo_guardia`, tipo «curso» (si se aprueban); aviso al capturar una ausencia con cirugías programadas; aviso a una quincena.
- `eventos_servicio`, `evento_omisiones` y su capa.
- `guardia_suplencias`; `cobertura_personas` la consulta antes de la rotación; el suplente cuenta para cerrar la entrega.
- Vacaciones de residentes, **etapa 1 (validador)** de `docs/propuestas/asignador-de-vacaciones.md`: mínimo por guardia configurable, aviso al capturar, calendario de cobertura, tarjeta «Guardias bajo el mínimo», `vacaciones_planeadas` (propuesto / aprobado) y `vacaciones_bloqueos`. Las etapas 2 (sugeridor) y 3 (planeador anual, sorteo) quedan como tandas propias después.
- Vistas por papel de la Agenda.

**Migraciones: 0300–0314**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Ausencias, suplente y avisos (base)** — dueño de guarda 12 y `bd.ts` | 0300–0303 | Migraciones y pruebas |
| **B · Eventos del servicio (base)** | 0304–0306 | Migraciones y pruebas |
| **C · Suplencias de guardia y validador (base, toca Piso)** | 0307–0314 | Migraciones y pruebas de regresión de guardias y entrega |
| **D · «Mis días» y «Hoy y mañana»** | — | `src/app/(personal)/agenda/**` |
| **E · Cobertura de guardias y vacaciones** | — | `src/app/(personal)/jefatura/guardias/**`, `src/lib/dominio/guardias.ts` y su prueba |
| **F · Eventos y ausencias en pantalla** | — | `src/app/(personal)/jefatura/plantilla/**`, formulario de evento en la Agenda |

D y F comparten la carpeta de la Agenda: D es dueño de las vistas, F solo agrega el formulario de evento como archivo nuevo.

**Pruebas obligatorias**

- Cobertura con suplente: cuenta en la guardia ajena ese día y no en la suya; puede cerrar la entrega de esa guardia.
- Validador: las cuentas de `asignador-de-vacaciones.md` §1.5 (guardia de 5 suelta 3; de 3 suelta 1; de 2, a nadie); solo avisa, nunca impide; un periodo propuesto no saca a nadie del rol; al aprobar nace la ausencia.
- Fin de rotación de un rotante baja el tamaño de su guardia desde el día siguiente.
- Evento semanal con una fecha omitida; rango que cruza fin de año.
- Aviso de ausencia a una quincena: una sola vez.
- El motivo de una ausencia sigue oculto para quien no es jefe en todas las vistas nuevas.
- Dos unidades.

**Decisiones que la bloquean:** **53** (tipos de ausencia y quién captura), **54** (ausencia con cirugías programadas), **55** (anticipación del aviso), **56** (eventos), **57** (qué ausencias sacan de la guardia), **58** (bloqueos y conteo de días hábiles), **59** (¿se rearman las guardias cada año?), **60** (qué muestra la Agenda de las guardias), **17b** (a quién se avisa al programar o mover). Del análisis de vacaciones siguen sin contestar las mismas 57–59.

**Maquetas que debe aprobar antes:** 14 («Mis días» y «Hoy y mañana»), 15 (calendario de cobertura de guardias con vacaciones).

**Se puede adelantar sin decisión:** el mínimo por guardia como dato configurable y la lectura ligera de cobertura de un periodo largo (decididos el 1-dic); el cálculo puro del validador con pruebas.

---

## Tanda 6 — Material

**Lo que el jefe prueba:** catálogo con claves, búsqueda en lenguaje del médico, plantillas por cirugía, confirmación con el proveedor por enlace, rojo en la Agenda si no está confirmado.

**Alcance exacto**

- Catálogo de artículos y partidas de contrato, importación revisada de los Exceles, plantillas de material por procedimiento, `cirugia_material` (plan y consumo, con renglones fuera de catálogo), conversión del texto libre anterior.
- Confirmación con el proveedor: correo con el borrador, enlace único que caduca, respuesta renglón por renglón.
- **Fuera:** contratos, precios y devengo (bloque Administrativo); módulo de enfermería.

**Migraciones: 0315–0329**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Catálogo e importación (base)** | 0315–0320 | Migraciones y pruebas |
| **B · Material por cirugía y plantillas (base)** | 0321–0324 | Migraciones y pruebas |
| **C · Proveedor: enlace y correo** | 0325–0329 | Migraciones, pruebas, `src/lib/servidor/privilegiado/proveedor.ts` (sin identificadores libres), ruta en `src/app/(publico)/`, plantilla de correo en el worker |
| **D · Pantallas de catálogo, búsqueda y plantillas** | — | `src/app/(personal)/quirofano/material/**` |

**Pruebas obligatorias:** se escriben con el catálogo real en la mano. Mínimas desde ahora: la clave y el nombre son únicos por servicio y contrato, no globales; el personal no lee precios; el enlace del proveedor muestra solo el material de esa cirugía, sin datos clínicos, caduca y resiste fuerza bruta; desde otra unidad no se ve ni el catálogo; el texto libre de las tandas 1–2 se conserva como renglón fuera de catálogo.

**Decisiones que la bloquean:** **los Exceles de contratos** (insumo del dueño; sin ellos no arranca); **15a** (quién pide y con cuántos días), **15b** (el proveedor dice «no tengo»), **15c** (fuera de catálogo); y los agregados sin confirmar: que el catálogo sugiera y el médico confirme; enlace único con caducidad de 7 días; correo con Resend.

**Maquetas que debe aprobar antes:** 16 (búsqueda, plantilla por cirugía y pantalla del proveedor).

**Se puede adelantar sin decisión:** nada útil sin los Exceles. Conviene pedirlos cuanto antes: estandarizarlos (nombres duplicados, claves distintas del mismo equipo) lleva tiempo y lo hacen él y Claude juntos antes de cargar.

---

## Tanda 7 — Hoja con QR, estadística e indicadores

**Lo que el jefe prueba:** hoja por cirugía con QR; informes de 5 días y del mes; estadística por cirujano; mapa de suspensiones; indicadores de quirófano; lista de seguimiento de infección.

Necesita datos de las tandas 2 a 4, de preferencia con unos meses de uso.

**Alcance exacto**

- Hoja por cirugía conectada a datos reales, con logos que sube el jefe y código de barras; QR de cierre con token que deja de servir al cerrar (según la pregunta 16c).
- Informes de los próximos cinco días y del mes.
- Estadística por cirujano y por médico solicitante; resumen semanal de productividad; mapa de calor de suspensiones; reprogramaciones y cambios tardíos; cadera en menos de 48 h.
- Indicadores: uso de salas en días hábiles y en fin de semana, cirugías por sala, oportunidad a 20 días hábiles, suspensión, infección de sitio quirúrgico. **Cada uno pasa por la sesión auditora de indicadores antes de darse por bueno.**
- Seguimiento de infección: «Mis operados en seguimiento».

**Migraciones: 0330–0344** (y **0345–0349** reservado para la limpieza final de columnas en desuso de `cirugias`).

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Indicadores de quirófano (base)** | 0330–0335 | Migraciones y pruebas; coordina con el bloque de Indicadores |
| **B · Estadística propia del servicio (base)** | 0336–0339 | Migraciones y pruebas |
| **C · QR de cierre e infección en seguimiento** | 0340–0344 | Migraciones, pruebas, `src/lib/servidor/privilegiado/cierre-qr.ts`, ruta pública del cierre |
| **D · Hoja por cirugía e informes (PDF)** | — | `src/lib/pdf/plantillas/hoja-cirugia*.tsx`, `informe-programacion*.tsx` |
| **E · Pantallas de estadística** (con la skill `dataviz`) | — | `src/app/(personal)/quirofano/estadistica/**` |

**Pruebas obligatorias**

- Cada indicador contra un mes sembrado calculado a mano, con numerador y denominador, incluidos los casos de fin de mes, festivo y cirugía que cruza la medianoche.
- Suspensión: defunción y urgencias fuera; movidas aparte.
- Oportunidad: cuenta por fecha de solicitud; mes «provisional» mientras haya solicitudes sin operar.
- Uso de salas: el denominador sale de `salas_dia` y no cambia si cambia la configuración.
- QR: un solo uso efectivo, vence al cerrar, resiste fuerza bruta, no revela nada con un token inválido.
- Estadística por cirujano: lo que ve cada papel según la pregunta 17c.
- Dos unidades: ningún agregado suma entre servicios.

**Decisiones que la bloquean:** **16c** (QR desde cuándo), **16d** (informes), **17c** (quién ve la estadística por cirujano), **17e** (seguimiento de infección tras el egreso), qué define el «top médico» (pregunta 1 de `docs/indicadores/propuesta-primera-tanda.md`), y lo que la sesión auditora de indicadores resuelva sobre las adaptaciones al servicio (modelo §14).

**Maquetas que debe aprobar antes:** las de estadística e indicadores no están en la lista del cuaderno; hay que preparar al menos dos (resumen semanal con mapa de suspensiones; tablero por cirujano). La hoja por cirugía ya tiene plantilla que puede verse.

**Se puede adelantar sin decisión:** las funciones de días hábiles y `salas_dia` (ya en la tanda 0) son lo único que estos indicadores necesitan «desde el primer día»; lo demás es mejor con datos reales.

---

## Resumen: qué pregunta frena qué

| Tanda | Preguntas del dueño | Maquetas | Insumos |
|---|---|---|---|
| 0 | N1, N2, N3, 60 (todas con valor recomendado; ninguna impide empezar) | 1, 2, 3 | — |
| 1 | 16b, N5, 42, 38, 17a, 28, N7 (ninguna impide empezar) | 4, 5, 6, 7 | — |
| 2 | 25, 26, 27, 29, 30, 31, 32, 33/N10, 34, 35, 36, 37, 15d, N4, 17d, 17f | 8, 9, 10, 11 | — |
| 3 | 39, 40, 41, 43, 44, N6 | 12 | — |
| 4 | 45, 46, 47, 48, 49, 50, 51, 52 | 13 | — |
| 5 | 53, 54, 55, 56, 57, 58, 59, 17b | 14, 15 | — |
| 6 | 15a, 15b, 15c | 16 | **Exceles de contratos** |
| 7 | 16c, 16d, 17c, 17e, «top médico» | 2 nuevas | Meses de datos; revisión de la sesión auditora |

## Orden y paralelismo sugeridos

```
Maquetas 1,3,4,5,7,8,9 ──► aprobación del dueño
Tanda 0 (base y dominio) ─┬─► Tanda 0 (pantallas) ─► Tanda 5 (puede correr desde aquí, con otros escritores)
                          └─► Tanda 1 (base) ─► Tanda 1 (pantallas) ─► Tandas 2 y 3 (juntas) ─► Tanda 4 ─► Tanda 7
                                                                                └─► Tanda 6 (cuando lleguen los Exceles)
```

- **Tandas 2 y 3 juntas** es lo recomendable: el cierre pregunta «¿se realizó?» y el «no» es la suspensión; separarlas obliga a un parche intermedio.
- **Tanda 5** no bloquea a nadie y nadie la bloquea después de la tanda 0; se puede adelantar si el jefe quiere ver pronto las vacaciones.
- **Tanda 6** no frena a las demás gracias a la decisión de llevar el material como texto con estado.

## Riesgos de la obra

| Riesgo | Cómo se acota |
|---|---|
| Romper Piso al tocar sus funciones (ausencias, entrega, ingreso, cobertura) | Migración propia y chica por cada toque; prueba de regresión; revisión por quien cuida Piso; las pruebas existentes no cambian lo que comprueban |
| Dos escritores sobre la lista blanca de la guarda 12 o sobre `bd.ts` | Un dueño por tanda; los demás entregan sus renglones |
| Construir pantallas antes de la maqueta | Regla 9; la base y el dominio sí se adelantan |
| Que el cierre crezca de más | Contar toques en la maqueta 9 y en la pantalla; lo no obligatorio, precargado u opcional |
| Que la Agenda se coma al bloque | Tanda 0 solo muestra lo que ya existe; cada capa llega con su tanda |
| Lecturas lentas | Medir la Agenda del mes y el tablero del día con la siembra ampliada en cada tanda y anotarlo en el reporte; ya hubo una lectura de Piso cerca del límite de tiempo (0190) |
| Que lo adelantado «sin decisión» choque con la respuesta | Todo lo adelantado usa la opción más restrictiva o un valor de configuración; abrir un permiso o cambiar un valor no migra datos |
| Material sin insumos | Texto con estado desde la tanda 1; el catálogo llega sin rehacer |

## Lo que no comprobé

- No ejecuté nada: los rangos y el reparto salen de leer el repositorio en `foundation` (migraciones hasta la 0220; pruebas SQL hasta la 219).
- No revisé si hay otras ramas o sesiones que ya reservaron números entre 0221 y 0239 o por encima de 0240; el arranque en 0240 es el que se me indicó.
- Las rutas de archivos de pantallas existentes las tomé del árbol de `src/`; no abrí cada archivo para confirmar qué contiene (en particular las de plantilla, guardias y entrega).
- De `scripts/verificar-migraciones.mjs` leí solo el encabezado (de ahí salen los dos cuidados de la regla 2); no lo ejecuté.
- Los tamaños relativos de las tandas no son un presupuesto.
