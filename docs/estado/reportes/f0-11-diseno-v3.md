# F0-11 v3 · Elecciones del dueño como valores de fábrica, escritorio estilo macOS y ambientes

Rama `f0-11-diseno-v3`, creada desde `foundation` (e4f0ddb). Datos 100 % ficticios. Sin cambios en `supabase/`. No se empujó.

Referencias usadas: `docs/decisiones/2026-11-28-diseno.md` (las nueve elecciones) y `docs/maquetas/interacciones.html`. De la maqueta copié al sistema real: el modelo de resorte, el material `.glass`, el gesto con umbral y proyección de inercia, y cada `buildX` elegido.

## 1. Elecciones fijadas como valores de fábrica

| # | Elección | Dónde quedó |
|---|---|---|
| 1A | Vidrio claro: desenfoque 6 px, saturación 190 %, base 12 %, especular pleno, brillo 1.06 | `.vidrio` en `globals.css`. Es igual al `.glass` de la maqueta: base, borde especular con degradado enmascarado (`::before`), lustre radial, canto fino y sombra en dos capas. |
| 2C | Tarjeta modal centrada, 0.8 · 0.40 s, arrastrable | `TarjetaModal.tsx`, base de `Modal` y de `Alerta`. Crece de 0.86 a 1, sube 140 px y se materializa; se arrastra hacia abajo con inercia proyectada y se puede retomar a media animación. |
| 3B | Velo 22 % + desenfoque 7 px, sin retracción | `--velo-opacidad` y `--velo-desenfoque`. Las escalas del fondo (`--escala-fondo-*`) quedan en 1; `Hoja` ya no toca la escena. |
| 4A | Botón que se hunde a 0.95, regreso 0.55 · 0.36 s | `ResortePresion.tsx`, un solo oyente global en el layout. Aplica a la clase `boton-resorte`, que ponen `clasesBoton` y los botones de vidrio. Con holgura de 18 px; Enter y Espacio también hunden el botón. |
| 5C | Interruptor, segmentado y casilla sobrios, 1 · 0.24 s; casilla cuadrada | `--ease-control` es la curva `linear()` calculada del mismo resorte. La casilla usa radio 7 px y crece de 0.8 a 1 en 0.20 s. |
| 6B | Banner y menú con fundido sutil (0.32 / 0.24 s) | `Notificacion`: baja 26 px, crece de 0.9 a 1 y se desenfoca de 8 a 0; se descarta deslizando hacia arriba. `Menu` está hecho sobre el nuevo `Popover`: escala de 0.95 a 1 con fundido, y en pantallas táctiles usa un velo de 10 % con desenfoque. |
| 7A | Lista → detalle empujando de lado, 1 · 0.40 s | `PantallaEmpujada.tsx`. La lista se corre 28 % a la izquierda y se atenúa 12 %. Se regresa con el botón de vidrio "‹ Censo" o deslizando a la derecha desde cualquier punto, con inercia; Escape también regresa. En el teléfono la ficha del paciente ya es una pantalla empujada. `Hoja` se conserva pero deja de ser el patrón por omisión. |
| 8B | Alertas clínicas llamativas | `AlertaClinica` en tres formas: ícono, etiqueta y la nueva `bloque`. `Aviso` recibe la prop `llamativo` (bloque sólido) para "Valorar transfusión" y para el aviso de Hb < 10. `Indicador latido` es ahora un pulso continuo. Todo con entrada con sacudida y brillo que recorre; con movimiento reducido queda quieto. |
| 9A | Píldora de pestañas, 0.74 · 0.42 s, arrastrable | `BarraPestanas.tsx`. La lente se estira según la velocidad y se hincha al tocar; se arrastra de lado y cae en la pestaña proyectada. Recuerda dónde estaba entre pantallas para seguir deslizándose, y entre pestañas la View Transition ya no funde la barra. |

**Contraste AA sobre vidrio tan transparente.** Seguí la maqueta: la base sube solo donde hay texto chico.

