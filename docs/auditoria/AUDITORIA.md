# Auditoría técnica — Plataforma de Gestión del Servicio de Ortopedia (Ticul)

**Fecha:** 28-nov-2026 · **Audita:** orquestador maestro · **Estado:** en espera de autorización de Ángel. No se ha escrito código de producción ni lanzado agentes.

**Documentos auditados:** Plan maestro (27-nov-2026) y Plan de construcción multiagéntico (27-nov-2026).

**Cómo leer esto.** Cada hallazgo tiene un ID (`H-xx`), una resolución propuesta y una marca:
`[YO]` = lo decido yo y lo construyo así salvo que digas lo contrario · `[SENSIBLE → E-xx]` = necesita tu respuesta; la pregunta concreta está en la sección final **Escalar al humano**.

| # | Entregable | Dónde |
|---|---|---|
| 1 | Vacíos y contradicciones | este documento, §1 |
| 2 | Modelo de datos completo | [`MODELO-DE-DATOS.md`](./MODELO-DE-DATOS.md) |
| 3 | Validación de equipos y fases | este documento, §3 |
| 4 | Backlog ejecutable por bloque | [`BACKLOG.md`](./BACKLOG.md) |
| 5 | Riesgos técnicos y de seguridad | este documento, §5 |
| 6 | Plan de arranque | este documento, §6 |
| 7 | Mi rol como orquestador | este documento, §7 |
| — | Escalar al humano | este documento, final |

---

## 0. Veredicto en una página

El alcance es coherente y los principios rectores son correctos. El plan **no está listo para repartirse tal cual** por seis razones de fondo; todas tienen arreglo antes de la Fase 0:

1. **El modelo "paciente" está mal cortado.** El plan trata al paciente como "fila del censo". En realidad hay tres cosas distintas: la *persona* (afiliación), el *internamiento* (cada ingreso) y la *cirugía* (que puede existir sin internamiento: consulta externa). Sin separar persona de internamiento no funcionan los reingresos, la cola de externa ni la línea de tiempo. (H-01)
2. **La cirugía está repartida en tres tablas de dos equipos** (`cirugias_realizadas` en A, `programacion` y `cola_espera` en B, `cirugias` "frontera"). Es una sola entidad con ciclo de vida, y una cirugía puede programarse varias veces. (H-02, H-03)
3. **El catálogo de osteosíntesis (B) y los contratos (C) son el mismo dato** partido entre dos equipos. (H-04)
4. **El paralelismo prometido se rompe** por dependencias que el plan no ve: la lista de nombres (identidad) necesita `medicos` desde la Fase 1 pero es del Equipo C (Fase 2); el semáforo del censo (A) depende de material/turno/cirujano (B); el cierre de cirugía está duplicado entre A y B. (§3)
5. **El semáforo "listo para programar" mezcla dos momentos**: lo que hace al paciente *operable* y lo que hace que la cirugía *esté lista el día*. Con la definición actual ningún paciente puede estar verde antes de programarse, porque el checklist exige turno y cirujano. (H-06)
6. **"Enlace secreto por servicio" necesita una implementación concreta** para no ser una puerta abierta al censo: el enlace se canjea por una sesión de dispositivo revocable; RLS se apoya en esa sesión. Respeta la Parte XI y no agrega fricción. (§5.2)

Además hay tres temas no técnicos que debes resolver tú antes de usar datos reales (no bloquean la construcción con datos de prueba): hospedaje de datos de salud en cuentas personales, titularidad/licencia del software, y uso de logos e identidad institucional. (E-01, E-02, E-16)

**Frontera PHEDS:** no encontré nada en el plan que la cruce. Tres puntos la rozan y quedan acotados en H-30.

---

## 1. Auditoría de vacíos y contradicciones

### 1.1 Modelo y dominio

**H-01 · Persona ≠ internamiento.** `[YO]`
El plan define `pacientes` con cama, días de estancia y estado. Un reingreso sería "el mismo paciente otra vez", y un paciente de consulta externa en cola quirúrgica no tiene cama.
→ `pacientes` (persona: afiliación, nombre, alergias, tipo de sangre) + `estancias` (cada internamiento: cama, ingreso, diagnóstico, estado, egreso). El censo es "estancias activas". Reingreso = estancia nueva de la misma persona.

**H-02 · Una sola tabla `cirugias` con ciclo de vida.** `[YO]`
→ `cirugias` con estados `en_cola → programada → realizada | suspendida | cancelada`. La "cola de espera" es una vista (cirugías `en_cola` o `suspendida`), no una tabla. `cirugias_realizadas`, `programacion` y `cola_espera` desaparecen como tablas.

**H-03 · Una cirugía se programa N veces.** `[YO]`
Suspender y reprogramar "sin volver a llenar todo" implica que la misma cirugía tiene varias fechas a lo largo del tiempo. Sin historial no se puede calcular "realizadas vs programadas" ni el mapa de calor.
→ tabla hija `cirugia_programaciones` (una fila por cada vez que se le dio fecha, con su desenlace) y `suspensiones` ligada a la programación concreta.

**H-04 · Catálogo y contrato son lo mismo.** `[YO]`
El catálogo "se precarga de los contratos" y trae clave, precio y proveedor: es la partida del contrato. Tenerlo en B y los contratos en C garantiza el choque de esquema.
→ dominio único **Material**, del Equipo B: `articulos_material` (nombre canónico en lenguaje del médico) ↔ `contrato_partidas` (clave, precio, proveedor, año). El Equipo C solo lee para el tablero de devengo.

**H-05 · Diagnóstico y procedimiento en texto libre matan la estadística.** `[SENSIBLE → E-08]`
El reloj de cadera, los días esperados por diagnóstico, el control de Hb "en fémur/cadera/pelvis", los procedimientos mensuales y casi todos los indicadores necesitan saber *qué* diagnóstico y *qué* cirugía de forma estructurada. El plan no lo dice en ningún lado.
→ diagnóstico = código CIE-10 elegido por autocompletar tolerante ("fx cadera" → S72.0) + texto libre opcional; procedimiento = catálogo propio del servicio con región anatómica y complejidad (con CIE-9-MC opcional). Un campo de búsqueda, un toque: no agrega pasos y además le deja al residente el código listo para copiar en PHEDS.

