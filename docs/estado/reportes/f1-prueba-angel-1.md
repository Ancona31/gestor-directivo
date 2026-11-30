# F1 · Prueba 1 de Ángel en staging: cuatro defectos

Rama `f1-prueba-angel-1`, creada desde `origin/foundation` (6f8af4e). Commits locales, sin push. Una migración nueva: `0096_primer_arranque_catalogos.sql`.

Entorno de la prueba: Vercel Preview y Supabase en la nube. La base se instaló con `/instalar`, sin semilla. Ángel entró con el **enlace personal de un médico de base** desde un **iPhone con Chrome**. Chrome en iOS usa WebKit, igual que Safari.

Para reproducir aquí usé lo mismo:

- Supabase local propio (proyecto `gd-prueba1`, puertos 55620–55622) con la base **vacía**.
- Instalación por `/instalar`.
- El jefe da de alta al médico de base y crea su enlace **desde Jefatura**.
- Ese enlace se abre en un teléfono emulado: Chromium como Pixel 7 con passkey y **WebKit como iPhone 15** con PIN.

## 1. "Tu sesión no tiene permiso" al guardar cualquier adjunto

### Resultado: no reproducido

En local, con la base instalada por primer arranque y sin semilla, el médico de base guarda un estudio **y** un documento. Pasa por la ruta completa: reserva, firma, subida directa a Storage y confirmación con SHA-256. Funciona en Chromium (con passkey) y en WebKit-iPhone (con PIN).

La prueba está en el e2e de primer arranque y queda como regresión.

### Qué descarté (y cómo)

- **Datos que la semilla crea y `primer_arranque` no.** Encontré uno: los catálogos del servicio (ver "Hallazgo" abajo). No interviene en los adjuntos. La configuración de cuota sale de los valores de fábrica y funciona.
- **Sesión por enlace personal con teléfono protegido.** Probé passkey (Chromium) y PIN (WebKit). Si la sesión estuviera bloqueada o vencida, la acción responde "Tu sesión terminó", no "permiso".
- **Paciente recién ingresado por la misma sesión.** Es justo el caso de la prueba: ingreso a mano con el embudo y luego, desde la ficha, el estudio y el documento.
- **Políticas de Storage, buckets y funciones `app.*` de adjuntos (0018 y 0076–0079).** Comparé locales contra la definición. Storage local es `storage-api v1.98.8`.
  - Cuando Storage niega la firma responde `new row violates row-level security policy` (403). Ese texto **no** contiene "permission", así que no daba el mensaje reportado: daba "No se pudo completar".
- **WebKit** (cookies en las acciones del servidor, `<input capture>`, compresión en canvas). Pasa en WebKit de Linux. No puedo emular iOS real; la ruta común a estudio y documento es la misma y pasa.
- **Diferencias entre `develop` (lo que corre en staging) y `foundation` en la ruta de adjuntos.** No hay: `git diff origin/develop..foundation` no toca `Adjuntos.tsx`, `acciones-adjuntos.ts`, `servidor/adjuntos.ts` ni `archivos.ts`.

### Lo que sí se sabe

El mensaje "Tu sesión no tiene permiso para este paciente." salía de `mensaje()` en `acciones-adjuntos.ts` ante **cualquier** error cuyo texto dijera `permission`, `permiso` o `42501`. Solo producen ese texto dos tipos de error:

- **De la reserva**: "Sin sesión con permiso de captura", de `app.exigir_captura`. Contradice la comprobación que la acción hace justo antes, así que es poco probable.
- **De un privilegio de Postgres** (`permission denied for table|function|schema …`), en la reserva o en la confirmación. La confirmación usa la clave de servicio, `service_role` y `postgres`→`storage.objects`.

Como la falla es común a estudio y documento, y la reserva usa lo mismo que el ingreso (que sí funcionó), lo más probable es un **privilegio que en la nube es distinto** en la confirmación. Por ejemplo, `postgres` sin `SELECT` en `storage.objects`, o la clave de servicio de Vercel con otro rol. Esto **no está demostrado**; no inventé un arreglo para eso.

