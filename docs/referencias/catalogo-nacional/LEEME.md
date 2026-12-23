# Catálogo nacional de ortopedia (extracto del Cuadro Básico IMSS)

**Qué es.** `catalogo-ortopedia.csv` lista las 548 claves de trauma, ortopedia y columna vertebral del cuadro básico del IMSS, con su descripción en texto plano. Sirve de referencia para nombrar material y armar requisiciones. No es un documento oficial: ante cualquier duda, manda el PDF.

**Fuente.** IMSS, *Cuadro Básico. Categoría V. Osteosíntesis y Endoprótesis*, actualización del **30 de diciembre de 2025** (85 páginas, documento público): `cuadro-basico-osteosintesis-endoprotesis-2025-12-30.pdf`, en esta misma carpeta.

## Columnas

`clave` · `seccion` (título del índice) · `subgrupo` (encabezado intermedio que aplica) · `descripcion` (texto propio de la clave) · `descripcion_completa` (subgrupo + texto propio + notas comunes de la celda, como en un contrato) · `unidad` · `pagina` (página del PDF, no el folio impreso; folio = página − 3) · `revisar` (sí/no) · `nota`.

Cuando varias claves comparten un encabezado y solo traen la medida, la descripción se redacta con la etiqueta de la columna: «Diámetro 2.50 mm, longitud 150 mm, rosca 15 mm».

## Qué entra y qué no

- **Entra:** agujas, alambres, brocas, cable, clavos, clavos intramedulares, fijación interna y posterior de columna, materiales para columna, fijadores externos, fresas, guías de fresado, hojas para sierra, machuelos, artroscopia, cirugía de pie, placas, rondanas, sustituto de hueso, tornillos y, de «Materiales de endoprótesis», anillos acetabulares, unicompartimental de rodilla, cementos, prótesis de cadera, de rodilla, de miembro torácico, tumoral, de pie y patelofemoral.
- **No entra:** implantes y osteosíntesis maxilofacial y craneal, distractores de maxilares, bandas gástricas, mallas no ortopédicas, implantables, catéteres, marcapasos, neuroestimulación, bombas, glucómetros, cardiología, vascular, urología, oftalmología, oído y mama.
- **Excluidas aunque están en una sección ortopédica (Brocas, p. 5):** `060.139.2178` (bajo «Sistema de implantes para cirugía maxilofacial») y `060.139.2053` (broca con tope para anclaje dental).
- **Secciones no ortopédicas que caen dentro de las páginas ortopédicas** (101 claves, se dejaron fuera): osteosíntesis maxilofacial (59), implantes maxilofaciales y craneales (18), distractores (8), implantables de oftalmología (7), malla bioabsorbible (2), catéter con balón (2), banda gástrica (1), malla de incontinencia (1), neuroestimulación sacra (1). El sistema de neuroestimulación para dolor crónico (`060.345.3416`) menciona Ortopedia entre sus servicios, pero es neuroestimulación y no entra.

## Conteos por sección

| Sección | Claves |
|---|---|
| Agujas | 2 |
| Alambres | 4 |
| Brocas | 11 |
| Cable | 1 |
| Clavos | 1 |
| Clavos intramedulares | 43 |
| Fijación interna para columna vertebral | 57 |
| Fijación posterior para columna vertebral | 11 |
| Fijadores externos | 84 |
| Fresas | 4 |
| Guías de fresado | 34 |
| Hojas para sierra | 3 |
| Machuelos | 4 |
| Materiales para artroscopia | 24 |
| Materiales para cirugía de pie | 12 |
| Materiales para columna vertebral | 4 |
| Placas | 65 |
| Rondanas | 4 |
| Sustituto de hueso | 32 |
| Tornillos | 14 |
| Anillos de reforzamiento acetabular | 2 |
| Artroplastia unicompartimental de rodilla | 8 |
| Cementos | 7 |
| Prótesis de cadera cementada | 18 |
| Prótesis de cadera no cementada | 13 |
| Prótesis de cadera para hemiartroplastia | 3 |
| Prótesis de cadera para revisión | 11 |
| Prótesis de revisión de rodilla | 14 |
| Prótesis de rodilla de cromo-cobalto | 7 |
| Prótesis para miembro torácico | 12 |
| Prótesis total de rodilla con estabilizador posterior | 3 |
| Prótesis total de rodilla sin estabilizador (primaria) | 4 |
| Prótesis tumoral | 23 |
| Sistema de prótesis de pie | 3 |
| Sistema de prótesis de rodilla (patelofemoral) | 6 |
| **Total** | **548** |

## Cómo se verificó

