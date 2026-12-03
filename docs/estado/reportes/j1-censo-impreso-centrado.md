# j1 · Censo impreso corrido a la izquierda: causa, papel, márgenes mínimos y cabecera completa

Rama `j1-censo-impreso-centrado` desde `origin/foundation` (`ec2ffb4`). Defecto reportado por el jefe
con foto de la hoja: al imprimir el censo desde el modal (Brave en Windows, HP Smart Tank 750, hoja
carta horizontal) se pierde el borde izquierdo (logo, columna «Cama», el inicio de «Nombre») y queda
una franja vacía a la derecha. Después, en su hoja: el sello «DATOS DE PRUEBA» tapaba el final del
nombre de la unidad y la celda «Guardia de hoy» se cortaba a media lista. Solo datos ficticios.

## Causa (demostrada)

**El diálogo del navegador estaba en A4 y la bandeja tenía carta.** La app no tenía nada mal en el
PDF; el navegador lo compuso para A4 y la impresora lo puso sobre carta. Ángel lo confirmó en papel:
con «Tamaño del papel: Carta» la hoja sale completa y centrada.

Hipótesis revisadas una por una:

| Hipótesis | Evidencia | Resultado |
|---|---|---|
| Se imprime la página HTML y no el PDF | `ModalImprimir.tsx` llama `marco.contentWindow.print()` sobre el `<iframe src="blob:…">` del visor; la E2E nueva sustituye `window.print` y el `print` del marco y comprueba que se llama **solo el del marco** (el documento PDF). La vista previa del diálogo decía «3 hojas», las del PDF. | Descartada |
| Caja de página o giro | `pdfinfo -box`: MediaBox = CropBox = TrimBox = `0 0 792 612`, `rot 0`; sin `/Rotate` (pypdf). Horizontal de verdad. | Descartada |
| Contenido descentrado en el PDF | Tinta rasterizada (pdftoppm): 20 pt a izquierda y derecha, 20 arriba, 13 abajo. Simétrico. | Descartada |
| Área no imprimible (márgenes de 20 pt) | La HP no imprime 3.3 mm (9.4 pt) por borde: 20 pt sobran, y un recorte así sería simétrico, no un corrimiento con franja del otro lado. | Descartada |
| **Papel del diálogo ≠ papel de la bandeja** | Foto del diálogo: «Tamaño del papel: A4, Escala: Predeterminado». Código de Chromium (abajo) + simulación medida: se pierden **39 pt (13.8 mm)** a la izquierda y quedan **70 pt** vacíos a la derecha, justo lo de la foto. | **Confirmada** |

Por qué pasa, en el código de Chromium (`pdf/pdfium/pdfium_print.cc`, `pdf/pdf_transform.cc`,
`chrome/browser/resources/print_preview/data/model.ts`):

- La página que Chromium manda a la impresora mide **lo que diga el diálogo** (girada a la
  orientación del PDF). El tamaño del papel **no se toma del PDF**: viene de la impresora, del último
  elegido en ese navegador (ajuste «pegajoso» `mediaSize`) o de una política. Por eso Brave abrió en A4.
- Escala **«Predeterminado»** (la de fábrica para PDF, `scalingTypePdf = DEFAULT`): tamaño real,
  **alineado a la esquina superior izquierda** («Align the intended clip region to left-top corner»).
  **«Ajustar al área de impresión»**: escalado y **centrado** en el área imprimible.
- La impresora recibe una página A4 (297 mm de largo) y la pone sobre carta (279 mm): pierde 18 mm en
  un extremo. En horizontal, el controlador gira 90° y ese extremo es el **borde izquierdo** de la hoja.

### Cada combinación del diálogo (lo que decirle al jefe)

Simulación con las reglas de arriba, sobre carta en la bandeja y la HP (3.3 mm sin imprimir por
borde); medido sobre el PDF real rasterizado (`docs/capturas/j1-censo-impreso-centrado/combinacion-*`).
Censo Barra, Compacto, **con el arreglo** (márgenes de 14 pt):

