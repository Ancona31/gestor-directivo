# Plan de construcción por tandas: Quirófano y Agenda del servicio

**Versión 2 · pendiente de aprobación del dueño (Dr. Ancona) · 1-dic-2026.** Acompaña a `docs/especificacion/quirurgico.md` (qué se construye y por qué; versión 2) y a `docs/propuestas/modelo-quirofano-y-agenda.md` (con qué tablas y reglas; versión 2). **No autoriza a construir.** Las preguntas se citan por su número del cuestionario único de la especificación (§19): **P1 a P80**. Los números de maqueta son los del cuaderno (§5).

## Qué cambió respecto a la versión 1 y por qué

La revisión del plan anterior (`docs/propuestas/revision-modelo-quirurgico.md`, hallazgos B10, I5, I19, I22 y §10) encontró que el orden no se sostenía. En llano:

1. **Los números de migración estaban ocupados.** El plan arrancaba en 0240, que ya es de otra obra. Ahora todo empieza en **0260**.
2. **La lista «se puede hacer ya» prometía de más.** De 14 trabajos, solo 5 no dependen de nada; 4 se pueden empezar a medias y 5 no. La lista de abajo es la corregida.
3. **La tanda 1 no se puede entregar al servicio sola.** Sin cierre ni suspensión, una cirugía de hoy que no se hizo se quedaría «programada» para siempre. Ahora se dice claro: la tanda 1 es **para que el jefe pruebe en staging**; al servicio se abre junto con las tandas 2 y 3.
4. **La tanda 5 (Agenda completa) no era independiente.** Parte de ella toca la entrega de guardia, la misma función que cambia la tanda 2. Se partió en dos: una mitad puede adelantarse, la otra va después.
5. **Varios archivos tenían dos manos.** Ahora cada archivo compartido tiene un dueño por tanda y un orden.
6. **El plan pedía hacer maquetas que ya están publicadas.** Tres ya existen y esperan su aprobación (Agenda; Cola y programación; Día de quirófano y hoja). Lo que falta es aprobarlas y hacer las que de verdad faltan.
7. **No mencionaba las obras vecinas** que tocan lo mismo (el cierre de Piso y los cimientos de indicadores). Ahora cada tanda dice de qué versión parte.
8. **La tanda 4 ya daba por elegido** que el médico de consulta externa solicita con su acceso personal. Eso es la pregunta P54, abierta: la tanda tiene ahora un tronco común y dos ramas.
9. **Faltaban pruebas.** Cada tanda nombra las suyas, incluidas las combinaciones con Piso que la auditoría de cierre mostró que fallan (fuera de la unidad, sin cama, egreso con hora anterior, deshacer, reingreso).
10. **Tocar Piso es parte del plan**, no una excepción: cada tanda lista sus toques a Piso (modelo §13).

## En corto

- **Nada del bloque se construye sin aprobar la especificación versión 2.** Lo único que no la necesita son los cinco trabajos de «ya».
- Rangos de migraciones: **0260 a 0369**.
- Orden: tanda 0 → tanda 1 (staging) → tandas 2 y 3 juntas (aquí se abre al servicio) → tanda 4 → tanda 7; la tanda 5 en dos mitades; la tanda 6 cuando lleguen los Exceles.
- Preguntas abiertas por tanda: 0: 7 · 1: 16 · 2: 21 · 3: 9 · 4: 10 · 5: 7 · 6: 4 · 7: 6. De las 80, 31 se contestan al revisar las tres maquetas publicadas.

## Reglas de la obra (valen para todas las tandas)

1. **Una mano por archivo compartido.** En cada tanda se nombra al dueño de: `supabase/tests/999_guardas_globales.sql` (guarda 12), `src/tipos/bd.ts` (se regenera, no se edita), `src/lib/navegacion/bloques.ts`, `supabase/seed/semilla.sql`, `scripts/demo.sh` y los tres que la versión 1 dejó con dos manos:

   | Archivo o carpeta | Dueño | Los demás |
   |---|---|---|
   | `src/app/(personal)/jefatura/Tablero.tsx` y `src/lib/dominio/tablero.ts` | Tanda 2, escritor F | La tanda 3 **no lo edita en paralelo**: su tarjeta «Suspendidas por reprogramar» la entrega como componente propio y la monta F, o va después de integrada la tanda 2 |
   | `src/app/(personal)/jefatura/plantilla/**` | Tanda 0, escritor F; después tanda 5a, escritor F | Nunca a la vez: la 5a empieza con la 0 integrada |
   | `src/app/(personal)/quirofano/**` | Tanda 1, escritor D (raíz, navegación del bloque, `layout`) | Cada escritor posterior recibe **una subcarpeta propia** (`hoy/`, `cierre/`, `urgencia/`, `suspendidas/`, `solicitar/`, `estadistica/`) y no toca la raíz. La hoja del día vive en `src/lib/pdf/` y `src/app/api/pdf/`, no aquí. La rejilla vive en `src/componentes/calendario/` |
   | `src/app/(personal)/hoy/**` (Piso) | Quien cuida Piso | Los toques de este bloque («En quirófano», cuentas, entrega) los escribe un solo escritor por tanda y los revisa quien cuida Piso |

2. **Rangos de migración por escritor**, dentro del rango de la tanda. Un valor nuevo de un tipo enumerado va en migración aparte y anterior a la que lo usa. Cuidados de `scripts/verificar-migraciones.mjs`: una migración nueva queda numerada después de la última integrada (los rangos se integran en orden); en ramas `feat/quirurgico…` exige prefijo de equipo tras el número.
3. **Toques a Piso:** cada uno en migración propia y chica, con su prueba de regresión, partiendo de la **definición vigente** de la función (no del archivo antiguo), y revisado por quien cuida Piso. Donde el cambio es a propósito (una lectura que ahora dice otra cosa), la prueba vieja se ajusta en la misma entrega y el reporte lo dice.
4. **Base local por escritor:** `BD_LOCAL=<nombre> npm run bd:todo`.
5. **Antes de entregar:** `npm run lint`, `npm run tipos`, `npm run pruebas`, `npm run build` y, si se tocó SQL, `npm run bd:todo`.
6. **Cada archivo de pruebas SQL nuevo siembra dos unidades** y comprueba que la vecina no ve ni toca nada; termina llamando a `app.comprobar_invariantes_quirofano` (desde la tanda 1) y exige cero filas.
7. **Reglas de `CLAUDE.md` en cada tabla y función**; además, toda función que escribe exige persona declarada (modelo §0).
8. **Frontera:** ninguna tanda agrega lecturas, envíos ni formatos de intercambio con PHEDS u otro sistema del Instituto. Las hojas son PDF para copiar a mano. Nadie consulta portales institucionales.
9. **Datos:** solo ficticios, también en maquetas y capturas.
10. **Pantallas:** ninguna se construye sin su maqueta aprobada. Base, dominio puro y plantillas PDF con datos de demostración sí pueden adelantarse, **si no dependen de una pregunta abierta**.
11. **Diseño:** skill `apple-design`; contar toques contra el objetivo de la especificación antes de entregar.
12. **Next.js 16:** leer `AGENTS.md` y la guía en `node_modules/next/dist/docs/`.
13. **La siembra de demostración va al final de cada tanda**, no al principio: depende de todo el modelo de esa tanda.

