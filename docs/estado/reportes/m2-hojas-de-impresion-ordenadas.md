# m2 · Hojas de «Imprimir», ordenadas

Rama local `m2-hojas-de-impresion-ordenadas`, sale de `origin/foundation` (97077e7). Sin push ni
PR. Sin SQL. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Referencias:** origen `docs/especificacion/origen/modales-ordenados.md` y
`agregar-pendiente-ordenado.md`; maqueta `origen/maquetas/modales/antes-y-despues.html` (secciones
1, 2, 3, 4, 5, 14, 15 y 16); especificación final `docs/especificacion/hojas-de-impresion-ordenadas.md`.

## Qué se hizo

Las 8 hojas de «Imprimir» quedan con el lenguaje de «Agregar pendiente»: grupos con título,
renglones dentro de tarjeta, listas con palomita que se abren en el sitio (una a la vez), sí/no con
interruptor. **Solo se ordenó**: ninguna opción, ayuda, valor precargado ni regla se agregó o quitó,
y cada toque escribe en el contenido lo mismo que antes (el PDF sale igual).

- `src/app/(personal)/_piso/formatos/HojaSolicitud.tsx`: las siete capturas (Laboratorio y rayos
  X, Hemoderivados, Hoja quirúrgica, 4-30-8, 4-30-200, Consentimiento, Vale de material). El aviso
  del papel, completo con «Entendido, no volver a mostrar», baja al final de la columna, junto a
  «Imprimir» (como la nota de la maqueta).
- `src/app/(personal)/censo/ModalImprimir.tsx`: grupos «Hoja» y «Contenido»; los dos interruptores
  como renglones (con su descripción); la columna de 340 a 380 px y de 62 a 66 dvh (como la de los
  formatos), así «Tamaño» y «Se ve en» caben en un renglón en el iPad. Se fue `OpcionInterruptor`.
- `src/app/(personal)/_piso/formatos/PiezasDeHoja.tsx` (nuevo): `SeccionHoja`, `Segmentado` /
  `RenglonSegmentado` (admite «nada elegido»), `RejillaCasillas` / `CasillaRejilla`
  (aria-pressed + palomita), `RenglonAbre` (valor de hasta dos líneas), `RenglonLista`,
  `RenglonVarios` (casillas `role="checkbox"`), `RenglonCampo`, `RenglonFecha`. Reutiliza sin
  cambios `GrupoAjustes`, `ListaDeOpciones`, `RenglonInterruptor` y `useRenglonAbierto` de
  `AjustesDelPendiente.tsx`. No toqué `src/componentes/ui/index.ts` ni los archivos del otro escritor.
- `src/app/(personal)/_piso/formatos/captura.ts` (+ `captura.test.ts`): lo que hace cada toque con el
  contenido, comparado con el código anterior copiado en la prueba.
- Pruebas e2e: `formatos-imprimibles.spec.ts` e `impresion-fiable.spec.ts` (la prioridad ahora es
  radio; «Cardiología» del 4-30-200 se elige abriendo su renglón). Nuevo
  `e2e/capturas-m2-hojas-de-impresion.spec.ts` (solo con `CAPTURAS_M2=<carpeta>`): capturas de las
  8 hojas y medidas de desplazamiento y desborde.

## Decisiones (sin preguntar, como se pidió)

1. **Región de rayos X**: la maqueta dice «es una sola», pero el contenido y el PDF admiten varias
   (`regiones: RegionRx[]`, y las pastillas de antes eran de «varios»). Para no quitar función, va
   en renglón (como pidió el encargo) que abre una lista de **casillas** con palomita y se queda
   abierta mientras se marcan; el renglón dice las elegidas («Cráneo, Tórax PA»).
2. **Estudios y proyecciones**: rejilla de casillas (un toque, «varios»), no segmentado (la maqueta
   dibuja las proyecciones como segmentado, que comunica «uno»).
3. **Prioridad, tipo, anestesia, mililitros, paquetes**: segmentado. Donde no hay valor (hoja
   quirúrgica sin cirugía programada) no se marca ninguno, como antes.
4. **«Transfusiones previas»**: interruptor; encendido = `si`, apagado = `no` (lo mismo que «Sí» y
   «No»). Encendido muestra «¿Reacciones postransfusionales?». Si el contenido trae reacciones y
   se apaga, el texto se conserva (no se borra nada) aunque el campo se esconda.
5. **Etiquetas**: las de la maqueta aprobada donde las nombra («Producto» por «Por», «Paquetes» por
   «Volumen total solicitado (paquetes)», «Disponible inmediata o en quirófano», «Especialidad»,
   «Motivo», «Región»); las demás conservan su texto. Valor vacío de un renglón: «Sin elegir».
