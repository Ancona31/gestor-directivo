# f1-cierre-piso — cerrar el módulo de Piso antes de Quirófano

Rama local `f1-cierre-piso`, desde `foundation` (854c2bb, avance rápido). Sin push.
Migraciones **0215** y **0216** (rango reservado 0215–0224). Commits por punto (abajo).

No toqué lo de los otros dos escritores:

- ni ingreso, selector de cama, «En espera de cama», ocupación del tablero ni `app.censo_fila` /
  `app.censo_del_dia`;
- ni encabezados de la tabla, el panel Columnas, Configuración › Servicio o las etiquetas de
  «tercer nivel».

Roces posibles al integrar, todos chicos:

- `Censo.tsx`: solo la `celda` de la columna Estado (punto 1).
- `Tablero.tsx`: una condición por tarjeta, incluida la de Ocupación (punto 3).
- `capturas-salidas.spec.ts`: ya no fija el texto de la pregunta del envío (punto 7f).

## Commits

| # | Commit | Punto |
|---|---|---|
| 1 | `9ed3467` Cambiar estado desde el censo | 1 |
| 2 | `7dbc78a` Ficha: lectura que falla con «Reintentar» y una sola ficha montada | 2 |
| 3 | `ba6bf38` Tablero: cada tarjeta falla sola | 3 |
| 4 | `a0fd919` Grado y guardia en la ficha | 4 |
| 5 | `e41ceda` Teléfono: el aviso no se encima con el título | 5 |
| 6 | `1706406` Ajuste de la prueba del punto 2 | 2 |
| 7 | `c9a6b16` Hora real del egreso (0215) | 6 |
| 8 | `29e91fa` Ficha: el aviso de versión nueva sigue llegando (regresión del punto 2, la vio 7c) | 2 |
| 9 | `7a3cad6` Pruebas intermitentes (0216) | 7 |
| 10 | `8dc066b` Barrido: barra de la ficha en el teléfono, prealta, capturas | 8 |
| 11 | Capturas de salidas: textos de hoy en «Pasa a otro servicio» | 7f |
| 12 | Este reporte | — |

## 1. «Cambiar estado» desde el censo

**Causa.**

- El embudo «estado» no existía.
- «Más › Cambiar estado a mano» de la ficha llevaba a `/censo/<id>/estado`, que caía en
  `[embudo]` → «Próximamente».
- El estado solo cambiaba como efecto de otros embudos (salida, alta demorada, actualizar, egreso).

**Arreglo.** `/censo/[estancia]/estado` es un embudo real sobre `EmbudoPasos`/`PaginaSalida`
(maqueta `embudos-salida.html`, `FUN.estado`). Sin lógica nueva:

- **Reglas.** Las pone la base (`fn_cambiar_estado`).
- **Acción.** `cambiarEstadoAccion` solo valida la forma.
- **Deshacer.** `volverAEstadoAccion`, el mismo de alta demorada.

Cómo se ve:

- **Un toque** elige el estado y guarda (`unaPregunta`).
- **Opciones:** «Según su protocolo» (el semáforo decide entre recién ingresado y listo para
  programar), en evolución, prealta, listo para alta y alta demorada. No ofrece el estado actual.
  «Programado» no se elige: lo pone el calendario.
- **Motivo.** «En evolución» pide motivo: Complicación, Se agravó, Manejo médico u «Otro motivo»
  escrito. «Alta demorada» reusa las causas de su embudo.
- **Al guardar,** la pantalla «Hecho» tiene Deshacer.

Accesos:

- **Escritorio:** la celda del estado en la tabla es un enlace (un clic). El resto de la fila
  abre la ficha.
- **Teléfono y ficha** (inspector, hoja y Hoy en el piso): una línea visible «Recién ingresado ·
  Cambiar ›» bajo las alergias. Son 3 toques en total: fila, estado y opción.
- **Más › Cambiar estado a mano** ya funciona.

**Prueba.**

- `flujo-salidas.test.ts` (4 casos de `pasosEstado`/`planEstado`).
- `e2e/censo-cambiar-estado.spec.ts`:
  - teléfono: ≤ 3 toques, Deshacer vuelve a «en evolución» con su motivo, y «Otro motivo» escrito;
  - escritorio: desde la celda de la tabla, alta demorada con causa; al volver, la fila dice
    «Alta demorada».

### «Próximamente» encontrados (todos los de `src/`)

