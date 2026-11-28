# Backlog ejecutable por bloque

Parte 4 de la [auditoría](./AUDITORIA.md). Cada tarea es un issue y la base de la instrucción a un escritor Opus 5.5. Orden interno de cada bloque: tabla → formulario → persistencia → automatización → PDF/alertas.

## Definición de "hecho" común a toda tarea

1. `npm run lint`, `tsc --noEmit` y `next build` pasan.
2. Pruebas de la tarea escritas y verdes (unitarias en Vitest; de BD/RLS si toca tablas; Playwright si tiene pantalla).
3. Si agrega o cambia una tabla: RLS con sus pruebas cruzadas, disparador de auditoría, tipos regenerados.
4. Interfaz en español, usable a 360 px de ancho y en escritorio.
5. Si la usa un médico o residente: se cuentan los toques del caso normal y se anotan en el PR.
6. No importa `lib/servidor/privilegiado` salvo que la tarea lo indique.
7. No toca migraciones ni archivos fuera de las rutas listadas.

Tamaño: **S** ≈ media jornada de un escritor · **M** ≈ una · **L** ≈ dos o más (se parte si crece).

---

## Fase 0 — Cimiento

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| F0-01 | Andamiaje Next 16 + TS estricto + Tailwind 4 + estructura de carpetas | raíz, `src/app`, `src/lib` | autorización E-04 | App vacía compila y sirve `/api/salud` | S |
| F0-02 | Calidad: ESLint, Prettier, Vitest, Playwright, regla que prohíbe importar `privilegiado/` | config raíz, `e2e/` | F0-01 | Prueba de humo E2E verde; importar `privilegiado` desde un componente hace fallar el lint | S |
| F0-03 | CI en GitHub Actions + verificador de propiedad de migraciones + `CODEOWNERS` | `.github/` | F0-02 | Un PR de prueba con error de tipos falla; uno limpio pasa | S |
| F0-04 | BD local reproducible (Supabase CLI o Postgres 16 + sustituto de `auth`) y arnés de pruebas SQL | `supabase/`, `scripts/bd-local.sh` | F0-01 | `npm run bd:reiniciar && npm run bd:probar` funciona en el contenedor y en CI | M |
| F0-05 | Migraciones 0001–0003: extensiones, esquemas, `unidades`, `servicios`, `configuracion_*`, `personal`, catálogos | `supabase/migrations/000{1,2,3,7}*` | F0-04 | Configuración inválida es rechazada; historial se llena al cambiar config | M |
| F0-06 | **Acceso:** `enlaces_acceso`, `sesiones_dispositivo`, `tokens_recurso`, funciones `app.*`, canje `/e/[token]`, selección de nombre, revocación | migr. `0004–0005`, `src/app/(publico)/e/`, `src/lib/servidor/privilegiado/acceso.ts`, `src/lib/datos/` | F0-05 | Sin sesión no se lee nada; con sesión de servicio A no se lee B; revocar corta en la siguiente petición; la URL final no contiene el token; regenerar enlace revoca todas | L |
| F0-07 | Auditoría genérica con cadena de hashes + `auditoria.lecturas` | migr. `0006` | F0-06 | Todo `insert/update` en una tabla de negocio deja fila con sesión y nombre declarado; `update` sobre la bitácora falla; verificador de cadena detecta una alteración sembrada | M |
| F0-08 | Núcleo clínico-quirúrgico: `pacientes`, `estancias`, `cirugias`, `incapacidades` (solo forma, índices, RLS) | migr. `0008, 0009, 0012` | F0-07 | Unicidad de NSS+agregado; dígito verificador; una estancia activa por paciente; pruebas RLS cruzadas | M |
| F0-09 | Mensajería: `notificaciones`, `mensajes_salientes`, `telegram_*`, `fn_notificar`, `fn_encolar_mensaje` | migr. `0010` | F0-07 | Misma `clave_dedupe` no duplica; misma `clave_idempotencia` no reencola | S |
| F0-10 | **Worker** (Railway): toma de outbox con `skip locked`, reintentos, envío a Telegram y Resend en modo simulado, vinculación de chat de personal | `worker/` | F0-09 | Dos workers en paralelo no envían el mismo mensaje (prueba); fallo → reintento con espera; lista blanca de dominios salientes | M |
| F0-11 | Sistema de diseño: tokens, `Boton`, `Campo`, `Tabla` (columnas configurables, orden, filtro), `Tarjeta`, `Semaforo`, `Burbuja`, `Modal`, `Embudo` (formulario paso a paso), `Aviso`, estados vacíos y de error | `src/componentes/ui/`, `src/app/(jefe)/_muestra` | F0-01 | Página de muestra con todos los componentes; navegables por teclado; contraste AA; `Embudo` conserva lo tecleado si se recarga | L |
| F0-12 | Motor PDF: `DocumentoPDF` con membrete editable, tabla paginada, QR y código de barras, ruta `/api/pdf/[plantilla]` | `src/lib/pdf/`, `src/app/api/pdf/` | F0-05 | PDF de muestra con 60 filas pagina bien, acentos correctos, texto seleccionable (vectorial); QR legible | M |
| F0-13 | Login del jefe (correo + contraseña, 2.º factor según E-19), cascarón del panel, pantalla de configuración (umbrales, membrete, enlaces, dispositivos) y alta mínima de personal | `src/app/(jefe)/` | F0-06, F0-11 | El jefe edita un umbral y queda en historial; ve y revoca dispositivos; regenera enlace | L |
| F0-14 | Archivos: buckets privados, subida directa con URL firmada, compresión de imagen en el cliente, tabla `archivos` | migr. `0011`, `src/lib/archivos/` | F0-06 | Foto de 8 MB sube comprimida; URL firmada caduca; otro servicio no la puede leer | M |
| F0-15 | Dominio puro: fechas de Mérida, bitácora 07:00–06:59, quincenas, validación NSS/CURP | `src/lib/dominio/` | F0-01 | Pruebas de borde: 06:59 vs 07:00, cambio de mes, año bisiesto | S |
| F0-16 | Semilla determinista + banda "DATOS DE PRUEBA" | `supabase/seed/`, `scripts/` | F0-08 | `npm run bd:sembrar` deja el escenario descrito en la auditoría §6.9 | S |
| F0-17 | Calendario base: FullCalendar estándar envuelto en un componente propio (mes/semana/agenda, eventos de colores, español) | `src/componentes/calendario/` | F0-11 | Muestra eventos de la semilla; sin dependencias Premium | S |
| F0-18 | Despliegue de staging: migraciones por Actions, Vercel, worker en Railway | `.github/`, docs | E-05 | `/api/salud` responde en staging con la migración aplicada | S |