| Diálogo: papel · escala | Tamaño | Tinta a izq · der · arriba · abajo (pt) | Se pierde |
|---|---|---|---|
| **Carta · Predeterminado** ← lo que hay que elegir | 100 % | **14 · 14 · 14 · 14** | nada |
| Carta · Ajustar al área de impresión | 96.9 % | 25.7 · 25.7 · 22.9 · 22.9 | nada (3 % más chico, más blanco) |
| A4 · Predeterminado (la foto) | 100 % | −35.9 · 63.9 · 14 · 14 | **45 pt a la izquierda** (logo, Cama, inicio de Nombre) y 3 pt abajo |
| A4 · Ajustar al área de impresión | 94.2 % | 11.2 · 61.1 · 22.5 · 39.3 | nada, pero 6 % más chico y corrido a la izquierda |

Con el código anterior (20 pt): Carta·Predeterminado 20 · 20 · 20 · 13; A4·Predeterminado pierde
39 pt a la izquierda y deja 70 a la derecha (`antes-*-dialogo-a4.png`, igual a la foto, con el sello
encima de «Obregón» y la guardia cortada en «…(R4), Beto»).

**Qué elegir en el diálogo: Tamaño del papel = Carta (o el papel elegido en el modal), Escala =
Predeterminado.** Chromium lo recuerda en ese navegador: basta hacerlo una vez.

**Formatos (carta vertical):** no comparten el defecto. Con A4·Predeterminado el sobrante de A4 cae
abajo (fuera del contenido) y a la derecha se pierden 17 pt de los 36 de margen: la tinta queda
igual (`antes-formato-referencia-dialogo-a4.png` = `despues-…-dialogo-carta.png`, mismos bytes).

## Lo que el PDF o la página pueden forzar (comprobado: nada útil)

- **`/ViewerPreferences`**: pdfium solo expone `PrintScaling`, `NumCopies`, `PrintPageRange` y
  `Duplex` (`public/fpdfview.h`, `FPDF_VIEWERREF_*`). **`/PickTrayByPDFSize` no lo lee nadie**: en el
  binario de Chromium 1243 del contenedor la cadena solo aparece como nombre de nodo XFA
  (`CXFA_PickTrayByPDFSize`). `/PrintScaling /None` solo deja la escala en «Predeterminado», que ya es
  la de fábrica; en Acrobat, además, quitaría «reducir páginas grandes», que es lo que salva a quien
  imprime carta en A4. **No se añadió ninguna.**
- **`@page { size: letter landscape }`**: solo aplica a documentos HTML; aquí se imprime el PDF. Y aun
  en HTML, Chromium no cambia el papel del diálogo por eso (`model.ts`: `allPagesHaveCustomSize` solo
  oculta el papel para «Guardar como PDF»). **No aplica.**
- Conclusión: el papel del diálogo lo elige quien imprime. La app (1) genera el PDF **en el papel
  real de la impresora** y (2) **avisa** qué dejar en el diálogo.

## Arreglo

1. **Papel como opción** (Carta de fábrica · A4 · Oficio): en el modal y en Configuración › Servicio ›
   «Censo impreso» (la jefatura). El PDF se genera **a ese tamaño exacto** (A4 841.89 × 595.28 pt,
   oficio 1008 × 612), horizontal sin giro. Si la impresora del servicio tiene A4, se imprime A4 sin
   recorte. Se recuerda por persona como estilo, color y tamaño (0360). Migración
   **`0430_papel_del_censo_impreso.sql`**: `papel` es una cuarta llave **opcional** de lista cerrada
   en lo guardado; sin ella vale carta (lo guardado antes y lo de fábrica no cambian; la app no guarda
   `papel` cuando es carta). Prueba SQL `430_…` con dos unidades.
