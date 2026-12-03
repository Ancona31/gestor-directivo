# m1 · Cuelgue del ingreso tras «Alta voluntaria» y reingreso por afiliación

Rama `m1-reingreso-y-cuelgue` (desde `origin/foundation` 647bbe1, que trae
`docs/decisiones/2026-12-03-reingreso-y-cuelgue-del-ingreso.md`). Migración 0440.

Lo dicho por Ángel al probar en staging (3 dic):

1. **Defecto.** Alta voluntaria (llenando sus datos) → de regreso al censo → «Ingresar» → pantalla
   en blanco; hay que cerrar la app instalada. Le pasó dos veces.
2. **El NSS primero.** Si el paciente ya existe, se cargan solos sus datos. Hoy un nombre mal
   tecleado reingresaba al paciente con el nombre equivocado.
3. **El reingreso va por rol**, como cualquier ingreso. Solo se marca «Reingreso». Se quita el
   aviso «regresa con su médico tratante» y todo resto de la regla anterior. Nada de consulta
   externa.

## 1. El cuelgue: causa raíz

### Qué pasa

La app usa `cacheComponents: true` (Next 16). Con eso, Next **conserva ocultas hasta tres rutas ya
visitadas, con su estado de React y su DOM**, dentro de `<Activity>`
(`node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`). Al volver a una de ellas
con un enlace, **no la monta de nuevo**: la vuelve a mostrar tal como quedó.

El embudo de ingreso (`/censo/ingresar`) guarda en estado si la tarjeta «¿Por dónde llega?» está
abierta (`tarjeta`) y si el embudo está abierto (`abierto`). Sus diálogos son `<dialog>` nativos.
`EmbudoGuiado`, `TarjetaModal` y `TarjetaEleccion` los cierran al ocultarse y los reabren al
mostrarse, **solo si su estado dice que estaban abiertos**.

Hay dos caminos al cuelgue. Los dos piden haber pasado antes por «Ingresar» en la misma sesión de
la app, sin recargar:

- **A · Se abrió «Ingresar» y se cerró con ✕ / «Cancelar».**
  - Cuando el referente es de la misma app (lo normal en la app instalada, tras `/desbloquear` o
    el enlace `/e/…`), cerrar hace `router.back()` al censo.
  - La instancia de `/censo/ingresar` queda oculta con `tarjeta = false` y `abierto = false`.
  - Luego viene la alta voluntaria: ficha → «Más» → «Alta voluntaria» → «Por sus medios» →
    «Ya no aplican» → «Egresar», y de vuelta al censo.
  - Al tocar «Ingresar», Next **revela esa misma instancia**: ningún diálogo abierto, solo el
    fondo de la ruta. Queda una pantalla vacía con la barra «Sigue…/Deshacer» del egreso y **sin
    nada que tocar**.
  - En la PWA no hay botón atrás del navegador: hay que cerrar la app. Es justo lo que contó
    Ángel.
- **B · Se ingresó a un paciente por la app.**
  - «Ingresar al censo» → «Ir al censo».
  - Al volver a «Ingresar» aparece el **resumen del ingreso anterior**, ya confirmado, con sus
    claves de idempotencia. Confirmarlo otra vez repetiría claves ya usadas.

### Evidencia

- Reproducido con Playwright, teléfono de 390 px táctil y navegación dentro de la app sin recargar,
  en **Chromium y en WebKit** (iPhone 13).
- Sin el arreglo, la prueba nueva falla en los dos motores:
  `dialog[open]` con «¿Por dónde llega?» → `toHaveCount(1)`, recibido 0.
- En el centro de la pantalla no había diálogo: `elementFromPoint` daba el fondo vacío.
- Vi las capturas del fallo: pantalla gris, solo la barra inferior del egreso. No las guardé en el
  repo; la prueba las regenera si se revierte el arreglo.
- Por qué la alta voluntaria «dispara» el cuelgue: el embudo de egreso es otra ruta (la tercera que
  cabe en la caché junto con censo e ingresar). Ese ida y vuelta es justo lo que hacía Ángel entre
  una visita a «Ingresar» y la siguiente. La alta voluntaria en sí no rompe nada.

**Lo que NO reproduje tal cual:**

- Sin una visita previa a «Ingresar» en la misma sesión, la secuencia exacta de Ángel (alta
  voluntaria → censo → «Ingresar») no se cuelga.