Paralelismo interno: tras F0-01…F0-04 (serial), tres carriles — **datos** (05→06→07→08→09), **interfaz** (11→12→17→13), **operación** (10, 14, 15, 16, 18).

---

## Bloque A — Censo clínico (Fase 1)

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| A-01 | Tablas propias de A + `v_censo` básico | migr. `a_*` | F0-08 | Vista devuelve la semilla con días de estancia correctos a las 06:59 y 07:00 | M |
| A-02 | Censo en tabla (solo lectura): columnas fijas, orden, filtro, encabezado con conteos | `src/app/(personal)/censo/` | A-01, F0-11 | Carga 40 pacientes en < 1 s en staging; íconos rojos de alergia y anticoagulante visibles aunque la columna esté oculta | M |
| A-03 | **Ingreso** como embudo: afiliación → nombre → cama → diagnóstico (autocompletar CIE-10) → edad/sexo → comorbilidades (palomitas) → alergias/anticoagulante → origen | `censo/ingreso/`, `fn_ingresar_paciente` | A-01 | Idempotente ante doble envío; paciente existente se reconoce por NSS y precarga datos; ≤ 12 toques sin OCR | L |
| A-04 | Edición en línea campo por campo con control de versión + refresco en vivo | `censo/`, `src/lib/datos/tiempo-real.ts` | A-02 | Prueba E2E con dos navegadores: campos distintos no chocan; mismo campo → el segundo ve aviso y el valor nuevo | L |
| A-05 | Pendientes: reglas automáticas al ingreso, manuales, burbuja con número, resolver en un toque | migr. `a_*`, `censo/[estancia]/pendientes` | A-03 | > 45 años o comorbilidad genera valoración; reglas no duplican al reintentar; resolver = 2 toques | M |
| A-06 | Laboratorios (captura según E-07) + `hb_ultima` | `censo/[estancia]/labs` | A-05 | Guardar labs resuelve el pendiente; Hb aparece en el censo | S |
| A-07 | Semáforo "operable" con explicación + estados derivados + historial de estados | `v_censo`, `app.recalcular_estado`, `src/lib/dominio/semaforo.ts` | A-06 | Tabla de casos de prueba (≥ 25) cubre cada rama; grave nunca verde; lab fuera de rango marca y no bloquea | L |
| A-08 | Estados manuales: listo para alta, alta demorada con causa, en evolución con motivo | `censo/[estancia]/estado` | A-07 | Cambio en 2 toques; historial con fechas; días en "demorada" calculados | S |
| A-09 | Egreso con tipo + deshacer (regla H-11) | `fn_egresar`, `fn_deshacer_egreso` | A-07 | Deshacer restaura estado y cama; tras el corte solo el jefe | S |
| A-10 | Vista tarjeta para móvil (un paciente a la vez, deslizar) | `censo/tarjetas` | A-04 | Usable con una mano a 360 px; mismo orden que la tabla | M |
| A-11 | Interconsultas: registro, contador, pregunta diaria en la burbuja, cierre palomea valoración | `censo/[estancia]/interconsultas`, cron | A-05 | Sin respuesta en el día = sigue abierta y suma; "sí vino" en valoración actualiza el semáforo | M |
| A-12 | Graves (sección propia) + origen de ingreso + reingreso detectado + complicación automática < 30 días | `censo/`, disparador | A-03 | Reingreso a 20 días crea complicación y bandera; a 40 días solo bandera | M |
| A-13 | **Snapshot diario**: función, cron 07:00 + verificador 07:15, cadena de hashes, anotaciones del jefe | migr. `a_*`, `src/app/(jefe)/bitacoras/` | A-07 | Inmutable (prueba); verificador recupera un día faltante; alterar un snapshot sembrado se detecta | L |
| A-14 | PDF del censo y reimpresión de bitácoras históricas (archivo guardado, no regenerado) | `src/lib/pdf/plantillas/censo.tsx` | A-13, F0-12 | PDF respeta la vista activa; reimprimir entrega el mismo hash | M |
| A-15 | Personalización: columnas, filtros, vistas guardadas del servicio y personales | `censo/vistas` | A-04 | "Pase de visita" reacomoda en un toque; la preferencia personal sobrevive al recargar | M |
| A-16 | OCR de cartilla: foto → Gemini con salida estructurada → pantalla de confirmación obligatoria | `src/app/api/ocr/`, `censo/ingreso/` | A-03, F0-14, clave Gemini | Con 10 imágenes de muestra: extrae y siempre pasa por confirmación; NSS con dígito inválido se resalta; sin clave, el flujo manual sigue funcionando | M |
| A-17 | Control de Hb posquirúrgico: pendiente al día siguiente + alerta "valorar transfusión" | disparador sobre `cirugias`, notificación | A-06, F0-09 | Cierre de cirugía de región listada crea pendiente con vencimiento; Hb < umbral crítico notifica urgente | S |
| A-18 | Alertas por tiempo: listo para alta > 1 d, en evolución > 3 d, estancia vs esperada, meta de tiempo (cadera) en la fila | `v_censo`, estilos | A-08 | Parpadeo respeta "reducir movimiento"; reloj cambia a 24 h y 48 h exactas | M |
| A-19 | Entrega de guardia en un botón (pantalla + PDF) | `censo/entrega` | A-12, A-14 | Incluye ingresos, egresos, cirugías, graves y pendientes abiertos del turno | S |
| A-20 | Urgencias: registro rápido opcional | `src/app/(personal)/urgencias/` | A-03 | ≤ 4 toques; "ingresó a piso" abre el ingreso precargado | S |
| A-21 | Complicaciones manuales + `v_linea_tiempo_paciente` + fusión de duplicados (jefe) | `censo/[estancia]/`, `(jefe)/pacientes/` | A-12 | Línea de tiempo ordena ingreso → interconsultas → cirugía → complicaciones → egreso | M |