### Obras vecinas: de qué versión parte cada tanda

| Rama o pendiente | Qué toca | Efecto en este plan |
|---|---|---|
| `f1-cierre-piso-3` (0221–0229) | Entrega («No se entregó»), egresos de hoy, egreso de 72 h en pantalla | La tanda 2 (entrega) y la 3 (egreso) parten de `foundation` **con esta rama integrada** |
| `f1-rendimiento-censo` (0230–0239) | Lecturas del censo | Las lecturas de Piso que este bloque re-crea (tanda 1 y 2) parten de su versión |
| `f1-cimientos-indicadores` (0240–0249) | Foto diaria de ocupación, definición única de ocupación, días estancia en la zona de la unidad | La tanda 0 coordina con ella el nombre de las funciones de fecha por servicio; no se duplican |
| 0250–0259 | Asignado por el orquestador a otra obra de Piso (no lo vi en este checkout) | Este bloque empieza en 0260 |
| Pendientes de la auditoría de cierre de Piso | Cerrar la escritura directa en `estancias` (hallazgo 1); exigir persona declarada (3); zona de las guardias (11) | No son de este bloque, pero mientras el 1 siga abierto la prueba de invariantes es la única red; conviene que estén cerrados antes de la tanda 1 |

### Maquetas: cuáles hay y cuáles faltan

| # | Maqueta | Estado |
|---|---|---|
| 1, 2 | Agenda, escritorio y teléfono | **Publicada** (`docs/maquetas/agenda-servicio.html`); pendiente de aprobar |
| 4, 5 | Cola; programar (botón y rejilla); publicar | **Publicada** (`quirofano-programar.html`); pendiente de aprobar |
| 7, 8, 9, 10, 12 | Hoja del día; tablero del día; cierre; urgencia; suspender y bandeja | **Publicada** (`quirofano-dia.html`); pendiente de aprobar. *La revisión daba por faltantes la 9, la 10 y la 12; al leer las notas «Qué probar» de la maqueta, las tres están dentro. No la recorrí pantalla por pantalla.* |
| 3 | Configuración de quirófano (salas, patrón, turnos, festivos, corrección del día) | **Falta** |
| 6 | Solicitud corta dentro del «Sí», «Programar de todos modos» y «Solicitar otra cirugía» | **Falta** |
| 11 | Cirugías sin salida en la entrega de guardia | **Falta** |
| 13 | Solicitud de consulta externa en teléfono | Falta (espera P54) |
| 14, 15 | «Mis días» y «Hoy y mañana»; cobertura de guardias con vacaciones | Faltan |
| 16 | Material: búsqueda, plantilla y pantalla del proveedor | Falta (espera los Exceles) |
| — | Deshacer (el aviso de un toque y la vista del jefe); estadística (resumen semanal con mapa de suspensiones; tablero por cirujano) | Faltan; no estaban en la lista del cuaderno |

Los enlaces de las publicadas están en `docs/decisiones/2026-12-01-urgencias-sin-cama-y-entrega.md`.

### Carpetas nuevas propuestas

| Carpeta | Contenido |
|---|---|
| `src/lib/dominio/quirofano/` | Reglas puras con sus pruebas: festivos, días hábiles, hora calculada, avisos, estados, regla del día |
| `src/lib/datos/quirofano/` y `src/lib/datos/agenda/` | Lecturas y operaciones |
| `src/app/(personal)/agenda/` | La Agenda |
| `src/app/(personal)/quirofano/` | Cola, rejilla, tablero del día, cierre, bandeja (una subcarpeta por escritor) |
| `src/app/(personal)/jefatura/quirofano/` | Configuración |
| `src/lib/pdf/plantillas/` | `hoja-del-dia*.tsx` y los impresos sencillos de cola, bandeja y lista de espera |
| `src/componentes/calendario/` | Calendario y rejilla; un solo dueño por tanda |

---

## Trabajo que puede hacerse YA

Criterio (el de la revisión, §10): no depende de **ninguna pregunta abierta**, no depende de que se apruebe ninguno de los 49 cambios, y **no quita nada que hoy funcione**. Los cambios ya están escritos en la versión 2, pero siguen sin aprobar: por eso nada pasa de «a medias» a «ya» solo porque el documento cambió.

### Sí, ya (5)

| # | Trabajo | De qué sale | Nota |
|---|---|---|---|
| 1 | **Funciones de fecha por servicio** (`hoy_del_servicio`, `fecha_del_servicio`) | Regla de zona de `CLAUDE.md` | Coordinar el nombre con `f1-cimientos-indicadores`. Migraciones desde 0260 |
| 2 | **Dominio puro con pruebas**: festivos de fábrica con Semana Santa, hora calculada con tiempo muerto, avisos de carga del turno, ampliar `ocupacion.ts` de dos turnos a los configurables | Planeación §3; decisiones del 1-dic | Sin base ni pantallas |
| 3 | **Ausencias: los demás solo ven «ausente»** (política, función `ausentes`, cobertura sin motivo, pantallas de plantilla y de guardias) | Decidido el 1-dic | Toca Piso; la revisión comprobó que no rompe cobertura ni entrega. Va sola, con regresión |
| 4 | **Aceptar nocturno y jornada acumulada en la hoja por cirugía** ya existente | Decidido el 1-dic | Cambio menor |
| 5 | **Las maquetas que faltan**: 3 (configuración), 6 (solicitud en el «Sí»), 11 (entrega) y la de deshacer | — | Las de Agenda, Cola y Día **ya están publicadas**: lo que falta ahí es que el dueño las apruebe |

### A medias (4): se puede empezar la parte que se indica

| # | Trabajo | Qué sí | Qué espera |
|---|---|---|---|
| 6 | Festivos y días sin quirófano, con días hábiles | La tabla y la carga de fábrica | Aprobar «apagar con `activo`» y la definición exacta de días hábiles (cambios 26 y 36); P3 |
| 7 | Turnos, tramos, patrón y excepciones | Turnos y tramos | Salas: **P1**. Foto del día: cuándo se cierra y cómo se corrige (cambios 7 y 37; P5); horarios del nocturno (P2) son datos editables y no frenan |
| 8 | Lectura de la Agenda base | Guardias, ausencias y festivos | La capa de salas espera el renglón 7; choques solo al jefe (cambio 33) |
| 9 | Plantilla PDF de la hoja del día con datos de demostración | El armazón por sala y turno | Columnas: **P14** y la maqueta de la hoja |

### No todavía (5)

