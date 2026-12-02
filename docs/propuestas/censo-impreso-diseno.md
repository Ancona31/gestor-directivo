# Censo impreso: color y jerarquía sin perder pacientes por hoja

Propuesta de diseño (2 dic 2026). Maqueta: `docs/maquetas/censo-impreso-diseno.html`. No cambia código de producción.

## Qué pidió Ángel

Está conforme con el censo impreso. Quiere «un poquito más de diseño»: color (cabecera de otro color, logos a color cuando se suban) y una jerarquía de texto que ayude a identificar a los pacientes a la vista, sobre todo cuando comparte el PDF y lo ven en pantalla. **Condición dura:** conservar las dimensiones actuales; nada que ocupe espacio y haga caber menos pacientes. La cebra la mencionó solo como ejemplo de recurso, no como instrucción.

## 1. Estado actual, medido

Cómo se midió: se generó el PDF con la plantilla y el motor de producción (`PlantillaCenso`, `@react-pdf/renderer` 4.9.0, Inter incrustada) con los datos de `plantillas/demo.ts` triplicados (72 pacientes, camas 301–370) y las opciones del botón «Imprimir» (`OPCIONES_IMPRESO`: carta, compacta, tinta `ahorro`). Se leyó con `pdfinfo`, `pdftotext -bbox` y `pdftoppm`. **No se levantó la aplicación con la siembra demo**: la máquina tenía cuatro entornos de Supabase de otros escritores y no se quiso sumar un quinto; la medición sale de la plantilla real, no de un clic en la pantalla.

| Medida | Valor |
|---|---|
| Hoja | Carta horizontal, 792 × 612 pt |
| Márgenes | 20 pt arriba y a los lados; 27 pt abajo (el pie va dentro, a 594 pt) |
| Área útil | 752 × 565 pt |
| Letra del cuerpo | Inter 5.3 pt, interlínea 1.12 (5.94 pt por renglón); una sola para todas las columnas |
| Encabezado de columnas | 5.4 pt, peso 600. En `ahorro`: 11.0 pt de alto (reglas de 0.8 y 1 pt). En `color`: 9.5 pt |
| Relleno de celda | 0.95 pt vertical, 1.6 pt horizontal; filete de rejilla 0.35 pt |
| Alto de fila | Crece con el texto: 14.1 pt (2 renglones), 20.1 pt (3), 26.0 pt (4), 31.9 pt (5) |
| Título de grupo | 8.8 pt |
| Cabecera de la 1.ª hoja | 36 pt: título 7.4 pt, datos rotulados (rótulo 4.9 pt, valor 5.3 pt) y 3 pt de separación |
| Ancho de columnas (de fábrica, 14) | cama 26.7 · NSS 43.7 · agregado 36.5 · nombre 71.3 · edad 15.1 · género 16.9 · ingreso 20.5 · días 14.3 · diagnóstico 118.5 · médico 37.4 · estado 44.5 · laboratorios 99.8 · pendientes 121.2 · valoraciones 85.5 pt |
| **Pacientes por hoja** | **25 en la primera, 29 en la segunda** (demo; depende del texto de cada fila) |
| Con leyenda de filtros | La cabecera crece 10 pt: 24 en la primera |
| Con dos logos de 22 pt y tres renglones de título (lo que la plantilla ya permite) | La cabecera crece a unos 50 pt: 24 en la primera con solo 24 pacientes |

Hallazgos:

- El botón «Imprimir» usa la tinta `ahorro` (todo negro, sin rellenos). La plantilla ya tiene una tinta `color` (banda oscura, fila verde para alta, celda verde claro para programado, rojo de alarma) que **el botón no usa**.
- Cama, nombre, NSS y agregado pesan lo mismo: no hay jerarquía dentro de la fila.
- Grave, listo para alta y programado solo se distinguen leyendo el estado o el grupo.
- El logo, cuando exista, hoy **sí** haría crecer la cabecera.
- No hay dato de sala o cubículo: `camas.identificador` es texto libre («253: piso 2, cubículo 5, cama 3», sin validar).

## 2. Lo que comparten las tres variantes

**Rejilla intacta.** Misma hoja, márgenes, letra (5.3 pt), interlínea, rellenos, anchos (`ANCHOS` y `repartirAnchos`), grupos, pie y tabla de cirugías. Ningún elemento nuevo entra al flujo: barras y marcas van en posición absoluta.

**Cabecera nueva, mismo alto (33 pt + 3 pt).** Una fila de 33 pt fijos (`height: 33`), con `gap` de 5 pt:

1. Logo: caja de 33 × 33 pt, `objectFit: contain`, a la izquierda.
2. Identidad, 208 pt de ancho, tres renglones centrados en vertical:
   - institución · delegación: 4.7 pt, peso 600, mayúsculas, espaciado 0.25 pt, color secundario;
   - unidad: 8.2 pt, peso 600, color de cabecera; a su derecha el sello «DATOS DE PRUEBA» (4.8 pt, blanco sobre rojo);
   - servicio (600) · «Censo del 2 al 3 de diciembre de 2026»: 5.6 pt.
3. Datos rotulados (lo que queda del ancho): guardia, pacientes, ocupación, cama de otro servicio, espera, graves, ingresos, egresos, por egresar, estancia > 7 días, cirugías. Salen de aquí «Unidad», «Servicio» y «Bitácora» (ya están en la identidad) y «Generado» (ya está en el pie).
4. Debajo de los datos, **la leyenda de filtros en un renglón** (5.6 pt, peso 600, barra de 2.6 pt del color de cabecera a la izquierda, `maxLines: 1` con elipsis). Así la vista filtrada ya no cuesta 10 pt.
5. Segundo logo opcional: caja de 52 × 33 pt a la derecha; si no hay, los datos rotulados toman ese ancho.

**Jerarquía.** Número de cama y nombre en peso 600. El tamaño no cambia.

**Cuatro significados de color** (coherentes con `ChipEstado.tsx`: verde = listo para alta, azul = programado):

| Significado | Texto | Barra | Relleno tenue |
|---|---|---|---|
| Rojo: grave y alarmas | `#C00000` (ya es el actual) | `#C00000` | `#FBE4E1` |
| Verde: listo para alta (y demorado) | `#1E6B2D` | `#2E8B3D` | `#DDF0D6` |
| Azul: programado, con fecha | `#1A56A6` | `#1F6FD0` | `#DCE8F8` |
| Ámbar: no está en su cama (fuera, urgencias, cama prestada) | `#8A5200` | `#C77700` | `#FBEBCB` |

Cambio respecto a la tinta `color` de hoy: «programado» pasa de verde claro a azul (pregunta 5).

**Nada depende solo del color** (comprobado en escala de grises):

- Grave: celda de cama invertida, fondo `#C00000` y número blanco 600 (contraste 6.5:1; en gris, blanco sobre gris oscuro). Sigue el texto «GRAVE:» y el grupo «Graves».
- Listo para alta: marca ✓ a la izquierda del número de cama; estado en 600.
- Programado: marca ◆; estado y fecha en 600.
- Fuera de la unidad con cama apartada: marca ↗.
- Urgencias sin cama: el reloj de arena que ya existe.
- Cama prestada: «En <servicio>» bajo el nombre (ya existe) y su grupo.

Marcas: SVG de 4.4 × 4.4 pt, `position: absolute`, `left: 1.5` (3.4 en B), centradas en vertical dentro de la celda de cama. Se omiten si el identificador de cama pasa de 5 caracteres. Trazos (viewBox 0 0 10 10): ✓ `M1.2 5.4 4 8.2 8.9 2`, grosor 1.9; ◆ `M5 .6 9.4 5 5 9.4.6 5z` relleno; ↗ `M2 8 8 2M3.6 1.6H8.4V6.4`, grosor 1.7.

**Leyenda del pie** (5 pt, una línea, en el lugar de la actual): muestra roja «Grave» · ✓ «Listo para alta» · ◆ «Programado, con fecha» · ↗ ⧗ «No está en su cama: fuera, urgencias o cama prestada» · «Negrita ▲▼ ⚠ alarma».

**Color de cabecera** (`membrete.colorBanda`, que ya existe): en la maqueta `#1F4E3D`; derivados con `aclarar()`: claro = 0.88, raya = 0.35.

## 3. Las tres variantes

### A · Banda institucional

Carácter: la bitácora de 2023; el estado pinta la fila.

- Texto `#111`; secundarios `#4A4F57` (NSS, agregado, ingreso, vía, médico, código CIE-10, comorbilidades, siglas y detalle de valoraciones). Rejilla `#8A8E94`, 0.35 pt.
- Encabezado de columnas y rótulos de la cabecera: fondo del color de cabecera, texto `#FFFFFF` 600; divisores verticales en `aclarar(color, 0.35)`.
- Título de grupo: fondo `aclarar(color, 0.88)`, texto del color de cabecera. «Graves»: fondo `#FBE4E1`, texto `#C00000`.
- Fila de listo para alta: fondo `#DDF0D6` en toda la fila.
- Programado con fecha: celda de estado con fondo `#DCE8F8`.
- Fuera, urgencias o cama prestada: celda de cama con fondo `#FBEBCB`.
- Cada quinta fila de un grupo: filete inferior de 0.9 pt en el color de cabecera (pintado sobre el de 0.35, sin sumar alto).

