# Estado de la obra

Actualizado: 2-dic-2026. Este archivo es el punto de reanudación del orquestador: léelo primero.

## Modo de trabajo acordado con Ángel

- El orquestador NO escribe código de producción: reparte a escritores Opus 5.5 por equipos, audita cada entrega (reproduce pruebas, mira capturas), devuelve correcciones en ciclo y solo entonces integra.
- Despliegues de Vercel restringidos a `main` y `develop` (`vercel.json`). Ahorrar despliegues.
- Maquetas de diseño para decidir: como artifacts interactivos en el chat, no como rutas de la app ni videos.
- Antes de construir cada bloque: paso de estandarización con Ángel (especificación con origen de cada punto, pedida al chat de planeación) → `docs/especificacion/<bloque>.md`.

## Fuentes de verdad (en este orden)

1. `docs/especificacion/censo.md`
2. `docs/decisiones/2026-11-28-censo.md`
3. `docs/planes/plan-maestro.md` (Parte XI) y `docs/auditoria/`
4. `docs/referencias/censo-impreso.md` (solo estética)

## Rama `foundation`: integrado y en verde

Lint, tipos, 229 pruebas, build, E2E, 3 verificadores y 16 baterías de base de datos (Postgres simple y Supabase local).

- Andamiaje Next 16, CI, verificadores (migraciones, frontera, secretos), Playwright.
- Migraciones 0001–0017: organización, configuración versionada (incluye camas censables), personal, acceso por enlace con sesión de dispositivo, RLS, catálogos CIE-10 y procedimientos, mensajería/outbox, auditoría con cadena de hashes, núcleo clínico (pacientes, estancias, estados con prealta, cirugías, incapacidades), ajustes del censo (NSS de 10 dígitos, agregado, vías de ingreso, médico tratante por rol, ausentismos mínimos), endurecimiento de privilegios, tarea de prealtas (pg_cron).
- Worker de Telegram/correo (`worker/`), sin desplegar.
- Supabase local con Docker; canje del enlace, elegir nombre, proxy de sesión.
- Sistema de diseño v1, calendario y rejilla de quirófano, motor de PDF con plantillas de censo y hoja de programación quirúrgica.

## Estado al 4 dic: Piso cerrado para prueba de Ángel

PR 35–41 a `develop`. Migraciones hasta la **0491** (0440, 0445, 0450–0452, 0460–0470, 0480, 0490–0491); demo corrida 11. Qué probar por rol y preguntas abiertas: `docs/estado/reportes/integracion-cierre-de-piso.md`.

- **Ingreso y reingreso:** NSS primero con carga de datos, siempre por rol, aviso por familia y régimen; arreglo del cuelgue de Ingresar (`key={bfcacheId}`).
- **Valoraciones preoperatorias completas** (7 entregas de `docs/propuestas/flujo-valoraciones-preoperatorias.md`): recomendaciones, «no apto» vivo, «No es candidato» con decisión del jefe, quién tiene la pelota (`src/lib/dominio/censo/pelota.ts`).
- **Jefe:** «Lo atorado» y agregar + asignar en un paso.
- **Resumen de piso:** secciones plegadas.
- **Pase de visita** (`/hoy/pase`) y **modo pendientes** (`/pendientes`, solo residentes).

**Acuerdo:** Ángel prueba unos días como jefe, residente y médico de base; después solo correcciones menores. Quirófano, Administrativo, Indicadores, multiunidad y embudo inicial siguen en espera.

**Lecciones:** todo escritor corre también `scripts/probar-demo.sh` y `scripts/bd-reloj.sh`; migraciones con número menor deben llegar a `develop` antes o junto con las de número mayor (`db push` las rechaza después); cada escritor usa su propio stack de Supabase, nunca el de fábrica.

## Estado al 3 dic: tanda de Piso cerrada y en staging

PR 31–34 fusionados a `develop` (staging en `4ca6cf7`, migraciones hasta la 0430, demo corrida 6). Reportes en `docs/estado/reportes/` (g1, g2, h1, h2, i1, k1, integracion-formatos, integracion-estados).

- **Prioritarios del jefe** (0380), **identidad de la unidad y siete formatos** con folio (0390, 0391).
- **Pendientes en dos tiempos** (pedir → recabar), rápidos por formato; el médico de base asigna pero no completa (0400, 0401).
- **Espera cama** con lugar: urgencias, recuperación u otro (0410).
- **Estados automáticos** (0420–0422): «Recién ingresado» caduca a las 12 h hacia «Completar protocolo» o «Listo para programar»; «Alta demorada» sola a las 24 h; sin cambio de estado a mano; candado «¿Por qué se va sin operarse?»; «Alta voluntaria» en «Más».
- **Censo impreso** (0430): márgenes de 14 pt, papel Carta/A4/Oficio, aviso del diálogo, «Filas: Como en pantalla | Por grupos».

**Acuerdo del 3 dic:** los errores se corrigen siempre; las funciones nuevas se anotan en `docs/decisiones/2026-12-03-ideas-en-espera-piso.md` (pase de visita, modo pendientes, secciones plegadas) y no se construyen hasta que Ángel pruebe esta tanda y lo diga. Preguntas abiertas de la integración: al final de `docs/estado/reportes/integracion-estados.md`.

## Estado al 2 dic (cierre del día): tablero por bloques, Resumen de piso y censo con vista previa en staging