2. **Aviso antes de imprimir** (`_piso/AvisoPapel.tsx`), en el modal del censo y en el de los
   formatos, solo cuando hay riesgo (escritorio con visor de PDF, que abre el diálogo): «**Papel:
   Carta horizontal** (21.6 × 27.9 cm) · En el diálogo, «Más ajustes»: **Tamaño del papel: Carta** y
   **Escala: Predeterminado** (no «Ajustar»). Con otro papel, la hoja sale corrida y cortada.» Con
   «Entendido, no volver a mostrar» no vuelve **en ese navegador** mientras el papel sea el mismo; si
   se elige otro papel, vuelve con ese papel. Decisión: se guarda por navegador (localStorage), no por
   persona en la base, porque el diálogo también recuerda su papel por navegador: si una persona ya
   lo dejó en Carta en esa computadora, otra que imprima ahí tampoco necesita el aviso.
3. **Márgenes mínimos seguros, simétricos** (`MARGENES_CENSO` en `censo.tsx`): **14 pt (4.9 mm) en los
   cuatro lados** (la tinta del pie también a 14 pt del borde). Fuentes: HP Smart Tank 750, 3.3 mm
   (9.4 pt) por borde (hojas de especificación de HP); láser de oficina ≈ 4.2 mm (12 pt; foros de
   soporte de HP, PCL6); Epson EcoTank 3 mm. 14 pt = el peor de ellos más ≈ 0.7 mm de tolerancia de
   arrastre. Antes: 20 pt a los lados y arriba, 13 de tinta abajo. Lo ganado (**+12 pt de ancho, +5
   de alto**) va todo a la tabla (anchos proporcionales de siempre; nada de aire). Solo los estilos
   nuevos; el impreso anterior de las demostraciones no cambia. `DocumentoPDF` acepta `margenes`
   explícitos (solo el censo los pasa).
4. **Cabecera completa** (`identidadQueCabe` en `censo.tsx`, `ajustar-texto.ts`): institución (hasta 3
   renglones), unidad (hasta 2) y servicio se parten en renglones y reducen la letra antes de cortarse,
   dentro de los mismos 33 pt (medido con las métricas de Inter SemiBold incrustadas). **El sello «DATOS
   DE PRUEBA» va a la derecha del renglón del servicio**, con su ancho descontado: nunca encima del
   nombre. Probado con la foto («Hospital General Regional No. 1 Cd. Obregón») y con lo más largo que
   admite «Identidad» (3 × 90 de institución, 120 de unidad, dos logos), en los tres tamaños.
5. **«Guardia de hoy»**: si la lista no cabe, termina en «**y N más**» (primero la lista de faltantes
   pasa a cuenta, «falta: 2»); con un solo nombre que no cabe, parte renglón; si ni eso, «Guardia B ·
   5 residentes». Nunca a media palabra ni a media lista.
6. **Los siete formatos**: la misma cabecera completa (`identidadDeFormato` en `formatos/piezas.tsx`):
   institución y unidad nunca se cortan y el bloque no pasa del alto del logo (en la media hoja, del
   de siempre). **Arregla además un defecto previo**: hemoderivados (tres tantos) pasaba a **dos
   hojas** con una identidad real de dos renglones de institución; ahora cabe en una. Con lo más largo
   permitido (3 × 90 + 120) hemoderivados sigue en dos hojas, como antes, pero ya con todo el texto.
   Sus márgenes (36 pt) no se tocan: son los de la maqueta de la hoja oficial y sobran para cualquier
   impresora.

## Pacientes por hoja (72 pacientes de la prueba, Barra, carta; antes = `ec2ffb4`)

Una cifra por hoja (`pdftotext -bbox`, una palabra de cama por fila); «0» = hoja solo de cirugías.

| Columnas · tamaño | Antes (20 pt) | Después (14 pt) |
|---|---|---|
| De fábrica · Compacto | 22 · 30 · 20 | 22 · 30 · 20 |
| De fábrica · Normal | 13 · 21 · 21 · 17 · 0 | 13 · 21 · 21 · 17 · 0 |
| De fábrica · Grande | 5 · 11 · 13 · 12 · 13 · 12 · 6 | **6 · 13** · 13 · **13** · 13 · 12 · 2 |
| Menos · Compacto | 28 · 32 · 12 | 28 · **33** · 11 |
| Menos · Normal | 20 · 26 · 23 · 3 | **21 · 28** · 23 · 0 |
| Menos · Grande | 13 · 19 · 20 · 16 · 4 | **14 · 21 · 21** · 16 · 0 |
| Más · Compacto | 20 · 28 · 24 · 0 (4 hojas) | **21 · 29** · 22 (**3 hojas**) |
| Más · Normal | 9 · 16 · 15 · 16 · 15 · 1 (6) | 9 · **17 · 17** · 16 · 13 (**5**) |
| Más · Grande | 12 hojas | **11 hojas** |