- barra y botones de barra: 55 %;
- píldora de pestañas: 40 %;
- menús y popovers: 72 %;
- barra de herramientas de escritorio: 62 %.

Encima va un halo muy suave del color contrario (`.texto-sobre-vidrio`). Lo verifiqué con una auditoría por píxel (Playwright): oculta el texto, captura la caja de las letras y busca el fondo que peor contrasta, sin contar el halo. Resultado: **152 textos sobre vidrio, en claro y oscuro, teléfono y escritorio, a varias alturas de desplazamiento: 0 por debajo de 4.5:1**; el peor quedó en 4.94. Las teclas de atajo (`kbd.tecla`) fallaban con 3.07 y las corregí.

Además:

- **`prefers-reduced-transparency`:** todo el vidrio queda sólido y el velo pasa a 30 %.
- **`prefers-contrast: more`:** superficie sólida con borde.
- **`prefers-reduced-motion`:** los resortes quedan sin rebote y cortos, los desplazamientos se vuelven fundidos y las alertas quedan quietas.

## 2. Escritorio con Liquid Glass estilo macOS

Es el mismo código de pantallas con otra composición: `MarcoApp` decide teléfono o escritorio.

**Piezas nuevas o ampliadas (`src/componentes/ui/`):**

- **`MarcoApp` / `MarcoEscritorio`:** `MarcoEscritorio` es el mismo marco con el contenido a todo lo ancho. Acepta la prop `ambiente`.
- **`BarraLateral`:**
  - vidrio flotante separado del borde;
  - secciones con rótulo;
  - íconos en recuadro de color;
  - atajos ⌘1…⌘9 (Ctrl en Windows y Linux), visibles y funcionales;
  - filas de 36 px con puntero fino y de 44 px en pantallas táctiles.
- **`BarraHerramientas` + `BotonHerramienta`:** barra unificada de vidrio, fija arriba, con título, búsqueda (⌘F), segmentado y acciones. El contenido pasa por debajo. Ocupa un solo renglón desde 1280 px.
- **`TablaDatos`:**
  - **Densidad y encabezado:** filas de 34 px (o 40 en densidad "cómoda") y texto de 13 px; encabezado de vidrio fijo.
  - **Columnas fijas:** casilla, número, nombre y NSS, fijas a la izquierda y no ocultables.
  - **Selección:** con la casilla; ⇧ clic para un rango, ⌘ clic para sumar, ⌘A todo y Escape limpia.
  - **Teclado:** ↑ ↓ mueven la fila activa y ↵ la abre.
  - **Copiar:**
    - el texto se puede seleccionar normalmente;
    - nombre y NSS tienen botón de copiar;
    - cada fila tiene "Copiar datos" (nombre, NSS, agregado, edad, género, cama, diagnóstico);
    - ⌘C copia la selección separada por tabuladores, con encabezado, lista para una hoja de cálculo.
  - **Estados de fila:** hover, foco, selección y fila activa, con fondos opacos para que las columnas fijas no se transparenten.
- **`Inspector`:** panel derecho de vidrio de menú. Entra empujando desde la derecha con el resorte 7A y queda debajo de la barra de herramientas, que se mide al abrir. La tabla sigue visible a su izquierda.
- **`Popover`:** vidrio con el fundido 6B, en la capa superior. Se usa para popovers de escritorio sin velo y es la base de `Menu`. `Menu compacto` tiene filas de 30 px y texto de 13 px, como macOS, y acepta atajos visibles.

## 3. Paleta más seria: ambientes

Son tokens en `:root`, al final de las perillas:

| Ambiente | Tonos | Dónde se usa |
|---|---|---|
| clínico | `--ambiente-clinico-1/2`: #0b3a6e → #6fa8dc | censo e ingreso |
| quirúrgico | #3f4f2a → #8fa36b | — |
| administrativo | #2f343b → #8a94a3, acento #c08a3e | ajustes |
| neutro | grises de sistema | galería |

