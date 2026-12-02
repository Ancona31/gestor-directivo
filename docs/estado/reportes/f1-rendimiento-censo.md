# f1-rendimiento-censo — la lectura del censo en un paso

Rama local `f1-rendimiento-censo`, desde `foundation` (36dc1aa, avance rápido) y con `foundation`
fusionada después (cd77b13: 0221–0222, «Egresos de hoy» y «No se entregó»; sin conflictos, no
tocan nada de lo que aquí se reescribe). Sin push. Migraciones **0230–0231**. Supabase propio
(proyecto `gd-rendimiento`, API 57621, base 57622, carpeta en mi scratchpad).

## Resultado

La lectura del censo de un servicio lleno pasa de **1.4–2.0 s (42 internados) y 3.4–4.9 s (96)**
a **0.10–0.11 s y 0.15–0.21 s** dentro de la base (rol `authenticated`, RLS, sin carga), con
**exactamente el mismo JSON**, byte a byte, para el jefe, el residente, quirófano y sin sesión. Una
lectura hacía **38 928 llamadas a funciones** (7 587 a `app.jefe()`, 282 a `app.config_censo()`);
ahora **1 536**. El tablero (4 lecturas a la vez por PostgREST) pasa de 2.1–3.0 s a 0.2–0.6 s.

## Tabla antes / después

### Dentro de la base (psql como `authenticated`, con RLS)

Conexión nueva por lectura: **frío** = la primera llamada (sin planes en la sesión, como un
PostgREST recién arrancado); **caliente** = mediana de las 5 siguientes. Mismos datos en las dos
bases (copia), carga de la máquina 4–7. ms.

| lectura | sesión | 42 antes frío / cal. | 42 después frío / cal. | 96 antes frío / cal. | 96 después frío / cal. |
|---|---|---|---|---|---|
| `censo_del_dia` | jefe | 1 377 / 1 708 | **237 / 104** | 3 578 / 3 437 | **232 / 146** |
| `censo_del_dia` | residente | 1 972 / 1 763 | **166 / 108** | 4 866 / 4 247 | **343 / 214** |
| `hoy_en_el_piso` | jefe | 56 / 41 | 55 / 35 | 82 / 46 | 50 / 35 |
| `hoy_en_el_piso` | residente | 65 / 41 | 42 / 26 | 62 / 43 | 74 / 52 |
| `programacion_servicio` | jefe | 213 / 173 | **55 / 28** | 320 / 261 | **73 / 44** |
| `pendientes_antiguos` | jefe | 157 / 127 | **73 / 31** | 202 / 202 | **64 / 25** |
| `entrega_de_guardia` | jefe | 498 / 362 | **100 / 60** | 957 / 702 | **87 / 54** |
| `entrega_de_guardia` | residente | 525 / 531 | **127 / 76** | 1 219 / 1 057 | **143 / 99** |

42 = la demo (`npm run bd:demo`, 41 + el del jefe). 96 = la demo duplicada en una base desechable
(dos corridas más de `sembrar.sql` en camas 401–430 y 501, sin retirar la anterior: 96 internados,
sobreocupado). «Residente» = dispositivo del personal con nombre declarado (un R de la demo).

### Por PostgREST (Supabase propio, Postgres 17 en Docker)

Frío = primera petición después de `docker restart` de PostgREST (conexiones nuevas); caliente =
mediana de 7. Incluye Kong y pasar ~220 kB (42) / ~510 kB (96) de JSON. Dos rondas alternando
antes/después; carga 4–8 (42) y ~10 (96). ms.

