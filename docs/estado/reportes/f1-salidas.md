# f1-salidas: embudos de salida reales y entrega de guardia

Rama `f1-salidas` (desde `f1-ingreso-2`, con `foundation` dd32034 fusionada). Contrato: `docs/maquetas/embudos-salida.html` y su REPORTE (v2, aprobada el 30-nov), `docs/decisiones/2026-11-29-embudos.md`, `2026-11-29-ronda-nocturna.md`, `2026-11-30-salidas-labs-adjuntos.md`, y el servidor de `f1-censo-decisiones` / `f1-censo-ronda2`. **Sin SQL nuevo**: todo usa las funciones que ya existen. Solo datos ficticios.

## Rutas

| Ruta | Embudo | Lo abre |
|---|---|---|
| `/censo/[estancia]/salida` | Salida del operado | "Marcar salida del operado" (siguiente paso de la ficha) |
| `/censo/[estancia]/egreso` | Egreso | "Egresar" (siguiente paso y "Más"), "Egresar" en Hoy en el piso, "Egresar ahora" tras la salida por alta |
| `/censo/[estancia]/alta-demorada` | Alta demorada | "¿No puede irse aún?" en la primera pantalla del egreso |
| `/censo/[estancia]/actualizar` | Actualizar hoy | "Actualizar hoy" (siguiente paso) y "Actualizar" en Hoy en el piso |
| `/censo/[estancia]/grave` | Marcar grave | (ruta lista; ver "La ficha") |
| `/censo/[estancia]/cama` | Cambio de cama | "Más › Cambiar de cama" |
| `/censo/[estancia]/tercer-nivel` | Envío a tercer nivel | "Más › Envío a tercer nivel" |
| `/censo/[estancia]/otro-servicio` | A cargo de otro servicio | "Más › A cargo de otro servicio" |
| `/hoy/entrega` | Entrega de guardia | "Entregar guardia" de Hoy en el piso |

Los nombres son los que ya enlazaban la ficha (`Ficha.tsx`), `rutaSiguientePaso` y Hoy en el piso; son rutas fijas, así que ganan a `[embudo]` ("Próximamente" queda solo para `estado` y `programar`, que no son de este lote). **Única línea tocada fuera de mi área:** en `src/app/(personal)/hoy/HoyEnElPiso.tsx` el enlace "Entregar" pasó de `/censo/entrega-de-guardia` a `/hoy/entrega`. La ficha, la lista y la tabla del censo, Jefatura y los archivos de acceso no se tocaron.

## Cómo está hecho

- `src/componentes/censo/salidas/flujo-salidas.ts` (puro, 16 pruebas): los pasos de cada embudo como datos (pregunta, opciones con ícono y "Sugerido", "Otra…" que abre un campo, "Después" que deja pendiente, opción *inmediata* que guarda en ese toque, dependencias para corregir desde el resumen), el plan de operaciones de cada uno y los párrafos de la tarjeta de lectura de la entrega. Las reglas son del dominio y de la base: `ambulanciaSugerida`, `sugerirHbPosquirurgica` (la Hb se sugiere por cirugía mayor o sangrado > 100 ml), `MOTIVOS_GRAVE`, `ETIQUETA_*`.
- `EmbudoPasos.tsx`: un embudo genérico sobre `EmbudoGuiado` y el motor `embudo-flujo` (avance a los 170 ms, Atrás por historial, resumen con renglones que se corrigen pasando solo por lo que el cambio vuelve necesario, tono sobrio, errores en línea). Con `unaPregunta`, contestar guarda sin resumen (alta demorada, actualizar, grave, cama).
- `Hecho.tsx`: lo que queda tras guardar. Una línea de qué pasó, **Deshacer** cuando la base lo permite, "Listo", y regresa sola en 6 s (tocar la pantalla detiene la cuenta). Defunción en gris, sin palomita.
- `EmbudosSalida.tsx`: los ocho embudos. `MarcoSalida` es la raíz de cada página: conserva "Hecho" aunque el servidor vuelva a pintar la página sin el paciente (egresado) y empieza de cero si la ruta oculta (Activity de `cacheComponents`) se vuelve a mostrar.
- `PaginaSalida.tsx` (servidor): lee el censo con la sesión de quien captura y arma lo que cada embudo necesita; sin paciente ("No está en el censo") o sin cirugía ("Aún no se opera") lo dice con una salida clara.
- `EntregaGuardia.tsx`: embudo de orden fijo con portada por sección y tarjeta de lectura.
- Acciones del servidor: `src/app/(personal)/censo/[estancia]/acciones-salidas.ts`. Solo envoltorios de `src/lib/datos/censo` con la sesión del usuario (nunca la clave de servicio), validan la forma y ordenan las llamadas. Al terminar usan `revalidatePath("/censo")` y `revalidatePath("/hoy")`, no `refresh()`: con `refresh()` la página del embudo se volvía a pintar y el paciente egresado desaparecía bajo "Hecho" y su Deshacer (lo encontró la prueba e2e).

