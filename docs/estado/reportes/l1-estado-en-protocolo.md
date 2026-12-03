# l1 · «Recién ingresado» caduca, candado de alta y estados automáticos

Rama `l1-estado-en-protocolo` (desde `origin/foundation` a9cdae7). Migraciones 0420–0422.

Pedido de Ángel (staging, 3 dic): «el recién ingresado no dure más de un día… más de 12 horas ya
no debe ser recién ingresado; después, según lo que le falte: completar protocolo, o listo para
programar». Durante el trabajo llegaron, por el coordinador, dos decisiones más de Ángel que esta
rama también cierra: el **candado de alta** (defecto grave: «Cambiar estado a mano» dejaba «listo
para alta» a un recién ingresado que debía todo su protocolo) con «Alta voluntaria» a la vista, y
**quitar «Cambiar estado a mano»**: todos los estados cambian solos.

## 1. Regla exacta

| Estado | Qué lo dispara | Dónde vive |
|---|---|---|
| Recién ingresado | protocolo incompleto y **< 12 h** desde `ingreso_en` | guardado `recien_ingresado` |
| Completar protocolo | lo mismo con **≥ 12 h** (a las 12 h exactas ya no es recién) | **al leer** (`estadoVisible`) |
| Listo para programar | semáforo verde, sin fecha | guardado (app.recalcular_estado al capturar + tarea de cada hora, 0152) |
| Programado | fecha de cirugía | guardado (calendario) |
| En evolución | ya se operó (salida del operado) o manejo conservador (sin protocolo / «Sin protocolo» / «se va sin operarse») | guardado por la acción |
| Prealta | salida del operado «prealta»; a las 24 h de la salida de quirófano es listo para alta | al leer + tarea de 15 min ya existente (0017) |
| Listo para alta | «Ya puede irse» en «Actualizar hoy» (con candado) o salida del operado «alta» | guardado por la acción |
| Alta demorada | listo para alta por más de `alerta_listo_alta_dias` (de fábrica 1 día = **24 h**; 23 h 59 → listo, 24 h 01 → demorada); la prealta vencida cuenta desde que venció | **al leer** (`altaDemoradaDesde` / `app.estado_vigente`); la causa, si se anota, se guarda |

- Umbral de 12 h por servicio: `banderas.censo.recien_ingresado_horas` (entero 1–48; fuera de rango
  o de otro tipo, el de fábrica). Llega en `app.config_censo` → `ConfigCenso.recien_ingresado_horas`.
  No hay pantalla para cambiarlo (no hay escritura directa de banderas, 0254): de fábrica 12.
- Umbral de la alta demorada: el que ya existía, `alerta_listo_alta_dias` (antes solo hacía
  parpadear el «listo para alta»); ahora es el umbral del estado. La entrega de guardia usa el del
  servicio de la sesión.
- Las horas son transcurridas (no dependen de la zona horaria); en SQL, `now()`; en la app, el
  `ahora` de la lectura. Ningún `'America/Merida'` nuevo (verificar:aislamiento ✓).

## 2. Opción elegida y por qué: **estado derivado al leer** (opción b)

`en_protocolo` existe solo en TypeScript (`EstadoVisible = EstadoEstancia | "en_protocolo"`); la base
sigue guardando `recien_ingresado`. Razones:

1. Más de veinte funciones SQL razonan con `estado in ('recien_ingresado','listo_para_programar')`
   (semáforo, «Programar», vencimiento de laboratorios, requiere protocolo, salidas…). Un valor nuevo
   del enum obligaba a tocarlas todas, con riesgo y sin ganancia.
2. Sin tarea de reloj: el cambio ocurre en el instante en que se lee, igual que ya ocurría con la
   prealta vencida (`estadoEfectivo`). Nada que falle a medias.
3. El historial de estados no se llena de filas espurias: el paso del tiempo no escribe.
4. La misma regla para todas las superficies: `estadoDelPaciente` (reglas.ts) la usan el censo
   (`armarCenso` → `PacienteDelCenso.estadoEfectivo`, ahora `EstadoVisible`) y la tarjeta de la
   entrega; en SQL, `app.estado_vigente` / `app.alta_demorada_desde` (0422) para lo que agrupa en la
   base.

Lo que se manda a la base siempre es el estado guardado: `estadoGuardado("en_protocolo") =
"recien_ingresado"` (deshacer, embudos).

