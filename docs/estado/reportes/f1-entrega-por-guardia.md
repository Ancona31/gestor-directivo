# f1-entrega-por-guardia: la entrega es de guardia a guardia

Rama `f1-entrega-por-guardia` (desde `foundation` cf3b1ac). Decisión del dueño (1 dic):

> «El jefe de servicio no entrega guardia. Las guardias entregan entre residentes. Una guardia es
> un equipo y entrega el equipo A al equipo B; no hay que seleccionar un residente específico,
> toda la guardia entrega. Siempre la A a la B, la B a la C, la C a la D y la D a la A. Eso nunca
> se mueve.»

Migración **0185** (0186–0189 quedan libres). No toqué `app.entrega_de_guardia()` ni la sección
«Fuera de la unidad» ni los selectores de cama (escritor paralelo, 0180–0184): en
`EntregaGuardia.tsx` solo cambió el último paso, el cierre y «Hecho»; en
`fuera-de-la-unidad.spec.ts`, una línea (la condición que detecta el último paso).

## Qué cambió

### Base (`0185_entrega_por_guardia.sql`)

| Pieza | Antes | Ahora |
|---|---|---|
| Cerrar la entrega | `app.fn_registrar_entrega_guardia(p_recibe, clave, pacientes, secciones)`: cualquiera (jefe incluido) elegía a una persona | `app.fn_entregar_guardia(clave, pacientes, secciones)` → jsonb. **Se retira la vieja** (con ella el jefe o un médico de base podían cerrar) |
| Quién cierra | cualquiera con captura | solo un **residente activo del servicio** (`personal.tipo = 'residente'`); jefe, médico de base o computadora del piso sin nombre: `42501` con hint `solo_residentes` |
| Qué guardia entrega y cuál recibe | lo llenaba el disparador de 0177 | lo decide la base con la rotación en el instante del cierre: `app.relevo_de_entrega(servicio, instante)` (corte de las 07:00 más cercano, de 19:00 a 19:00; misma regla que `app.guardia_en` y que el disparador de 0177, que ahora la usa). El cliente no manda guardias |
| Sin rotación | — | no se cierra: `P0001` con hint `sin_guardias` («Faltan las guardias del servicio…») |
| `recibe_id` | obligatoria | **opcional y obsoleta** (comentada en la columna); las entregas viejas la conservan y se siguen leyendo |
| `entrega_por` | «quien entrega» | quién tocó «Entregar guardia»: **solo auditoría** (comentario en la columna) |
| `cierre_fuera_del_relevo` | — | nueva: `true` si quien cerró no era de la guardia que entrega (asignación vigente el día anterior al corte) ni de la que recibe (el día del corte); `false` si sí; nula en las anteriores. Queda además en la bitácora (`auditoria.cambios`) |
| Invariante | — | check `entregas_guardia_a_quien`: o guardia que entrega y que recibe, o persona (las viejas). Una fila nueva sin guardias ni persona no se guarda |
| Idempotencia | `unique (clave_idempotencia)` global (deuda de la guarda 18) | `unique (servicio_id, clave_idempotencia)`; quité la excepción de `999_guardas_globales.sql` |

RLS, grants y auditoría de la tabla no cambian (forzada, `select` de su servicio, sin insert/update/delete directos, inmutable). La función nueva es `security definer` y su primera línea es `app.exigir_captura()` (servicio de la sesión); `relevo_de_entrega` y `entrega_guardia_json` no son de la app (sin `execute` para nadie; lista blanca de 999). Sin `'America/Merida'` nuevo (usa `app.dia_de_guardia`).

### Interfaz

- **Último paso** (`src/componentes/censo/salidas/EntregaGuardia.tsx`): «Último paso / **Guardia A entrega a Guardia B**», ayuda «Entrega toda la guardia · N pacientes», y dos grupos informativos «Entrega · Guardia A» y «Recibe · Guardia B» con los integrantes de ese día (grado en etiqueta neutra y nombre; quien falta, en gris con «Falta · Vacaciones» en naranja, como en Guardias). Debajo, el resumen «Lo que se entregó» de siempre. **Un solo botón** en el pie: «Entregar guardia» (mismo `BotonPie` que «Siguiente», con indicador mientras guarda). Sin lista de personas, sin «Otra persona» y sin corrección de la guardia (la rotación no se mueve). Misma coreografía del embudo; claro/oscuro, 390 y 1440 en las capturas.
- **Lectura** (jefe y médicos de base): la misma pantalla sin botón; la ayuda dice «La entrega la cierran los residentes de la guardia · N pacientes».
- **Sin guardias** (sin rotación, o sin guardia para alguno de los dos días, p. ej. la rotación arranca hoy): se recorre igual; al final, «Faltan las guardias» y un aviso de atención «Faltan las guardias del servicio». Jefe: «Configura las guardias y su rotación…» con el botón **Configurar guardias** (→ `/jefatura/guardias`). Residente y médico de base: «La entrega se puede recorrer, pero no cerrar: el jefe de servicio configura las guardias en Configuración › Guardias.» Sin botón de cerrar.
- **Hecho**: «Entrega cerrada · Guardia A → Guardia B · 1 dic 07:12 · 24 pacientes» (lo que devolvió la base, no lo que mostraba la pantalla). «Volver a la entrega» se conserva.
- **Tablero del jefe**: escritorio «Última · hoy 07:12 / Guardia D › Guardia A / 24 pacientes en 5 secciones · cerrada / Anterior: ayer 07:09 · Guardia C → Guardia D»; teléfono «hoy 07:12 · Guardia D → Guardia A». Ya no lee `entrega_por`. Una entrega vieja sin guardias se lee «Entrega anterior → (quien la recibió)».
- **Hoy en el piso** no mostraba quién entregó (solo el botón «Entregar guardia» y la línea de la guardia de hoy): sin cambios. No existe historial de entregas ni impreso/plantilla de la entrega.
- El error de rol se traduce como regla (`errorCenso`: hint `solo_residentes` → `regla`), no como «tu sesión terminó».
- Quité el literal de zona horaria que tenía la hora de «Hecho» (y su renglón en `verificar-aislamiento.mjs`).