Por qué ayuda: el estado se ve desde lejos. Costo: más tóner; en gris, verde y azul se parecen (deciden la marca y la negrita).

### B · Barra al margen (recomendada)

Carácter: hoja blanca; el color vive en el borde de la cama.

- Texto `#111`; secundarios `#4A4F57`. Filetes horizontales `#8A8E94` 0.35 pt; **verticales `#C5C8CD`** (más claros: la fila se lee como banda).
- Encabezado de columnas y rótulos: fondo `aclarar(color, 0.88)`, texto del color de cabecera 600, regla inferior de 1 pt del color de cabecera (ocupa el lugar de la regla actual de 1 pt).
- Título de grupo: fondo `#F3F5F4`, texto del color de cabecera; «Graves» en `#C00000`.
- **Barra de estado**: 2.6 pt de ancho, pegada al borde izquierdo de la fila, de arriba abajo, `position: absolute`:
  - grave: llena `#C00000`;
  - listo para alta: llena `#2E8B3D`;
  - programado: punteada `#1F6FD0` (tramos de 2.2 pt, huecos de 1.1 pt);
  - no está en su cama: hueca, contorno de 0.7 pt `#C77700`;
  - prioridad si coinciden: grave, alta, programado, ubicación.
- Texto del estado en color: alta `#1E6B2D` 600; programado `#1A56A6` 600.
- «En <servicio>» y reloj de arena en `#8A5200`.
- Sin filete cada cinco filas.

Por qué ayuda: el ojo baja por una sola columna y la barra lo detiene. Poca tinta; en fotocopia la barra conserva su forma (llena, punteada, hueca) y queda la marca.

### C · Tinta y forma

Carácter: pensada para la impresora de blanco y negro; casi el impreso de hoy.

- Todo el texto en `#000`, sin grises. Rejilla `#5A5A5A` 0.35 pt (la actual).
- Encabezado de columnas: sin fondo, texto del color de cabecera 600, regla superior de 0.8 pt e inferior de 1 pt en ese color (los mismos grosores de hoy).
- Rótulos de la cabecera: texto del color de cabecera con filete inferior de 0.35 pt.
- Título de grupo: sin fondo, texto del color de cabecera; «Graves» en `#C00000`.
- Sin rellenos. Marcas ✓ ◆ ↗ en negro. Cama invertida solo en graves.
- Alarmas en `#C00000` 600 con ▲▼⚠, como la tinta `color` de hoy.
- Cada quinta fila: filete inferior de 1 pt `#000`.

Por qué ayuda: se lee igual en color, en gris y en la tercera fotocopia. Es la que menos luce en pantalla.

## 4. Demostración de que la rejilla no cambia

En la maqueta (réplica del impreso en HTML, misma métrica, medida con Playwright; 40 pacientes ficticios):

| Columnas | Filtros | Actual | A | B | C |
|---|---|---|---|---|---|
| De fábrica (14) | no | 24 + 16 | 24 + 16 | 24 + 16 | 24 + 16 |
| De fábrica (14) | sí | 24 + 16 (cabecera 46.8 pt) | 24 + 16 (36.0 pt) | igual | igual |
| Menos (8) | no | 28 + 12 | 28 + 12 | 28 + 12 | 28 + 12 |
| Más (17) | no | 21 + 19 | 21 + 19 | 21 + 19 | 21 + 19 |

Suma de los altos de las 40 filas: 848.4 pt en las cuatro. Fila más baja 14.1 pt, más alta 37.8 pt, en las cuatro. Cabecera: 36.2 pt la réplica (36.0 el PDF real) contra 36.0 pt las variantes.

En el motor real: con nombre y cama en peso 600 y nombres de cuatro palabras, el PDF quedó con las mismas camas por hoja (23, 26, 17) y la última fila en la misma posición (565.7 pt) que sin negrita.

Límites de la demostración: la maqueta es HTML, no `@react-pdf`; su réplica da 24 pacientes en la primera hoja con sus propios datos, y el PDF real 25 con los de la demo. La igualdad «antes = después» se comprobó dentro de cada motor, no entre ellos. La cabecera nueva y la barra no se probaron en `@react-pdf`.

## 5. Para quien lo lleve a `@react-pdf`