**H-06 · El semáforo mezcla "operable" con "cirugía lista".** `[SENSIBLE → E-06]`
Turno autorizado, cirujano, material confirmado, ayuno, anticoagulación y profilaxis solo existen *después* de programar o el mismo día.
→ dos semáforos calculados:
- **Operable** (en el censo, decide si entra a la cola): valoración prequirúrgica si aplica, labs en rango, no grave.
- **Cirugía lista** (en el calendario, por cirugía programada): material confirmado, turno, cirujano, y el día: ayuno, anticoagulación suspendida, profilaxis.

**H-07 · "Capturar hechos" choca con "el residente marca el estado".** `[YO]`
§2.2 dice que los estados se deducen; §4.2 dice que el residente los marca.
→ se deducen los que salen de hechos (`recién ingresado`, `listo para programar`, `programado`, `en evolución`); se marcan a mano solo los dos que son juicio clínico: `listo para alta` y `listo para alta demorado` (con causa). Todo cambio de estado queda en historial con fecha, que es de donde salen los días-cama perdidos.

**H-08 · ¿Qué se captura de los laboratorios?** `[SENSIBLE → E-07]`
El principio dice "marcar que llegaron los labs", pero el semáforo exige comparar Hb, TP/INR, TTPa y plaquetas contra umbrales. Cuatro números por paciente es fricción real.
→ propuesta: Hb siempre numérica (ya es columna del censo) + un toque "coagulación y plaquetas normales"; los valores exactos son opcionales y solo se piden si no son normales.

**H-09 · TP "≤ 12 s (o INR ≤ 1.5)".** `[YO]`
Lo implemento literal como "o": pasa si cualquiera de los dos capturados está en rango. No reabro el umbral (Parte XI, editable).

**H-10 · Faltan los tipos de egreso.** `[SENSIBLE → E-09]`
Solo existe "dar de alta". Faltan defunción, traslado a otra unidad y alta voluntaria; sin ellos los indicadores de flujo y calidad salen mal.

**H-11 · "Deshacer alta" sin límite.** `[YO]`
→ cualquiera puede deshacer hasta el siguiente corte de 07:00; después solo el jefe, y queda como corrección anotada (el snapshot ya emitido no cambia).

**H-12 · Clave natural frágil.** `[YO]`
(a) El NSS se comparte entre titular y beneficiarios; lo que distingue es el agregado. (b) En urgencias llegan no derechohabientes o pacientes sin cartilla. (c) Un dígito mal tecleado crea un duplicado y rompe la detección de reingresos.
→ llave técnica `uuid`; unicidad por `(unidad, nss, agregado)`; validación del dígito verificador del NSS al capturar; alta provisional "sin afiliación" que se completa después; herramienta del jefe para fusionar duplicados.

**H-13 · Edad.** `[YO]` Se captura la edad en años al ingreso (mínima fricción); si hay CURP, edad y sexo se derivan de él.

**H-14 · Días de estancia: definición.** `[SENSIBLE → E-20]`
→ default: días naturales en hora de Mérida (fecha de hoy − fecha de ingreso). Se ajusta al manual de indicadores cuando llegue.

**H-15 · Reloj de cadera: ¿desde cuándo corre y qué diagnósticos cuentan?** `[SENSIBLE → E-15]`
→ default: desde la hora de ingreso registrada (editable a "hora de llegada a urgencias"); aplica a S72.0, S72.1 y S72.2. Implementado como "meta de tiempo" genérica configurable.

**H-16 · Contador de incapacidad: ¿cuándo se detiene?** `[SENSIBLE → E-18]`
La plataforma solo conoce la fecha de inicio que tecleó el médico; no sabe si la incapacidad terminó.
→ default: cuenta y alerta mientras el paciente espera cirugía; al operarse deja de alertar.

**H-17 · Contratos IMSS: ¿por cantidad o por monto?** `[SENSIBLE → E-21]`
El plan asume "cantidad contratada por año". Los contratos abiertos suelen fijar monto mínimo y máximo. El modelo soporta ambos; necesito saber cuál trae tu Excel para el % de devengo.

### 1.2 Fricción (el axioma)

**H-18 · El formulario de cierre de cirugía acumuló demasiados campos.** `[YO, con E-13]`
Sumando §4.9, §5.5, §5.3, §6.4, §4.14 y §5.12 el cierre pide: se operó, sangrado, estado del paciente, cirugía realizada, quién operó, material, foto de hoja de consumo, complicaciones, hora de entrada y salida, ambulatorio o piso, y causa de suspensión. Eso viola el axioma.
→ funnel de máximo 5 toques en el caso normal: ¿Se operó? → ¿Fue la planeada? → ¿Material como se planeó? → Sangrado (3 botones) → ¿Alguna complicación? → listo. Cirujano, material y procedimiento vienen precargados. Foto y horas son opcionales y no bloquean el cierre. Criterio de aceptación medible: caso normal ≤ 5 toques y ≤ 20 segundos.

**H-19 · Seguimiento diario de interconsultas.** `[YO]`
Preguntar "¿vino?" cada día por cada interconsulta es fricción si bloquea.
→ aparece en la burbujita, un toque; si nadie contesta ese día, cuenta como "sin respuesta" y el contador sigue. Nunca bloquea.

**H-20 · Checklist del día (ayuno, anticoagulación, profilaxis).** `[SENSIBLE → E-06]`
Nadie lo va a palomear si es obligatorio. → tres palomitas opcionales en la tarjeta de la cirugía del día; no bloquean nada.

**H-21 · Vistas guardadas sin login.** `[YO]`
→ las del servicio las define el jefe (compartidas); las personales viven en el dispositivo.

**H-22 · `preferencias_dispositivo` como tabla contradice "guardadas en su dispositivo".** `[YO]` → almacenamiento local del navegador; se elimina la tabla.

### 1.3 Supuestos ocultos de infraestructura

**H-23 · "Reciclar de Spinus".** `[SENSIBLE → E-17]`
El código de Spinus no está en este repo ni tengo acceso a él. O me das acceso de lectura, o se reconstruye (costo moderado; el motor de PDF y el calendario son los dos componentes afectados).

**H-24 · FullCalendar: la vista por quirófano es de paga.** `[YO, con E-02]`
Las vistas de recursos (una columna por quirófano) son FullCalendar Premium: licencia comercial anual, o licencia GPLv3 que obligaría a publicar todo el proyecto como GPL.
→ FullCalendar estándar (MIT) para mes/semana/agenda, y una rejilla propia "día × quirófano × turno" para la ocupación. El modelo de Ángel (2–3 cirugías por turno) es una rejilla, no una línea de tiempo; no se pierde nada.