| Trabajo de la versión 1 | Por qué no |
|---|---|
| Base de solicitud y programación | Depende de los cambios 1, 3, 5, 6, 9, 15, 17 y 24 (aún sin aprobar) y de P8, P10, P16–P20. Además **retira una función que hoy está en uso** (`fn_preparar_cirugia`) |
| Publicar | Cambios 7 y 21; P10, P11 y P13 |
| Reglas de cirugías sin salida en la base | Cambios 3 y 13; P24, P25 y P36 (sin urgencia «al entrar» no hay «en sala» que vigilar); la entrega está cambiando en `f1-cierre-piso-3` |
| Núcleo del cierre | Cambios 2, 4, 14, 39 y 43; P24, P27, P31, P32 y P33 |
| Catálogo de causas y regla del día; siembra ampliada | Cambios 6 y 38; P48, P52 y P60. La siembra depende de todo el modelo: va al final de cada tanda |

Tampoco: cualquier pantalla sin maqueta aprobada; consulta externa (P54); material con claves (Exceles); suplencias, eventos y vacaciones (P64–P70); estadística e indicadores (necesitan datos y la revisión de la sesión auditora).

---

## Tanda 0 — Configuración de quirófano y Agenda base

**Lo que el jefe prueba:** captura sus salas, turnos, días que opera y festivos; quita una sala hoy con una excepción; corrige las salas de un día pasado; abre la Agenda y ve guardias, ausencias y festivos.

**Parte de:** `foundation` con `f1-cimientos-indicadores` integrada.

**Alcance**

- Funciones de fecha por servicio; días hábiles con la definición exacta (modelo §2.6).
- `salas_quirurgicas` + `sala_servicio` (forma que sirve a P1 en cualquier sentido), `turnos_quirurgicos` (seis renglones de fábrica; migra los horarios de la configuración), `sala_patron`, `sala_excepciones`, `dias_especiales` con `activo`, **`dias_cerrados` y `salas_dia`** con su tarea diaria (al terminar el día, servicio por servicio) y su corrección con rastro.
- Llaves nuevas de `configuracion_servicio.quirofano` con lector único y validación al leer.
- Ausencias: lectura sin motivo; escritura por función.
- `agenda_rango` y `agenda_dia` con las capas base; choques con nombres solo al jefe.
- Pantallas: Jefatura › Configuración › Quirófano; Agenda (mes, semana, lista; lista por día en teléfono), con entrada propia en el menú.
- **Fuera:** cirugías en la Agenda (tanda 1); eventos, suplencias y vacaciones (tanda 5).

**Migraciones: 0260–0269**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Calendario (base)** — dueño de la guarda 12, `bd.ts`, semilla y demo | 0260–0264 | Migraciones y pruebas de ese rango |
| **B · Ausencias y lectura de Agenda (base)** | 0265–0269 | 0265 ausencias puede ir en paralelo con A; la lectura de Agenda necesita integradas las tablas de A |
| **C · Dominio** | — | `src/lib/dominio/quirofano/{festivos,dias-habiles,horario,avisos}.ts`; `src/componentes/calendario/ocupacion.ts` |
| **D · Pantalla de configuración** | — | `src/app/(personal)/jefatura/quirofano/**`, `src/lib/datos/quirofano/configuracion.ts` |
| **E · Pantalla Agenda** — dueño de `bloques.ts` y de `src/componentes/calendario/` (salvo `ocupacion.ts`) | — | `src/app/(personal)/agenda/**`, `src/lib/datos/agenda/**` |
| **F · Pantallas de Piso por ausencias** — dueño de `jefatura/plantilla/**` | — | Plantilla y guardias que hoy enseñan el motivo; `src/lib/datos/guardias.ts` |

A, B (0265) y C arrancan a la vez. D y E esperan sus maquetas y la integración de A y B. F va detrás de B.

**Toques a Piso:** política `ausentismos_leer`; `cobertura_personas` sin motivo para quien no es jefe; pantallas de plantilla y guardias.

**Pruebas obligatorias**

- Dos unidades en cada archivo; el mismo nombre de sala convive en dos **unidades**; dentro de una unidad, una sala no compartida no la ve otro servicio.
- Festivos de fábrica 2026 y 2027 contra `docs/referencias/imss-festivos-y-jornada-acumulada.md` §3a; cargar dos veces no duplica; **apagar y recargar no revive**.
- Días hábiles: mismo día = 0; exactamente 20; solicitud en sábado; operación en festivo; fin de año; ida y vuelta con `sumar_dias_habiles`.
- Patrón: jornada acumulada solo sábado y domingo; cambiar el patrón no altera días ya cerrados.
- **Foto del día:** una excepción hecha hoy entra en la foto de hoy; corrección de un día pasado dentro del plazo (anula y agrega, nada se borra) y rechazo fuera del plazo; corregir un festivo pasado cambia `dias_cerrados`; la tarea diaria es idempotente y un servicio con datos rotos no detiene a los demás.
- Quitar del patrón una sala-turno devuelve el aviso (aún sin cirugías: lista vacía).
- Un servicio con otra zona horaria obtiene su propio «hoy» y su propio cierre de día.
- Ausencias: una sesión de residente no obtiene tipo ni nota de la ausencia de otro, ni por la Agenda ni leyendo la tabla; las pruebas de guardias, entrega y rol de tratante siguen pasando.
- Toda función que escribe rechaza una sesión sin persona declarada.
- Agenda del mes: tiempo medido con la siembra y anotado en el reporte.
- Guardas 12, 17, 18 y 19 sin excepciones nuevas.

**Preguntas que la frenan (7):** P1 (salas del servicio o del hospital: no frena, la forma sirve a las dos), P2, P3, P4, P5, P6, P7. Todas tienen valor recomendado que es un dato editable; ninguna impide empezar la base.

**Maquetas:** 1 y 2 (publicada); **3 (falta)**.

---

## Tanda 1 — Solicitar y programar (piso) · para probar en staging

**Lo que el jefe prueba:** desde un «listo»: solicitud corta → elige hueco → queda Programado. «Programar de todos modos» a un condicionado. «Solicitar otra cirugía» a un operado. Lo ve en el censo, en la Agenda, en «Preparar para mañana» y en la hoja del día. Mueve una fecha futura; cambia sala o turno; reordena. Quita de la programación y el paciente vuelve a la cola. Publica mañana.

**Advertencia de alcance:** esta tanda **no se abre al servicio por sí sola**. Sin las tandas 2 y 3, una cirugía de hoy que no se hizo no tiene salida (la regla del día impide moverla o quitarla, y todavía no existe suspender). Sirve para que el jefe apruebe el flujo en staging. El paso al uso real es al integrar 2 y 3.

**Parte de:** tanda 0 integrada; `f1-rendimiento-censo` integrada (lecturas del censo).

**Alcance**

