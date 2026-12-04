# t2 · Imprimir que no falla en silencio (4 dic)

Rama `t2-impresion` (desde `foundation`, con `origin/foundation` ya fusionada: t1, t3 y t4 incluidos).
Datos ficticios; nada de integración con sistemas del IMSS; sin logo institucional.

Lo que reportó Ángel (iPhone y PC, Edge): en el teléfono no había forma de imprimir formatos ni
censo y aun así se marcaba como hecho; compartir fallaba a veces; a veces no se desplegaba la
configuración del censo; la vista previa solo enseñaba la primera hoja; el interruptor del anexo
estaba mal hecho. En la PC (modo pendientes, Formatos, censo) el botón azul «Imprimir» no abría el
diálogo de impresión, aunque el botón de impresora del visor incrustado sí imprimía.

Cambio de instrucción a media tarea (Ángel, vía coordinación): **sin la pregunta «¿Se imprimió?»**.
Se quitó por completo: no hay modal ni pregunta extra.

## Qué hace ahora «Imprimir»

| Dónde | Qué pasa | Cuándo se marca el pendiente |
|---|---|---|
| Escritorio (formatos desde la ficha, «Formatos», modo pendientes y censo) | Las hojas del PDF se dibujan con pdf.js a 300 ppp y se llama a `window.print()` **de la página** (un contenedor propio con una imagen por hoja, `@page` del tamaño del papel del PDF; lo demás se oculta al imprimir). | Cuando el navegador avisa que abrió el diálogo (`beforeprint` o `afterprint`). Si en 2 s no avisa: no se marca y una línea lo dice («El navegador no abrió el diálogo de impresión…») con «Abrir el documento», «Descargar» e «Imprimir otra vez» (misma hoja, mismo folio). |
| Teléfono | La hoja de compartir del sistema con el PDF, llamada en el mismo toque (sin esperar nada antes). Si el toque se gastó esperando la red (se comprueba con `navigator.userActivation`), un segundo toque «Compartir o imprimir» con la hoja ya lista. | Solo si `navigator.share` resolvió. Cancelado (AbortError): «No se compartió, así que no se marcó como hecho.» Bloqueado (NotAllowedError) o falla: línea de atención con «Abrir el documento» y «Descargar». Sin hoja de compartir: el PDF en otra pestaña, y se dice que no se marcó. |

Abrir y cerrar el modal no gasta folios: la vista previa va sin folio; el folio sale al tocar
«Imprimir» (con su clave de idempotencia, así que reintentar no emite otra hoja). «Deshacer»
sigue en el aviso «Solicitud impresa».

## Punto por punto: causa y arreglo

### 1. Escritorio: el botón azul no abría el diálogo (regresión)

**Lo que sí sé.** El censo (desde `1320346`, 3 dic) y los formatos (desde `275273d`, 3 dic; el modo
pendientes y «Formatos» abren la misma hoja) imprimían con
`marco.contentWindow.focus(); marco.contentWindow.print()` sobre el `<iframe>` donde el navegador
pinta el PDF con su visor. Antes de eso (hasta el 1 dic) el censo se abría en una pestaña con el
visor del navegador, desde cuyo botón se imprime. En formatos, además, tras emitir la hoja se
cambiaba el `src` del marco al PDF con folio y se esperaba solo el `load` del marco o 2 500 ms
antes de llamar a `print()`.

**Lo que no pude comprobar.** No hay Edge en este contenedor y el Chromium sin interfaz de las
pruebas no trae visor de PDF (ni muestra diálogos), así que **no reproduje la falla**. La explicación
más probable, que no verifiqué: en Chrome y Edge el visor de PDF no es el documento del `<iframe>`;
es otro marco que dibuja el propio navegador (en las versiones recientes, en su propio proceso). La
llamada `print()` sobre el `contentWindow` del marco puede no llegarle y no lanza error, así que
falla en silencio. Eso cuadra con que el botón de impresora **del visor** sí imprima. En formatos
se suma la carrera del `src` nuevo: el `load` del marco llega antes de que el visor esté listo.

