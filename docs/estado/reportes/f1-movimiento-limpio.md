# f1-movimiento-limpio: salidas limpias, fluidez 60–120 y niveles de efectos

Rama `f1-movimiento-limpio`, desde `origin/foundation` (d7962a2, fusionada al empezar y otra vez antes de entregar). Manda `docs/decisiones/2026-11-30-movimiento.md` (metas de Ángel del 30-nov: 60–120 cuadros, salidas pulidas, universal, primero el rendimiento). Sin migraciones ni SQL. Retomé el trabajo de otro escritor detenido a medias: solo había dejado la prueba de medición (`e2e/medicion-movimiento.spec.ts`, ahora con tipos corregidos, nivel de efectos y ejecutables propios de WebKit y Firefox) y un guion suelto de diagnóstico de GPU (borrado).

## 1. Causa del fantasma (video de la entrega de guardia)

Reproducido en Chromium a 1728×1117 2× congelando el cambio de paso con la Web Animations API (tira `docs/capturas/f1-movimiento-limpio/entrega-portada-paciente-antes.jpg`, igual al cuadro del video).

Eran tres cosas juntas en `EmbudoGuiado` (el componente de todos los embudos: ingreso, protocolo, salidas, egreso y entrega):

1. **La pantalla que sale quedaba ENCIMA de la que entra.** El nodo que React quitó se volvía a meter con `appendChild`, o sea después de la nueva en el DOM. La nueva entraba debajo y se veía "medio transparente" a través de la vieja.
2. **Opacidades solapadas.** La saliente iba de 1 a 0.15 durante TODO el resorte (≈ 0.5 s): a los 100 ms seguía al ~70 %. La entrante no tenía fundido: era opaca desde el primer cuadro. Durante unos 250 ms había dos títulos y dos tarjetas legibles.
3. **El pie viajaba dentro de cada pantalla.** Cada paso traía su propio "Siguiente" (pie `sticky` dentro de la pantalla). En el cruce había dos botones, desplazados entre sí: el "botón duplicado".

**El vidrio sin desenfoque durante el movimiento no era la causa.**
- `data-moviendo` (quitar `backdrop-filter` mientras una capa se desliza) solo se aplica en el teléfono.
- Debajo de esos botones solo está el fondo liso de la propia capa, así que no deja ver nada de atrás.
- En la tarjeta de escritorio del video no estaba activo.

Se conserva tal cual.

## 2. Coreografía única del cambio de pantalla (`src/componentes/ui/coreografia.ts`)

Un solo resorte p: 0 → 1 (1 · 0.38 s, en el compositor) mueve las dos pantallas:

- **Saliente:** va DEBAJO de la entrante (`insertBefore`). Se apaga de 1 a 0 entre p = 0 y 0.26, unos 65 ms, y se corre a lo más 28 px hacia atrás.
- **Entrante:** es invisible hasta p = 0.34, cuando la saliente ya no existe a la vista. Entra desde un recorrido corto (40 % del ancho, tope 160 px, como los pasos en CSS) y es opaca del todo en p = 0.72, a unos 150 ms.
- **Nunca hay dos pantallas visibles a la vez.** El hueco 0.26–0.34 es mayor que lo que avanza el resorte en un cuadro de 120 Hz. Prueba unitaria: `coreografia.test.ts`.
- **Interrumpible:** si llega otro paso a medio camino, la que entraba pasa a salir desde su posición y opacidad presentes.
- **El pie es UNO y fijo:** pasó del interior de cada pantalla a una franja propia bajo el escenario.
  - Lleva el mismo degradado que funde el contenido que pasa por debajo.
  - Lleva `data-paso` del paso actual, así las pruebas existentes (`[data-paso]:not([data-saliente])`) siguen encontrando sus botones sin cambios.
  - Ya no se mueve ni se duplica.
- **Movimiento reducido o nivel Mínimo:** mismo esquema sin desplazamientos, solo el fundido (antes no había ninguna transición).
- **Solo `transform` y `opacity`.** No se cambió ningún texto ni la lógica de los flujos.

Tiras antes/después en `docs/capturas/f1-movimiento-limpio/` (8 cuadros a 0, 17, 33, 50, 67, 100, 150 y 250 ms, congelados con la Web Animations API):

| Transición | Antes | Después |
|---|---|---|
| Entrega, escritorio 2× claro: portada → paciente (el del video) | `entrega-portada-paciente-antes.jpg` | `entrega-portada-paciente-despues.jpg` |
| Ingreso, escritorio 2× oscuro: paso con campo | `ingreso-paso-oscuro-antes.jpg` | `ingreso-paso-oscuro-despues.jpg` |
| Entrega en el teléfono 3×: Atrás (dirección contraria) | `telefono-atras-antes.jpg` | `telefono-atras-despues.jpg` |

Prueba e2e nueva `e2e/movimiento-limpio.spec.ts`:
- Pausa el cambio de paso en 19 instantes (0 a 333 ms) en tres cambios: portada → paciente, paciente → paciente y Atrás.
- En cada instante mide la opacidad efectiva de cada pantalla y cuenta los «Siguiente» visibles.
- Corre en Chromium escritorio 2×, en Chromium con movimiento reducido y en WebKit teléfono 3×.
- **Con la compilación anterior falla** (dos textos y pie duplicado desde el cuadro 0). Con esta pasa.

## 3. Inventario global de transiciones

"Compositor" = la animación corre con transform/opacity fuera del hilo principal (Web Animations, CSS o View Transitions), sin filtros animados.