### Lo que dejé para cerrarlo en staging

1. **`docs/operacion/diagnostico-adjuntos.sql`**, de solo lectura, para el SQL Editor de staging. Revisa:
   - migraciones y `bypassrls`;
   - los permisos exactos de la ruta (8 comprobaciones que deben salir `true`);
   - las políticas de `storage.objects` y los buckets;
   - **qué dejó cada intento de las últimas 24 h**: reservas, objetos en Storage y confirmaciones. Eso dice en qué paso falló.

   Lo corrí en local y todo sale `true`.
2. **El mensaje ya no esconde la causa** (`src/app/(personal)/_piso/errores-adjuntos.ts`, con pruebas):
   - "Sin sesión con permiso de captura" se trata como sesión vencida y lleva a desbloquear o entrar.
   - `permission denied for …` dice que **a la base le falta un permiso (no es tu sesión)**.
   - El rechazo de Storage al firmar dice "Storage no aceptó la subida".
   - Todo mensaje lleva **`(ref.: <paso> · <código>)`**, con el paso entre reserva, firma, confirmación y subida.
   - El servidor escribe en el registro de Vercel `[adjuntos] falló <paso> (<código>): <error original>`. No lleva datos del paciente.
   - La firma de Storage incluye el estado HTTP.

   Con la siguiente prueba de Ángel, la referencia en pantalla o la línea del registro dirán la causa.

### Prueba que lo cubre

`e2e/primer-arranque.spec.ts`, prueba "piso sin semilla…", con el apoyo en `e2e/apoyo/primer-arranque-piso.ts`. Corre dentro de `npm run e2e:primer-arranque`:

- la base vacía se instala por `/instalar`;
- el jefe da de alta a dos médicos de base y crea sus enlaces;
- cada teléfono (Chromium/passkey y WebKit-iPhone/PIN) canjea, protege, ingresa a un paciente a mano y guarda **estudio y documento**;
- comprueba en la base que ambos quedaron confirmados con SHA-256 a nombre del médico.

La SQL de `091_primer_arranque.sql` ahora comprueba además los catálogos (0096).

### Hallazgo de paso (corregido): el primer arranque no sembraba los catálogos

La semilla llama a `app.sembrar_catalogos_servicio` y `app.primer_arranque` (0091) no. El servicio de staging quedó sin:

- procedimientos (la búsqueda de cirugías);
- servicios de interconsulta;
- la meta de tiempo de fractura de cadera.

**0096** lo siembra al instalar y lo completa en los servicios ya instalados que no tengan ninguno de los tres catálogos. Es idempotente y no toca un servicio con algo propio. El bloque 7 del diagnóstico SQL lo muestra.

## 2. Cámara y foto en espejo

### Causa

**No hay `getUserMedia` en ningún lado.** La cámara es la nativa (`<input type=file capture="environment">`) en estudio, documento, formato de alta voluntaria y lector de cartilla. Abre la trasera por omisión y no existe ninguna transformación CSS de espejo. Lo único que toca la orientación es la decodificación de la foto:

- `comprimirFoto` y el lector de cartilla usaban `createImageBitmap(foto, { imageOrientation: "from-image" })`.
- Esa opción cambió de significado entre versiones de la especificación (`"none"`/`"flipY"` → `"from-image"`/`"flipY"`) y cada motor la combina distinto con la etiqueta EXIF.
- Una foto vertical de la cámara trasera (EXIF Orientation 6) girada 90° y además volteada en vertical es **exactamente el espejo horizontal** de la foto bien orientada (Orientation 5). Eso es lo que vio Ángel: la vista previa es la foto ya comprimida.

Probé las 6 orientaciones en Chromium y WebKit de Linux con fotos sintéticas, y ambos orientan bien. **El iPhone no se puede emular aquí**, así que el mecanismo exacto en iOS es una inferencia. Por eso el arreglo no depende de esa opción.

### Arreglo

`src/lib/archivos/orientacion.ts`, puro y con pruebas:

- lee la etiqueta EXIF Orientation y las medidas guardadas del JPEG;
- incluye la tabla de transformaciones EXIF.