- Con carga completa sin referente, al cerrar se hace `router.push("/censo")` y tampoco se cuelga.
- La condición necesaria es la visita previa (camino A o B). Es lo más probable en su uso real: lo
  repitió, y en la app instalada el referente siempre es de la misma app.
- No tuve su teléfono ni sus registros: es inferencia razonada, no certeza.

### Arreglo (la causa, no el síntoma)

`EmbudoIngreso` monta su contenido con `key={useRouter().bfcacheId}`:

- `bfcacheId` cambia en cada navegación nueva (`push`/`replace`, o sea cada toque a «Ingresar») y
  se conserva en atrás/adelante.
- Así, **cada visita a «Ingresar» empieza de cero**: tarjeta abierta, claves nuevas.
- Atrás/adelante conserva lo que había.
- Lo capturado a medias no se pierde: va en el borrador (sessionStorage), como antes.

Solo el embudo de ingreso tenía este problema: su estado de «abierto» depende de la visita.

### Prueba

`e2e/ingreso-tras-alta-voluntaria.spec.ts` sigue los pasos de Ángel:

- Chromium y WebKit: abrir «Ingresar» y cancelar → alta voluntaria completa → «Ingresar»: la
  tarjeta está abierta de verdad (diálogo abierto, en el centro, usable).
- Chromium: ingresar por la app → alta voluntaria → «Ingresar» empieza de cero, no en el resumen
  anterior.
- Verificado: con la llave fija (sin el arreglo) y recompilado, **fallan las tres** (`dialog[open]`
  con «¿Por dónde llega?»: esperado 1, recibido 0). Con el arreglo pasan.

## 2. El NSS primero (reingreso por afiliación)

### Flujo

| Paso | Qué ve | Toques |
|---|---|---|
| **NSS** (primero) | Campo NSS con teclado numérico y, debajo, «Tomar foto de la cartilla» | escribe |
| ↳ ya existe en el servicio | Lista de los pacientes **del servicio** con ese número (titular y beneficiarios, uno por agregado). Cada fila: nombre, agregado, sexo y edad, «egresó el …» e insignia «Reingreso». Al final, «Es otro paciente con este número» | **1 toque** carga nombre, agregado, sexo y fecha de nacimiento, y salta agregado y nombre |
| ↳ no existe | «Continuar» → **Agregado** → **¿Cómo se llama?** | como antes |
| ↳ foto | Lee NSS, agregado y nombre → «Revisa lo que se leyó» | como antes |

- **Orden:** el NSS pasa al frente y el agregado va antes del nombre. Es el único reordenamiento,
  y es indispensable: NSS + agregado dicen *quién* es (`pacientes` es único por unidad, NSS y
  agregado). Así se sabe si el nombre ya existe *antes* de pedirlo, y nunca se teclea un nombre
  que luego se descarta.
- **No se quitó ninguna pregunta** (entrevista de la mesa de mejora, 2-dic).
- Se fue el paso intermedio «Datos del paciente» (foto o «Escribir a mano»): un toque menos para
  quien escribe. La foto quedó en el mismo paso del NSS.
- Si escribe un agregado que ya existe tras «Es otro paciente», se reconoce solo: aviso
  «Reingreso: … egresó el …» y no se pregunta el nombre.
- «Continuar» del NSS y del agregado espera la respuesta de la búsqueda (se ve cargando; sin red,
  sigue como paciente nuevo). Así nunca se pregunta un nombre que luego se descarta.
- **«Reingreso»** se ve en la lista del NSS, en la línea de lo resuelto («Urgencias · Reingreso ·
  hoy …»), en la ficha del resumen (insignia junto al nombre) y en el renglón Nombre
  («Reingreso · egresó el …»).
- Sin texto del tratante: el tratante se muestra «Por rol», como cualquier ingreso.

### Decisión: cómo se corrige sin pisar por accidente el nombre guardado

Se eligió la forma de menos fricción que aun así exige intención:

- Con un paciente conocido **no hay campo de nombre en el camino**: el nombre guardado manda.
- La base hace lo mismo: sin `p_corregir_nombre`, `fn_ingresar_paciente` ignora el nombre tecleado
  de un paciente que ya existe. Lo guardado y lo mostrado nunca discrepan.