**Estado manual.** «Cambiar estado a mano» se quitó (ver §4). `estado_manual` queda como «lo fijó
una acción». Las estancias que hoy tienen fijado a mano un estado de salida (prealta, listo para
alta, alta demorada) **con el protocolo abierto y sin operarse** —el defecto— vuelven a recién
ingresado (0422 §5; una fila más en el historial, nada se borra). Las demás conservan su estado.
Un «listo para programar» fijado a mano no existe (no se podía elegir).

## 3. Candado de alta (0421)

- `app.protocolo_pendiente(e)`: sin cirugía realizada y con algún pendiente del protocolo abierto
  (laboratorios, ¿ya se tomaron?, ECG, Rx de la lesión, tele de tórax, VPO, VPA, TSH), en cualquier
  fase en que esté el pendiente (compatible con los pendientes en dos tiempos de i1).
- Disparador `candado_alta_sin_operarse` (BEFORE UPDATE OF estado): entrar a listo para alta,
  prealta o alta demorada desde otro estado con el protocolo pendiente → P0001 (hint
  `protocolo_abierto`). Vale por cualquier camino (actualización «Ya puede irse», alta demorada,
  «sin ambulancia» del egreso…). Moverse entre esos tres no se revisa (la tarea de prealtas no puede
  romperse).
- `app.fn_se_va_sin_operarse(estancia, motivo)` (`manejo_conservador` · `alta_voluntaria` ·
  `traslado`): cierra los pendientes del protocolo como cancelado / `no_aplica` con nota «Se va sin
  operarse: <motivo>», `datos.sin_cirugia`, quién y cuándo; `requiere_protocolo = false`; si estaba
  en el tramo prequirúrgico, en evolución con ese motivo. Sin protocolo pendiente, no cambia nada.
- `app.fn_deshacer_sin_operarse(estancia)`: reabre (reapertura encadenada) los de ese último cierre,
  vuelve a pedir protocolo y, si seguía en el «en evolución» que puso el cierre, a recién ingresado.
- Pantalla: «Ya puede irse» (Actualizar hoy), «Alta demorada» y egreso de «Alta» preguntan
  «¿Por qué se va sin operarse?» cuando hay protocolo pendiente. Manejo conservador sigue con lo
  pedido; alta voluntaria y traslado cierran el protocolo y abren el egreso con ese tipo. En el
  egreso por alta voluntaria/traslado el protocolo se cierra solo con ese motivo (no se pregunta
  pendiente por pendiente). Si lo pedido falla después del cierre, se reabre (mejor esfuerzo).
  «Deshacer» deshace lo pedido y luego reabre el protocolo.
- El egreso mismo no lo revisa la base: ya obliga a decidir cada pendiente abierto («Al egreso: …»
  con quién y cuándo) y los egresos pasados se cargan directo (semilla, pruebas). La pantalla pide
  el motivo antes.
- **Alta voluntaria en «Más»** de la ficha: `/censo/<id>/egreso?tipo=alta_voluntaria` (tipo ya
  elegido; «Cambiar tipo de egreso» disponible). Sigue dentro de «Egresar».

## 4. Estados automáticos (0422)

- Se quitó «Cambiar estado a mano» para **todos los roles**: ni en «Más», ni en la línea del estado
  de la ficha, ni en el chip del censo; la ruta `/censo/<id>/estado` dice «El estado cambia solo».
  Se borraron `EmbudoEstado`, `pasosEstado`, `planEstado` y `cambiarEstadoAccion`.
  Lo que ofrecía hasta hoy (para cualquiera con sesión de captura: residente, médico de base,
  jefe): «Según su protocolo», En evolución (motivo), Prealta, Listo para alta, Alta demorada
  (causa); no ofrecía «Programado» ni el estado actual.
- `app.fn_cambiar_estado` ya no permite el cambio libre: «listo para alta» y «prealta» solo por su
  acción (salida del operado, «Ya puede irse», ingreso posquirúrgico) o al deshacer en los 10 minutos
  siguientes; «listo para programar» nunca (lo decide el protocolo). Quedan en evolución con motivo
  (traslado, ingreso posquirúrgico), alta demorada con causa («¿Por qué no se ha ido?», «sin
  ambulancia») y «según su protocolo» (recalcula). Primera línea: el servicio de la sesión.