| Dónde | Qué era | Qué hice |
|---|---|---|
| Ficha › Más › «Cambiar estado a mano» → `/censo/<id>/estado` | acceso a un embudo no construido (el único «Próximamente» alcanzable desde la app) | construido y conectado (arriba) |
| `_piso/Proximamente.tsx`, mapa `EMBUDOS` | títulos de embudos que ya tienen ruta fija (ingresar, protocolo, actualizar, salida, egreso, programar, cama, tercer nivel, otro servicio, entrega): inalcanzables | mapa vaciado; la pantalla sigue para una dirección escrita a mano |
| `EmbudoProgramar`: «La fecha la asigna el jefe en el bloque de Quirófano (próximamente)» | función no construida: bloque de Quirófano | se deja |
| `censo/page.tsx` (comentario): vistas Tarjetas (pase de visita) y Tablero de la maqueta | funciones no construidas; no hay control visible en la UI | no construidas (ver abajo) |
| Selector de bloques: Quirófano, Administrativo e Indicadores | no aparecen hasta existir (sin etiqueta) | nada |

Tamaño estimado de lo no construido (lo decide el dueño):

- **Vista Tarjetas del censo** (pase de visita, una tarjeta por paciente con su siguiente paso):
  mediana, 2–3 días. Reusa las tarjetas de la entrega de guardia y `parrafosEntrega`.
- **Vista Tablero** (columnas por estado):
  - mediana, 2–3 días;
  - sin arrastrar: mover de columna abriría el embudo «estado» que ya existe;
  - con arrastre, +1–2 días (gesto, accesibilidad y Deshacer).

## 2. Ficha: errores de red y doble carga

**(a) Causa.** Las lecturas de la ficha usaban `.then` sin rechazo. Sin red, la acción del
servidor rechaza (no devuelve `{ok:false}`), y la parte se quedaba vacía o «Cargando…» para
siempre. Esas lecturas:

- historial de pendientes;
- fotos;
- laboratorios: el esqueleto «Cargando laboratorios»;
- adjuntos;
- carga para reasignar;
- registro: dentro de una transición, subía al límite de la ficha y la tumbaba entera.

**(a) Arreglo.**

- **Aviso en su lugar.** Cada lectura atrapa el rechazo y muestra `ErrorDeLectura`: «No se pudo
  leer …» con «Reintentar» (relee solo esa parte). Lo que vino con el censo sigue a la vista.
- **Regresión corregida** (`29e91fa`). Al atrapar el rechazo, el aviso «Hay una versión nueva»
  dejaba de enterarse de una acción inexistente (lo vio `censo-contraido` 7c). `sinRespuesta()`
  lo pide cuando el error es de un cliente desactualizado.

**(b) Causa.** `PanelFicha` pintaba las dos presentaciones en cualquier ancho:

- la hoja del teléfono, oculta con CSS en escritorio;
- el inspector, oculto con CSS en el teléfono.

Las dos leían historial y fotos.

**(b) Arreglo.** Solo se monta la del ancho actual (`useConsultaMedia("(min-width: 1024px)")`).
Mientras no se sabe el ancho (hidratación), ninguna.

**(b) Medido** (`e2e/ficha-lecturas.spec.ts`; llamadas por acción del servidor al abrir la ficha):

| | escritorio | teléfono |
|---|---|---|
| antes (build sin el cambio) | 2, 2 (historial y fotos dobles) | 2, 2 |
| después | 1, 1, 1 (historial, fotos y grado/guardia del punto 4) | 1, 1, 1 |

Estudios y labs: 1, 1, 1 antes y después; solo la pestaña visible cambiaba.

**Prueba.** `e2e/ficha-lecturas.spec.ts`:

- cada acción una sola vez, en escritorio y en teléfono;
- «sin red» (`route.abort` de toda acción): historial, laboratorios y fotos dicen «No se pudo
  leer…»;
- lo demás de la ficha se ve;
- cada «Reintentar» relee al volver la red.

## 3. Tablero del jefe: una lectura lenta no lo tumba

**Causa.** En `leerTablero`, `leerCensoCrudo` y `leerHoyEnElPiso` no tenían `catch`. La entrega
lanzaba. Un `statement_timeout` del censo (f1-siembra-demo) dejaba la pantalla entera en «No se
pudo cargar el tablero».

**Arreglo.**