- `cirugias`: columnas de solicitud y programación, claves de idempotencia por operación, `invalidada_*`; se retiran los permisos de escritura directa.
- `cirugia_programaciones` (con la **exclusión diferible** del orden y el disparador de la **regla del día**), `programacion_cambios`, `programacion_publicaciones`; `cirugia_preparacion` ligada a la programación.
- `fn_solicitar`, **`fn_solicitar_jefe`**, **`fn_solicitar_otra`**, `fn_solicitud_completar`, `fn_programar`, `fn_mover` (solo futura), `fn_programacion_editar` (mismo día), `fn_reordenar`, `fn_desprogramar` (solo futura), `fn_deshacer_programar`, `fn_deshacer_movimiento`, `fn_anular_cirugia`, `fn_material_estado`, `fn_confirmar_propuestas`, `fn_publicar_dia` (candado de día; compara el núcleo).
- **`app.soltar_programado`** y la prueba de invariantes.
- Quién puede ser cirujano y su matrícula copiada en la programación.
- Lecturas: cola (solo piso), rejilla (patrón ∪ programaciones vivas), huecos, avisos de programar, hoja del día.
- Capa de cirugías en la Agenda; choques de sala no asignada y cirujano ausente o de baja.
- Pantallas: cola; «Programar» con huecos propuestos; rejilla (leer primero, arrastrar después); solicitud corta en el «Sí»; publicar; hoja del día; impreso sencillo de la cola.
- Bloque «Quirófano» en el selector de bloques.
- **Migración de datos de staging** (las `programada` con solo fecha regresan a la cola).
- **Fuera:** entrada y salida de sala, cierre, suspensión, cancelación, egreso, consulta externa, material con claves.

**Migraciones: 0270–0284**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Solicitud y programación (base)** — dueño de la guarda 12, `bd.ts`, semilla y demo | 0270–0277 | Migraciones y pruebas. **Lo primero que entrega: la exclusión diferible con su guion de concurrencia** |
| **B · Publicación y capa de cirugías de la Agenda (base)** | 0278–0280 | Arranca con las programaciones de A integradas |
| **E · Enganche con Piso (base y pantalla)** | 0281–0284 | Lecturas de Piso a la programación (`hoy_en_el_piso`, fila del censo), `programar_hecho`, `soltar_programado`, migración de staging y, **en la última migración del rango, el retiro de `fn_preparar_cirugia`**. Además: `src/lib/dominio/censo/programacion.ts`, el paso del «Sí» en `src/app/(personal)/_piso/**`, `src/lib/datos/censo/operaciones.ts`, `jefatura/_componentes/Programacion.tsx` |
| **C · Hoja del día e impreso de la cola (PDF)** | — | `src/lib/pdf/plantillas/hoja-del-dia*.tsx`, `cola*.tsx`, ruta en `src/app/api/pdf/...` |
| **D · Cola y «Programar» con botón** — dueño de `src/app/(personal)/quirofano/` y de `bloques.ts` | — | Raíz del bloque, `cola/`, `programar/`; `src/lib/datos/quirofano/{cola,programacion}.ts`; `src/lib/dominio/quirofano/estados.ts` |
| **F · Rejilla y arrastrar; capa de cirugías en la pantalla Agenda** | — | `src/componentes/calendario/**`, `src/app/(personal)/agenda/**` |

A y C arrancan a la vez. B tras las programaciones de A. D tras A. **E se integra en la misma integración que D**: así staging nunca se queda sin forma de poner fecha. F tras D.

**Toques a Piso:** `soltar_programado` (escribe el estado de la estancia); `programar_hecho`; `hoy_en_el_piso` y la fila del censo leen la programación; retiro de `fn_preparar_cirugia`; botón «Programar de todos modos» en la tarjeta «Programación»; migración de datos de staging.

**Pruebas obligatorias**

- Solo el jefe (o su suplente vigente) programa, mueve, edita y publica; base y residente reciben rechazo de la base.
- **Reordenar:** intercambio 1 ↔ 2; tres en rotación; dos sesiones reordenando el mismo hueco a la vez (guion de concurrencia); dos programando al mismo hueco; dos a la misma cirugía.
- **Regla del día:** mover, desprogramar o cancelar una programación de hoy se rechaza en la base; editar sala o turno de hoy conserva el renglón; adelantar una futura a hoy se permite y queda «adelantada».
- **Soltar «Programado»:** desprogramar deja la estancia en su estado derivado y renace «Programar» con su antigüedad original; con segunda cirugía de un operado, la estancia vuelve a «en evolución».
- **Condicionado:** `fn_solicitar_jefe` sobre un condicionado y sobre un listo sin «Sí»; queda `con_condicion` con sus motivos; el equipo no puede llamarla.
- **Segunda cirugía:** `fn_solicitar_otra` en un operado no cambia su estado ni su protocolo.
- **Invariantes** (los cinco lugares) después de cada operación; y tras la **migración de staging** sobre una base con cirugías `programada` de solo fecha: cero violaciones.
- Hora calculada: 08:00 y 11:15; con hora corregida a mano; espejo en TypeScript con los mismos casos.
- Avisos: cada uno se devuelve y ninguno impide (incluidos cirujano sin matrícula y paciente condicionado).
- Idempotencia: la clave del «Sí» y la de programar no se estorban.
- **Publicar:** versión 1; cambio quirúrgico marcado (también el que hace el equipo al completar la solicitud); versión 2 con la diferencia; cambiar la cama no crea versión; publicar sin cambios no crea versión; **publicar mientras otra sesión programa** en ese día.
- Deshacer programar y deshacer mover dentro de la ventana no cuentan como reprogramación; fuera de la ventana, rechazo.
- Colegiación prendida: nace «propuesta».
- Lectura de Piso: un programado para hoy sale en «cirugías de hoy»; uno desprogramado deja de verse con fecha en el censo.
- **Combinaciones con Piso:** programar a un paciente **fuera de la unidad** (cama guardada y liberada) y a uno **sin cama** en urgencias: aviso al programar, choque en la rejilla, y ninguna de las dos piezas de Piso (salida de la unidad, espera de cama) cambia por programar ni por desprogramar; un `update` directo a `estancias` que quite «programado» lo detecta la prueba de invariantes.
- Dos unidades: cirugía propia con sala, turno o cirujano ajenos falla sin dejar rastro allá.
- PDF: hoja del día agrupada por sala y turno, con nombre completo y matrícula, alergias y anticoagulante, sin enlaces ni campos de formulario; frontera en verde.
- Sesión sin persona declarada: rechazo.

**Preguntas que la frenan (16):** P8–P23. Las que cambian estructura y no solo un permiso o un valor: **P16–P18** (quién puede ser cirujano y su matrícula) y **P19** (segunda cirugía). Mientras no se contesten se construye la opción más restrictiva (todo solo el jefe; cirujano solo médico de base o jefe; nota libre para equipo especial).

**Maquetas:** 4, 5 y 7 (publicadas); **6 (falta)**.

---

## Tandas 2 y 3 — El día de quirófano, el cierre, suspender y cancelar · se construyen juntas

Se integran juntas porque el cierre pregunta «¿se realizó?» y el «no» es la suspensión; separarlas obligaba a un parche que rompe la regla del día. **Al integrarse las dos, el bloque se abre al servicio.**