**Se congela al cerrar A-09:** forma de `estancias`, `v_censo`, `v_operables`, `fn_ingresar_paciente`, `fn_egresar`.

---

## Bloque C1 — Jefatura independiente (Fase 1, en paralelo con A)

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| C-01 | Plantilla: ficha del personal, días quirúrgicos y de consulta | migr. `c_*`, `(jefe)/plantilla/` | F0-13 | Alta/edición/baja lógica; aparece en la lista de nombres | M |
| C-02 | Ausentismos (hasta 4 periodos vacacionales, suplente) + `v_disponibilidad_personal` | `(jefe)/plantilla/[id]/ausencias` | C-01 | Traslapes rechazados; la vista responde "ausente" en los bordes del periodo | M |
| C-03 | Calendario maestro (vacaciones, eventos; cirugías se suman en Fase 2) | `(jefe)/calendario/` | C-02, F0-17 | Capas activables | S |
| C-04 | Turnos — datos y reglas: jornadas, cupo, horario, numeración atómica, válvula del jefe | migr. `c_*`, `fn_tomar_turno` | F0-06 | 50 tomas simultáneas → 50 números distintos y cupo respetado; fuera de cupo solo por el jefe y queda marcado | M |
| C-05 | Turnos — kiosko del paciente (QR y tablet): afiliación + CURP → motivo → número y hora estimada | `src/app/(publico)/turno/` | C-04 | ≤ 6 toques; límite de intentos activo; sin cupo muestra "por hoy ya no hay turnos" + autoservicio | M |
| C-06 | Turnos — panel del jefe: lista en orden, botón único "siguiente", cierre automático suave, desenlace en un toque, aviso visual a los 20 min | `(jefe)/turnos/` | C-04 | Avanzar sin marcar no se atora; el aviso no suena; en vivo | L |
| C-07 | Turnos — pantalla de la tele + cierre del día | `(publico)/pantalla/`, cron | C-06 | El ámbito `pantalla` no puede leer motivo ni datos (prueba RLS); al cerrar muestra mensaje + QR | M |
| C-08 | Conflictos: embudo, médico señalado, folio, documento PDF (texto según E-11), expediente legal | `(publico)/turno/conflicto`, `(jefe)/conflictos/` | C-05, F0-12 | El documento usa solo texto aprobado; lectura exclusiva del jefe (prueba RLS); apertura queda en `auditoria.lecturas` | L |
| C-09 | Estadística de turnos y conflictos (`v_turnos_estadistica`, `v_conflictos_por_medico`) | migr. `c_*` | C-08 | Cuadra contra la semilla | S |
| C-10 | Autoconsulta del paciente (apagada hasta Fase 2; contenido según E-10) | `(publico)/consulta/`, `fn_autoconsulta` | C-05 | Respuesta idéntica para "no existe" y "datos incorrectos"; nunca devuelve diagnóstico | S |