- «Actualizar hoy» también para quien ya puede irse (prealta, listo, alta demorada): ofrece Sigue
  igual / Mejoró / **Empeoró**, y «Empeoró» lo regresa a en evolución («Empeoró (actualización
  diaria)»). `fn_anular_actualizacion` ahora también deshace «Ya puede irse» y, si la actualización
  cambió el estado, devuelve el anterior (con su motivo). En la ficha, bajo «Egresar»: «¿Por qué no se
  ha ido?» (o «¿No puede irse aún?» antes de las 24 h) y «¿Empeoró? Actualizar hoy».
- **Días-cama perdidos** (definición nueva, documentada): horas guardadas en alta demorada (como
  antes) **más**, si es la automática, las horas desde que se cumplió el umbral. Mismo cálculo en el
  censo (`horas_alta_demorada`), Hoy en el piso («Altas detenidas», con causa solo si se anotó; «Por
  egresar» ya no incluye a los demorados) y la entrega de guardia (secciones «Amanecieron en alta» y
  «Egresos detenidos»). El tablero toma «Altas detenidas» de Hoy en el piso.

## 5. Superficies revisadas

| Superficie | Cómo queda |
|---|---|
| Censo · chip | `ChipEstado` con `en_protocolo`: amarillo del semáforo («le falta algo»), ícono portapapeles, texto `--color-amarillo-texto` (contraste AA) e ícono oscuro sobre el mosaico; `corto` → «En protocolo». Sin enlace (ya no cambia a mano) |
| Censo · filtro por estado, orden, grupos del teléfono | `ORDEN_ESTADO`/`NOMBRE_GRUPO_ESTADO` únicos (vista.ts; Censo.tsx ya no tiene copia): recién → completar protocolo → listo… Filtro con «Recién ingresados» y «Completar protocolo» por separado; filtro de columna por etiqueta |
| Censo · semáforo junto al chip | también para `en_protocolo` |
| Ficha | línea del estado (texto), «Más» sin cambio manual y con «Alta voluntaria»; siguiente paso sin cambio («Completar protocolo · faltan N») |
| Resumen de piso (Ahora, Requiere atención, Les falta algo) y tablero (por programar) | usan `siguientePaso`/programación, no la etiqueta: sin cambio. Altas detenidas con la regla nueva |
| Entrega de guardia | `TarjetaEntrega` con `estadoDelPaciente` (umbral de fábrica: la entrega no trae la configuración) y chip corto («En protocolo», cabe en la fila de chips); secciones SQL con `app.estado_vigente` |
| Impreso del censo | solo el texto: «Completar protocolo» (y alta demorada automática como «Listo para alta, demorado»); los grupos del impreso no son por estado; en gris se lee igual |
| Aterrizaje tras ingresar / embudo de protocolo | «Completar protocolo» cuenta como protocolo pendiente; «Queda como: …» con la regla de 12 h |
| Ocupación y fotos | no usan el estado (revisado: `app.ocupacion_*`, `tomar_fotos_ocupacion*`) |
| Contadores | «Por programar»/«Por egresar» con el estado efectivo (sin cambio) |

## 6. Mediciones de `app.censo_filas` (demo, 42 renglones, Postgres local)

Antes = la rama sin 0420–0422; después = la rama. 30 llamadas tras una de calentamiento, 4 rondas
alternadas: mediana antes 35.5 · 43.4 · 36.6 · 42.1 ms; después 38.0 · 30.1 · 33.8 · 36.7 ms (mismo
orden de magnitud; la diferencia es ruido). Lecturas de pantalla (`scripts/demo.sh lecturas`, 3
rondas): censo_del_dia 113–174 → 127–142 ms; hoy_en_el_piso 54–75 → 54–80 ms; entrega_de_guardia
44–53 → 46–81 ms. Una primera versión (umbral leído por fila con `app.config_censo` y funciones con
`set search_path`, que Postgres no incrusta) sí degradaba (+7 ms en censo_filas, entrega 160 ms):
se corrigió con expresiones puras sin SET (se incrustan) y el umbral una vez por lectura.
La prueba 230 (equivalencia) se ajustó a propósito: sus copias «anteriores» llevan el mismo cambio
de 0422 (marcado), y sigue comparando todo lo demás byte a byte, también sobre la demo.

