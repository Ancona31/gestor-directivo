# u1 · Imprimir desde el iPad (4 dic)

Rama `u1-impresion-ipad` (desde `foundation`). Datos ficticios; nada de integración con sistemas
del IMSS. Sin migraciones.

Lo que reportó Ángel (iPad; iPhone y PC bien):
1. **App instalada** (pantalla de inicio): «Imprimir» no abre la ventana de impresión; sale «no
   abrió el diálogo»; «Abrir el documento» abre el PDF en otra ventana cuyos botones no sirven; el
   pendiente nunca se marca.
2. **Safari**: sí abre la ventana de impresión, pero al elegir impresora sale «una captura de
   pantalla de la ventana», no la hoja. Igual en censo y formatos.

## La causa, en llano (para Ángel)

1. El iPad, desde iPadOS 13, se presenta ante las páginas como si fuera una Mac, y su pantalla es
   ancha. La app lo trataba como computadora y usaba la ventana de impresión del navegador; al
   iPhone, por ser angosto, le tocaba «Compartir», que sí funciona.
2. En la app instalada, iOS no abre la ventana de impresión de una página: la orden se pierde sin
   aviso. Por eso salía «no abrió el diálogo».
3. En Safari, iOS avisa «ya terminé de imprimir» en cuanto dibuja la vista previa, con la ventana
   aún abierta. La app, al recibir ese aviso, quitaba la hoja; al elegir impresora, iOS vuelve a
   dibujar y ya solo encontraba la pantalla.
4. El iPhone no fallaba porque nunca usó la ventana de impresión: siempre compartió el PDF.
5. Ahora el iPad comparte el PDF, como el iPhone (la hoja de compartir trae «Imprimir»).

## La causa, con evidencia

### Cómo decidía la app (código)

- Formatos (`HojaSolicitud.tsx`): teléfono si `(max-width: 639px)`; si no, escritorio →
  `window.print()`. Un iPad (768–1366 px) caía siempre en escritorio, parado o acostado.
- Censo (`ModalImprimir.tsx`): teléfono si se abría desde el menú de la vista angosta (< 1024 px,
  `lg:hidden`); escritorio si desde el botón de la vista ancha. El iPad **parado** (p. ej. 820 px)
  ya compartía en el censo; el iPad **acostado** (1180 px) iba a `window.print()`. Formatos y modo
  pendientes, en cualquier orientación, a `window.print()`.