**Lo que el jefe prueba:** tablero del día; «Entró a sala» y «Salió»; cierre con quién operó; urgencia fuera de programa; «En quirófano» y «Sin cierre registrado»; la entrega pregunta por las abiertas; Rx y Hb de control; suspender en 3 toques; bandeja; reprogramar sin recapturar; «ya no se va a operar»; egreso con cirugía pendiente; deshacer cada cosa.

**Parte de:** tanda 1 integrada; **`f1-cierre-piso-3` integrada** (entrega y egreso).

**Alcance de la tanda 2**

- Valor `en_sala` del estado; columnas del día y del cierre (`cirujano_id`, `realizada_el`, origen de cada hora, herida en cuatro clases y `con_implante`, sala real u «otra sala», motivo de la urgencia); `cirugia_equipo`, `cirugia_complicaciones`, `cirugia_abiertas`; pendiente «Registrar término de cirugía».
- `fn_entro_a_sala` (aviso de sala ocupada), `fn_salio_de_sala`, `fn_cerrar_cirugia` (cierre directo solo de hoy o anterior; produce la Hb de control), `fn_corregir_cierre`, **`fn_anular_cierre`**, `fn_deshacer_entrada`, `fn_deshacer_salida`, `fn_responder_cirugia_abierta`, `fn_urgencia_entro` (sin NSS; «es la misma»; otra sala), `fn_urgencia_registrar`, **`fn_cirugia_corregir_paciente`**.
- `infecciones` (tabla, registro y anulación) — **dueño: escritor G de esta tanda**; la lista de seguimiento, en la tanda 7.
- Lecturas `tablero_quirofano`, `cirugias_sin_cierre`, `quirofano_hoy`; tarea de avisos (ventanas acotadas).
- Foto de la hoja de consumo; cantidad de material en texto.
- Pantallas: tablero del día, cierre, urgencia, cirugías abiertas en la entrega, tarjetas del tablero del jefe, «En quirófano» en Hoy en el piso.

**Alcance de la tanda 3**

- `cat_causas_suspension` (con `cuenta_en_indicador` fijo) y `suspensiones`; columnas de cancelación y `espera_fuera_desde`.
- `fn_suspender` (regla de «hoy o antes»; «ya no se va a operar»; faltante guardado), `fn_suspender_turno`, `fn_corregir_suspension`, **`fn_deshacer_suspension`**, `fn_cancelar_cirugia`, **`fn_restituir_cancelada`**, `fn_causa_suspension_guardar`; `bandeja_suspendidas`.
- **Egreso con cirugía pendiente y deshacer egreso** (modelo §6.5).
- Pendientes «Reiniciar dieta…» y «Actualizar laboratorios» si se aprueban (P47, P49).
- «Suspendidas de hoy» de Piso lee de `suspensiones`.
- Pantallas: suspender, bandeja, reprogramar, deshacer; tarjeta «Suspendidas por reprogramar»; editor de causas; impreso de la bandeja.

**Migraciones: 0285–0299 (tanda 2) y 0300–0309 (tanda 3)**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Día y cierre (base)** — dueño de guarda 12, `bd.ts`, semilla y demo de las dos tandas | 0285–0290 | La **primera** migración agrega `en_sala`; nada lo escribe hasta que B integre |
| **B · Toques a Piso de la tanda 2 (base y pantalla de Piso)** | 0291–0295 | Lecturas con `en_sala`; «quién operó» en ingreso, censo, impreso y ficha; realizadas por `realizada_el`; `fn_ingresar_paciente`; `identidad_fija`; `fn_entregar_guardia` y `estado_entrega`; `fn_salida_operado`. Además `src/app/(personal)/hoy/**` («En quirófano» y cuentas). **Lo revisa quien cuida Piso** |
| **C · Urgencias (base)** | 0296–0297 | Tras A |
| **G · Infecciones (base)** | 0298–0299 | Coordina la definición con la sesión de Indicadores |
| **H · Suspensión, cancelación y deshacer (base)** | 0300–0304 | Tras A (necesita el cierre para «no se realizó») |
| **I · Toques a Piso de la tanda 3 (base)** | 0305–0309 | Egreso y deshacer egreso; suspendidas del día; pendientes nuevos; disparador que aplica el faltante |
| **D · Tablero del día y botones de entrada y salida** | — | `src/app/(personal)/quirofano/hoy/**`, `src/lib/datos/quirofano/dia.ts` |
| **E · Cierre y urgencia rápida** | — | `quirofano/cierre/**`, `quirofano/urgencia/**`, `src/lib/dominio/quirofano/cierre.ts` |
| **F · Entrega de guardia y tablero del jefe** — **dueño de `jefatura/Tablero.tsx`** | — | `src/app/(personal)/hoy/entrega/**`, `jefatura/Tablero.tsx`, `src/lib/dominio/tablero.ts`. Monta también la tarjeta «Suspendidas» que le entrega J |
| **J · Suspender, bandeja, reprogramar, deshacer y causas** | — | `quirofano/suspendidas/**`, `jefatura/quirofano/causas/**`, `src/lib/datos/quirofano/suspension.ts`; la tarjeta como componente suelto para F |

Orden: A → (B, C, G, H a la vez) → I. Pantallas D y E tras A; F tras B; J tras H. **La función que escribe `en_sala` no se integra antes que B.**

**Toques a Piso:** todos los de la tabla del modelo §13 marcados para las tandas 2 y 3 (once).

**Pruebas obligatorias**