**H-25 · Tareas programadas.** `[YO]`
El plan dice "cron" sin decir dónde. Vercel Cron depende del plan y corre en UTC.
→ `pg_cron` dentro de Supabase para todo lo que es solo base de datos (snapshot 07:00 = 13:00 UTC fijo, porque Mérida no cambia de horario; alertas; contadores). El proceso de Railway deja de ser solo "bot" y pasa a ser el **worker**: envía Telegram y correo, y hace la exportación diaria de respaldo.

**H-26 · El relay "el bot lee cada rato" está subespecificado.** `[YO]`
→ patrón outbox completo: estados, reintentos con espera creciente, clave de idempotencia (no mandar dos veces el mismo aviso), toma de mensajes con bloqueo para que dos procesos no envíen el mismo.

**H-27 · Recuperación a un punto en el tiempo cuesta aparte.** `[SENSIBLE → E-14]`
La Parte XI la da por incluida en Supabase Pro. Pro incluye respaldos diarios; la recuperación a punto en el tiempo es un complemento con costo mensual adicional considerable. Verifica el precio vigente en tu panel de Supabase.
→ alternativa sin costo extra: respaldo diario incluido + volcado nocturno propio a Storage hecho por el worker.

**H-28 · Resend exige un dominio propio verificado**, y Vercel conviene con dominio propio. `[SENSIBLE → E-05]` No está en la lista de insumos.

**H-29 · Gemini y datos personales.** `[SENSIBLE → E-05]`
La foto de la cartilla (nombre + afiliación) sale hacia Google. El nivel gratuito de la API permite usar los datos para mejorar sus productos; el de paga no. → usar clave de paga y no guardar la foto más allá de lo necesario (default: se borra a los 30 días; la evidencia es el dato corregido por el residente).
Nota técnica: Gemini no "lee coordenadas"; el layout fijo se aprovecha describiéndolo en la instrucción y pidiendo salida estructurada. El acierto será alto pero la regla de oro (el residente confirma) se mantiene.

**H-30 · Puntos que rozan la frontera PHEDS.** `[YO]` Ninguno la cruza; quedan acotados así:
- *Hoja de programación diaria:* PDF para transcribir a mano. No se genera ningún formato importable, ni macros, ni extensión de navegador, ni "copiar al portapapeles campo por campo" pensado para pegar en PHEDS.
- *"IA tipo Claude en Chrome inspeccionando el expediente" (§6.1):* el plan ya lo deja fuera; lo marco porque automatizar la navegación de un sistema institucional es exactamente lo prohibido. No se construye ni se documenta como función.
- *Bot y worker:* solo hablan con la base propia, Telegram y Resend. Lo dejo como regla verificable en CI (lista blanca de dominios salientes).

**H-31 · Subida de fotos.** `[YO]` Las funciones de Vercel limitan el tamaño de la petición; las fotos se comprimen en el celular y suben directo a Storage con URL firmada.

**H-32 · Entorno de pruebas de base de datos.** `[YO]`
En mi contenedor el demonio de Docker no está corriendo (lo comprobé), así que `supabase start` no está garantizado. Hay PostgreSQL 16 instalado.
→ las migraciones y pruebas de RLS corren contra Postgres local con un sustituto mínimo del esquema `auth`; en CI de GitHub sí corre Supabase completo. Lo valido en el primer paso del arranque; si falla, uso un proyecto Supabase de desarrollo.

**H-33 · Next.js 16.** `[YO]` `middleware.ts` pasó a llamarse `proxy.ts`; los PDF se generan en runtime Node (no Edge). Va escrito en las instrucciones a los escritores.

### 1.4 Contradicciones entre alcance y construcción

**H-34 · Cierre de cirugía duplicado.** El Equipo A tiene "registro de cirugía realizada" y el B tiene "formulario de cierre por QR". `[YO]` → un solo módulo, del Equipo B. El censo (A) solo muestra el resultado.

**H-35 · `medicos` es del Equipo C (Fase 2) pero se necesita en Fase 1** para la lista de nombres, y además debe incluir residentes. `[YO]` → tabla `personal` (jefe, médicos de base, residentes) en el Cimiento, con una pantalla mínima de alta. C la extiende después (vacaciones, días quirúrgicos).

**H-36 · `avisos` (C) y `avisos_salientes` (Cimiento) se pisan.** `[YO]` → `notificaciones` (lo que se ve dentro de la app) y `mensajes_salientes` (lo que sale por Telegram/correo), ambas del Cimiento. C es dueño de las *reglas* que las generan.

**H-37 · `cambios_log` es del Equipo A pero lo necesitan todos.** `[YO]` → auditoría genérica por disparadores, en el Cimiento.

**H-38 · Reportes (C) e indicadores (D) se traslapan** (reportes configurables, exportación oficial, versiones). `[YO]` → todo el motor de reportes y versiones pasa a D. C no construye reportes.

**H-39 · `incapacidades` es de C pero la captura el formulario de B.** `[YO]` → tabla en el núcleo; B escribe por una función acordada; C es dueño de alertas y COCOIT.

**H-40 · Enfermería no es uno de los tres perfiles de la Parte XI.** `[YO]`
→ no se agrega un cuarto perfil de usuario. El módulo se construye como "dispositivo de quirófano" (un enlace de ámbito propio para la computadora de la sala), al final del bloque, sin afectar lo demás.

**H-41 · Sistema de turnos "al final del bloque".** `[YO]`
Es independiente de casi todo y es lo que más vas a usar. Dejarlo al final retrasa su validación. → se adelanta a la Fase 1, en paralelo con el censo.

**H-42 · Sub-orquestadores.** El plan pide 4 sub-orquestadores Fable. Ver §7: propongo estructura plana (yo + escritores), con razón técnica.

### 1.5 Vacíos de producto

**H-43 · Autoconsulta vs "falsas promesas".** `[SENSIBLE → E-10]`
§5.13 descarta avisar al paciente tras una suspensión porque genera falsas promesas, pero §6.6a le enseña su "fecha probable de cirugía", que puede moverse. Es la misma promesa por otra puerta.

**H-44 · Turnos: falta "no se presentó".** `[YO]` → el cierre automático suave lo marca como "sin registrar"; se agrega el desenlace "no se presentó" de un toque.

**H-45 · Tele pública: "número o nombre".** `[YO]` → solo número de turno por default (mostrar nombres en una sala de espera es exposición innecesaria); el jefe puede activar "número + nombre de pila" desde configuración.

