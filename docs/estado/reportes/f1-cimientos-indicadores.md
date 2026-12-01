# f1-cimientos-indicadores — lo que Piso guarda para poder calcular indicadores

Rama local `f1-cimientos-indicadores` (sin push), desde `foundation` con los documentos de
`f2-indicadores-base`; al llegar la auditoría de cierre de Piso se volvió a fusionar `foundation`
(avance rápido hasta `d4a4610`, que ya trae Egresos de hoy 0221 y «No se entregó» 0222).
Migraciones nuevas **0240–0245** (`BASE_REF=origin/develop node scripts/verificar-migraciones.mjs`:
en orden). No se construyó el bloque de Indicadores: solo lo que Piso necesita guardar o definir
para calcularlos después. No se tocó el embudo de ingreso, ni `app.censo_fila`/`app.censo_del_dia`,
ni grants o políticas de `estancias`, ni `fn_egresar`.

## Commits

| Commit | Punto | Qué |
|---|---|---|
| `34af5bc` | 5 | Umbral oficial del indicador de espera en urgencias, aparte del aviso (0241) |
| `f9b99ec` | 4 · cierre 11 | Días de estancia y guardias en la zona de la unidad (0240, 0245); verificador |
| `bba7a1d` | 3 · cierre 4, 5, 6 · base de 1 | Esperas de cama por tramo, con origen y fin en la hora del evento (0242) |
| `57e2b7f` | 2 · cierre 9 | Una sola definición de ocupación, en la base (0243), y las pantallas la leen |
| `3b883bd` | 1 | Foto diaria de ocupación, automática, servicio por servicio (0244); tipos regenerados |
| `aac45eb` | — | Formato (Prettier) de los archivos de 0243 y del verificador |
| (último) | — | Este reporte (y su actualización tras fusionar `foundation` en `c58564f`) |

Los commits intermedios no se verificaron uno por uno (la lista blanca de 999 entra con el de la
foto); la verificación de abajo es la del árbol final.

## Por hallazgo

Numeración de `docs/indicadores/auditoria-piso-urgencias.md` («I-n») y de
`docs/auditoria/2026-12-01-cierre-piso.md` («P-n»).

### I-1 · La llegada a urgencias solo se guarda si se queda sin cama — **base lista, sin tocar el embudo**
- Hecho: `app.registrar_llegada_urgencias(estancia, llegada, aproximada)` (0242) guarda la espera
  del ingreso **ya cerrada**: `desde = llegada` (o el ingreso, marcada aproximada), `hasta = ingreso`,
  `cierre = cama` (u `otro_servicio` si su cama es de otro servicio), `origen = ingreso`. Valida: no
  después del ingreso, no más de 72 h atrás, una sola por estancia, solo con cama (sin cama ya existe
  su espera). Security definer, servicio de la sesión, sin grant: la llamará el embudo de ingreso
  cuando el dueño lo decida. `app.llegada_urgencias` la lee (ahora por `origen = 'ingreso'`).
- Prueba: `242_esperas_por_tramo.sql` §5 (llegada hace 20 h con cama 103 → `llegada_urgencias`,
  duración 19 h; segunda vez rechazada; «no se sabe» aproximada; la vecina no puede).

### I-2 · Umbral del indicador ≠ umbral del aviso — **hecho**
- `app.umbral_indicador_espera_urgencias(servicio)` (0241): tipo de hospital → 12/8 h; sin tipo,
  nivel de la unidad (2 → 12, 3 → 8). No lee el ajuste del jefe. `app.umbral_espera_cama` (aviso)
  sin cambio.
- Prueba: `240_zona_umbral_guardias.sql` §2 (sin tipo 12 con aviso 8; aviso a 6 → indicador 12;
  UMAE → 8 aunque el aviso esté en 24; nivel 3 sin tipo → 8; la vecina da null).

### I-3 · Sin historia para la ocupación del mes — **hecho: foto diaria automática**
- `public.fotos_ocupacion` (0244): servicio + fecha (único con servicio), zona de la unidad,
  `medida_en`, `en_curso`, `origen` (`foto`/`reconstruida`), `aproximado` (lista de columnas),
  camas censables y fuente, pacientes y su desglose (cama propia, fuera con cama guardada, cama fuera
  del catálogo, prestadas, a cargo de otro, a cargo de otro conservando su cama, esperando cama,
  fuera con cama liberada), carga real, camas propias ocupadas, ingresos, egresos por tipo, egresos
  del mismo día (y de ellos en cama propia) y días-paciente (= carga real a las 24:00 + egresos del
  mismo día). RLS activa y forzada: solo el jefe de su servicio lee; sin insert/update/delete para
  `authenticated` ni `service_role`; disparador: no se borra, no cambia de día ni servicio, una foto
  cerrada no cambia. Exenta de auditoría con motivo (cálculo derivado, se rehace cada hora).