| lectura | sesión | 42 antes frío / cal. | 42 después frío / cal. | 96 antes frío / cal. | 96 después frío / cal. |
|---|---|---|---|---|---|
| `censo_del_dia` | jefe | 2 212–2 327 / 1 923–2 125 | **331–411 / 146–224** | 5 308 / 6 284 | **515–900 / 312–365** |
| `censo_del_dia` | residente | 2 637–2 732 / 2 127–3 022 | **279–329 / 197–247** | 4 708 / 5 584 | **731–882 / 432–1 026** |
| `hoy_en_el_piso` | jefe | 83–184 / 46–119 | 109–127 / 51–53 | 245 / 116 | 107–255 / 96–165 |
| `programacion_servicio` | jefe | 282–384 / 203–289 | 71–81 / 35–45 | 724 / 472 | 298–337 / 72–133 |
| `pendientes_antiguos` | jefe | 134–181 / 116–151 | 54–80 / 29–37 | 636 / 499 | 62–106 / 47–69 |
| `entrega_de_guardia` | jefe | 701–724 / 512–692 | 144–188 / 75–123 | 2 029 / 1 504 | 291–744 / 141–180 |
| `entrega_de_guardia` | residente | 908–940 / 759–850 | 117–147 / 105–109 | 1 856 / 1 345 | 298–718 / 234–354 |
| tablero (4 a la vez) | jefe | 2 467–3 032 / 2 087–2 327 | **358–633 / 196–289** | 5 543 / 5 305 | 1 421–1 788 / 873–1 321 |

Con la máquina cargada (20–25, otros escritores con sus e2e) el «antes» con 96 **pasó el
`statement_timeout` de 8 s** del rol `authenticated` (el modo de falla del tablero de
f1-siembra-demo) en 2 de 2 rondas; el «después» respondió en 0.4–0.7 s (jefe) y 0.3–0.7 s
(residente).

**Hoy en el piso, impreso, ficha.** `hoy_en_el_piso` no cambia de cuerpo (ya era ~20–50 ms); su
pantalla lee además `censo_del_dia` en paralelo, así que la pantalla baja lo mismo que el censo.
El impreso es `censo_del_dia` + dibujo: su lectura (2.0–2.2 s en f1-censo-impreso) es ahora la de
la tabla; el dibujo (~1 s) no lo toqué. Los embudos de salida, protocolo e «ingresar/listo» leen el
censo completo (ver «Lecturas de más»).

### Llamadas a funciones por lectura (`track_functions = all`, una lectura, 42, jefe)

| | antes | después |
|---|---|---|
| total | 38 928 | 1 536 |
| `app.jefe()` / `app.sesion()` | 7 587 / 7 216 | 214 / 204 |
| `app.servicio_id()` / `app.ambito()` | 3 766 / 3 028 | 101 / 94 |
| `app.config_censo()` | 282 | 3 |
| `app.umbral_espera_cama()` | 286 | 4 |
| `app.censo_labs_vigentes()` | 232 | 0 (en un paso) |
| `app.vigencia_labs()` / `semaforo_prequirurgico()` | 95 / 53 | 0 (`_de`: 42 / 42) |
| `app.normalizar_cie10()` | 1 427 | 0 (incrustada) |
| `app.censo_fila()` | 42 | 0 (`censo_filas`: 1) |

## Qué cambió y por qué

**Causa.** `app.censo_fila(e)` corría una vez por renglón y llamaba ~30 funciones, cada una con su
consulta. Cada consulta nueva vuelve a evaluar las políticas RLS (`servicio_id = (select
app.servicio_id()) and (select app.ambito()) = any(…)`: ~180 llamadas de identidad por renglón) y
varias recalculaban la configuración del servicio (2.7 ms cada vez, 7 veces por renglón), los
laboratorios vigentes (5 veces) y la vigencia (2 veces).

**0230 · `0230_censo_en_un_paso.sql`**

- `app.censo_reglas(estancias[])`: labs vigentes, valoraciones VPO/VPA, vigencia, semáforo,
  protocolo y si hay «Programar», para todas las estancias a la vez; cada tabla se lee una vez
  (agregados por estancia, unidos por `servicio_id` además de la estancia: la llave compuesta
  garantiza que es lo mismo).