- Casos límite del modelo §16.1: medianoche, cruza las 07:00, **electiva de las 08:00 que la entrega no pide**, pasa el tope, salida capturada después, nocturno, zona horaria.
- **`en_sala` visible en Piso** y cuentas que cuadran; dos `en_sala` en la misma sala devuelven el aviso.
- **Cirujano distinto de quien cierra:** censo, censo impreso, ficha e ingreso posquirúrgico nombran al cirujano; la suplencia sale de la cirugía.
- **Cierre sin horas:** queda el día; aparece en «Cirugías realizadas» y en el mes; cierre directo de una programación futura, rechazado.
- Cierre: no guarda sin los cuatro obligatorios; idempotente; Rx de control; Hb de control una sola vez, se elija la salida en el cierre o después en Piso; herida precargada llena clase e implante.
- Entrega: no cierra con una cirugía abierta sin respuesta; causa obligatoria en «en curso»; motivo en «sigue en quirófano»; hora en «ya terminó»; muestra el motivo de la urgencia. Las pruebas de entrega existentes (185, 186, 219 y la de `f1-cierre-piso-3`) siguen pasando.
- Urgencia: paciente fuera del censo con y sin NSS; «es la misma» no duplica; otra sala; corregir paciente; anular; desplazó a una programada (queda ligada). Ningún posquirúrgico sin cirugía.
- **Suspender:** fecha futura rechazada; hoy y ayer aceptadas; una viva por programación; suelta «Programado» y renace «Programar»; por valoración con laboratorios vencidos **no falla** y el faltante se aplica al nacer el pendiente; «ya no se va a operar» deja renglón con causa y no entra a la bandeja; todo un turno de un golpe.
- Reprogramar desde la bandeja conserva todo; la suspensión queda resuelta.
- Defunción fuera del numerador; `cuenta_en_indicador` no se puede cambiar; renombrar una causa no mueve el grupo de lo ya registrado.
- **Cada deshacer del modelo §10.4:** hacer, deshacer y comparar el estado completo contra el de antes (cirugía, programación, estancia, pendientes, bandeja, Agenda); fuera de la ventana solo el jefe; nada se borra. Anular un cierre con ingreso posquirúrgico ligado se rechaza.
- **Egreso con la cirugía en cada estado** (programada futura; programada de hoy; en cola; suspendida; en sala) **y deshacer el egreso** en cada uno.
- **Combinaciones con Piso (auditoría de cierre):**
  - *Fuera de la unidad:* programado que sale de la unidad con cama guardada y con cama liberada: choque el día de la cirugía; «Entró a sala» avisa; al regresar sin cama sigue programado.
  - *Sin cama:* entrar a sala, cerrar, anular el cierre e ingresar como posquirúrgico a un paciente en espera de cama; la espera no se corrompe.
  - *Egreso con hora anterior:* egreso con hora real anterior a una entrada a sala o a un cierre ya registrados: se rechaza o avisa; con hora posterior, lo que el egreso hace a la cirugía lleva la hora del egreso, no la de captura.
  - *Deshacer:* deshacer el egreso pasados 10 minutos con una cirugía cancelada por ese egreso; anular el ingreso posquirúrgico y luego el cierre; deshacer una suspensión con el paciente ya cambiado de cama.
  - *Reingreso:* el que esperaba fuera reingresa: hereda pendientes con su fecha original y su solicitud se liga a la estancia nueva conservando la fecha de solicitud; un ingreso anulado tras 10 minutos no deja la cirugía colgada.
  - *Pase a otro servicio:* el programado que pasa a cama de otro servicio queda como choque y su cirugía no desaparece.
- Lo que lee el ámbito `quirofano`: ninguna tabla; `quirofano_hoy` solo hoy.
- Infecciones: sitio quirúrgico sin cirugía solo si viene de otra unidad; aviso de 48 h; dos episodios de una cirugía.
- Invariantes al final de cada archivo; dos unidades en todo; sesión sin persona declarada.
- Conteo de toques del cierre normal (7 más la cifra; tope 8) y de suspender (3), medidos en la pantalla construida.

**Preguntas que las frenan:** tanda 2, **21** (P24–P44); tanda 3, **9** (P45–P53). Las que cambian estructura: P24 (horas), P31 (herida), P33 (Hb), P36 y P39 (urgencia), P48 (cancelada del día), P50 (alta sin operarse). Las demás son permisos o valores.

**Maquetas:** 8, 9, 10 y 12 (publicadas, dentro de «Día»); **11 (falta)** y **deshacer (falta)**.

---

## Tanda 4 — Consulta externa y lista de espera

**Lo que el jefe prueba:** el médico solicita desde su teléfono; cola única con etiqueta piso / externa y días de espera; ruta ambulatoria o con ingreso; el día de la cirugía, ingreso al censo precargado.

**Parte de:** tandas 2 y 3 integradas.

**Alcance: tronco común** (igual con cualquier respuesta a P54)

- Columnas de externa; `fn_incapacidad_guardar` y retiro de la escritura directa de `incapacidades`.
- Núcleo `solicitud_externa_crear` (interno); cola con las dos fuentes y con los que esperan fuera tras un alta; orden sugerido; semáforo de 20 días hábiles; baja con motivo y restitución.
- «Ingresó» (ingreso precargado, tratante = solicitante); ambulatorio sin estancia; el externo aparece en «cirugías de hoy» de Piso.
- «No se presentó» como causa, si P60 lo aprueba. Lista de espera con días e impreso.
- **Fuera:** aviso de suspensión al paciente externo (en pausa); 100 días y COCOIT (Administrativo). Preferencias de material en el teléfono: segundo plano, solo si sobra tiempo.

**Rama a (P54 = acceso personal):** `fn_solicitar_externa` y la pantalla dentro de Argus.

**Rama b (P54 = enlace público, como se dijo en planeación):** ámbito nuevo de enlace; función en `src/lib/servidor/privilegiado/` (sin identificadores libres: primero comprueba el enlace, de él sale el servicio); ruta en `src/app/(publico)/`; lista de nombres; límite de intentos; batería de aislamiento. Trabajo aparte y más delicado.

**Mientras P54 no se conteste, solo se puede hacer el tronco común.**

**Migraciones: 0310–0319**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Tronco: solicitud, cola y lista de espera (base)** — dueño de guarda 12 y `bd.ts` | 0310–0314 | Migraciones y pruebas |
| **B · Ingreso del externo y ambulatorio (base, toca Piso)** | 0315–0317 | Regresión |
| **E · Puerta de entrada según P54** | 0318–0319 | Rama a: función y permiso. Rama b: además `privilegiado/` y la ruta pública |
| **C · Solicitud en teléfono** | — | `quirofano/solicitar/**` (rama a) o `src/app/(publico)/solicitar/**` (rama b) |
| **D · Cola con externa y lista de espera** | — | `quirofano/cola/**` (lo hereda del escritor D de la tanda 1), `src/lib/dominio/quirofano/cola.ts` |

**Pruebas obligatorias**

- Paciente nuevo y existente (mismo NSS y agregado): no se duplica; la edad sale de la fecha de nacimiento.
- Orden: riesgo de trabajo → enfermedad general → sin incapacidad; el orden manual del jefe manda.
- Días hábiles de espera y semáforo cruzando un festivo; días naturales de incapacidad.
- El ambulatorio operado no crea estancia ni mueve la ocupación.
- El externo que ingresa la víspera sale en «Preparar para mañana»; conserva a su médico y no avanza el rol de tratante.
- La oportunidad de una solicitud reprogramada, suspendida o restituida cuenta desde la solicitud original.
- **Reingreso** del que se fue de alta a esperar (con la tanda 3): entra por aquí a la lista y vuelve a piso sin perder la fecha.
- Rama b: el enlace no revela nada con un token inválido; resiste fuerza bruta; un nombre de otro servicio se rechaza; desde otra unidad no hay nada.
- Dos unidades; invariantes.

**Preguntas que la frenan (10):** P54–P63. **P54 decide el tamaño de la tanda.**

**Maquetas:** **13 (falta)**; la cola completa es la maqueta 4 con externa encendida.

---

## Tanda 5 — Agenda completa (en dos mitades)

La versión 1 decía que «solo depende de la tanda 0». No es así: el aviso «médico ausente con cirugías» necesita la tanda 1, y las suplencias tocan `cobertura_personas` y la entrega, las mismas funciones que cambia la tanda 2 (escritor B). Dos escritores ahí a la vez chocan, y habría dos dueños de la guarda 12 y de `bd.ts`.