---

## Bloque B — Quirúrgico y Material (Fase 2)

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| B-01 | Tablas propias de B + `v_cola_quirurgica` + `fn_solicitar_cirugia` | migr. `b_*` | A congelado | Prioridad: piso > RT > EG > ambulatorio; dentro de piso, mayor estancia | M |
| B-02 | Cola única: bandeja con etiqueta piso/externa, orden por prioridad, ajuste manual | `(jefe)/quirofano/cola/` | B-01 | Un operable del censo entra a cola en 1 toque | M |
| B-03 | Formulario público de consulta externa (médico elige su nombre): afiliación, nombre, diagnóstico, edad, valoración, incapacidad + fecha, prioridad | `(personal)/programar/` | B-01 | ≤ 10 toques; crea paciente si no existe; escribe `incapacidades`; el nombre se recuerda en el dispositivo | M |
| B-04 | Configuración de quirófanos y turnos + rejilla día × quirófano × turno | `(jefe)/quirofano/` | B-01 | Refleja config; huecos libres visibles por semana | M |
| B-05 | **Programar:** de la cola a un hueco; cirujano; avisos no bloqueantes (3.ª/4.ª cirugía, exceso de turno, médico ausente) | `(jefe)/quirofano/programar`, `fn_programar` | B-04, C-02 | Dos programaciones simultáneas al mismo orden no se pisan; ausente → aviso con suplente sugerido; crea `cirugia_programaciones` | L |
| B-06 | Calendario quirúrgico (cirugías + ausentismos) y reprogramar moviendo | `(jefe)/calendario/` | B-05, F0-17 | Mover crea nueva programación y marca la anterior "movida" | M |
| B-07 | Material — catálogo: artículos, partidas, búsqueda tolerante, mapeo con confirmación | `(jefe)/material/` | B-01 | "tornillo cortical" sugiere partidas; mapeo nuevo queda "por confirmar" hasta que el jefe lo apruebe | L |
| B-08 | Material — importación de Excel de contrato con revisión antes de aplicar | `(jefe)/material/importar`, `src/lib/material/` | B-07, F0-14 | Excel de muestra se interpreta, muestra diferencias y nada se aplica sin confirmar; detecta claves duplicadas | L |
| B-09 | Material en la cirugía: selección al solicitar/programar, plantillas por procedimiento, preferencias del dispositivo | `programar/`, almacenamiento local | B-07 | Plantilla "tobillo" llena el material en 1 toque | M |
| B-10 | Confirmación con proveedor: correo (Resend) + enlace único con lista para palomear | `(publico)/p/[token]`, `fn_responder_proveedor` | B-09, F0-10 | Caduca a 7 días o al responder; la respuesta actualiza el semáforo; el proveedor no ve datos del paciente más allá de lo indispensable | M |
| B-11 | Semáforo "cirugía lista" + checklist del día (opcional) + rojo en calendario si falta material | `v_programacion_dia` | B-10 | Tabla de casos de prueba por cada rama | M |
| B-12 | Hoja por cirugía (PDF con QR + código de barras) y token de cierre | `src/lib/pdf/plantillas/hoja-cirugia.tsx` | B-05, F0-12 | QR abre el cierre de esa cirugía; token guardado como hash | M |
| B-13 | **Cierre de cirugía** (embudo H-18): operó/no, planeada, material, sangrado, complicación; opcionales foto y horas; ambulatorio o piso para externa | `(publico)/c/[token]`, `(personal)/cirugias/[id]/cierre`, `fn_cerrar_cirugia` | B-12 | Caso normal ≤ 5 toques; token muere al cerrar; congela precios en consumo; dispara A-17; externa con "ingresa a piso" abre el ingreso precargado | L |
| B-14 | Suspensión con causa (5 grupos), bandeja de suspendidas con "qué falta", reprogramar sin recapturar | `(jefe)/quirofano/suspendidas/` | B-13 | Suspender = 3 toques; reprogramar conserva material y equipo; parpadeo > 7 días | M |
| B-15 | Hoja de programación diaria (PDF puente manual) + informes de 5 días y del mes | `src/lib/pdf/plantillas/programacion.tsx` | B-05 | Contiene diagnóstico, cirugía, material con clave; solo PDF | S |
| B-16 | Urgencia fuera de programa: camino rápido que crea y cierra en un paso | `(personal)/cirugias/urgencia` | B-13 | ≤ 8 toques; cuenta en estadística como "urgencia" | S |
| B-17 | Cirugías sin cierre a las 24 h: alerta al jefe y recordatorio al cirujano | cron, plantillas de mensaje | B-13, F0-10 | Se envía una sola vez por cirugía | S |
| B-18 | Aviso al paciente al programar (Telegram; texto según E-11) + vinculación del paciente con consentimiento | `worker/`, `(jefe)/quirofano/` | B-05, F0-10 | Sin coincidencia de afiliación+CURP el bot no revela nada; el mensaje no lleva diagnóstico | M |
| B-19 | Vistas de contrato finales: `v_cirugias_hechos`, `v_consumo_material`, mapa de calor de suspensiones, estadística por cirujano | migr. `b_*`, `(jefe)/quirofano/estadistica` | B-14 | Cuadra contra la semilla | M |
| B-20 | Conectar autoconsulta y calendario maestro con datos quirúrgicos | `fn_autoconsulta`, `(jefe)/calendario` | B-05, C-10 | Autoconsulta responde según E-10 | S |