`fotoOrientada()` en `comprimir.ts`:

- decodifica con `<img>`, el camino que todos los navegadores orientan;
- **si la foto pide girar 90° y el navegador la entregó sin girar**, la gira aquí con la matriz exacta de la etiqueta.

La usan `comprimirFoto` (estudio y páginas del documento) y el lector de cartilla (`canal.ts`). Al recomprimir se quita el EXIF, así que lo guardado queda orientado en los píxeles: ni girado ni en espejo. El PDF incrusta esos JPEG tal cual.

### Prueba

- `src/lib/archivos/orientacion.test.ts`: las 8 orientaciones y ambos órdenes de bytes. Comprueba que 6 es un giro y no un espejo (determinante +1) y que no se gira dos veces.
- En el e2e de primer arranque, la foto del teléfono es `e2e/apoyo/fotos/orientacion-6.jpg`: sintética, con píxeles de lado y EXIF 6. Se descarga **lo guardado** en Storage y se comprueba en el mismo navegador que quedó vertical, con el color correcto en cada esquina. Pasa en Chromium y WebKit.

## 3. Transiciones del embudo entrecortadas

### Causa

- El cambio de paso del embudo, la entrada del embudo en el teléfono y el empuje de la ficha (`PantallaEmpujada`) movían `transform` con el resorte propio en **`requestAnimationFrame`, en el hilo principal**. Cualquier pausa congela el movimiento: React pintando el paso nuevo, la respuesta de una acción, la hidratación.
- Además, **después de cada render** (cada tecla) el embudo clonaba con `cloneNode(true)` toda la pantalla del paso, para tener la copia que sale.
- El auto-avance **no** espera a la red: es un temporizador de 170 ms (`ESPERA_TOQUE`) para que se vea la opción marcada, y luego el render.
- Las transiciones ya animaban solo `transform`/`opacity`. No animan layout, height, sombras ni `backdrop-filter`.
  - En el teléfono, lo único con vidrio que se movía eran los botones de la barra del embudo (al entrar el panel) y la barra y botones de la ficha y de la escena empujadas.

### Arreglo

Sin cambiar la apariencia:

- **`src/componentes/ui/resorte-compositor.ts`**: la misma física (`estadoResorte`, 1 · 0.38 s el paso y 1 · 0.40 s el panel y el empuje) se muestrea a 60 Hz (`muestrasResorte`, con pruebas). Se entrega a la **Web Animations API** con solo transform y opacidad. Chromium y WebKit la corren en el compositor aunque el hilo principal esté ocupado.
  - Es **interrumpible**: `x` y `v` se calculan con la física en el instante real, e `ir()` arranca desde ahí con esa velocidad.
  - El gesto de la ficha sigue al dedo con `fijar()` y pasa la velocidad al soltar (`impulsar`).
- **Embudo**:
  - la pantalla que sale es **el nodo que React quitó** (capturado en la limpieza del ref), sin clonar en cada render;
  - si llega otro paso a medio camino, la que entraba sale desde donde va, sin salto.
- **Vidrio durante el movimiento**: mientras el panel del embudo, la ficha o la escena se deslizan, llevan `data-moviendo` y **el vidrio que va dentro de ellas deja `backdrop-filter`**. Solo dura la animación.
  - Debajo de esos botones solo está el fondo liso de la propia capa, que se mueve con ellos, así que casi no cambia lo que se ve.
  - El fondo pierde por esos 0.4 s el `brightness(1.06)`/`saturate` del filtro: unos 3–6 niveles de gris.
  - No se toca la barra de pestañas ni nada fijo.
- Con movimiento reducido todo queda como antes: sin desplazamiento y fundidos.
- El escritorio (≥ 1024 px) conserva su resorte actual (ver "Requiere decisión").

### Mediciones

`e2e/medicion-embudo.spec.ts` (`MEDIR_EMBUDO=1`, `MEDIR_CPU`):