| Transición | Dónde | Salida limpia antes → después | Compositor antes → después | Qué cambió |
|---|---|---|---|---|
| Cambio de paso de embudos (ingreso, protocolo, salidas, egreso, entrega) | `EmbudoGuiado` | **no → sí** | sí (60 Hz) → sí (120 Hz) | coreografía única, pie fijo, saliente debajo |
| Abrir/cerrar embudo, escritorio | `EmbudoGuiado` | sí → sí | **no** (rAF + `blur()` animado) → sí | resorte del compositor, sin filtro |
| Abrir/cerrar embudo, teléfono | `EmbudoGuiado` | sí → sí | sí → sí | mismo resorte unificado |
| Barra de progreso del embudo | `EmbudoGuiado` | — | no (rAF) → sí | |
| Pasos del embudo clásico (alta de personal, ausencias) | `Embudo` | sí (el viejo se quita y el nuevo funde) | sí (CSS) | sin cambios |
| Aterrizaje y "Hecho" tras un embudo | `Aterrizaje`, `Hecho` | sí | sí (CSS `aparecer`) | sin cambios |
| Ficha en el teléfono (pantalla empujada) | `PantallaEmpujada` | sí (capa opaca) | sí → sí | con movimiento reducido o Mínimo la ficha queda opaca en el primer 40 % (antes se cruzaban a medias) |
| Panel lateral de la ficha (escritorio) | `Inspector` | sí (vidrio flotante por diseño) | **no** (rAF) → sí | solo el resorte. Conserva el arreglo de f1-censo-contraido: cada movimiento toma el `<aside>` montado ahora |
| Navegación: avanzar, volver, presentar, despedir | View Transitions (`navegacion-transicion.tsx`) | sí (captura de la raíz opaca) | sí | sin cambios |
| Cambio de pestaña o bloque | View Transitions `pestana` | sí (la vieja se va en 60 ms antes de que la nueva se lea) | sí | sin cambios |
| Hojas (teléfono con dedo y ventana) | `Hoja` | sí; **con movimiento reducido desaparecía de golpe** → fundido de 160 ms | **no** (rAF) → sí | estilos puros por posición; el dedo con `fijar()` |
| Tarjeta modal (2C) | `TarjetaModal` | sí | **no** (rAF) → sí | arrastre y velocidad con `impulsar()` |
| Hoja de acciones y alertas | `HojaAcciones`, `Alerta` (CSS) | sí | sí | sin cambios |
| Menús y popovers (incluye selector de bloque y destino) | `Popover`, `Menu` | sí | **no** (rAF) → sí | |
| Avisos tipo banner | `Notificacion` | sí | **no** (rAF + `blur()` animado) → sí | sin filtro |
| Vista lista/tabla, pestañas de la ficha, segmentados | `ControlSegmentado`, `Tabla` | sí (cambio instantáneo) | sí (CSS) | sin cambios |
| Cambio de tema | View Transitions `tema` | fundido del mismo diseño con otro color: no hay dos textos distintos | sí | sin cambios |
| Recorte de fotos | `RecorteDocumento` | — (sigue al dedo) | — | sin cambios |
| Lente de la barra de pestañas y presión de botones | `BarraPestanas`, `ResortePresion` | — | no (rAF, elementos chicos que siguen al dedo) | sin cambios: cuestan < 0.1 ms por cuadro |

Los resortes que siguen al dedo (`Resorte` de `resorte.ts`) avanzan con la solución exacta por el dt real de cada cuadro: ya iban bien a 120 Hz.

Lo del compositor ahora se muestrea a **120 Hz** (`HZ_COMPOSITOR`). Antes era a 60 Hz, con tramos rectos entre muestras en pantallas de 120 Hz.

No hay `setTimeout`, intervalos ni topes de 16 ms marcando ritmo: los `setTimeout` que quedan son para el foco (60 ms), la espera de 170 ms de los pasos de un toque y "volver a su sitio si quien abrió no cierra".

## 4. Fluidez medida

### Cómo se midió y qué vale

`e2e/medicion-movimiento.spec.ts`, con `MEDIR_MOVIMIENTO=1`.
- **Chromium:** traza CDP (DrawFrame, DroppedFrame, rasterizado y composición) en la ventana de 650 ms del movimiento, a 2× (3× en el teléfono), claro y oscuro, CPU 1×, 4× y 6×. También sin tope de cuadros (capacidad).
- **WebKit y Firefox de Playwright:** cuadros de `requestAnimationFrame`. Es un piso: el compositor puede ir mejor que el hilo principal.

**Advertencia honesta:** este contenedor no tiene GPU. Chromium compone por software y a 2× mueve 7.7 Mpx (1728) o 14.7 Mpx (2560) por cuadro en la CPU. Las cifras absolutas (3–14 fps en escritorio 2×) **no son las de una Mac**. Sirven para comparar antes contra después y nivel contra nivel en la misma máquina, y para ver qué parte del cuadro cuesta.

### Matriz navegador × dispositivo simulado × transición (antes → después)

- Ventana de 650 ms desde el toque. "fps" son cuadros presentados por segundo en esa ventana.
- "Perdidos" en Chromium son DroppedFrame de la traza. En WebKit y Firefox son intervalos de rAF de más de un cuadro, con la mediana de la propia corrida como cuadro, así que es poco fiable cuando todo va lento.
- Se omite "ficha: cerrar" en escritorio (Escape no mueve nada medible).