- `app.censo_filas(estancias[] default null)`: todos los renglones en una sola consulta. La
  configuración, el umbral de espera, las camas censables y la identidad (es jefe, persona,
  `auth.uid()`) una vez por lectura. Las subconsultas por renglón quedan dentro de la misma
  consulta: sus políticas se evalúan una vez por lectura.
- Ambas son **SECURITY INVOKER** (como `censo_fila`): la RLS sigue decidiendo qué ve cada quien.
  No hay `security definer` nuevo ni `servicio` que venga del cliente.
- Reglas con ramas → funciones «_de» que reciben lo ya leído: `semaforo_de`, `vigencia_labs_de`,
  `vigencia_aplica_de`, `protocolo_de`, `avisos_de`, `programar_json_de`,
  `programar_condicion_con`, `cirugia_hb_control_de`, `puede_anular_ingreso_de`,
  `puede_anular_pendiente_de`, `pendiente_anulable_hasta_de`, `pendiente_nuevo_de`. Las de
  siempre (`semaforo_prequirurgico(e)`, `vigencia_labs(e)`, `protocolo_para_programar(e)`, …)
  quedan con la **misma firma** como envolturas: una sola copia de cada regla para el censo, el
  tablero, la ficha y los disparadores.
- Las que se repetían por renglón y no leen tablas, o leen en una consulta, van **sin SET** para
  que el planificador las incruste (`programar_json_de`, `pendiente_nuevo_de` y
  `cirugia_hb_control_de` como conjuntos de un renglón; los permisos y `pendiente_nace_solo` como
  expresiones; el `search_path` fijo solo es obligatorio en `security definer`, guarda 999).
- `app.censo_fila(e)` = `censo_filas(array[e.id])` (misma firma, para quien la llame).
- `censo_del_dia` y `entrega_de_guardia` leen los renglones con `censo_filas` (la entrega, una vez
  por paciente para todas sus secciones); `programacion_servicio` y `pendientes_antiguos`, protocolo
  y vigencia con `censo_reglas` (antes, por pendiente).
- `programacion_servicio` tenía el literal de la zona: ahora lee la zona de la unidad del servicio
  (`unidades.zona_horaria`, sin nulos y con esa zona por omisión: mismo resultado para todas las
  unidades que hay). La persona de la sesión en `censo_filas` se calcula como
  `app.personal_actual()` (declarado o el jefe) sin dar `execute` nuevo.
- Grants explícitos (revoke a `public`/`anon`; `authenticated` y, donde la envoltura lo tenía,
  `service_role`), lista blanca de la guarda 999 al día. Sin índices nuevos: los planes usan los que
  hay (`pendientes_abiertos (servicio_id, estancia_id)`, `laboratorios_estancia`,
  `valoraciones_estancia`, …). Sin vistas materializadas ni caché.

**0231 · `0231_cie10_en_linea.sql`.** `normalizar_cie10` y `cie10_empieza_con`: el mismo cálculo
como una sola expresión y sin `STRICT` (con NULL dan NULL igual), para que se incrusten. Eran 1 427
llamadas por lectura (96 internados: 3 218, ~30 ms) al comparar cada diagnóstico con cada prefijo
de «estancia esperada», metas y listas.

## Equivalencia demostrada