- `app.tomar_fotos_ocupacion()` por pg_cron cada hora (minuto 4): servicio por servicio, cada uno en
  su bloque (`exception when others` → aviso, sigue); rehace el día en curso con el estado de AHORA
  (coincide con el tablero), cierra los días que faltan (hasta 31 atrás, desde el primer ingreso) con
  el estado a las 24:00 locales: `foto` si se toma en las 2 h siguientes, `reconstruida` con su lista
  de aproximados si no. Idempotente.
- `app.fn_reconstruir_fotos_ocupacion(desde, hasta)`: solo el jefe, servicio de la sesión, solo días
  terminados, ≤ 400 días; no toca fotos cerradas, rehace reconstruidas.
- Lo reconstruido exacto (de la historia): a cargo, esperando (esperas), fuera sin cama (salidas),
  a cargo de otro (pendiente con sus horas), ingresos, egresos. Aproximado (dato de hoy): la cama de
  cada paciente (propia/prestada/catálogo), camas censables.
- Prueba: `244_foto_diaria_ocupacion.sql` (tres unidades: fábrica, Tijuana y una con la zona rota que
  falla sola; cierra el día que quedó «en curso»; la de hoy = `app.ocupacion_servicio`; días-paciente
  con un ingreso-egreso del mismo día; ayer y anteayer a las 24:00; idempotente; RLS; reconstrucción
  por jefe A sin tocar a B y viceversa; sin depender de la hora del día).
- Demo: no hizo falta sembrar fotos. En staging la tarea, en su primera corrida, reconstruye los
  últimos 31 días sola; `supabase/demo/EJECUTAR` no cambió.

### I-4 · El fin de la espera es la hora de captura — **hecho** (= P-4)
- Al cerrar por egreso, `hasta = least(ahora, egreso_en)`; al salir de la unidad, la hora declarada
  de la salida. Las cerradas por egreso con fin posterior al egreso se corrigieron en la migración.
  `cierre_registrado_en` guarda cuándo se registró.
- Prueba: 242 §1 (5 h esperando, egreso declarado hace 3 h → fin hace 3 h, 2 h de espera; antes 5 h)
  y §3 (salió hace 4 h, capturado ahora → fin hace 4 h).

### I-5 · Salir y volver juntaba dos esperas — **hecho**
- Regresar sin cama abre un tramo nuevo (`origen = regreso_fuera`, `continua_de` = el tramo cerrado
  al salir, mismo lugar). El tramo fuera queda excluido y la cadena es consultable. Lo que el usuario
  ve («URG · Pasillo 1 · 19 h», `~`) sigue contando desde el inicio de la cadena (`espera_cama_json`
  usa el inicio; anotar la hora corrige el inicio, como antes). Deshacer la salida reabre el mismo
  tramo; deshacer el regreso deja su tramo en cero.
- Tramos viejos (reabiertos antes de 0242, con el tiempo fuera adentro): `app.espera_tiempo_fuera`
  y `app.espera_duracion` lo descuentan con las salidas.
- Prueba: 242 §3 y §6; 182 §3 actualizada (cambio pedido).

### I-6 · Esperas que no son de urgencias mezcladas — **hecho**
- `esperas_de_cama.origen`: `ingreso` | `regreso_fuera` | `regreso_otro_servicio` |
  `cambio_a_espera` (check, inmutable, uno solo `ingreso` por estancia). Relleno de las existentes:
  la del ingreso con la regla de 0194; las demás por la salida o el cambio de servicio que coincide
  en la hora (±2 min); el resto `cambio_a_espera`. El usuario no ve nada distinto.
- Prueba: 242 §4 (cambio a espera, regreso de otro servicio pasado el plazo, ingreso, regresos de
  fuera).

### I-7 · «Cama ajena» junta prestada y a cargo de otro — **separado; decisión abierta**
- En `app.ocupacion_en`: `prestadas` (cama de otro servicio, a cargo del servicio),
  `a_cargo_de_otro` (pendiente «a cargo de otro servicio» abierto y en cama ajena) y, aparte,
  `a_cargo_de_otro_conserva_cama` (a cargo de otro en su cama propia; ya contado en cama propia).
