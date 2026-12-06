# b1 · La barra de menú no se queda pegada abajo

Rama `b1-barra-de-menu-pegada-abajo` sobre `foundation` (8bbf915). Defecto del jefe (6 dic): en
«Resumen», modo oscuro, la barra inferior (Resumen · Censo · Ingresar · Más) «se queda pegada en
medio de la pantalla» al desplazar, con contenido visible debajo. Dato añadido por el jefe:
**iPhone, app instalada (PWA standalone), «creo que pasa después de girar el dispositivo»**.

## Resultado en una línea

No se reproduce en Chromium ni en WebKit de Playwright en ningún escenario (180 mediciones antes del
cambio, todas con la barra en el fondo exacto). El código de la app no tiene ninguno de los patrones
que despegan un fijo. Lo que coincide con la captura y con el dato del jefe es un defecto de WebKit
en la app instalada: tras girar, el viewport de diseño se queda con el alto de la orientación
anterior. Como no se puede emular, se arregló así: la barra va anclada por `bottom` y fuera de todo
ancestro con transform, y un ancla que mide el desfase y lo corrige. Hay pruebas de invariante y una
guarda.

## Cómo está la barra (comprobado)

- `BarraPestanas` (`src/componentes/ui/BarraPestanas.tsx`): `nav` con `position: fixed; inset-x: 0;
  bottom: 0` y relleno `max(0.875rem, env(safe-area-inset-bottom))`. Ya se anclaba por `bottom` con
  zona segura, sin `100vh`, sin `top: calc()` y sin alto calculado en JS.
- Está fuera de `[data-escena]`, la única caja que se transforma (retraída por hojas y alertas,
  empujada por la ficha del teléfono). Es hermana de la escena dentro de `.lienzo-ambiente`
  (`position: relative; isolation: isolate`, que no crea bloque contenedor para lo fijo), y
  luego vienen `body` y `html`.
- El contenido reserva su espacio: `#contenido` lleva `pb-[calc(env(safe-area-inset-bottom)+4.75rem)]`,
  que siempre es mayor o igual que el alto de la barra (62 px + `max(14px, zona segura)`).

## Hipótesis revisadas, con evidencia

| Hipótesis | Evidencia | Veredicto |
| --- | --- | --- |
| `fixed` bajo un ancestro con transform, filter, backdrop-filter, contain, will-change, perspective o scale | El sondeo recorrió los ancestros de la barra en cada medición: 0 de 180 con alguno. La guarda nueva revisa todos los fijos visibles en /hoy y /censo, en reposo y tras abrir y cerrar la ficha: ninguno atrapado. | Descartada |
| Transform residual tras la ficha empujada, una hoja o una transición de vista | Mediciones tras abrir y cerrar la ficha y tras ir y volver por las pestañas (transición «pestana»): hueco 0 y escena sin transform | Descartada |
| Alto guardado al montar (`100vh`, `--vh`, `innerHeight`) | `grep`: ningún `100vh`/`--vh`/`svh`/`lvh` en la app. `innerHeight` solo en Popover, BurbujaIcono, Hoja y useDialogo (al abrir, para el origen de la escala) y en BarraSigue (escuchaba solo `resize`; ahora también giro, `visualViewport` y el ancla) | Descartada para la barra; BarraSigue endurecida |
| `position: sticky` dentro de un contenedor con scroll propio | La barra no es sticky. Los sticky de la app (encabezados, pie de embudos y modo pendientes) no la contienen | Descartada |
| `AvisoVersionNueva` / `useOcupacion` | El aviso es un `fixed top-3` que no toca la barra. `useOcupacion` solo marca «ocupado» y no mide alturas | Descartada |
| Encabezado contraído | Es `sticky top-0` dentro de la escena, sin efecto sobre la barra (e2e `encabezado-telefono` en verde) | Descartada |
| `md:hidden` (iPad ≥ 768 px) | En 768 px o más la barra no existe (hay barra lateral). Si la captura muestra la barra, el ancho era menor de 768 px: iPhone, iPad mini a 744 o Split View | Coherente con el dato «iPhone» |
| Manifest y meta viewport | `orientation: "any"`, `display: "standalone"`, `viewport-fit=cover`, `width=device-width, initial-scale=1`: correctos. Se dejan igual | Sin cambio |
| **Viewport de diseño desfasado tras girar en la PWA de iOS** | No se puede emular: Playwright redimensiona el viewport de verdad y no trae el modo standalone del iPhone. Pero la geometría coincide: un iPhone en horizontal mide ~390 px de alto; si al volver a vertical (844) lo fijo se sigue anclando a 390, la barra termina hacia el 45–55 % de la altura, con contenido visible debajo, y desplazar no lo arregla. Es lo que describe la captura | **Causa más probable; arreglada sin emulación posible** |

Antes del cambio, el sondeo cubrió en Chromium y WebKit los tamaños 390×844 (iPhone 15 en WebKit),
744×1133, 700×1000, 507×1100 y 767×1024. En cada uno: inicio, medio, fondo, alto encogido al 70 % y
restaurado, ficha abierta y cerrada, ir al Censo y volver, y tres giros a media página. Resultado:
el borde inferior de la barra siempre a 0 px del fondo en vertical. En horizontal, ≥ 768 px, lo
medido es la barra lateral (10 px, su `bottom-2.5`). Datos: `b1-capturas/antes-sondeo-*.json` y
`despues-sondeo-*.json`.

## Qué cambió

