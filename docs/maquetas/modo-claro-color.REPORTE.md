# Color en modo claro: reporte

Archivo: `modo-claro-color.html` (81 KB). Es un solo archivo y no carga recursos externos. Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Color en modo claro</title>` y `<style>`, y no lleva doctype, `html`, `head` ni `body`. Tampoco usa fetch, `alert`, `confirm` ni `window.open`. `localStorage` solo recuerda la dirección y la escena, siempre dentro de try/catch. Todos los datos son ficticios (Paciente Prueba NN, Dr. Prueba Uno…, R2 Prueba Siete) y no hay logos, nombres ni marcas institucionales.

La maqueta es **solo de modo claro**: no reacciona al tema del sistema y el oscuro no se toca. La única excepción es una miniatura de referencia en la escena 5. Copia los tokens, el vidrio, la ventana de escritorio, la barra lateral, el tablero, el teléfono y los íconos de `navegacion-bloques.html`, y la tabla y el embudo de `censo.html` y `embudos-salida.html`. Respeta `2026-11-29-jerarquia-visual.md`: un protagonista por pantalla, la alergia en línea, el bloque rojo solo en el paso de riesgo y nada que parpadee.

## Cómo se usa

- **Barra pegajosa arriba.** Tiene tres direcciones grandes (A, B, C) y el interruptor **Actual**, que muestra el claro de hoy sin perder la dirección elegida. Debajo está el selector de 5 escenas.
- **Escenas:**
  1. Tablero de escritorio.
  2. Censo en tabla, con cabecera de vidrio, cama fija, estados y semáforo.
  3. Dos teléfonos: Hoy con la barra de pestañas de vidrio, y el jefe con el menú de bloque abierto.
  4. Un paso del embudo "¿Qué cirugía?", con el bloque rojo de alergia y opciones grandes, y la ficha con la alergia en línea, "Por egresar hoy" en verde y "Hoy" en naranja.
  5. Lado a lado: las cuatro miniaturas del tablero y el oscuro de hoy como referencia.
- **"Lo que necesito que me digas"** tiene tres preguntas que cambian la página en vivo:
  - La dirección.
  - La intensidad, con un deslizador de 40 % a 140 % que modula los resplandores, el tinte del fondo y el del vidrio.
  - El acento de botones y enlaces: azul de siempre o color de la dirección.

  Incluye una vista previa del tablero y una línea de respuesta con botón Copiar.

## Paleta exacta

Regla común: el color vive en `--bg` (blanco mezclado con el tinte), en los tres resplandores y en el vidrio. Las tarjetas son `#FFFFFF` con borde y sombra teñidos. Cada valor de tinte y de alfa se multiplica por la intensidad `--k` (1 = 100 %). El vidrio usa la receta aprobada: desenfoque de 6 px, base al 40 % en la barra lateral y en las pestañas, borde especular y la saturación que indica la tabla.