1. Las 548 claves existen en el texto del PDF y ninguna se repite.
2. Un conteo independiente por sección (texto de `pdftotext` cortado por títulos y contado con expresión regular) coincide con el del extractor en todas las secciones: 649 claves en las páginas 4–35 y 72–85, de las que 548 entran y 101 no.
3. Se comparó a ojo contra el PDF una muestra de 385 claves en 28 páginas, que cubre 32 de las 35 secciones y todas las tablas de medidas. Hojas para sierra, Tornillos y Rodilla total sin estabilizador solo se revisaron contra el texto extraído, sin abrir la página. Los errores que aparecieron (celdas partidas entre páginas, encabezados mezclados con la descripción, claves desalineadas) se corrigieron en el extractor o con una excepción documentada.

## Limitaciones conocidas

- **Alcance de los encabezados.** El PDF no marca hasta dónde llega cada encabezado («Abordaje posterior», «Para mano y antebrazo», «Componentes femorales»…). El `subgrupo` toma el encabezado de la propia celda, y solo se hereda a las celdas siguientes donde la revisión de la página lo justificó. Es una interpretación y conviene revisarla antes de usar `descripcion_completa` en un contrato.
- **Unidad.** 29 claves no traen unidad en el PDF (p. ej. fijadores de muñeca y pelvis, la unicompartimental de rodilla y algunos ganchos). Se dejaron vacías, con nota.
- **Erratas del original que se conservaron tal cual:** «4 5 mm» (`060.139.1998`), «46.0.0 mm» y similares en prótesis de cadera, «10.0 m.m» (se escribió mm, con nota), «150 m»/«220 m» en tornillos de fijador.
- **Claves con prefijo 537** (árbol flexible y tres instrumentos de artroscopia): están en el cuadro y se incluyeron, con nota.
- **Filas sin clave** (p. ej. «Placa de bajo contacto… material: acero», p. 31, y «Barra de fibra de carbono…», p. 14) no son claves y no aparecen como filas propias.

## Nombres cortos (propuesta)

`nombres-cortos.csv` da a cada una de las 548 claves un nombre como lo diría un traumatólogo al pedir material (p. ej. «Placa DCP 3.5», «Tornillo de esponjosa 6.5 rosca 32 mm», «Clavo cefalomedular de cadera (PFN)»), para buscar y armar requisiciones sin leer la descripción completa. Columnas: `clave` · `nombre_corto` (máximo 45 caracteres, sin repetirse entre claves) · `otros_nombres` (sinónimos de búsqueda separados por `|`) · `region` · `tipo` · `tornilleria` (2.0, 2.7, 3.5, 4.5, canulados o bloqueo, solo en tornillos de uso general) · `seguro` (sí/revisar) · `nota`. Los epónimos y siglas (DCP, LCP, DHS, DCS, PFN, Kirschner, Steinmann, Schanz, Austin Moore) solo se usaron donde la descripción oficial corresponde sin ambigüedad; en lo demás el nombre es descriptivo y respeta la descripción oficial. **Es una propuesta para revisión del jefe de servicio**: no sustituye a la descripción oficial, y las claves marcadas «revisar» (incluidas las 14 dudosas de la tabla de abajo) deben confirmarse antes de usar el nombre en la aplicación.

## Claves marcadas para revisar (14)

| Clave | Motivo |
|---|---|
| 060.139.2145, 060.139.2152, 060.139.2160 | Brocas que siguen al sistema de implantes maxilofaciales, con el mismo rango de diámetros: probablemente no son de ortopedia. |
| 060.599.0019 | Machuelo «con cierre dental»: podría ser del sistema maxilofacial o dental. |
| 060.463.1721, 060.463.1713 | En el PDF las claves no están a la altura de sus medidas; se asignaron en orden. |
| 060.615.0035, 0043, 0076, 0092 | Mangueras: claves desfasadas un renglón respecto a las longitudes; se asignaron en orden (2, 3, 4 y 5 m). |
| 060.425.1629, 060.425.1637 | El PDF dice «150 m» y «220 m»; casi seguro son milímetros. |
| 060.859.0030 | Tapón que comparte celda con el encabezado «Barra de fibra de carbono…», que no tiene clave propia. |
| 060.748.8764 | «27 mm x 77 mm»; por la serie probablemente es 27 x 47 mm. |

## Sistemas sugeridos (PROPUESTA para revisión del jefe de servicio)