### Semilla

Dos entregas de guardia a guardia en el servicio de prueba: ayer C → D (la cerró una residente de la C) y hoy D → A (un residente de la D), sin persona que recibe. `020_semilla.sql` lo comprueba.

## Toques medidos (e2e)

| Recorrido | Antes | Ahora |
|---|---|---|
| `salidas.spec` «entrega de guardia…» (6 portadas, 4 pacientes, un «‹» de por medio) | 1 «Entregar» + 11 «Siguiente» + 1 toque en la persona que recibe = **13** (cota ≤ 13) | 1 + 11 + 1 «Entregar guardia» = **13** (igualdad exacta en la prueba) |
| `residentes-guardias.spec` desde Hoy, sin pacientes | 1 + 6 + 1 persona = 8 | 1 + 6 + 1 «Entregar guardia» = **8** (igualdad exacta) |

Igual número de toques, pero el último ya no exige buscar a alguien en una lista: es siempre el mismo botón grande en el mismo lugar.

## Pruebas

- **SQL nueva** `supabase/tests/185_entrega_por_guardia.sql` (dos unidades y un tercer servicio con calendario fijo):
  - relevo a instantes fijos: 30 nov 23:50 y 1 dic 00:10 (medianoche y **fin de mes**) B→C; 06:59, **07:00** y 07:05 B→C; 18:59 B→C y 19:00 C→D; 31 dic 23:50 A→B (año); 28 feb 2027 23:50 D→A; 121 días seguidos siempre la siguiente en el orden; antes del arranque nadie y el día del arranque sin guardia que entregue; el disparador guarda esas guardias;
  - jefe y médico de base: `42501 … [solo_residentes]` y sí leen `app.entrega_de_guardia()`; computadora del piso sin nombre y residente dado de baja: rechazados;
  - residente de la guardia del relevo: cierra con las guardias de «ahora» (D→A antes de las 19:00, A→B después; pasa a cualquier hora), `recibe_id` nula, `cierre_fuera_del_relevo = false`, doble toque = la misma entrega;
  - residente de otra guardia y residente **sin guardia asignada**: cierran, con `cierre_fuera_del_relevo = true` y en la bitácora;
  - sin rotación: `P0001 … [sin_guardias]`; una clave ya usada sigue respondiendo;
  - **unidad vecina**: cierra con SUS guardias (Norte/Sur) usando la misma clave que la unidad A (otra entrega), no ve las de A y su jefe tampoco; la unidad A ve la entrega vieja a una persona y las nuevas;
  - se retiró la función vieja y la clave global.
- **093** (entrevista 3): la sección de la entrega pasa a la regla nueva (sin guardias no cierra; con rotación cierra el residente; el jefe no entrega; sin escritura directa; otro servicio no ve).
- **Vitest**: `tablero.test.ts` (de guardia a guardia, la vieja se lee, quien tocó el botón no aparece; `lineaDeEntrega`/`fechaHoraCorta` con medianoche y fin de mes) y `censo.test.ts` (hint `solo_residentes`).
- **E2E**: `salidas.spec` (toques, registro sin persona y con guardias), `residentes-guardias.spec` (tres pruebas nuevas: el residente cierra de guardia a guardia y el tablero lo dice; jefe y médico de base en lectura sin botón y sin registro; sin rotación se recorre y no se cierra, con enlace solo para el jefe), `fuera-de-la-unidad.spec` (detección del último paso). Capturas: `e2e/capturas-entrega-por-guardia.spec.ts` (`CAPTURAS_ENTREGA=1`).

## Verificación

