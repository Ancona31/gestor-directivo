# f1-acabado-visual: la app con el acabado de las maquetas aprobadas

Rama `f1-acabado-visual` (desde `origin/foundation` 11f1107). Fuente de verdad: el `<style>` de `docs/maquetas/embudos-salida.html`, `censo.html`, `embudos-ingreso.html`, `interacciones.html` y, solo para tokens, ambiente, vidrio y tarjetas, `navegacion-bloques.html` (no se construyó la navegación por bloques ni el tablero). Las cinco maquetas comparten el mismo bloque de tokens (las primeras 120 líneas de `censo.html` y `embudos-salida.html` son idénticas).

**Solo acabado.** No cambió estructura de pantallas, textos, comportamiento ni lógica. Sin SQL ni migraciones. El arreglo es en el origen: tokens de `src/app/globals.css` y componentes compartidos de `src/componentes/ui/` (más el color de una insignia en los dos marcos). Ninguna pantalla se retocó una por una.

## Por qué la app se veía "apagada"

1. **Tipografía.** La pila de la app empezaba con `system-ui`. En Linux, Chrome resuelve `system-ui` a la fuente del escritorio: Ubuntu, en la computadora de Ángel. La maqueta no usa `system-ui` (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, sans-serif`), así que en Linux cae a Roboto o a la `sans-serif` de fontconfig. Ahora la app usa exactamente la pila de la maqueta. En Mac e iPhone no cambia nada: `-apple-system` es SF.
2. **Ambiente.** La app pintaba sus manchones con los tonos sólidos de cada zona mezclados al 16 % (claro) o 22 % (oscuro). En oscuro, el tono profundo del ambiente clínico (`#0b3a6e`) al 22 % sobre negro casi no se ve. Además estaban colocados en otro lugar que en la maqueta. Ahora usa los tres resplandores `--amb1/2/3` de la maqueta, con sus valores RGBA y su geometría.
3. **Vidrio de la barra lateral.** Usaba la variante `vidrio-herramientas`: base al 62 % y desenfoque de 18 px. Con eso el material quedaba casi opaco y gris. La maqueta del censo usa el vidrio claro por omisión: 12 %, 6 px, 190 %, brillo 1.06.
4. **Selección y acabado.** La fila elegida era un bloque azul sólido. Los mosaicos eran planos. Las tarjetas no tenían canto. Los separadores eran opacos y de 1 px. Los títulos usaban el tracking de iOS y no el de la maqueta.

## Divergencias: maqueta, app antes y app después

| # | Elemento | Maqueta | App antes | App después |
|---|---|---|---|---|
| 1 | Pila tipográfica | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, sans-serif` | `system-ui, -apple-system, …, "Helvetica Neue", Arial, sans-serif` (Ubuntu en Linux) | La de la maqueta. `--font-redondeada` también sin `system-ui` |
| 2 | Cuerpo 17 px | −0.022em | −0.025em | −0.022em |
| 3 | Título grande 34/41 | 700 · −0.035em | 700 · −0.022em | 700 · −0.035em |
| 4 | Título 28 | 700 · −0.03em | 700 · −0.016em | 700 · −0.03em |
| 5 | Título 22 | 700 · −0.03em | 700 · −0.012em | 700 · −0.03em |
| 6 | Título 20 (secciones) | 700 · −0.025em | 600 · −0.01em | 700 · −0.025em |
| 7 | Encabezado 17 | 600 · −0.02/−0.022em | 600 · −0.025em | 600 · −0.022em |
| 8 | Texto chico 13/12/11 | hereda −0.022em | −0.006em / 0 / +0.006em | −0.01em / −0.005em / 0 (ver "Distinto a propósito") |
| 9 | Ambiente claro | `rgba(16,70,150,.22)`, `rgba(40,120,200,.15)`, `rgba(140,190,235,.22)` | `#6fa8dc`·25.6 %, `#0b3a6e`·16 %, `#0b3a6e`·11 % | Los de la maqueta |
| 10 | Ambiente oscuro | `rgba(20,80,170,.40)`, `rgba(30,100,190,.22)`, `rgba(70,140,210,.14)` | `#6fa8dc`·35 %, `#0b3a6e`·22 %, `#0b3a6e`·15 % | Los de la maqueta |
| 11 | Geometría del ambiente (escritorio) | `55% 75% at 0 0` · `45% 55% at 100% 0` · `60% 60% at 20% 100%`, a toda la ventana | `55% 45% at 88% −8%` · `48% 42% at −6% 38%` · `60% 50% at 70% 110%` | La de la maqueta, capa fija |
| 12 | Geometría del ambiente (teléfono) | `.ambient`: 520 px arriba, se va al desplazar (`60% 70% at 12% 8%` · `50% 60% at 88% 0` · `40% 50% at 60% 40%`) | Igual que escritorio, fija | La de la maqueta: absoluta, 520 px, se desplaza con el contenido |
| 13 | Vidrio de la barra lateral | 12 % · 6 px · 190 % · 1.06 | 62 % · 18 px · 190 % · 1.06 | 12 % · 6 px · 190 % · 1.06 |
| 14 | Barra lateral: caja | a 10 px del borde, 242 px, radio 24, relleno 14/10/10 | a 8 px, 236/248 px, radio 22, relleno 12/8/8 | 10 px, 228 px (md) / 242 px (lg), radio 24, relleno 14/10/10 |
| 15 | Barra lateral: fila | 30 px, 13 px 500, radio 9, relleno 3/8, gap 9 | 36 px (fino) / 44 px (táctil), 15 px 400, radio 10 | 30 px con puntero fino (44 px táctil, 15 px), 13 px 500, radio 9, gap 9 |
| 16 | Barra lateral: elegido | `color-mix(blue 15%, transparent)`, texto azul, 600 | Bloque `acento-solido` sólido, texto blanco | Tinte azul 15 %, texto `acento-seleccion`, 600 |
| 17 | Barra lateral: mosaico de fila | 20 px, radio 6, ícono 12 | 24 px, radio 6, ícono 15, aro blanco al elegir | 20 px (puntero fino) / 24 px (táctil), sin aro |
| 18 | Barra lateral: rótulo de sección | 11 px, 700, +0.04em, mayúsculas | 11 px, 600, `tracking-wide` (+0.025em) | 11 px, 700, +0.04em |
| 19 | Barra lateral: pie | línea `inset 0 .5px 0 var(--sep)` | sin línea | con línea; insignia "Datos de prueba" en amarillo suave (antes, sólido) |
| 20 | Mosaicos de ícono (`IconoRecuadro`) | `linear-gradient(180deg, color 82 % + blanco → color)` + `inset 0 1px 0 rgba(255,255,255,.28)`, `inset 0 -1px 0 rgba(0,0,0,.08)` | Color plano | Clase compartida `.mosaico`, igual a la maqueta (el embudo ya lo tenía y ahora usa la misma clase) |
| 21 | Tarjetas y listas agrupadas | `box-shadow: 0 0 0 .5px` `rgba(0,0,0,.07)` / `rgba(255,255,255,.09)` | Claro: `0 1px 2px rgba(0,0,0,.03)`; oscuro: nada | Canto de media línea de la maqueta (`--shadow-tarjeta`) en `Tarjeta`, `Lista` y todo `.rounded-grupo.bg-superficie` |
| 22 | Separadores | `rgba(60,60,67,.17)` / `rgba(84,84,88,.6)`, 0.5 px | `#c6c6c8` / `#38383a`, 1 px | Colores de la maqueta; 0.5 px en pantallas 2× y 1 px en 1× (`--grosor-linea`) |
| 23 | Encabezado de lista | 13 px, 600, mayúsculas, +0.02em | 13 px, 400, mayúsculas | 13 px, 600, +0.02em |
| 24 | Filas de lista en escritorio | 15 px, 48 px (`.hrow`, `.crow`) | 17 px, 44 px | 15 px, 48 px con `escritorio:` (≥ 1024 px y puntero fino); el teléfono y la tableta táctil siguen en 17 px |
| 25 | Barra de pestañas | 62 px, relleno 5, rótulo 10.5 px 600, ícono 24 / 1.9; lente con `0 2px 8px var(--sh-1)` | 64 px, relleno 4, 11 px, ícono 23 | Las medidas de la maqueta |
| 26 | Tabla del censo | radio 16, `0 0 0 .5px var(--glass-line)` | radio 14, canto + `0 1px 3px` | radio 16, canto de media línea |
| 27 | Texto secundario sobre vidrio | `--label2` (`rgba(60,60,67,.62)`) | `#6c6c70` | `#58585d` (claro) dentro de `.vidrio`, por AA sobre el ambiente |

Las cosas que ya coincidían se dejaron igual: el vidrio `.vidrio` (base, borde especular, lustre, sombras en capas), los radios de grupo (22) y de hoja (34), las superficies (`#fff`/`#1c1c1e`), los colores de sistema de los mosaicos, el control segmentado, las hojas y los modales.

## Distinto a propósito

- **Grises de texto y azules.** La maqueta usa `--label2 rgba(60,60,67,.62)`, que sobre blanco da 3.6:1, y `#007AFF`/`#0A84FF` con texto blanco encima, que da 4.0:1 y 3.6:1. Ninguno pasa AA para texto normal. La app conserva sus tokens AA: `texto-secundario` `#6c6c70`/`#aeaeb2`, `acento` `#0066d6`/`#3b9bff` y `acento-solido` `#0071e3`. Visualmente es casi lo mismo.
- **Texto de la fila elegida.** El azul de la maqueta sobre el tinte da menos de 4.5:1. Se agregó `acento-seleccion`: `#0057b8` en claro (4.8:1 medido en la captura) y `#7ab8ff` en oscuro (5.0:1).
- **Texto secundario sobre vidrio.** En claro, el rótulo "PISO" de la barra lateral quedaba en 4.35:1 sobre el resplandor. Dentro de `.vidrio`, `texto-secundario` pasa a `#58585d` (5.9:1). En oscuro no cambia: `#aeaeb2` da 5.0:1. Con `prefers-contrast: more` vuelve al color del texto principal.
- **Tracking del texto chico.** En la maqueta, todo hereda −0.022em del `body`, también lo de 11 a 13 px. Con SF eso se compensa porque SF Text ya viene abierto en tamaños chicos, pero con Roboto, Segoe o Inter a 12 px se aprieta demasiado. Por eso el pie quedó en −0.01em, la leyenda en −0.005em y la leyenda 2 en 0.
- **Separadores de 1 px en pantallas 1×.** Una línea de 0.5 px puede desaparecer en 1× al ajustarse al píxel. En 2× sí es media línea.
- **Ambiente de la jefatura (administrativo).** Antes era grafito. Ahora usa los azules de la maqueta, porque la escena del jefe (`navegacion-bloques.html`) es azul. El quirúrgico sigue en verde militar, con la misma intensidad que la maqueta. Ver "Requiere decisión".
- **Estructura.** No se tocaron estas diferencias de composición: en la maqueta de escritorio de *Hoy* el contenido va en una columna de vidrio y la app lo pone sobre el ambiente con barra lateral, como en `navegacion-bloques.html`; el rótulo de servicio va arriba del título en la maqueta y abajo en la app; los atajos `Ctrl 1…` siguen en la barra lateral, donde la maqueta pone contadores; y cambian el filtro del censo en el teléfono y la píldora "Datos de prueba" del teléfono.

## Rendimiento y accesibilidad

- **Ninguna capa de vidrio nueva.** Ningún `backdrop-filter` se anima. La barra lateral pasó de 18 a 6 px de desenfoque, así que cuesta menos. Se conservan `[data-moviendo] .vidrio` (quita el desenfoque mientras una capa se desliza) y `resorte-compositor.ts`, que no se tocó.
- **El ambiente son tres degradados radiales en un `::before`, sin desenfoque ni animación.** En escritorio es una capa fija. En el teléfono es una capa absoluta de 520 px que se desplaza con la página, así que no hay capa fija a pantalla completa en iOS.
- **Contraste AA medido sobre las capturas** (peor píxel del fondo junto al texto, con un guion de muestreo que no se versionó): rótulos de la barra lateral 5.9:1 en claro y 5.0:1 en oscuro; fila elegida 4.8:1 en claro y 5.0:1 en oscuro.
- **Preferencias.** `prefers-reduced-transparency` deja el vidrio sólido, como antes. `prefers-contrast: more` deja el vidrio sólido con borde y el texto secundario igual al principal. `prefers-reduced-motion` no cambió. Las capturas con `prefers-reduced-transparency` y `prefers-contrast: more` están en `despues/1440-oscuro-hoy-*.jpg`.

## Capturas (docs/capturas/f1-acabado-visual/)

`antes/`, `despues/` y `maqueta/` tienen el mismo nombre por escena: `<ancho>-<claro|oscuro>-<hoy|censo|ficha|ingreso|jefatura>.jpg`. A 1440 px se tomaron con Chromium y a 390 px con WebKit emulando un iPhone 15. Las tomó `e2e/capturas-acabado.spec.ts`, que solo corre con `CAPTURAS_ACABADO=<carpeta>`, y se usó la semilla local (`npm run supabase:semilla`):

- *Hoy*, *censo* y *ficha* se tomaron como Residente Prueba Uno, con su enlace personal. *Censo* es la tabla en escritorio y la lista en el teléfono; *ficha* es `/censo?paciente=` de Paciente Prueba 02.
- *Ingreso* es el primer paso, "¿Por dónde llega?".
- *Jefatura* se tomó como Dr. Prueba Jefe. La semilla crea su cuenta sin contraseña, así que la prueba le pone una de prueba directo en la base local.
- Las maquetas no declaran viewport ni charset: se sirven como UTF-8 y sin emulación de móvil.
- Equivalencias: *censo* → `censo.html`; *ficha* → `embudos-salida.html` con la primera tarjeta abierta; *ingreso* → `embudos-ingreso.html` con "Ingresar paciente"; *jefatura* → `navegacion-bloques.html` (solo como referencia de acabado).

Lo que queda distinto entre `despues/` y `maqueta/` es contenido o estructura de pantalla, no acabado: otros datos, el rótulo arriba del título, la columna de vidrio de *Hoy* en escritorio y las vistas del censo de la maqueta (Lista/Tarjetas/Tabla/Tablero), que no son de la app.

**WebKit de este contenedor:** el WebKit de Playwright (minibrowser GTK) no pinta `backdrop-filter`, ni en la app ni en las maquetas, así que en las capturas de 390 px el vidrio no se ve desenfocado. No se pudo verificar el desenfoque en WebKit real ni en un iPhone físico.

## Verificación

Todo corrió sobre esta rama en este contenedor. El Supabase local usó un proyecto propio: `gd-acabado-visual`, con API 56321, base 56322, una carpeta de trabajo propia fuera del repo y `SUPABASE_BD_PUERTO=56322`. La app corrió en `E2E_PUERTO=3177`, con la semilla cargada.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni advertencias |
| `npm run tipos` | correcto |
| `npm run pruebas` (`vitest run --maxWorkers=3`) | 46 archivos, 519 pruebas, todas pasan |
| `npm run build` | correcto |
| `npm run verificar` | migraciones en orden, frontera limpia, sin secretos |
| `npm run formato:verificar` | correcto |
| `npx playwright test` (suite e2e completa) | **108 pasan, 0 fallan, 23 saltadas**. Las saltadas lo son por diseño: las de capturas (`capturas-*`, solo con su variable), `primer-arranque` (pide `INSTALACION_CODIGO` en una base vacía), `medicion-embudo` y una de `complemento-dx`, que también dependen de variables |
| `CAPTURAS_ACABADO=despues npx playwright test e2e/capturas-acabado.spec.ts` | 6 pasan: 4 combinaciones de ancho y tema, más `prefers-reduced-transparency` y `prefers-contrast` |
| `npm run bd:todo` | no corrió: no hay cambios de SQL |

No se verificó en Safari ni en un iPhone real, donde el desenfoque del vidrio puede verse distinto, ni en la computadora Linux de Ángel con su fuente Ubuntu. Aquí `sans-serif` resuelve a Inter, así que la pila nueva se comprobó en el código y no en su máquina.

## Requiere decisión

1. **Ambiente de la jefatura.** Hoy es azul, igual que la maqueta del jefe. ¿Debe tener su propio tono sobrio, por ejemplo grafito o azul pizarra, como decía la dirección de "colores por sección" del 28-nov? Cambiarlo es una línea en `[data-ambiente="administrativo"]`.
2. **Opacidad del vidrio de la barra lateral.** Quedó en 12 %, como `censo.html`. `navegacion-bloques.html` usa 40 % (`--g-alpha:40%`), que se ve más gris y deja pasar menos resplandor. Si Ángel prefiere la segunda, se cambia con agregar `vidrio-pestanas` a la clase de `BarraLateral`.
3. **Densidad de escritorio.** Las listas a 15 px y 48 px se aplican con puntero fino desde 1024 px, como en las maquetas de escritorio. En una tableta táctil se ven como en el teléfono. Hay que confirmarlo en la computadora del piso.
4. **Los títulos de sección de *Hoy* en escritorio** miden 20 px en la app y 17 px en la maqueta de escritorio. Es una decisión de esa pantalla y no se tocó.