- Chromium headless a 390 × 844, táctil, CPU limitada con CDP `Emulation.setCPUThrottlingRate`.
- 7 transiciones del ingreso por urgencias: a mano, nombre, NSS, agregado, diagnóstico (auto-avance), lado (auto-avance) y Atrás.
- "FPS hilo" cuenta los cuadros del hilo principal **durante los 400 ms de movimiento**. Con el resorte antiguo, cada cuadro perdido ahí es un tirón visible.
- "Animaciones en compositor" sale de la traza `Animation` de Chromium. `compositeFailed` ≠ 0 significa que no corrió en el compositor.

| | CPU | inicio medio (toque → movimiento) | FPS del hilo en movimiento | cuadros > 50 ms (total) | peor cuadro | animaciones en compositor / fuera |
|---|---|---|---|---|---|---|
| antes | 6× | 140 ms | 58 | 1 | 67 ms | 0 / 0 (todo en rAF) |
| después | 6× | 157 ms | 58 | 1 | 67 ms | 14 / 0 |
| antes | 10× | 173 ms | 50 | 6 | **200 ms** | 0 / 0 (todo en rAF) |
| después | 10× | 184 ms | 50 | 7 | 117 ms | 14 / 0 |

Cómo leerlo:

- **Antes**, el movimiento era el hilo principal. A 10× tuvo 6 tirones de más de 50 ms, uno de 200 ms (12 cuadros congelados) y unos 50 FPS de media.
- **Después**, los 14 movimientos (2 por transición) corren en el compositor, sin ninguna falla. Las pausas del hilo principal, que siguen ahí (es React pintando), ya no congelan el movimiento.
- El hilo principal sigue a unos 50–58 FPS, porque su trabajo es el mismo.
- El "inicio" incluye los 170 ms de `ESPERA_TOQUE` en los pasos de un toque. Es intencional (se ve la opción marcada); no depende de la red.

**Límites**:

- En Chromium de escritorio limitado **no aparecieron los ~15 FPS** que sintió Ángel. El costo propio de iOS (WebKit con `backdrop-filter`, GPU del teléfono) no se puede emular aquí; el compositor de WebKit en Linux no tiene el mismo trazado.
- Falta confirmarlo en su iPhone.

## 4. La pantalla final del ingreso se iba sola

### Causa (comprobada)

Era un **temporizador del cliente**, no una revalidación del servidor:

- `Aterrizaje.tsx` (`/censo/ingresar/listo`) hacía `setTimeout(…, 6000)`, luego un `HEAD /censo` y `router.replace('/censo?paciente=…')`.
- Si no había "Deshacer", el plazo era **0 ms**: la pantalla de opciones ni se veía.
- `Hecho.tsx`, la pantalla final de todas las salidas (alta, egreso, traslado, defunción…) y de la entrega de guardia, regresaba sola a los 6 s.
- `MarcoSalida` ya conservaba "Hecho" aunque el servidor repintara.

Revisé el resto de pantallas finales:

- El protocolo no tiene opciones: va directo al censo con el paciente.
- La alta de personal en Jefatura no tenía temporizador.
- Los otros `setTimeout` son de auto-avance entre pasos y no navegan.

### Arreglo

- **Ingreso**: la pantalla queda hasta el toque, también sin "Deshacer" y en "Ya estaba en el censo".
  - "Completar protocolo" lleva a `/censo/<id>/protocolo`.
  - "Ingresar otro paciente" lleva a `/censo/ingresar`.
  - "Ir al censo" lleva a `/censo?paciente=<id>`: el censo con el paciente abierto, que es a donde iba antes la redirección.
  - "Deshacer" sigue en línea mientras se puede anular.
  - Se quitó "En unos segundos vas al censo".
- **Protocolo guardado** (sin opciones): directo al censo, como antes.
- **Hecho** (salidas y entrega): sin temporizador ni "En unos segundos regresas". "Listo" regresa y "Deshacer" y las acciones siguen igual.

### Pruebas

- `e2e/ingreso-ronda2.spec.ts`, "la pantalla final del ingreso espera el toque y cada botón lleva a donde dice": espera 8 s y la URL sigue igual; luego prueba cada botón.
- `e2e/salidas.spec.ts`: "Hecho" sigue a los 7 s.
- Los e2e de ingreso que esperaban la redirección ahora tocan "Ir al censo" (`irAlCensoTrasIngresar`). Ese toque no cuenta en la fricción del embudo: el ingreso ya terminó.