- **Prueba permanente `supabase/tests/230_censo_en_un_paso.sql`.** Conserva como `pg_temp` la
  copia literal de las 21 definiciones anteriores (las que cambian de cuerpo y `hoy_en_el_piso`,
  que llama a una de ellas) y compara **el texto JSON** de `censo_del_dia`, `hoy_en_el_piso`,
  `programacion_servicio`, `pendientes_antiguos` y `entrega_de_guardia` (o el error y su código),
  más, por cada estancia, cirugía y pendiente visible: `censo_fila`, semáforo, vigencia, aplica,
  protocolo, avisos, «Programar», condición viva, Hb de control y permisos/nuevo/nace solo; y
  `normalizar_cie10`/`cie10_empieza_con` sobre el catálogo y casos raros (nulos, vacíos, basura).
  Todo en la misma transacción (mismo `now()`), sin normalizar nada.
  - Dos unidades propias (A con jefe con segundo factor; B sin él, con su configuración) sembradas
    con las funciones de la app: protocolo con valores fuera de rango, valoraciones no apto y
    condicionada, «Programar» condicionado, esperas, fuera de la unidad, a cargo de otro servicio
    con actualización, cirugía realizada, egreso del día, pendiente de un residente (nuevo para el
    jefe) y pendientes ya vistos.
  - Recorre **todos los servicios con jefe de la base**, como jefe, dispositivo del personal con
    nombre, sin nombre, quirófano, y sin sesión; cada sesión comprueba que `censo_filas`/
    `censo_reglas` con los ids de las otras unidades no devuelven nada.
  - Como las copias anteriores llaman a las funciones de una consulta en su versión **vigente**
    (espera, salidas, metas, estancia esperada, labs, valoraciones…), si alguien cambia una sin
    cambiar `censo_filas` la prueba falla (probado: alterar `salidas_de_unidad_json` la tumba).
  - En `bd:todo`: 327 comparaciones en 9 casos, < 1 s. `scripts/probar-demo.sh` la corre además
    sobre la demo (1 877 comparaciones en 13 casos, ~45 s).
- Además, durante el trabajo: la misma comparación sobre la demo (42) y el censo sintético (96):
  **3 861 comparaciones, todas iguales** (jefe, residente, quirófano, sin nombre, dos unidades).

## Con `f1-cimientos-indicadores` (0240–0245)

Revisé `git diff foundation...f1-cimientos-indicadores -- supabase/migrations`. No toca
`censo_fila`, `censo_del_dia`, `entrega_de_guardia` ni ninguna función que yo reescribo. Sí cambia
funciones que la lectura usa: `dias_estancia` (0240), `llegada_urgencias` y su «aproximada» (regla
nueva, 0242), `espera_cama_json` (0242), `ocupacion_servicio` (0243) y `guardia_desde` (0245).

- `censo_filas` llama a todas ellas por su nombre (no las copia), incluida la llegada a Urgencias:
  la había copiado y la cambié a llamada justo por 0242 (cuesta ~5–10 ms con 42).
- **Probado en los dos órdenes** en bases desechables (todas mis migraciones + sus 0240–0245, en un
  orden y en el otro): sus pruebas modificadas y nuevas (016, 076, 150, 180, 182, 240, 242, 243,
  244) y la 230 pasan en ambos.
- **Orden de integración:** cualquiera funciona en la base. Pero `verificar-migraciones` exige que
  una migración nueva vaya después de la última fusionada: si cimientos entra primero, **hay que
  renumerar 0230 → 0250 y 0231 → 0251** (y el nombre de la prueba, si se quiere) al integrar; el
  contenido no cambia. Si entra primero esta rama, cimientos no necesita nada. Conflictos de texto
  esperables solo en `supabase/tests/999_guardas_globales.sql` (lista blanca: quedarse con las dos
  listas) y `src/tipos/bd.ts` (regenerar con la CLI).

## Lecturas de más en las pantallas (paso 4)

- **Tablero del jefe:** una lectura de cada cosa, en paralelo (`censo_del_dia` ya con `.catch`).
  Sin doble lectura. Del censo solo usa ocupación, esperas, fuera y carga: con 0.1–0.3 s ya no
  pesa.
- **Hoy en el piso:** `hoy_en_el_piso` + `censo_del_dia` en paralelo (la ficha se abre desde la
  lista). Necesarias las dos.