- **Lecturas por separado.** Censo, Hoy en el piso y entregas se atrapan cada una; `fallas`
  dice cuál falló.
- **Armado con huecos.** `armarTablero` se llama con lecturas vacías (no lo toqué).
- **Cada tarjeta, su lectura:**
  - Ocupación y Carga por tratante: censo;
  - Graves y Pendientes del piso: Hoy en el piso;
  - Entrega de guardia: su tabla.
- **Aviso.** La tarjeta que falló dice «No se pudo leer … Tardó demasiado o no hubo conexión»
  con «Reintentar», en escritorio y en teléfono.
- **Encabezado.** No dice «N pacientes» si falta el censo.

**Prueba.** `jefatura/datos-tablero.test.tsx`, con lecturas simuladas, pinta el tablero con
`renderToStaticMarkup`:

- sin fallas;
- censo con `statement_timeout`: sin ocupación ni carga, con graves;
- Hoy sin red: graves y pendientes con Reintentar; la ocupación sale del censo;
- entrega que no se lee.

## 4. Grado y guardia de quien ingresó o es tratante

**Causa.** La ficha no decía quién ingresó (el dato venía en `ingreso.por`). El tratante temporal
(un residente) y «Quién / Lo pidió» del detalle de un pendiente solo mostraban el nombre.

**Arreglo.**

- **Lectura aparte.** `leerDetallesPersonalAccion` lee `personal_lista`, con la RLS de quien
  mira: «R2 · Guardia A» por residente. `useDetallesPersonal` la comparte entre fichas, con
  vigencia de 5 min. Si falla, solo el nombre.
- **Dónde se ve:**
  - Más › Datos: nuevo renglón «Ingresó: Residente Prueba Uno · R1 · Guardia A»;
  - Médico tratante, si es temporal: «R2 · Guardia A · temporal»;
  - detalle de un pendiente: «Quién» y «Lo pidió».
- **Lo que no cambia.** `censo_fila`.

**Prueba.** `e2e/ficha-grado-guardia.spec.ts`: el renglón «Ingresó» con el nombre y «R2 · Guardia
A».

No hecho: la columna «Médico tratante» de la tabla del censo. No muestra grado del temporal porque
es la zona de columnas del otro escritor y la lectura es `censo_fila`.

## 5. Teléfono: «Datos de prueba» encimado con el título

**Causa.** Dos defectos de `Pantalla`, reproducidos en WebKit (capturas `antes/390-*-desplazada-*`):

1. **Barra transparente.** La barra tomaba su material solo cuando el título grande ya había
   salido: en WebKit por IntersectionObserver; en Chromium, a los 48 px. A media desplazada, el
   título grande pasaba bajo una barra todavía transparente, debajo del aviso.
2. **Título encima del aviso.** Ya colapsado, el título de la barra se dibujaba sobre «Datos de
   prueba». La rejilla `1fr auto 1fr` desbordaba con el aviso y dos botones a 390 px.

**Arreglo.**

1. El material llega con el primer desplazamiento:
   - `cubierto = scrollY > 1` en `Pantalla`;
   - `animation-range: 0 12px` en Chromium, con línea de tiempo de desplazamiento.
2. La barra es flex:
   - los lados se reparten por igual (título centrado) sin bajar de su contenido;
   - el título se recorta («Hoy …») en vez de encimarse.

Revisado también:

- **Censo:** usa `Pantalla`; queda arreglado.
- **Tablero** del teléfono: no tiene barra fija.
- **Configuración** del jefe: solo la píldora del marco, sin solape.
- **Ficha** en el teléfono (`PantallaEmpujada`): el mismo defecto en menor grado, arreglado en el
  punto 8.

**Prueba.** `e2e/encabezado-telefono.spec.ts`, en WebKit (iPhone) y Chromium, niveles completo,
ligero y mínimo, en `/hoy` y `/censo`:

- a 24 px, el material de la barra tiene opacidad > 0.95;
- a 120 px, el título empieza después del aviso.

Contra el build anterior falla: opacidad 0.5.

## 6. Hora real del egreso (0215)

**Causa.** `egreso_en` la ponía el servidor al capturar (`fn_egresar`). Un egreso registrado tarde
alargaba la estancia (mapa-argus).

**Arreglo** (migración `0215_egreso_hora_real.sql`):

