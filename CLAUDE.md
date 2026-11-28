# Gestor Directivo — reglas para quien escribe código aquí

Lee primero `AGENTS.md` (Next.js 16 cambió convenciones; consulta `node_modules/next/dist/docs/`).

- **Idioma:** interfaz, nombres de tablas, columnas, funciones de dominio y commits en español.
- **Referencia:** alcance en `docs/planes/`, decisiones técnicas en `docs/auditoria/` (AUDITORIA, MODELO-DE-DATOS, BACKLOG). La Parte XI del plan maestro manda.
- **Frontera legal:** prohibido cualquier submit automático, scraping o integración con PHEDS u otro sistema del IMSS.
- **Datos:** solo datos de prueba ficticios. Nunca datos reales de pacientes.
- **Fricción mínima:** todo flujo de médico o residente se diseña para el menor número de toques.
- **Base de datos:** migraciones en `supabase/migrations/` numeradas; toda tabla de `public` con RLS activo y forzado; sin `delete` desde la app. Pruebas SQL en `supabase/tests/`. Base local: `npm run bd:todo` (usa `BD_LOCAL=<nombre>` para no chocar con otro escritor).
- **Clave de servicio de Supabase:** solo dentro de `src/lib/servidor/privilegiado/`.
- **Diseño:** tokens y movimiento según la skill `apple-design` (`.claude/skills/apple-design/`).
- **Verificación antes de entregar:** `npm run lint`, `npm run tipos`, `npm run pruebas`, `npm run build` y, si tocaste SQL, `npm run bd:todo`.
- **Secretos:** nunca en el repo (es público).