- Para corregirlo hay un solo camino, a propósito: en el resumen se toca el renglón **Nombre** →
  «Corregir el nombre». Ahí se ve el guardado y el campo con él.
  - «Guardar el nombre corregido» queda desactivado hasta que el texto sea distinto y válido.
  - «Dejar el nombre guardado» regresa sin cambiar nada.
  - Salir con Atrás tampoco cambia nada: la bandera `corregirNombre` solo se pone con el botón.
- El resumen dice «Corregido · guardado: …».
- La base corrige solo con `p_corregir_nombre = true`, y solo pacientes del servicio (si no,
  error 42501).
- Los demás datos de identidad (agregado, NSS) no se «corrigen» sobre el guardado. Cambiarlos
  significa *otra persona*: el embudo suelta al conocido, borra el nombre y lo vuelve a preguntar
  (agregado y nombre vuelven a ser necesarios).
- Sexo y edad salen del agregado y de la fecha de nacimiento guardada. La edad es exacta si la hay;
  se manda `p_fecha_nacimiento` del registro.

### Sin NSS

- El embudo siempre ha exigido NSS y agregado (obligatorios de la especificación §3).
- La única salida sin afiliación es `p_sin_afiliacion`, solo del jefe y **no expuesta en la app**.
- No se agregó salida nueva. Se conserva lo que había.

### Multiunidad

`app.paciente_por_nss`:

- Toma el servicio y la unidad de la **sesión** (`app.exigir_captura()`, `app.unidad_id()`), nunca
  del cliente.
- Solo lista pacientes de la unidad que son del servicio o tuvieron un internamiento no anulado en
  él.
- De otro servicio solo dice «internamiento activo en otro servicio», sin datos (como antes).
- La prueba SQL siembra dos unidades. La vecina no ve a nadie de A. Su mismo NSS y agregado crea
  *su* paciente, sin reingreso, y no toca el nombre de A.

## 3. El reingreso, siempre por rol (sin restos de la regla anterior)

- **SQL (0440):**
  - `fn_ingresar_paciente` ya no tiene la rama «si es reingreso y su médico anterior sigue activo,
    vuelve con él y el rol no avanza». El reingreso se asigna como cualquier ingreso de su vía
    (`banderas.censo.tratante_modo`).
  - Solo se marca (`reingreso_de_id`, `reingreso_dias`).
  - `paciente_por_nss` ya no devuelve `previo` ni el médico anterior.
  - De paso, las fechas de calendario de la función (edad, días del reingreso, día del rol) usan
    la zona de la unidad (`app.fecha_local` + `app.zona_horaria_servicio`) y no `fecha_merida`
    (pendiente anotado en 0240).
  - La firma creció un parámetro; se borró la anterior.
- **App:**
  - fuera la fuente de médico `"reingreso"` (`FuenteMedico`, `textoFuente` «su médico anterior»,
    `tratanteMostrado`);
  - fuera el efecto que ponía al médico anterior;
  - fuera el aviso «Vuelve con …; el rol no avanza» / «Su médico anterior ya no está activo».
- **Textos:**
  - Plantilla del rol: antes «El reingreso vuelve con su médico · Y no avanza el rol»; ahora «El
    reingreso entra al rol · Como cualquier ingreso; solo se marca «Reingreso»».
  - Pie de «Cómo se asigna el médico tratante».
  - Comentarios de `config.ts` y `reglas.ts`.
  - `docs/especificacion/censo.md` §3 y §5.
- **Pruebas:**
  - `016` reescribe el bloque del reingreso: va por rol (M3), no con su médico anterior (M2), y el
    rol sigue.
  - `020` ya no exige el mismo tratante.
  - `071` ya no espera `previo`.
  - `440` nueva.
- Nada de consulta externa (sigue con su regla).

## 4. Qué cambió

