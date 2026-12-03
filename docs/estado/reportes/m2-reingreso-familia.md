# m2 · Reingreso por familia: aviso por agregado y cambio de régimen

Rama `m2-reingreso-familia` (desde `origin/foundation` f509d53, que trae
`docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md`). Migración 0445. Solo el embudo de
ingreso.

Lo dicho por Ángel (sección «Reingreso» de la decisión del 3 dic):

- El número de afiliación es **por familia** (5 a 8 personas); el agregado distingue a cada una.
  «Es otro paciente con este número» es un camino normal.
- **Avisar** cuando el número ya tiene pacientes con otro agregado, para que no se teclee mal.
- **Cambio de régimen** (muy raro): preguntar «¿Es la misma persona?» y, si lo es, actualizar sus
  datos en lugar de crear otra.

## 1. Flujo

| Paso | Qué ve | Toques |
|---|---|---|
| **NSS** con familia | Como en m1: la lista de los del servicio con ese número y «Es otro paciente con este número» | igual |
| **Agregado** (tras «Es otro paciente») | Debajo del campo, la tarjeta «Ya hay N pacientes con este número»: cada uno con su **agregado** (primero, en monoespaciada: es lo que se compara con la cartilla) y su **nombre** | igual |
| ↳ agregado sin parecido (otro familiar) | «Continuar», como siempre | **0 de más** |
| ↳ agregado casi igual al de alguien | En lugar de «Continuar»: **«¿Es la misma persona?»** con «Sí, es *Nombre*» (guardado con *1M1970OR* · se usan sus datos) y «No, es otra persona» (paciente nuevo con *1M1970PE*) | **0 de más**: «No» ocupa el lugar de «Continuar»; «Sí» además se salta el nombre |
| ↳ agregado idéntico | Se reconoce solo (m1) | igual |
| **Resumen** con paciente que ya existe → renglón Agregado | «Actualizar el agregado» (solo desde aquí) | acto deliberado |

### «Casi igual» (misma persona probable)

`agregadosParecidos` en `flujo-ingreso.ts`, ambos agregados válidos y distintos:

- mismo sexo y mismo año (cambió el primer número o el régimen: 1M1970OR ↔ 1M1970PE, 3M1970OR);
- o un solo carácter distinto (1M1970OR ↔ 1M1971OR);
- o dos vecinos invertidos (1M1970OR ↔ 1M1907OR, el ejemplo del reporte m1).

El idéntico no pregunta: ya se reconoce solo. Un hijo de otro año y sexo no pregunta nada.

### «Sí, es la misma persona»

- Se usa el **registro guardado**: su nombre, su agregado guardado, sexo y fecha de nacimiento. No
  se pregunta el nombre. Es reingreso si egresó antes.
- Lo que se tecleó **no cambia nada**: queda solo como propuesta para «Actualizar el agregado».

### Cambio de régimen: «Actualizar el agregado»

Igual que «Corregir el nombre» (m1): exige intención y nunca es accidental.

- Solo se abre desde el renglón **Agregado** del resumen, y solo con un paciente que ya existe
  (con uno nuevo, ese renglón sigue llevando al paso del agregado).
- Muestra «Guardado: 1M1970OR. Cámbialo solo si su agregado cambió, por ejemplo de régimen. Queda a
  tu nombre.» y el campo, propuesto con lo que se tecleó antes de «Sí» (o con el guardado).
- **«Guardar el agregado nuevo»** está desactivado hasta que el texto sea válido, distinto del
  guardado y **no sea el de otro familiar** (dice «2F1974OR es de *Nombre*: es otra persona.
  Elígela desde el NSS.»).
- «Dejar el agregado guardado», Atrás o «Ir al resumen» no cambian nada. Volver a escribir en el
  campo quita lo guardado antes: hay que tocar el botón otra vez.
- El resumen lo dice: «1M1970PE · Actualizado · guardado: 1M1970OR», y la ficha de arriba muestra el
  nuevo.
- No vuelve a preguntar valoraciones ni nada: la persona y su edad son las mismas.

