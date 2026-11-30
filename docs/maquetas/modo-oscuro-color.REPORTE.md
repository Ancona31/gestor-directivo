# Color en modo oscuro: reporte

Archivo: `modo-oscuro-color.html` (≈ 91 KB). Es un solo archivo y no carga recursos externos; el tramado anti-escalones es un SVG en `data:`. Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Color en modo oscuro</title>` y `<style>`, y no lleva doctype, `html`, `head` ni `body`. Fija `color-scheme: dark` en `:root` y define todos los colores; no reacciona al tema del sistema. No usa fetch, `alert`, `confirm` ni `window.open`. `localStorage` solo recuerda la dirección y la escena (claves `moc-*`), siempre dentro de try/catch. Todos los datos son ficticios (Paciente Prueba NN, Dr. Prueba Uno…, R2 Prueba Siete) y no hay logos, nombres ni marcas institucionales.

Es hermana de `modo-claro-color.html`: misma estructura, mismos componentes y mismos datos. Respeta `2026-11-29-jerarquia-visual.md` (un protagonista, alergia en línea, bloque rojo solo en el paso de riesgo, nada parpadea) y `2026-11-30-tema-por-usuario.md` (botones y enlaces en azul).

## Cómo se usa

- **Barra pegajosa arriba.** Tiene tres direcciones (A, B, C) y el interruptor **Actual**, que muestra el oscuro de hoy sin perder la dirección elegida. Debajo está el selector de 5 escenas.
- **Escenas:**
  1. Tablero de escritorio.
  2. Censo en tabla, con cabecera de vidrio, cama fija, estados y semáforo.
  3. Dos teléfonos: Hoy con la barra de pestañas de vidrio, y el jefe con el menú de bloque abierto.
  4. Un paso del embudo "¿Qué cirugía?", con el bloque rojo de alergia, y la ficha con la alergia en línea, "Por egresar hoy" en verde y "Hoy" en naranja.
  5. Lado a lado: las cuatro versiones oscuras y, debajo, cada una junto a su pareja clara en miniatura (valores copiados tal cual de `modo-claro-color.html`, con su geometría de resplandores).
- **"Lo que necesito que me digas"**:
  1. ¿Metemos color al oscuro? "Sí" abre la lista de cuáles entran (A, B, C; vienen todas marcadas). "No" cambia la vista al Actual.
  2. ¿Cada tema trae su pareja o se eligen claro y oscuro por separado?
  3. Intensidad de 40 % a 140 %, en vivo. El Actual no se mueve con la barra.

  Además hay un selector "Solo para mirar" para ver el acento con el color de la dirección; no entra en la respuesta, porque el azul ya se decidió. Al final hay una línea de respuesta con botón Copiar y una vista previa.

## Decisión: fondo casi negro teñido, no negro puro

En las direcciones nuevas el fondo es un **casi negro teñido** (≈ `#050D0A`, `#050C0E` y `#0C0A08` a 100 %). El Actual sigue en `#000000`. Lo elegí por cuatro razones:

- **Pantallas OLED.** Con negro puro, los píxeles están apagados y tardan en encender al desplazarse; eso deja una estela morada o gris. Un piso de 1–2 % de luz la evita. La diferencia de batería a esos valores es despreciable.
- **Dónde vive el color.** El tinte tiene un lugar donde quedarse sin obligar a subir los resplandores. Con negro puro, la única forma de que A se vea verde es hacer el resplandor más brillante, y eso deslumbra de noche.
- **Escalones.** El degradado no muere en el vacío sino en un piso del mismo matiz. El borde del resplandor se nota menos y se reduce el escalonado.
- **Brillo de guardia.** Medí la luminancia media del tablero completo: Actual 0.0356, A 0.0377, B 0.0375, C 0.0370. Las nuevas iluminan apenas un 4–6 % más que hoy. Nada deslumbra más que el oscuro actual.

## Paleta exacta

Regla común: el color vive en `--bg` (el casi negro más el tinte), en los tres resplandores y en el tinte del vidrio. Las tarjetas son gris oscuro casi neutro, con un tinte de 1–2 niveles, un borde claro de 0.5 px teñido, una luz superior de 0.5 px y una sombra negra para que se despeguen. Tinte y alfa se multiplican por la intensidad (1 = 100 %).

El vidrio usa la receta aprobada: 6 px de desenfoque, base al 40 % en la barra lateral y en las pestañas y 88 % en el menú, igual que hoy. En las nuevas, el brillo del vidrio baja de 1.06 a 1.00 y la saturación baja para que el vidrio no se vuelva lodo ni neón.