**Por qué el camino nuevo no depende de eso.** Ya no hay `<iframe>` ni visor de PDF de por medio: la
página dibuja las hojas (pdf.js, local) y llama a su propio `window.print()`, el mismo que usa
cualquier página web en Chrome, Edge, Firefox y Safari. Y el resultado no se supone: se comprueba con
los eventos `beforeprint`/`afterprint` que esos navegadores disparan al abrir el diálogo. Si un
navegador no los dispara, la persona lo ve en una línea, con otra salida.

Archivos: `src/componentes/impresion/entrega.ts` (`imprimirHojas` devuelve `"abierto" |
"sin_dialogo"`), `src/componentes/impresion/pdf.ts`, `HojaSolicitud.tsx`, `ModalImprimir.tsx`.

### 2. Teléfono: compartir fallaba «a veces» y se marcaba sin imprimir

**Causa confirmada en el código:** `navigator.share` se llamaba después de `await pedirPDF(...)` (la
emisión en el servidor). Safari exige que `share()` ocurra durante el toque; si la red tarda, el toque
caduca y `share()` rechaza con NotAllowedError. Ese error caía en un `descargar()` silencioso (en
iPhone, una descarga que nadie ve), y después **siempre** se llamaba a `alImpreso`. Además, la base
cumplía el primer tiempo del pendiente («pedir» → «recabar») al emitir la hoja, antes de saber si
salió.

**Arreglo:** la hoja se emite y luego, si el toque sigue vigente, se comparte; si no, un segundo toque
«Compartir o imprimir» llama a `share()` en el acto con el PDF ya listo. Cada resultado se dice
(arriba). En la base, 0540 separa emitir (folio) de marcar (ver «Cambios de firma»).

### 3. Marcar solo si salió

Escritorio: con el diálogo abierto de verdad (`beforeprint`/`afterprint`). Teléfono: solo si se
compartió. La web no puede saber si el papel salió de la impresora; el diálogo abierto es la señal
más cercana que da el navegador, y es la que pidió Ángel («como antes», sin preguntas).

### 4. La configuración del censo «a veces no se despliega»

**Causa reproducida (Chromium, escritorio):** reabrir el modal (Ctrl P o un toque) durante la
animación de cierre (entre ~80 y 300 ms después de «Cerrar») dejaba `abierto = true` con el
`<dialog>` ya cerrado: la animación de salida terminaba y cerraba el diálogo, y el rescate de 80 ms
de `pedirCierre` no cubría ese tramo. El modal no aparecía hasta otro render cualquiera.
Arreglo en `src/componentes/ui/Hoja.tsx`: si se pide abrir mientras sale, la salida se interrumpe y la
hoja regresa desde donde va.

Probado también: abrir y cerrar varias veces; ir a Resumen y volver sin recargar (tres veces);
«atrás» con el modal abierto y volver. En esos casos abre siempre. **No reproduje** un caso propio
de iOS distinto de este (el de reabrir a media salida pasa igual con un toque rápido en el iPhone).

### 5. La vista previa solo enseñaba la primera hoja

**Causa:** Safari de iOS dibuja solo la primera hoja de un PDF dentro de un `<iframe>`. **Arreglo:**
`VisorPDF` dibuja todas las hojas con pdf.js como imágenes, en un contenedor que se desplaza, con
«Hoja X de N». pdf.js va empaquetado; su worker se sirve desde
`/pdfjs/6.5.438/pdf.worker.min.mjs` (copiado de `node_modules` por `scripts/copiar-pdfjs.mjs` en
`predev`/`prebuild`). Ningún host externo. Aviso de licencia (Apache-2.0) en `AVISOS-DE-TERCEROS.md`.

### 6. «Anexar recomendaciones»

Antes era una etiqueta suelta de dos renglones, con otro tamaño de letra que las demás opciones.
Ahora tiene la misma anatomía que las otras opciones del modal: título chico «Anexo» y una celda
agrupada con «Anexar recomendaciones», una línea de qué hace («Las de listos y programados, al final
del censo.») y el interruptor, con fila de 44 px o más. Igual el de filtros. Comprobado a 320, 390 y
1280 (sin desbordar la celda, el modal ni la página), y que el PDF lleva el anexo con el interruptor
encendido y no lo lleva apagado (texto extraído del PDF de la vista previa y del que se imprime).