Otro agregado distinto que **no** es la misma persona se resuelve como antes: desde el NSS, «Es otro
paciente con este número».

## 2. Base (0445)

- **`public.pacientes_agregados_cambiados`**: una fila por cambio con `unidad_id`, `servicio_id`,
  paciente, NSS, agregado anterior y nuevo, clave de idempotencia, **`cambiado_por`** (persona
  declarada) y **`cambiado_en`**.
  - Llaves compuestas a `servicios`, `pacientes (id, unidad_id)` y `personal (id, servicio_id)`.
  - `unique (servicio_id, clave_idempotencia)`.
  - RLS activo y forzado; solo lectura de su servicio (`app.servicio_id()`); sin insert, update
    ni delete desde la app; inmutable (`app.impedir_cambios`); auditada.
- **`app.fn_actualizar_agregado(clave, nss, agregado, agregado_nuevo)`**, `security definer`:
  - primera línea, el servicio de la sesión (`app.exigir_captura()`); la unidad y la persona, de la
    sesión;
  - solo un paciente de la unidad que es del servicio o tuvo un internamiento no anulado en él (la
    misma regla de «Corregir el nombre»); si no, 42501;
  - valida el agregado nuevo (formato, año no futuro, distinto del guardado);
  - **nunca pisa a otro familiar**: si el nuevo ya es de otra persona con ese NSS, 23505 con
    mensaje claro;
  - repetir la clave devuelve «repetida» y no repite nada.
- El cambio en `pacientes` queda además en su auditoría (0014), con quién y cuándo.

### Por qué una función aparte y no un parámetro de `fn_ingresar_paciente`

- Otro escritor trabaja en paralelo en valoraciones. Volver a redefinir `fn_ingresar_paciente`
  (300 líneas) arriesgaba que una migración pisara en silencio la otra.
- La app la llama justo antes del ingreso (`ingresarPaciente` en `operaciones.ts`), con **la misma
  clave del ingreso**: cada tabla la guarda por servicio, así un reintento no repite el cambio y el
  ingreso usa el agregado nuevo.
- Si el cambio se guarda y el ingreso falla, el agregado ya quedó actualizado. Es lo que el usuario
  pidió a propósito; el reintento sigue con la misma clave.

## 3. Multiunidad

- La prueba `445_agregado_actualizado.sql` siembra dos unidades con **el mismo NSS y agregado**.
- La vecina no ve el registro de A. No puede cambiar el agregado del titular de A ni el de su
  esposa: para B no existen, 42501.
- Su propio paciente (otra persona, en B) sí lo puede cambiar, y A sigue igual.

## 4. Qué cambió

| Archivo | Qué |
|---|---|
| `supabase/migrations/0445_agregado_actualizado.sql` | Tabla del registro y `app.fn_actualizar_agregado` |
| `supabase/tests/445_agregado_actualizado.sql` | Nueva, dos unidades |
| `supabase/tests/999_guardas_globales.sql` | La función nueva en la lista blanca de ejecución (`{authenticated}`) |
| `src/tipos/bd.ts` | Regenerado con `npm run tipos:bd` |
| `src/lib/datos/censo/operaciones.ts` (+ prueba en `censo.test.ts`) | `agregadoNuevo`: primero el cambio, luego el ingreso con el nuevo |
| `src/componentes/censo/ingreso/flujo-ingreso.ts` (+ prueba) | `agregadoNuevo` y `actualizarAgregado` en los datos; `agregadosParecidos`, `familiarParecido`, `agregadoDe`, `agregadoNuevoOk`; `conocerPaciente` guarda lo tecleado como propuesta; el plan manda `agregadoNuevo` solo con el botón |
| `src/componentes/censo/ingreso/EmbudoIngreso.tsx` | La familia del NSS; la tarjeta «Ya hay N…»; «¿Es la misma persona?»; el paso «Actualizar el agregado»; el resumen y la ficha con el agregado nuevo |
| `e2e/reingreso-por-familia.spec.ts` | Nueva: los dos caminos |
| `docs/especificacion/censo.md` §3 | La regla |
| `docs/capturas/m2-reingreso-familia/` | 8 capturas, 390 y 1280 |