- **Hora de captura.** `estancias.egreso_capturado_en`:
  - la sella SOLO el disparador `estancia_egreso_sello`, con `greatest(now(), egreso_en)`;
  - el cliente no tiene `update` en la columna y el disparador manda sobre cualquier escritura;
  - check: la captura nunca antes del egreso.
- **Marca.** `estancias.egreso_registrado_despues` es una columna generada: el egreso se registró
  más de 1 min después de la hora declarada. Queda para los indicadores.
- **`fn_egresar_censo(..., p_egreso_en)`.** Reemplaza la firma anterior (sin sobrecarga ambigua
  para PostgREST):
  - nulo = «Ahora», la del servidor;
  - nunca futura (reloj del servidor) ni anterior al ingreso;
  - `registro_invalido` no se egresa por aquí: sigue por retirar o anular, y sigue excluido de
    todo;
  - devuelve `egreso_en`, `egreso_capturado_en` y `registrado_despues`.
- **`fn_deshacer_egreso`.** Base 0144, que reabre lo que cerró el egreso. El corte de las 07:00 y
  la reapertura se miden con la hora de CAPTURA. Si no, un egreso de las 06:30 registrado a las
  07:30 ya no lo deshacía quien lo capturó.
- **Embudo** (alta, defunción, traslado, alta voluntaria):
  - la hora va precargada en «Ahora» y no se pregunta: el caso común no suma toques; `salidas.spec`
    sigue en 4;
  - en el resumen, «Hora del egreso: Ahora · 13:40» se toca para elegir hace 30 min, 1 h, 2 h (solo
    las que no caen antes del ingreso) u «Otra hora»;
  - con «Otra hora», la ocurrencia más reciente que no sea futura: a las 07:30, «23:50» es ayer;
  - en defunción dice «¿A qué hora fue la defunción?»;
  - la pantalla «Hecho» dice «… · egresó hoy 12:40 · registrado después».
- **Documentación.** `mapa-argus.md` actualizado.

**Prueba.**

- **`supabase/tests/215_egreso_hora_real.sql`**, dos unidades:
  - privilegios y firma única;
  - «Ahora» sin marca;
  - futura, antes del ingreso y `registro_invalido` rechazados sin guardar nada;
  - tarde: hora real, captura `now()` y marca;
  - el historial de estados cierra en la hora real;
  - doble toque sin cambiar la hora;
  - el cliente no escribe la captura (42501);
  - deshacer con corte por captura;
  - la vecina no ve ni toca;
  - como dueño, el disparador manda y el check vale.
- **Pruebas que se ajustaron en su intención:**
  - `013` y `014` simulan «egreso de ayer» también en su hora de captura (apagan el disparador
    solo para eso);
  - `014` audita `egreso_capturado_en` junto a `egreso_en`/`egreso_tipo`;
  - `999`, con la firma nueva.
- **Unitarias:** `flujo-salidas.test.ts` (hora: relativas, otra hora, ayer, defunción). Los 4
  casos que fijaban la lista de pasos del egreso ahora incluyen «hora» precargada.
- **e2e:** `e2e/egreso-hora.spec.ts`:
  - caso común sin toques de más;
  - «Hace 1 h» guarda la hora real (±2 min), la captura aparte y la marca;
  - otra hora antes del ingreso: la base la rechaza con su motivo.

## 7. Pruebas intermitentes: causa real y arreglo

Reproducidas con la CPU limitada:

- con `Emulation.setCPUThrottlingRate` de Chromium;
- con 8–12 procesos ocupando los 4 núcleos;
- o con temporizadores atrasados.