1. **`AnclaViewport`** (`src/componentes/ui/AnclaViewport.tsx`, montado en `src/app/layout.tsx`,
   hijo directo de `body`). Solo corre en la app instalada de iPhone o iPad (`anclajeAplica`); en
   Safari con barras y en Android no hace nada, porque ahí las barras del navegador se animan al
   desplazar. Mide un centinela fijo (`bottom: 0`, alto 0) contra el fondo visible
   (`visualViewport.height + offsetTop`). Mide al girar, en `resize`, en `visualViewport.resize` y
   `scroll`, al volver a la app y al desplazar (como mucho un cuadro). No compara con zoom de dedos
   ni con el teclado abierto. Si hay desfase:
   - reasigna el meta viewport (variante sin efecto `shrink-to-fit=no`, alternada) para que WebKit
     recalcule el viewport de diseño;
   - si dos cuadros después sigue el desfase, lo compensa con `--desfase-viewport` en `<html>`. Los
     fijos de abajo lo restan de su `bottom`. El centinela no lo usa: la medida es siempre la cruda
     y la compensación se quita sola cuando WebKit se corrige. Para diagnóstico deja
     `html[data-viewport-desfasado]`.
   - Lógica pura y probada: `src/lib/navegacion/viewport.ts` (+ `viewport.test.ts`).
2. **Fijos de abajo** con `data-fijo-abajo` y la compensación en su `bottom`: la barra de pestañas,
   `PastillaPase` y `BarraSigue`. Sin el ancla, la variable vale 0 y no cambia nada.
3. **`BarraSigue`** vuelve a medir la barra de pestañas al girar, en `visualViewport.resize` y
   cuando el ancla corrige. Antes solo escuchaba `resize`.

## Otros elementos flotantes revisados

Revisados con el mismo criterio. La guarda e2e los cubre en /hoy y /censo.

- Barra lateral (`BarraLateralBloques`, `BarraLateral`): `top` + `bottom` en ≥ md, sin ancestros
  que la atrapen. Bien.
- `PastillaPase`, `BarraSigue`: `bottom` + zona segura. Ahora también llevan la compensación.
- `AvisoVersionNueva`, `VigiladorSesion`, `Notificacion`: van arriba, con `top` + zona segura. Bien.
- `Inspector` (≥ lg, escritorio): `bottom-2`. No aplica al iPhone.
- `PantallaEmpujada` y velo: `fixed inset-0`, por portal al `body`, fuera de la escena. Bien.
- Hoja, `TarjetaModal`, `EmbudoGuiado`, `Popover`, `BurbujaIcono`: viven en `<dialog>` modal (capa
  superior), donde lo fijo es del diálogo a propósito.
- Encabezados `sticky` (`Pantalla`, `BarraSuperior`, `BarraHerramientas`): dentro de la escena,
  pegados al documento. No dependen del alto del viewport.

Fuera de alcance, sin tocar: `Hoja.prepararEscena` y `useDialogo` toman el primer `[data-escena]`
del documento. Con rutas ocultas por `<Activity>`, ese puede ser uno oculto, y entonces la escena
visible no se retrae. `PantallaEmpujada` ya usa `escenaVisible()`. Es cosmético y no toca la barra.

## Pruebas

- `e2e/barra-pegada-abajo.spec.ts`:
  1. **Invariante**, en Chromium y WebKit (iPhone 15 en WebKit para 390 px). Tamaños: 390×844,
     744×1133, 507×1100 y 767×1024. Escenarios: inicio, medio, fondo, alto encogido y restaurado,
     tres giros a media página y luego desplazar, ficha abierta y cerrada, ir al Censo y volver por
     las pestañas. En todos, el borde inferior de la barra está a 0 px del fondo del viewport, y al
     fondo de la página el contenido termina arriba de la píldora.
  2. **Guarda**: ningún `position: fixed` visible queda bajo un ancestro que cree bloque contenedor
     (salvo dentro de un `<dialog>`). Se revisa en reposo, tras la ficha y en el Censo. La guarda se
     prueba a sí misma: pone un `transform` en `.lienzo-ambiente` y comprueba que detecta la barra.
  3. **Ancla** (WebKit, iPhone, `navigator.standalone`): con lo visible 300 px más corto que el
     viewport de diseño, primero reasigna el meta viewport y luego sube la barra al fondo visible,
     también al desplazar. Al corregirse, quita la compensación.
  4. Fuera de la app instalada (Chromium), el ancla no toca ni el meta ni la variable.
- `src/lib/navegacion/viewport.test.ts`: 7 casos (desfase, zoom, teclado, desplazamiento visible,
  alternancia del meta, cuándo aplica).

## Capturas (`b1-capturas/`)

`antes-*`: build de `foundation`, sondeo antes del cambio. `despues-*`: con el cambio. Son WebKit
390×844 al fondo y tras tres giros, WebKit 744×1133 tras giros y Chromium 507×1100 tras giros. En
todas la barra está en el fondo: el defecto no aparece fuera del iPhone real.

## Qué hace falta del jefe para cerrar

Confirmar en su iPhone, con la app instalada y esta versión, girando vertical → horizontal → vertical
a media página de «Resumen»:

- si la barra queda en su lugar, queda confirmado;
- si vuelve a despegarse, mandar el modelo de iPhone, la versión de iOS y una captura justo
  después del giro. Con el iPhone conectado a una Mac (Web Inspector de Safari), el valor de
  `document.documentElement.dataset.viewportDesfasado` dice si el ancla vio el desfase (y cuánto).

## Verificación

Supabase local propio: `gd_b1`, puertos 56520–56522. `supabase/config.toml` se restauró y la pila se
detuvo al terminar.

| Comando | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con estilo Prettier |
| `npm run pruebas` | 1505 de 1505 |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| e2e `barra-pegada-abajo` | 4 de 4 |
| e2e vecinos (`encabezado-telefono`, `censo-pantallas`, `censo-pantallas-2`, `hoy-en-el-piso`, `censo-burbuja`) | 22 de 22 (con `barra-pegada-abajo` en la misma corrida) |