**H-46 · Estadística de conflictos por médico.** `[SENSIBLE → E-12]` Es un registro nominal sobre trabajadores. Recomiendo que solo la vea el jefe y que no aparezca en la vista ejecutiva ni en "highlights" sin tu decisión explícita.

**H-47 · Aviso al paciente por Telegram.** `[SENSIBLE → E-11]` Un bot no institucional que escribe "su cirugía es el día X" puede confundirse con comunicación oficial del IMSS. Necesita texto de identificación y consentimiento del paciente al vincularse.

**H-48 · "Turno quirúrgico autorizado".** `[YO]` Nadie más que el jefe programa, así que "autorizado" = tiene quirófano y turno asignados. No hay paso de autorización aparte.

**H-49 · Ausencia del jefe.** `[YO]` La Parte XI fija un solo admin en la interfaz. El modelo de datos permite más de un admin por servicio para que no haya que migrar cuando haga falta un suplente; no se expone en la interfaz por ahora. (Pregunta menor en E-22.)

**H-50 · "Registro de quién vio qué".** `[YO]` Registrar cada lectura del censo sería ruido inútil. → se registra la apertura de objetos sensibles: detalle de un conflicto, carpeta legal, línea de tiempo de un paciente, exportaciones y reimpresiones de snapshots.

**H-51 · Los planes en el repo.** `[SENSIBLE → E-03]`
El Plan maestro contiene tu estrategia personal (Parte I). Este repo es el que piensas entregar al IMSS. **No lo subí al repo.** Recomiendo guardar en el repo solo una versión de alcance sin la Parte I.

---

## 2. Modelo de datos completo

Ver [`MODELO-DE-DATOS.md`](./MODELO-DE-DATOS.md). Resumen de dónde el plan subestima el dato:

| Subestimación | Consecuencia si no se corrige |
|---|---|
| Persona vs internamiento (H-01) | Reingresos, cola de externa y línea de tiempo imposibles |
| Cirugía con múltiples programaciones (H-03) | Tasa de suspensión y mapa de calor incorrectos |
| Catálogo = partidas de contrato (H-04) | Devengo descuadrado, doble captura |
| Diagnóstico/procedimiento estructurado (H-05) | Reloj de cadera, Hb posquirúrgica e indicadores no calculables |
| Historial de estados con fechas (H-07) | "Días-cama perdidos por causa no médica" no existe |
| Configuración versionada | No se puede explicar por qué un paciente estaba en rojo hace 6 meses si el umbral cambió |
| Identidad declarativa + sesión de dispositivo | La mitigación que exige la Parte XI §11.1 no tiene dónde guardarse |

---

## 3. Validación del plan de equipos y fases

### 3.1 Qué está bien

- Cimiento serial y bloqueante: correcto.
- Dueño único por tabla y migraciones solo por el maestro: correcto y lo voy a hacer cumplir con un `CODEOWNERS` y una regla de CI (un PR de bloque que toque `supabase/migrations/` fuera de su prefijo falla).
- Indicadores al final, solo lectura: correcto.
- PR pequeños por sub-módulo: correcto.

### 3.2 Dependencias ocultas que rompen el paralelismo

| # | Dependencia | Efecto | Corrección |
|---|---|---|---|
| D1 | Identidad por lista de nombres necesita `personal` | A no puede arrancar sin tabla de C | `personal` al Cimiento (H-35) |
| D2 | Semáforo de A lee material/turno/cirujano de B | A no puede "terminar" antes que B | Semáforo dividido (H-06): A solo calcula "operable" |
| D3 | "¿Fue la cirugía planeada?" (A) necesita el plan (B) | A depende de B | Cierre de cirugía pasa a B (H-34) |
| D4 | Control de Hb posquirúrgico (A) se dispara con el cierre (B) | Acoplamiento A↔B | Disparador en BD sobre `cirugias`, definido en el Cimiento; A y B no se llaman entre sí |
| D5 | Devengo (C) = consumo capturado en el cierre (B) × precios del catálogo (B) | C no puede hacer devengo en paralelo con B | Devengo va al final de la Fase 2, después del cierre de B |
| D6 | Cruce de vacaciones (C) dentro del calendario (B) | B necesita `ausentismos` | Plantilla y ausentismos se adelantan a Fase 1 |
| D7 | Incapacidad se captura en B y se explota en C | Tabla compartida | Al núcleo (H-39) |
| D8 | Motor de PDF, auditoría, notificaciones, sesión de dispositivo | Los usan todos | Al Cimiento |
| D9 | Reglas de alertas (C) leen de A y B | C necesita vistas estables | A y B publican vistas `v_*` como contrato |
| D10 | Turnos/autoconsulta leen la fecha de cirugía (B) | Autoconsulta depende de B | Turnos se construye en Fase 1 con la autoconsulta "apagada"; se conecta en Fase 2 |

### 3.3 Secuencia corregida

```
FASE 0 — Cimiento (serial; 3 escritores en paralelo interno tras el andamiaje)
   núcleo de datos · sesión de dispositivo + RLS · auditoría · outbox + worker
   sistema de diseño · motor PDF · configuración/umbrales · seed · CI
        │
        ▼
FASE 1 — en paralelo
   Equipo A  Censo clínico (3 escritores)
   Equipo C1 Jefatura independiente: plantilla + ausentismos · turnos + conflictos (2 escritores)
        │   (se congela: estancias, v_censo, v_operables, personal, ausentismos)
        ▼
FASE 2 — en paralelo
   Equipo B  Quirúrgico + Material (3 escritores)
   Equipo C2 Incapacidades + COCOIT · motor de alertas · [al final] devengo y enfermería (2 escritores)
        │
        ▼
FASE 3 — Equipo D  Indicadores + reportes + tablero (2 escritores)
        │
        ▼
FASE 4 — Integración: E2E, endurecimiento de seguridad, respaldo, entrega de jefatura
```

Cambios respecto al plan original: C se parte en C1 y C2; turnos se adelanta; cierre de cirugía y Material quedan completos en B; reportes pasan a D.

### 3.4 Contratos entre equipos

Regla general: **entre equipos solo se leen vistas `v_*` y solo se escribe por funciones `fn_*`.** Nadie hace `insert/update` directo sobre una tabla ajena. Los tipos TypeScript generados del esquema son la única fuente de tipos.