- **Embudos de salida (`PaginaSalida`), protocolo (`/censo/[estancia]/protocolo`) e
  «ingresar/listo»:** leen el **censo completo para usar un paciente**. Antes ~1.4–2 s; ahora
  ~0.1–0.25 s; un solo renglón con `app.censo_filas(array[id])` cuesta ~5 ms. No lo cambié: no es
  trivial (armarCenso necesita config y contadores; habría que exponer una lectura de un renglón y
  su tipo). Queda como propuesta.
- Entrega e impreso: una lectura cada uno.

## Lo que queda por encima de la meta y plan

- **Meta < 300 ms caliente / < 800 ms frío con 45:** se cumple dentro de la base (104–108 / 166–237)
  y por PostgREST sin carga (146–247 / 279–411).
- **96 internados por PostgREST:** residente caliente 432 ms (hasta 1 s con la máquina cargada) y
  frío 731–882. Lo que queda es, en este orden: ~100 evaluaciones de identidad por lectura (cada
  referencia a una tabla con RLS evalúa `servicio_id()` y `ambito()`; para un dispositivo cada una
  pasa por `estado_de_sesion`, que hace 3 consultas), serializar ~0.5 MB de JSON y Kong. Plan, si
  hace falta: (1) que `app.sesion()` no recalcule `estado_de_sesion` en cada evaluación de una
  misma sentencia (p. ej. `parametro_acceso` y `fin_de_acceso` en plpgsql, como 0190 con la
  identidad); (2) quitar las uniones repetidas a `estancias` dentro de `censo_reglas` (pasar la
  fila); (3) la lectura de un renglón para los embudos.
- La prueba 230 suma ~45 s a `probar-demo.sh` (compara 13 casos × 42 renglones contra las
  definiciones viejas, que son lentas). En `bd:todo` cuesta < 1 s.

## Verificación (árbol final, una sola vez)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 74 archivos, 809 pruebas en verde |
| `npm run build` | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=rendimiento npm run bd:todo` | **62 ✓, 0 ✗** (incluye 221, 222, 223, 230 y 999) |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 2026-12-31 23:50 | las tres ✓ (puerto propio 56731) |
| `npm run bd:demo:probar` (`BD_LOCAL` propio) | ✓ todo, incluida la 230 sobre la demo |
| `src/tipos/bd.ts` | regenerado con la CLI (supabase@3.4.0) contra mi Supabase con 0001–0231: solo agrega las funciones nuevas |
| e2e completa (`npx playwright test --workers=3`, Chromium y WebKit dentro de sus pruebas) | **237 pasan, 5 fallan, 88 omitidas** (carga de la máquina 40–51). Repetidas: `censo-adjuntos:188`, `salidas:332` y `residentes-guardias` completa pasan; las 2 de `egresos-de-hoy` (122 y 182) fallan siempre a esta hora, ver abajo |

**Las dos de `egresos-de-hoy.spec.ts` (de foundation, 0221) dependen de la hora del día:** fechan
un egreso «hace 13 h» y esperan «salió ayer»; después de las 13:00 de Mérida ese egreso es de hoy
(«registrado hoy · salió hoy 04:03»). No tocan nada de esta rama (`app.egresos_de_hoy` no cambia).
Hay que fechar el egreso «ayer» relativo al inicio del día local, no a ahora. Lo dejo para su
dueño.

Antes del reinicio del contenedor, una e2e completa sobre la versión anterior de esta rama (sin
foundation cd77b13) dio 234 pasan, 0 fallan, 83 omitidas.

Las medidas de la tabla «dentro de la base» son de antes del último cambio (la llegada a Urgencias
por función: + ~5–10 ms con 42); después del reinicio la máquina estuvo con carga 15–50 y no las
repetí; la equivalencia sí se volvió a comprobar en las dos bases (42 y 96) tras ese cambio.

Supabase propio detenido por nombre al acabar; borrados `.next`, `test-results`, `node_modules` de
la copia, `.env.local` y la carpeta del scratchpad.