| Token | Actual (hoy, intocable) | A · Verde institucional | B · Azul acero | C · Piedra y grafito |
|---|---|---|---|---|
| Intención | Negro OLED, resplandor azul eléctrico | Bosque de noche | Petróleo y acero, sin azul eléctrico | Grafito tibio, rescoldo ámbar |
| Papel `--paper` | `#000000` | `#030605` | `#030607` | `#070605` |
| `--bg` a 100 % | `#000000` | `#030605` + 16 % de `#0F3324` ≈ `#050D0A` | `#030607` + 16 % de `#0D2A30` ≈ `#050C0E` | `#070605` + 18 % de `#221C14` ≈ `#0C0A08` |
| `--amb1` (arriba a la izquierda) | `rgb(20 80 170 / .40)` | `rgb(30 112 74 / .46)` bosque | `rgb(22 106 116 / .46)` petróleo | `rgb(130 98 58 / .32)` ámbar |
| `--amb2` (arriba a la derecha) | `rgb(30 100 190 / .22)` | `rgb(34 98 74 / .30)` | `rgb(72 98 120 / .30)` acero | `rgb(80 82 78 / .22)` grafito |
| `--amb3` (abajo) | `rgb(70 140 210 / .14)` | `rgb(96 150 112 / .17)` salvia | `rgb(96 136 140 / .17)` | `rgb(100 120 96 / .16)` salvia |
| Caída del resplandor | lineal (la de hoy) | suave (curva S) + tramado | igual que A | igual que A |
| Base del vidrio a 100 % | `#2B2B30` | `#292C2A` + 9 % de `#2E6B52` ≈ `#2A322E` | `#292C2F` + 9 % de `#2D5E66` ≈ `#293133` | `#2B2A28` + 8 % de `#6E5F4A` ≈ `#302E2B` |
| Vidrio: saturación · brillo | 190 % · 1.06 | 140 % · 1.00 | 145 % · 1.00 | 115 % · 1.00 |
| Tarjeta `--cell` | `#1C1C1E` | `#1B1E1C` | `#1B1D20` | `#1E1D1B` |
| Borde de tarjeta | `rgba(255,255,255,.09)` | `rgba(220,255,236,.10)` + luz superior `rgba(255,255,255,.05)` + sombra `0 12px 28px -18px rgba(0,0,0,.9)` | igual, con `rgba(220,240,255,.10)` | igual, con `rgba(255,244,228,.10)` |
| Texto principal · secundario | `#FFFFFF` · `rgba(235,235,245,.66)` | `#EEF2EF` · `#B3BDB7` | `#EDF1F4` · `#B2BBC3` | `#F2F0EC` · `#BDB8B0` |
| Selección de la barra lateral | `#0A84FF` al 15 %, texto `#409CFF` | `#5DBB8E` al 16 %, texto `#A6DDC0` | `#5FA8C2` al 16 %, texto `#A4D3E4` | `#C8B79A` al 14 %, texto `#E3D8C4` |
| Barras "Carga por tratante" | 72 % del color de selección | 38 %, salvia apagado | 72 % | 72 % |
| Botón sólido (relleno) · enlace | `#0A84FF` · `#409CFF` | `#0A6CDB` · `#64B2FF` | igual que A | igual que A |
| Acento si toma la dirección | — | relleno `#1E7A52` · texto `#7FD0A6` | relleno `#1E6E8A` · texto `#7CC4DE` | relleno `#7A6444` · texto `#D8BE92` |
| Bloque de riesgo | `#E0251B` → `#B4140D` | `#CF261C` → `#A2130C` | igual que A | igual que A |
| Semánticos | rojo `#FF453A` / `#FF6961`, naranja `#FF9F0A` / `#FFB340`, verde `#30D158` / `#30DB5B` | sin cambio | sin cambio | sin cambio |

Por qué el texto principal no es blanco puro: el blanco `#FFFFFF` sobre casi negro produce halo en pantallas brillantes, y con pupila dilatada a las 3 de la mañana se nota más. `#EEF2EF` y compañía bajan el pico sin perder contraste (14.7–17.2).

### Cómo conviven los semánticos con el ambiente