- Interruptor único: `app.ocupacion_cuenta_a_cargo_de_otro()` (hoy `true` = como el tablero).
- Prueba: 243 (un paciente de cada; con el interruptor en `false` la carga real baja de 7 a 5).

### I-8 · Dos definiciones de ocupación — **hecho: una, en la base** (= P-9)
- `app.ocupacion_en(servicio, instante)` (0243) es la definición; `app.ocupacion_servicio` (misma
  firma) la envuelve y agrega el desglose al final, así `censo_del_dia` y `hoy_en_el_piso` lo traen
  sin tocarlas. El tablero, el encabezado del censo, el impreso, Hoy y Configuración › Servicio
  leen esos números (`ocupacionDe`, `cargaRealDe`); `contadores.ts` y `tablero.ts` ya no cuentan.
  Configuración › Servicio dejó de leer el censo entero para esto.
- **Mismo resultado que antes en el tablero**: la prueba 243 compara contra la cuenta vieja de
  `tablero.ts` aplicada a `censo_fila`: total, a cargo, en piso, prestadas, en urgencias, fuera sin
  cama y en otro servicio coinciden. En la base de demostración (corrida 3), antes y después de 0243:
  42 pacientes, carga real 41 de 32 (128 %), camas propias 30 de 32 (94 %), 7 prestadas, 4 en
  urgencias, 1 fuera sin cama — idénticos.
- **Correcciones (documentadas, pedidas en P-9)**: el número de `app.ocupacion_servicio`
  (`estancias_activas`/`porcentaje`), que mostraban el tablero (cifra grande y barra), el encabezado
  del censo, el impreso, Hoy y Configuración, contaba como cama propia al que espera cama y a la cama
  escrita fuera del catálogo: ahora son las camas propias ocupadas. En la demo: 34/32 (106 %) → 30/32
  (94 %). La sobreocupación pasó a ser la real (carga real − 100): +6 → +28. El encabezado del censo,
  con sobreocupación, dice «94 % ocupación · carga real 128 %».
- Pruebas: 243 (escenario con un paciente en cada situación, `censo_del_dia` y `hoy_en_el_piso`
  traen lo mismo, instante pasado, dos unidades); `src/lib/dominio/censo/ocupacion.test.ts` lee el
  JSON esperado **del archivo SQL de 243** y comprueba tablero, encabezado e impreso (ata SQL y
  TypeScript); e2e `espera-cama.spec.ts` «ocupación única (0243)» (Hoy dice 1/2 y +50 % con uno en
  cama, uno en pasillo fuera del catálogo y uno esperando). Ajustadas a la corrección: SQL 016, 020,
  076, 150, 180; vitest `contadores`, `tablero`, `impreso`.

### I-9 · Día fijo a Mérida — **hecho** (y P-11)
- `app.dias_estancia(e)` (0240) resta fechas en la zona de la unidad de la estancia (misma firma,
  sin `set search_path` para que se siga expandiendo dentro del censo). `app.fecha_local(instante,
  zona)` para todo lo que alimente indicadores (la foto la usa). La foto y la reconstrucción usan la
  zona de la unidad.
- Prueba: 240 §1: para la unidad de fábrica, idéntico a la fórmula vieja en 242 casos a lo largo de
  3 días (incluye fin de año); con una unidad en America/Tijuana el mismo par de instantes da 0 y 1.

### I-10 · Estancia de un mismo día — **no cambia; decisión del dueño**
- `dias_estancia` sigue dando 0. La foto guarda `egresos_mismo_dia` aparte (suman un día-paciente en
  `dias_paciente`, que es lo que pide la especificación de ocupación), así la regla del promedio de
  días estancia se puede decidir después sin rehacer datos.

### I-11, I-12, I-13 — sin acción (como dice la auditoría).

### P-4, P-5, P-6 (cierre de Piso)
- P-4 = I-4.
- P-5: deshacer un egreso (o restituir una estancia) reabre la **misma** espera con su inicio, sin
  tope de minutos (evento `deshace_egreso`). El plazo de 10 min para deshacer un cambio de cama o de
  servicio se mide con `cierre_registrado_en`. Prueba: 242 §2 (egreso deshecho «11 min después»: la
  misma espera, 5 h, y la fila del censo la muestra).
