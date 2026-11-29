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

## Trabajo en curso al cierre

| Rama | Tarea | Estado |
|---|---|---|
| `f0-11-diseno` | Rediseño iOS con Liquid Glass + PWA instalable | Integrado en `foundation` |
| `f0-pdf-plantillas` | Censo impreso compacto, a color, membrete editable | Integrado en `foundation` |
| `f0-11-diseno-v3` | Las 9 elecciones de diseño, marco de escritorio tipo macOS, ambientes sobrios, tabla densa | Integrado en `foundation` (reporte en `docs/estado/reportes/f0-11-diseno-v3.md`, capturas en `docs/capturas/f0-11-v3/`) |

Maquetas (publicadas como artifacts y guardadas en `docs/maquetas/`):

- Interacciones: https://claude.ai/artifact/UL4AgRXnEY9rib3FTwrnQn — Ángel ya eligió (ver `docs/decisiones/2026-11-28-diseno.md`).
- Censo en pantalla: https://claude.ai/artifact/HYLbeEibDp7a9Avzn28fu9 — revisada: estética 10/10, uso 6/10; ver `docs/decisiones/2026-11-29-jerarquia-visual.md`.
- Mi día y embudos de salida: https://claude.ai/artifact/Vy2n5CssEdNqPqNnuqQqWR — pendiente de revisión de Ángel.
- Embudos de ingreso: https://claude.ai/artifact/SvDCLiuewUBVdHQToJF5sX — pendiente de revisión de Ángel.

Los escritores no pueden hacer `git push`: el orquestador integra sus ramas locales con `git merge --no-ff` y empuja `foundation`.

## Integrado el 29 nov (todo en `foundation`)

- `tabla-cama-fija`: en la tabla del censo solo la cama queda fija.
- `f0-14-16`: archivos con almacenamiento privado (0018) y semilla local de datos ficticios (`npm run bd:semilla`).
- `f1-jefatura`: acceso del jefe con correo y contraseña, plantilla, rol, servicio, turnos (0030–0031).
- `f1-censo-servidor`: tablas y operaciones del censo (0040–0043), reglas en `src/lib/dominio/censo/`, envoltorios en `src/lib/datos/censo/`.
- Staging: PR 1, 2 y 3 fusionados a `develop`. Autorización permanente de Ángel para fusionar a `develop` con lote completo y CI en verde (no aplica a `main`).

Reportes de cada escritor en `docs/estado/reportes/`; cada uno trae su lista "Requiere decisión".

## Siguiente

1. Ángel recorre las maquetas de embudos; luego entrevista de decisiones (embudos de ingreso y salida, jefatura, censo en servidor) y corrección de maquetas.
2. Con los embudos aprobados: pantallas reales del censo (Mi día, ficha, embudos) sobre `src/lib/datos/censo/`, comparando captura contra maqueta. Aplicar la jerarquía visual a los componentes (`AlertaClinica` en bloque solo en momento de riesgo, sin latidos).
3. PR `foundation` → `develop` con 0018–0043 (un solo despliegue). En el panel de Supabase: exponer el esquema `app`, subir el límite de sesiones anónimas, comprobar que Storage está activo.
4. Estandarización del bloque quirúrgico y del administrativo antes de construirlos.

## Pendientes del orquestador

- Propuesta del módulo de autenticación del personal (enlace por persona, caducidad, dispositivos, qué pasa si se filtra un enlace, alta de la cuenta del jefe, recuperación, segundo factor) para decidir con Ángel en entrevista. Ver `docs/decisiones/2026-11-29-telegram.md`.
- Propuesta a fondo del módulo de Telegram (personal, avisos, bot de pacientes) — al final, con la plataforma ya diseñada. No construir antes.

- Indicadores de movimiento e historial del paciente en el servicio: incluir al estandarizar el bloque administrativo (`docs/decisiones/2026-11-29-indicadores-e-historial.md`).

## Pendientes de Ángel

- Probar el censo impreso en la impresora real (legibilidad a 5 pt y margen de 7 mm).
- Recorrer las dos maquetas de embudos (ingreso; Mi día y salidas).
- En Supabase staging: exponer esquema `app`, límite de sesiones anónimas, inicios anónimos activos.
- Color del anticoagulante: rojo (como está) o morado.
- Especificación detallada de los bloques quirúrgico y administrativo (prompt entregado).
- Decisiones abiertas de la auditoría: E-01, E-02, E-14, E-16, E-18, E-19, E-21, E-22.
- Insumos: layout de cartilla, catálogos/Exceles de contratos, manual de indicadores, usuarios de Telegram, dominio para correo.
- Confirmar: pacientes en cama de otro servicio no suman a la ocupación; una sola incapacidad abierta por paciente y tipo; presión de la "actualización diaria".

## Descartado (no retomar)

- Propuestas de Claude Design del censo impreso (lienzo "Rediseño del censo").
- Tinte lila de fila; columna "Plan del médico de base"; tabla de pacientes de otra sede.
- Laboratorio de diseño dentro de la app y videos.