| Token | Actual (hoy) | A · Verde institucional | B · Azul acero | C · Piedra y grafito |
|---|---|---|---|---|
| Intención | — | Verde de institución de salud, profundo y apagado, en el ambiente y la barra; el verde de "bien" sigue siendo otro, más vivo | El resplandor azul del oscuro llevado a la luz: frío, técnico, de quirófano | Yeso, arena y grafito: casi sin color propio, para que rojo y verde clínicos sean lo único que se note |
| `--bg` (a 100 %) | `#F2F2F7` | `#F5F7F5` + 9 % de `#2F6A50` ≈ `#E3EAE6` | `#F4F6F8` + 9 % de `#2A5578` ≈ `#E2E8EC` | `#F7F6F3` + 10 % de `#7A6A55` ≈ `#EBE7E3` |
| Tinte del vidrio (`--glass-base`) | `#FFFFFF` | blanco + 8 % de `#2F6A50` | blanco + 8 % de `#2A5578` | blanco + 7 % de `#7A6A55` |
| `--amb1` (arriba a la izquierda) | `rgb(16 70 150 / .22)` | `rgb(20 82 56 / .34)` bosque | `rgb(22 72 132 / .34)` acero | `rgb(126 106 80 / .32)` arena |
| `--amb2` (arriba a la derecha y abajo a la derecha) | `rgb(40 120 200 / .15)` | `rgb(52 116 82 / .26)` | `rgb(22 108 130 / .26)` petróleo | `rgb(56 62 72 / .20)` grafito |
| `--amb3` (abajo a la izquierda) | `rgb(140 190 235 / .22)` | `rgb(120 168 136 / .36)` salvia | `rgb(118 156 202 / .36)` | `rgb(140 156 132 / .30)` salvia gris |
| Vidrio: saturación · brillo | 190 % · 1.06 | 150 % · 1.04 (evita que el verde se vuelva neón) | 170 % · 1.05 | 125 % · 1.03 |
| Selección de la barra lateral | `#007AFF` al 15 %, texto `#0062CC` | `#1F5E45` al 14 %, texto `#1A543D` | `#1E5A8A` al 14 %, texto `#1A4E78` | `#3A414C` al 11 %, texto `#2F353E` |
| Acento si toma el color de la dirección | — | `#1F6B4E` · texto `#195A41` | `#1F5F93` · texto `#1B5584` | `#3B4A63` · texto `#344259` |
| Texto principal · secundario | `#000` · `rgba(60,60,67,.66)` | `#0F1813` · `#3E4B44` | `#0C141E` · `#3D4856` | `#191814` · `#4B4740` |
| Separadores · rellenos | `rgba(60,60,67,.17)` · gris | `rgba(25,55,40,.15)` · `rgba(60,92,76,.07–.20)` | `rgba(25,45,75,.15)` · `rgba(64,84,112,.07–.20)` | `rgba(60,50,35,.15)` · `rgba(96,86,70,.07–.20)` |
| Sombra de tarjeta | anillo `rgba(0,0,0,.07)` | anillo `rgba(20,55,40,.11)` + `0 10px 26px -16px rgba(20,60,40,.38)` | igual con `rgba(20,45,80,…)` | igual con `rgba(60,45,25,…)` |
| Semánticos de texto | rojo `#D70015`, naranja `#C93400`, verde `#248A3D` | rojo `#B3000F`, naranja `#B03800`, verde `#17773A` | rojo `#B3000F`, naranja `#B03800`, verde `#1A7A35` | igual que B |

### Cómo conviven los semánticos con el ambiente

- **Rellenos.** Los mosaicos, los puntos del semáforo, el medidor y la palomita usan los colores de iOS sin cambio: rojo `#FF3B30`, naranja `#FF9500`, verde `#34C759` y azul `#007AFF`. Siempre van sobre tarjeta blanca, nunca sobre el ambiente.
- **El verde en la opción A.** El verde institucional (`#2F6A50`, matiz ≈ 152°, poca saturación) aparece en el ambiente y en la selección. El verde de "bien" es `#34C759` (≈ 135°), muy saturado y siempre en relleno sólido o en pastilla sobre blanco, así que no se confunden. Las barras de "Carga por tratante" sí toman el color de la dirección. En A eso las vuelve verde bosque: es lo único donde los dos verdes quedan cerca, y se puede regresar a gris si molesta.
- **El rojo sigue siendo el único que grita.** Ningún ambiente se acerca a él. A, B y C usan texto rojo `#B3000F`, un poco más oscuro que el del sistema para aguantar el fondo teñido. El bloque de riesgo es un degradado sólido `#E0251B` → `#B4140D` con texto blanco.
- **Naranja.** En C se oscureció a `#B03800` para separarlo del ambiente arena.

## Contraste medido

Lo medí con Playwright a 1440 px sobre los píxeles reales. Oculté el texto, tomé la captura y busqué, dentro del rectángulo de cada texto, el píxel de fondo que da la peor razón. El color del texto sale del navegador y se compone su transparencia sobre ese fondo. Así el vidrio, los resplandores y el tinte entran en la medición.

