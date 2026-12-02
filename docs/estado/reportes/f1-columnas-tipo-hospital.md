# f1-columnas-tipo-hospital — orden de columnas del jefe, tipo de hospital y «Traslados a otra unidad»

Rama local `f1-columnas-tipo-hospital`, desde `foundation` 854c2bb (`git merge --ff-only`). Sin
push. Migraciones **0205–0207**. Manda `docs/decisiones/2026-12-01-indicadores.md` y
`2026-12-01-vacaciones-quirofano-configuracion.md` («Orden de columnas del censo»).

No toqué lo del otro escritor (fuera de la unidad / urgencias sin cama: ingreso, selector de cama,
grupo «En espera de cama», ocupación del tablero, umbral de espera). En el censo solo cambió el
encabezado y el orden de las columnas (`Censo.tsx`: el arreglo de columnas se ordena, la tabla
recibe `alMoverColumna` y el menú «Columnas» pasa a ser el panel); en el impreso solo el orden de
columnas (`censo-impreso.ts` y el orden de fábrica de `censo-datos.ts`).

## A. Orden de las columnas del censo (lo dicta solo el jefe)

**Modelo (0206).** El orden vive en `configuracion_servicio.banderas.censo.orden_columnas`
(versionado por `app.registrar_version_config`, como el resto de la configuración; la lista de
versiones de Servicio lo nombra «Orden de columnas del censo»). `app.config_censo` lo devuelve
como `orden_columnas` (de fábrica, `app.columnas_censo_fabrica()`). La cama **no** forma parte
del orden: siempre va primero y no se oculta.

- `app.fn_ordenar_columnas_censo(text[])`, security definer: primera línea
  `app.exigir_captura()` (servicio de la sesión), luego `app.es_jefe()` o 42501. Valida claves
  conocidas, sin repetir y sin la cama (22023); completa con las que falten en orden de fábrica;
  `null` o el de fábrica = restablecer (se quita la clave). Devuelve el vigente.
- Orden de fábrica: **Cama**, NSS, Agregado, Nombre, Edad · género, y lo demás como estaba (#,
  ingreso, días, diagnóstico, médico tratante, estado, Hb, laboratorios, pendientes, VPO · VPA).
  Espejo en `src/lib/dominio/censo/columnas.ts` (`COLUMNAS_ORDENABLES`, `normalizarOrden`,
  `moverEntreVisibles`, `ordenarSegun`, `columnasDelImpreso`).

**Pantalla (escritorio).**

- Arrastrar encabezados (`src/componentes/ui/arrastre-columnas.ts`, usado por `TablaDatos` con la
  propiedad nueva `alMoverColumna` y `movible` por columna): la columna sigue al puntero 1:1 desde
  donde se tomó, las vecinas se apartan con resorte crítico interrumpible (resorte.ts), al soltar
  se asienta en su hueco y entonces se aplica el orden (la tabla se pinta en su lugar sin salto).
  Umbral de 6 px (un clic sigue ordenando filas por esa columna; el clic que sigue a un arrastre
  no ordena). Escape cancela. Autodesplazamiento horizontal cerca de los bordes. Solo ratón o
  lápiz: con el dedo la tabla se desplaza y en tableta se usa el panel.
- Teclado: en el encabezado, **← →** mueven la columna (anuncio en vivo «Diagnóstico: columna 1 de
  14»; el foco se queda en el encabezado).
- Panel **«Columnas»** (reemplaza el menú): cada quien marca qué ve (sigue siendo de su pantalla;
  Nombre y NSS «Siempre»); el jefe además ve un asa por fila (`ListaReordenable`, arrastre con
  ratón, lápiz o dedo y ↑ ↓ en el asa) y «Restablecer el orden de fábrica». La cama aparece fija
  arriba («Fija al inicio»).