## 7. Demo

Sin re-sembrar (el estado es derivado). Con la demo: 13 «Completar protocolo», 10 listos para
programar (guardados; con semáforo no verde se ven recién/completar), 7 recién ingresados (los de
las últimas 12 h), 7 en evolución, 2 programados, 1 prealta, 1 listo para alta, 1 alta demorada.
`retirar.sql` sin cambios (no se cambiaron datos de la demo).

## 8. Otros estados que persisten sin sentido temporal (no se cambiaron)

- **Programado** con la fecha ya pasada y sin cirugía realizada ni suspendida sigue «Programado».
- **Listo para programar** no tiene caducidad visible (sí el reloj de la meta y el vencimiento de
  laboratorios, que lo regresa a protocolo).
- **En evolución** solo parpadea a los 3 días (`alerta_en_evolucion_dias`); «Sin actualizar hoy» lo
  marca a diario.
- **Grave** (bandera) no caduca: se quita a mano.
- «A cargo de otro servicio» sin respuesta: la presión es la actualización diaria.

## 9. Verificación (resultados reales)

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run pruebas` 99 archivos / 1027 pruebas ✓ ·
  `BASE_REF=origin/develop npm run verificar` ✓ · `npm run formato:verificar` ✓ · `npm run build` ✓.
- `BD_LOCAL=l1_estado npm run bd:todo` 88/88 ✓ · `supabase:probar` (Supabase local, base recién
  reiniciada) 88/88 ✓ · `tipos:bd:verificar` ✓ (CLI 3.4.0, public y app).
- `bd:demo:probar` ✓ (incluida la 230 sobre la demo) y con reloj (`bd-reloj.sh`, acción demo) a las
  07:02, 07:47 y 00:10 ✓.
- E2E completa en Chromium (`--trace off`): 305 ✓, 127 omitidas (las de siempre: WebKit/condiciones),
  1 ✗ `censo-impreso.spec.ts` «chromium, escritorio…» por una petición de vista previa de más
  (4 en vez de 3) con la máquina cargada; sola pasa 3 de 3 (`--repeat-each 3`), y es del modal de
  impresión (no tocado aquí). Después del último ajuste: `estados-automaticos`, `salidas`,
  `embudos-cortos` y `censo-impreso` de nuevo: 35 ✓ (más la misma intermitente).
Pruebas nuevas: `src/lib/dominio/censo/estado-visible.test.ts` (1 h, 11 h 59, 12 h, 12 h 01, 3
días; 23 h 59 / 24 h 01 de listo; prealta), `flujo-salidas.test.ts` (candado, egreso, alta
voluntaria, actualizar a quien ya puede irse), `supabase/tests/421_estado_en_protocolo.sql` y
`422_estados_automaticos.sql` (dos unidades; la vecina no ve ni toca), `e2e/estados-automaticos.spec.ts`.
Pruebas SQL ajustadas con justificación: 013, 016, 040, 044, 340 (cambiaban a listo para alta /
prealta a mano o con el protocolo abierto) y 230 (equivalencia, arriba). E2E: se borró
`censo-cambiar-estado.spec.ts` (la función ya no existe); `apoyo/salidas.ts` pone listo para alta con
«Ya puede irse».

## 10. Preguntas para Ángel

1. ¿12 h transcurridas, o «al empezar el día siguiente» (corte de las 07:00)? Hoy: 12 h; quien
   ingresa a las 23:00 es «recién ingresado» hasta las 11:00.
2. Un recién ingresado de más de 12 h **con el protocolo completo pero no operable** (semáforo rojo:
   Hb baja, glucosa alta) se ve «Completar protocolo» y su siguiente paso dice «Resolver lo que impide
   operar». ¿Quiere otro nombre para ese caso?
3. ¿Quiere poder ajustar las 12 h (y las 24 h de la alta demorada) desde Configuración › Servicio?
   La base ya lo admite por servicio; falta la pantalla.
4. Pacientes en evolución puestos a mano antes de hoy («Se agravó», «Complicación») con protocolo
   pendiente y sin operar: se respetaron. ¿Los regresamos a «Completar protocolo»?
5. «¿No puede irse aún?» (antes de las 24 h) sigue guardando alta demorada con su causa en ese
   momento. ¿Lo dejamos, o la causa se anota pero el estado espera a las 24 h?