- La barra y las marcas: `View`/`Svg` con `position: "absolute"` dentro de la fila (la fila necesita `position: "relative"`). No usar `borderLeftWidth`: quita ancho a la celda.
- El filete de cada quinta fila: no subir `borderBottomWidth` (suma alto); pintar un `View` absoluto de 0.9 o 1 pt al pie de la fila.
- Punteado de la barra: `Svg` con `strokeDasharray="2.2 1.1"` o tramos `View`.
- `TablaPDF` necesita: estilo por fila con hijos absolutos, color de filete vertical distinto del horizontal y fondo y color del título de grupo por variante.
- Gris secundario: solo con tinta `color`. Con `ahorro` y `monocromo` debe volver a `#000` (un gris a 5.3 pt sale tramado en láser).
- Peso 600 solo en textos cortos (cama, nombre, estado). No en diagnóstico ni pendientes.
- La prueba de `pdf.test.tsx` («48 pacientes en 2 hojas») debe seguir pasando; conviene agregar una con leyenda de filtros y logo que exija el mismo número de hojas.
- El logo: `Image` de `@react-pdf` acepta PNG y JPG, no SVG.

## 6. Logo y nombre de la unidad

**Qué existe**

- `unidades.nombre` y `servicios.nombre`: se escriben al instalar. El jefe tiene permiso de `update` sobre `unidades.nombre` (0005), pero ninguna pantalla lo ofrece. El censo ya los imprime (`nombreDeUnidad`, `censo.servicio.nombre`).
- `configuracion_servicio.membrete` (jsonb, `{}` de fábrica, con historial y permiso del jefe): nadie lo lee ni lo escribe.
- La plantilla ya acepta `MembreteCenso`: dos imágenes, tres renglones, `colorBanda`, órgano, unidad, servicio, responsable, campos y rótulos. La app solo le pasa unidad y servicio.
- Decisión del 2 dic (ronda de correcciones, 5–7) y `formatos-imprimibles.md`: cada jefatura carga su logo en Configuración; la plataforma no trae logos.
- Un ensayo de «color del membrete» en `/muestra/ajustes`, sin conectar.

**Qué falta**

- Tabla o llaves: institución, delegación, ciudad; referencia al logo; versión de impresión.
- Almacenamiento: los cuatro almacenes privados (0018) son evidencia, bitácoras, temporal y respaldos; no hay tipo de archivo «logo».
- Pantalla: Configuración no tiene nada de identidad.
- Lectura: `datosDelImpreso` no lee `membrete`.

**Propuesta: «Identidad de la unidad»** (una fila en Configuración, solo el jefe)

- Campos: institución (hasta 3 renglones), delegación u órgano, ciudad, unidad médica, servicio, responsable que firma, color de cabecera (de una lista corta de tonos oscuros probados, no libre), logo a color, logo para impresión, segundo logo opcional.
- Logo: PNG o JPG, hasta 500 KB, lado mayor de al menos 600 px. Se sube el de color; Argus genera el de tinta negra y permite sustituirlo por el oficial de una tinta.
- Dónde: en `configuracion_servicio.membrete` (ya tiene `servicio_id`, `unidad_id`, historial y permisos) los textos, el color y los ids de archivo; las imágenes en Storage por el camino de `archivos` (0018) con un tipo nuevo. Sin tabla nueva. El servicio sale de la sesión.
- Vista previa en vivo de la cabecera del censo y de un formato antes de guardar.
- Sirve al censo y a los siete formatos: una sola lectura (`leerIdentidad`) que arma `MembreteCenso` y `Membrete`.
- Con tinta `color` sale el logo de color; con `ahorro` o `monocromo`, el de impresión.

## 7. Preguntas para Ángel

1. **¿Cuál de los tres diseños?**
   a) B · Barra al margen (recomendada). b) A · Banda institucional, con rellenos. c) C · Tinta y forma, casi como hoy. d) B con la cabecera en bloque de color de A.
2. **El botón «Imprimir» hoy saca todo en negro para ahorrar tinta. Con el diseño nuevo:**
   a) Un solo PDF a color, pensado para leerse también en la impresora de blanco y negro (recomendada). b) Dos botones: «Imprimir» en negro y «Compartir PDF» a color. c) Que cada quien elija antes de imprimir (contradice el punto 18 del 2 dic: sin pantalla de configuración de impresión).
3. **¿Cómo separamos las filas para no perder el renglón?**
   a) Un filete más marcado cada cinco pacientes (recomendada). b) Un filete al cambiar de cubículo, si el número de cama lo dice (¿301–306, 307–312…?). c) Nada: basta la rejilla. d) Cebra.
4. **Logo y nombre del hospital:**
   a) Una pantalla «Identidad de la unidad» en Configuración para el censo y los formatos; subes el logo a color y Argus prepara el de tinta negra (recomendada). b) Igual, pero tú subes las dos versiones. c) Por ahora solo nombre y color; el logo después.
5. **«Programado, con fecha» se pinta verde claro en el impreso a color y azul en la pantalla:**
   a) Azul en los dos; el verde queda solo para «listo para alta» (recomendada). b) Verde claro en el papel, como la bitácora de 2023.
