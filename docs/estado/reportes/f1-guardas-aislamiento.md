# f1-guardas-aislamiento — guardas automáticas de aislamiento por unidad

Rama local `f1-guardas-aislamiento`, desde `foundation` beaf11d. Sin migraciones, sin cambios en
`src/` de producción ni en el esquema: solo pruebas SQL y un verificador de CI. Hace cumplir desde
hoy las reglas baratas de `docs/propuestas/multiunidad-auditoria-bd.md` §7b (guardas 1, 3 y 4) y
§8 (reglas 1–3 y 6), y `docs/propuestas/multiunidad-auditoria-app.md` §8 (reglas 2 y 6). No se
construyó nada de multitenant (ni dueño, ni consola, ni políticas restrictivas).

## 1. Guardas de la base (`supabase/tests/999_guardas_globales.sql`, 17–20)

Cada guarda es una función temporal (`pg_temp.guarda_*`) que devuelve los culpables o `null`. La
misma función corre sobre el esquema real y sobre infractores sembrados (guarda 20), así que la
prueba de que detectan no es una copia de la lógica. Cada lista blanca lleva su motivo y se
comprueba al revés: una entrada cuyo objeto ya no existe falla ("… que ya no existen"), para que
la deuda se cierre al pagarse.

### 17. Pertenencia: `unidad_id` y `servicio_id` NOT NULL

Falla nombrando la tabla y qué le falta (`tabla (unidad_id no existe; servicio_id admite null)`).

| Exenta | Exige | Motivo |
| --- | --- | --- |
| `unidades` | — | Raíz: la unidad es ella misma; su política compara su `id` con `app.unidad_id()`. |
| `servicios` | `unidad_id` | Raíz del servicio: su `servicio_id` sería su propio `id`; `unidad_id` sigue obligatorio. |
| `cat_diagnosticos` | — | Catálogo CIE-10 global, sin datos de pacientes; solo cambia por migración. |
| `telegram_entrantes` | — | Lo que llega al bot: un chat desconocido no tiene servicio (con `null` nadie lo ve). Las columnas existen pero admiten null. |

Las otras 41 tablas de `public` (45 en total hoy) ya cumplen.

### 18. Únicos acotados a la unidad

Revisa todo índice único de `public` (restricción `unique`, llave primaria, índice único parcial o
de expresión; solo columnas llave, no las `INCLUDE`). Pasa sin lista blanca si:

- **a)** incluye `servicio_id` o `unidad_id`;
- **b)** incluye `id` y la llave primaria es `(id)`: un uuid ya es único y el resto es una llave
  técnica "id + padre" para llaves foráneas compuestas (`(id, estancia_id)`, `(id, paciente_id)`);
- **c)** incluye una columna que es llave foránea hacia una tabla de `public` con pertenencia
  (`unidad_id` o `servicio_id` NOT NULL, o `unidades`): la unicidad queda dentro de un padre que
  ya es de un solo servicio. Cubre "uno abierto por estancia", "una preparación por cirugía", "un
  visto por pendiente y persona", `turnos (jornada_id, numero)`, `preferencias_apariencia.personal_id`,
  etc. Una llave foránea a `cat_diagnosticos` **no** cuenta (no tiene pertenencia).

Falla nombrando `tabla.indice`. Lista blanca (deuda visible, por nombre de índice):

| Índice | Motivo |
| --- | --- |
| `baterias_laboratorio_clave_idempotencia_key` | Clave de idempotencia global (deuda: `unique (servicio_id, clave_idempotencia)`). |
| `entregas_guardia_clave_idempotencia_key` | Ídem. |
| `estancias_clave_idempotencia_key` | Ídem. |
| `laboratorios_clave_idempotencia_key` | Ídem. |
| `laboratorios_personalizados_clave_idempotencia_key` | Ídem. |
| `mensajes_salientes_clave_idempotencia_key` | Ídem. |
| `pendiente_actualizaciones_clave_idempotencia_key` | Ídem. |
| `valoraciones_clave_idempotencia_key` | Ídem. |
| `salidas_de_unidad_clave_salida_key` | Ídem (clave de la salida; llegó con 0166, después de la auditoría). |
| `salidas_de_unidad_clave_regreso_key` | Ídem (clave del regreso; 0166). |
| `personal_auth_user_id_key` | Una cuenta de Auth = una persona en toda la plataforma (deuda: presencia en varias unidades). |
| `telegram_vinculos_pkey` | Un chat = un vínculo en toda la plataforma: la llave primaria es `chat_id` (deuda). |
| `archivos_bucket_ruta_key` | Ruta única en el bucket compartido; la arma la base y empieza con el servicio. Global por diseño. |
| `unidades_clues_key` | CLUES: clave nacional del establecimiento, única por definición. |
| `cat_diagnosticos_pkey` | Catálogo global CIE-10: la clave es el código. |

Nota: la auditoría hablaba de "claves de idempotencia globales en 8 tablas"; hoy son **9 tablas
(10 índices)**: `salidas_de_unidad` (0166) trajo dos más. Quedan en la lista; la guarda impide la
siguiente.

### 19. Políticas que filtran por la unidad