Nunca se pierde un paciente en ninguna hoja; la prueba de «Compacto» (los tres estilos, color y gris,
con identidad y logos) sigue pasando. En A4 (De fábrica · Compacto): 23 · 30 · 19; en oficio:
30 · 36 · 6. Demo de 24 pacientes: las mismas hojas en todo salvo «Más · Grande», 5 → 4.

## Pruebas nuevas (fallan con el código anterior, pasan con el arreglo)

- `src/lib/pdf/plantillas/censo-papel.test.tsx`: cajas exactas de carta, A4 y oficio sin giro; tinta a
  14 pt en los cuatro lados y centrada ±1 pt (tres estilos × tres papeles × dos tamaños); la unidad de
  la foto y la más larga completas y **ninguna palabra del sello encima** de otra (cajas de
  `pdftotext -bbox`); la guardia termina en «y N más»; `ajustarTexto` y `guardiaQueCabe`; los siete
  formatos con la identidad más larga (completa) y con una real (una hoja). Con el código anterior
  fallan 4 de 7 («DATOS» encima de «Obregón», tinta a 20 pt, guardia «…(R4), Beto», unidad cortada).
- `e2e/censo-impreso-papel.spec.ts` (Chromium completo, con visor): «Imprimir» llama el `print` del
  **marco del PDF**, no el de la página; el PDF es 792 × 612 sin giro; el aviso dice «Papel: Carta
  horizontal», «Tamaño del papel: Carta», «Escala: Predeterminado»; «Entendido» lo cierra y no vuelve
  tras recargar; A4 → PDF 841.89 × 595.28 y el aviso vuelve para A4, y se guarda a su nombre; oficio
  1008 × 612. Segunda prueba: el papel de la jefatura (0430) abre el modal y el GET también lo usa.
- `supabase/tests/430_papel_del_censo_impreso.sql`: forma, el jefe fija A4, el residente recuerda
  oficio, valores inventados se rechazan; la unidad vecina no ve ni toca nada.
- `opciones-impreso.test.ts`: papel de fábrica, normalización, lo guardado sin papel vale carta.

## Qué sigue dependiendo del diálogo del navegador

**El tamaño del papel.** Ni el PDF ni la página pueden fijarlo en Chrome/Edge/Brave (arriba). Si el
diálogo dice un papel distinto del que hay en la bandeja, la hoja sale corrida: por eso el aviso y la
opción de papel. La escala conviene en «Predeterminado» (tamaño real, márgenes de 14 pt); «Ajustar»
también sale completo con el papel correcto, solo 3 % más chico.

## Para la fusión con el otro escritor de `censo.tsx`

Toqué en `src/lib/pdf/plantillas/censo.tsx`: imports (`ajustar-texto`, `MEDIDAS_HOJA`), la constante
nueva `MARGENES_CENSO` (antes de `medidasDeLetra`), en `PlantillaCenso` las dos líneas de
`anchoTabla`/`margenes` y la prop `margenes` de `DocumentoPDF`, y en `BloqueCabecera` el bloque de
identidad (institución, unidad, servicio y sello), el ancho de la celda de guardia y su valor;
constantes `ANCHO_IDENTIDAD`, `ESPACIADO_INSTITUCION`, `TAMANO_SELLO` y la función `identidadQueCabe`
tras `ALTO_CABECERA_CENSO`. **No toqué** el chip «PRIORITARIO» ni los textos de pendientes.

## Segunda tanda: migración 0430 y «Filas» (decisión del 3 dic, punto 3)

- **Renumerada 0410 → `0430_papel_del_censo_impreso.sql`** (y su prueba, `430_…`, con los ids de
  prueba `…0430…`): el rango 0410–0419 es de `k1-espera-cama`.