| Expone | Contrato | Lo consume |
|---|---|---|
| Cimiento | `app.servicio_id()`, `app.ambito()`, `app.es_jefe()`, `app.personal_declarado()` · `fn_notificar(...)` · `fn_encolar_mensaje(...)` · `<DocumentoPDF>` con membrete · `obtenerConfiguracion()` con esquema Zod · componentes `Semaforo`, `Tabla`, `Burbuja`, `Embudo` | todos |
| A | `v_censo` (una fila por estancia activa con estado, semáforo "operable", pendientes abiertos, días) · `v_operables` (candidatos a cola) · `v_linea_tiempo_paciente` · `fn_ingresar_paciente(...)` · `fn_egresar(...)` | B, C, D |
| B | `v_cola_quirurgica` · `v_programacion_dia` · `v_cirugias_hechos` (una fila por programación con desenlace) · `v_consumo_material` · `fn_solicitar_cirugia(...)` (la usa A para mandar a cola y el formulario de externa) · `fn_cerrar_cirugia(...)` | A, C, D |
| C | `v_disponibilidad_personal(fecha)` (quién está ausente) · `v_incapacidades_dias` · `v_turnos_estadistica` · `v_conflictos_por_medico` (solo jefe) | B, D |
| D | no expone nada; solo lee `v_*` | — |

Cada vista de contrato lleva una prueba que fija sus columnas; cambiarla exige PR del maestro.

---

## 4. Backlog ejecutable por bloque

Ver [`BACKLOG.md`](./BACKLOG.md). Cada tarea trae qué construye, rutas/archivos, dependencias y criterio de "hecho"; está redactada para convertirse en un issue y en la instrucción de un escritor.

---

## 5. Riesgos técnicos y de seguridad

### 5.1 Multiusuario concurrente sobre el censo (sin offline)

| Riesgo | Mitigación |
|---|---|
| Dos residentes editan al mismo paciente y el último borra al primero | Se guarda **campo por campo**, no la fila completa. Cada fila tiene `version`; la actualización lleva la versión leída y, si cambió, se rechaza y la interfaz recarga y muestra qué cambió. |
| Pendientes y laboratorios pisados | Son filas propias (una por pendiente, una por laboratorio), no campos de la estancia: dos personas resolviendo pendientes distintos nunca chocan. |
| Pantalla vieja durante el pase de visita | Supabase Realtime: el censo se refresca solo cuando otro guarda. |
| Doble toque / red lenta del hospital crea dos ingresos | Clave de idempotencia por envío de formulario; índice único "una estancia activa por paciente". |
| Dos turnos con el mismo número; dos cirugías en el mismo hueco | Numeración y asignación dentro de funciones con bloqueo en BD. |
| Se cae la red a media captura | Sin offline (decidido), pero el formulario conserva lo tecleado en el dispositivo y reintenta al volver la señal. No hay sincronización de fondo ni cola local: no reintroduce el problema de Spinus. |
| El snapshot de las 07:00 corre mientras alguien edita | Se toma en una sola transacción con lectura consistente; lo editado a las 07:00:01 pertenece al día siguiente. |

### 5.2 Acceso sin login (enlaces y QR) — cómo se asegura sin fricción

La Parte XI decide: enlace secreto por servicio, nombre de lista, sin contraseña. Lo implemento así, sin agregar ningún paso al médico:

1. **El enlace no es la llave; es el boleto para obtener la llave.** Al abrir `/e/<token>` por primera vez, el servidor valida el token, crea una **sesión anónima de Supabase** para ese dispositivo, la registra en `sesiones_dispositivo` (servicio, ámbito, navegador, IP, hora) y redirige a una URL limpia. El token no se queda en la barra de direcciones ni en el historial de navegación posterior.
2. **RLS se apoya en esa sesión.** Toda política consulta "¿esta sesión está vigente y a qué servicio pertenece?". Quien tenga la clave pública de Supabase pero no una sesión canjeada no ve nada. Ninguna tabla tiene acceso anónimo abierto.
3. **Revocación en dos niveles.** El jefe ve la lista de dispositivos con sesión y puede revocar uno (celular perdido, residente que rotó) o regenerar el enlace (revoca todos). Efecto inmediato, porque la política consulta la tabla en cada petición.
4. **El nombre elegido se guarda en la sesión**, no solo en el navegador: cada cambio registra sesión + nombre declarado + hora + navegador. Es exactamente la mitigación de §11.1.
5. **Ámbitos separados**, cada uno con su enlace: `personal` (residentes y médicos), `quirofano` (computadora de sala), `kiosko` (tablet de turnos), `pantalla` (tele). La tele solo puede leer números de turno; la tablet solo puede crear turnos.
6. **QR de cirugía y enlace de proveedor:** token de un solo recurso, guardado como hash, que solo permite una operación sobre una cirugía. El de cirugía muere al cerrar; el de proveedor al responder o a los 7 días.
7. **Pacientes (afiliación + CURP):** nunca tocan tablas; solo dos funciones que devuelven lo mínimo. Con límite de intentos por dispositivo e IP, y respuesta idéntica para "no existe" y "datos incorrectos", para que no sirva para adivinar afiliaciones.

**Riesgo residual que debes conocer (no reabre la decisión):** quien reciba el enlace reenviado por WhatsApp entra al censo hasta que lo revoques. Mitigaciones incluidas: lista de dispositivos, aviso al jefe cuando se canjea desde un dispositivo nuevo, y opción (apagada por default) de que las sesiones caduquen a los N días sin uso.

**Cuenta del jefe:** es la única con poder total. Recomiendo segundo factor (E-19).

**Clave de servicio de Supabase:** salta todo RLS. Regla: solo se usa en un módulo (`lib/servidor/privilegiado/`) para canje de tokens, tareas programadas y el worker; cualquier otro uso hace fallar el CI.

### 5.3 Datos sensibles y RLS

- RLS activado en **todas** las tablas, con política por defecto "negar". Una prueba automática recorre el catálogo de Postgres y falla si existe una tabla sin RLS o sin políticas.
- Pruebas de RLS por rol: para cada tabla, se intenta leer y escribir como sesión de otro servicio, como paciente, como pantalla y sin sesión; todas deben fallar.
- Aislamiento por `unidad_id` + `servicio_id` en cada política (multi-unidad real, no decorativo).
- Storage: buckets privados, acceso solo por URL firmada de corta vida.
- Nada de datos de pacientes en URLs ni en registros del servidor: las rutas usan identificadores opacos; los registros no guardan cuerpos de petición.
- Telegram: solo fechas y estados, nunca diagnóstico (ya decidido en §11.5); el worker valida la plantilla antes de enviar.
- Terceros que reciben datos personales: Supabase, Vercel, Google (Gemini), Resend, Telegram, Railway. Esto alimenta E-01.