## Cada embudo

- **Salida del operado.** Tarjeta de la cirugía arriba (procedimiento, sangrado, cirugía mayor). "¿Cómo sale?": Alta / Prealta (dice cuándo se va: 24 h después de la salida de quirófano, la hora que fija la base) / En evolución con **motivo obligatorio** (complicación —cuál, o Después y queda "Registrar la complicación"—, se agravó —¿marcar grave? y su motivo—, a cargo de otro servicio, envío a tercer nivel; estos dos encadenan sus pasos). Hb posquirúrgica solo si la regla la sugiere, con "Sí" sugerido; crea el pendiente. Tras el alta, "Egresar ahora".
- **Egreso.** Si el paciente ya está para irse (listo para alta, alta demorada, prealta) el tipo viene en **Alta** y solo pregunta "¿Cómo se va?", con "No es alta: cambiar tipo de egreso" para defunción, traslado o alta voluntaria. Ambulancia sugerida por diagnóstico ("Sugerido por su diagnóstico: fractura…"). Con ambulancia: "Sí, ya está" egresa; "No, hay que pedirla" y "Ya se pidió, no hay ambulancia" son **inmediatas**: la base no egresa y deja **alta demorada · sin ambulancia** (más "Solicitar ambulancia" si no se pidió), con Deshacer. Pendientes abiertos en un toque (ya se resolvieron / ya no aplican / revisar uno por uno con hecho, no aplica o consulta externa); no bloquean. Defunción: no pregunta el medio, título "Egreso por defunción", botón neutro "Registrar defunción". **Deshacer** con `fn_deshacer_egreso` (cualquiera hasta las 07:00; después solo el jefe, la base lo decide).
- **Alta demorada.** "¿Por qué sigue en piso?": sin ambulancia, papeleo, familiar no llega, espera de material u otra causa escrita. Un toque. Deshacer vuelve al estado anterior.
- **Actualizar hoy.** Un toque (sigue igual, mejoró, empeoró, ya puede irse; a cargo de otro servicio: "Regresa a Ortopedia" en lugar de "Ya puede irse") y nota opcional arriba de las opciones, que viaja con el toque. Idempotente por clave. "Ya puede irse" se puede deshacer.
- **Marcar grave.** Motivos de un toque (`MOTIVOS_GRAVE`) u otro escrito. Deshacer quita el grave.
- **Cambio de cama.** Cuadrícula con las camas libres del catálogo (`camas_libres`, sin la actual), "Otra" escrita (de otro servicio, p. ej. MI-214) y "En espera". Deshacer regresa a la cama anterior.
- **Envío a tercer nivel.** Día (hoy y los tres siguientes, u otra fecha), hora (07, 08, 09, 10, 12 u otra), folio o "Después" (queda "Capturar folio de tercer nivel"); la fecha se guarda en hora de Mérida. Queda en evolución con motivo "Espera de envío a tercer nivel". Deshacer cancela el envío y regresa el estado.
- **A cargo de otro servicio.** Servicio, motivo obligatorio, dónde está (sigue en su cama, cama de otro servicio escrita, fuera de la unidad). Queda en evolución y pide la actualización diaria.
- **Entrega de guardia** (`app.entrega_de_guardia()`). Orden fijo, el que da la base: ingresos, posoperados, altas, prealtas, egresos detenidos y, desde la ronda 3, **laboratorios de la guardia** (cada paciente con sus laboratorios capturados a mano: "Laboratorios: NT-proBNP 1450 pg/mL; …"). Portada por sección aunque esté vacía (ícono, "Sección 1 de 5", "Ingresos de la guardia · 3", para qué sirve, camas y nombres). Un paciente por pantalla en `TarjetaLectura`: sexo y edad, cómo ingresó y a qué hora, manejo inicial, qué requiere, qué tiene (labs, imagen, valoraciones), qué le falta, pendientes; alergia y anticoagulante en una línea, rojo solo si está grave. Un solo botón grande "Siguiente"; "‹" regresa. Resumen por secciones y "Cerrar entrega", con "Volver a la entrega".