- **Defecto:** «Mi vista» ordenada por cama no salía en el orden de la pantalla. El orden sí viajaba
  (`vista.ordenFilas`) y el servidor lo aplicaba con `aplicarPresentacion`, pero `PlantillaCenso`
  siempre repartía en grupos fijos y reordenaba «en espera» por horas.
- **Control nuevo en el modal, separado de «Columnas»: «Filas: Como en pantalla | Por grupos».**
  - *Como en pantalla:* una sola lista con las filas en el orden exacto de la tabla de escritorio,
    numerada 1..N de corrido (columna «#»), sin el reordenamiento por espera; un solo renglón de
    título con el criterio: «Por cama · 32», «Por días (descendente) · 32», «Como en pantalla · 32»
    (Mi vista sin orden) o «Por estado · 32» (la oficial: su tabla abre por estado). Los graves
    conservan su marca de fila (cama invertida, barra roja, «GRAVE: …») y el contador de la cabecera.
    Con el filtro rápido «En espera de cama», el servidor ordena como la pantalla (más tiempo
    esperando primero, después la columna): `enOrdenDePantalla` en `censo-impreso.ts`.
  - *Por grupos:* como antes, byte por byte.
  - *Valor inicial:* «Mi vista» abre en «Como en pantalla»; la oficial, en «Por grupos». Se recuerda
    la última elección **de cada persona en cada pestaña**. «Como la jefatura» también la olvida. La
    jefatura no la fija.
- **Dónde se guarda:** en `vistas_de_censo.impreso_filas` (columna nueva de 0430,
  `{oficial?, mi_vista?}` con `pantalla | grupos`, validada por `app.impreso_filas_valido`), escrita
  solo por `app.fn_guardar_filas_impreso(jsonb)` con la persona y el servicio de la sesión, y leída en
  `app.fn_impreso_censo()` (nueva llave `filas`). Decidí no meterla en `impreso`: ahí null significa
  «como la jefatura» en estilo/color/tamaño/papel, y las filas no son de la jefatura; mezclarlas
  habría congelado el estilo de quien solo cambió las filas. El servidor también valida la lista
  (`normalizarOpcionesImpreso`, `normalizarFilasPorPestana`); lo desconocido vale lo de la pestaña.
- **Pacientes por hoja:** «Como en pantalla» con las mismas filas en el mismo orden nunca saca menos
  pacientes en ninguna hoja que «Por grupos» (prueba con 72 pacientes, tres preajustes de columnas y
  tres estilos en «Compacto»): solo faltan los renglones de título de grupo. La prueba de g1 de
  «Compacto» sigue pasando (es por grupos).
- **Pruebas:** `impreso.test.ts` (censo grande con días y esperas variados): «Mi vista» por cama asc,
  días desc y nombre asc → sin «Graves ·» ni «En piso ·» y los nombres en el orden de
  `aplicarPresentacion`; columna «#» 1..45 de corrido y los tres graves con «GRAVE: …»; con filtro,
  «Viendo 10 de 45» y el orden respetado; «En espera de cama» por tiempo de espera; «Por grupos»
  conserva los grupos (Mi vista y oficial), la oficial abre por grupos, lo recordado manda y lo
  inventado vale lo de la pestaña. `censo-papel.test.tsx`: pacientes por hoja en ambos modos.
  `430_…sql`: filas por persona y pestaña, la vecina no ve ni toca, «nada directo».
  `999_guardas_globales.sql`: las dos funciones nuevas en la lista blanca. `360_…sql`: `fn_impreso_censo`
  ahora devuelve también `filas`. E2E `censo-vistas.spec.ts`: ordenar «Mi vista» por Cama (Z → A),
  abrir el modal (abre en «Como en pantalla»), el orden de nombres del PDF = el de la tabla, título
  «Por cama (descendente) · 3» y sin grupos; «Por grupos» → «En piso · 3» y se recuerda en la base.
- **Fusión:** en `censo.tsx` solo cambia el bloque de grupos: `grupos` pasa a llamarse `porGrupos`
  (mismo contenido, ni una línea reindentada) y debajo se elige entre la lista única y `porGrupos`. El
  cambio de nombre de grupo de `k1` («Esperando cama») y su orden de sin cama al final se heredan solos.

## Visto y no arreglado (fuera de alcance)

- Con «Grande», dos logos e identidad larga, las celdas de datos de la cabecera se aprietan («Pacie»,
  «22 de»). Ya pasaba en `ec2ffb4` (mismo dato, misma imagen); no lo toqué.

## Verificación

Primera tanda (papel, márgenes, cabecera): lint, tipos, formato, build, verificar ✓; 1026 pruebas;
`bd:todo` 87 ✓; E2E completa 304 pasaron + 1 falla de infraestructura de WebKit que pasó al repetirla.

Segunda tanda (0430 y «Filas»), resultados finales de la rama:

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run formato:verificar` ✓ · `npm run build` ✓ ·
  `BASE_REF=origin/develop npm run verificar` ✓ (migraciones en orden con 0430, frontera, secretos,
  aislamiento).
- `npm run pruebas`: **99 archivos, 1034 pruebas** ✓.
- `BD_LOCAL=j1_impreso npm run bd:todo` ✓ (Postgres 16 propio en `/tmp/pg-j1impreso`, puerto 55441):
  87 archivos de prueba, 0 fallas (incluidos `360_…`, `430_…` y `999_guardas_globales.sql`).
- `npm run supabase:probar` ✓ contra el Supabase local propio recién reiniciado (`--workdir` en el
  scratchpad, proyecto `j1-impreso`, API 55631, base 55632; `SUPABASE_BD_PUERTO=55632`): 87, 0
  fallas. `src/tipos/bd.ts` regenerado de esa base (columna `impreso_filas`,
  `fn_guardar_filas_impreso`, `impreso_filas_valido`).
- E2E completa en Chromium (`--trace off`): **305 pasaron, 128 saltadas, 1 falla**: «dos toques» de
  `censo-impreso.spec.ts` contó una petición de más: una vista previa cancelada en el navegador
  terminó en el servidor después de contar (carrera ya prevista en su comentario, con la máquina
  cargada). Endurecí la prueba (espera a que no quede ninguna en camino antes de contar) y
  `censo-impreso.spec.ts` pasó **12 de 12 con `--repeat-each 2`** (y 18 de 18 con 3 antes del
  ajuste). `censo-vistas` (con la nueva de «Filas») y `censo-impreso-papel` (con las capturas): verdes.

## Imágenes (`docs/capturas/j1-censo-impreso-centrado/`)

- `antes-{banda,barra,tinta}-dialogo-a4.png`: el código anterior impreso como en la foto (A4 ·
  Predeterminado sobre carta): sin logo ni «Cama», franja vacía a la derecha, sello sobre «Obregón».
- `despues-{banda,barra,tinta}-dialogo-carta.png`: el arreglo con Carta · Predeterminado: completo,
  14 pt por lado.
- `combinacion-barra-{carta,a4}-{pred,ajustar}.png`: las cuatro combinaciones de la tabla.
- `antes-formato-referencia-dialogo-a4.png`, `despues-formato-referencia-dialogo-carta.png`: un formato.
- `cabecera-antes.png` / `cabecera-despues.png` (la de la foto) y `cabecera-larga-antes.png` /
  `cabecera-larga-despues.png` (lo más largo permitido, dos logos).
- `modal-aviso-papel-escritorio-1440.png`: el modal con el aviso y la opción de papel.
- `modal-filas-como-en-pantalla-1440.png`: el modal en «Mi vista» ordenada por cama (Z → A) con
  «Filas: Como en pantalla».
- `pdf-como-en-pantalla-mi-vista-por-cama.png`: ese PDF: una lista «Por cama (descendente) · 4» en el
  orden de la tabla (4, 3, 2, 1), sin grupos.

Las hojas «impresas» son simulación de lo que hace Chromium al imprimir (reglas citadas arriba) sobre
la HP: el PDF real se coloca como lo coloca Chromium y se blanquea lo que la impresora no imprime
(`pypdf` + `pdftoppm`); el guion queda en el scratchpad de esta sesión.