**Riesgo grave no técnico (E-01):** datos de salud de derechohabientes en cuentas personales y fuera de infraestructura institucional. Con datos de prueba no hay problema. Antes de cargar un solo paciente real hace falta una autorización institucional por escrito y un aviso de privacidad; no es algo que el software resuelva.

### 5.4 Snapshots y versiones con valor legal

| Riesgo | Mitigación |
|---|---|
| Alguien edita o borra un snapshot | Sin permisos de `update`/`delete` para ningún rol de la app + disparador que lo impide. Correcciones = fila nueva en `snapshot_anotaciones`. |
| "Lo cambiaste después" (el administrador de la BD técnicamente puede) | **Cadena de hashes:** cada snapshot guarda el hash de su contenido y el del anterior; alterar uno rompe todos los siguientes. El hash del día se manda por Telegram al jefe y se exporta a Storage: queda un testigo fuera de la base con fecha de un tercero. |
| El snapshot no se generó (falla del cron) | Tarea de verificación a las 07:15: si no existe el del día, lo genera y avisa al jefe; el registro dice a qué hora real se generó. |
| El PDF de hoy no coincide con el de hace un año porque cambió el formato | El snapshot guarda los datos, la configuración vigente (umbrales, membrete) y el PDF generado ese día. Reimprimir = descargar ese archivo, no regenerarlo. |
| Reportes enviados a la autoridad | Mismo mecanismo: `reportes_versiones` congela datos + archivo + hash al momento de exportar. |
| Bitácora de cambios alterable | Misma cadena de hashes sobre `auditoria.cambios`. |
| Pérdida total de la base | Respaldo diario de Supabase + volcado nocturno propio. Simulacro de restauración en Fase 4 como criterio de "hecho". |

**Límite honesto:** esto da evidencia de integridad sólida y barata, no fe pública. Si algún día se necesita valor probatorio fuerte ante un tribunal, se agrega sellado de tiempo con un tercero certificado; el diseño lo permite sin rehacer nada.

### 5.5 Otros riesgos

| Riesgo | Mitigación |
|---|---|
| El estimado de devengo se toma como dato oficial | Toda pantalla y PDF de devengo lleva la leyenda fija "Estimado interno — la cifra oficial es de Finanzas". |
| Proyecciones tomadas como promesa | Apagadas (ya decidido); el interruptor exige ≥ 6 meses de datos. |
| OCR lee mal y nadie corrige | El formulario no permite guardar sin pasar por la pantalla de confirmación; el NSS se valida con su dígito verificador. |
| Semáforo verde con datos viejos | Cada semáforo muestra "calculado con labs del día X". |
| Mapeo material↔clave equivocado (cobro incorrecto) | La app sugiere, el médico confirma (ya decidido); todo mapeo nuevo en el catálogo pasa por revisión del jefe. |
| Dependencias vulnerables para leer Excel | Se usa una librería mantenida; la versión de `xlsx` publicada en npm tiene vulnerabilidades conocidas y no se usa. |
| Costo de builds de Vercel | Vista previa solo en PR hacia `develop`; ramas de escritor sin despliegue. |
| El proyecto muere si la sesión del orquestador se pierde | Todo el estado vive en el repo: `docs/ESTADO.md`, issues y PR. Ver §7. |

---

## 6. Plan de arranque (ejecutable por un agente)

**Precondiciones (tuyas):** autorizar esta auditoría, el modelo de ramas (E-04) y entregar credenciales (E-05). Los pasos 1–6 no necesitan credenciales y pueden empezar en cuanto autorices.

1. **Ramas.** Crear `main` con un commit inicial (README + licencia pendiente), `develop` desde `main`, `foundation` desde `develop`. Protección: `main` y `develop` solo por PR con CI verde.
2. **Andamiaje.** `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --turbopack --import-alias "@/*"`. Fijar Node 22 en `.nvmrc` y `engines`. Verificar que quedó Next 16 / React 19 / Tailwind 4.
3. **Estructura de carpetas.**
   ```
   src/app/(jefe)/        rutas con login
   src/app/(personal)/    rutas con sesión de dispositivo
   src/app/(publico)/     e/[token]  c/[token]  p/[token]  turno  pantalla  consulta
   src/app/api/           pdf  ocr  salud
   src/componentes/ui/    sistema de diseño
   src/lib/datos/         clientes Supabase (navegador, servidor)
   src/lib/servidor/privilegiado/   único lugar con clave de servicio
   src/lib/dominio/       reglas puras (semáforos, pendientes, fechas Mérida)
   src/lib/pdf/           motor y plantillas
   src/tipos/bd.ts        generado, no se edita a mano
   supabase/migrations/   supabase/tests/   supabase/seed/
   worker/                proceso de Railway (paquete propio)
   e2e/                   Playwright
   docs/                  ESTADO.md, decisiones/, auditoria/
   ```
4. **Calidad.** ESLint + Prettier + `tsc --noEmit` estricto; Vitest para `src/lib/dominio`; Playwright con el Chromium ya instalado. Regla de lint que prohíbe importar `privilegiado/` fuera de rutas de servidor permitidas.
5. **Base de datos local.** Inicializar `supabase/`; comprobar si `supabase start` funciona en el entorno; si no, guion `scripts/bd-local.sh` que levanta Postgres 16, crea el sustituto de `auth` y aplica migraciones (H-32).
6. **Migraciones del núcleo**, en este orden (un archivo cada una): `0001_extensiones_y_esquemas` · `0002_unidades_servicios_config` · `0003_personal` · `0004_acceso_sesiones_tokens` · `0005_funciones_app_y_rls_base` · `0006_auditoria` · `0007_catalogos_cie` · `0008_pacientes_estancias` · `0009_cirugias_nucleo` · `0010_notificaciones_outbox` · `0011_archivos_storage` · `0012_incapacidades`. Cada una con sus pruebas en `supabase/tests/`.
7. **Tipos.** `supabase gen types typescript` → `src/tipos/bd.ts`; el CI falla si el archivo no coincide con las migraciones.
8. **CI (GitHub Actions).** En cada PR: instalar, lint, tipos, pruebas unitarias, levantar Supabase, aplicar migraciones, pruebas de BD/RLS, `next build`, Playwright de humo. Verificador de propiedad de migraciones por equipo.
9. **Semilla.** Generador determinista: 1 unidad, 1 servicio, 1 jefe, 6 médicos, 8 residentes, 40 pacientes con NSS de formato válido y nombres evidentemente ficticios, 18 estancias activas en distintos estados, 25 cirugías en todos los estados. Marca visible "DATOS DE PRUEBA" en toda la interfaz mientras `ENTORNO != produccion`.
10. **Con credenciales** (cuando lleguen): proyecto Supabase de *staging* enlazado; migraciones desplegadas **desde GitHub Actions** con secretos del repo (así yo nunca guardo la contraseña de la base); proyecto Vercel conectado al repo (`develop` → vista previa); variables en Vercel; worker en Railway con el token del bot.
11. **Página de salud** `/api/salud`: versión, migración aplicada, conexión a BD. Primer despliegue en staging = fin del arranque.
12. **`docs/ESTADO.md`** inicial: fase, tareas abiertas, decisiones tomadas, escalaciones pendientes. Lo actualizo en cada integración.