| navegador | ventana (escala) | tema | CPU | transición | fps antes → después | cuadros perdidos antes → después | peor intervalo ms antes → después |
|---|---|---|---|---|---|---|---|
| chromium | 1728x1117 (2×) | claro | 1× | entrega: portada → paciente | 5 → 8 | 37 → 33 | 487 → 116 |
| chromium | 1728x1117 (2×) | claro | 1× | entrega: paciente → paciente | 6 → 9 | 35 → 31 | 331 → 137 |
| chromium | 1728x1117 (2×) | claro | 1× | entrega: atrás | 6 → 8 | 35 → 32 | 238 → 135 |
| chromium | 1728x1117 (2×) | claro | 1× | embudo: cerrar (✕) | 3 → 11 | 35 → 29 | 394 → 135 |
| chromium | 1728x1117 (2×) | claro | 1× | ficha: abrir | 14 → 14 | 20 → 22 | 62 → 80 |
| chromium | 1728x1117 (2×) | claro | 1× | ingreso: paso con campo | 6 → 5 | 35 → 30 | 340 → 141 |
| chromium | 1728x1117 (2×) | oscuro | 1× | entrega: portada → paciente | 5 → 8 | 37 → 33 | 359 → 140 |
| chromium | 1728x1117 (2×) | oscuro | 1× | entrega: paciente → paciente | 2 → 9 | 37 → 32 | 0 → 104 |
| chromium | 1728x1117 (2×) | oscuro | 1× | entrega: atrás | 3 → 11 | 37 → 30 | 122 → 135 |
| chromium | 1728x1117 (2×) | oscuro | 1× | embudo: cerrar (✕) | 5 → 8 | 34 → 28 | 299 → 211 |
| chromium | 1728x1117 (2×) | oscuro | 1× | ficha: abrir | 6 → 14 | 14 → 24 | 120 → 109 |
| chromium | 1728x1117 (2×) | oscuro | 1× | ingreso: paso con campo | 3 → 6 | 37 → 30 | 275 → 120 |
| chromium | 2560x1440 (2×) | claro | 1× | entrega: portada → paciente | 5 → 3 | 36 → 35 | 193 → 195 |
| chromium | 2560x1440 (2×) | claro | 1× | entrega: paciente → paciente | 3 → 6 | 37 → 34 | 437 → 188 |
| chromium | 2560x1440 (2×) | claro | 1× | entrega: atrás | 3 → 6 | 37 → 34 | 411 → 224 |
| chromium | 2560x1440 (2×) | claro | 1× | embudo: cerrar (✕) | 2 → 5 | 38 → 31 | 0 → 288 |
| chromium | 2560x1440 (2×) | claro | 1× | ficha: abrir | 2 → 6 | 14 → 21 | 0 → 114 |
| chromium | 2560x1440 (2×) | claro | 1× | ingreso: paso con campo | 2 → 3 | 38 → 35 | 0 → 195 |
| chromium | 2560x1440 (2×) | oscuro | 1× | entrega: portada → paciente | 5 → 3 | 36 → 35 | 274 → 214 |
| chromium | 2560x1440 (2×) | oscuro | 1× | entrega: paciente → paciente | 3 → 5 | 37 → 35 | 299 → 248 |
| chromium | 2560x1440 (2×) | oscuro | 1× | entrega: atrás | 3 → 5 | 37 → 34 | 442 → 229 |
| chromium | 2560x1440 (2×) | oscuro | 1× | embudo: cerrar (✕) | 3 → 6 | 37 → 33 | 331 → 220 |
| chromium | 2560x1440 (2×) | oscuro | 1× | ficha: abrir | 8 → 8 | 22 → 27 | 223 → 125 |
| chromium | 2560x1440 (2×) | oscuro | 1× | ingreso: paso con campo | 3 → 5 | 37 → 33 | 7 → 204 |
| chromium | 1728x1117 (2×) | claro | 4× | entrega: portada → paciente | 8 → 6 | 34 → 31 | 234 → 126 |
| chromium | 1728x1117 (2×) | claro | 4× | entrega: paciente → paciente | 9 → 8 | 28 → 30 | 146 → 134 |
| chromium | 1728x1117 (2×) | claro | 4× | entrega: atrás | 8 → 8 | 31 → 31 | 152 → 130 |
| chromium | 1728x1117 (2×) | claro | 4× | embudo: cerrar (✕) | 8 → 9 | 29 → 31 | 146 → 155 |
| chromium | 1728x1117 (2×) | claro | 4× | ficha: abrir | 0 → 12 | 3 → 18 | 0 → 78 |
| chromium | 1728x1117 (2×) | claro | 4× | ingreso: paso con campo | 6 → 3 | 35 → 22 | 233 → 131 |
| chromium | 1728x1117 (2×) | oscuro | 4× | entrega: portada → paciente | 8 → 6 | 33 → 23 | 162 → 151 |
| chromium | 1728x1117 (2×) | oscuro | 4× | entrega: paciente → paciente | 2 → 9 | 27 → 29 | 0 → 140 |
| chromium | 1728x1117 (2×) | oscuro | 4× | entrega: atrás | 5 → 5 | 34 → 32 | 281 → 162 |
| chromium | 1728x1117 (2×) | oscuro | 4× | embudo: cerrar (✕) | 2 → 8 | 27 → 30 | 0 → 112 |
| chromium | 1728x1117 (2×) | oscuro | 4× | ficha: abrir | 8 → 6 | 14 → 17 | 56 → 126 |
| chromium | 1728x1117 (2×) | oscuro | 4× | ingreso: paso con campo | 6 → 3 | 35 → 26 | 255 → 230 |
| chromium | 1728x1117 (2×) | claro | 6× | entrega: portada → paciente | 8 → 5 | 34 → 20 | 199 → 148 |
| chromium | 1728x1117 (2×) | claro | 6× | entrega: paciente → paciente | 3 → 8 | 24 → 29 | 225 → 126 |
| chromium | 1728x1117 (2×) | claro | 6× | entrega: atrás | 3 → 8 | 31 → 30 | 338 → 144 |
| chromium | 1728x1117 (2×) | claro | 6× | embudo: cerrar (✕) | 5 → 8 | 28 → 29 | 409 → 126 |
| chromium | 1728x1117 (2×) | claro | 6× | ficha: abrir | 0 → 5 | 1 → 11 | 0 → 95 |
| chromium | 1728x1117 (2×) | claro | 6× | ingreso: paso con campo | 5 → 3 | 29 → 14 | 105 → 145 |
| chromium | 390x844 (3×) | claro | 6× | entrega: portada → paciente | 9 → 45 | 13 → 4 | 27 → 33 |
| chromium | 390x844 (3×) | claro | 6× | entrega: paciente → paciente | 32 → 40 | 6 → 8 | 19 → 47 |
| chromium | 390x844 (3×) | claro | 6× | entrega: atrás | 34 → 38 | 6 → 8 | 24 → 66 |
| chromium | 390x844 (3×) | claro | 6× | embudo: cerrar (✕) | 35 → 43 | 5 → 4 | 32 → 21 |
| chromium | 390x844 (3×) | claro | 6× | ficha: abrir | 2 → 5 | 27 → 29 | 0 → 29 |
| chromium | 390x844 (3×) | claro | 6× | ingreso: paso con campo | 15 → 26 | 7 → 5 | 26 → 24 |
| webkit | 1728x1117 (2×) | claro | 1× | entrega: portada → paciente | 3 → 3 | 0 → 0 | 686 → 589 |
| webkit | 1728x1117 (2×) | claro | 1× | entrega: paciente → paciente | 8 → 5 | 0 → 0 | 375 → 619 |
| webkit | 1728x1117 (2×) | claro | 1× | entrega: atrás | 3 → 3 | 0 → 0 | 446 → 647 |
| webkit | 1728x1117 (2×) | claro | 1× | embudo: cerrar (✕) | 8 → 3 | 1 → 0 | 398 → 970 |
| webkit | 1728x1117 (2×) | claro | 1× | ficha: abrir | 12 → 5 | 97 → 0 | 1169 → 448 |
| webkit | 1728x1117 (2×) | claro | 1× | ingreso: paso con campo | 3 → 3 | 0 → 0 | 1719 → 876 |
| webkit | 1728x1117 (2×) | oscuro | 1× | entrega: portada → paciente | 5 → 12 | 0 → 54 | 472 → 539 |
| webkit | 1728x1117 (2×) | oscuro | 1× | entrega: paciente → paciente | 8 → 11 | 0 → 52 | 346 → 538 |
| webkit | 1728x1117 (2×) | oscuro | 1× | entrega: atrás | 3 → 11 | 0 → 29 | 499 → 329 |
| webkit | 1728x1117 (2×) | oscuro | 1× | embudo: cerrar (✕) | 3 → 9 | 0 → 72 | 553 → 845 |
| webkit | 1728x1117 (2×) | oscuro | 1× | ficha: abrir | 11 → 11 | 13 → 49 | 228 → 1151 |
| webkit | 1728x1117 (2×) | oscuro | 1× | ingreso: paso con campo | 2 → 3 | 0 → 0 | 0 → 879 |
| webkit | 390x844 (3×) | claro | 1× | entrega: portada → paciente | 29 → 38 | 2 → 18 | 89 → 112 |
| webkit | 390x844 (3×) | claro | 1× | entrega: paciente → paciente | 35 → 37 | 3 → 23 | 94 → 176 |
| webkit | 390x844 (3×) | claro | 1× | entrega: atrás | 40 → 37 | 4 → 18 | 72 → 128 |
| webkit | 390x844 (3×) | claro | 1× | embudo: cerrar (✕) | 55 → 52 | 7 → 7 | 132 → 82 |
| webkit | 390x844 (3×) | claro | 1× | ficha: abrir | 32 → 23 | 19 → 26 | 186 → 224 |
| webkit | 390x844 (3×) | claro | 1× | ingreso: paso con campo | 37 → 45 | 6 → 12 | 77 → 104 |
| webkit | 390x844 (3×) | oscuro | 1× | entrega: portada → paciente | 20 → 34 | 4 → 24 | 173 → 120 |
| webkit | 390x844 (3×) | oscuro | 1× | entrega: paciente → paciente | 20 → 31 | 3 → 22 | 159 → 150 |
| webkit | 390x844 (3×) | oscuro | 1× | entrega: atrás | 23 → 26 | 3 → 19 | 144 → 173 |
| webkit | 390x844 (3×) | oscuro | 1× | embudo: cerrar (✕) | 54 → 48 | 8 → 10 | 90 → 98 |
| webkit | 390x844 (3×) | oscuro | 1× | ficha: abrir | 11 → 11 | 44 → 8 | 496 → 494 |
| webkit | 390x844 (3×) | oscuro | 1× | ingreso: paso con campo | 18 → 38 | 5 → 18 | 155 → 136 |
| firefox | 1728x1117 (2×) | claro | 1× | entrega: portada → paciente | 22 → — | 0 → — | 100 → — |
| firefox | 1728x1117 (2×) | claro | 1× | entrega: paciente → paciente | 22 → — | 38 → — | 266 → — |
| firefox | 1728x1117 (2×) | claro | 1× | entrega: atrás | 22 → — | 31 → — | 166 → — |
| firefox | 1728x1117 (2×) | claro | 1× | embudo: cerrar (✕) | 18 → — | 29 → — | 218 → — |
| firefox | 1728x1117 (2×) | claro | 1× | ficha: abrir | 17 → — | 46 → — | 672 → — |
| firefox | 1728x1117 (2×) | claro | 1× | ingreso: paso con campo | 26 → — | 17 → — | 117 → — |
| firefox | 1728x1117 (2×) | oscuro | 1× | entrega: portada → paciente | 22 → 20 | 30 → 34 | 192 → 233 |
| firefox | 1728x1117 (2×) | oscuro | 1× | entrega: paciente → paciente | 14 → 57 | 1 → 3 | 233 → 50 |
| firefox | 1728x1117 (2×) | oscuro | 1× | entrega: atrás | 20 → 22 | 2 → 30 | 183 → 233 |
| firefox | 1728x1117 (2×) | oscuro | 1× | embudo: cerrar (✕) | 18 → 60 | 0 → 2 | 117 → 50 |
| firefox | 1728x1117 (2×) | oscuro | 1× | ficha: abrir | 20 → 15 | 48 → 39 | 499 → 460 |
| firefox | 1728x1117 (2×) | oscuro | 1× | ingreso: paso con campo | 29 → 45 | 21 → 13 | 150 → 134 |

