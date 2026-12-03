# g1 · Censo: imprimir con vista previa y configuración, y burbuja de las alertas

Rama `g1-censo-impresion-y-burbuja` desde `origin/foundation` (`e647fcc`). Fuente:
`docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md`, puntos 32–39; diseño:
`docs/propuestas/censo-impreso-diseno.md` y su maqueta `docs/maquetas/censo-impreso-diseno.html`.
Solo datos ficticios; ningún logo real.

| Commit | Qué |
|---|---|
| `1320346` | Modal de impresión, tres estilos, cabecera nueva, encabezados, cirugías, 0360, burbuja |
| `85b0d57` | Deja `demo.ts` y `prueba-motor.tsx` como estaban (solo formato) |
| `6f357c2` | Barra punteada en tramos, prueba contra el impreso medido en `e647fcc`, e2e |
| `f7b1124` | Etiqueta «Fábrica», visor sin miniaturas, capturas y este reporte |

## Por punto

### 32 · Burbuja de las alertas

- Un componente: `src/componentes/ui/BurbujaIcono.tsx` (lógica pura y probada en
  `burbuja-logica.ts`). Asoma a **500 ms** de dejar el cursor; **clic o toque la deja fija** hasta
  tocar fuera, otro clic en el ícono o **Esc**. El clic en el ícono no hace nada más (no abre la
  ficha ni el cambio de estado).
- Accesible: el disparador es un botón con nombre (el título) y `aria-describedby` a la burbuja
  (`role="tooltip"`); el **foco del teclado** (`:focus-visible`) la abre y al irse se cierra. Vive en
  la capa superior (Popover API): ninguna tabla con desplazamiento la recorta. Se coloca **debajo
  de la fila** (o encima si no cabe), centrada en el ícono y recorrida en los bordes; sigue al ícono
  al desplazar y se cierra si sale de la vista. Entra con un fundido y escala 0.96 → 1 desde el
  ícono (`transform-origin`); con «reducir movimiento», solo funde.
- Texto limpio: «Le falta» + «hemoglobina · tiempo de protrombina · plaquetas…»
  (`sinPrefijoFalta`), «No operable», «Grave» + motivo, «Alergia» + lista, «Anticoagulado» +
  detalle, «Traslado a otra unidad» + folio, «Sin actualizar hoy», reloj de cadera («N h desde la
  llegada»), «Adjuntos», «Cama de otro servicio», «Fuera de la unidad», «Espera cama».
- **Tabla de escritorio:** el semáforo salió del enlace del estado (su clic abre la burbuja); el
  **chip** sigue abriendo «Cambiar estado». Los demás íconos de la fila usan la misma burbuja
  (criterio del orquestador, punto 32). `Indicador`, `AlertaClinica` y su forma de ícono aceptan
  `sinTitulo` para no duplicar el `title` del navegador.
- **Teléfono:** la fila es un botón; el ícono no puede ser otro botón: el disparador es un `span`
  que abre con el toque y frena el toque para que no abra la ficha (área de toque ampliada en el
  semáforo de la cama). Lo que dicen las burbujas va además en el nombre accesible de la fila.

### 33–35 y 37 · Imprimir con vista previa y configuración

- **«Imprimir» siempre abre un modal** (`ModalImprimir.tsx`; hoja en el teléfono, ventana de 1180
  px en escritorio — `Hoja` ganó el tamaño «amplio»). La vista previa es **el PDF real del
  servidor** (`POST /api/censo/impreso` con la pantalla y las `opciones`), en un marco; un solo
  botón relleno «Imprimir». **Dos toques sin cambios** (abrir, imprimir); ⌘P abre el modal y, con
  él abierto, imprime.
- Siempre dice **cuántos pacientes salen** («30 de 30» / «8 de 30 · filtrado») y **cuántas hojas**
  (cabeceras `X-Censo-Pacientes`, `X-Censo-Total`, `X-Censo-Hojas`).
