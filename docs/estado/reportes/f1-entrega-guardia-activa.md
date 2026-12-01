# f1-entrega-guardia-activa: solo la guardia que entrega cierra; el arranque es un ancla

Rama `f1-entrega-guardia-activa` (desde `foundation` e4cbf86, que ya traía la entrega de guardia a
guardia, 0185). Migraciones **0186** y **0187** (0188–0189 quedan libres). No toqué la sección
«Fuera de la unidad», `app.entrega_de_guardia()` ni los selectores de cama (escritor paralelo), ni
el censo impreso: en `EntregaGuardia.tsx` solo cambiaron el último paso, el cierre y su ayuda.

Decisiones del dueño (1 dic) que se construyeron:

1. Solo la guardia que entrega cierra la entrega (base e interfaz).
2. El jefe solo ve: sin botón ni atajo; ve si la entrega de hoy está pendiente o cerrada.
3. El arranque de la rotación es un ancla cíclica («Las guardias en Argus arrancan el 1 dic con la
   Guardia B»); el día del arranque ya se cierra.
4. El borde del relevo, documentado abajo; pantalla y registro siempre coinciden.

## Qué cambió

### Base

**0186_guardias_ancla**

| Pieza | Antes | Ahora |
|---|---|---|
| `guardia_rotaciones` | `desde` = arranque, `orden[1]` cubre `desde` | Columna nueva **`ancla`** (día que cubre `orden[1]`; nula en las filas viejas = `desde`). `desde` queda como «desde cuándo rige la fila» (historia) |
| `app.guardia_del_dia` | sin fila con `desde <= día`: nadie | la fila vigente, o **la primera extendida hacia atrás**; índice `orden[mod(día − ancla, n) + 1]` con módulo positivo |
| Día del arranque | «no hay guardia anterior»: no se cerraba | el ciclo sigue hacia atrás: a las 07:00 del día del arranque entregó **la anterior en el orden** y se cierra |
| `app.fn_fijar_rotacion(fecha, orden)` | fila que arranca en `fecha` (si era pasada, reescribía días ya vividos) | el ancla: fila que **rige desde ayer** (para que el relevo de hoy sea el del ancla) con `ancla = fecha`; sustituye a las posteriores. Fechas pasadas, hoy o futuras (±400 días). Valida guardias activas **del servicio** |
| Cambiar el orden | `fn_fijar_rotacion(hoy, …)` | **`app.fn_ordenar_rotacion(orden)`** (nueva): desde mañana, hoy no cambia (`continuar_rotacion`) |
| `continuar_rotacion` (agregar/desactivar/reactivar/ordenar) | fila de mañana con `orden[1]` = la de mañana | la fila de mañana **conserva la fecha del ancla** (orden girado con `app.rotar_orden`) |
| `app.guardar_rotacion` | `(servicio, desde, orden)` | `(servicio, desde, orden, ancla)`; si cambia el ancla del mismo día, fila nueva (la vieja anulada: historia) |

**0187_entrega_la_cierra_la_guardia**

| Pieza | Antes (0185) | Ahora |
|---|---|---|
| Quién cierra | cualquier residente activo; `cierre_fuera_del_relevo = true` si no era del relevo | **solo un residente de la guardia que entrega**: `app.es_de_la_guardia(servicio, persona, guardia, día)` = residente activo del servicio con asignación vigente a esa guardia el día de guardia del cierre (rotantes mientras su rotación siga vigente; **una ausencia no quita la pertenencia**: si está y cierra, vale) |
| Rechazos | jefe/médico de base/piso sin nombre: `42501 solo_residentes` | igual; y residente de la que recibe, de otra guardia, sin guardia o rotante vencido: **`42501 otra_guardia`** «La entrega la cierra la Guardia A» |
| Pantalla vieja | — | `app.fn_entregar_guardia(clave, pacientes, secciones, p_entrega, p_recibe)`: si las guardias que mostraba la pantalla ya no son el relevo de ahora, **no registra** (`P0001 relevo_cambio`: «Cambió el relevo: ahora entrega la Guardia B a la Guardia C»). Sin ellas, la base decide igual (el cliente no manda guardias) |
| `cierre_fuera_del_relevo` | podía ser `true` | check **NOT VALID** `cierre_fuera_del_relevo is not true`: las filas nuevas no pueden; las anteriores conservan su valor (la tabla es inmutable). Comentario de la columna: histórico |
| Estado de la entrega | — | **`app.estado_entrega()`** (jefe, personal y quirófano de su servicio): `{corte, entrega, recibe, puedo_cerrar, cerrada}`. `puedo_cerrar` usa la misma función de pertenencia que el cierre; `cerrada` es la última entrega del relevo (cerrada entre las 19:00 anteriores y las 19:00 del corte) |