Lectura:
- **Chromium escritorio 2× (claro y oscuro, 1728 y 2560, CPU 1× a 6×):**
  - En los cambios de paso y el cierre del embudo, el **peor intervalo baja casi siempre** (p. ej. entrega portada → paciente 1728 claro, 487 → 116 ms; ingreso 340 → 141 ms).
  - Los cuadros perdidos bajan un poco.
  - Ya no hay animaciones del hilo principal en el embudo (la presentación de escritorio y la barra iban en rAF con `blur()`).
  - Con todo, en Completo este contenedor no pasa de ~10 cuadros/s a 2×: el costo es de composición (siguiente tabla), no del hilo principal.
- **Teléfono (390×844 3×):** Chromium a CPU 6× sube de 9–35 a 26–45 fps en los cambios de paso. WebKit queda parecido (sus números de rAF son ruidosos).
- **WebKit escritorio y Firefox:** sin traza del compositor, el rAF del hilo principal no muestra una tendencia clara entre corridas (mucho ruido a 2× por software). No sirven para afirmar mejora; tampoco muestran regresión fuera del ruido.
- Una corrida de Firefox claro "después" se cortó al cerrar el embudo: la página navega y el contador de rAF se pierde. Es la medición, no la app; la de oscuro sí terminó, y la suite e2e cierra embudos sin problema.