- Cada cambio pide otro PDF **cancelando el anterior** (`AbortController`); mientras llega, la
  vista previa anterior se atenúa con «Generando la vista previa…». Si falla, aviso con
  «Reintentar».
- **Sin visor de PDF** (headless shell del CI, algunos navegadores): el modal lo dice como la
  pestaña de antes («Este navegador no muestra PDF dentro de la página») y el botón principal
  pasa a **«Descargar»** (descarga ese mismo PDF, sin pedir otro). Teléfono: «Imprimir» comparte el
  archivo (hoja de compartir con «Imprimir») o lo descarga.
- **Opciones, todas preajustes:** estilo (Banda · Barra · Tinta), «Se ve en» (Color · Escala de
  grises), tamaño (Compacto · Normal · Grande), columnas («Pantalla» = como en pantalla, de
  entrada; «Menos» 8, «De fábrica» 14, «Más» 17, como la maqueta y en el orden de fábrica de 0350;
  solo cambian ese papel) y, **solo si hay filtros**, «Aplicar los filtros de la pantalla».
- **Seguridad:** el servidor normaliza todo contra listas cerradas
  (`normalizarOpcionesImpreso`); lo desconocido vale lo de la jefatura. Servicio, unidad, persona
  («Mis pacientes») y pacientes salen de la sesión; los filtros se aplican en el servidor con las
  mismas funciones de la pantalla. Cada PDF que sale (también la vista previa) queda en la
  bitácora de lecturas como exportación, como antes.

### Plantilla (`src/lib/pdf/plantillas/censo.tsx`, `censo-estilos.ts`)

- Tres estilos de la propuesta con su especificación (colores, pesos, grosores): **A · Banda**
  (encabezado y rótulos en bloque de color, fila verde de alta, celda azul de programado, cama
  ámbar fuera de su lugar, filete del color cada 5 filas), **B · Barra** (encabezado en tinte con
  regla de 1 pt, filetes verticales claros, barra de 2.6 pt: llena roja grave, llena verde alta,
  punteada azul 2.2/1.1 programado, hueca ámbar fuera de su lugar; estado en color), **C · Tinta**
  (todo negro, reglas del color de cabecera, filete negro de 1 pt cada 5 filas). Comunes: cama y
  nombre en 600, cama invertida en graves, marcas ✓ ◆ ↗ (SVG absolutos), secundarios en
  `#4A4F57` (negro en C y en gris), leyenda del pie nueva. Barra, marcas y filetes van en posición
  absoluta: no suman alto.
- **Escala de grises:** cada relleno y regla al gris de su misma luminosidad; texto negro.
- **Cabecera nueva del mismo alto** (33 pt + 3): hueco de logo de 33 × 33 (vacío, sin crecer,
  listo para `membrete.imagenIzquierda`), identidad (institución u «CENSO DEL SERVICIO», unidad
  con el sello «DATOS DE PRUEBA», servicio · «Censo del 2 al 3 de diciembre de 2026»), datos
  rotulados y **la leyenda de filtros en un renglón** (ya no cuesta 10 pt). Segundo logo opcional.
  Color de cabecera: `#1F4E3D` (el de la maqueta) hasta que exista «Identidad de la unidad».
- **Tamaños** (`medidasDeLetra`): Compacto 5.3 pt (el de siempre, idéntico), Normal 6.4 pt
  (×1.21), Grande 7.6 pt (×1.43). Escalan juntos letra, encabezado, rellenos, cabecera, barra y
  marcas; la interlínea es la misma proporción. Los anchos: cada columna recibe al menos lo que su
  dato necesita con esa letra (`MINIMO_EN_LETRAS`: 11 dígitos del NSS, «evolución»,
  «⚠ Anticoagulado:»…) y las de texto largo se reparten el resto en la proporción de siempre
  (`pesosDelImpreso`).