| Archivo | Qué |
|---|---|
| `supabase/migrations/0440_reingreso_por_afiliacion.sql` | `fn_ingresar_paciente` (por rol; `p_corregir_nombre`; zona de la unidad) y `paciente_por_nss` (`{activo, pacientes}`) |
| `supabase/tests/440_reingreso_por_afiliacion.sql` | Nueva, dos unidades |
| `supabase/tests/016`, `020`, `071`, `999` | Al día con la regla nueva y la firma |
| `src/tipos/bd.ts` | Regenerado con `supabase gen types` (solo `p_corregir_nombre`) |
| `src/lib/datos/censo/ingreso.ts`, `operaciones.ts` | Forma nueva de la búsqueda; `corregirNombre` |
| `src/componentes/censo/ingreso/flujo-ingreso.ts` (+ prueba) | Pasos `nss → agregado → nombre` (o `nss → revisar`); `PacienteConocido`, `nombreDe`, `conocerPaciente`, `soltarConocido`, `conciliarConocido`; dependencias; plan; fuera «reingreso» del tratante |
| `src/componentes/censo/ingreso/EmbudoIngreso.tsx` | Llave `bfcacheId` (cuelgue); paso del NSS con lista y foto; corrección del nombre; «Reingreso»; fuera el efecto y el aviso del médico anterior |
| `Rol.tsx`, `CensoServicio.tsx`, `config.ts`, `reglas.ts`, `docs/especificacion/censo.md` | Textos de la regla |
| `scripts/verificar-aislamiento.mjs` | Cuenta de `EmbudoIngreso.tsx` de 3 a 2 (un `America/Merida` menos) |
| `e2e/ingreso-tras-alta-voluntaria.spec.ts`, `e2e/reingreso-por-afiliacion.spec.ts` | Nuevas |
| 21 archivos e2e más (incluido `apoyo/primer-arranque-piso.ts`) | El camino a mano empieza por el NSS (ya no hay «Escribir a mano») |
| `docs/capturas/m1-reingreso/` | NSS vacío, paciente conocido con «Reingreso» y resumen, a 390 y 1280 |

## 5. Resultados (reales)

Todo en esta rama, con `BD_LOCAL=m1_reingreso` y Supabase propio (API 55821, BD 55822, app 3741).

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin avisos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 102 archivos, 1069 pruebas |
| `npm run build` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos, aislamiento. El aislamiento pidió bajar la cuenta de `'America/Merida'` de `EmbudoIngreso.tsx` de 3 a 2: `fechaCorta` usa ahora `ZONA_HORARIA` |
| `npm run formato:verificar` | ✓ 49 archivos |
| `BD_LOCAL=m1_reingreso npm run bd:todo` | ✓ 93 pruebas (incluida `440_reingreso_por_afiliacion.sql`) |
| e2e completo, Chromium, `--trace off` | ✓ 331 pasan, 124 omitidas (capturas y mediciones que piden su variable), 0 fallan, 19.2 min |
| `e2e/ingreso-tras-alta-voluntaria.spec.ts` sin el arreglo | ✗ las 3 fallan (esperado); con el arreglo, ✓ 3 |
| `e2e/reingreso-por-afiliacion.spec.ts` | ✓ 3 (390 y 1280; «Es otro paciente» + corrección) |

Las capturas de `docs/capturas/m1-reingreso/` las revisé. Muestran:

- el paso del NSS vacío, con la foto debajo;
- la lista de titular y beneficiaria con «Reingreso» y «Es otro paciente»;
- el resumen con la insignia «Reingreso», «Urgencias · Reingreso» en la línea de lo resuelto y el
  tratante «Por rol».

En el teléfono, la lista se ve completa sin desplazar con el NSS ya escrito.

## 6. Preguntas abiertas para Ángel

1. **Agregado mal tecleado = otra persona.**
   - Si alguien escoge «Es otro paciente» y teclea un agregado casi igual (1M1970OR vs 1M1907OR),
     se crea un paciente nuevo, como antes.
   - La lista del NSS lo vuelve poco probable, pero no imposible.
   - ¿Basta así, o se avisa «este NSS ya tiene pacientes con otro agregado»?
2. **Cambio de régimen** (OR → PE al pensionarse): el agregado cambia y para el sistema es otra
   persona. ¿Así se queda?
3. **Paciente de otro servicio de la misma unidad.** No se ofrece en la lista (solo los del
   servicio). Si se ingresa con su NSS y agregado, la base reutiliza su registro y conserva su
   nombre guardado. Así era antes, pero ahora no se le avisa. ¿Mostrar «ya existe en otro
   servicio»?
4. **Lista del NSS:** se muestran hasta 12 por número (titular y beneficiarios), primero el último
   egreso. ¿Ordenar de otro modo?

Aparte (no es de esta rama): a 390 px, tras «Ir al censo», la ficha del paciente recién ingresado
no siempre se abrió sola con `?paciente=` en mis corridas; la prueba toca al paciente. No lo
investigué.