## 5. Resultados (reales)

Con `BD_LOCAL=m2_reingreso` y Supabase propio (API 56821, BD 56822, app 3851).

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin avisos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 102 archivos, 1075 pruebas |
| `npm run build` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos, aislamiento |
| `npm run formato:verificar` | ✓ |
| `BD_LOCAL=m2_reingreso npm run bd:todo` | ✓ 94 pruebas (incluida `445_agregado_actualizado.sql`) |
| `e2e/reingreso-por-familia.spec.ts` | ✓ 3 (390 y 1280 «Sí» + actualizar; 390 familiar nuevo y «No») |
| e2e completo, Chromium, `--trace off` | 333 pasan, 124 omitidas (capturas y mediciones que piden su variable), 1 falla, 20.5 min. La falla: `formatos-imprimibles.spec.ts` «completar Hb posquirúrgica → Imprimir solicitud», tiempo agotado esperando la descarga del PDF. Ajena al ingreso; corrida sola, las 4 de ese archivo pasan. La tomo por intermitente |

### Las e2e nuevas

- **390 y 1280 · «Sí» y cambio de régimen:**
  - «Es otro paciente» → la familia a la vista (titular y beneficiaria, con su agregado);
  - teclea 1M1970PE → «¿Es la misma persona?», sin «Continuar»;
  - «Sí» → no pregunta el nombre; el resumen dice «Reingreso» y sigue 1M1970OR;
  - renglón Agregado → «Actualizar el agregado» con 1M1970PE propuesto;
  - 2F1974OR (de la beneficiaria) desactiva el botón y lo explica;
  - «Guardar el agregado nuevo» → el resumen y la ficha dicen 1M1970PE;
  - en la base: la misma persona con 1M1970PE, dos internamientos y reingreso, sin otro paciente,
    y el registro con quién (el residente) y cuándo.
- **390 · familiar nuevo:**
  - 3M2001OR → «Continuar» como siempre, sin pregunta;
  - 3M1970OR (mismo sexo y año que el titular) → pregunta; «No, es otra persona» → «¿Cómo se
    llama?»;
  - en la base: tres pacientes con ese NSS; el nuevo sin reingreso; el titular intacto.

### Capturas (revisadas)

`docs/capturas/m2-reingreso-familia/`, a 390 y 1280:

- `01-familia`: el paso del agregado con la tarjeta de la familia;
- `02-misma-persona`: la pregunta con los dos caminos;
- `03-actualizar-agregado`: el paso deliberado;
- `04-resumen`: el renglón Agregado con «Actualizado · guardado: 1M1970OR».

A 390 todo cabe sin desplazar, con el teclado fuera. En la primera versión la ficha del resumen
seguía mostrando el agregado guardado; lo vi en la captura y lo corregí (ahora muestra el nuevo, y la
e2e lo comprueba).

## 6. Preguntas abiertas para Ángel

1. **¿Qué tan parecido pregunta?** Hoy: mismo sexo y año, un carácter distinto o dos vecinos
   invertidos. Gemelos del mismo sexo (2M2010OR y 3M2010OR) siempre preguntarán: un toque, que
   sustituye a «Continuar». ¿Bien así?
2. **El cambio de agregado queda aunque el ingreso falle después.** Fue a propósito y el
   reintento no lo repite. ¿Aceptable, o se prefiere que vaya dentro de la misma transacción del
   ingreso (habría que redefinir `fn_ingresar_paciente`, coordinado con valoraciones)?
3. **¿Quién puede cambiar el agregado?** Cualquiera que captura (residente o médico), como
   «Corregir el nombre». ¿Solo el jefe o el médico de base?
4. **El registro del cambio** (`pacientes_agregados_cambiados`) no se muestra todavía en ninguna
   pantalla; está en la base y en la auditoría. ¿Se quiere ver en la ficha del paciente?
5. **La familia** muestra solo a los del servicio (como la lista del NSS de m1). Un familiar que
   solo estuvo en otro servicio de la unidad no aparece (pregunta 3 abierta de m1).