- **Encabezados que no chocan (38):** se mide cada título con las métricas de Inter SemiBold
  incrustadas (tabla comprobada contra la fuente) y se usa el más largo que cabe: Género **«M/F»**
  siempre, Sangre **«Gpo/Rh»** o **«Rh»**, Ingreso o el **calendario dibujado**, y abreviaturas
  para los demás («Ed.», «Vía ingr.», «Méd.»…). Si ni el más corto cabe (20 columnas con letra
  grande), se reduce la letra de ese encabezado: nunca se encima.
- **Cirugías realizadas (39):** siempre se escribe la cirugía realizada, aunque sea la planeada
  (negrita solo si cambió). Ya no existe «La planeada».
- El impreso anterior (sin `estilo`) sigue en la plantilla para las demostraciones y para
  compararlo en las pruebas.

### 36 · Estilo de fábrica del servicio y el de cada quien (0360)

- `banderas.censo.impreso` de `configuracion_servicio` (versionado por el disparador de 0002 y
  auditado): lo fija **solo el jefe** con `app.fn_configurar_impreso_censo(jsonb)` en
  **Configuración › Servicio › «Censo impreso»** (`EstiloImpreso.tsx`, un toque con Deshacer). De
  fábrica no guarda nada: Barra, color, compacto.
- `vistas_de_censo.impreso` (columna nueva junto a «Mi vista»): la última elección de cada persona
  en su servicio, con `app.fn_guardar_impreso_censo(jsonb)`; null = «como la jefatura». El modal
  abre con la propia o, si no hay, con la de la jefatura; «Como la jefatura» (enlace del modal)
  restablece estilo, color, tamaño y columnas y olvida la propia.
- `app.fn_impreso_censo()`: `{servicio, mio, editable, jefe}`; lo guardado viejo o mal formado
  vale lo de fábrica.

## Pacientes por hoja (72 pacientes de la demo de plantillas, carta horizontal)

Primera hoja con 6 graves de textos largos. «Antes» = el impreso del botón en `e647fcc` (tinta
ahorro, compacta), medido con el mismo método (`pdftotext -bbox`, una palabra de cama por fila).

| Columnas | Filtro | Antes (e647fcc) | Banda / Barra / Tinta · Compacto (color y gris) | Normal | Grande |
|---|---|---|---|---|---|
| De fábrica (14) | no | 22 · 30 · 20 (3 hojas) | 22 · 30 · 20 (3) | 13 · 21 · 21 · 17 (5) | 5 · 11 · 13 · 12 · 13 · 12 · 6 (7) |
| De fábrica (14) | sí | 22 · 30 · 20 (3) | 22 · 30 · 20 (3) | 13 · 21 · 21 · 17 (5) | 5 · 11 · 13 · 12 · 13 · 12 · 6 (7) |
| Menos (8) | no | 28 · 32 · 12 (3) | 28 · 32 · 12 (3) | 20 · 26 · 23 · 3 (4) | 13 · 19 · 20 · 16 · 4 (5) |
| Más (17) | no | 20 · 27 · 25 (3 + hoja de cirugías) | 20 · **28** · 24 (3 + cirugías) | 9 · 16 · 15 · 16 · 15 · 1 (6) | 3 · 4 · 6 · 7 · 7 · 7 · 7 · 7 · 8 · 7 · 7 · 2 (12) |

- En **Compacto** los tres estilos, a color y en gris, dan exactamente las mismas filas por hoja
  que antes (en «Más», una más en la segunda hoja: «Vía de ingreso» ya no parte renglón en el
  encabezado). Con leyenda de filtro tampoco se pierde ninguna (antes costaba 10 pt; ahora va en la
  cabecera).
- Los tres estilos dan el mismo número entre sí en cada tamaño (solo cambian colores y pesos).
- Normal y Grande: más letra, más hojas. «Más» con Grande es la combinación más cara (12 hojas):
  17 columnas no caben holgadas en carta con 7.6 pt; para letra grande conviene «Menos» o «Como en
  pantalla».