- Nadie miraba el aparato, solo el ancho. Y el iPad no se puede distinguir de una Mac por el
  agente de usuario: desde iPadOS 13 Safari manda el de Mac («Macintosh», `navigator.platform`
  «MacIntel»). Lo que sí cambia es la pantalla táctil: `navigator.maxTouchPoints` es 5 en un iPad
  y 0 en una Mac ([foro de Apple](https://developer.apple.com/forums/thread/119186)).

### App instalada: `window.print()` no hace nada

No hay documento oficial de Apple; hay reportes de desarrolladores, de iOS 9 a hoy, de que en una
app web abierta desde la pantalla de inicio `window.print()` no abre nada o abre una ventana inútil
([foro de Apple, 2015](https://developer.apple.com/forums/thread/22911), y varios proyectos que
por eso imprimen con la hoja de compartir: p. ej.
[kylehoehns/benchcard#500](https://github.com/kylehoehns/benchcard/issues/500)). Cuadra con lo que
vio Ángel: la app esperó 2 s el aviso `beforeprint` y dijo «no abrió el diálogo».

### Safari: se imprimía la pantalla (reproducido)

- **WebKit, código fuente** (`Source/WebKit/WebProcess/WebPage/WebPage.cpp` e
  `ios/WebPageIOS.mm`, rama `main`): en iOS, `computePagesForPrintingiOS` llama a
  `beginPrinting` (que dispara `beforeprint` y maqueta la página para imprimir), y `drawToPDFiOS`
  dibuja y llama a `endPrinting`, que dispara `afterprint`. En `_WKWebViewPrintFormatter.mm`,
  `_recalcPageCount` (lo que UIKit llama al cambiar impresora o papel) invalida lo dibujado y vuelve
  a pedir la maquetación de la página **tal como esté en ese momento**.
- **WebKit, error 245171** ([bugs.webkit.org](https://bugs.webkit.org/show_bug.cgi?id=245171),
  abierto): «Afterprint event is fired before print dialog closed», solo en iOS/iPadOS.
- **La app** (`entrega.ts`, `imprimirHojas`): al recibir `afterprint` llamaba a
  `limpiarImpresion()`, que quita el contenedor con las hojas **y** el estilo `@media print`. En
  formatos, además, `salio()` lo quitaba en cuanto llegaba `beforeprint`. Al elegir impresora, iOS
  volvía a maquetar una página sin hojas y sin estilo de impresión: la pantalla.
- **Reproducido** con una impresora simulada que se porta como la de iOS (`afterprint` con el
  diálogo abierto) y volviendo a maquetar para imprimir (`emulateMedia({ media: "print" })`), con
  el código de `foundation`: al papel van **0 hojas y la pantalla visible**. Con el arreglo:
  1 hoja y nada de la pantalla (prueba «iPad en Safari sin hoja de compartir…»).
- **Hipótesis descartada:** que el `<dialog>` modal abierto (capa superior) se imprimiera encima.
  Comprobado en WebKit y Chromium: con un ancestro `display: none` el diálogo modal no se dibuja al
  imprimir. Se dejó una regla de respaldo (`dialog, ::backdrop, [popover]` ocultos al imprimir).

### «Abrir el documento» en la app instalada

En la app instalada, `<a href="blob:…" target="_blank">` abre el PDF en una vista aparte de iOS. Esa
vista no comparte ni imprime un documento `blob:` de la app (es memoria de la app, no un archivo
con dirección). No lo pude reproducir aquí (no hay iOS); es lo que describió Ángel.

## El arreglo

- **`src/componentes/impresion/camino.ts`** (nuevo, puro, con prueba unitaria):
  `caminoDeEntrega(entorno)` → `"compartir" | "imprimir" | "abrir"`.
  - Teléfono (la distribución angosta de siempre): compartir; sin hoja de compartir, abrir. **El
    iPhone no cambia.**
  - iPad / iPhone (`navigator.platform` «iPad»/«iPhone», o «MacIntel» con `maxTouchPoints > 1`) o
    Android (`userAgentData.platform`), con `navigator.canShare({ files })`: **compartir**, en
    cualquier orientación, en Safari y en la app instalada.
  - iPad/iPhone en la app instalada sin hoja de compartir (iPadOS < 15): abrir; nunca
    `window.print()`.
  - Lo demás: el diálogo de impresión. **Mac** (Safari también comparte, `maxTouchPoints` 0) y
    **PC con o sin pantalla táctil** (Edge comparte en Windows, pero su plataforma es Windows) siguen
    con `window.print()`.
  - No se lee el texto del agente de usuario; solo plataforma, puntos táctiles y `canShare`.
- **`HojaSolicitud.tsx`** (formatos, ficha, «Formatos», modo pendientes) y **`ModalImprimir.tsx`**
  (censo): el camino se decide al abrir con `caminoDeEntrega`; la distribución del modal sigue
  siendo la de pantalla ancha en el iPad acostado. Se marca solo si `navigator.share` resolvió;
  cancelar no marca y lo dice (igual que en el iPhone). El aviso del papel («elige Carta en el
  diálogo») solo sale en el camino de imprimir. Los mensajes de compartir ya no dicen «El teléfono»
  («No se abrió la hoja de compartir…»).
- **`entrega.ts`**: las hojas de impresión ya no se quitan con `afterprint` (ni en formatos al
  marcar); se quitan cuando la persona vuelve a tocar la página o el teclado (señal de que el
  diálogo se cerró), al imprimir otra vez o al cerrar/abrir el modal. En pantalla están ocultas, así
  que no estorban. Así, si un iPad llega al diálogo de impresión, sale la hoja y no la pantalla.
- **`PanelEntrega.tsx`**: en la app instalada de iPad o iPhone, en lugar de «Abrir el documento»
  (callejón) ofrece «Compartir o imprimir» (la hoja de compartir con el PDF, en el mismo toque;
  en formatos, si se comparte, marca) y «Descargar».
- Sin la pregunta «¿Se imprimió?». Sin cambios de firma para quien usa `HojaSolicitud` (mismas
  props) ni en SQL.

## Verificación

- `npm ci`, `npm run lint`, `npm run tipos`, `npm run formato:verificar`: limpios.
- `npm run pruebas`: 115 archivos, 1 281 pruebas, todas bien (incluye
  `src/componentes/impresion/camino.test.ts`: iPad en Safari y en la app instalada, iPad viejo sin
  hoja de compartir, iPhone, Mac con Safari y Chrome, Mac con app en el Dock, PC táctil y no táctil,
  ventana angosta en la PC, tableta Android).
- `npm run build`: compila. `BASE_REF=origin/develop npm run verificar`: limpio.
- e2e nuevas en `e2e/impresion-fiable.spec.ts` (sección «iPad»; ayudantes `simularAparato`,
  `impresoraDeIOS` y `loQueSaleAlPapel` en `e2e/apoyo/impresion.ts`; los PDF se toman con
  `capturarPdfs`, nunca con `response.body()`). Corren en Chromium con el iPad simulado (lo que
  decide es JavaScript de la app) y, con `PW_WEBKIT`, también en WebKit con `isMobile`:
  - Ficha, iPad parado (820×1180) y acostado (1180×820), Safari y app instalada: comparte; cancelar
    no marca y lo dice; compartir marca (misma hoja, un folio); `window.print` nunca se llama; en la
    app instalada no hay «Abrir el documento» y sí «Compartir o imprimir» (que marca) y «Descargar».
  - Censo, mismas cuatro combinaciones: comparte; cancelar lo dice; compartir → «Censo listo»;
    nunca `window.print`.
  - Modo pendientes, iPad acostado, Safari y app instalada: comparte y marca solo si se compartió.
  - «Formatos» sin pendiente (4-30-200), iPad acostado: comparte.
  - iPad en Safari sin hoja de compartir: va al diálogo; tras `afterprint` adelantado, al volver a
    maquetar para imprimir sale 1 hoja y nada de la pantalla; al tocar la página se limpia.
  - iPad instalado sin hoja de compartir: no llama a `window.print`; abre el documento y no marca.
  - Mac con Safari y PC táctil con Edge (ambos pueden compartir): siguen con el diálogo de
    impresión en ficha y censo; no se comparte.
  - **Con el código de `foundation`** (mismas pruebas, app recompilada sin el arreglo): fallan 12 de
    15 (solo pasan Mac, PC táctil y el censo con iPad parado en Safari, que ya compartía). La del
    diálogo da `{ hojas: 0, pantalla: true }`: la pantalla al papel.
  - Con el arreglo: 15/15 en Chromium; con `PW_WEBKIT`, 32/33 a la primera (la de «Formatos» en
    WebKit tocaba «Imprimir» justo cuando se desactivaba por la vista previa nueva: la prueba ahora
    espera la vista previa; 3/3 repetida) y las de teléfono de t2 siguen bien en Chromium y WebKit.

- **Suite e2e completa** (Supabase local propio `gd-u1-ipad`, API 59621 / base 59622, app en el
  puerto 3196; Chromium «headless shell», `--trace off`, 4 procesos, con `PW_WEBKIT`): 436 bien,
  130 omitidas (capturas y las que se encienden con variables), 1 mal:
  `censo-impreso-papel` («con visor de PDF»), que comprobaba que el contenedor de impresión se quita
  justo después de `afterprint`, que es lo que este arreglo cambia a propósito. Ajustada: ahora
  comprueba que queda oculto en pantalla y que se quita con el siguiente toque; pasa.
- **Modo CI** (Chromium de `playwright install` en carpeta propia, `CI=1`, build + `next start`,
  2 procesos, sin reintentos) con las specs de impresión (`impresion-fiable`, `censo-impreso`,
  `censo-impreso-papel`, `formatos-imprimibles`, `pendientes-con-ciclo`, `integracion-formatos`,
  `iniciar-protocolo`): las tres primeras vueltas tuvieron 1 falla cada una, distinta cada vez.
  Dos («Formatos» 4-30-200 en `impresion-fiable` y en `formatos-imprimibles`) eran de las pruebas:
  el clic en «Imprimir» caía justo cuando se desactivaba por la vista previa que se pide 450 ms
  después de tocar «Cardiología» (ya existía; se notó con la máquina cargada). Arreglo en
  `imprimirFormato` (`e2e/apoyo/impresion.ts`) y en la prueba de «Formatos»: esperar ese plazo antes
  de mirar. La tercera (`integracion-formatos`, desde Resumen de piso) dejó la hoja emitida y
  abierta más de 45 s una vez; repetida 4 veces sola y en las dos vueltas siguientes, pasó: no la
  pude reproducir (el informe t2 vio algo parecido con la máquina cargada). **Dos vueltas
  completas seguidas tras el ajuste: 50 bien y 7 omitidas (capturas), sin fallas.**

## Lo que no pude comprobar (y solo Ángel puede, en su iPad)

Aquí no hay iPad ni iOS: la emulación cambia lo que la página lee (`navigator.platform`,
`maxTouchPoints`, `standalone`, `canShare`) y simula la hoja de compartir y la impresora de iOS. Lo
que hace iOS de verdad dentro de la hoja de compartir (AirPrint) no se ve desde la web.

Pasos (con una solicitud de prueba y el censo, en datos de prueba):

**A. App instalada (pantalla de inicio).** Si la tenía instalada, ciérrala del todo (deslizar hacia
arriba) y ábrela otra vez para que cargue la versión nueva.
1. iPad **acostado**: abre un pendiente «Imprimir solicitud» (o ficha → Más → Formatos → 4-30-200).
   Toca «Imprimir». Debe abrir la **hoja de compartir** (no la ventana de impresión). Si en vez de
   abrirla aparece el botón «Compartir o imprimir», tócalo (pasa si la red tardó).
2. En la hoja de compartir toca «Imprimir», elige impresora e imprime. Debe salir **la solicitud**.
   Al volver, la hoja se cierra y el pendiente queda marcado («Solicitud impresa»).
3. Repite y esta vez cierra la hoja de compartir sin elegir nada: debe decir «No se compartió, así
   que no se marcó como hecho» y el pendiente **no** se marca. Debajo: «Compartir o imprimir» y
   «Descargar» (ya no «Abrir el documento»).
4. Censo → Imprimir censo → «Imprimir»: hoja de compartir → Imprimir → debe salir el censo.
5. Gira el iPad (parado) y repite 1 y 4.

**B. Safari (sin instalar).** Repite A.1–A.5 en Safari. Debe ser igual: hoja de compartir, no la
ventana de impresión.

**C. Si algo falla**, dime en qué paso y qué se vio (o una captura). Dato útil: versión de iPadOS
(Ajustes → General → Información).

## Límites francos

- Como en el iPhone: se marca cuando la hoja de compartir terminó con una acción (imprimir, guardar
  en Archivos, AirDrop…). Qué responde iOS si dentro de ella se elige «Imprimir» y luego se cancela
  la impresión no lo puedo ver desde aquí; si lo da por compartido, queda marcado (con «Deshacer»
  en el aviso).
- En un iPad con teclado y trackpad sigue el camino de compartir (es el aparato, no el puntero).
- Tabletas Android con hoja de compartir: también comparten ahora (antes iban al diálogo, que en
  Chrome de Android sí funciona). No lo probé en una tableta real.
- «Descargar» en la app instalada de iOS: no pude comprobar que iOS guarde el archivo desde ahí;
  «Compartir o imprimir» es la salida principal.

## Preguntas abiertas

1. ¿Las tabletas Android también deben compartir (como ahora) o prefieres que conserven la ventana
   de impresión de Chrome? Nadie las ha reportado; lo hice así por coherencia con el iPad.
