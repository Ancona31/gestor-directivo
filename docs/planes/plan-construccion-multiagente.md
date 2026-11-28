# Plan de Construcción Multiagéntico — Plataforma de Ortopedia (Ticul)

**Blueprint de ejecución para Claude Code en la nube** · Dr. Ángel M. Ancona Pérez
27 de noviembre de 2026 · Complementa el *Plan maestro* (documento de alcance)

> Este documento es el **plano de obra**: cómo se divide el trabajo en equipos de agentes, qué construye cada uno, en qué orden y cómo se integra. No es el alcance (eso está en el Plan maestro); es el **cómo**.

---

## 1. Modelo de ejecución

- **Orquestador maestro (Project Manager): Fable 5.2** (`claude-fable-5-2`). Dueño de la rama `main` y de `develop`/integración. Reparte trabajo, revisa los PR de cada equipo, mantiene el esquema de BD y los tipos compartidos, y **escala a Ángel solo las decisiones sensibles** (ver §8). Todo lo ya decidido va en automático.
- **Sub-orquestador por bloque: Fable 5.2.** Uno por equipo. Descompone su bloque en tareas, asigna a sus escritores, revisa su propio trabajo antes de subir PR al maestro.
- **Escritores de código (subagentes): Opus 5.5** (`claude-opus-5-5`). 2–3 por equipo. Escriben el código real de su tarea, con sus pruebas.
- **Regla del número dulce:** 1 maestro + 4 sub-orquestadores + ~2–3 escritores por equipo. No más. Más agentes en el mismo repo = conflictos de merge, no velocidad. El límite real no es el modelo, es cuántas manos caben sin pisarse la misma tabla.

---

## 2. La regla de oro de la paralelización

Los cuatro bloques **no son independientes**: comparten un núcleo de datos. El censo alimenta la programación; la programación alimenta el devengo; los indicadores leen de los tres. Si cuatro equipos tocan a la vez las mismas tablas (`pacientes`, `cirugias`, `medicos`), se sobrescriben.

**Solución:** se fija primero un **cimiento común e inmutable** (Fase 0), y luego cada equipo es **dueño exclusivo de su set de tablas y sus rutas**. Nadie modifica el esquema compartido sin pasar por el orquestador maestro. El esquema de Supabase y los tipos de TypeScript son el **contrato** entre equipos.

---

## 3. Fases de construcción

```
FASE 0 — Cimiento (serial, bloqueante)  ─► 1 equipo
        │
        ▼
FASE 1 — Censo clínico (núcleo)         ─► Equipo A   (parcialmente bloqueante)
        │   (congela el modelo "paciente")
        ├──────────────┬───────────────┐
        ▼              ▼               ▼
FASE 2 (paralelo) — Quirúrgico (B) · Administrativo (C)
        │
        ▼
FASE 3 — Indicadores + Dashboard (D)   ─► lee de todos
        │
        ▼
FASE 4 — Integración, E2E y pulido     ─► orquestador maestro
```

Por qué este orden: el **paciente** vive en el censo, así que su modelo se congela primero (Fase 1). Una vez estable, Quirúrgico y Administrativo corren **en paralelo real** porque son dueños de tablas distintas. Indicadores va al final porque solo lee lo que los demás ya escribieron.

---

## 4. FASE 0 — Equipo Cimiento (lo primero, nadie arranca sin esto)

**Rama:** `foundation` → se mergea a `develop` antes de abrir las demás.
**Entregables:**
1. **Repo + proyecto Next.js 16 / React 19 / TS / Tailwind 4**, conectado a Supabase (Pro) y a Vercel.
2. **Esquema base de Supabase** con las tablas núcleo y sus relaciones (ver §6), migraciones versionadas, y RLS mínima lista para roles futuros.
3. **Tipos TypeScript generados del esquema** (`supabase gen types`) — el contrato compartido.
4. **Sistema de diseño / componentes compartidos** (tabla, formularios, semáforos, badges, modales, el motor de **impresión PDF con `@react-pdf/renderer`** y membrete editable — reutilizable por todos).
5. **Integración de FullCalendar** como componente base (reciclado de Spinus).
6. **Patrón del relay de Telegram**: tabla `avisos_salientes` en Supabase + stub del bot en Railway (la app escribe recados, el bot lee). Registrado con BotFather.
7. **Capa de datos de prueba** (seed): afiliaciones, nombres y diagnósticos falsos.
8. **CI mínimo**: `npm run build` + lint + pruebas en cada PR.

Hasta que esto esté en `develop`, los equipos de bloque no arrancan. Es el cuello de botella sano.

---

## 5. Equipos de bloque

Cada equipo trabaja en su **rama larga** (`feat/censo`, `feat/quirurgico`, `feat/administrativo`, `feat/indicadores`), es dueño de sus tablas y rutas, y sube PR a `develop` por sub-módulo (no un PR gigante al final).

### Equipo A — Censo clínico (Fase 1, núcleo)
**Tablas propias:** `pacientes`, `pendientes`, `estados_paciente`, `interconsultas`, `complicaciones`, `atenciones_urgencias`, `cirugias_realizadas`, `censo_snapshots`, `cambios_log`.
**Construye:** censo-tabla editable + vista tarjeta móvil · estados y semáforo calculado · pendientes automáticos y manuales + burbujita · formulario de ingreso con OCR (Gemini) · control de Hb posquirúrgico · snapshot diario + reimpresión · registro de cirugía realizada con feedback plan-vs-real · alta con deshacer · PDF del censo · vistas guardadas · alergias/anticoagulantes visibles · log de cambios.
**Congela** el modelo `paciente` y publica sus tipos para los demás.