Toda política de `public` debe mencionar `app.servicio_id()` o `app.unidad_id()` en **cada**
expresión que tenga (`USING` y `WITH CHECK`), y en una rama que no se pueda saltar: la expresión
deparseada se parte por `AND`/`OR` de nivel superior (respetando paréntesis y literales); en un
`AND` basta un término que filtre, en un `OR` deben filtrar todas las ramas. Así `true`,
`… OR true` y un `WITH CHECK (true)` junto a un `USING` correcto fallan; la de `pacientes` (unidad
`AND` (servicio `OR` existe estancia del servicio `OR` existe cirugía del servicio)) pasa. Falla
nombrando `tabla.política`.

| Exenta | Motivo |
| --- | --- |
| `cat_diagnosticos.diagnosticos_leer` | Catálogo CIE-10 común, sin datos de pacientes, solo lectura. |
| `sesiones_dispositivo.sesiones_leer_propia` | Compara con el `id` de la propia sesión (`app.sesion()`), que ya es de un servicio. |

**Funciones envolventes admitidas: ninguna.** Las 76 políticas restantes nombran
`app.servicio_id()` o `app.unidad_id()` directamente. Queda la tabla `politicas_envolventes`
(vacía) por si algún día hace falta: la guarda exige que el cuerpo de cada envolvente llame a
`app.servicio_id()` o `app.unidad_id()`.

### 20. Demostración

Dentro de la misma transacción, en un `savepoint` que se deshace: se crean `zz_infractora`
(servicio nullable, sin `unidad_id`, `unique (folio)`, índice único de expresión, política
`using (true)`) y `zz_correcta` (con sus dos columnas, `unique (servicio_id, folio)`,
`unique (id, estancia_id)`, `unique (estancia_id)` —que deben pasar— y `unique (diagnostico)` con
llave foránea a `cat_diagnosticos` —que debe fallar—; políticas buena, `… or true`, y
`with check (true)`). Se comprueba el texto exacto de culpables de cada guarda, y que exentar uno
lo silencia solo a él (y que exentar una tabla no dispensa las columnas que su exención exige).

## 2. Verificador de la app (`scripts/verificar-aislamiento.mjs`)

`npm run verificar:aislamiento`, dentro de `npm run verificar` y como paso del job `guardas` de
`.github/workflows/ci.yml`. Sin herramientas de sistema nuevas. Prueba:
`scripts/pruebas/verificar-aislamiento.test.mjs` (17 casos, repos de juguete en un directorio
temporal).

- **Caché compartida:** falla si en `src/` aparece `"use cache"` (y `"use cache: remote|private"`,
  con cualquier comilla), `cacheTag`, `unstable_cache` o `revalidateTag`. Busca el identificador,
  no solo la llamada: también atrapa `import { cacheTag as x }`. Sin lista blanca (hoy: cero usos).
- **`America/Merida` en `src/`:** lista congelada de 13 archivos y 20 apariciones
  (`ZONA_PERMITIDA_SRC`). Falla si aparece en otro archivo o si uno de la lista sube; si baja,
  solo avisa para que se baje el número.
- **`America/Merida` en migraciones:** solo las de número mayor que **0168** (la última existente
  hoy), y ninguna aparición. Quedan fuera, por nombre, las cinco de `f1-residentes-guardias`
  (0171–0175; `0174_guardias_funciones.sql` lo usa 5 veces). Si esa rama agrega otra (0176–0179)
  con el literal, fallará: es lo que pide la regla.

## 3. Con `f1-residentes-guardias` fusionada

Árbol desechable (`git worktree add --detach` en el directorio temporal, fusión sin conflictos de
`f1-residentes-guardias` sobre esta rama, base `guardas_fusion` recreada con 0001–0175): **las
guardas 17–20 pasan** y `verificar:aislamiento` pasa. Sus tablas nuevas (`medicos_base`,
`residentes`, `guardias`, `guardia_rotaciones`, `guardia_asignaciones`) llevan las dos columnas;
sus únicos incluyen servicio o unidad (`guardias_nombre_unico`, `medicos_base_matricula_unica`,
`residentes_matricula_unica`, `guardia_rotaciones_desde`, …) o son llaves técnicas/1:1 con
`personal` (`medicos_base_pkey` y `residentes_pkey` sobre `personal_id`, aceptadas por la regla c);
sus 7 políticas nombran `app.servicio_id()`. Ninguna violación que reportar. Árbol y base
borrados; nada se empujó.

## Verificación

- `npm run lint`: limpio. `npm run tipos`: limpio.
- `npx vitest run --maxWorkers=3`: 694 de 695. La que falla,
  `src/lib/cartilla/ocr/ocr.test.ts` ("la versión de la carpeta es la de tesseract.js
  instalada"), es del entorno: lee `node_modules/tesseract.js/package.json` por ruta relativa y el
  árbol de trabajo de esta sesión no tiene `node_modules` propio (lo resuelve del repo padre). No
  toca nada de esta rama.
- `npm run verificar`: migraciones, frontera, secretos y aislamiento en verde.
- `BD_LOCAL=guardas npm run bd:todo`: 0001–0168 aplicadas; las 47 pruebas (`.sql` y `.sh`) en
  verde, incluida `999_guardas_globales.sql` con las guardas 17–20.
- Sin build ni e2e (no se toca la app).

## Fuera de alcance (recomendaciones para después)

- Guarda §7b-1 completa: además de las columnas, la llave compuesta `(servicio_id, unidad_id) →
  servicios (id, unidad_id)`.
- Guarda §7b-5 (llaves foráneas entre tablas con pertenencia que incluyan el servicio) y §7b-6
  (funciones `security definer` sin parámetros de servicio o unidad).
- Pagar la deuda de la lista blanca de la guarda 18, empezando por las claves de idempotencia.