Reglas de varias unidades: las funciones nuevas toman el servicio de la sesión (`app.exigir_captura`,
`app.servicio_id`, `app.exigir_jefe_guardias`) en su primera línea y filtran por él; las internas
(`es_de_la_guardia`, `rotar_orden`, `guardar_rotacion`) no se conceden a nadie (lista blanca de 999).
Sin tablas nuevas, sin `delete`, sin zona horaria escrita (usa `app.dia_de_guardia`).

### La regla del relevo (punto 4)

El relevo de un instante es **el corte de las 07:00 más cercano**: de las 19:00 del día D−1 a las
18:59:59 del día D, el relevo es el de las 07:00 del día D. **Entrega la guardia del día de guardia
D−1 y recibe la del día D.** Quién puede cerrarlo: un residente con asignación vigente a la guardia
que entrega en el día de guardia del instante del cierre.

| Cierre | Relevo | La cierra |
|---|---|---|
| 06:40 del día D (muy temprano) | 07:00 de D | la saliente (D−1), que sigue de guardia |
| 07:00 en punto | 07:00 de D | la saliente |
| 08:30 del día D (tarde) | 07:00 de D | la saliente, aunque ya cubra la entrante |
| 18:59 del día D | 07:00 de D | la saliente |
| 19:00 del día D | 07:00 de D+1 | la que cubre D (la de esta noche) |
| 23:50 del 30 nov / 00:10 del 1 dic | 07:00 del 1 dic | la del 30 nov (fin de mes y medianoche) |

Pantalla y registro coinciden: la pantalla lee el mismo relevo (`app.guardia_en` y
`app.estado_entrega`); al cerrar manda las guardias que mostraba y la base rechaza si ya no son las
de ahora. Además, a las 19:00 la pantalla abierta se refresca sola (`router.refresh` al vencer el
relevo) y, ante un rechazo de regla (otra guardia, relevo cambiado), se refresca y muestra el aviso.

### Interfaz

- **Último paso** (`EntregaGuardia.tsx`): el botón «Entregar guardia» aparece solo si la base dice
  `puedo_cerrar` (antes: «es residente»). Para todos los demás (otra guardia, sin guardia, médico de
  base, jefe) la misma pantalla en lectura con la ayuda **«La cierra la Guardia A · 10 pacientes»**;
  si ya se cerró: «Cerrada · Guardia A → Guardia B · 1 dic 07:12». Quien sí puede, si ya se cerró
  ese relevo, ve «Ya se cerró a las 07:12 · N pacientes» (puede volver a cerrarla; ver «Requiere
  decisión»). Mismo embudo, `BotonPie`, claro/oscuro, 390 y 1440.
- **Hoy en el piso** y **tablero del jefe** (escritorio y teléfono): línea sobria nueva
  (`_piso/LineaEntrega.tsx`) bajo la de la guardia de hoy: «Entrega de hoy: **pendiente** · la
  cierra la Guardia A» o «✓ Entrega de hoy: **Guardia A → Guardia B · 07:12**». De 19:00 a medianoche
  dice «Entrega de mañana» (el relevo ya es el de las 07:00 siguientes). En el teléfono, el renglón
  «Entrega de guardia» del tablero dice «Pendiente · la cierra la Guardia A» o «Cerrada · …».
- En Hoy, el botón de arriba dice «Entregar guardia» solo a quien la cierra; a los demás, «Entrega
  de guardia» (abre la misma pantalla en lectura). El jefe ya abría la entrega en lectura desde el
  tablero (tarjeta «Entrega de guardia › Piso» y renglón del teléfono) y desde Hoy: verificado en
  e2e; no tiene botón ni atajo para cerrarla.