- P-6: la «llegada a urgencias» es solo la espera con `origen = 'ingreso'`; en las demás
  `fn_espera_cama` rechaza una hora anterior a cuando se quedó sin cama, y «no se sabe» cuenta desde
  ese momento (no desde el ingreso). Prueba: 242 §4 (ingresó con cama hace 2 h, «en espera», «llegó
  hace 50 h» rechazado; `llegada_urgencias` sigue nula: el reloj de cadera no salta).

### P-9 = I-8.

### P-11 · Zona mezclada en la entrega y guardias — **hecho**
- 0245: `app.dia_de_guardia(instante)`, `app.guardia_desde()` y `app.guardia_en(instante)` usan
  `app.zona_horaria_sesion()` (la unidad del servicio de la sesión; sin sesión, la zona de fábrica
  leída de la propia columna `unidades.zona_horaria`, sin literal). Mismas firmas: 0221/0222 y la
  entrega las siguen llamando igual.
- `scripts/verificar-aislamiento.mjs`: la exención de 0171–0175 **sigue haciendo falta** (sus
  archivos conservan el literal; una migración aplicada no se edita), pero ahora está documentado
  que sus funciones ya se reescribieron. Regla nueva: una migración posterior a 0239 que llame a
  `app.fecha_merida(` o `app.fecha_bitacora(` (fuera de comentarios) falla; prueba en
  `scripts/pruebas/verificar-aislamiento.test.mjs`.
- Prueba: 240 §3 (sin sesión y jefe A: igual a la fórmula vieja en 81 instantes alrededor de la
  medianoche de fin de año; jefe B en Tijuana: el mismo instante es otra guardia, su relevo es a las
  07:00 locales, 30-nov 23:50 local sigue en la guardia del 30).
- No se tocaron (anotado): `app.fecha_bitacora` y `app.programacion_servicio` (0156:68) siguen fijas;
  la edad al ingreso y la antigüedad de reingreso se calculan con `fecha_merida` dentro de
  `fn_ingresar_paciente` (solo difieren si el cumpleaños cae entre las dos zonas).

## Para los otros escritores (lectura del censo, 0230–0239)

- No reescribí `app.censo_fila` ni `app.censo_del_dia`. Cambié funciones que llaman:
  `app.dias_estancia` (lee la zona de la unidad), `app.espera_cama_json` (recorre la cadena de
  tramos: normalmente 0 o 1 lectura extra), `app.llegada_urgencias*` (por `origen`),
  `app.guardia_desde` (zona de la sesión; se llama dos veces por fila en la subconsulta de
  actualizaciones de hoy: candidata a sacarse a una lectura por consulta) y `app.ocupacion_servicio`
  (devuelve más columnas: el objeto `ocupacion` de `censo_del_dia` y `hoy_en_el_piso` trae el
  desglose). En la demo: `censo_del_dia` 2.8 s antes y 2.3 s después (ruido), `hoy_en_el_piso`
  199 → 110 ms.
- Si su versión deja de llamar a `app.ocupacion_servicio` para el objeto `ocupacion`, el tablero, el
  encabezado y el impreso necesitan el desglose de 0243 (campos opcionales de `OcupacionCruda`).

## Requiere decisión

1. **A cargo de otro servicio** (I-7, pregunta 1 de la auditoría): ¿cuenta en la ocupación? Hoy sí
   (interruptor `app.ocupacion_cuenta_a_cargo_de_otro()` en `true`, como el tablero). Para cambiarlo
   basta esa función; la foto guarda ambos datos aparte.
2. **Hora de llegada en todo ingreso por urgencias** (I-1): la base está lista
   (`app.registrar_llegada_urgencias`); falta decidir el paso del embudo («Ahora» / otra hora / «no
   sé» también con cama).
3. **Ingreso y egreso el mismo día** (I-10): ¿1 día en el promedio? `dias_estancia` sigue en 0.
4. **Cifra grande del tablero**: ahora es camas propias (30/32) con la sobreocupación real (+28 %).
   ¿Se prefiere que la cifra grande sea la carga real (41/32) y las camas propias en la línea de
   abajo?
5. **Encabezado del censo con sobreocupación**: «94 % ocupación · carga real 128 %». ¿Basta, o se
   quieren los dos números siempre?
6. **Espera que continúa tras salir de la unidad**: para CAISN 01 / CUMAE 02, ¿la «salida de
   urgencias» es el fin del primer tramo (cuando salió a estudio) o el fin de la cadena (cuando subió
   a piso, sin contar el tiempo fuera)? Los dos se pueden calcular.