## Verificación

Todo corrió contra mi Supabase local propio (`gd-prueba1`, puertos 55620–55622), que ya detuve.

- `npm run lint`: sin errores.
- `npm run tipos`: sin errores.
- `npm run formato:verificar`: sin diferencias.
- `npm run verificar`: migraciones en orden, frontera limpia y sin secretos.
- `npm run pruebas` (`vitest --maxWorkers=3`): 45 archivos, **506 pruebas pasaron**.
  - Nuevas: `orientacion.test.ts`, `errores-adjuntos.test.ts` y `muestrasResorte` en `resorte.test.ts`.
- `npm run build`: correcto.
- `BD_LOCAL=prueba1 npm run bd:todo`: las 27 baterías SQL y los 7 guiones de concurrencia y semilla pasaron, incluida `091_primer_arranque.sql` con las comprobaciones de 0096.
- `src/tipos/bd.ts`: lo generado desde la base local con 0096 coincide (0096 no cambia firmas). No se regeneró a mano.
- **E2E completos** (`npx playwright test --workers=3`, Chromium): **107 pasaron, 18 omitidos, 0 fallaron**.
  - Los omitidos son los de primer arranque que requieren su modo propio y la medición, que solo corre con `MEDIR_EMBUDO=1`.
  - Incluye ingreso, ingreso-estados, ingreso-ronda2 (con la prueba nueva de la pantalla final), capturas, censo-adjuntos, salidas (con "Hecho" sin temporizador), jefatura, acceso y lector de cartilla.
- **`npm run e2e:primer-arranque`** (base reiniciada con 0096): **6 pasaron, 2 omitidos** (los de "sin código").
  - Incluye el piso en Chromium y en **WebKit-iPhone**: adjuntos y orientación de la foto guardada.
  - Tras instalar, el servicio tiene 37 procedimientos, 10 interconsultas y 1 meta.
- **Medición** antes y después: tabla de la sección 3 (Chromium, CPU 6× y 10×).

No corrí:

- **WebKit en todo el suite.** Solo en el e2e del piso tras el primer arranque; el proyecto de Playwright sigue siendo solo Chromium.
- **Ninguna prueba en un iPhone real ni contra staging.** No tengo acceso a ninguno de los dos.
- **`npm run pruebas:worker`.** No toqué el worker.

## Requiere decisión

1. **Adjuntos en staging**: correr `docs/operacion/diagnostico-adjuntos.sql` en el SQL Editor de staging y, tras desplegar esta rama, repetir la prueba y leer la "ref." del mensaje o la línea `[adjuntos]` del registro de Vercel. Con eso se arregla la causa real. Revisar también que `SUPABASE_SECRET_KEY` de Vercel Preview sea la clave **secreta** (`sb_secret_…`) del mismo proyecto.
2. **0096 completa los catálogos en staging** al aplicarse, en servicios sin ninguno de los tres. ¿De acuerdo con que el servicio de Ángel reciba los procedimientos, interconsultas y meta de cadera de fábrica?
3. **"Ir al censo"** abre el censo con el paciente abierto (en el teléfono, su ficha encima). ¿Prefieres el censo sin ficha abierta?
4. **Escritorio**: la tarjeta del embudo se "materializa" animando `filter: blur` y el velo con desenfoque (decisión 2C/3B aprobada). No lo cambié porque el defecto es del teléfono. Si se quiere la regla "nada de blur animado" también ahí, hay que cambiar esa apariencia.
5. **Vidrio sin desenfoque durante el deslizamiento** (0.4 s, solo dentro de la capa que se mueve). ¿Aceptable, o se prefiere conservarlo aunque cueste fluidez en iOS?
6. Probar en el iPhone de Ángel: fotos (sin espejo), fluidez del embudo y de la ficha, y el mensaje con "ref." si el adjunto vuelve a fallar.