El mínimo exigido es AA: 4.5 para texto normal y 3 para texto grande. **Ninguna dirección falla a ninguna intensidad, con acento azul ni con acento de la dirección.**

| Texto | Actual | A 40 % | A 100 % | A 140 % | B 100 % | B 140 % | C 100 % | C 140 % | A/B/C 140 % con acento de la dirección |
|---|---|---|---|---|---|---|---|---|---|
| Secundario sobre fondo (escritorio) | **3.55** | 7.28 | 5.90 | 5.10 | 5.92 | 5.11 | 6.38 | 5.68 | 5.10 / 5.11 / 5.68 |
| Fecha sobre fondo, junto al resplandor | **3.53** | 7.16 | 5.53 | 4.64 | 5.42 | 4.51 | 5.58 | 4.66 | igual |
| Encabezado de barra lateral (vidrio) | **3.83** | 8.27 | 7.16 | 6.50 | 7.26 | 6.58 | 7.57 | 7.00 | igual |
| Secundario sobre vidrio lateral | **3.84** | 8.34 | 7.24 | 6.66 | 7.35 | 6.72 | 7.64 | 7.12 | igual |
| Selección de barra lateral | **4.37** | 6.45 | 5.60 | 5.14 | 5.58 | 5.12 | 8.42 | 7.81 | igual |
| Secundario sobre tarjeta | **4.02** | 9.15 | 9.15 | 9.15 | 9.29 | 9.29 | 9.23 | 9.23 | igual |
| Enlace sobre tarjeta | 5.80 | 5.80 | 5.80 | 5.80 | 5.80 | 5.80 | 5.80 | 5.80 | 8.14 / 7.84 / 10.15 |
| Verde "Realizada" / "Por egresar" en pastilla | **3.97** | 5.07 | 5.07 | 5.07 | 4.88 | 4.88 | 4.88 | 4.88 | igual |
| Verde "Por egresar"/"Hecho" sobre tarjeta | **4.40** | 5.62 | 5.62 | 5.62 | 5.41 | 5.41 | 5.41 | 5.41 | igual |
| Rojo graves / laboratorio crítico | 5.38 / 4.79 | 7.18 / 6.28 | 7.18 / 6.28 | 7.18 / 6.28 | 7.18 / 6.26 | 7.18 / 6.26 | 7.18 / 6.18 | 7.18 / 6.18 | igual |
| Cabecera de tabla (vidrio) | **4.01** | 8.75 | 8.31 | 7.94 | 8.34 | 7.97 | 8.50 | 8.20 | igual |
| Secundario sobre fondo (teléfono) | **3.55** | 7.28 | 5.82 | 5.05 | 5.86 | 5.06 | 6.33 | 5.59 | igual |
| Pestaña activa (vidrio) | 5.25 | 4.96 | 4.77 | 4.67 | 4.82 | 4.65 | 4.82 | 4.70 | 6.55 / 6.29 / 8.21 |
| Secundario en menú de vidrio | **3.99** | 8.51 | 8.02 | 7.70 | 8.11 | 7.77 | 8.25 | 7.91 | igual |
| Botón "‹ Ficha" (vidrio, sobre resplandor) | 5.60 | 5.42 | 4.90 | 4.58 | 4.90 | 4.55 | 5.10 | 4.80 | 6.42 / 6.15 / 8.40 |
| Alergia en línea sobre fondo | **4.48** | 6.06 | 5.31 | 4.82 | 5.27 | 4.73 | 5.42 | 5.03 | igual |
| Naranja "Hoy" sobre tarjeta | 5.28 | 6.16 | 6.16 | 6.16 | 6.16 | 6.16 | 6.16 | 6.16 | igual |
| Blanco sobre bloque rojo de riesgo | 5.36 | 5.36 | 5.36 | 5.36 | 5.36 | 5.36 | 5.36 | 5.36 | igual |