- **Configuración › Guardias**: la fila se llama **«Arranque en Argus»**, valor «22 nov · Guardia A»
  (el ancla) y detalle «Hoy cubre la Guardia A; mañana a las 07:00 entrega a la Guardia B». Flujo:
  tocar la fila → **fecha** (por omisión hoy; «Cualquier día sirve… hacia adelante y hacia atrás»)
  → **guardia** («¿Con qué guardia arrancan el 1 dic?», «Rige desde el relevo de hoy. Las entregas
  ya registradas no cambian»): un toque guarda. Mensaje: «Las guardias en Argus arrancan el 1 dic
  con la Guardia B. Hoy cubre la Guardia B; mañana a las 07:00 entrega a la Guardia C.» Pie de la
  rotación: «Lo que ajustes rige desde la guardia que está cubriendo hoy en adelante; las entregas
  ya registradas no cambian». Reordenar con las flechas usa `fn_ordenar_rotacion`; «Guardia de
  hoy» (corregir quién cubre hoy) conserva la fecha del ancla. El estado vacío ya no promete
  «empezando hoy con la A» sin más: dice que después se indica el arranque.
- Errores: `otra_guardia` y `relevo_cambio` se traducen como regla (`errorCenso`), no como «tu
  sesión terminó».

### Semilla

Sin cambios de datos: la rotación de la semilla (hace 8 días, hoy A) y sus dos entregas (C → D y
D → A, cerradas por una residente de la C y uno de la D, cada uno de la guardia que entregaba)
cumplen la regla nueva. `020_semilla.sql` pasa.

## Toques

| Recorrido | Antes | Ahora |
|---|---|---|
| `salidas.spec` entrega con 6 portadas y 4 pacientes | 13 (igualdad) | **13** |
| `residentes-guardias.spec` desde Hoy, sin pacientes | 8 (igualdad) | **8** |
| Arranque en Configuración › Guardias | fila + fecha + guardia = 3 | **3** (fila, fecha con hoy ya puesto, guardia) |

No suben.

## Pruebas

- **SQL nueva `186_entrega_guardia_activa.sql`** (dos unidades, cuatro servicios): relevo a
  instantes fijos con ancla «1 dic con la B» (06:40, 07:00, 08:30, 18:59/19:00, medianoche, fin
  de mes y de año, 201 días seguidos siempre la siguiente); ancla hoy, en el pasado y en el futuro
  con las funciones del jefe; el día del arranque hay relevo y se cierra (servicio instalado hoy con
  `fn_guardias_iniciar`); reordenar conserva el ancla y no mueve hoy; pertenencia
  (`es_de_la_guardia`) de cada tipo de persona; `estado_entrega` para c1…c8 (solo los de la que
  entrega pueden) y cerrada tras cerrar; rechazos con su hint: jefe y médico de base
  (`solo_residentes`), piso sin nombre (sin sesión de captura ni estado), la que recibe, otra
  guardia, sin guardia y rotante vencido (`otra_guardia`), pantalla vieja (`relevo_cambio`, sin
  registrar); la ausente y el rotante vigente sí cierran; `cierre_fuera_del_relevo = true` no se
  puede insertar; cambiar el ancla no reescribe una entrega registrada; unidad vecina con su ancla,
  sus guardias y la misma clave de idempotencia: no ve ni toca nada de la A y viceversa.
- **185** ajustada a la regla nueva (el residente de otra guardia y el sin guardia ya no cierran;
  antes del arranque el ciclo sigue hacia atrás; servicio sin rotación propio para el «no se
  inventan equipos»). **170**: anclas en vez de «cambio desde una fecha futura»; reactivar una
  guardia la pone al final del orden que se ve (empieza en el ancla). **093**: el residente es de
  la guardia que entrega. **999**: lista blanca con las cinco funciones nuevas o con firma nueva.
- **Vitest**: `guardias.test.ts` (ciclo hacia atrás, ancla, fin de mes y año, `rotarOrden`,
  `ordenDesdeAncla`), `tablero.test.ts` (`estadoDeLaEntrega`: pendiente, cerrada con hora de
  Mérida, «de hoy»/«de mañana» a las 19:00, medianoche y fin de mes, sin guardias), `censo.test.ts`
  (hints `otra_guardia` y `relevo_cambio`).