- **El verde de "bien" no se pierde en A.** El verde institucional es oscuro y apagado (matiz ≈ 155°) y solo está en el ambiente, el vidrio y la selección. El verde de "bien" sigue siendo `#30D158`, vivo y siempre en relleno sólido o en pastilla sobre tarjeta. Lo único que los acercaba eran las barras de "Carga por tratante": en A las bajé a salvia gris (38 % de mezcla) para que el medidor verde de ocupación siga siendo el único verde vivo del tablero.
- **El rojo sigue siendo el único que grita.** Ningún ambiente se acerca a él. En las nuevas, el bloque de riesgo es un poco más oscuro (`#CF261C` → `#A2130C`) para no encandilar de noche, y el blanco encima sube de 5.13 a 5.81.
- **Botones en azul, un poco más profundo.** El azul de iOS `#0A84FF` con texto blanco da 3.65 y no pasa AA en texto normal. En las nuevas el relleno es `#0A6CDB` (5.02), que sigue siendo claramente azul y brilla menos. Enlaces y pestaña activa usan `#64B2FF`.

### ¿B se distingue del Actual?

**Sí, aunque es la más cercana.** En el Actual el resplandor es azul marino saturado (matiz ≈ 216°). En B es petróleo (≈ 186°), con un segundo resplandor gris acero; en la comparación a 100 % y a 140 % se lee como verde azulado frío, no como azul. En la primera pasada (`rgb(30 92 112)`) B casi no se distinguía del Actual en miniatura. La corrí hacia el petróleo y subí su presencia.

Si a ti te sigue pareciendo redundante, propongo **no hacer un oscuro propio para B**: el Azul acero claro se empareja con el **Actual oscuro**, que ya es su hermano natural (azul frío sobre negro). Así quedan cuatro temas claros y tres oscuros, sin un tema que sobre.

## Contraste medido

Lo medí con Playwright a 1440 px sobre los píxeles reales, con el mismo método que la maqueta hermana:

1. Oculté el texto con `color: transparent` y tomé la captura.
2. En las cajas de cada nodo de texto busqué el píxel de fondo con la peor razón contra el color calculado del texto. Si el texto es translúcido, compuse su transparencia sobre ese píxel.

Así entran el vidrio, los resplandores, el tramado y el tinte. Mínimo AA: 4.5 para texto normal y 3 para texto grande (G). Las columnas "acento" son a 140 % con botones y enlaces del color de la dirección. En **negritas** está lo que no pasa.