- PR 29 fusionado; staging en `738fd2c`; migraciones aplicadas hasta **0370** (0360 estilo del censo impreso, 0370 pendientes antiguos para el personal). Humo OK. Ya no quedan ramas de escritores sin integrar (salvo `f2-festivos-y-dominio-quirofano`, en espera).
- «Hoy en el piso» se llama ahora **«Resumen de piso»** (ruta `/hoy` sin cambio). Tablero del servicio = visión global en cuatro bloques. Reportes: `docs/estado/reportes/g1-censo-impresion-y-burbuja.md`, `g2-tablero-y-resumen-de-piso.md`.
- **Siguiente, ya decidido y sin lanzar:** (1) prioritarios del jefe, etapa 1 de la pendientera (renumerar migraciones después de 0370; punto de extensión ya en la tarjeta «Ahora» y en «Solo tú lo resuelves»); (2) los siete formatos imprimibles + pantalla «Identidad de la unidad» (logo, institución, unidad, delegación/ciudad; la plantilla del censo ya tiene el hueco); (3) paquete 8 de la mesa.
- Música del embudo inicial: Ángel quiere la radio de YouTube «Hyperfocus Night Office»; el crédito no basta y el reproductor incrustado no puede ser solo audio ni sonar sin un toque. Pendiente: que Ángel lea la descripción del video (licencia) o se busquen pistas libres del mismo estilo.

## Estado al 2 dic (noche): segunda tanda de mejoras de Piso en staging

- PR 27 (13 defectos de la mesa) y PR 28 (Hoy en el piso B, entrega clínica, embudos cortos, censo «Mis pacientes») fusionados; staging en `5c892c3`; migraciones aplicadas hasta **0352**. Humo OK.
- Decisiones del día: `docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md` (39 puntos). Qué probar: `docs/estado/reportes/integracion-mejoras-piso.md`. Mesa de mejora: `docs/propuestas/mesa/00-sintesis.md`.
- **En construcción (ramas locales de escritores):** `g1-censo-impresion-y-burbuja` (burbuja de alertas + modal de vista previa de impresión con tres estilos; migraciones 0360–0369) y `g2-tablero-y-resumen-de-piso` (tablero por cuatro bloques, renombre «Hoy en el piso» → «Resumen de piso», mudanza de «Les falta algo» y «Pendientes más antiguos»; migraciones 0370–0379).
- **En cola, ya decidido:** prioritarios del jefe (etapa 1 de la pendientera; renumerar migraciones de su especificación), los siete formatos imprimibles (`docs/propuestas/formatos-imprimibles.md`) y la pantalla «Identidad de la unidad» (logo y nombre; sirve también al censo impreso), paquete 8 de la mesa («¿Ahora qué hago?» completa y medición).
- Detalles por corregir en la siguiente pasada: subtítulo partido y buscador cortado en el encabezado de Hoy a 1280; frase «220: programar: condicionado» en la tarjeta del médico de base.
- Pendiente de Ángel: horarios reales del hospital (laboratorio, ventanilla, rayos X, pase de visita); elegir música del embudo inicial (`docs/propuestas/musica-embudo-inicial.md`); 25 decisiones abiertas menores en el reporte de integración.
- Lecciones: tras un reinicio del contenedor, las ramas y worktrees de los escritores sobreviven aunque sus reportes no lleguen: leer `docs/estado/reportes/` en cada worktree. Verificar que la rama fusionada es la del commit del escritor (una maqueta quedó fuera por fusionar un nombre de rama vacío). Una caída de GitHub puede retrasar una hora CI y migraciones: tras fusionar, comprobar siempre que «Migraciones a staging» corrió.
- Quirófano: sigue en espera.

## Estado al 2 dic (madrugada): ronda de correcciones de Piso en staging