- **E2E** (`residentes-guardias.spec`): cierra un residente de la guardia que entrega (Hoy y el
  tablero dicen pendiente antes y «Guardia X → Guardia Y · HH:MM» después); la que recibe, un médico
  de base y el jefe la recorren en lectura con «La cierra la Guardia X» y sin registro (el enlace de
  Hoy no dice «Entregar» a quien no cierra); **arranque en dos toques** «hoy con la B» y ese mismo
  día se cierra la entrega. Capturas: `e2e/capturas-entrega-guardia-activa.spec.ts`
  (`CAPTURAS_GUARDIA_ACTIVA=1`); la de 0185 elige ahora al residente de la guardia que entrega.

## Verificación

Supabase propio: proyecto `gd-guardiaactiva`, API 57941, base 57942, carpeta
`scratchpad/sb-guardiaactiva-a0dfcfd8`; app en `E2E_PUERTO=3186`.

| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run tipos`, formato | limpios |
| `npx vitest run --maxWorkers=2` | 66 archivos, 727 pruebas, todas pasan |
| `npm run build` | correcto |
| `BASE_REF=foundation npm run verificar` | migraciones en orden, frontera, secretos y aislamiento limpios (sin zona horaria escrita nueva) |
| `BD_LOCAL=guardiaactiva npm run bd:todo` | 50/50 (incluye la nueva 186 y la 999) |
| `scripts/supabase-local.sh probar` (Supabase propio tras `db reset`) | 50/50 |
| `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"` | las tres en verde (en serie) |
| `src/tipos/bd.ts` | regenerado con la CLI (supabase@3.4.0); tras `db reset` coincide byte a byte |
| E2E completa (`--workers=3`, WebKit donde las pruebas lo lanzan) | ver «Corridas e2e» |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 saltadas (por diseño); las líneas conocidas `[adjuntos] … permission denied for table archivos` tras el `db reset` (ya anotadas antes) |
| Capturas | 36 imágenes, revisadas |

### Corridas e2e

1. Primera corrida completa: **195 pasan, 2 fallan, 68 saltadas**. Las dos fallas no tocan esta
   rama y pasan solas 3/3 (`--repeat-each=3`):
   - `censo-adjuntos.spec.ts:127` (laboratorio personalizado: «Troponina I» no aparece): la
     intermitencia ya conocida de reportes anteriores (el valor cae en otro campo porque el foco
     sigue en el nombre mientras el diálogo termina de entrar).
   - `censo-contraido.spec.ts:371` («cliente de un despliegue anterior»): causa real leída en el
     código: `AvisoVersionNueva` recarga la página sola tras `ESPERA_ANTES_DE_RECARGAR_MS`; la
     prueba espera ver la ficha abierta (animación terminada) ANTES de esa recarga. Con la máquina a
     carga 13 en 4 núcleos (otros escritores), la apertura y el sondeo de 10 s cruzaron la recarga:
     `reserva: "no", inspectores: []` es la página ya recargada. Es una carrera de la prueba con un
     temporizador de la app; no la cambié (no es de esta rama).
2. Segunda corrida completa (06:1x–06:2x UTC = 00:1x–00:2x de Mérida): **194 pasan, 3 fallan, 68
   saltadas**. `censo-adjuntos:127` y `censo-contraido:371` pasaron. Las tres fallas son de
   `vigencia-listos.spec.ts` (207, 260 y 339), todas con `fn_capturar_bateria: La fecha del
   laboratorio no puede ser futura`. Causa real: su `diaMerida(0)` arma la toma a las 13:00 UTC
   (07:00 de Mérida) del día de HOY en Mérida; entre las 00:00 y las 07:00 de Mérida ese instante
   todavía es futuro y la base (0154, `tomado_en > now() + 5 min`) lo rechaza con razón. Es una
   dependencia de la hora del día en esa prueba (otro escritor; en la primera corrida, a las 23:4x,
   pasaron las tres). No la cambié.
3. `residentes-guardias.spec` completa otra vez tras agregar el recorrido del jefe desde la
   tarjeta del tablero y desde Hoy: **10 pasan**.

## Capturas

`docs/capturas/f1-entrega-guardia-activa/` (semilla local; tomadas a las 23:4x de Mérida, cuando
el relevo es el de las 07:00 siguientes: A → B, con una residente de la A de vacaciones). 1440
(Chromium) y 390 (WebKit, iPhone 15), claro y oscuro:

- `1-residente-de-la-guardia-que-entrega`: «Guardia A entrega a Guardia B», «Entrega toda la
  guardia · 10 pacientes», un botón.