### Qué encarece cada cuadro a 2×

Mismas transiciones medidas con cada nivel fijado (`MEDIR_NIVEL`), promedio de las 6 transiciones con movimiento:

| ventana (2×) | tema | CPU | nivel | composición/GPU ms en 650 ms | rasterizado ms | cuadros presentados/s | peor intervalo ms |
|---|---|---|---|---|---|---|---|
| 1728x1117 | oscuro | 1× | completo | 638 | 36 | 9 | 136 |
| 1728x1117 | oscuro | 1× | ligero | 372 | 56 | 43 | 50 |
| 1728x1117 | oscuro | 1× | minimo | 114 | 17 | 31 | 122 |
| 1728x1117 | claro | 1× | completo | 605 | 37 | 9 | 124 |
| 1728x1117 | claro | 1× | ligero | 318 | 54 | 44 | 38 |
| 1728x1117 | claro | 1× | minimo | 132 | 16 | 30 | 112 |
| 1728x1117 | claro | 6× | completo | 490 | 52 | 6 | 131 |
| 1728x1117 | claro | 6× | ligero | 151 | 52 | 20 | 22 |
| 1728x1117 | claro | 6× | minimo | 131 | 12 | 28 | 51 |
| 2560x1440 | oscuro | 1× | completo | 655 | 35 | 5 | 207 |
| 2560x1440 | oscuro | 1× | ligero | 343 | 68 | 45 | 34 |
| 2560x1440 | oscuro | 1× | minimo | 153 | 18 | 29 | 120 |
| 2560x1440 | claro | 1× | completo | 633 | 54 | 5 | 201 |
| 2560x1440 | claro | 1× | ligero | 337 | 58 | 38 | 55 |
| 2560x1440 | claro | 1× | minimo | 147 | 20 | 28 | 66 |

- **El costo dominante a 2× es `backdrop-filter`:** el velo de escritorio (7 px a pantalla completa) y el vidrio.
  - Pasar a Ligero reduce la composición a la mitad y multiplica por 4–8 los cuadros presentados, con el mismo movimiento.
  - En una GPU real el costo absoluto es mucho menor, pero la proporción indica dónde se va el presupuesto de 8.3 ms a 120 Hz.