- Intensidad: `--ambiente-intensidad`, 0.16 en claro y 0.22 en oscuro.
- Se aplica con `data-ambiente` + `.lienzo-ambiente`: manchones muy difusos en una capa fija propia, no `background-attachment: fixed`, que repinta todo al desplazar. Eso le da al vidrio algo que refractar.
- `.bloque-ambiente` es para bloques de color.
- No toqué los colores de alertas ni la iconografía.

## 4. Muestra

- **`/muestra/censo`** (24 pacientes ficticios, columnas de §11):
  - **Escritorio:** barra de herramientas, tabla densa e inspector.
    - A 1440×900 se ven **22 filas completas**, y una prueba E2E exige al menos 18.
    - A 1920×1080 se ven los 24.
    - Barra de estado con estadística del día y atajos.
    - Columnas ocultables con un menú compacto, densidad conmutables e impresión simulada.
  - **Teléfono y tableta vertical:** lista con semáforo, alertas y burbuja de pendientes. La ficha entra empujada y lleva:
    - alergia y anticoagulante en bloque;
    - "Valorar transfusión" o "Hb < 10" llamativos;
    - semáforo con "le falta";
    - reloj de cadera;
    - indicadores (pendientes, sin actualizar hoy, envío, cama en espera);
    - NSS copiable;
    - Copiar datos, Registrar nota (tarjeta modal) y Dar de alta (alerta).
- **`/muestra`:** galería actualizada con:
  - botón de vidrio;
  - alertas en bloque y avisos llamativos;
  - sección **Escritorio** (barra de herramientas, tabla densa, popover y atajos);
  - sección **Ambientes** (los cuatro con un vidrio encima).
- **`/muestra/ajustes`** usa el ambiente administrativo y **`/muestra/ingreso`** el clínico; el encabezado del embudo ahora es translúcido.

## Rendimiento

Lo medí con Playwright y CDP en Chromium sin cabeza con raster por software (SwiftShader), contando intervalos de `requestAnimationFrame` (perdido > 1.5 × 16.7 ms) y Long Animation Frames.

**Teléfono (390×844, DPR 3), CPU normal, dos corridas:**

| Interacción | Cuadros perdidos |
|---|---|
| Empujar ficha | **0** / 0 |
| Regresar | **0** / 0 |
| Segmentado (ida y vuelta) | **0** / 0 |
| Abrir tarjeta modal | 19 / 1 |
| Cerrar tarjeta modal | 17 / 16 |
| Cambiar de pestaña (lente) | 2 / 3 |

**Con CPU ×4:**

| Interacción | Cuadros perdidos |
|---|---|
| Empujar ficha | 11 |
| Regresar | 4 |
| Segmentado | 2 y 6 |
| Abrir y cerrar modal | 2 y 3 |
| Cambiar de pestaña | 11 |

**Escritorio (1440×900, DPR 2):**

- Desplazar la tabla: mediana de 16.7 ms y percentil 90 de 33 ms.
- Sin ningún `backdrop-filter`, el percentil 90 baja a 16.7 ms.
- Quitar solo el desenfoque del encabezado o del ambiente no cambia nada.

La tarjeta modal pierde cuadros por el velo con desenfoque sobre toda la pantalla en raster por software, igual que la hoja de la v2. El hilo principal no se bloquea en el teléfono a CPU normal. No se puede medir 120 Hz aquí porque no hay GPU; los resortes avanzan con el dt real, así que se verán igual a 60 y a 120 Hz. Si en un equipo real se nota, las perillas son `--velo-desenfoque` y `--barra-desenfoque`.

## PWA

Sin cambios funcionales. Comprobación con CDP y perfil persistente:

- `Page.getInstallabilityErrors` → **[]**;
- manifiesto sin errores;
- service worker activo con alcance `/`;
- la única caché es `/sin-conexion.html`;
- sin red, la API falla: no se cachea nada.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | OK |
| `npm run pruebas` | 242/242 |
| `npm run build` | OK |
| `npm run e2e` | 15 pasan, 10 omitidas |
| `npm run verificar` | migraciones, frontera y secretos OK |

- Las 242 pruebas incluyen 3 nuevas del resorte vivo: a 60 y 120 Hz es igual, solo 0.8 rebota y al redirigir conserva la velocidad.
- En e2e son 3 pruebas nuevas en `e2e/muestra-censo.spec.ts`. Las 10 omitidas son las de acceso, que requieren Supabase local.
- Los archivos tocados pasan Prettier.
- No rompí API de `calendario/`, `(personal)` ni `(publico)`. Las e2e del calendario pasan.
- Hubo un cambio de API interno de la muestra: los datos del censo se ampliaron.
- Props nuevas, todas opcionales:
  - `AlertaClinica`: `forma="bloque"`, `nota`, `quieta`;
  - `Aviso`: `llamativo`;
  - `Boton`: `variante="vidrio"`;
  - `Menu`: `compacto`, `atajos`;
  - `MarcoApp`: `ambiente`, `denso`;
  - `DestinoNavegacion`: `seccion`, `color`, `atajo`.

## Capturas

`docs/capturas/f0-11-v3/` (148 PNG, cuantizados a 256 colores: 29 MB en lugar de 76):

- **Pantallas:** galería, censo, ingreso y ajustes, en 390×844, 820×1180, 1440×900 y 1920×1080, en claro y oscuro.
- **Galería:** secciones de alertas, controles, estado clínico, capas, escritorio y ambientes.
- **Censo:**
  - teléfono: desplazado (título colapsado), ficha empujada, ficha desplazada y regreso arrastrando;
  - escritorio, en 1440 y 1920: con inspector y selección, menú de columnas y tarjeta modal.
- **Cuadros reales** (screencast de CDP; el tiempo cuenta desde la llamada al clic): empuje de la ficha, lente de pestañas y apertura de la tarjeta modal.
- **Preferencias:** transparencia reducida y movimiento reducido.

Las revisé contra la maqueta y corregí:

- la barra de herramientas partida en dos renglones;
- el inspector encimado;
- la barra de estado cortada;
- los íconos clínicos pegados al nombre;
- la burbuja de pendientes que tapaba el semáforo;
- las etiquetas del segmentado truncadas en el teléfono.

## Qué quedó por debajo del nivel nativo y decisiones propias

- **Color del anticoagulante:** en la maqueta es morado, pero lo dejé rojo como el resto de las alertas clínicas, porque la decisión dice "no cambian los colores de alertas". El dueño puede pedir el morado.
- **Vidrio:** sigue siendo una aproximación (desenfoque, saturación y especular), sin refracción real.
- **La lente al cambiar de pestaña:** el arranque del deslizamiento ocurre ya en la pantalla nueva. La View Transition congela la vieja, pero la barra nueva sale de donde estaba la lente.
- **Desplazamiento contra arrastre:** en la tarjeta modal el arrastre se toma en la cabecera y en las orillas; dentro del contenido con scroll se desplaza normal. En la ficha empujada, deslizar a la derecha compite con el scroll vertical por dirección (umbral de 8 px), no por negociación continua como UIKit.
- **Tabla densa:** sin columnas redimensionables ni vistas guardadas con nombre (la especificación las pide para el censo real); no son parte de esta entrega de diseño.
- **Lo que no se cambió:**
  - `Tabla` (la tabla anterior) sigue para usos simples.
  - `Hoja` sigue exportada.
  - `useDialogo` sigue en uso en `HojaAcciones`.
- **No empujé la rama:** la instrucción de esta vuelta dice no empujar.
- **Guiones de medición y capturas:** quedaron fuera del repo, en el espacio temporal de la sesión: `capturar`, `todo`, `interacciones`, `rendimiento`, `contraste`, `instalable` y `preferencias`.