- `2a-hoy-residente-de-otra-guardia` (Hoy: botón «Entrega», «Entrega de mañana: pendiente · la
  cierra la Guardia A») y `2b-lectura-residente-de-otra-guardia` (sin botón, «La cierra la Guardia
  A · 10 pacientes»).
- `3-lectura-jefe`: igual, sin botón.
- `4a-guardias-arranque` (fila «Arranque en Argus · 22 nov · Guardia A» con el resumen) y
  `4b-arranque-guardia` (segundo toque: «¿Con qué guardia arrancan el …?», preseleccionada la que ya
  cubre ese día).
- `5-tablero-pendiente`, `6-hecho` y `7-tablero-cerrada` («✓ Entrega de mañana: Guardia A →
  Guardia B · 23:44»).

## Incidente durante la verificación (otro escritor)

La carpeta del scratchpad es compartida entre los escritores de esta sesión y yo había creado mi
Supabase en `scratchpad/sb/`, el mismo nombre que usa el escritor del **censo impreso**
(`gd-impresoci`). A las 06:03 UTC él copió su configuración y sus migraciones encima. Sin notarlo,
corrí `e2e:primer-arranque` (dos veces) y un `supabase db reset` con `--workdir scratchpad/sb`:
**esas tres órdenes reiniciaron SU base (127.0.0.1:59732), no la mía**, y como mis 0186/0187
seguían copiadas en esa carpeta, su base quedó con esas dos migraciones aplicadas además de las
suyas. Lo detecté por el destino del `db reset` (puerto 59732), quité mis dos archivos de su
carpeta y pasé a una carpeta propia (`sb-guardiaactiva-a0dfcfd8`); todo lo de la tabla de arriba
corrió ahí. **El escritor del censo impreso debe volver a hacer `db reset` de su stack** (y repetir
lo que estuviera corriendo contra él entre las 06:03 y las 06:15 UTC).

## Requiere decisión

1. **Nadie de la guardia que entrega puede cerrarla** (todos ausentes, o la guardia sin residentes
   asignados): queda pendiente y visible para todos («Entrega de hoy: pendiente · la cierra la
   Guardia A»); a las 19:00 pasa al relevo siguiente y esa entrega queda sin registro. No inventé
   salida (ni la cierra el jefe ni la que recibe). ¿Se acepta que quede sin registro, o se quiere
   p. ej. que la guardia que recibe pueda cerrarla si la que entrega no tiene a nadie presente?
2. **Cerrar dos veces el mismo relevo**: quien puede cerrar y ya se cerró ve «Ya se cerró a las
   07:12» y aún tiene el botón (como antes: «Volver a la entrega» desde «Hecho» permite corregir).
   Queda una segunda fila; el tablero muestra la última. ¿Se bloquea el segundo cierre del mismo
   relevo?
3. **Cierre tardío**: de 07:00 a 18:59 la entrega sigue siendo de la guardia saliente (la que ya
   se fue a casa a las 07:00 + el tiempo de la entrega). Una entrega no cerrada a las 08:30 se puede
   cerrar hasta las 18:59; a las 19:00 la pantalla pasa al relevo siguiente. ¿Se quiere un corte
   más corto (p. ej. 12:00)? Sería cambiar `+ 12 horas` en `app.relevo_de_entrega` y en
   `app.guardia_en` (y su espejo en TS).
4. **Pertenencia el día de un cambio de guardia**: se evalúa con la asignación vigente en el día
   de guardia del instante del cierre (lo pedido). Si un residente pasa de la A a la B «desde hoy»
   y cierra a las 07:30 el relevo de la A, ya no es de la A y no puede; a las 06:40 sí. Raro, pero
   posible.
5. **Por omisión en el arranque** se preselecciona la guardia que ya cubre esa fecha según el
   ciclo actual (al instalar, la primera: lo pedido); en un servicio con rotación andando evita
   cambiar la fase por accidente. ¿Se prefiere siempre la primera?
6. **Reactivar una guardia** la pone al final del orden que se ve en pantalla (el que empieza en el
   ancla); antes, por cómo se guardaban las filas, a veces quedaba justo después de la de hoy.
7. **Una sola guardia configurada**: el relevo es A → A y la cierra la propia A (sin cambios).