| Texto | Actual (igual a 40/100/140) | A 40 | A 100 | A 140 | B 40 | B 100 | B 140 | C 40 | C 100 | C 140 | A/B/C 140 acento |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Primario sobre fondo (G) | 19.60 | 17.21 | 15.79 | 14.68 | 17.17 | 15.86 | 14.88 | 17.24 | 16.28 | 15.57 | igual |
| Secundario sobre fondo (escritorio) | 7.43 | 10.13 | 9.39 | 8.75 | 10.07 | 9.34 | 8.86 | 9.96 | 9.46 | 9.03 | igual |
| Fecha junto al resplandor | 7.20 | 9.81 | 8.54 | 7.50 | 9.70 | 8.27 | 7.27 | 9.78 | 8.93 | 8.36 | igual |
| Encabezado de barra lateral (vidrio) | 5.51 | 6.80 | 5.68 | 5.04 | 6.78 | 5.62 | 5.08 | 6.76 | 6.05 | 5.51 | igual |
| Secundario sobre vidrio lateral | 5.21 | 6.34 | 5.20 | 4.60 | 6.31 | 5.20 | 4.65 | 6.29 | 5.52 | 5.00 | igual |
| Selección de barra lateral | **3.93** | 6.71 | 5.80 | 5.29 | 6.57 | 5.74 | 5.27 | 7.40 | 6.70 | 6.21 | igual |
| Bloques en espera (vidrio superior) | 6.90 | 8.45 | 8.07 | 7.88 | 8.42 | 8.02 | 7.92 | 8.25 | 8.13 | 7.92 | igual |
| Secundario sobre tarjeta | 6.90 | 8.71 | 8.71 | 8.71 | 8.68 | 8.68 | 8.68 | 8.54 | 8.54 | 8.54 | igual |
| Enlace sobre tarjeta | 6.01 | 7.49 | 7.49 | 7.49 | 7.52 | 7.52 | 7.52 | 7.50 | 7.50 | 7.50 | 9.19 / 8.69 / 9.38 |
| Verde "Realizada" en pastilla | 7.34 | 7.19 | 7.19 | 7.19 | 7.26 | 7.26 | 7.26 | 7.24 | 7.24 | 7.24 | igual |
| Verde "Por egresar" sobre tarjeta | 9.24 | 9.13 | 9.13 | 9.13 | 9.18 | 9.18 | 9.18 | 9.15 | 9.15 | 9.15 | igual |
| Rojo graves (G) | 6.03 | 5.96 | 5.96 | 5.96 | 5.99 | 5.99 | 5.99 | 5.97 | 5.97 | 5.97 | igual |
| Cabecera de tabla (vidrio) | 6.25 | 7.55 | 7.31 | 7.14 | 7.45 | 7.28 | 7.18 | 7.47 | 7.28 | 7.14 | igual |
| Rojo laboratorio crítico | 5.50 | 5.12 | 5.12 | 5.12 | 5.18 | 5.18 | 5.18 | 5.01 | 5.01 | 5.01 | igual |
| Estado "Por egresar" en tabla | 7.34 | 7.19 | 7.19 | 7.19 | 7.26 | 7.26 | 7.26 | 7.24 | 7.24 | 7.24 | igual |
| Blanco sobre botón "Ingresar" | **3.65** | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.30 / 5.75 / 5.62 |
| Secundario sobre fondo (teléfono) | 7.28 | 9.76 | 8.24 | 7.09 | 9.77 | 8.33 | 7.24 | 9.71 | 8.73 | 7.93 | igual |
| Pestaña activa (vidrio) | **3.88** | 4.98 | 4.84 | 4.71 | 4.95 | 4.81 | 4.80 | 5.03 | 4.96 | 4.88 | 5.78 / 5.55 / 6.10 |
| Pestaña inactiva (vidrio) | 15.74 | 13.94 | 13.68 | 13.51 | 13.91 | 13.65 | 13.60 | 13.81 | 13.76 | 13.59 | igual |
| Secundario en menú de vidrio | 6.31 | 7.63 | 7.32 | 7.15 | 7.53 | 7.28 | 7.18 | 7.47 | 7.35 | 7.13 | igual |
| Botón "‹ Ficha" (vidrio sobre resplandor) | 4.65 | 5.83 | 5.39 | 5.11 | 5.80 | 5.51 | 5.24 | 5.96 | 5.61 | 5.40 | 6.27 / 6.05 / 6.76 |
| Blanco sobre bloque rojo de riesgo | 5.13 | 5.81 | 5.81 | 5.81 | 5.81 | 5.81 | 5.81 | 5.81 | 5.81 | 5.81 | igual |
| Blanco sobre botón "Siguiente" | **3.65** | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.02 | 5.30 / 5.75 / 5.62 |
| Alergia en línea sobre fondo | 7.37 | 7.11 | 6.97 | 6.85 | 7.13 | 6.99 | 6.91 | 7.10 | 7.01 | 6.92 | igual |
| Naranja "Hoy" sobre tarjeta | 9.54 | 9.43 | 9.43 | 9.43 | 9.47 | 9.47 | 9.47 | 9.44 | 9.44 | 9.44 | igual |
| Verde "Hecho" sobre tarjeta | 9.24 | 9.13 | 9.13 | 9.13 | 9.18 | 9.18 | 9.18 | 9.15 | 9.15 | 9.15 | igual |
| Verde "Por egresar hoy" en pastilla | 9.50 | 9.14 | 8.60 | 8.31 | 9.21 | 8.65 | 8.45 | 9.19 | 8.88 | 8.59 | igual |
| Secundario sobre tarjeta (teléfono) | 6.90 | 8.71 | 8.71 | 8.71 | 8.68 | 8.68 | 8.68 | 8.54 | 8.54 | 8.54 | igual |

**A, B y C pasan AA en todo, a 40, 100 y 140 %, con acento azul y con acento de la dirección.**

**El oscuro de hoy no pasa AA en tres cosas.** No lo cambié en la referencia:

- **Texto blanco sobre el azul `#0A84FF`** en botones sólidos ("Ingresar", "Siguiente", "Continuar alta"): 3.65.
- **Pestaña activa** en azul `#409CFF` sobre la píldora de vidrio: 3.88.
- **Selección de la barra lateral** (`#409CFF` sobre azul al 15 %): 3.93.

Es lo mismo que pasaba con el secundario del claro: es el color estándar de iOS y falla igual en las apps de Apple. Recomiendo corregirlo también en el Actual, con el relleno `#0A6CDB` y el texto azul `#64B2FF`. La diferencia a simple vista es mínima.

Qué corregí durante la iteración (en las nuevas):

- En la primera medición, el secundario sobre el vidrio lateral daba 3.59–3.67 a 140 %, porque el vidrio amplificaba el resplandor de arriba a la izquierda. La selección daba 4.32–4.35, la pestaña activa 3.6–3.9 y "‹ Ficha" 4.0–4.3. Para corregirlo:
  - El secundario pasó a tinta sólida más clara.
  - El texto de selección se aclaró.
  - El brillo del vidrio bajó a 1.00.
  - `--amb1` de A y B bajó de .52 a .46.
  - Enlaces y pestaña activa pasaron a `#64B2FF`.
