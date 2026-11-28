# Reporte — f0-pdf-plantillas: censo impreso con la nueva dirección

Rama `f0-pdf-plantillas` (fusionada con `foundation` en `c3cd83a`, que ya trae NSS/agregado de 10 u 11 dígitos, `censo-datos.ts` y la especificación "Dirección del censo impreso").

## Por qué la bitácora de Excel se lee mejor (verificado, no supuesto)

Inspeccioné la hoja "Bitacora" del archivo de referencia con openpyxl y la convertí a PDF con LibreOffice, solo para estudiar la forma. Ningún dato suyo entra al repo; la imagen comparativa la muestra pixelada y con logos y gráficos tapados.

| Hipótesis | Resultado |
|---|---|
| Rejilla completa que encierra cada celda | **Cierta.** 634 de ~1 000 celdas con texto tienen los cuatro bordes `thin`; el resto, al menos el derecho y el inferior. La nuestra solo tenía reglas horizontales. |
| Una sola familia y casi un solo tamaño y peso | **Cierta.** ~80 % de las celdas en Calibri 9 regular (y Arial 8). Hay negritas solo en encabezados y en 9 valores de alarma en rojo. La nuestra mezclaba pesos, pastillas, glifos por estado, flechas y textos secundarios un punto más chicos. |
| Una idea por celda | **Cierta.** NSS, agregado, edad, ingreso y días de estancia van cada uno en su columna, y no hay subrenglones dentro de la celda. La nuestra combinaba edad y género, ingreso y días, y nombre con marcas. |
| Letra proporcionalmente mayor | **Cierta.** La hoja está ajustada al ancho de la página (escala efectiva ≈ 0.64), así que la letra queda en ≈ 5.8 pt efectivos, contra los 5.0 pt nuestros. |
| Columnas angostas bien alineadas | **Cierta, y hay algo más.** Casi todas las celdas están centradas horizontal **y verticalmente** (966 de ~1 000). El contenido corto queda a media altura de la fila, y la fila se lee como una unidad aunque una celda vecina tenga tres renglones. La nuestra alineaba todo arriba. |
| Color | Solo tres rellenos, todos con significado: banda oscura del encabezado, verde intenso para la fila "para alta" y verde claro para la celda de pendiente con fecha. |

## Qué cambió en el censo (`src/lib/pdf/plantillas/censo.tsx`)

- **Rejilla:** rejilla fina (0.35 pt) en cada celda (opción `rejilla` nueva en `TablaPDF`). Contenido centrado verticalmente, y también horizontalmente en las columnas cortas. El texto largo (diagnóstico, pendientes, laboratorios, valoraciones) sigue alineado a la izquierda, para leerlo mejor.
- **Letra:** una sola letra, Inter, en **5.3 pt** y peso regular para todo el cuerpo de la tabla. La negrita se reserva para los encabezados y las alarmas. Quité las pastillas, los glifos por estado y los textos secundarios.
- **Columnas:** un dato por columna, en el orden de §11: #, cama, NSS, agregado, nombre, edad, género, ingreso, **días** (columna propia), diagnóstico, médico, estado, laboratorios, pendientes, valoraciones. No hay columna "Plan del médico de base" ni tabla de otra sede.
- **Encabezado de columnas:** banda oscura con texto claro; el color sale del membrete (`colorBanda`).
- **Color solo con significado, explicado en una leyenda al pie de cada hoja:**
  - fila verde = listo para alta (incluye la variante demorada);
  - celda de estado en verde claro = programado, con fecha;
  - rojo en negrita = alarma: laboratorio fuera de corte (con ▲/▼), estancia > 7 días, alergia o anticoagulante (con ⚠), grave, NO APTO, complicación, sangrado > 100 ml (con ▲).
  - No hay ningún tinte lila ni decorativo.
- **Grupos por ubicación dentro de la misma tabla:** Graves, En piso, A cargo en cama de otro servicio (con el nombre del servicio en la celda del nombre) y En espera de cama (urgencias, con el icono de reloj de arena). El título de cada grupo viaja pegado a su primera fila, para que no quede huérfano al pie de una hoja.
- **Cirugías del día previo:** van al final con el mismo lenguaje visual. Columnas: planeada, realizada ("La planeada" o la cirugía distinta en negrita), cirujano, sangrado, complicaciones, material y salida. Con 12 cirugías o menos el bloque no se parte entre hojas.
- **Tinta:** `"color"` es la de fábrica; `"monocromo"` queda como opción. En monocromo, los rellenos pasan a grises y el rojo a negro; las negritas y las flechas siguen marcando las alarmas.
- **Lo que se mantiene:** carta horizontal, densidad compacta de fábrica ("cómoda" como opción), NSS y agregado en columnas separadas, y sin QR ni código de barras.

## Membrete editable (`src/lib/pdf/membrete-censo.ts`)

Tipo `MembreteCenso`; todos los campos son opcionales:

- **Imágenes:** `imagenIzquierda` e `imagenDerecha` (`{ src, alto?, anchoMaximo? }`), como data URI o URL. El alto es fijo (22 pt por omisión).
- **Títulos:** `titulos`, hasta 3 líneas centradas (institución / delegación u órgano / unidad).
- **Color:** `colorBanda`, que se usa en las etiquetas y en el encabezado de columnas.
- **Datos:** `organo`, `unidad`, `servicio`, `responsable`.
- **Campos visibles:** `campos` decide cuáles salen y en qué orden: órgano, unidad, servicio, fecha de la bitácora, directivo, camas ocupadas, en cama de otro servicio, ingresos, egresos, por egresar, estancia > 7 días, cirugías.
- **Rótulos:** `etiquetas` permite cambiar el rótulo de cada campo.

Los datos rotulados van en una sola fila, con las etiquetas en la banda oscura. El bloque mide ~40 pt, unas 3 filas de pacientes, y sale solo en la primera hoja. Las demás hojas repiten el encabezado de columnas, y el pie lleva la bitácora y la página.

`MEMBRETE_CENSO_FABRICA` es neutro: sin imágenes ni nombres institucionales. La demostración usa dos logos genéricos generados y leyendas ficticias.

## Ocupación con la regla nueva

`ContadoresCenso.enCamaAjena` cuenta a los pacientes a cargo que están en cama de otro servicio. Igual que `app.ocupacion_servicio` (migración 0016), no suman a la ocupación:

- **Ocupación** = (hospitalizados − enCamaAjena) ÷ camas.
- **Ejemplo de demostración:** "22 de 30 (73 %)" y "En cama de otro servicio: 2".

`tinta` se movió a `OpcionesCenso`. `DatosCenso.membrete` ahora es `MembreteCenso`.

## Pacientes por hoja (carta horizontal, compacta, letra de 5.3 pt)

| Prueba | Resultado |
|---|---|
| 24 de demostración (textos largos a propósito) | Los 24 en la 1.ª hoja, con membrete; las 4 cirugías en la 2.ª |
| 48 pacientes + 4 cirugías | 2 hojas |
| 96 pacientes | Hojas intermedias con 29–30 |
| Monocromo | Igual que a color |

El tamaño subió de 5.0 a 5.3 pt. La rejilla y el contenido centrado hacen que esa letra se lea mejor que la de 5.0 pt sin rejilla.

## Comprobación en grises

`censo-grises.png` y `censo-grises-recorte.png` (a 300 dpi): la fila de listo para alta queda en gris medio, la celda de programado en gris claro, y las alarmas se distinguen por la negrita y las flechas. `censo-monocromo-1bit.png` es la opción monocromo con un umbral del 50 %.

## Capturas

En `docs/capturas/f0-pdf-plantillas/`:

- `censo.pdf` (a color, de fábrica) y su PNG por página;
- `censo-monocromo`, `censo-comoda`, `censo-columnas-opcionales`, `censo-48-pacientes`;
- `censo-recorte-200dpi.png`;
- `comparativa.png`: la referencia pixelada (texto ilegible, logos y gráfico tapados) junto a nuestro censo, al mismo tamaño;
- hoja de cirugía (monocromo y a color) y prueba técnica.

## Verificaciones

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores |
| `npm run tipos` | `next typegen` + `tsc` sin errores |
| `npm run pruebas` | 20 archivos, 230 pruebas en verde |
| `npm run build` | Compila; rutas `/api/pdf/demo/{censo,hoja-cirugia,prueba-motor}` dinámicas |
| `npm run verificar` | Migraciones en orden; frontera sin hosts ni dominios institucionales; sin secretos |
| App con `next start -p 3220` | Todas las rutas responden 200 `application/pdf` |

Detalle de la comprobación con la app:

- `pdftotext` de la hoja 1 muestra los 24 pacientes y los grupos "Graves · 2 / En piso · 18 / A cargo, en cama de otro servicio · 2 / En espera de cama (urgencias) · 2", sin guiones falsos al final de renglón.
- Las fuentes van incrustadas.
- El servidor quedó apagado.

## Decisiones que tomé por mi cuenta

- **Alineación del texto largo:** centro vertical en todo, pero el texto largo alineado a la izquierda (la referencia lo centra), porque se lee mejor en párrafos de varias líneas.
- **Alergia y anticoagulante:** en rojo y negrita dentro de la celda del nombre, sin columna propia. La especificación pide un "ícono rojo siempre visible".
- **"Listo para alta, demorado":** lleva la misma fila verde, porque también es "listo para alta".
- **Fila "para alta" a color:** verde medio (#B5E0A3), no el verde intenso del Excel, por sobriedad y para que en grises no tape el texto.
- **Cirugías del demo en una 2.ª hoja:** en la 1.ª caben los 24 pacientes y el bloque de cirugías no se parte (si son 12 o menos). No reduje más la letra para meterlas en una sola hoja.
- **Hoja de programación quirúrgica:** conserva el monocromo de fábrica de la ronda anterior. La nueva instrucción de color se refería al censo; a color queda disponible con `?tinta=color`.
- **Push no hecho:** el clasificador de permisos de esta sesión rechazó `git push origin f0-pdf-plantillas`. Los commits están solo en la rama local; hace falta que alguien con permiso empuje la rama.

## Lo no probado

- Impresión física (a color y en blanco y negro) y lectura en fotocopia real.
- Logos reales a color en impresora monocromática.
- Membrete con imágenes por URL remota; solo se probó con data URI.
- Densidad "cómoda" con el membrete nuevo: solo se revisó que renderiza (3 hojas con el demo).