### Estudios e imágenes en la entrega (agregado del dueño)

- La tarjeta de cada paciente que tiene estudios o documentos lleva, bajo el texto, la **tira compartida** `TiraEstudios` de `src/componentes/censo/` (f1-censo-pantallas-3) con `estanciaId` + `conteo` (el que ya trae `censo_fila.adjuntos`), con documentos incluidos: "Ver estudios y documentos (1)". Al tocar lee la lista y abre `VisorAdjuntos` **encima de la entrega**: no es un paso del embudo, no cambia el progreso y al cerrar se queda en el mismo paciente.
- **Nada se descarga al abrir la entrega**: ni la lista ni las imágenes; todo al tocar (URL firmada de 60 s con la sesión de quien mira, apertura registrada). La prueba lo comprueba: ninguna petición a Storage hasta tocar.
- **Punto de montaje:** `src/componentes/censo/salidas/montaje-estudios.ts`, que ahora reexporta los componentes compartidos. Mi versión mínima provisional y su acción se borraron. `TarjetaLectura` conserva la ranura genérica `pie`.
- e2e: sube un JPEG **generado en el navegador** (un cuadro gris con una línea; ningún dato de nadie), lo abre desde la tira, comprueba que la imagen carga (320 px) y que al cerrar sigue el mismo paciente y el mismo progreso. Captura `390-*-73-entrega-ver-imagen`.

### Con el vigilante de bloqueo (f1-acceso)

Si la sesión se bloquea a mitad de un embudo (el vigilante hace navegación completa a `/desbloquear?siguiente=<ruta>`), lo capturado queda y el embudo **vuelve al mismo paso** tras desbloquear:
- Ingreso: el borrador ya se guardaba solo; al irse la página (`pagehide`) se anota qué borrador reabrir y `/censo/ingresar` lo retoma solo al volver (antes había que tocar "Retomar").
- Embudos de salida: ahora también tienen borrador en `sessionStorage`, uno por persona (`salidas:<persona>`), paciente y embudo. Se borra al guardar o al cerrar a propósito.
- Entrega: vuelve al mismo paciente.
- Piezas genéricas en `src/componentes/ui/borradores.ts`: `anotarReanudar`, `tomarReanudar` (solo en la misma ruta, una vez, dentro de 30 min) y `olvidarReanudar`, con prueba.
- e2e `e2e/salidas-bloqueo.spec.ts` (3 pruebas: ingreso, egreso y entrega): bloquea como la base (sesión sin uso 16 min), sale como el vigilante, desbloquea con el PIN de prueba y comprueba el mismo paso con lo capturado.

## Fricción (camino más corto, medido en `e2e/salidas.spec.ts`)

"Fila" = abrir al paciente en el censo (1 toque), como en la maqueta.