| | Causa | Arreglo | Comprobado |
|---|---|---|---|
| a `censo-adjuntos:127` | Defecto real del producto. «Agregar otro» y los atajos del día (Hoy/Ayer) ponían el foco con `setTimeout(0)`; con el hilo principal ocupado llegaba tarde y le quitaba el foco al campo donde ya se escribía: el valor caía en el nombre o en Hb. | `CapturaBateria`: el foco pendiente se aplica en un `useLayoutEffect`, en el mismo cuadro del toque. | `e2e/labs-foco.spec.ts`: atrasa a 400 ms los temporizadores de 0 ms. Contra el build anterior falla («ng/mL» terminaba en Hb); después pasa. `censo-adjuntos` pasa. |
| b `acceso-seguridad:116` | Defecto real del producto, en dos partes. (1) «Ahora no» en Proteger mandaba a `/inicio`, que reenvía a `/hoy` con una redirección del cliente después de «load»: navegación tardía. (2) `fn_estado_sesion` marcaba actividad en CADA petición del personal, también en las precargas de Next y en la lectura GET de `/api/actividad`. Una de esas peticiones en vuelo cuando la prueba vencía la sesión hacía su `upsert` después y la rejuvenecía. Se vio con el registro de peticiones bajo carga: `GET /hoy`, `/api/actividad` y precargas hasta 1.1 s después de `networkidle`. En la vida real: un teléfono con la app abierta se podía «despertar» sin que nadie lo tocara. | Proteger va directo a su destino (`destinoTrasCanje`). **0216:** `fn_estado_sesion(p_marcar boolean default true)`; el proxy pasa `false` en precargas (`Next-Router-Prefetch` / `Sec-Purpose`) y `/api/actividad` GET también; el latido POST y las navegaciones y acciones siguen marcando. | `supabase/tests/216_…sql`, dos unidades. La prueba 116 y su réplica con CPU ×6 y 8 procesos: 10 de 10. |
| c `censo-contraido:371` | De la prueba. La app recarga sola 1.2 s después del aviso (`AvisoVersionNueva`); bajo carga la recarga llegaba antes de mirar el aviso o antes de empezar a esperar el «load» (15 s en vano). | La prueba retiene la navegación de la recarga hasta mirar el aviso (la página vieja sigue a la vista) y espera el «load» desde antes de soltarla. | Pasa (también tras la regresión del punto 2, ya corregida). |
| d `lector-configurando:46` | En parte defecto real del producto. Sin service worker al mando (la prueba lo bloquea; en la vida real, la primera visita antes de que se active, o Safari privado), Tesseract volvía a bajar por URL los ~6 MB que la preparación ya había bajado: el doble en la primera lectura y otra completa tras recargar. Visto en la traza: `worker.min.js`, núcleo e idioma pedidos 3 veces. Con la máquina cargada, tres descargas (18 MB) más dos OCR pasaban de los 2 min. | `motor-tesseract.ts`: Tesseract arranca con los bytes ya bajados o leídos de la caché, como blob. El núcleo lleva `#…js` para que lo tome como archivo; el idioma, `#` para que su ruta caiga en el fragmento. | La prueba pasó de 18 s a 11 s sin carga; `lector-cartilla` y el embudo de ingreso pasan. |
| e `regla-privilegiado.test.mjs` | De la prueba. La primera `lintText` carga toda la configuración de ESLint (eslint-config-next, analizador de TypeScript): 9.4 s con 10 procesos ocupando la CPU, contra un plazo de 5 s por caso. | Se carga una sola vez en un `beforeAll` con su propio plazo (120 s); cada caso conserva sus 5 s. | Con la misma carga, la versión anterior falla y la nueva pasa (16/16). |
| f `capturas-salidas` | Textos que ya no existen. El envío ahora pregunta primero la unidad de destino; la entrega termina en «Guardia X entrega a Guardia Y» con «Entregar guardia», no en «Entrega completa». Además «Medicina Interna» ahora es «Medicina interna» (catálogo) y «Sigue en su cama» es «Conserva su cama». | Exige el paso del envío sin fijar su texto (lo renombra el otro escritor), espera «Entregar guardia» y usa los textos de hoy, como `salidas.spec`. | 4 de 4 pasan. |
| g filtro `AbortError` (`censo-contraido`) | Ya no hace falta: `navegacion-transicion.tsx` atrapa `ready`, `finished` y `updateCallbackDone` desde 611bf5e. | Quitado; la prueba «abrir y cerrar sin esperar» exige cero errores. | `censo-contraido` en Chromium y WebKit pasa. |

## 8. Barrido final de Piso

`e2e/capturas-cierre-piso.spec.ts` (`CAPTURAS_CIERRE=<carpeta>`, semilla local) recorre:

- **Residente:** Hoy, Censo, ficha (Resumen, Estudios y labs, Más), Cambiar estado, Ingresar y
  Entrega.
- **Médico de base:** Hoy, Censo y la ficha.
- **Jefe:** Tablero, Configuración, Servicio, Censo, Hoy y la ficha.

Cubre:

- 1440 (Chromium) y 390 (WebKit, iPhone 15), claro y oscuro;
- a 390, el encabezado a 24 y 60 px de desplazamiento y en los niveles ligero y mínimo;
- errores de consola por pantalla.