Hallazgo de paso: **el claro de hoy no pasa AA en texto secundario** (3.5–4.0). El gris translúcido de iOS, `rgba(60,60,67,.66)`, se aclara sobre el fondo gris y sobre el vidrio. Pasa lo mismo con el verde `#248A3D` en pastilla (3.97). Esto vale aunque no se cambie de color.

Qué corregí durante la iteración:

- El secundario pasó a ser una tinta sólida y oscura de cada dirección. Antes era gris translúcido y daba 3.0–4.2 sobre el fondo teñido.
- El rojo, el naranja y el verde de texto se oscurecieron un poco en A, B y C.
- El filtro seleccionado ahora va sobre blanco teñido y no transparente.
- Las píldoras "‹ Ficha" y "Piso ▾" pasaron a vidrio más opaco (80 % y 65 %).
- El tope del deslizador quedó en 140 %. A 160 % el secundario junto al resplandor bajaba a 2.9–3.3.

## Revisión visual

Recorrí las 5 escenas con las 4 opciones a 1440 px y a 400 px. Las capturas quedaron fuera del repo. Resultado: **cero errores de consola y cero desplazamiento horizontal** en las 40 combinaciones.

Cambios después de mirar:

- Subí la intensidad de fábrica: en la primera pasada A y B se veían casi iguales al actual.
- Agrandé los resplandores y les sumé uno abajo a la derecha.
- Hice más vivas las muestras del selector.
- La tabla del censo cabe entera a 1180 px; antes cortaba la columna Días.
- Acorté las opciones del embudo, que se partían en cuatro renglones.
- El nombre de la ficha cabe en una línea.
- Alineé los pies de foto de los teléfonos.

Cómo quedaron las tres:

- **A** se ve sobria y "de casa". La barra lateral se lee como vidrio verdoso y las tarjetas blancas se despegan claramente. A 140 % sigue elegante y no se ve pastel.
- **B** es la más limpia y la más hermana del oscuro.
- **C** es la más quieta. Es la que más corre el riesgo de verse "beige gris": a menos de 80 % casi no se distingue del actual.

## Mi recomendación

**A · Verde institucional, a 100 %, con botones y enlaces en azul.**

- Es la que pediste y funciona: da identidad de servicio de salud sin poner verde en ningún bloque.
- Las tarjetas se despegan más que en cualquier otra porque el contraste de matiz entre el fondo verdoso y el blanco es mayor que en B.
- El rojo sigue siendo lo único que grita.
- Dejaría el acento en azul por dos razones. El azul es la señal universal de "esto se toca" en iPhone y Mac. Y un acento verde haría que botón, selección, ambiente y "por egresar" fueran cuatro verdes en la misma pantalla.
- La selección de la barra lateral sí toma el verde bosque, y eso basta para darle carácter.
- Segunda opción: **B**, si quieres que claro y oscuro se sientan el mismo producto.

## Qué no verifiqué

- Solo Chromium. No probé Safari ni iOS reales, donde `backdrop-filter`, `color-mix()` con `calc()` y la saturación del vidrio pueden verse distinto. Tampoco probé Firefox.
- El contraste se midió a 1440 px, con densidad de pantalla 1 y en las escenas 1 a 4. No se midió en las miniaturas de la escena 5 (son decorativas) ni a todas las intensidades intermedias (solo 40, 100 y 140 %).
- No medí el contraste de `--label3`. Solo se usa en renglones en cero ("Envíos a tercer nivel 0") y en íconos de referencia, y AA no lo exige para contenido deshabilitado.
- La columna "Actual" usa los tokens de hoy con los componentes de esta maqueta. Algunas piezas, como el filtro del censo, no existen igual en `navegacion-bloques.html`.
- No revisé daltonismo ni `prefers-contrast: more`. Con `prefers-reduced-transparency`, el vidrio se vuelve sólido.
- No toqué `src/` ni hice commits.
