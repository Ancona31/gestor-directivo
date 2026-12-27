# Gestor Directivo — reglas para quien escribe código aquí

Lee primero `AGENTS.md` (Next.js 16 cambió convenciones; consulta `node_modules/next/dist/docs/`).

- **Mando:** el dueño reparte el trabajo por la sesión Project Manager. Antes de empezar, lee el índice de la rama `mando`: `git fetch origin mando && git show origin/mando:docs/mando/INDICE.md`. Mientras ahí diga «por crear», sigue como hasta ahora.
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
- **Listo para el conector MCP (reglas desde hoy; detalle en `docs/auditoria-arquitectura.md` §6):** Ángel la declaró **regla inviolable** el 27-dic-2026: todo lo que se construye debe ser compatible con el conector, y lo que no cumple no se une. Toda revisión lleva el renglón «Compatible con MCP: sí / no». El conector todavía no se construye (se hará al terminar Argus); estas reglas solo mantienen la lógica reutilizable para que otro proceso la llame sin copiarla.
  - **Capas:** nada de `.rpc(`, `.from(` ni `.storage` en `src/app/**` ni en `src/componentes/**`; la consulta vive en `src/lib/datos/` (o `src/lib/servidor/`) y la pantalla la llama. `src/lib/**` no importa de `src/app/**`, `src/componentes/**` ni `next/*`.
  - Lo vigila `scripts/verificar-capas.mjs` en el CI. Lo que ya existía está congelado en `scripts/capas-permitidas.json`, que solo puede bajar: nunca agregues entradas ni subas números para pasar el check. Si mueves un archivo que está en la lista, mueve su entrada en el mismo PR (`node scripts/verificar-capas.mjs --listar` la regenera).
  - **Forma de las operaciones:** toda lectura o escritura nueva es una función en `src/lib/` que recibe el `cliente` como primer parámetro y datos planos, y no conoce Next. La acción o la página solo crea el cliente, exige la sesión o el permiso (las guardas con cookies o `redirect`, p. ej. `exigirJefe`, `jefeDeLaPeticion`, `capturaConNombre`, se llaman desde la acción o la página, nunca desde la función de negocio), llama a esa función y hace `refresh`/`revalidatePath`/`redirect`. Nada de validación ni de lógica de negocio en la acción.
  - Si la función necesita al jefe, recibe la sesión ya armada (`sesionDeJefe(cliente)` de `src/lib/datos/jefatura/comun.ts`); la unidad y el servicio salen siempre de la sesión, nunca de un parámetro.
  - **Errores:** todo error de la base se clasifica con `src/lib/datos/errores.ts` (`codigoDeSqlstate`, o `clasificarError` si también cuentan las pistas). En código nuevo no compares SQLSTATE crudos (`"42501"`, `"P0001"`…). Cada zona traduce el código común a sus propios textos con su mapeador (como `codigoCenso` en el censo); el tipo `Resultado` de esa pieza es opcional, y lo que reciben las pantallas no cambia.
  - **Reglas y permisos:** siguen en la base (RLS y funciones `app.fn_*`). Una validación en TypeScript es cortesía para dar el mensaje antes; la regla que manda es la de la base.
- **Clave de servicio de Supabase:** solo dentro de `src/lib/servidor/privilegiado/`.
- **Diseño:** tokens y movimiento según la skill `apple-design` (`.claude/skills/apple-design/`).
- **Diseño de la app móvil (Expo):** antes de diseñar, construir o cambiar una pantalla nativa, sigue la skill `diseno-movil` (`.claude/skills/diseno-movil/`) y consulta a `experto-apple`, `experto-google` y `revisor-interfaz`. `apple-design` es solo para la web.
- **Verificación antes de entregar:** `npm run lint`, `npm run tipos`, `npm run pruebas`, `npm run build` y, si tocaste SQL, `npm run bd:todo`.
- **Secretos:** nunca en el repo (es público).