| Recorrido | Maqueta | Real |
|---|---|---|
| Salida del operado · alta | 4 | **4** (Fila → Marcar salida → Alta → Guardar) |
| Egreso de un listo para alta | 4 | **4** (Fila → Egresar → Por sus medios → Egresar) |
| Egreso con 1 pendiente abierto | 5 | **5** |
| No hay ambulancia → alta demorada | 4 | **4** |
| Defunción | 5 | **5** (Fila → Egresar → cambiar tipo → Defunción → Registrar) |
| Alta demorada | 3 | **3** (Fila → "¿No puede irse aún?" → causa) |
| Actualizar hoy | 3 | **3** |
| Cambio de cama | 4 | **4** (Fila → Más → Cambiar de cama → cama) |
| Tercer nivel | 7 · 1 escrito | **7 · 1 escrito** |
| A cargo de otro servicio | 7 | **7** |
| Entrega de guardia | 1 + portadas + pacientes + 1 | igual: "Siguiente" por portada y por paciente, "Cerrar entrega" |

## La ficha (autorizado por el coordinador; cambios mínimos en `_piso/Ficha.tsx`)

- **"Anular ingreso · quedan N minutos"** (`AnularIngreso`) bajo el siguiente paso mientras dure el plazo; al anular, aviso "Ingreso anulado" y datos frescos. Se muestra a quien abre la ficha dentro del plazo; la base solo deja anular a quien ingresó o al jefe (a los demás les responde el error). Si se quiere ocultar a los demás, hace falta saber en la ficha quién captura.
- **"¿No puede irse aún?"** bajo el botón "Egresar" (si no está ya en alta demorada): alta demorada en 3 toques. El mismo enlace sigue en la primera pantalla del egreso.
- **Marcar grave: un solo camino**, el embudo `/censo/[estancia]/grave`. Se quitó el modal propio de la ficha. "Quitar grave" quedó igual. La prueba de `censo-pantallas-2.spec.ts` se ajustó a ese camino (enlace → motivo de un toque → "Listo").

## Lo que la base no guarda (y por eso no se pregunta)

- **Hora estimada de la prealta**: la fija la base (24 h tras la salida de quirófano) y no se edita. La pantalla la dice; no la pregunta (la maqueta ofrecía elegirla).
- **Hora del egreso**: `fn_egresar_censo` usa la hora actual; no hay parámetro.
- **Unidad de destino del traslado** y **formato firmado del alta voluntaria**: no hay dónde guardarlos. No se preguntan (eran parte de la decisión pendiente 7 del REPORTE).
- **Cierre de la entrega**: no hay tabla; "Cerrar entrega" no deja registro (decisión pendiente 5: quién recibe).

## Fusión con foundation

`foundation` trajo su pantalla "Configurando el lector" (f1-lector-paddle). En conflicto (`LectorCartilla.tsx`, `EmbudoPiezas.tsx`) me quedé con la suya y quité mi porcentaje simulado de `EmbudoIngreso`; conservé las piezas nuevas del embudo (`SugerenciasTexto`, `ListaPortada`, `TarjetaLectura`). La muestra usa `CapaProceso progreso={42}`.

Después se fusionó `foundation` 1016abc (ronda 3, 0076–0079, sin conflictos) y luego `foundation` con f1-censo-pantallas-3 y f1-acceso (0080–0083). Único conflicto: el encabezado de Hoy en el piso (`HoyEnElPiso.tsx`), donde quedó lo de foundation ("Mi acceso") con mi enlace a `/hoy/entrega`. No escribí SQL.

## Capturas (`docs/capturas/f1-salidas/`)

390 claro y oscuro, 1440 claro: `01-salida-como-sale`, `02-salida-motivo`, `03-salida-hb`, `04-salida-resumen`, `10-egreso-como-se-va`, `11-egreso-ambulancia`, `12-egreso-pendientes`, `13-egreso-resumen`, `14-egreso-hecho`, `15-defuncion-resumen`, `70-entrega-portada`, `71-entrega-paciente` (con "Ver imagen"), `73-entrega-ver-imagen` (visor, imagen generada), `72-entrega-resumen`; 390: `20-alta-demorada`, `30-actualizar-hoy`, `40-cama`, `50-tercer-nivel-dia`, `60-otro-servicio-resumen`, `65-grave`. Lado a lado con la maqueta: `comparacion-390-{salida,egreso,entrega-portada,entrega-paciente}` y `comparacion-1440-{egreso,entrega-paciente}`. Las genera `e2e/capturas-salidas.spec.ts` con `CAPTURAS_SALIDAS=1` (abre la maqueta con su propio despachador `data-act`).