## Calidad del papel: raster a 300 ppp (no vectorial)

Elegí imprimir **imágenes de las hojas a 300 ppp** (carta: 2 550 × 3 300 px; carta horizontal del
censo: 3 300 × 2 550; máximo 4 400 px por lado, así que oficio horizontal sale a ~295 ppp sin pasar
el límite de lienzo de Safari). El texto de 7–8 pt de los formatos sale nítido a esa resolución.

¿Por qué no vectorial? La única forma de imprimir el PDF vectorial desde la página es mandarlo al
visor de PDF del navegador (`<iframe>`/`<embed>` + `print()`), que es justo lo que fallaba en
silencio. Convertir el PDF a HTML/SVG con pdf.js sería otra fuente de diferencias con el PDF. El PDF
vectorial sigue a un toque: «Abrir el documento» (el visor del navegador, con su botón de imprimir)
y «Descargar».

Medido (Chromium sin interfaz en este contenedor, sin GPU), censo de 60 pacientes, 4 hojas carta:
- Si se toca «Imprimir» en cuanto aparece la vista previa: **3.6 s** hasta `print()` (dibuja las 4
  hojas a 300 ppp).
- En el uso normal el censo dibuja las hojas del papel mientras se revisa la vista previa: **0.3 s**
  del toque a `print()`.
- Peso: ~1.3 MB por hoja (PNG), 5 MB las 4; se liberan al cerrar o imprimir.
- Un formato (1 hoja carta) se dibuja después de emitir: alrededor de 1 s.

## Cambios de firma (para t3 y quien use el modal de formatos)

- `HojaSolicitud`: **props sin cambios** (`abierta`, `alCerrar`, `alImpreso`, `alSinImprimir`) y
  `SolicitudAbierta` sin cambios. Lo que cambia es **cuándo** se llama `alImpreso`: solo cuando la
  hoja salió (diálogo de impresión abierto o compartida). Con `abierta.ciclo` y un pendiente, la hoja
  ya marcó el primer tiempo antes de llamar a `alImpreso` (por `marcarSolicitudImpresaAccion`), así
  que `piso.resolver` y `contexto.tsx` no cambiaron. El vale de material de t3 («Pedir material de
  osteosíntesis») usa este mismo camino: su e2e (`e2e/iniciar-protocolo.spec.ts`) se ajustó para
  imprimir con el diálogo y pasa.
- SQL (0540): `app.fn_emitir_formato` gana un sexto parámetro `p_marcar_solicitud boolean default
  true` (las llamadas de cinco siguen igual). La app lo manda en `false`. Nueva
  `app.fn_marcar_solicitud_impresa(p_formato_emitido uuid, p_clave uuid default null) returns jsonb`
  (security definer; servicio de la sesión en la primera línea; idempotente). Nueva auxiliar
  `app.formato_de_primer_tiempo(public.pendientes)` sin permisos para nadie.
- TS: `marcarSolicitudImpresaAccion(formatoEmitidoId, clave?)` en `_piso/acciones-ciclo.ts`;
  `marcarSolicitudImpresa(cliente, id, clave?)` en `lib/datos/censo/operaciones.ts`.
- `censo/imprimir.ts` ya no exporta `EntregaImpreso`, `entregaPara`, `puedeCompartir` ni
  `hayVisorPDF` (nadie más los usaba); `descargar` se sigue exportando de ahí.
- Migración renumerada a 0540 (antes 0505 y 0520) para ir después de la 0510 de t3 y la 0530 de t4.

## Verificación

