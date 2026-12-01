# Gestor Directivo — reglas para quien escribe código aquí

Lee primero `AGENTS.md` (Next.js 16 cambió convenciones; consulta `node_modules/next/dist/docs/`).

- **Idioma:** interfaz, nombres de tablas, columnas, funciones de dominio y commits en español.
- **Referencia:** alcance en `docs/planes/`, decisiones técnicas en `docs/auditoria/` (AUDITORIA, MODELO-DE-DATOS, BACKLOG). La Parte XI del plan maestro manda.
- **Detalles finos del chat de planeación:** `docs/especificacion/origen/` (quirúrgico y administrativo, con el origen de cada punto: lo que dijo Ángel, lo aceptado, lo descartado y lo que no se habló). Lectura obligatoria antes de diseñar, maquetar o construir cualquier parte de esos bloques: nada de lo que Ángel dijo ahí se omite ni se contradice sin preguntarle, y lo marcado «Descartado» no se construye. La especificación final de cada bloque queda en `docs/especificacion/<bloque>.md`.
- **Frontera legal:** prohibido cualquier submit automático, scraping o integración con PHEDS u otro sistema del IMSS.
- **Datos:** solo datos de prueba ficticios. Nunca datos reales de pacientes.
- **Fricción mínima:** todo flujo de médico o residente se diseña para el menor número de toques.
- **Base de datos:** migraciones en `supabase/migrations/` numeradas; toda tabla de `public` con RLS activo y forzado; sin `delete` desde la app. Pruebas SQL en `supabase/tests/`. Base local: `npm run bd:todo` (usa `BD_LOCAL=<nombre>` para no chocar con otro escritor).
- **Listo para varias unidades (reglas desde hoy; detalle en `docs/propuestas/multiunidad-auditoria-*.md`):**
  - Toda tabla nueva lleva `unidad_id` y `servicio_id` obligatorios, con llave compuesta a `servicios` y a sus padres; toda política filtra por `app.servicio_id()` o `app.unidad_id()`, nunca `using (true)`.
  - Todo `unique` del mundo real y toda clave de idempotencia incluyen servicio o unidad.
  - Toda función `security definer` obtiene el servicio de la sesión en su primera línea y filtra por él en cada búsqueda; la unidad o el servicio nunca vienen del cliente (URL, parámetro, campo oculto).
  - Nada de "el único" hospital o servicio: sin `limit 1` sobre servicios ni configuraciones de una sola fila. Las tareas programadas van servicio por servicio.
  - Ni un `'America/Merida'` nuevo: usar `ZONA_HORARIA`/`fechas.ts` en la app y una función que reciba el servicio en SQL.
  - Nada de `"use cache"`, `cacheTag` ni `unstable_cache` sobre datos.
  - Función nueva en `privilegiado/`: sin ids libres; primero comprueba la sesión, luego actúa la clave.
  - Cada prueba SQL nueva siembra dos unidades y comprueba que la vecina no ve ni toca nada.
- **Clave de servicio de Supabase:** solo dentro de `src/lib/servidor/privilegiado/`.
- **Diseño:** tokens y movimiento según la skill `apple-design` (`.claude/skills/apple-design/`).
- **Verificación antes de entregar:** `npm run lint`, `npm run tipos`, `npm run pruebas`, `npm run build` y, si tocaste SQL, `npm run bd:todo`.
- **Secretos:** nunca en el repo (es público).