## Verificación

Tras la integración final (foundation con f1-censo-pantallas-3 y f1-acceso, 0001–0083, Supabase propio reiniciado):
- `npm run lint`, `npm run tipos`: limpios. `npm run pruebas`: 472.
- `BASE_REF=foundation npm run verificar`: migraciones, frontera y secretos en verde.
- `npm run build`: correcto.
- e2e completo, un trabajador, sin build en paralelo: **96 pasan, 12 omitidas (capturas), 1 inestable y 1 falla** (11.6 min). La que falló fue mi prueba nueva de bloqueo en el ingreso, por una aserción mía: buscaba en esa pantalla el nombre, que ahí no se muestra. La quité (la prueba ya comprueba el nombre con "Atrás"); después pasó 12 de 12 (`salidas-bloqueo` × 4). La inestable es `acceso.spec.ts:110` (abajo). Todas las de salidas (14) y la de `censo-pantallas-2` con el nuevo camino de grave pasan.
- Sin SQL mío: `bd:todo` no aplica. `bd.ts` no tuvo conflicto (es el de foundation) y la lista de `999` es la de foundation.

### La prueba de acceso que falla (no es de este lote; no toqué acceso)

`e2e/acceso.spec.ts:110` "volver a abrir el enlace en el mismo dispositivo reemplaza la sesión" falla 2 de cada 3 veces tras la fusión de la ronda 3 (antes pasaba). Causa reproducida con una prueba temporal (ya borrada): la prueba abre el enlace, ve Hoy en el piso y **de inmediato** abre el enlace otra vez. En ese momento siguen en vuelo los *prefetch* de los enlaces de Hoy (`/censo`, `/censo/ingresar`, `/hoy/entrega`) con la sesión anterior; cuando su respuesta llega después del segundo canje, las cookies de la sesión ya revocada pisan las nuevas y la siguiente petición va a `/sin-acceso`.
- Bloqueando **todos** los prefetch (`_rsc=`): 6 de 6 pasan.
- Bloqueando solo el de `/hoy/entrega` o solo los de `/censo`: sigue fallando (2/6 y 1/6). No depende de una ruta en particular.
- Con la ronda 3 las lecturas del piso pesan más (`censo_fila` trae laboratorios y adjuntos) y la ventana es más grande.
El arreglo es del proxy de acceso (no dejar que una respuesta con la sesión revocada reescriba las cookies de una sesión más nueva) o de la prueba (esperar a que Hoy termine de cargar antes de reabrir, como ya hace `entrarComoResidente`). Lo dejo al dueño de acceso. Tras la integración con f1-acceso **sigue fallando**: 3 de 10 corridas aisladas (`--repeat-each=10`), y en la corrida completa falló y pasó al reintento. No la arreglé ni la salté.

## Requiere decisión

La entrevista del 30-nov (`docs/decisiones/2026-11-30-entrevista-2.md`) no cambia estos flujos. "Hay que pedirla" se queda como lo hace la base: alta demorada.

1. ¿Se pregunta la **hora de la prealta** (y se agrega el parámetro a `fn_salida_operado`) o basta la de 24 h?
2. **Traslado y alta voluntaria**: ¿se guardan la unidad de destino y el formato firmado? Hace falta una columna o un pendiente en la base.
3. **Entrega**: ¿se registra quién entrega y quién recibe al cerrar?
4. **"Anular ingreso" en la ficha**: ¿se oculta a quien no ingresó (hoy la base lo rechaza con su mensaje)?