`sistemas-sugeridos.csv` propone 141 sistemas de osteosíntesis y endoprótesis armados solo con claves de este catálogo, una fila por pieza: `sistema` (nombre corto) · `region` · `para` (indicaciones típicas) · `tipo_renglon` (`pieza` o `juego`) · `clave` · `juego` · `nombre_pieza` · `medida` (solo si define la pieza: «2.0 mm») · `opcional` (sí: queda a un toque; no: viene puesta) · `seguro` (sí / revisar) · `nota`. Como pide §16–§18 de la especificación, un sistema no lleva cantidades, proveedor ni instrumental: brocas, machuelos, fresas, guías, hojas de sierra, llaves y agujas guía no entran (67 claves). `juegos-completos.csv` (`juego` · `clave` · `nombre_pieza`) define los 12 juegos de tornillería que citan los sistemas («Tornillería 3.5 completa» = cortical 3.5 + esponjosa 4.0, «Tornillería 4.5 completa» = cortical 4.5 + esponjosa 6.5, canulados 3.5/4.5/7.0, bloqueo 5.0, radio distal, fijador axial…). **Es una propuesta, no una decisión:** la armó el equipo con criterio de traumatología y la debe revisar el jefe de servicio antes de cargarla; los renglones marcados «revisar» son interpretaciones de la descripción oficial (familias de piezas inferidas, tornillo que la placa no dice, compatibilidades) y la `nota` dice por qué. Quedan fuera tres claves no instrumentales: `060.725.8316` y `060.725.8506` (placas DCP «de 2.0 a 3.0 mm de espesor» que no dicen para qué tornillo) y `060.912.0019` (tuerca para cortical 4.5, complemento ocasional).

## Operaciones CIE-9 por sistema (propuesta, ya sembrada)

`sistemas-cie9.csv` propone, para cada uno de los 141 sistemas de `sistemas-sugeridos.csv`, los prefijos de procedimientos CIE-9-MC (volumen 3) con que Quirófano puede sugerir el sistema según la operación programada. Columnas: `sistema` (el nombre exacto de `sistemas-sugeridos.csv`) · `cie9_prefijos` (de 1 a 20, separados por `|`, con la forma `NN.N` o `NN.NN`: «79.35» cubre solo esa subcategoría y «79.3» todas las 79.3x) · `nota` (qué procedimiento cubre) · `revisar` (sí/no).

Criterio: la clasificación estándar de ortopedia y trauma, prefiriendo un prefijo amplio correcto a uno fino dudoso. Reducción abierta con fijación interna por hueso (79.3x: 79.31 húmero, 79.32 radio y cúbito, 79.33 carpo y metacarpo, 79.34 falanges de la mano, 79.35 fémur, 79.36 tibia y peroné, 79.37 tarso y metatarso, 79.39 otro hueso: clavícula, escápula, pelvis, rótula), reducción cerrada con fijación interna (79.1x), fijación interna sin reducción (78.5x), fijador externo (78.1x) con reducción cerrada (79.0x), alargamiento (78.3x), injerto óseo (78.0x), osteotomías (77.2x y 77.3x), hallux valgus (77.5x), artrodesis de pie (81.1x) y de otras articulaciones (81.2x), columna (81.0x por nivel y vía, 81.6x número de vértebras, 84.51 dispositivo intersomático, 84.80 interespinoso, 84.82 dinámico pedicular, 03.53 fractura vertebral, 80.51 discectomía), reemplazos de miembro inferior (81.5x; revisiones 00.70–00.73 y 00.80–00.84; espaciador 84.56), de miembro superior (81.8x; 81.71 metacarpofalángica), artroscopia (80.2x) y reparación de ligamentos y manguito (81.4x, 81.82, 83.63).

**20 sistemas quedan con `revisar=sí`**: corpectomías y odontoides (cómo se codifica la corpectomía varía), periprotésica de fémur, minifragmentos 2.7 e iliosacro (varios huesos posibles), fijadores articulado y axial dinámico, grapas de pie, barra flexible lumbar, cementación al vacío, patelofemoral y cabeza radial (sin código propio en CIE-9-MC), tumorales, reinserción ligamentaria, cemento y sustitutos óseos (usos muy variados).

Se siembra con la migración `1274_material_sistemas_cie9.sql`, generada por `scripts/material/generar-cie9.mjs` (`--verificar` comprueba que coincide con el CSV): en los sistemas sugeridos de cada servicio, **solo donde los prefijos están vacíos** (lo que la jefatura ya puso no se pisa), y cada servicio nuevo nace con ellos. La jefatura los corrige en el editor del sistema («Más» → prefijos CIE-9). Una revisión del CSV va en una migración nueva con el mismo guion. Su prueba (`scripts/material/generar-cie9.test.mjs`) valida la forma, que estén los 141 nombres y que la migración coincida.