6. **Vale de material**: encabezado visible Clave · Descripción · Cant. (`role="table"`,
   `columnheader`); se conserva el renglón vacío automático al final en vez del «+ Agregar
   material» de la maqueta, que sumaría un toque.
7. **Teléfono**: todo segmentado va apilado (etiqueta chica arriba, control a todo el ancho) para
   que ninguna opción se corte y los renglones se vean iguales; en tableta y escritorio, en línea si
   cabe.
8. Lo «sin decidir por Ángel» del origen (estudio precargado que se apaga con un toque) se dejó igual.

## Medidas (antes → después)

Medidas con la misma prueba sobre el código de `origin/foundation` y sobre esta rama
(`M2_ANTES=1`). «Columna» = px que hay que deslizar la columna de opciones en iPad horizontal
1180 × 820 (con el aviso del papel visible); «375» = px que hay que deslizar la hoja entera en el
teléfono. Ningún desborde horizontal en ninguna de las 32 combinaciones (iPad/375 × claro/oscuro).

| Hoja | iPad: columna | 375: hoja |
| --- | --- | --- |
| Laboratorio y rayos X | 559 → 257 | 882 → 558 |
| Hemoderivados | 465 → 309 | 736 → 658 |
| Hoja quirúrgica | 469 → 440 | 740 → 789 |
| 4-30-8 | 739 → 286 | 1170 → 587 |
| 4-30-200 | 175 → 0 | 498 → 207 |
| Consentimiento | 205 → 166 | 476 → 467 |
| Vale de material | 0 → 0 | 152 → 214 |
| Imprimir censo | 312 → 174 | 301 → 362 |

En el teléfono, la hoja quirúrgica, el vale y el censo crecen un poco (segmentados apilados, encabezado
del vale y tarjetas); a cambio todo se lee entero. En el iPad solo 4-30-200 y el vale caben sin
deslizar; el resto se desliza bastante menos.

## Verificación

- `npm ci`: bien.
- `npm run lint`: bien. `npm run tipos`: bien. `npm run formato:verificar`: bien.
- `npm run pruebas`: 129 archivos, 1429 pruebas, todas bien (incluye `captura.test.ts`).
- `npm run build`: bien.
- e2e contra base propia (stack Supabase `gd-m2`, API 59851, BD 59852, app en 3142; el
  `supabase/config.toml` cambiado solo en la copia local, sin commit):
  - `formatos-imprimibles`, `integracion-formatos`, `impresion-fiable`, `censo-impreso`,
    `censo-impreso-papel`, `censo-vistas`, `pendientes-con-categoria`: primera corrida 47 bien, 5
    omitidas (capturas), 3 mal: dos eran las de «Cardiología» en `impresion-fiable` que no había
    actualizado (corregidas, pasan) y `impresion-fiable.spec.ts:514` («censo 390: el modal de
    impresión abre siempre…», `getByRole('link', { name: 'Censo' })` «element is not visible» tras
    `goBack`). Esa también falla con el código de `origin/foundation` en este contenedor (lo
    comprobé con su build): ajena. En la corrida final de `impresion-fiable` +
    `formatos-imprimibles` pasó (30 bien, 3 omitidas): inestable.
  - `censo-impreso-papel.spec.ts:86` y `censo-impreso.spec.ts:125` pasaron esta vez.
- Contenido/PDF idéntico: `captura.test.ts` compara cada transformación con el código anterior;
  las e2e que imprimen comprueban el texto del PDF (laboratorio, 4-30-200, 4-30-8, donación). El
  código del PDF y de `contenidoInicial` no se tocó.

## Capturas

En el scratchpad de la sesión, `m2-capturas/` (después) y `m2-antes/` (antes, solo vista inicial):
las 8 hojas en `ipad` y `375`, `claro` y `oscuro`, más abiertas: `referencia-*-motivo-abierto`,
`transfusion-*-previas-si`, `estudios-*-con-rayos`, `*-375-claro-abajo`. Se regeneran con
`CAPTURAS_M2=<carpeta> npx playwright test e2e/capturas-m2-hojas-de-impresion.spec.ts`.

## No verificado

- WebKit/Safari de iPad real (las capturas son de Chromium con viewport de iPad).
- Una comparación byte a byte del PDF antes/después (lleva fecha y hora de impresión); se comparó
  el contenido que lo genera.
- `capturas-integracion-estados.spec.ts` (usa `[data-ayuda-filas]`, que se conserva) no se corrió.

## Dudas para el dueño

1. ¿La región de rayos X debe ser de una sola? Hoy (y aquí) se pueden marcar varias.
2. ¿Se prefiere el «+ Agregar material» de la maqueta (un toque más) al renglón vacío automático?
3. En el teléfono, ¿segmentados siempre apilados (lo de ahora) o en línea cuando quepan?