- `npm run lint`, `npm run tipos`, `npm run formato:verificar`: limpios.
- `npm run pruebas` (tras fusionar t1, t3 y t4): 113 archivos, 1 253 pruebas, todas bien.
- `npm run build`: compila.
- SQL: `bd-local.sh todo` (Postgres propio, `BD_LOCAL=gd_t2_impresion`) con 0500, 0510 y 0540: todo
  bien, incluida `supabase/tests/540_solicitud_impresa_al_salir.sql` (dos unidades; la vecina no ve
  ni marca nada; médico de base 42501; idempotencia; «Deshacer» y volver a marcar; reimpresión,
  hoja ajena, pendiente cerrado y estudio con referencia no se marcan).
- `src/tipos/bd.ts` regenerado tras fusionar (sin diferencias con lo fusionado).
- e2e nuevas, `e2e/impresion-fiable.spec.ts` (Chromium «headless shell»; las de teléfono también en
  WebKit con iPhone emulado vía `PW_WEBKIT`):
  - Modo pendientes en escritorio: «Imprimir» llama a `window.print` (contado con un doble que avisa
    `beforeprint`/`afterprint`), la hoja va a ≥2 550 px de ancho, se cierra y marca; sin pregunta.
  - Ficha en escritorio: abrir y cerrar no gasta folio; si el navegador no abre el diálogo no se
    marca y se dice; «Imprimir otra vez» usa la misma hoja y entonces marca.
  - «Formatos» (4-30-200, sin pendiente): `window.print` llamado tras el clic.
  - Teléfono (Chromium y WebKit): `share` simulado que exige el toque, como el real; AbortError → no
    marca y lo dice; resuelto → marca (misma hoja); NotAllowedError → línea de atención con abrir y
    descargar; sin `canShare` → pestaña nueva y no marca.
  - Censo de 60 pacientes a 1280 y 390 (y WebKit): la vista previa tiene todas las hojas como
    imágenes reales, llega a «Hoja N de N»; en escritorio al papel van todas; en el teléfono
    cancelar y compartir.
  - El modal del censo abre siempre (1280 y 390): repetido, reabriendo a 60/150/300 ms de la
    salida, tras navegar a Resumen y volver, y tras «atrás»; sin recargar la página.
  - «Anexar recomendaciones» a 320/390/1280: 44 px, sin desbordar, y el anexo entra o sale del PDF.
- e2e existentes ajustadas (ya no hay descarga automática): `formatos-imprimibles`,
  `pendientes-con-ciclo`, `integracion-formatos`, `censo-impreso`, `censo-impreso-papel` (ahora
  comprueba 300 ppp y `@page` de carta horizontal) y la de t3 `iniciar-protocolo`.
- `BASE_REF=origin/develop npm run verificar`: frontera, secretos y aislamiento limpios.
- Suite e2e completa (Chromium «headless shell», `--trace off`, 4 procesos, con `PW_WEBKIT` para
  las de teléfono): primera vuelta 370 bien y 3 mal, por pruebas mías mal ajustadas (aviso del papel
  que ahora siempre sale en escritorio, espera corta en WebKit, marcar antes de que cerrara la
  hoja). Se corrigieron y pasaron solas. Segunda vuelta completa: 369 bien y 4 mal. Dos eran la
  previa del censo a 390, que leía el número de hojas antes de tiempo; la prueba ahora espera a que
  coincida con el del servidor. Las otras dos eran `jefatura` (turno 24:00, se quedó en `/entrar`) y
  `pase-de-visita` (390), que no tocan nada de esto. Las cuatro pasan al volver a correrlas (27/27
  junto con todo `impresion-fiable`). Las dos ajenas fallan solo con la máquina cargada y no
  dependen de la hora del día.
- **Corrida final, tras fusionar t1, t3 y t4** (base reiniciada con 0500, 0510, 0530 y 0540; tipos
  regenerados sin diferencias; `bd-local.sh todo` bien; lint, tipos, pruebas, formato, build y
  `verificar` limpios): e2e completa con 385 bien, 136 omitidas (capturas y otras que se encienden
  con variables) y 1 mal: `columnas-tipo-hospital` en WebKit (arrastrar columnas, nada de
  impresión), que pasó en las corridas anteriores y vuelve a pasar sola. Junto con ella pasan
  también solos `modo-pendientes` y `pase-de-visita`, que fallaron una vez con la máquina cargada:
  25/25.