- PR 26 fusionado a `develop` (`6cb38f2`); staging en esa versión; migraciones aplicadas hasta **0300** (nuevas: 0290 `vistas_de_censo`, 0300 fecha de laboratorios). Humo OK.
- Decisiones: `docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`. Qué cambió y qué probar: `docs/estado/reportes/integracion-correcciones-piso.md` (incluye decisiones abiertas de los cuatro escritores).
- Hechos de los 36 puntos: 3, 4, 8–34, 36 (18 sin pantalla de configuración: se imprime la pestaña abierta). **Pendientes:** 1–2 (Hoy en el piso: Ángel elige maqueta A/B/C, https://claude.ai/artifact/CcsDQhQqy7A7J1p66rUtFy), 5–7 (solicitudes imprimibles: maquetas de los 7 formatos en https://claude.ai/artifact/2tSw5fbqyVfVr6HFxrTaG4, `docs/propuestas/formatos-imprimibles.md`; hoja quirúrgica y consentimiento chocan con lo dicho en planeación: confirmar antes de construir), 35 (embudo inicial, al final).
- Pendientera inteligente: opción B elegida, todo en papel (`docs/decisiones/2026-12-02-pendientera-inteligente.md`, `docs/especificacion/pendientera-inteligente.md`, https://claude.ai/artifact/Bo7XiefbGGuoyyTK6Z13bX). No construir hasta que Ángel pruebe las correcciones; al construir, renumerar migraciones después de 0300. Contexto: `docs/especificacion/origen/principio-del-servicio-quirurgico.md`, `docs/referencias/servicios-quirurgicos-mexico.md`.
- Por preguntar en entrevista: vigencia de laboratorios viejos; TAC/RM cierra Rx de la lesión; quién ve la entrega dentro de la ventana y bloqueo por URL fuera de ella; decisiones de Mi vista (columnas apagadas por el jefe, colapsadas en impreso, computadora compartida); 6 preguntas de la pendientera; 10 de los formatos; horarios reales del hospital; anillo en la franja de guardias.
- El Excel de formatos subido por Ángel trae datos que parecen reales: nunca al repo.
- Quirófano: sigue en espera (rama local `f2-festivos-y-dominio-quirofano` sin integrar).

## Estado al 1 dic (tarde)

La app se llama **Argus** (marca «Argus V1 · by Dr. Ancona · TyO», `src/lib/marca.ts`). `develop` contiene los PR 1–23; staging tiene las migraciones hasta **0220** y la siembra de demostración (corrida 3: 39 pacientes ficticios, camas 301–330, 10 médicos, guardias A–D con 20 residentes, pacientes en urgencias sin cama). Dirección: `gestor-directivo-git-develop-ancona31s-projects.vercel.app`.

Desplegado el 1 dic:
- PR 19–20: vigencia de laboratorios, tarjeta «Programación», fuera de la unidad, navegación inmediata; residentes aparte, guardias, guardas de aislamiento 17–20.
- PR 21: entrega de guardia a guardia, marca Argus.
- PR 22: censo impreso con botón «Imprimir», identidad sin replanear (0190), entrega solo por la guardia que entrega y arranque como ancla (0186–0187), guardar o liberar cama y pacientes esperando cama en urgencias (0191–0195), siembra de demostración (`supabase/demo/`, se dispara cambiando `supabase/demo/EJECUTAR` en un push a develop; independiente de la hora).
- PR 23: orden y columnas del censo dictados por el jefe (el impreso sale igual), tipo de hospital con umbral derivado, «Traslados a otra unidad», entrega única por relevo con corte 09:00, «Cambiar estado» desde el censo, hora real del egreso, bloqueo por inactividad, reloj de cadera en censo y tablero, se quitaron las vistas «Próximamente».

**Piso y Censo: construcción cerrada el 2 dic (PR 24 y 25, versión `db93d86`, migraciones hasta 0280).** PR 24: «Egresos de hoy», egreso hasta 72 h en pantalla, «No se entregó» con conteo, toque sobre el texto en WebKit. PR 25: lectura del censo en un paso (10 veces más rápida, prueba 230 de equivalencia), foto diaria de ocupación y definición única de ocupación (0240–0245), sin escritura directa sobre lo clínico y captura con persona declarada (0250–0255, guarda 21), ausencias sin motivo para quien no es jefe (0270), egresos con zona de la unidad (0280), pruebas y siembra sin dependencia de la hora. Auditoría de cierre en `docs/auditoria/2026-12-01-cierre-piso.md`; reporte de integración y lista única de 21 decisiones abiertas en `docs/estado/reportes/f1-cierre-final-piso.md`.

Sigue: Ángel prueba todo el flujo de Piso → ronda de correcciones de Piso → revisa y comenta las maquetas de Quirófano → corrección de maquetas → planeación y cierre de decisiones → construcción. **No adelantar nada de Quirófano** (instrucción explícita de Ángel, 1–2 dic). La rama local `f2-festivos-y-dominio-quirofano` (0260–0261: festivos, días hábiles, dominio puro) está hecha y SIN integrar: se decide en la planeación; si entra, renumerar después de 0280.

Otras sesiones de Ángel: «Argus · Indicadores (manual metodológico)» (Fable; especialista y auditora; rama `f2-indicadores-base`, base de conocimiento en `docs/indicadores/`) y «Argus · Embudo de configuración inicial del servicio» (Opus; EN ESPERA hasta que la app esté completa).

Módulo siguiente: **Quirúrgico + Agenda del servicio**. Entrevista rondas 1–6 contestadas (`docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md`); cuaderno con 74 preguntas (`docs/propuestas/cuaderno-quirofano-y-agenda.md`); maquetas publicadas para aprobar (enlaces en `docs/decisiones/2026-12-01-urgencias-sin-cama-y-entrega.md`); los detalles finos del chat de planeación están en `docs/especificacion/origen/` y son lectura obligatoria. No se construye hasta que Ángel apruebe maquetas y especificación.

Varias unidades (multitenant): después de terminar la app; auditorías en `docs/propuestas/multiunidad-auditoria-*.md`; rigen las reglas de `CLAUDE.md`.

Decisiones: `docs/decisiones/` (las del 1 dic son muchas: entrevista 4, indicadores, urgencias/entrega/cierre de Piso, quirófano rondas 1–6, vacaciones/configuración). Reportes: `docs/estado/reportes/`. Los escritores no pueden hacer `git push`: el orquestador integra con `git merge --no-ff` y empuja `foundation`.

Autorización permanente de Ángel: fusionar `foundation` → `develop` con lote completo y CI en verde, sin preguntar. No aplica a `main`. Si Ángel no contesta una decisión, seguir con otras cosas y con el mejor criterio, dejándola anotada.

## Siguiente

1. Resultado de la prueba de Ángel en staging: su cuenta y el enlace del médico tras la migración de residentes, asignar guardia a residentes existentes, y lo desplegado en iPhone/Mac.
2. Estandarizar en entrevista el bloque de Quirófano (incluye cirugías sin salida y laboratorios que vencen con paciente ya programado), luego Administrativo e Indicadores; al existir aparecen en el selector de bloques.
3. Vistas de tarjetas y tablero del censo; embudo «estado»; censo impreso real (llenar `PacienteCenso.fuera`).
4. Defectos menores sin asignar: la ficha se queda «cargando» si falla la lectura de historial/fotos; la ficha se monta dos veces en escritorio; `censo-adjuntos:127` teclea antes de que el diálogo asiente el foco; `lector-configurando:46` se pasa de tiempo con la máquina cargada.
5. Telegram al final. Varias unidades después de la app completa.

Notas de operación:

- El contenedor comparte memoria: el build en el checkout del orquestador suele morir (137) con escritores corriendo; apoyarse en el build del escritor y el CI. vitest con `--maxWorkers=3`.
- Cada escritor usa su propio Supabase (proyecto, puertos y carpeta propios) y lo detiene por nombre; si Docker muere, reiniciar `dockerd`.
- Migraciones: numerar siempre después de la última aplicada en staging (0280); si una pieza del lote se despliega antes, volver a revisar los números y reservar rangos distintos a escritores en paralelo. `bd.ts` se regenera, no se fusiona a mano.
- La nube no concede privilegios implícitos: todo acceso necesita `grant` explícito o función security definer; la guarda 16 de `999_guardas_globales.sql` lo exige en local y en CI.
- No empujar a `foundation` mientras corre el CI de un PR abierto: lo reinicia.
- Tras cada despliegue: `npm run humo -- https://<alias>` y leer el registro de "Migraciones a staging".
- El CI no tiene lo que tenga la máquina del escritor: toda herramienta de sistema que usen las pruebas (WebKit, poppler/pdftoppm, PostgreSQL 16 con libfaketime) se declara en `ci.yml`. Pedir al escritor que la declare en su entrega.
- Pruebas intermitentes vistas (actúan antes de que el cliente hidrate o termine de animar): `recorte-fotos` WebKit-iPhone (espera alargada), `navegacion-bloques:50` (atajo antes del escuchador de teclado) y `jefatura` «cada persona tiene su enlace». Si se repiten, investigar causa raíz.
- Antes de verificar el orden de migraciones: `git fetch origin develop` (un `origin/develop` viejo dio un falso «en orden»).
- Borrar el worktree de cada escritor al integrar su pieza (se llenó el disco con 40). Cada escritor usa un subdirectorio propio del scratchpad para su Supabase, nunca uno genérico.
- Las pruebas y la siembra no pueden depender de la hora del día: hay reloj falso (`scripts/bd-reloj.sh`, acción `demo` incluida) y el CI siembra a las 07:02.
- Publicar maquetas grandes: que las publique el escritor que las hizo (son demasiado grandes para leerlas enteras aquí).
- Cierre de un módulo: un solo integrador junta todas las ramas, resuelve cruces y corre la verificación del conjunto una vez; el orquestador repite lint, tipos, vitest, verificar (con `git fetch origin develop`), `bd:todo` y `bd:demo:probar` antes de subir.
- Si se agota el límite de uso, los escritores se reanudan con SendMessage al restablecerse (su trabajo queda en su rama).
- Si el contenedor se reinicia mueren los escritores y Postgres/Docker; un escritor muerto no se reanuda: se lanza otro dentro de su mismo worktree.
- Los escritores no usan tarjetas de tarea sugerida ni preguntan a Ángel; las decisiones pasan por el orquestador.
- Empujar a `foundation` con un PR abierto reinicia su CI: juntar los cambios de documentos.
- GitHub: usar `gh api` (REST); para fusionar, `gh api -X PUT repos/Ancona31/gestor-directivo/pulls/<n>/merge -f merge_method=merge`.

## Pendientes de Ángel

- Borrar `RECUPERACION_CODIGO` de Vercel.
- Probar en iPhone y Mac lo desplegado; decidir tras probar: Safari sin deslizamiento (solo fundido) y recorrido corto del cambio de paso.
- Probar el censo impreso en la impresora real. Dirección web definitiva antes de meter probadores (las huellas quedan ligadas al dominio).
- Insumos: Exceles de contratos, manual de indicadores, usuarios de Telegram, dominio para correo. E-02 y E-21.

Para el bloque de Quirófano ya está decidida la regla de cirugías sin hora de salida (tope de 6 h configurable): `docs/decisiones/2026-11-30-cirugias-sin-salida.md`.

## Descartado (no retomar)

- Propuestas de Claude Design del censo impreso (lienzo "Rediseño del censo").
- Tinte lila de fila; columna "Plan del médico de base"; tabla de pacientes de otra sede.
- Laboratorio de diseño dentro de la app y videos.

## Estado al 4 dic (tarde): correcciones tras la primera prueba de Ángel

En staging (`develop` en `659a147`, migraciones hasta la 0540, demo corrida 13):

- **PR 42** · «Iniciar protocolo quirúrgico» y «Pedir material de osteosíntesis» (t3, 0510); pase de visita en pantallas cortas y cama de 8 caracteres (t1, 0500).
- **PR 43** · «Dar de alta» al paciente al corriente (t4, 0530).
- **PR 44** · Impresión fiable en PC y teléfono (t2, 0540): `window.print()` de la página con pdf.js local, sin pregunta «¿Se imprimió?». Sin probar en Edge ni iPhone reales.

Reportes: `docs/estado/reportes/t1-…`, `t2-impresion.md`, `t3-…`, `t4-…`.

Pendiente acordado con Ángel: cuando termine de probar y lo pida, vaciar todos los pacientes de staging (se quedan personal, camas, catálogos y configuración), apagar la siembra de la demo y dejar la semilla disponible para volver a sembrar.

Lección: `response.body()` de Playwright llega vacío en el Chromium del CI si la página ya leyó el cuerpo; usar `capturarPdfs` de `e2e/apoyo/impresion.ts`.

## Estado al 5 dic: segunda ronda de correcciones en staging

`develop` en `d92aa8e`, migraciones hasta la 0591, demo corrida 14.

- **PR 45** · Diferir alta (0550), donadores (0551), protocolo en el pase (t5); manejo conjunto, egreso por cambio de servicio e ingreso de otro servicio (t6, 0555–0559).
- **PR 46** · Impresión en iPad: comparte como el iPhone (`src/componentes/impresion/camino.ts`) (u1).
- **PR 47** · Pendientes con categoría, interconsulta con servicio y dentro/fuera, solicitud de donación (u2, 0565–0566); «Pendientes de hoy» (u3, 0575).
- **PR 48** · Recién ingresado, ingresos nuevos, guardia que se reinicia con la entrega (u5, 0580–0582).
- **PR 49** · Pase de visita en vivo (Realtime por broadcast privado, 0590) y candado contra el doble trabajo (0591) (u4).

Pendiente:
- Decisión de Ángel sobre el corte de la guardia sin entregar (hoy 19:00; él pidió hasta el relevo siguiente: requiere entrega tardía).
- Comprobar en el panel de staging la política `en_vivo_servicio_recibe` en `realtime.messages` (si falta: `select app.instalar_en_vivo();`).
- Pruebas de Ángel: botón azul en Edge, iPad (PWA y Safari), tiempo real con dos dispositivos.
- Etapa 2 del tiempo real (modo pendientes y «Pendientes de hoy») tras su visto bueno.
- Vaciado de pacientes de staging cuando lo pida (semilla guardada y apagada).
- Deuda: `guardia.fecha` con `app.fecha_merida` (0142, 0173, 0230) y horas formateadas con `ZONA_HORARIA` fija (ver reporte u5).

## Estado al 5 dic (noche): guardia que no entrega, en rojo todo el día

- `develop` en `9d82a16` (PR 50). Migraciones en staging hasta **0592**. Humo verde.
- La guardia que no entrega sigue en rojo para todos hasta las 07:00 del día siguiente; puede entregar tarde («tardía», cuenta en «Entregas no hechas»); la siguiente guardia acumula en el fondo. La idea del corte a las 19:00 quedó descartada.
- Preguntas abiertas de u5 (sin respuesta de Ángel): cierre del jefe después del corte ¿cuenta como tardía?; servicio que nunca ha entregado; servicio sin residentes; texto de 05:00 a 07:00.
- Siguiente migración libre: **0593**.

## Estado al 5 dic (madrugada): tercera ronda y piso vacío

- En staging: PR 51 (Hb posquirúrgica que cierra al capturar + candado de prioritarios al egreso, 0593), PR 52 (aviso de pendientes asignados, 0595), PR 53 (reporte del piso para el jefe, 0596, y acción `vaciar` de la demo).
- Con este cambio: PIN del jefe (0597) y `accion=vaciar corrida=15`: staging queda sin pacientes (se conservan personal, camas, guardias, catálogos y configuración). La demo ya no se siembra sola; para recargarla, `accion=sembrar` con una corrida nueva.
- El vaciado no borra los archivos clínicos de Storage (no se usa la clave de servicio en CI): se limpian a mano desde el panel.
- No hay 0594. Siguiente migración libre: **0598**.
- Preguntas abiertas de esta ronda: en los reportes `v1`, `v2`, `v4`, `v5`, `v6` de `docs/estado/reportes/`.

## Estado al 5 dic (mediodía): preanestésica para todos y pendientes recurrentes

- En staging (develop `439ac4c`, humo en verde): PR 56 (valoración preanestésica para todo paciente en protocolo, 0598) y PR 57 (pendientes recurrentes, 0599; relevo de entrega con la zona del servicio, 0600).
- 0600 corrige un defecto latente: `app.relevo_de_entrega` fechaba con la zona de la sesión y no con la del servicio. No afectaba a Mérida; hacía fallar la prueba 580 de 10:00 a 19:00.
- Mismo patrón pendiente, sin tocar (detalle en `docs/estado/reportes/y1-prueba-580-hora.md`): `app.continuar_rotacion`, `app.orden_vigente`, `app.residente_activo`, `app.insertar_archivo`, `app.tomar_turno`.
- Siguiente migración libre: 0601.
- Sin verificar a mano con cuentas reales: recurrentes, VPA, PIN del jefe, reporte del piso.

## Estado al 5 dic (noche): modales ordenados

- Fusionado en develop: PR 58 (`cd9b16d`: «Agregar pendiente» en lista de ajustes, 8 rápidos, interruptor) y PR 59 (`dcae168`: 8 hojas de impresión y 9 diálogos del piso ordenados; dos defectos corregidos). Sin SQL; siguiente migración libre: 0601.
- **Staging no publicó `dcae168`**: Vercel no reportó despliegue para esa fusión (45 min después seguía sirviendo `cd9b16d`). Revisar el panel de Vercel.
- Origen y maquetas: `docs/especificacion/origen/agregar-pendiente-ordenado.md`, `modales-ordenados.md` y `maquetas/`.
- Decisiones abiertas de Ángel: región de rayos X (una o varias), botón «Agregar material», «Transfusiones previas» en donadores sin valor, confirmación de «Terminar serie», «Apto» de un toque, listas que arrancan abiertas, estudio precargado que se apaga sin aviso, «Guardar» en tipo de hospital, Hb posquirúrgica a mano, iconos de Transfundir y Donadores; más las de recurrentes, PIN y reporte.
- Sin verificar a mano: el interruptor en un iPad real (no se reprodujo en WebKit de Linux).

## Estado al 6 dic (madrugada): entrevista de decisiones, construida

En staging (versión `7ad451e`, migraciones hasta la **0604**; siguiente libre **0605**, no existe 0601):

- **PR 59** — 17 diálogos rediseñados como «lista de ajustes» (m2 hojas de impresión, m3 diálogos del piso). Se desplegó junto con el PR 60; Vercel no había desplegado el 59 por su cuenta.
- **PR 60** — decisiones del piso (p1, `0602`): marca «visto» en asignados, candado al egreso (bloquea alta y cambio de servicio; permite defunción, alta voluntaria y traslado), las series vuelven al deshacer un egreso, reporte con estancia promedio, altas voluntarias y «Esperan envío a otra unidad».
- **PR 61** — pendiente de un solo camino (n1, `0604`): sin accesos rápidos, la lista de tipos se despliega al escribir, texto obligatorio; el prioritario usa el mismo modal. PIN del jefe (p2, `0603`): 12 h desde el último uso con tope absoluto de 7 días, confirmar sin perder lo escrito, PIN obvios rechazados, renglón siempre visible.

Origen de cada decisión: `docs/especificacion/origen/entrevista-6-dic.md`. Reportes de los escritores en `docs/estado/reportes/` (p1, n1, p2).

Preguntas abiertas para Ángel:

- PIN: tope de 7 o 3 días; regla de PIN obvios para residentes y médicos de base; aviso antes del tope.
- Pendientes: laboratorio a mano crea `lab_especial`; uno abierto por tipo (segunda curación o transfusión se rechaza); regla del nombre; colores de iconos.
- Piso: «Esperan envío a otra unidad» cuenta solo pendientes de envío abiertos (y confirmar el nombre); «Devolver al censo» no revive series; la tira plegada del teléfono no cuenta como «visto».
- Pruebas suyas pendientes: interruptor en iPad real, botón de imprimir en Edge, impresión en iPad, tiempo real con dos dispositivos.

## Estado al 6 dic (noche): fallas de fondo, fotos y decisiones de pendientes

En staging hasta el **PR 64** (versión `af5038d`, migraciones hasta la **0660**). El **PR 65** (g1, `0670` y `0671`) queda en revisión; siguiente migración libre **0672**. No existen 0601, 0606–0629, 0631–0639, 0644–0649, 0651–0659 ni 0661–0669.

- **PR 62** — varios pendientes del mismo tipo (q1, `0605`): `pendiente_envios` con clave de envío contra el doble toque.
- **PR 63** — fallas de fondo:
  - nombre del paciente en el teléfono (c1/c1b): nombre corto en dos renglones;
  - versión nueva (v1): `/api/version`, recarga sola en momento seguro, ningún error mudo en acciones;
  - resultados en completados (t1, `0630`): valor capturado visible y «Desde el último pase»;
  - protocolo (r1, `0640`–`0642`; r2, `0643`): laboratorios fuera de rango solo avisan; «Programar sin protocolo / de urgencia» para jefe y médicos de base con motivo obligatorio; material de osteosíntesis termina en «Material solicitado»; la VPA cerrada no renace.
- **PR 64** — laboratorio especial pide resultado y curación suelta ofrece foto (u1, `0650`); evolución de fotos, visor único y cuota de 150 archivos / 60 MB por paciente (f1, `0660`); ancla del viewport para la barra de menú en la app instalada (b1).
- **PR 65** — la VPA se cierra solo con su resultado, curación sin foto dice «Hecho», resultado tardío del laboratorio especial (g1).

Reglas de programación decididas por Ángel (origen: `docs/especificacion/origen/fallas-de-fondo-6-dic.md`):

- Camino normal: bloquean protocolo incompleto o vencido, VPO/VPA «no apto» y paciente grave. Los laboratorios fuera de rango solo avisan.
- Camino 2, «Programar sin protocolo / de urgencia»: única forma de saltarse el protocolo; solo jefe y médicos de base; motivo obligatorio; marca «Sin protocolo completo».
- «Programado» no retrocede por laboratorios nuevos: sale una burbuja que se puede cerrar, «Se sugiere reprogramar: motivo».
- PIN: tope de 7 días, sin aviso; la regla de PIN obvios es solo para el jefe.

Lecciones para el orquestador:

- Exigir a cada escritor la suite e2e **completa** (una parcial dejó pasar la regresión de r1).
- Toda tabla nueva de `public` se clasifica en `supabase/demo/vaciar-pacientes.sql` y se corre `scripts/probar-vaciar.sh`.
- La numeración de migraciones respeta el orden de envío: staging rechaza un número menor después de uno mayor.

Sin verificar (falta dispositivo real o el bloque de Quirófano): estado «Programado» y su burbuja, recarga automática en la app instalada, barra de menú del iPhone tras girar, salto de la lista al escribir en «Agregar pendiente», interruptor en iPad, imprimir en Edge y en iPad, tiempo real con dos dispositivos. Quedan 14 objetos huérfanos de Storage en staging.

Preguntas abiertas para Ángel (g1): la misma regla de «solo con resultado» para la VPO; texto «Capturar valoración»; quitar el aviso naranja en las series «otro» y «transfundir» sin foto; agregar resultado a pacientes ya egresados.

## Estado al 7 dic (madrugada): cierre de construcción de Piso

En staging: **PR 65** (g1) y **PR 66** (versión `cb7ebb3`, migraciones hasta la **0690**; siguiente libre **0691**; no existen 0673–0679 ni 0681–0689).

- **PR 66** — la VPO se cierra solo con su resultado y las vueltas de series «otro» y «transfundir» dicen «Hecho» (h1, `0672`); historial de censos por día, copia congelada a las 7:00, solo jefe, en «Censos anteriores» (k1, `0680`); en vivo en censo, ficha, pase, modo pendientes, pendientes de hoy, resumen y tablero (l1, `0690`).
- Decidido por Ángel: no se construye el resultado tardío para egresados; el historial no reconstruye días anteriores.
- Pendiente de Ángel: cuánto tiempo se conservan las copias del censo (hoy, para siempre); aviso naranja en pendientes sueltos «otro» nacidos de una valoración; las decisiones menores de los reportes h1, k1 y l1.
- Lección: las pruebas SQL que tocan `realtime` se corren también con `npm run supabase:local` + `npm run supabase:probar` (el Postgres pelado usa un sustituto con otros tipos).
- Con esto Ángel da por cerrada la construcción de Piso; faltan solo sus pruebas en dispositivo real.

## Estado al 9 dic: censos (exportar, depurar, límite) y tarjeta del pase en staging

En staging: **PR 67** (versión `e5ee33b`, migraciones hasta la **0700**; siguiente libre de Piso **0701**; no existen 0692–0699). Quirófano se lleva en otra sesión («Argus · Quirófano: diseño y construcción»): rama `quirofano`, migraciones desde la **0800**, no toca Piso.

- **m1 (`0691`)** — Censos anteriores: exportar un día (PDF), exportar mes o año (un ZIP por mes, un PDF por día), depurar con candados (jefe titular, periodo completo ya exportado, PIN y «DEPURAR», nunca los últimos 12 meses, registro permanente) y límite de almacenamiento (500 MB de fábrica; avisa al 80 % y al 100 %; la copia diaria nunca se deja de tomar). Depurar es la única excepción a «sin delete desde la app», decidida por Ángel el 8 dic. Sin aviso naranja en los «otro» que nacen de una valoración.
- **n2 (`0700`)** — Tarjeta del pase: «Evidencia reciente» (Rx de la lesión, Rx de control más reciente, última foto de cada serie con «falta hoy», lo subido desde el último pase de cualquiera del servicio) con el visor único; lista completa de pendientes con desplazamiento (prioritarios arriba, luego lo más reciente), sin «y N más · abrir ficha»; «Lo último» completo en iPad/computadora y 2 renglones en teléfono. Maqueta: `docs/especificacion/origen/maquetas/tarjeta-del-pase.html`.
- **o1** — causa de raíz de dos fallas e2e: el pase del teléfono se remontaba al hidratar (portal al `body`); el aviso «Sin conexión en vivo» vivía dentro de la escena transformada.

Pendiente:

- Defecto conocido sin arreglar (o1): lo que otra persona cambia entre que se pinta una pantalla y que el canal en vivo queda suscrito no llega hasta el siguiente cambio (`useEnVivo` solo se pone al día al reconectar). Ángel decide si entra en la siguiente tanda.
- Intermitentes con carga, ajenas: `impresion-fiable:514`, `modo-pendientes:214`, `pase-de-visita:185`.
- iPad vertical (820 px): «Visto ›» de la tarjeta del pase se recorta a la derecha (n2 lo vio, sin comparar contra antes).
- Decisiones menores de los reportes m1 y n2 sin objeción de Ángel.

## Estado al 9 dic (madrugada): en vivo al suscribir e histórico de laboratorios en staging

En staging: **PR 68** y **PR 69** (versión `479587f`, migraciones hasta la **0710**; siguiente libre de Piso **0711**; no existen 0702–0709).

- **q2 (`0701`)** — la pantalla recuerda la huella con que se pintó y, al quedar suscrita, reconectar, volver a la pestaña o en el sondeo de respaldo, se pone al día una sola vez (`src/lib/en-vivo/al-dia.ts`). Huella sin huecos: conteo y suma de versiones por tabla, incluidos los archivos listos. Cierra el defecto que dejó anotado o1. Arregladas `modo-pendientes:214` e `impresion-fiable:514`.
- **r3 (`0710`)** — histórico de laboratorios por internamiento (gráfica, tabla e impresión) desde la ficha y la tarjeta del pase; INR, TTPa, creatinina, PCR y procalcitonina con renglón propio; Jefatura → Servicio → «Rangos de laboratorio» (rangos, cortes, unidad de la PCR y los 5 laboratorios del pase). Decisiones de Ángel en `docs/especificacion/origen/historico-de-laboratorios.md`.
- Prueba `historial-de-censos:147`: acepta «Tomado tarde, el <día> a las…» cuando corre pasada la medianoche de Mérida.

Pendiente:

- Intermitente sin causa confirmada: `pase-de-visita:185` / `:327` (Esc durante un refresco en vivo a veces vuelve al pase); `tarjeta-del-pase:504` falló una vez con carga.
- Decisiones del reporte r3 sin confirmar por Ángel (creatinina con un solo rango; extremos del rango cuentan como normales; los 5 del pase solo cambian la tarjeta; PCR vieja sin unidad va solo a la tabla).

## Estado al 9 dic (mañana): glucosa en tres bandas en staging

En staging: **PR 70** (versión `c4827c0`, migraciones hasta la **0711**; siguiente libre de Piso **0712**).

- **s1 (`0711`)** — glucosa decidida por Ángel el 9 dic: menor de 60 rojo «hipoglucemia»; 60–125 normal; 126–190 amarillo de alerta (no bloquea ni genera pendiente); mayor de 190 rojo «descontrol metabólico» y no operable (el corte baja de 200 a 190, un solo número). El amarillo se ve en gráfica, tabla, impresos, ficha, censo y pase. El pase usa ahora los cortes del servicio.

Pendiente:

- `e2e/residentes-guardias.spec.ts` (5 pruebas de la entrega de guardia) falla si corre entre las 05:00 y las 07:00 de Mérida: depende de la hora real. Hasta arreglarlo, no abrir PR en esa ventana.
- Decisiones del reporte s1 sin confirmar por Ángel.

## Estado al 10 dic: Acceso cerrado (rama `acceso-cierre`, sin push)

Rama `acceso-cierre` desde `origin/acceso`: migraciones **0800–0815** (siguiente libre de Acceso **0816**; Quirófano empieza en 0850). Reporte: `docs/estado/reportes/acceso-cierre.md`; plan con lo que cambió al construir: `docs/propuestas/acceso-plan-tecnico.md` §9.

- Entrada por hospital (`/h/<código>` → `/entrada`: nombre + PIN de 6, huella o código), primer ingreso con foto, Mi acceso, Jefatura › Accesos con hoja de códigos, colegiada y moderador, transición de los enlaces personales.
- Cierre: «Venció el …» y tope de equipos del servicio (0814); rotación de la pimienta de punta a punta (0815); respuestas parejas en `/entrada`; freno por IP en todo lo público; pantallas de acceso sin caché compartida ni Referer; capturas en WebP (46 → 9 MB).

Pendiente antes de producción: `ACCESO_PIMIENTA` en Vercel (producción y preview, distintas), código del hospital de cada unidad en `privado.codigos_hospital`, fecha real de fin de los enlaces por servicio (`privado.transicion_acceso`, hoy + 30 al aplicar 0808) y prueba en iPhone/Safari.

## Estado al 10 dic (tarde): Acceso con Telegram, códigos de 4 y Proveedores (rama `acceso-proveedores-pantallas`, sin push)

Desde `origin/acceso`: migraciones **0816–0820** (siguiente libre de Acceso **0821**). Reporte:
`docs/estado/reportes/acceso-telegram-proveedores.md`; especificación al día:
`docs/especificacion/acceso.md`; plan técnico §9.1–§9.5.

- Códigos de alta y de PIN nuevo de 4 números, atados a la persona y anulados al quinto fallo; PIN de 6 definitivo para todos.
- Teléfono por persona, envío por Telegram Gateway, compartir a mano y hoja de respaldo; formulario por persona con «Revisa antes de enviar».
- Proveedores de material: grupo aislado con `/proveedor` (lo llena Quirófano), en Jefatura › Accesos (lista propia, «Agregar proveedores», «Cambiar datos», baja) y en Dispositivos (0820).
- «Entregar códigos a los N que faltan» en el contador; acceso estandarizado (todos entran igual).

Pendiente antes de producción: `ACCESO_PIMIENTA`, `TELEGRAM_GATEWAY_TOKEN` (cuenta y saldo), código del hospital por unidad, fecha real de fin de los enlaces por servicio y prueba en iPhone/Safari. Por preguntar a Ángel: el PIN de 4 de la cuenta del jefe (0597) frente a «Dejen todo en 6».

## Estado al 11 dic: ficha plegable y laboratorios por pendiente en staging

En staging: **PR 74** (u1) y **PR 76** (t1), versión `c64fc6d`. Migraciones aplicadas hasta la **0962**. Antes entraron Acceso (0800–0827) y Quirófano (0850–0954) desde sus propias sesiones; los números de Piso se piden a Quirófano en el momento (regla real: quien sube después lleva número mayor que lo último aplicado; Quirófano reserva 0970–1069).

- **u1 (sin migraciones)** — en la ficha, «Protocolo prequirúrgico» y «Pendientes» se pliegan como «Más», con resumen; se recuerda por dispositivo y para todos los pacientes.
- **t1 (`0960`–`0962`)** — pendiente «Laboratorio» con estudios marcados que capturan números en `laboratorios`; **Hb menor de 10** (corte `hb_baja`) o glucosa mayor de 190 sacan del «listo» con motivo y regresan solos; «Programar de todos modos» para jefe y médicos de base; aviso al ya programado; «Valorar transfusión» con cualquier Hb menor de 8. Contrato con Quirófano: llave `labs_alterados` y `app.labs_alterados_de`.
- Regla de trabajo dicha por Ángel el 11 dic: una sola pasada por escritor, con criterios de éxito y de terminado escritos en el encargo; solo se corrige si falla una comprobación o un criterio, máximo una vuelta; sin ciclos de auditoría.

Pendiente:

- Quirófano debe aceptar `labs_alterados` en su `fn_programar` y pintar el letrero (su siguiente tanda).
- Encargos de Quirófano para Piso: `docs/estado/reportes/i4-integracion-etapa3.md`, sección «Encargos a Piso»; presentarlos a Ángel antes de construir.
- Ajenas: `acceso-entrada:247` («PIN obvio») falló en local del escritor; `pase-de-visita:327` intermitente; `residentes-guardias` entre 05:00 y 07:00 de Mérida.

## Anotado por Ángel el 13 dic (sin construir; revisar el flujo con él)

- Paciente **programado para cirugía al día siguiente**: sus pendientes de preparación (indicar ayuno, suspender anticoagulantes, preparar para quirófano, cruzar paquetes si se pidieron) deben generarse **solos** y aparecer en el **modo pendientes**. Hoy parte existe, pero en el modo pendientes no salen, y se pueden olvidar. Falta revisar qué está construido, dónde se muestra y qué corresponde a Piso y qué a Quirófano.
- Precisión de Ángel (13 dic): no es solo el modo pendientes. Deben ser **pendientes automáticos reales del paciente**: aparecen en la sección «Pendientes» de su ficha (y por lo tanto en censo, pase y resumen, como cualquier pendiente) **y** en el modo pendientes para que se hagan.
- Defecto reportado por Ángel (13 dic), **sin analizar**: un paciente en prealta egresado directamente desde el censo («Egresar paciente» → «por mejoría» → «Egresar ahora») no se cuenta en los egresos de la guardia («Cómo va la guardia» sigue en 0 egresos) y no queda registrado en ningún lado que egresó. Pendiente: analizarlo con él antes de construir.
- Defecto reportado por Ángel (13 dic), **sin analizar**: entrega de guardia (guardia del viernes, entrega a la guardia A). Un paciente ingresó por urgencias, se operó de urgencia en la guardia, amaneció en prealta y Ángel lo egresó por mejoría durante el día. En la entrega de guardia no aparece ninguna cirugía, ningún posoperado, ninguna prealta ni ningún egreso. Lo que Ángel espera: la cirugía de urgencia y el posoperado de esa guardia deben salir; el paciente que amaneció en prealta debe salir aunque se haya egresado durante el día; los egresos solo sería correcto que no salgan si corresponden a la guardia previa (hay que aclarar a qué guardia se atribuye cada egreso). Va ligado al defecto anterior (el egreso directo no quedó registrado). Pendiente: revisar el flujo con él antes de construir.
- Pedido por Ángel (15 dic), **sin construir**: cuando un paciente posoperado regresa a piso, su ficha no dice en ningún lado que fue operado. Debe agregarse una sección «Operado» con el día y el procedimiento. Revisar junto con los encargos de Quirófano (de dónde sale el dato de la cirugía cerrada).