- **Ambiente con tramado:** es una capa fija que se pinta una vez (rasterizado de 16–60 ms en TODA la ventana, no por cuadro). No se re-rasteriza al moverse nada, así que su costo por cuadro es la composición de una capa más.
  - Mínimo (sin ambiente, sin vidrio, sin sombras grandes) deja la composición en ~110–150 ms por 650 ms.
  - En Mínimo los "cuadros/s" son menores que en Ligero solo porque sus fundidos duran menos y después no hay nada que dibujar.
- **Sombras enormes:** la tarjeta del embudo y las hojas usan sombras de 60 px. En Completo se rasterizan una vez con su capa; no aparecieron como costo por cuadro.
- **Filtros animados:** eran dos `blur()` animados (presentación del embudo de escritorio y banner). Ya no hay ninguno; no se anima `backdrop-filter`.
- **Trabajo de React en el cuadro de arranque:** sigue ahí (es pintar el paso nuevo, 2–150 ms de hilo según la corrida y la CPU). Ya no congela nada: todo lo que se mueve va en el compositor.

## 5. Tres niveles de efectos

Un solo atributo en `<html>`: `data-efectos="completo|ligero|minimo"`.
- Todo se resuelve en el bloque final de `globals.css`. Los componentes no saben del nivel.
- La única excepción es el movimiento: `prefiereMenosMovimiento()` responde "sí" también en Mínimo, así que todo lo que ya sabía reducirse se reduce solo.

| | Completo | Ligero ("Sencillos") | Mínimo |
|---|---|---|---|
| Vidrio, barras, menús, hojas | con desenfoque | tinte sólido equivalente (superficie elevada; la hoja, el fondo) | igual que Ligero, sin borde especular, canto de 1 línea |
| Velos | 22 % + desenfoque 7 px | 34 % sin desenfoque | igual que Ligero |
| Ambiente | degradados y tramado | degradados sin tramado | fondo plano |
| Sombras grandes | sí | sí | no (modal, flotante y `--sombra-2/3`) |
| Movimiento | resortes | resortes | solo fundidos cortos |

- En los tres el texto usa los mismos tokens. El fondo plano es el caso más claro, así que el AA se conserva.
- Las salidas limpias no dependen del nivel.
- Sin `backdrop-filter` (navegador viejo), `@supports` ya deja sólidos vidrio, barras, bordes de desplazamiento y velos, y el guion pone además Ligero.
- Capturas: `docs/capturas/f1-movimiento-limpio/niveles/` (3 niveles × claro/oscuro × Actual y Verde, con la entrega abierta sobre Hoy).

### Cuándo se activa cada uno

Orden de decisión (`src/lib/apariencia/efectos.ts`, el guion del `<head>` y `efectos.test.ts`, que comprueba que el guion decide igual que la función):

1. **Lo que la persona eligió en `/tema` › Efectos** (Automático · Completos · Sencillos · Mínimos) manda sobre todo.
2. **En Automático, lo que declara el equipo.** Cada señal solo baja el nivel. Si una API no existe, no cuenta.
   - `navigator.deviceMemory` ≤ 2 GB → Mínimo; ≤ 4 GB → Ligero (solo Chromium: Safari y Firefox no lo exponen).
   - `connection.saveData` → Ligero.
   - `prefers-reduced-transparency` → Ligero.
   - Sin `backdrop-filter` → Ligero.
3. **Una medición única por dispositivo** (`medirEfectosUnaVez`):
   - Corre 2.5 s después de abrir, en un momento ocioso.
   - Desliza 0.7 s una capa de vidrio del tamaño de la ventana al 2 % de opacidad y cuenta los cuadros contra el ritmo de la pantalla en reposo (60, 120, o 30 con ahorro de batería).
   - Si pierde más de 1 de cada 5, guarda un nivel abajo.
   - **Se aplica la siguiente vez que se abre.** No hay vigilancia continua ni cambios de aspecto mientras se usa.
   - No corre en navegadores automatizados (pruebas).

- **Persistencia por dispositivo** en `localStorage` (`gd_efectos`, `gd_efectos_medido` con versión). No va en la base ni en cookie: el servidor no lo necesita, y la computadora compartida del piso conserva su nivel aunque cambie quien la usa. Por eso el selector de Efectos funciona también ahí, aunque el tema siga de fábrica.
- El guion del `<head>` lo aplica antes del primer pintado, sin parpadeo; `AplicadorEfectos` lo repone si React lo borra.
- `prefers-reduced-motion` no cambia el nivel: sigue apagando el movimiento por su lado, como antes.

### Complejidad real y lo que descarté

- **Código nuevo:**
  - `efectos.ts`: lógica pura y guion de 10 líneas.
  - `efectos-cliente.ts`: almacenamiento y medición, unas 150 líneas.
  - `AplicadorEfectos`, `SelectorEfectos` y un bloque CSS de unas 90 líneas.
- **Mantenimiento:** cada material nuevo con `backdrop-filter` debe agregarse a la lista del bloque Ligero (está junto a la de `prefers-reduced-transparency`, que ya exigía lo mismo).
- **Descartado:**
  - `hardwareConcurrency`: Safari y Firefox lo falsean contra el rastreo, y núcleos no es GPU.
  - Ajuste en vivo por cuadro: cambia el aspecto mientras se usa y es difícil de razonar.
  - Detección de GPU por WebGL (`UNMASKED_RENDERER`): frágil, enmascarada en Safari, y abre un contexto WebGL en cada arranque.
- **Señal de valor dudoso:** la medición única. Es barata y no se repite, pero en headless no la pude validar contra hardware real. Si da falsos "bajos", el interruptor manual lo corrige; ver "Requiere decisión".