7. **`app.fecha_bitacora` y `app.programacion_servicio`** siguen con la zona fija (fuera del alcance
   pedido); el verificador ya impide llamadas nuevas a `fecha_merida`/`fecha_bitacora`.
8. **Foto de días anteriores al despliegue**: la tarea reconstruye 31 días sola. ¿Se quiere más
   (la función del jefe llega a 400)?
9. **«salió ayer/hoy» en Egresos de hoy** (0221, otro escritor): la lista usa la zona de la unidad y la
   etiqueta la hora de Mérida fija; `e2e/egresos-de-hoy.spec.ts` falla después de las ~13:00 de
   Mérida. Arreglo sugerido: que `diaYHora` use la zona que manda la base, o que la base mande el
   «hoy/ayer».

## Verificación (corrida final, árbol final)

Tras el reinicio del contenedor se fusionó otra vez `foundation` (`c58564f`: solo documentos del
bloque quirúrgico, sin conflictos ni migraciones) y se repitió todo una vez, con Docker y Postgres
levantados de nuevo y `node_modules` reinstalado con `npm ci` (1 dic, 22:46–23:27 UTC = 16:46–17:27
de Mérida; la máquina en carga 15–35 sobre 4 núcleos por otros escritores):

| Paso | Resultado |
| --- | --- |
| `npm run lint` | 0 errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 813 de 814; la que falló es la de tiempo de `impreso.test.ts` («45 pacientes en varias hojas», tope 8 s: tardó 10.3 s con la carga). Repetida sola al bajar la carga: 12 de 12 en verde. En la corrida anterior de esta rama (16:01 UTC) los 814 pasaron |
| `npm run build` | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `BD_LOCAL=cimientos npm run bd:todo` | 65 de 65 (SQL y guiones), 0 fallas |
| `npm run tipos:bd:verificar` (CLI supabase@3.4.0, mi stack) | `src/tipos/bd.ts` idéntico al regenerado |
| `npm run bd:demo:probar` | doble siembra idéntica, conteos, 999, lecturas, corrida nueva y retiro |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 2026-11-30 23:50 · 2026-12-31 23:50 | las cuatro en verde |
| e2e (Chromium; WebKit en sus pruebas): jefatura, navegacion-bloques, censo-pantallas, censo-pantallas-2, censo-contraido, censo-impreso, espera-cama, fuera-cama, fuera-de-la-unidad, egreso-hora, egresos-de-hoy, salidas, columnas-tipo-hospital | 94 en verde, 1 omitida (movimiento reducido, por diseño), **2 fallas, ambas en `egresos-de-hoy.spec.ts`** (de foundation, 0221): esperan «salió ayer 04:21» y la pantalla dice «salió hoy 04:21». Causa (no es de esta rama): la prueba pone la unidad en una zona donde «ahora» es mediodía, así el egreso de hace 13 h es «ayer» para la base (0221 usa `app.zona_horaria_servicio` directo), pero la etiqueta «hoy/ayer» la calcula `diaYHora` (`src/lib/dominio/censo/egresos-hoy.ts`) con la hora de Mérida fija; después de las ~13:00 de Mérida las dos no coinciden. En la corrida de las 10:01 de Mérida pasaron. No la toqué (es de otro escritor); ver «Requiere decisión» 9 |

Corrida anterior (16:01–16:26 UTC, antes del reinicio): todo en verde salvo `bd-reloj 07:05` (puerto
ocupado por otro escritor; repetido en otro puerto: verde) y una espera de 5 s en
`censo-contraido.spec.ts:279` (la tabla seguía «Cargando Censo»; repetida sola: 16 en verde). En la
corrida final esa prueba pasó.

Antes de la corrida única: comparación de la demo sembrada antes y después de 0240–0245
(`cimientos_antes`/`cimientos_despues`) con la cuenta vieja del tablero sobre `censo_fila`: igual en
carga real y su desglose; distinto solo en lo corregido (ver I-8).

## Operación

Supabase propio: proyecto `gd-cimientos`, API 57721, base 57722, carpeta propia en el scratchpad
(`SUPABASE_WORKDIR`, `SUPABASE_BD_PUERTO`); app de las e2e en `E2E_PUERTO=3477`; bases locales
`cimientos`, `cimientos_demo` y `cimientos_antes`/`cimientos_despues` (comparación de la demo);
`bd-reloj` en los puertos 55471–55474. Todo se detuvo y borró al acabar. La carpeta de la rama no
traía `node_modules` (el OCR y el build lo leen por ruta): se instaló con `npm ci` (lockfile, sin
cambios).