Supabase propio: proyecto `gd-entregaguardia`, API 57931, base 57932, carpeta en el scratchpad (`sb/`); app en `E2E_PUERTO=3185`.

| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run tipos` | limpios |
| `npx vitest run --maxWorkers=3` | 66 archivos, 720 pruebas, todas pasan. En una corrida intermedia falló por tiempo `regla-privilegiado.test.mjs` (la primera carga de ESLint pasó de los 5 s por omisión con la máquina a carga 17–18 en 4 núcleos por otros escritores); sola pasa 16/16 y la corrida completa siguiente pasó entera. No la toqué |
| `npm run build` | correcto |
| `BASE_REF=foundation npm run verificar` | migraciones en orden, frontera, secretos y aislamiento limpios. Bajé `EntregaGuardia.tsx` de la lista congelada de `verificar-aislamiento.mjs` (ya no tiene el literal, como pide el verificador) y su total en la prueba (20 → 19) |
| `BD_LOCAL=entregaguardia npm run bd:todo` | 49/49 (incluye la nueva 185 y la 999 con la clave por servicio) |
| `scripts/supabase-local.sh probar` (Supabase propio, tras `db reset`) | 49/49 |
| `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"` | las tres horas en verde (185 incluida en cada una). En paralelo falló por disco lleno del contenedor; repetida en serie |
| `src/tipos/bd.ts` | regenerado con la CLI (supabase@3.4.0); tras `db reset` coincide byte a byte |
| E2E completa (`--workers=3`, WebKit incluido donde las pruebas lo lanzan) | **196 pasan, 0 fallan, 63 saltadas** (capturas y las que piden variables, por diseño) |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 saltadas (por diseño). Las líneas conocidas `[adjuntos] … permission denied for table archivos` aparecieron justo tras el `db reset` (ya anotadas en reportes anteriores); la prueba pasa |
| Capturas (`CAPTURAS_ENTREGA=1`, semilla local) | 16 imágenes, revisadas |

## Capturas

`docs/capturas/f1-entrega-por-guardia/` (semilla local, a las 22:2x de Mérida: el relevo es A → B; la A tiene a una residente de vacaciones). 1440 (Chromium) y 390 (WebKit, iPhone 15), claro y oscuro:
`1-paso-final-residente`, `2-lectura-jefe`, `3-hecho`, `4-tablero` (la tarjeta en escritorio, el renglón en el teléfono). Revisadas: título «Guardia A entrega a Guardia B», integrantes con grado y la ausente marcada, un solo botón; la lectura sin botón con su línea; «Guardia A → Guardia B · 30 nov 22:23 · 10 pacientes»; tablero «Guardia A › Guardia B» y «Anterior: … Guardia A → Guardia B».

## Requiere decisión

1. **¿Exigir que quien cierra sea de la guardia que entrega o de la que recibe?** Hoy, por el criterio del orquestador, **cualquier residente activo del servicio** cierra (rotantes, sin guardia asignada, cambios de última hora) y, si no era de ninguna de las dos, queda `cierre_fuera_del_relevo = true` en la fila y en la bitácora. No se muestra en ninguna pantalla. Si Ángel lo quiere más estricto, es un cambio de una línea en `app.fn_entregar_guardia`; si lo quiere visible para el jefe, sería una marca sobria en la tarjeta del tablero.
2. **Sin guardias configuradas**: elegí no mostrar botón y un aviso de atención con «Configurar guardias» solo para el jefe; para residentes y médicos de base, el texto que dice que el jefe las configura. Tampoco se cierra cuando la rotación arranca hoy (no hay guardia del día anterior que entregue): el primer relevo registrable es el de la mañana siguiente al arranque. ¿Basta así?
3. **Una sola guardia configurada**: la rotación es A → A y la entrega dice «Guardia A entrega a Guardia A». Es correcto según la regla, pero se lee raro; las e2e de servicios de prueba (una guardia) lo muestran así.
4. **Cierre cerca de las 19:00**: si alguien abre la entrega a las 18:58 y la cierra a las 19:01, la base registra el relevo de la mañana siguiente (lo que dice «Hecho»), no el que mostraba la pantalla. Es la misma regla del relevo de las 07:00 más cercano; ¿o el corte para registrar debería ser otro?
5. **Rotante con fecha de fin vencida** declarado en la computadora del piso: la función solo exige residente activo del servicio; su acceso ya se corta por `fin_rotacion` en el canje y en la sesión. Si se quiere, se agrega la condición de `fin_rotacion` también aquí.

## Lo que no corrí o quedó fuera

- `e2e/capturas-salidas.spec.ts` (con `CAPTURAS_SALIDAS`) sigue esperando el texto viejo «Entrega completa» en el último paso (ya estaba desfasado antes de esta rama); no lo regeneré.
- El disco del contenedor se llenó a la mitad de la jornada (otros worktrees); `bd-reloj.sh` en paralelo falló por espacio y lo corrí en serie.