## 6. La primitiva ya no depende de que la animación termine

`ResorteCompositor` (`src/componentes/ui/resorte-compositor.ts`, con `resorte-compositor.test.ts`):

- **El estado lo fija el estilo en línea.** Al arrancar se escribe el destino en línea y la animación (con `fill: backwards`) solo decora el camino encima.
  - Si la animación se cancela, no arranca, o su `finish` no llega (WebKit con el hilo ocupado, nodo desmontado), lo que queda a la vista es el destino.
  - Nunca queda un `opacity: 0` o un desplazamiento a medias.
- **El reposo tiene respaldo.** `alReposo` (desmontar, cerrar el diálogo) se cumple también por un temporizador al pasar la duración.
  - Si la animación está pausada (capturas) o arrancó tarde, el temporizador espera lo que falta.
- **`x` y `v` leen el destino** si alguien canceló la animación desde fuera.

Como todas las capas que entran y salen usan esta primitiva, aplica a todas: pasos de embudo, presentación del embudo, ficha empujada, inspector, hojas, tarjeta modal, menús y banners.

## 7. Interacción durante las transiciones (foco, teclado, inert)

Pedido del orquestador: las pruebas intermitentes apuntaban a interactuar antes de que la pantalla nueva escuche.

- **Paso del embudo** (`EmbudoGuiado`):
  - El foco pasa al campo o a la pregunta entrante EN EL MISMO cuadro del cambio, antes de pintar. Antes esperaba 30–60 ms y lo tecleado en ese hueco caía en `<body>`.
  - La pantalla que sale es `inert` (y `aria-hidden`) desde el primer cuadro.
  - La entrante es accionable desde el primer cuadro: no se bloquea el puntero mientras entra.
  - `movimiento-limpio.spec.ts` lo comprueba en el cuadro 0 de cada cambio.
- **Teclado numérico** (`EmbudoPiezas`): su escuchador se registra en `useLayoutEffect`, antes de pintar, no en un efecto pasivo.
- **Atajos ⌘/Ctrl 1…4 y ⌘,** (`BarraLateralBloques`): UN escuchador, registrado en layout una sola vez, que lee lo vigente de una referencia. Antes se quitaba y se volvía a poner tras cada navegación, en un efecto pasivo, y el atajo pulsado en ese hueco se perdía.
- **Diálogos que salen** (`TarjetaModal`, `Hoja`, `EmbudoGuiado`): el `<dialog>` es `inert` desde que empieza a salir. Su cierre ya no depende del bucle de rAF del hilo principal (compositor + respaldo), que era lo que se estiraba bajo carga.
- **View Transitions saltadas** (`navegacion-transicion.tsx` y el cambio de tema): se atienden las promesas `ready`, `finished` y `updateCallbackDone`, así que no queda el `AbortError` sin manejar.
- **Borrador del ingreso al confirmar** (`EmbudoIngreso`, una línea): con el pie fijo, "Ingresar al censo" es accionable desde el primer cuadro del resumen.
  - Antes había que esperar a que la pantalla dejara de moverse.
  - El borrador se guardaba 250 ms después del último cambio, así que confirmar enseguida dejaba el borrador en un paso viejo, y "Deshacer" reabría en "¿De qué lado?" (`ingreso-ronda2.spec.ts:46` lo detectó, 3/3).
  - Ahora se guarda en el momento de confirmar: lo que se manda es lo que queda.
- **Pruebas:** `navegacion-bloques.spec.ts:50` ya no repite el atajo hasta que pase (un solo toque basta).

Las otras tres no se tocaron: no esperaban de más.

Corridas con `--repeat-each=8`, `--workers=2`, `--retries=0` y **toda la prueba fijada a UNA CPU** (`taskset -c 0`: servidor, navegador y Playwright compartiendo un núcleo). "Antes" es la compilación de `foundation` en 94118f3; "después" es esta rama.

| Prueba | Antes (fallos/corridas) | Después | Qué fallaba |
|---|---|---|---|
| `ingreso-estados.spec.ts:112` (teclear al cambiar de paso) | 1/6 con 2 CPU · 0/8 con 1 CPU | 0/8 | lo tecleado no llegaba al teclado numérico ("—" en vez de "9.4") |
| `navegacion-bloques.spec.ts:50` (atajos, sin reintentos) | 1/8 | 0/8 | Ctrl+, se perdió: se quedó en /hoy |
| `censo-adjuntos.spec.ts:127` (diálogo que cierra) | 1/8 | 0/8 | el `<dialog>` seguía abierto a los 5 s |
| `jefatura.spec.ts:196` (enlace de cada persona) | **8/8** | 4/8 | ver abajo |

**`jefatura.spec.ts:196`.**
- **Antes**, a una CPU con dos trabajadores, siempre se atascaba en "Listo" de la tarjeta modal: Playwright esperaba a que el botón dejara de moverse ("element is not stable") mientras el resorte de rAF se arrastraba.
- **Después** pasa ese punto. Cuando falla es por el tiempo total de la prueba (30 s), más adelante (botón "Cerrar" de la alerta).
- Con un solo trabajador en una CPU pasa 4/4 en 17–19 s.
- Lo que queda es la duración de una prueba larga con dos navegadores compartiendo un núcleo, no un control que no responda. No le subí el tiempo para no esconder nada; ver "Requiere decisión".

### El inspector en WebKit de escritorio (`censo-contraido.spec.ts:522`, flaky en el CI del PR 16)