## Decisiones que tomé (revisar con Ángel)

1. **Estilo de fábrica: B · Barra, a color, Compacto** (la recomendada en la propuesta; un solo
   PDF pensado para leerse también en blanco y negro). El jefe lo cambia en Configuración.
2. **Color de la cabecera `#1F4E3D`** (el de la maqueta que vio Ángel) hasta la pantalla
   «Identidad de la unidad» (no construida, es otra pieza). El hueco del logo queda vacío.
3. **Cada vista previa queda en la bitácora** como exportación: el PDF ya salió del servidor (se
   puede descargar desde el visor). El botón «Imprimir» del modal no pide otro PDF ni otro registro.
4. **«Como la jefatura»** restablece estilo, color, tamaño **y columnas** («como en pantalla»; en
   la Oficial, las del jefe) y olvida la elección propia; no toca los filtros. Solo aparece cuando
   algo difiere.
5. **Sin visor de PDF el botón principal dice «Descargar»** (no hay cómo mandar a la impresora un
   PDF que el navegador no sabe mostrar).
6. **Tamaños 6.4 y 7.6 pt** (×1.21 y ×1.43): «Normal» se lee a un brazo de distancia sin
   duplicar hojas en «Menos»; «Grande» es para quien lo necesita, con su costo en hojas.
7. **La burbuja también en los demás íconos del censo** (grave, alergia, anticoagulante, traslado,
   sin actualizar, reloj de cadera, adjuntos, cama prestada, fuera, espera): el mismo componente.
   Fuera del censo (Hoy en el piso, ficha, entrega) no se tocó.
8. Los encabezados abreviados aplican también al impreso anterior (demostraciones): ningún
   encabezado se encima en ningún camino.
9. Los PDF de la matriz se generaron con la demo de plantillas (`plantillas/demo.ts`, 72 pacientes
   ficticios), con el motor y la plantilla de producción, no con un clic en la app; la app y la demo
   sembrada se usaron para las capturas y la e2e.

## Base de datos (0360)

`supabase/migrations/0360_estilo_del_censo_impreso.sql`: `app.impreso_censo_valido(jsonb)` (tres
llaves, listas cerradas), `app.impreso_censo_fabrica()`, columna `vistas_de_censo.impreso` con su
`check`, `app.fn_impreso_censo()`, `app.fn_configurar_impreso_censo(jsonb)` (solo jefe;
`app.exigir_captura()` en la primera línea) y `app.fn_guardar_impreso_censo(jsonb)` (servicio y
persona de la sesión en la primera línea). Sin tabla nueva (la columna vive en la tabla de 0290,
con RLS activa y forzada, sin escritura directa ni delete), grants a `authenticated`, lista blanca
en `999_guardas_globales.sql`, `src/tipos/bd.ts` regenerado con la CLI 3.4.0 contra mi stack (solo
agrega lo de 0360). Prueba `supabase/tests/360_estilo_del_censo_impreso.sql`: dos unidades, dos
residentes y un jefe por unidad; forma; el residente no fija el del servicio; el jefe sí
(versionado, sin versión de más si no cambia); cada residente lee y escribe solo el suyo; nada
directo (update, insert a nombre de otro, delete); la unidad vecina no ve ni toca nada; restablecer;
lo mal guardado vale fábrica; sin sesión, nada.