---

## Bloque C2 — Administrativo dependiente (Fase 2, en paralelo con B)

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| C-11 | Incapacidades: `v_incapacidades_dias`, sección de prolongadas en espera, avisos 80/90/100 | `(jefe)/incapacidades/` | B-03 | Días naturales correctos en bordes de mes; cada umbral avisa una vez | M |
| C-12 | COCOIT: sesiones y acuerdos con responsable y fecha, seguimiento | `(jefe)/cocoit/` | C-11 | Acuerdo vencido se marca solo y aparece en avisos | S |
| C-13 | Motor de alertas: `evaluar_alertas` + centro de avisos en la app + empuje por Telegram al jefe | cron, `(jefe)/avisos/` | F0-09, A y B congelados | Cada regla con prueba; sin duplicados; vacaciones "próxima quincena" correcta | L |
| C-14 | Expediente del médico: días, ausencias, cirugías, suspensiones, conflictos | `(jefe)/plantilla/[id]` | B-19, C-09 | Cuadra con las vistas fuente | S |
| C-15 | Devengo: avance por contrato/proveedor/mes, gráficas, leyenda fija "estimado interno", alerta de avance | `(jefe)/contratos/` | B-13, B-19 | Suma = consumo × precio congelado; cambia de periodo correctamente | M |
| C-16 | Foto de hoja de consumo ligada a la cirugía + carpeta de respaldo legal por caso | `(jefe)/respaldo-legal/` | B-13, F0-14 | Cada archivo con fecha y hash; solo jefe | M |
| C-17 | Módulo de enfermería: ámbito `quirofano`, apertura por código de barras, hoja de consumo precargada, impresión, comparación con lo del médico | `(personal)/quirofano-sala/` | B-13 | Lector tipo teclado abre la cirugía; diferencias médico vs enfermería resaltadas | L |
| C-18 | Respaldo: volcado nocturno por el worker, verificación, simulacro de restauración documentado | `worker/respaldo`, docs | F0-10 | Restauración probada en un proyecto vacío | M |
| C-19 | Modo entrega de jefatura: paquete PDF + datos con estado actual, pendientes, contratos, conflictos abiertos | `(jefe)/entrega/` | C-15, D-06 | Se genera en un botón; queda versionado | M |