Después siguen las tareas F0-07 en adelante del backlog (sistema de diseño, motor PDF, worker).

---

## 7. Mi rol como orquestador maestro

**Respuesta corta: sí puedo, con una estructura más plana que la del plan y con cuatro límites que debes conocer.**

**Sobre el modelo.** Lo verifiqué en la sesión en vez de asumirlo: está configurada en `claude-fable-5-2` (la cambiaste tú; se creó originalmente con `claude-opus-5-5` y el primer tramo de este turno lo sirvió ese modelo). El modelo que atiende puede cambiar entre turnos por disponibilidad; si te importa, pregúntame y lo vuelvo a consultar.

### Lo que sí puedo hacer

- **Lanzar escritores Opus 5.5 directamente** desde esta sesión, varios en paralelo, cada uno en su propia copia de trabajo aislada del repo para que no se pisen, con una instrucción que yo redacto a partir del backlog.
- **Integrar:** revisar su diff, correr build, lint, pruebas y pruebas de RLS, navegar la app con un navegador real y tomar capturas, pedir correcciones al mismo escritor, y fusionar.
- **Ser el único que toca migraciones y tipos compartidos**, que es el papel que el plan le asigna al maestro.
- **Usar GitHub:** ramas, commits, PR, issues, revisar CI.
- **Mantener el estado del proyecto en el repo** para retomarlo en cualquier sesión.

### Cómo lo haría

1. **Reparto.** Cada tarea del backlog es un issue. Por tanda lanzo 2–3 escritores con tareas que no comparten archivos. La instrucción de cada uno incluye: objetivo, archivos que puede tocar, contratos que debe respetar, criterio de "hecho", y la orden de no tocar migraciones ajenas.
2. **Revisión.** Nada entra sin que yo lo haya compilado, probado y, si tiene interfaz, visto funcionando. En tareas delicadas (RLS, snapshots, tokens) lanzo además un revisor independiente que no conoce mi opinión.
3. **Integración.** Rama de tarea → PR a la rama del bloque → PR del bloque a `develop` por sub-módulo. Conflictos de esquema los resuelvo yo.
4. **Reporte a ti.** Al cerrar cada sub-módulo: qué quedó, enlace a la vista previa, capturas, qué falló y qué sigue. Escalaciones aparte, como pregunta concreta con opciones, sin detener a los demás escritores.

### Lo que cambia respecto a tu plan

- **Sin sub-orquestadores.** Los agentes que yo lanzo no pueden a su vez lanzar y coordinar bien a sus propios escritores, y cada capa intermedia pierde detalle al pasar instrucciones y resultados. Con dueños de tablas claros y PR pequeños, un solo orquestador con 2–3 escritores por tanda es más fiable. Existe la alternativa de abrir sesiones separadas en la nube por bloque, cada una con su propio orquestador; es posible, pero la coordinación sería por mensajes y GitHub, y cuesta bastante más. Solo la usaría en la Fase 2 si el ritmo lo pide, y te lo consultaría antes.
- **"Ultracode" / flujos multiagente automáticos:** puedo usarlos, pero solo cuando lo pidas explícitamente en tu mensaje, porque gastan muchos tokens de golpe.

### Límites (sin adornos)

1. **Hoy solo tengo permiso de empujar a la rama `claude/zealous-ride-jwhk5t`.** El modelo `main`/`develop`/`feat/*`, abrir PR y fusionarlos requiere tu autorización explícita (E-04). Sin ella, todo el trabajo viviría en una sola rama.
2. **No tengo credenciales de nada.** Verifiqué el entorno: no hay claves de Supabase, Vercel, Gemini, Resend ni Telegram. Tampoco puedo crear las cuentas, registrar el bot con BotFather, comprar o verificar un dominio, ni enlazar Vercel con GitHub: eso lo haces tú. Las claves nunca se pegan en el chat; van como secretos del repo o del entorno.
3. **No soy un proceso permanente.** Trabajo cuando hay una sesión activa; el contenedor es efímero y hay un límite semanal de uso. Una obra de este tamaño son muchas sesiones a lo largo de semanas. Por eso todo el estado vive en el repo; lo que no esté empujado a GitHub se pierde.
4. **No puedo validar lo que solo se valida en el hospital:** si un residente real llena el formulario sin pensar, si la tele se ve desde la sala, si el lector de códigos de barras de quirófano funciona, si el OCR acierta con cartillas reales gastadas. Puedo medir toques y tiempos y probar con imágenes de muestra; la validación de uso es tuya.

Y dos cosas que no voy a hacer aunque se pidan a medio camino: cualquier automatización hacia PHEDS u otro sistema institucional, y cargar datos reales de pacientes en esta etapa.

---

## Escalar al humano

Ordenado por lo que bloquea. Mi recomendación va marcada con ★. Puedes contestar con la lista de IDs y la letra ("E-04 a, E-06 a, …"); lo que no contestes de la sección C en adelante lo construyo con la opción ★ y queda fácil de cambiar.

### A. Bloquean el arranque

**E-04 · Ramas, PR y fusiones.**
a) ★ Autorizas `main` / `develop` / `foundation` / `feat/*`, que yo abra PR y los fusione a `develop` con CI verde; `main` solo con tu visto bueno.
b) Igual, pero tú apruebas cada fusión a `develop`.
c) Todo en una sola rama (no recomendado: sin aislamiento entre equipos).