- Se guarda solo: se aplica al instante y se guarda 650 ms después del último cambio (varias
  flechas seguidas = un guardado), con aviso «Orden de columnas guardado · Lo ve todo el servicio
  y sale así en el impreso» y **Deshacer** (6 s). Si la base lo rechaza, vuelve al anterior y
  avisa.
- Para los demás (médico de base, residente): los encabezados no se arrastran (sin
  `data-movible`, sin manejadores), el panel no tiene asas ni «Restablecer» y dice «El orden lo
  define la jefatura». La acción del servidor y la base rechazan el cambio.
- La columna «Tarea» del jefe sigue justo después de la cama (no se ordena: es suya).
- En teléfono el censo es lista: no aplica.

**Impreso.** `generarCensoImpreso` pasa `columnasDelImpreso(config.orden_columnas)`: siempre todas
las columnas del servicio en el orden del jefe, la cama primero (las que cada quien oculta en
pantalla no cuentan). «Edad · gén.» se imprime como Edad y Género; Hb y Laboratorios comparten la
celda «Laboratorios» (una sola vez, donde caiga la primera). El orden de fábrica del impreso
(`COLUMNAS_CENSO_FABRICA`) pasó a empezar por la cama (antes «#» iba primero); una prueba de
vitest exige que sea igual a `columnasDelImpreso` de fábrica.

## B. Tipo de hospital (Configuración › Servicio)

**Dónde vive (0205): en la unidad** (`unidades.tipo_hospital`, enum `tipo_hospital`), junto a
`nivel_atencion`. Es un dato del hospital: dos servicios de la misma unidad no pueden ser de
hospitales distintos. El nivel queda coherente por construcción: un disparador lo deriva del tipo
y una restricción impide que se aparten (probado incluso escribiendo como dueño). `authenticated`
ya no puede escribir `nivel_atencion` directo (se quitó ese grant de columna; nadie en la app lo
escribía) y nunca escribe `tipo_hospital`: solo con la función.

- Opciones: HGS, HGZ, HGR (segundo nivel → CAISN, 12 h) y UMAE con las variantes que el manual
  distingue en sus metas (tablas CUMAE 1–4): Traumatología y Ortopedia, Hospital de
  Especialidades, Pediatría, Cardiología, más «Otra UMAE» (tercer nivel → CUMAE, 8 h).
- `app.fn_elegir_tipo_hospital(tipo)`: jefe; la unidad sale del servicio de la sesión; `null` lo
  quita (deshacer; el nivel vuelve a 2). Al cambiar el tipo **retira el ajuste a mano del umbral
  de espera del servicio** (`banderas.censo.espera_cama_alerta_horas`, la clave del otro escritor;
  si no existe no hace nada): el tipo lo asigna y el jefe puede volver a ajustarlo después.
  Auditado (cadena de unidades).
- Lectura: `app.tipo_hospital_servicio(servicio)` → `{tipo, nivel, juego, umbral_urgencias_horas}`
  y `app.umbral_urgencias_por_tipo(servicio)` → 12 / 8 / null sin tipo. Espejo:
  `src/lib/dominio/tipo-hospital.ts`.
- Pantalla: lista «Hospital» arriba de Servicio (tipo, nivel de atención, indicadores, espera de
  cama en urgencias, todo derivado), elección de un toque en la tarjeta de pregunta, aviso con
  Deshacer. Sin tipo: aviso informativo sobrio en Servicio y «Falta elegir el tipo de hospital»
  en la fila Servicio de Configuración. Sin tipo todo sigue como hoy.

**Enganche con el umbral de espera (rama del otro escritor, aún no está en foundation).** Su
única función de lectura es `app.umbral_espera_cama(p_servicio)` (0182, hoy
`coalesce((app.config_censo(p_servicio) ->> 'espera_cama_alerta_horas')::numeric::integer, 8)`).
Ojo: `config_censo` ya mezcla su valor de fábrica (8), así que el `coalesce` nunca caería al tipo.
Cuando ambas ramas estén en foundation, una migración de una línea (después de 0207) cambia su
cuerpo por:

```sql
select coalesce((select (c.banderas #>> '{censo,espera_cama_alerta_horas}')::numeric::integer
                   from public.configuracion_servicio c where c.servicio_id = p_servicio),
                app.umbral_urgencias_por_tipo(p_servicio), 8)
```

(ajuste a mano del jefe → el del tipo → 8 de hoy). Quien la lee (aviso, entrega, indicador) no
cambia.

**Metas por indicador: no las construí.** No es barato hacerlo limpio: son decenas de valores por
tipo (CAISN con rango esperado/medio/bajo y tabla por tipo de hospital como CAISN 07; CUMAE con un
solo valor de referencia y el amarillo sin decidir), con vigencia y edición del jefe, y eso es del
bloque de Indicadores. Lo que dejé sirve de llave para esa tabla: el tipo de hospital y el juego.

## C. «Envíos a tercer nivel» → «Traslados a otra unidad»

Solo textos; tablas, columnas, enums, funciones y la ruta `/censo/[estancia]/tercer-nivel` se
quedan. Cambió: etiqueta del pendiente y del grupo (Hoy en el piso, tablero, Pendientes de la
jefatura y sus filtros), indicador de la fila del censo, ficha, embudo («Traslado a otra unidad»,
«Queda en evolución · traslado a otra unidad», pendiente «Capturar folio del traslado»), motivo de
«En evolución» («Espera de traslado a otra unidad»; 0207 actualiza `app.motivos_en_evolucion`),
impreso (columna y celda «Traslado 02/12 · folio …»), muestra y demo del PDF, pie de las unidades
de destino en Servicio. Las estancias que ya tenían el motivo viejo se leen con el nuevo
(`motivoVigente` al armar el censo). No queda «tercer nivel» visible salvo en el tipo de hospital
(«Tercer nivel», donde sí es correcto). La entrega de guardia no tenía el texto.

## Verificación (una sola vez, sin relajar pruebas)

- `npm run lint` ✓ · `npm run tipos` ✓ · `npx vitest run --maxWorkers=2` ✓ (71 archivos) ·
  `npm run build` ✓ · `npm run verificar` ✓.
- `BD_LOCAL=columnas npm run bd:todo` ✓ (prueba nueva `supabase/tests/205_tipo_hospital_y_columnas.sql`
  con dos unidades: la vecina no ve ni toca tipo, orden ni ajuste; residente y sin sesión
  rechazados; guardas globales con la lista blanca nueva).
- `scripts/bd-reloj.sh` 07:05, 00:10 y 2026-12-31 23:50: ✓ los tres.
- `src/tipos/bd.ts` regenerado con la CLI contra mi stack.
- E2E con Supabase propio (`gd-columnas`, puertos 55920–55922, carpeta en mi scratchpad):
  `e2e/columnas-tipo-hospital.spec.ts` (Chromium y WebKit a 1440; WebKit 390): el jefe arrastra
  un encabezado, mueve con flechas, se guarda solo, Deshacer, Escape cancela, el PDF sale en su
  orden (posición x de cada título con `pdftotext -bbox`); el panel reordena con el asa y las
  flechas, restablece; **residente y médico de base no pueden reordenar** (sin encabezados
  movibles, arrastrar no cambia nada, sin asas, la base responde 42501) y su impreso sale en el
  orden del jefe; tipo de hospital con su derivación, deshacer y el aviso de Configuración.
  Suite E2E completa: **211 pasaron, 0 fallaron** (70 omitidas: capturas y lo que pide su propia
  variable). `npm run e2e:primer-arranque` con `SUPABASE_WORKDIR` de mi stack: 6 pasaron.

Capturas: `docs/capturas/f1-columnas-tipo-hospital/` (censo del jefe de fábrica, arrastre a
medio camino, aviso con Deshacer, panel del jefe claro y oscuro, panel del residente, impreso en
el orden del jefe, Servicio sin tipo / eligiendo / UMAE en claro y oscuro, Servicio a 390). En
las capturas de WebKit oscuro el panel se ve más transparente de lo real: el WebKit sin interfaz no
pinta el desenfoque del vidrio (pasa igual con los menús existentes).

## Requiere decisión

1. **«#» después de Edad · género.** Seguí literalmente «Cama, NSS, Agregado, Nombre, Edad/género
   y lo demás como está hoy»: el número de fila quedó sexto (antes iba junto a la cama, y en el
   impreso iba primero). ¿Lo quiere al final o justo después de la cama (fijo)?
2. **El tipo vive en la unidad.** Si un día hay dos servicios en la misma unidad, cualquiera de
   sus jefes cambia el tipo para los dos (es el mismo hospital). ¿Se queda así o lo cambia solo un
   rol de la unidad (cuando exista la consola de varias unidades)?
3. **Cambiar el tipo borra el ajuste a mano del umbral de espera** (el tipo lo asigna). Deshacer
   el tipo no restaura ese ajuste a mano. ¿Correcto?
4. **Variantes de UMAE:** puse Traumatología y Ortopedia, Especialidades, Pediatría, Cardiología y
   «Otra UMAE». ¿Faltan otras (Gineco-Obstetricia, Oncología) que el manual distinga?
5. **Metas por indicador** quedan para el bloque de Indicadores (ver B).
6. **Textos ya guardados**: los pendientes libres «Capturar folio de tercer nivel» creados antes
   conservan su texto (son datos escritos); solo el motivo de «En evolución» se lee con el nuevo.
7. En WebKit, la tarjeta de pregunta de un toque (componente existente `GrupoOpciones`) no guarda
   sola si se toca el texto de la etiqueta en vez del círculo (el clic reenviado llega con
   `detail = 0`); queda el botón «Guardar». No lo cambié (es de todo el sistema); conviene
   revisarlo en el iPhone real.

## Nota (rama `f1-arrastre-columnas-webkit`): el arrastre en WebKit que falló en el CI del PR 24

**Qué pasó.** En el CI del PR 24, `webkit: el jefe ordena las columnas arrastrando…` falló en el
intento y en el reintento: «Diagnóstico» seguía después de «Días». El relanzamiento del mismo
commit pasó: es intermitente.

**Causa (de la prueba, no del producto).** El ayudante `arrastrar(...)` bajaba el ratón en el
centro de la caja de `boundingBox()` del encabezado. La tabla se desplaza a lo ancho y
«Diagnóstico» queda cortado por el borde derecho del área con scroll. `boundingBox()` mide también
la parte oculta. Con las fuentes del CI (Ubuntu sin Inter: `sans-serif` cae en DejaVu Sans, más
ancha), las columnas de la izquierda miden más, y el centro de «Diagnóstico» cae entre 3 px antes y
3 px después del borde visible (x = 1432 a 1440). El lugar exacto depende del ancho del nombre
ficticio, que lleva 6 caracteres hexadecimales al azar del servicio. Cuando el centro cae fuera,
`elementFromPoint` en ese punto es el contenedor de la página (`div.hidden.min-h-dvh…`, su margen
derecho de 8 px), no el encabezado. No llega `pointerdown` al `th`, no hay sesión de arrastre y el
orden no cambia. Con Inter (este contenedor) «Diagnóstico» empieza en x≈1148 y su centro queda
dentro con holgura. Por eso pasaba aquí y con los demás escritores.

**Evidencia** (binarios de `playwright install`, los mismos del CI, y `CI=1`):

| Corrida | Resultado |
|---|---|
| Fuentes de este contenedor, 2 CPU (`taskset`) y carga de otros escritores (≈22), `--repeat-each=10` | 10/10 pasan |
| Fuentes como en el CI (fontconfig sin Inter, `sans-serif` → DejaVu Sans), `--repeat-each=5` | WebKit **4/5 fallan** con el mismo diff del CI; Chromium 5/5 pasan |
| Lo mismo sobre **6d6f128** (antes del PR 24, cuatro segmentos) | WebKit **4/5 fallan** igual: el PR 24 no lo causó; el PR 23 pasó por suerte |
| Sonda: caja del encabezado cada 400 ms durante 2 s | quieta (x 1295, y 160); no hay movimiento de diseño ni hidratación tardía |

Lo que **no** es la causa:
- **La barra en dos líneas.** Con las fuentes del CI, WebKit ya la ponía en dos líneas antes del
  PR 24 (alto 90 px, con cuatro segmentos). Solo baja la tabla 36 px y no mueve nada en
  horizontal. Tampoco tapa la tabla: el borde de abajo de la barra queda 8 px arriba del área, a
  1024, 1280 y 1440, antes y después.
- **La carga.** Pasa bajo carga con Inter y falla sin carga con DejaVu.
- **El arrastre en Safari.** La persona toma lo que ve. Al tomar la parte visible del mismo
  encabezado, en la misma geometría, el arrastre funciona.

**Arreglo** (solo en `e2e/columnas-tipo-hospital.spec.ts`; sin esperas fijas, sin `skip` y sin
reintentos):
- `puntoTocable(encabezado, "centro" | "inicio")` espera a que la caja del encabezado se quede
  quieta durante dos cuadros y a que `elementFromPoint` en el punto caiga dentro de él. Devuelve
  ese punto. Si no lo logra, falla con un mensaje claro y no con un arrastre silencioso que no
  hizo nada.
- `arrastrar` hace lo mismo que el jefe: primero `scrollIntoViewIfNeeded()` del encabezado que va
  a tomar, después toma por el centro y suelta 3 px después del borde izquierdo del destino. Los
  dos puntos se comprueban tocables.
- **El paso de Escape** tomaba el centro de «Médico», que quedaba **fuera de la vista en todos los
  entornos**. La comprobación pasaba sin que hubiera arrastre. Ahora toma el encabezado donde se
  ve y exige que el arrastre empiece (`thead th[data-arrastrada]`) antes de Escape.
- **La prueba del residente** (arrastrar no cambia nada) ahora sí baja el ratón sobre «NSS».
- `lanzar("webkit")` usa `/opt/pw-browsers` solo sin `CI`, como Chromium. Así, `CI=1` con
  `PLAYWRIGHT_BROWSERS_PATH` corre los binarios del CI.

Después del arreglo:
- Fuentes del CI, 2 CPU (`taskset -c 0,1`) más dos procesos de carga en esos núcleos,
  `--repeat-each=20`: **40/40** (20 WebKit y 20 Chromium).
- Fuentes de este contenedor, `--repeat-each=20`: **40/40**.

Para reproducir las fuentes del CI en este contenedor, usa un `fonts.conf` con
`<include>/etc/fonts/fonts.conf</include>`, una regla `<rejectfont>` para Inter y la preferencia
de DejaVu Sans para `sans-serif`, y pásalo con `FONTCONFIG_FILE`. No la dejes vacía: con
`FONTCONFIG_FILE=` el Chromium headless shell se cae.

**La barra con cinco segmentos** (capturas con las fuentes del CI en
`docs/capturas/f1-arrastre-columnas-webkit/`):
- A 1280 y 1440 se ve completa y no tapa ni desplaza la tabla de forma rara.
- A 1024 el segmentado queda apretado («T. P. +. S. E.»). Antes del PR 24, a ese ancho se veía
  vacío. El PR 24 lo mejoró, pero sigue sin leerse.
- Queda como observación, porque cambiarlo pide una decisión de diseño. Opciones: mover el
  segmentado a su propia línea o recortar la búsqueda antes que el segmentado.
- El reordenamiento con ← → desde «Nombre» funciona a 1024, 1280 y 1440 en Chromium y en WebKit.
