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

## Estado al 30 nov (cierre de la primera prueba real)

`develop` contiene los PR 1–15; staging (Vercel Preview + Supabase) tiene las migraciones hasta 0139. Ángel ya instaló (`/instalar`), creó su cuenta de jefe con passkey y probó desde computadora e iPhone. Dirección de staging: `gestor-directivo-git-develop-ancona31s-projects.vercel.app` (la protección de despliegues de Vercel está apagada; `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGENES` apuntan a ese alias).

Construido y desplegado el 30 nov:

- PR 9: complemento diagnóstico (`CÓDIGO - Complemento`), pantallas finales que esperan el toque, orientación de fotos, transiciones en el compositor, decisiones de la entrevista 3 (0092–0096, 0100–0101).
- PR 10: privilegios explícitos del servidor (0102; la nube no da privilegios implícitos a `service_role`, causa del 42501 al guardar adjuntos), errores de guardado siempre visibles, mensaje de sesión nueva sin huella, acabado visual igual a las maquetas.
- PR 11: navegación por bloques, tablero del servicio como inicio del jefe, Configuración en el engrane (solo existe el bloque Piso; los demás quedan ocultos).
- PR 12: recorte del documento tras la foto y foto al completar VPO/VPA/ECG (0120); el CI instala WebKit.
- PR 13: tema del modo claro por persona, con cuatro temas, intensidad y apariencia (0130); de fábrica el Actual.
- PR 14: temas oscuros en pareja (cada tema trae claro y oscuro), PDF sin márgenes, estudios de imagen completos por omisión, historial de pendientes con el protocolo siempre a la vista (0135–0136), pruebas independientes de la hora (`scripts/bd-reloj.sh` y job `base-de-datos-horas`).
- PR 15: radiografía de la lesión en el protocolo, Rx de control automática al quedar realizada una cirugía y siempre visible, antigüedad de los pendientes (0137–0139).

Maquetas (artifacts y `docs/maquetas/`): interacciones https://claude.ai/artifact/UL4AgRXnEY9rib3FTwrnQn, censo https://claude.ai/artifact/HYLbeEibDp7a9Avzn28fu9, Hoy en el piso y salidas https://claude.ai/artifact/Vy2n5CssEdNqPqNnuqQqWR, ingreso https://claude.ai/artifact/SvDCLiuewUBVdHQToJF5sX, navegación por bloques https://claude.ai/artifact/StKJUoEba8WJxgCQYHWA9N (aprobada), color en claro https://claude.ai/artifact/4PhM6Ab6TkV3Ztkq5D1zi4 (se volvió tema por usuario), color en oscuro https://claude.ai/artifact/9XDfBKSJHndrbjMWsNntR9 (pendiente de decisión).

Decisiones: `docs/decisiones/`. Reportes de cada escritor con su "Requiere decisión": `docs/estado/reportes/`. No hay escritores corriendo. Los escritores no pueden hacer `git push`: el orquestador integra sus ramas locales con `git merge --no-ff` y empuja `foundation`.

Autorización permanente de Ángel: fusionar `foundation` → `develop` con lote completo y CI en verde, sin preguntar. No aplica a `main`.

## Siguiente

1. Resultado de la prueba de Ángel en iPhone: guardar adjuntos, foto en espejo, fluidez de transiciones, recorte con el dedo, memoria con fotos grandes, vidrio. Nada de esto se pudo verificar sin iPhone real.
2. Decisiones abiertas de Ángel (abajo) y lo que resulte de ellas.
3. Estandarizar en entrevista el bloque quirúrgico y el administrativo (incluye indicadores e historial del paciente) antes de construirlos; al existir, aparecen en el selector de bloques.
4. Vistas de tarjetas y tablero del censo; embudos "estado" y "programar" (hoy "Próximamente").
5. Telegram al final: propuesta a fondo; compartir adjuntos con aviso de privacidad.

Notas de operación:

- El contenedor comparte memoria: el build en el checkout del orquestador suele morir (137) con escritores corriendo; apoyarse en el build del escritor y el CI. vitest con `--maxWorkers=3`.
- Cada escritor usa su propio Supabase (proyecto, puertos y carpeta propios) y lo detiene por nombre; si Docker muere, reiniciar `dockerd`.
- Migraciones: numerar siempre después de la última aplicada en staging (0139) y reservar rangos distintos a escritores en paralelo. `bd.ts` se regenera, no se fusiona a mano.
- La nube no concede privilegios implícitos: todo acceso necesita `grant` explícito o función security definer; la guarda 16 de `999_guardas_globales.sql` lo exige en local y en CI.
- No empujar a `foundation` mientras corre el CI de un PR abierto: lo reinicia.
- Tras cada despliegue: `npm run humo -- https://<alias>` y leer el registro de "Migraciones a staging".
- El CI no tiene lo que tenga la máquina del escritor: toda herramienta de sistema que usen las pruebas (WebKit, poppler/pdftoppm, PostgreSQL 16 con libfaketime) se declara en `ci.yml`. Pedir al escritor que la declare en su entrega.
- Pruebas intermitentes vistas (actúan antes de que el cliente hidrate o termine de animar): `recorte-fotos` WebKit-iPhone (espera alargada), `navegacion-bloques:50` (atajo antes del escuchador de teclado) y `jefatura` «cada persona tiene su enlace». Si se repiten, investigar causa raíz.
- GitHub: usar `gh api` (REST); para fusionar, `gh api -X PUT repos/Ancona31/gestor-directivo/pulls/<n>/merge -f merge_method=merge`.

## Pendientes de Ángel

- Probar en iPhone lo desplegado: PDF sin orillas, recorte con el dedo y fotos grandes, historial de pendientes, radiografías, temas (claro y oscuro), fluidez de transiciones, vidrio.
- Posquirúrgico sin protocolo: ¿también debe nacer la radiografía de la lesión, o basta la de control?
- Deshacer reinicia la antigüedad del pendiente: ¿conservar la fecha de nacimiento original?
- Pendientes muy viejos: ¿antigüedad en negritas a partir de unos 3 días?
- Turnos: ¿permitir "24:00" como cierre? (hoy nadie puede atender de 23:59:00 a 23:59:59).
- Al reabrir el enlace personal en el mismo teléfono: ¿registrar la huella otra vez (como está) o heredarla? "Cerrar sesión" del personal bloquea en vez de desconectar: ¿correcto?
- Confirmar criterios del orquestador: complemento obligatorio y código CIE-10 para "Después"; azul de enlaces más oscuro; recorte de cuatro esquinas; Acero oscuro (el más parecido al Actual).
- Decisiones menores de los reportes (`docs/estado/reportes/`), E-02 y E-21; residencia de datos antes de producción (staging está en us-east-1).
- Probar el censo impreso en la impresora real. Insumos: Exceles de contratos, manual de indicadores, usuarios de Telegram, dominio para correo.

Para el bloque de Quirófano ya está decidida la regla de cirugías sin hora de salida (tope de 6 h configurable): `docs/decisiones/2026-11-30-cirugias-sin-salida.md`.

## Descartado (no retomar)

- Propuestas de Claude Design del censo impreso (lienzo "Rediseño del censo").
- Tinte lila de fila; columna "Plan del médico de base"; tabla de pacientes de otra sede.
- Laboratorio de diseño dentro de la app y videos.