## Verificación (árbol final)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 94 archivos, 972 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0360), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=g1_censo npm run bd:todo` (Postgres 16 propio en `/tmp/pg-g1censo`, puerto 58640) | **82 ✓, 0 ✗** (incluye 290, 351, 360 y 999) |
| `BD_LOCAL=g1_demo npm run bd:demo:probar` (mismo Postgres) | en verde (siembra dos veces sin duplicar, lecturas, retirar) |
| e2e **completa** en Chromium (`--trace off`, 2 trabajadores, Supabase propio `gd-g1censo` en 58721/58722, app en 3591; incluye las de WebKit que lanza `censo-impreso` y las demás suites) | **292 ✓, 1 ✗, 121 omitidas** (capturas y ambientes que se piden aparte). La falla: `residentes-guardias.spec.ts:291` («La cierra la Guardia A»): busca un texto de la entrega de guardia que hoy sale en minúscula dentro del resumen («… · la cierra la Guardia A · 0 pacientes»); se repite sola y fuera de horario (19:17 de Mérida); no toca nada de esta rama (la entrega es de otro escritor). |
| e2e del censo tras el último cambio (impreso, burbuja, vistas, mis pacientes) | 21 ✓ |

Nota: la primera corrida completa se cayó a media ejecución porque el demonio de Docker reinició
todos los contenedores de la máquina (también los de otro escritor): 124 fallas en ~100 ms por
«fetch failed». Levanté de nuevo mi Supabase y repetí la corrida completa (la de la tabla).

Pruebas nuevas o cambiadas: `src/componentes/ui/burbuja-logica.test.ts`,
`src/lib/dominio/censo/opciones-impreso.test.ts`, `src/lib/pdf/plantillas/censo-estilos.test.tsx`
(métricas de Inter contra la fuente; M/F, Gpo/Rh, calendario; ningún encabezado se encima en los
preajustes × tamaños y en 200 combinaciones; gris sin color; **pacientes por hoja en Compacto ≥
antes**, contra lo medido en `e647fcc` y contra el impreso anterior en vivo, en los tres estilos a
color y en gris, con y sin filtro; Normal y Grande, más hojas sin perder pacientes; cirugías
realizadas), `src/lib/datos/censo/impreso.test.ts` (opciones, jefatura, «sin filtros», hojas),
`supabase/tests/360_…`, `999`; e2e `censo-burbuja.spec.ts` (nueva: 500 ms, clic fija sin abrir
«Cambiar estado», fuera y Esc, foco de teclado con `aria-describedby`, desplazamiento, toque en el
teléfono sin abrir la ficha), `censo-impreso.spec.ts` (reescrita: modal, «3 de 3», hojas, visor o
respaldo, cancelación de la petición vieja, «Descargar» entrega el mismo PDF, error con
«Reintentar», filtros «1 de 3 · filtrado», estilo de la jefatura, el propio recordado y «Como la
jefatura», hoja del teléfono en WebKit, unidad vecina y 401), `censo-mis-pacientes.spec.ts` (cierra
el modal antes de seguir), `capturas-g1-censo.spec.ts` (solo con `CAPTURAS_G1=1`).

## Capturas y PDF

`docs/capturas/g1-censo-impresion-y-burbuja/` (modo claro, demo ficticia sembrada; Chromium con
visor de PDF). Las revisé una por una.

- `escritorio-1280-modal-imprimir.png`: modal con la vista previa real (Barra, color, compacto),
  «Pacientes 42 de 42 · Hojas 2».
- `escritorio-1280-modal-banda-mas.png`: Banda con «Más» (17 columnas: «M/F», «Rh», calendario) y
  «Como la jefatura».
- `telefono-390-hoja-imprimir.png` y `telefono-390-hoja-imprimir-opciones.png`: la hoja del teléfono.
- `escritorio-1280-burbuja-le-falta.png`: burbuja a medio segundo, debajo de la fila, «Le falta» y la
  lista limpia; `escritorio-1280-burbuja-grave-fija.png`: la de «Grave», fija por clic.
- `telefono-390-burbuja-toque.png`: la burbuja abierta con un toque en el semáforo de la cama.
- `pdf/`: primera hoja de los 18 PDF (3 estilos × color/gris × 3 tamaños, 72 pacientes, con leyenda
  de filtro). Mirados: legibles en gris, ningún encabezado encimado, barra punteada completa, la
  leyenda del filtro en un renglón y las mismas filas por hoja en Compacto.
