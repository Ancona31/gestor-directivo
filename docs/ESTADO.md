# Estado de la obra

Actualizado: 28-nov-2026 (cierre de la primera jornada). Este archivo es el punto de reanudación del orquestador: léelo primero.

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

## Estado al 30 nov

En `develop` (PR 1–7, staging con migraciones hasta 0090): cimiento completo y censo completo.

- Hoy en el piso (`/hoy`), censo (`/censo`), ficha con pestaña "Estudios y labs", embudos de ingreso (4 vías), protocolo, todos los embudos de salida, entrega de guardia.
- Módulo de acceso: cuenta del jefe con segundo factor, enlace por persona (máx. 2 dispositivos), bloqueo, PIN en la computadora del piso, jefe suplente, alertas.
- Jefatura: servicio, camas, plantilla, rol, dispositivos. Labs personalizados, adjuntos (fotos a PDF), lector de cartilla local (Tesseract; PaddleOCR opcional apagado).

En `foundation`, PR 8 abierto hacia `develop`: primer arranque (`/instalar`), recuperación del jefe (`/recuperar-jefe`), prueba de humo (`npm run humo`), migración 0091. Guía: `docs/operacion/primer-arranque.md`.

No hay escritores corriendo. Los escritores no pueden hacer `git push`: el orquestador integra sus ramas locales con `git merge --no-ff` y empuja `foundation`.

Maquetas aprobadas (artifacts y `docs/maquetas/`): interacciones https://claude.ai/artifact/UL4AgRXnEY9rib3FTwrnQn, censo https://claude.ai/artifact/HYLbeEibDp7a9Avzn28fu9, Hoy en el piso y salidas https://claude.ai/artifact/Vy2n5CssEdNqPqNnuqQqWR, ingreso https://claude.ai/artifact/SvDCLiuewUBVdHQToJF5sX.

Decisiones: `docs/decisiones/` (censo, diseño, jerarquía visual, embudos, Telegram, indicadores, ronda nocturna, acceso, salidas/labs/adjuntos, entrevista 2). Reportes de cada escritor en `docs/estado/reportes/`, con su lista "Requiere decisión".

Autorización permanente de Ángel: fusionar `foundation` → `develop` con lote completo y CI en verde, sin preguntar y en lotes (pocos despliegues). No aplica a `main`.

## Siguiente

1. Fusionar el PR 8 con CI en verde y comprobar "Migraciones a staging" (0091).
2. Primer arranque en staging con Ángel: variables en Vercel (Preview), `/instalar`, huella, prueba de humo. Falta la dirección estable de `develop` en Vercel.
3. Tablero global de jefatura (planear con Ángel).
4. Estandarizar en entrevista el bloque quirúrgico y el administrativo (incluye indicadores e historial del paciente) antes de construirlos.
5. Vistas de tarjetas y tablero del censo; embudos "estado" y "programar" (hoy "Próximamente").
6. Telegram al final: propuesta a fondo; compartir adjuntos con aviso de privacidad.

Notas de operación: el contenedor comparte memoria; el build en el checkout del orquestador suele morir por memoria (137) si hay escritores corriendo: apoyarse en el build del escritor y el CI; vitest con `--maxWorkers=3`. Cada escritor usa su propio Supabase (proyecto, puertos y carpeta propios) y lo detiene por nombre; si Docker muere, reiniciar `dockerd`. Numerar migraciones nuevas siempre después de la última aplicada en staging y en `foundation`. `bd.ts` se regenera, no se fusiona a mano; ante conflicto en `999_guardas_globales.sql`, el escritor fusiona `foundation` en su rama.

## Pendientes de Ángel

- Dirección estable de la rama `develop` en Vercel y confirmar que el despliegue está "Ready".
- Confirmar el límite de sesiones anónimas (300/h) en Supabase staging.
- Residencia de datos (¿México?) antes de producción: staging está en us-east-1.
- Probar con su teléfono: lector de cartilla y compresión de radiografías/documentos; después, elegir motor de OCR.
- Probar el censo impreso en la impresora real.
- Decisiones menores: ocultar "Anular ingreso" a quien no lo hizo; ambulancia "hay que pedirla"; hora de prealta; unidad de traslado y formato de alta voluntaria; quién recibe la entrega; listas de lateralidad, cirugía mayor y ambulancia; "cirugías de hoy"; turnos; ausencias; E-01, E-02, E-14, E-16, E-18, E-21, E-22.
- Insumos: Exceles de contratos, manual de indicadores, usuarios de Telegram, dominio para correo.

## Descartado (no retomar)

- Propuestas de Claude Design del censo impreso (lienzo "Rediseño del censo").
- Tinte lila de fila; columna "Plan del médico de base"; tabla de pacientes de otra sede.
- Laboratorio de diseño dentro de la app y videos.