**E-05 · Credenciales e insumos de infraestructura.** Necesito, como secretos (no en el chat):
- Supabase: organización Pro, y decidir si hay **dos proyectos** (staging y producción ★) o uno; región (★ la más cercana a Yucatán disponible en tu cuenta).
- Vercel: proyecto conectado a este repo.
- Gemini: clave de **nivel de paga** (H-29).
- Resend + **un dominio propio** (H-28). ¿Ya tienes uno? Recomiendo que no lleve "imss" en el nombre.
- Telegram: token del bot creado por ti en BotFather. Railway: proyecto para el worker.
Mientras llegan, avanzo con todo lo que no las necesita.

**E-03 · Los planes en el repo.** ¿El repo es privado? ¿Subo una versión del alcance **sin la Parte I** (★), o ninguna y los planes viven fuera?

**E-17 · Spinus.**
a) Me das acceso de lectura al repo de Spinus para reciclar calendario y motor de PDF.
b) ★ si no es rápido: se reconstruyen aquí desde cero (sin deuda de otro proyecto).

### B. Bloquean la Fase 1 (censo)

**E-06 · Dos semáforos.** ¿Apruebas separar "operable" (valoración + labs + no grave) de "cirugía lista" (material, turno, cirujano y, opcionales el día, ayuno/anticoagulación/profilaxis)?
a) ★ Sí, así. b) Sí, pero ayuno/anticoagulación/profilaxis obligatorios. c) No; explica cómo debe ser.

**E-07 · Captura de laboratorios.**
a) ★ Hb numérica + un toque "coagulación y plaquetas normales"; valores exactos solo si no son normales.
b) Los cuatro valores numéricos siempre.
c) Solo "labs completos y normales: sí/no" + Hb.

**E-08 · Diagnóstico y procedimiento estructurados.**
a) ★ CIE-10 por autocompletar + texto libre opcional; procedimientos de un catálogo del servicio que pulimos juntos.
b) Texto libre y yo intento clasificar después con IA (menos fiable; indicadores con margen de error).

**E-09 · Tipos de egreso.** ¿Agrego defunción, traslado a otra unidad y alta voluntaria además de alta? (★ sí.) ¿Algún otro?

**E-20 · Días de estancia.** a) ★ Días naturales (hoy − día de ingreso). b) Periodos de 24 h desde la hora de ingreso. c) Esperar al manual.

**E-10 · Qué ve el paciente en la autoconsulta.**
a) ★ Solo estado: "en lista de espera" / "programado; su médico o trabajo social le confirmará la fecha" / "suspendida, acuda con su médico tratante".
b) Fecha exacta con leyenda "sujeta a cambios".
c) Fecha solo cuando faltan ≤ 3 días.

**E-12 · Conflictos por médico.** ¿Quién lo ve?
a) ★ Solo tú, en el panel operativo; fuera de la vista ejecutiva y de reportes exportables.
b) También en la vista ejecutiva del director.

### C. Bloquean la Fase 2

**E-13 · Sangrado en el cierre.** a) ★ Tres botones (mínimo / moderado / importante) con mililitros opcionales. b) Mililitros obligatorios. Dime los cortes en ml si quieres rangos fijos.

**E-15 · Reloj de cadera.** ¿Corre desde a) ★ la hora de ingreso registrada (editable), o b) la llegada a urgencias obligatoria? ¿Cuentan S72.0, S72.1 y S72.2, o agregas/quitas alguno?

**E-18 · Contador de incapacidad.** a) ★ Cuenta y alerta solo mientras espera cirugía. b) Sigue contando después de operado hasta que alguien la cierre a mano.

**E-21 · Contratos.** ¿Tus Exceles traen cantidad por clave, monto mínimo/máximo por contrato, o ambos? Si puedes, comparte uno (con precios alterados si prefieres).

**E-11 · Textos con peso legal.** Te los propongo redactados y tú los apruebas antes de que salgan a staging: (1) documento de conflicto "registrado y en seguimiento"; (2) aviso de privacidad del kiosko y del bot; (3) mensajes de Telegram al paciente y su texto de identificación ("este es un recordatorio del servicio de…, no sustituye…"); (4) leyenda de la tele; (5) correo al proveedor. ¿De acuerdo con ese método?

**E-16 · Identidad institucional.** El membrete es editable. ¿Los logos del IMSS los subes tú bajo tu responsabilidad (★; el sistema sale sin ellos de fábrica) o van integrados? Mismo criterio para el nombre del bot.

### D. Antes de datos reales (no bloquean construir)

**E-01 · Datos de salud reales en cuentas personales.** Antes del primer paciente real necesitas, fuera del software: autorización por escrito de la dirección (y quien corresponda en la delegación), aviso de privacidad, y revisar con alguien de jurídico la protección de datos personales en el sector público. Opciones: a) ★ construir todo con datos de prueba y tratar esto como puerta formal antes de producción; b) definir desde ahora otro hospedaje para producción.

**E-02 · Titularidad y licencia.** Dos cosas para consultar con un abogado de propiedad intelectual antes de entregar código: (1) registrar la autoría antes de usar la herramienta en tu función, y documentar que se hizo con tu tiempo y recursos, porque la ley trata distinto el software creado por un empleado en ejercicio de sus funciones; (2) elegir la licencia con la que lo entregas. Mientras tanto: a) ★ repo privado, sin licencia abierta, y sin dependencias que obliguen a abrir el código (por eso evito FullCalendar Premium, H-24).

**E-14 · Respaldo.** a) ★ Respaldo diario incluido + volcado nocturno propio; b) contratar además recuperación a punto en el tiempo (costo mensual adicional; revisa el precio en tu panel).

**E-19 · Segundo factor para la cuenta del jefe.** a) ★ Sí, con app de autenticación. b) No por ahora.

**E-22 · Suplente del jefe.** ¿Quién administra cuando tú no estás? a) ★ Nadie por ahora (el modelo lo soporta para después). b) Un segundo admin desde el inicio.

### Insumos tuyos que ya estaban en tu lista y siguen pendientes

Layout de la cartilla · catálogos/Exceles de contratos · manual de indicadores (2.º nivel) · un censo de muestra · usuarios de Telegram de los médicos. Ninguno bloquea la Fase 0; la cartilla y el censo de muestra hacen falta a mitad de la Fase 1; el catálogo, al inicio de la Fase 2; el manual, en la Fase 3.