### 5a — Ausencias con suplentes, eventos y vistas por papel · puede adelantarse

**Depende de:** tanda 1 integrada. **No toca** la entrega ni la cobertura. Puede correr mientras se construyen las tandas 2 y 3, **con su propio rango de migraciones y avisando al dueño de la guarda 12 de esas tandas** (le pasa sus renglones; no edita el archivo).

- `ausentismos` (`sigue_cubriendo_guardia`, tipo «curso»), `ausencia_suplentes` (por actividad); avisos: ausencia con cirugías programadas, a una quincena, quinto periodo vacacional.
- `eventos_servicio`, `evento_omisiones` y su capa.
- Vistas «Mis días» y «Hoy y mañana».

### 5b — Suplencias de guardia y vacaciones de residentes · después de la tanda 2

**Depende de:** el escritor B de la tanda 2 integrado (entrega) y la 5a.

- `guardia_suplencias`; `cobertura_personas` la consulta antes de la rotación; el suplente cuenta para cerrar la entrega; el motivo, solo al jefe y a los implicados.
- Vacaciones de residentes, **etapa 1 (validador)** de `docs/propuestas/asignador-de-vacaciones.md`: mínimo por guardia, aviso al capturar, calendario de cobertura, `vacaciones_planeadas`, `vacaciones_bloqueos`. Etapas 2 y 3, tandas propias después.

**Migraciones: 0320–0334**

| Escritor | Mitad | Rango | Archivos |
|---|---|---|---|
| **A · Ausencias, suplentes y avisos (base)** | 5a | 0320–0323 | Migraciones y pruebas |
| **B · Eventos del servicio (base)** | 5a | 0324–0326 | Migraciones y pruebas |
| **C · Suplencias de guardia y validador (base, toca Piso)** — dueño de guarda 12 y `bd.ts` en la 5b | 5b | 0327–0334 | Regresión de guardias y entrega |
| **D · «Mis días» y «Hoy y mañana»** — dueño de `src/app/(personal)/agenda/**` | 5a | — | Vistas |
| **F · Eventos y ausencias en pantalla** — dueño de `jefatura/plantilla/**` | 5a | — | Formulario de evento como archivo nuevo dentro de la carpeta de D |
| **E · Cobertura de guardias y vacaciones** | 5b | — | `jefatura/guardias/**`, `src/lib/dominio/guardias.ts` |

**Pruebas obligatorias**

- 5a: suplente por actividad; el motivo de una ausencia sigue oculto en todas las vistas nuevas; aviso de ausencia con cirugías lista las correctas; aviso a una quincena, una sola vez; quinto periodo avisa y no impide; evento semanal con una fecha omitida; rango que cruza fin de año.
- 5b: cobertura con suplente (cuenta en la guardia ajena y no en la suya; puede cerrar la entrega de esa guardia); el motivo de la suplencia no lo lee un tercero ni por la tabla ni por la Agenda; validador con las cuentas de `asignador-de-vacaciones.md` §1.5; solo avisa; un periodo propuesto no saca a nadie del rol; aprobar con una ausencia traslapada da un mensaje claro en vez de fallar; fin de rotación baja el tamaño de la guardia; **las pruebas de entrega de la tanda 2 (cirugías abiertas) siguen pasando con un suplente en la guardia**.
- Dos unidades.

**Preguntas que la frenan (7):** P64–P70 (5a: P64–P67; 5b: P68–P70).

**Maquetas:** **14 y 15 (faltan)**.

---

## Tanda 6 — Material

**Lo que el jefe prueba:** catálogo con claves, búsqueda en lenguaje del médico, plantillas por cirugía, el proveedor palomea su lista, rojo en la Agenda si no está confirmado.

**Alcance:** catálogo de artículos y partidas, importación revisada de los Exceles, plantillas por procedimiento, `cirugia_material` (plan y consumo con cantidad, renglones fuera de catálogo), conversión del texto anterior. **El proveedor entra y palomea** (lo pidió en planeación §13; la forma —enlace único o cuenta— es P74). **Fuera:** contratos, precios y devengo (Administrativo); módulo de enfermería.

**Migraciones: 0335–0349**

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Catálogo e importación (base)** | 0335–0340 | Migraciones y pruebas |
| **B · Material por cirugía y plantillas (base)** | 0341–0344 | Migraciones y pruebas |
| **C · Proveedor** | 0345–0349 | Migraciones, pruebas, `src/lib/servidor/privilegiado/proveedor.ts` (sin identificadores libres), ruta en `src/app/(publico)/`, plantilla de correo en el worker |
| **D · Pantallas de catálogo, búsqueda y plantillas** | — | `quirofano/material/**` |

**Pruebas obligatorias:** se escriben con el catálogo real en la mano. Mínimas: clave y nombre únicos por servicio y contrato; el personal no lee precios; la pantalla del proveedor muestra solo el material de esa cirugía, sin datos clínicos, caduca y resiste fuerza bruta; desde otra unidad no se ve ni el catálogo; el texto y la cantidad de las tandas 1–3 se conservan como renglones fuera de catálogo.

**Preguntas que la frenan (4):** P71–P74, y **los Exceles de contratos** (sin ellos no arranca). Agregados sin confirmar: que el catálogo sugiera y el médico confirme; correo con Resend.

**Maquetas:** **16 (falta)**.

---

## Tanda 7 — Hoja con QR, estadística e indicadores

**Lo que el jefe prueba:** hoja por cirugía con logos (y QR si se aprueba); informes de 5 días y del mes; estadística por cirujano; **expediente del médico**; mapa de suspensiones; indicadores de quirófano; lista de seguimiento de infección.

Necesita datos de las tandas 2 a 4, de preferencia con unos meses de uso.

**Alcance**

- Hoja por cirugía con datos reales, logos y código de barras; QR de cierre según P75.
- Informes de los próximos cinco días y del mes; impreso de la Agenda de la semana.
- Estadística por cirujano y por médico solicitante; **expediente del médico** (días quirúrgicos, vacaciones y su estadística, todo junto; aceptado en planeación, Adm. §2, y sin tanda en la versión 1); resumen semanal; mapa de calor de suspensiones; reprogramaciones (adelantadas, pospuestas, cambios tardíos); cadera con entrada a sala en menos de 48 h.
- Indicadores según el modelo §14 y `docs/indicadores/especificacion-grupo-b.md`: dos fórmulas de uso de sala, cirugías por sala con salas equivalentes, oportunidad, suspensión con «N sin registrar», infección de sitio quirúrgico. **Cada uno pasa por la sesión auditora de indicadores.**
- «Mis operados en seguimiento».

**Migraciones: 0350–0364**; **0365–0369** reservado para la limpieza final (columnas en desuso de `cirugias` y de `cirugia_preparacion`).