### Equipo B — Quirúrgico (Fase 2, paralelo)
**Tablas propias:** `programacion`, `cola_espera`, `suspensiones`, `quirofanos_config`, `catalogo_osteosintesis`, `proveedores`, `plantillas_material`, `preferencias_dispositivo`.
**Construye:** calendario de programación (FullCalendar) · cola única con doble flujo (piso + formulario público de consulta externa) · campos completos (médico + matrícula) · suspensiones con causa (5 grupos) + bandeja · reloj de fractura de cadera (config, on por default) · catálogo de osteosíntesis (carga, mapeo nombre→código con confirmación) · plantillas por cirugía · confirmación de material con proveedor (enlace único) · hoja de programación PDF · hoja por cirugía con QR + código de barras · aviso al paciente (Telegram/correo) · ocupación de quirófano · urgencias fuera de programa.
**Lee de A:** pacientes "listos para programar". **No escribe** en tablas de A salvo vía API acordada.

### Equipo C — Administrativo (Fase 2, paralelo)
**Tablas propias:** `medicos`, `ausentismos`, `contratos`, `devengo`, `incapacidades`, `cocoit`, `conflictos`, `turnos`, `respaldos_legales`, `avisos`.
**Construye:** plantilla de médicos (vacaciones, días quirúrgicos, cruce con calendario) · expediente del médico · incapacidades prolongadas (contador 100 días) · contratos y devengo (carga de Exceles, captura de consumo, foto de hoja de consumo, alertas) · módulo de enfermería · sistema de avisos (in-app + Telegram) · **conflictos con pacientes**: funnel + candado CURP + documento + **sistema de turnos tipo aeropuerto** (especificado completo en el Plan maestro §6.6c; se construye al final del bloque y se valida con Ángel en uso real) · reportes/concentrados · modo entrega de jefatura · carpeta de respaldo legal · respaldo automático.
**Lee de A y B:** cirugías, suspensiones, médicos.

### Equipo D — Indicadores + Dashboard (Fase 3, al final)
**Tablas propias:** `indicadores_def`, `metas`, `reportes_versiones`.
**Construye:** motor de indicadores (calculados de datos + calculadoras manuales) · dashboard de 2 vistas (ejecutiva/operativa) y 4 familias · comparador de periodos · metas · alertas de rango · modo junta rápida · exportación al formato oficial. **Solo lee** de A, B, C; no escribe en sus tablas.

---

## 6. El contrato entre equipos (núcleo de datos)

Entidades núcleo que el Equipo Cimiento define y **nadie más altera sin el maestro**:

- `pacientes` (afiliación como clave natural; dueña: A)
- `medicos` (matrícula; dueña: C) — referenciada por B y A
- `cirugias` (une paciente + médico + programación + resultado; frontera A/B)
- `avisos_salientes` (relay a Telegram; escriben todos, lee el bot)

Regla: si un equipo necesita un campo nuevo en una tabla compartida, **lo pide al maestro**, no lo agrega. El maestro actualiza el esquema y regenera los tipos para todos.

---

## 7. Protocolo de ramas e integración

- `main` = estable/desplegable · `develop` = integración · `foundation` + `feat/<bloque>` = trabajo.
- Cada equipo mergea a `develop` **por sub-módulo terminado** (PR pequeño, no uno final gigante). El maestro revisa y resuelve conflictos de esquema.
- `develop` → Vercel/Supabase de **staging**; `main` → producción solo al final.
- Commits cortos (asunto + 3–4 líneas). Sin documentos de resumen por tarea; los partes van en los PR.
- "Hecho" = compila + lint + pruebas del sub-módulo + se ve en staging.

---

## 8. Escalamiento: qué se le pregunta a Ángel

Todo lo ya decidido corre en automático. **Solo se escalan** (vía el orquestador maestro, sin parar a los demás equipos):
- Reglas clínicas nuevas o ambiguas (rangos de labs, qué dispara qué pendiente, definición de un estado).
- Cualquier cosa que toque la frontera con PHEDS o datos reales de pacientes.
- Textos con peso legal (el documento de conflicto, consentimientos).
- Mapeos del catálogo de osteosíntesis (nombre↔código) con duda.

Mientras una de estas espera respuesta, el equipo afectado toma otra tarea; no se bloquea la obra.

---

## 9. Orden interno de cada bloque: MVP primero

Cada equipo construye **vertical y usable** antes de adornar: primero la tabla + el formulario + el dato guardándose, luego las automatizaciones, luego los PDF y las alertas. Nada de dashboards bonitos sobre datos que aún no se capturan. El dato crudo manda; lo calculado viene después.

---

## 10. Riesgos y mitigación
- **Choque de esquema** → dueño único de tablas + el maestro controla migraciones.
- **Bloque que depende de otro inconcluso** → A congela el modelo paciente antes de abrir B/C; D va al final.
- **Fricción del usuario médico** (axioma) → cada formulario se valida contra "¿un residente lo llena sin pensar?" antes de dar por hecho el sub-módulo.
- **Costo de Vercel** → staging con builds espaciados; producción solo al final.
- **Sistema de turnos** (lo que más usará Ángel) → construirlo al final del Bloque 3 y validarlo con él en uso real antes de cerrarlo.

---

## 11. Pendientes de Ángel que la obra necesita
Layout de cartilla (OCR) · catálogos de osteosíntesis a pulir · manual de indicadores (2º nivel) · censo real de prueba · números de médicos (Telegram) · registro de autoría (INDAUTOR). (Decisiones de identidad, usuarios, corte del censo, umbrales, sistema de turnos y defaults técnicos: **cerradas** en la Parte XI del Plan maestro.)

---

*Secuencia recomendada: Fase 0 → auditoría de Fable sobre este plan + el maestro → ejecutar Fase 1 → paralelo Fase 2 → Fase 3 → integración.*