---

## Bloque D — Indicadores, reportes y tablero (Fase 3)

| ID | Construye | Rutas / archivos | Depende | Hecho cuando | T |
|---|---|---|---|---|---|
| D-01 | Tablas de D + vistas de hechos faltantes + registro de funciones `ind.*` | migr. `d_*` | A, B, C congelados | D no tiene permiso de escritura fuera de sus tablas (prueba) | M |
| D-02 | Indicadores automáticos de las 4 familias | `ind.*`, `src/lib/indicadores/` | D-01 | Cada indicador con caso de prueba calculado a mano sobre la semilla | L |
| D-03 | Calculadoras: captura manual por periodo | `(jefe)/indicadores/` | D-01 | Captura, edición con historial, aparece junto a los automáticos | M |
| D-04 | Tablero operativo: detalle, filtros, enlaces al origen de cada número | `(jefe)/tablero/` | D-02 | Cada gráfica declara la pregunta que responde; clic lleva a los registros | L |
| D-05 | Tablero ejecutivo: semáforos, tendencias, metas, comparador de periodos | `(jefe)/tablero/ejecutivo` | D-04 | Sin datos nominales de médicos salvo lo autorizado en E-12; proyecciones apagadas | M |
| D-06 | Reportes configurables + exportación + versiones inmutables | `(jefe)/reportes/` | D-01, F0-12 | Los 4 reportes de arranque existen; exportar congela datos + archivo + hash | L |
| D-07 | Metas y alertas de rango | `(jefe)/indicadores/metas` | D-02, C-13 | Indicador fuera de rango avisa una vez por periodo | S |
| D-08 | Modo junta rápida | `(jefe)/junta/` | D-05 | Una pantalla; se arma sola; imprimible | S |
| D-09 | Indicadores del manual del IMSS (2.º nivel), uno por uno | según manual | manual de Ángel | Por cada uno: definición, fórmula, fuente y prueba | — |

---

## Fase 4 — Integración

| ID | Construye | Hecho cuando |
|---|---|---|
| I-01 | E2E de recorrido completo: ingreso → pendientes → operable → cola → programación → proveedor → hoja con QR → cierre → Hb → alta → snapshot → indicador | Verde en staging |
| I-02 | Revisión de seguridad independiente: RLS, tokens, funciones públicas, uso de la clave de servicio, Storage | Sin hallazgos altos abiertos |
| I-03 | Prueba de carga ligera: 15 dispositivos simultáneos sobre el censo | Sin pérdidas de escritura; latencia aceptable |
| I-04 | Auditoría de fricción: conteo de toques de cada flujo médico contra su objetivo | Tabla publicada; lo que exceda se corrige |
| I-05 | Simulacro: restaurar respaldo, regenerar enlace filtrado, verificar cadena de snapshots | Documentado en `docs/operacion.md` |
| I-06 | Manual de una página por perfil (residente, médico, jefe) | Aprobado por Ángel |
| I-07 | Puerta a producción: lista de verificación con E-01, E-02, E-11 y E-16 resueltos | Firmada por Ángel antes de crear el proyecto de producción |