| Escritor | Rango | Archivos |
|---|---|---|
| **A · Indicadores de quirófano (base)** | 0350–0355 | Coordina con el bloque de Indicadores |
| **B · Estadística propia y expediente del médico (base)** | 0356–0359 | Migraciones y pruebas |
| **C · QR de cierre e infección en seguimiento** | 0360–0364 | `src/lib/servidor/privilegiado/cierre-qr.ts`, ruta pública del cierre |
| **D · Hoja por cirugía e informes (PDF)** | — | `src/lib/pdf/plantillas/hoja-cirugia*.tsx`, `informe-programacion*.tsx` |
| **E · Pantallas de estadística** (skill `dataviz`) | — | `quirofano/estadistica/**` |

**Pruebas obligatorias**

- Cada indicador contra un mes sembrado calculado a mano, con numerador y denominador.
- Uso de sala: los casos del manual en los dos niveles (empieza 07:30 y sale 09:00; sale 19:55; empieza 06:00 y sale 21:00); el denominador no cambia si cambia la configuración; sí cambia con una corrección de la foto; la sala prestada un día sube poco las salas equivalentes; «otra sala» fuera.
- Suspensión: defunción y urgencias fuera; `y_se_cancelo` dentro; anuladas fuera; «N sin registrar» y mes sin cerrar.
- Oportunidad: por fecha de solicitud; exactamente 20 cumple; cada respuesta posible de P80 da su número con los mismos datos.
- Infección: dos episodios de una cirugía cuentan una vez arriba; la de otra unidad, fuera.
- QR: un solo uso efectivo, vence al cerrar, resiste fuerza bruta, no revela nada con un token inválido.
- Estadística por cirujano según P77; las horas precargadas, aparte.
- **Un año de datos** (2,500 programaciones, 365 días de fotos, 300 en lista de espera, dos unidades): tiempos de la Agenda, la rejilla, la cola, los indicadores y la tarea de avisos, anotados en el reporte.
- Dos unidades: ningún agregado suma entre servicios.

**Preguntas que la frenan (6):** P75–P80, y lo que la sesión auditora resuelva sobre las adaptaciones.

**Maquetas:** al menos dos nuevas (resumen semanal con mapa de suspensiones; tablero por cirujano).

---

## Resumen: qué frena qué

| Tanda | Preguntas | Cuántas | Maquetas | Otros |
|---|---|---|---|---|
| 0 | P1–P7 | 7 | 1, 2 (publicada); 3 (falta) | `f1-cimientos-indicadores` integrada |
| 1 | P8–P23 | 16 | 4, 5, 7 (publicadas); 6 (falta) | Aprobación de la especificación versión 2 |
| 2 | P24–P44 | 21 | 8, 9, 10 (publicadas); 11 y deshacer (faltan) | `f1-cierre-piso-3` integrada |
| 3 | P45–P53 | 9 | 12 (publicada) | Se integra con la 2 |
| 4 | P54–P63 | 10 | 13 (falta) | P54 decide el tamaño |
| 5 | P64–P70 | 7 | 14, 15 (faltan) | 5b tras el escritor B de la tanda 2 |
| 6 | P71–P74 | 4 | 16 (falta) | **Exceles de contratos** |
| 7 | P75–P80 | 6 | 2 nuevas | Meses de datos; sesión auditora de indicadores |
| | | **80** | | |

## Orden y paralelismo

```
Ya: fechas por servicio · dominio puro · ausencias sin motivo · hoja por cirugía con nocturno · maquetas 3, 6, 11 y deshacer
        │
Aprobación de la especificación v2 y de las tres maquetas publicadas
        │
Tanda 0 (base y dominio) ──► Tanda 0 (pantallas)
        │
Tanda 1 (base) ──► Tanda 1 (pantallas y enganche con Piso, juntos) ──► [solo staging]
        │                                         │
        │                                         └──► Tanda 5a (ausencias con suplente, eventos, vistas por papel)
        │
Tandas 2 y 3 (A → B, C, G, H → I; pantallas detrás) ──► [se abre al servicio]
        │                         │
        │                         └──► Tanda 5b (suplencias y vacaciones; tras el escritor B de la 2)
        │
Tanda 4 (tronco; la rama según P54) ──► Tanda 7
        └──► Tanda 6 (cuando lleguen los Exceles; no frena a nadie)
```

## Riesgos de la obra

| Riesgo | Cómo se acota |
|---|---|
| Romper Piso al tocar sus funciones (son más de quince toques) | Lista cerrada en el modelo §13; migración propia y prueba de regresión por toque; partir de la definición vigente; revisión por quien cuida Piso; prueba de invariantes al final de cada archivo |
| Abrir la tanda 1 al servicio antes de tiempo | Declarada solo para staging; el paso al uso real es la integración de las tandas 2 y 3 |
| Que staging se quede sin forma de poner fecha | El retiro de `fn_preparar_cirugia` se integra junto con la pantalla que la sustituye |
| Un estado que alguna pantalla no entiende | `en_sala`: primero el valor, luego Piso, al final quien lo escribe |
| Dos escritores sobre el mismo archivo | Tabla de dueños (regla 1); la 5b después de la 2; la 3 no edita el tablero en paralelo |
| Construir sobre una función que otra rama está cambiando | Tabla de obras vecinas; cada tanda dice de qué parte |
| Que la exclusión diferible del orden no se comporte como se espera | Es lo primero que entrega la tanda 1, con su guion de concurrencia y plan B escrito |
| Construir pantallas antes de la maqueta | Regla 10 |
| Que el cierre crezca de más | «Quién operó» y el día van precargados; contar toques en la maqueta y en la pantalla |
| Lecturas lentas | Medir con un año sembrado, no con un mes |
| Que lo adelantado choque con la respuesta | Solo se adelanta lo de «ya»; lo demás usa la opción más restrictiva o un valor de configuración |
| Material sin insumos | Texto con estado y cantidad desde la tanda 1; el catálogo llega sin rehacer |
| Que una decisión del dueño se dé por tomada | Las etiquetas de origen se corrigieron; P1 y P54 quedan abiertas a la vista en modelo y plan |

## Lo que no comprobé

- No ejecuté nada: rangos y reparto salen de leer el repositorio en `foundation` (migraciones hasta la 0220; pruebas SQL hasta la 219).
- Ramas vecinas: vi `f1-cierre-piso-3` (0221–0222 hoy) y `f1-cimientos-indicadores` (0240–0242 hoy) por su lista de migraciones, sin abrirlas. Del rango 0250–0259 no encontré nada en este checkout; se respeta la indicación de empezar en 0260.
- Las tres maquetas las leí por sus puntos «Por decidir» y sus notas, no pantalla por pantalla; que la maqueta «Día» cubra del todo las maquetas 9, 10 y 12 del cuaderno hay que confirmarlo al revisarla.
- Las rutas de pantallas existentes las tomé del árbol de `src/` y de lo que cita la revisión; no abrí cada archivo.
- De `scripts/verificar-migraciones.mjs` conozco lo que dice la versión 1 de este plan; no lo releí ni lo ejecuté.
- Los tamaños relativos de las tandas no son un presupuesto.