Capturas: `docs/capturas/f1-cierre-piso/antes/` (390, antes del punto 5) y `despues/` (todo).
Revisadas.

**Corregido aquí:**

- **Barra de la ficha en el teléfono** (`PantallaEmpujada`):
  - el material se desvanecía desde el 70 % de su alto y llegaba hasta los 30 px de
    desplazamiento;
  - las pestañas de la ficha se leían bajo «‹ Censo» y el nombre;
  - ahora cubre la barra entera, se desvanece debajo y llega en 8 px.
  - En Chromium se ve el vidrio desenfocado. En las capturas de WebKit se ve translúcido: el WebKit
    de Playwright en Linux no pinta `backdrop-filter`. En el iPhone sí desenfoca.
- **«Prealta»** en Cambiar estado suponía una cirugía: ahora «A las 24 h pasa sola a «listo para
  alta»».
- **Puntos 1–5:** lo de arriba.

**Visto y sin defecto:**

- tablero, Configuración y Servicio a 1440 y 390;
- ficha Estudios y labs (labs, fotos, documentos);
- entrega;
- embudo de estado y de ingreso;
- estados vacíos con mensaje («Sin laboratorios capturados.», «Sin estudios ni documentos»).

**Consola:** cero errores en Chromium. En WebKit, una vez para el jefe a 390, «Fetch API cannot
load …/api/actividad due to access control checks». Es la lectura de estado cancelada por la
navegación de la prueba; está atrapada en el código, y WebKit la informa igual. No lo traté como
defecto.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | limpio |
| `npm run tipos` | limpio |
| `npx vitest run --maxWorkers=2` | 68 archivos, 750 pasan |
| `npm run build` | compila |
| `BASE_REF=foundation npm run verificar` | migraciones en orden, frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=cierrepiso npm run bd:todo` | 53 ✓, 0 ✗ (incluye 215, 216 y 999) |
| `scripts/bd-reloj.sh` 2026-12-01 07:05 · 00:10 · 2026-12-31 23:50 | las tres ✓ (162 ✓) |
| `src/tipos/bd.ts` | regenerado con la CLI 3.4.0 desde mi Supabase con 0215–0216; solo cambian `fn_egresar_censo`, `fn_estado_sesion` y las dos columnas nuevas |
| e2e completa (`npx playwright test --workers=3`; Chromium y WebKit dentro de sus pruebas; mi Supabase) | **214 pasan, 0 fallan, 74 saltadas**: las de capturas, sin su variable, y las de primer arranque |
| `CAPTURAS_SALIDAS=1` (punto 7f) | 4 de 4 pasan; las capturas de `f1-salidas` no se reemplazaron (restauradas) |
| `CAPTURAS_CIERRE=despues` | 4 de 4 pasan |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 saltadas (las de «sin INSTALACION_CODIGO», por diseño) |

Supabase propio:

- proyecto `gd-cierrepiso`, API 56821, base 56822;
- carpeta `scratchpad/cierrepiso/supabase`;
- app en `E2E_PUERTO=3271`.

## Requiere decisión

1. **Aviso «Datos de prueba» en la barra del teléfono.** Con el aviso y dos botones, el título
   colapsado se recorta a «Hoy …» (ya no se encima). ¿Se quita del teléfono (en escritorio va en
   la barra lateral) o se deja solo el ícono?
2. **Celda del estado como acceso directo** (escritorio, 1 clic). ¿Se queda así o solo desde la
   ficha? Si el escritor de columnas reordena, la celda conserva el enlace.
3. **Hora real del egreso:**
   - umbral de «registrado después» (hoy 1 min);
   - ¿se muestra la marca en «Egresos de hoy» del censo o en la entrega? No toqué
     `censo_fila` ni la entrega;
   - ¿hay un límite hacia atrás? Hoy solo el ingreso;
   - los egresos anteriores a 0215 quedan sin hora de captura y sin marca (no se inventa).
4. **Actividad de la sesión (0216).** Las precargas y la lectura de estado ya no cuentan como uso:
   un teléfono abierto sin tocar se bloquea a los 15 min aunque la app precargue. Es lo que dice el
   bloqueo por inactividad; confirmar.
5. **Grado y guardia en la tabla del censo:** el tratante temporal en la columna «Médico
   tratante». Es zona de columnas y de `censo_fila`; no lo hice.
6. **Vistas Tarjetas y Tablero del censo:** tamaño arriba (sección 1).