- El relleno azul de los botones pasó a `#0A6CDB`.

## Revisión visual

Recorrí las 5 escenas con las 4 opciones a 1440 px y a 400 px (40 combinaciones), más las cuatro a 140 % y la sección final. Las capturas quedaron fuera del repo. Resultado: **cero errores y cero avisos de consola, y cero desplazamiento horizontal**.

Lo que revisé con ojo crítico:

- **Escalones.** Estiré 6× los niveles del ambiente del teléfono.
  - El Actual muestra escalones visibles en el azul. Es la caída lineal en 8 bits, y en pantallas reales a veces se nota como anillos.
  - Las tres nuevas salen lisas. Les puse una caída en curva S (paradas intermedias 81/42/14/3 %) y un tramado: una máscara de ruido de 128 px que modula solo el alfa del resplandor entre 0.74 y 1.0, así que el fondo negro no se ensucia.
  - A tamaño normal el grano no se ve.
- **Vidrio.** Con saturación 190 % y brillo 1.06, la barra lateral se veía verde lechoso en A a 140 %. Con 140 % y 1.00 se lee como vidrio ahumado verde, no como lodo.
- **Tarjetas.** Se despegan en las cuatro. En las nuevas, el borde teñido de 0.5 px más la luz superior las separa incluso donde el resplandor está detrás.
- **Primera pasada.**
  - A y B se veían casi iguales al Actual en miniatura, así que subí la presencia de los resplandores.
  - En A, las barras de carga parecían "verde de bien", así que las apagué a salvia.
- **Cómo quedan:**
  - **A** es la más "de casa": el verde se reconoce de inmediato y combina con su pareja clara.
  - **B** es fría y técnica, petróleo, y se distingue del Actual sobre todo en el vidrio y en la esquina superior.
  - **C** es la más tranquila y la que mejor se lleva con una guardia nocturna: casi sin color y tibia.
  - Las cuatro parejas se sienten el mismo tema de día y de noche. B y C son las más claramente hermanas.

## Mi recomendación

1. **Sí, metan color al oscuro, pero solo como pareja del tema claro.** Elegir "Verde" lo pone verde de día y de noche. Una sola decisión por persona, menos toques, y el modo automático cambia sin que el usuario sienta otro producto. Elegir claro y oscuro por separado duplica la pantalla de configuración para un beneficio que casi nadie usaría.
2. **Intensidad: la misma barra para claro y oscuro, de fábrica al 100 %.** El rango 40–140 % pasa AA en ambos modos.
3. **De fábrica sigue el Actual**, como en el claro. A quien no toque nada no le cambia nada.
4. **Si hay que recortar, B es la prescindible.** Como dije arriba, el Azul acero claro puede emparejarse con el Actual oscuro.
5. **Corrijan de paso los tres incumplimientos AA del Actual oscuro** (botón sólido, pestaña activa, selección). Si prefieren no tocar el Actual, al menos que el tema nuevo no los herede.

"No vale la pena, déjese el Actual" también es defendible: el oscuro de hoy ya es bonito y el beneficio del color es menor que en el claro. Pero sin pareja, quien elija "Verde" verá cambiar de identidad la app al caer la noche, y eso se siente como un error. Por eso me inclino por las parejas.

## Qué no verifiqué

- Solo probé Chromium. No probé Safari, iOS ni Firefox reales, donde `backdrop-filter`, `color-mix()` con `calc()`, `mask-image` con SVG y `feTurbulence` pueden verse distinto. En iOS el tramado podría verse más o menos marcado.
- No probé en una pantalla OLED física, así que la estela del negro puro y el efecto del casi negro teñido son de criterio, no medidos.
- El contraste se midió a 1440 px, con densidad de pantalla 1, en las escenas 1 a 4. No lo medí en las miniaturas de la escena 5, que son decorativas, ni en intensidades intermedias: solo 40, 100 y 140 %.
- No medí `--label3`, que solo se usa en renglones en cero y en íconos de referencia.
- La luminancia media es del tablero de escritorio a 100 %. No es una medición de brillo de pantalla real.
- La geometría de los resplandores oscuros es la de `navegacion-bloques.html`, y la de las miniaturas claras es la de `modo-claro-color.html`. No reconcilié las dos.
- No revisé daltonismo, `prefers-contrast: more` ni la transición animada entre claro y oscuro en el modo automático.
- No toqué `src/`, no hice commits y no cambié de rama.