- **El fallo del CI no fue del inspector.** En la bitácora del job 142150740034 falló `irAlCenso` (línea 135, llamada desde 539): tras el clic en "Ver en el censo", la URL siguió en `/jefatura` 5 s.
  - Fue antes de abrir ninguna ficha: es la primera navegación de un WebKit en frío.
  - En el reintento pasó.
- **Reproducción**, WebKit escritorio 1440×900, una CPU, dos trabajadores, sin reintentos:

| Prueba | Inspector de `foundation` (rAF, con su arreglo) | Esta rama (compositor, estado por estilo) |
|---|---|---|
| `:522` abrir, cerrar y abrir otra (×30) | 0/30 | 0/30 |
| nueva: abrir y cerrar interrumpidos, otra mientras sale, doble clic, cerrar y reabrir la misma (Chromium y WebKit, ×10 cada uno) | 0/20 | 0/20 |

- Con `esperarInspectorVisible` y `esperarReposo` en cada vuelta, no encontré una carrera del inspector.
- Aun así, la primitiva quedó blindada (sección 6): el estado visible ya no depende de `finish`.
- La prueba nueva exige además cero errores de página, AbortError incluido. Está en `e2e/censo-contraido.spec.ts`, al final.
- Lo de la navegación en frío de WebKit queda en "Requiere decisión".

## 8. Lo que solo se confirma en hardware real

- 120 Hz reales en la MacBook (ProMotion) y en iPhone Pro: el muestreo a 120 Hz y que el compositor no pierda cuadros con el velo de escritorio desenfocado en Completo.
- El costo real del velo de 7 px a pantalla completa y del vidrio en GPU integradas (Intel UHD de la computadora del piso, Android de gama media). Aquí solo hay composición por software.
- Que la medición única no degrade equipos buenos por un mal momento (pestaña con mucha carga al abrir).
- El aspecto de Ligero y Mínimo en pantallas reales (contraste del vidrio sólido sobre el ambiente).

## 9. Verificación

Rama al día con `origin/foundation` (5f70a55). Sin migraciones ni SQL (no hizo falta `bd:todo`; la base local se reinició para aplicar 0144–0154 de foundation).

- `npm run lint`, `npm run tipos`, `npm run verificar` y formato: limpios.
- `npm run pruebas`: 59 archivos, 641 pruebas. Nuevas: `coreografia.test.ts`, `resorte-compositor.test.ts` y `efectos.test.ts`, que comprueba que el guion del `<head>` decide igual que `resolverNivel`.
- `npm run build`: bien.
- **Suite e2e completa** (incluye WebKit): 174 pasaron, 0 fallaron. Las 53 omitidas dependen de variables de capturas, medición y primer arranque.
  - Antes de la última corrida completa ajusté y corregí, y repetí la suite completa después:
    - `tema-usuario.spec.ts:187`: el «Automático» de Apariencia, buscado dentro de su grupo, porque ahora hay otro en Efectos.
    - `navegacion-bloques.spec.ts:50`: sin reintentos.
    - `EmbudoIngreso`: el borrador se guarda al confirmar.
- `npm run e2e:primer-arranque` (contra mi Supabase): 6 pasaron, 2 omitidas, como en el CI.
- Nuevas e2e:
  - `movimiento-limpio.spec.ts`: Chromium 2×, movimiento reducido y WebKit 3×. Con la compilación anterior falla.
  - `censo-contraido.spec.ts`: "abrir y cerrar interrumpidos y doble clic", en Chromium y WebKit.
- Solo con variables (no corren en el CI): `capturas-movimiento.spec.ts` (tiras y niveles) y `medicion-movimiento.spec.ts`. Firefox solo lo usa la medición: no se agregó al CI. `scripts/tira-cuadros.py` (Pillow) solo arma las tiras de documentación.

## Requiere decisión

1. **Desenfoque de la tarjeta al materializarse (escritorio) y del banner:** quité el `blur()` animado (no corre en el compositor y es de lo más caro a 2×). Queda escala + opacidad. ¿Se acepta así o se quiere de vuelta solo en Completo?
2. **Recorrido del paso:** la entrante ahora viene de un 40 % (tope 160 px) con fundido, no del ancho completo, y la saliente apenas se mueve. Es lo que garantiza "nunca dos textos". ¿Le gusta a Ángel en el iPhone?
3. **Umbrales de Automático:** 4 GB → Sencillos y 2 GB → Mínimos (solo Chromium declara memoria). ¿Bien para la computadora del piso, o prefiere fijarla a mano en Sencillos o Mínimos desde `/tema`?
4. **Medición única:** ¿se queda (y se revisa tras probar en equipos reales) o se quita y Automático usa solo lo declarado?
5. **`jefatura.spec.ts:196` con la máquina muy cargada:** dura 17–19 s con una CPU y un trabajador, y pasa de 30 s con dos trabajadores en una CPU. ¿Se le pone `test.slow()` o se deja así (en el CI, con 2 núcleos, pasa)?
6. **Primera navegación de WebKit en frío** (`censo-contraido.spec.ts:535`, `irAlCenso`): ¿se le da más de 5 s a esa primera `toHaveURL`, o se investiga el servidor del CI en frío? No lo reproduje localmente (0/30).
7. **Nombres en `/tema`:** "Completos · Sencillos · Mínimos" (el encargo pedía al menos los dos primeros). ¿Se quita "Mínimos" del interruptor y queda solo para la detección?