- **El CI del PR 44 (PDF vacío en 8 pruebas).** No es un defecto de la app: es el mismo de
  «Nota: el impreso en el CI (2)» en `f1-censo-impreso.md`. En el Chromium que instala
  `playwright install` (el del CI), `response.body()` devuelve 0 bytes cuando la página ya leyó el
  cuerpo con `Response.blob()`, que es justo lo que hacen el modal del censo y la hoja de formatos.
  La app recibe el PDF entero (lo dibuja, lo imprime y lo comparte). Se reprodujo aquí con ese
  Chromium (`CI=1`, `PLAYWRIGHT_BROWSERS_PATH` propio): «The PDF file is empty». Arreglo en
  `e2e/apoyo/impresion.ts`: `capturarPdfs` toma el cuerpo al pasar por la red (`page.route` +
  `route.fetch()`), guarda solo lo que empieza con `%PDF-` y reenvía la respuesta tal cual.
  `imprimirFormato` y la prueba de «Anexar recomendaciones» lo usan (esta última elige el PDF por
  la opción pedida, porque las vistas previas canceladas pueden acabar fuera de orden).
  `imprimirFormato` pone además la impresora simulada si la prueba no la puso: el `print()` nativo
  del «headless shell» del CI, con la máquina cargada, llegó a dejar la hoja abierta más de 45 s.
  Las 5 specs afectadas, en modo CI (Chromium del CI, 2 trabajadores, sin reintentos): 29 bien
  y 6 omitidas (capturas), dos corridas seguidas.

## Límites francos

- La web no sabe si el papel salió de la impresora. Se marca con el diálogo abierto (escritorio) o con
  la hoja de compartir terminada (teléfono). Si alguien abre el diálogo y lo cancela, queda marcado:
  «Deshacer» está en el aviso.
- Firefox y Safari de escritorio disparan `beforeprint` un momento después de `print()`; se esperan
  hasta 2 s. Si un navegador no lo dispara (no conozco uno de los cuatro que no lo haga), la hoja no
  se marca y se dice.
- Safari puede ignorar `print()` si no viene de un toque. El censo dibuja antes, así que el toque
  vale; en formatos, si el dibujo tarda, puede pasar: se ve la línea «no abrió el diálogo» y el
  segundo toque ya es inmediato (hojas listas).
- En el iPhone, qué hace «Imprimir» dentro de la hoja de compartir (AirPrint) lo decide iOS; lo que
  hacemos es abrirla en el toque y marcar solo si se compartió. Que AirPrint termine bien no lo vemos.
- En teléfonos sin hoja de compartir archivos (algunos navegadores de Android), el PDF se abre en
  otra pestaña y **no se marca**. Hay que usar «Ya la entregué sin imprimir» (antes de emitir) o
  volver a abrir desde un navegador que comparta.
- Impresión en raster (300 ppp), no vectorial: ver arriba.
- No probé en Edge ni en Safari reales (no los hay aquí), ni en un iPhone de verdad.

## Preguntas abiertas para Ángel

1. Teléfono sin hoja de compartir (p. ej. Firefox en Android): ¿debe poder marcarlo con algo tras
   abrir el PDF en otra pestaña, o basta con «Ya la entregué sin imprimir»?
2. Si se abre el diálogo de impresión y se cancela, hoy queda marcado (con «Deshacer»). ¿Está bien
   así?
3. ¿Quieres que el PDF vectorial se pueda imprimir desde «Abrir el documento» como opción
   recomendada para hojas con letra muy chica, o basta el raster a 300 ppp?

## Capturas

`docs/capturas/t2-impresion/` a 390 y 1280 (`CAPTURAS_T2=1 npx playwright test
e2e/impresion-fiable.spec.ts -g capturas`): vista previa del censo y su segunda hoja, el anexo,
«no se compartió» / «sin diálogo» en el censo, la solicitud con su vista previa y la línea de
atención cuando no salió.
