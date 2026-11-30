# F1 · Pruebas sin hora (rama `f1-pruebas-sin-hora`, desde `origin/foundation`)

Objetivo: que la suite de base de datos, la semilla y las pruebas unitarias no dependan de la
hora del día, del día de la semana, del fin de mes/año ni del cambio de guardia (07:00 de Mérida),
y dejar una forma de **demostrarlo** corriendo la suite "como si fueran" otras horas.

## Resumen

- **Caso 3 (044, 07:57): defecto de la PRUEBA, no del producto.** `app.hoy_en_el_piso()` es
  correcta y coherente con la decisión del 29-nov ("Guardia: cuenta de 07:00 a 07:00";
  "Cómo va la guardia: … cirugías del día"). La prueba fechaba las dos cirugías realizadas en
  `now() − 3 h … now() − 1 h`, y entre las 07:00 y las 10:00 de Mérida eso cae en la guardia
  **anterior**. Corregida: las cirugías se fechan dentro de la guardia en curso y antes de ahora.
  Sin migración nueva.
- **Otro frágil encontrado y corregido:** 080 buscaba el PIN `1234`/`4321` como **subcadena** del
  JSON de la bitácora; sellos de tiempo con microsegundos y UUID aleatorios lo contienen a veces
  (falló así en una corrida a las 07:25). Ahora busca el PIN como **valor** en cualquier nivel del
  JSON (`jsonb_path`) y además que no aparezca un hash bcrypt (`$2x$NN$`), en `antes` y `despues`
  (más estricta que antes, no menos).
- **Coherencia de zona:** `current_date` (zona de la SESIÓN: UTC en CI) → `app.fecha_merida(now())`
  en 013, 014, 016, 040, 077 y 080. Ninguna fallaba en la matriz, pero dependían del `timezone` del
  servidor; ahora la matriz pasa igual con el servidor en `America/Merida`.
- **Mecanismo:** `scripts/bd-reloj.sh`: Postgres 16 desechable con **libfaketime**, fuera de la base
  (sin `app.ahora()`; ver "Por qué no un reloj en la base").
- **CI:** job nuevo `base-de-datos-horas` (07:05, 00:10 y último día del mes 23:50, en paralelo).
  Localmente: 124 s en 4 núcleos con otros escritores; en CI ≈ 2–2.5 min con la instalación.
- `scripts/bd-local.sh`: el registro de cada prueba era `/tmp/bd-prueba.log` fijo; dos escritores (o
  dos horas en paralelo) se pisaban la salida. Ahora `mktemp` por corrida.

## Los tres casos

| # | Dónde | Causa | Tipo | Estado |
|---|---|---|---|---|
| 1 | `semilla.sql`, labs "ingreso + 2 h / + 3 h" | futuro pasada la medianoche | prueba (dato) | ya acotado con `least(…, now())` (antes de esta rama) |
| 2 | `semilla.sql`, "inicio de guardia + 30 min" | futuro entre 07:00 y 07:30 | prueba (dato) | ya acotado (antes de esta rama) |
| 3 | `044_censo_decisiones.sql` §9 | cirugías en `now() − 3 h…− 1 h`: guardia anterior de 07:00 a 10:00 | **prueba** (dato) | corregido aquí |

Detalle del 3: `hoy_en_el_piso()` (versión vigente en 0090) cuenta como realizadas de hoy las que
tienen `coalesce(entrada_quirofano, salida_quirofano)` en `[guardia_desde, guardia_desde + 24 h)`, y
como programadas las de `cirugia_preparacion.fecha_cirugia = fecha_merida(guardia_desde)`. Las dos
se miden por **guardia**, igual que `entrega_de_guardia()` (posoperados) y la bitácora del censo.
A las 07:57 la cirugía de la prueba entró a las 04:57 y salió a las 06:57: ambas en la guardia
anterior. No es "una cirugía de hace una hora que no cuenta como de hoy": es una cirugía de la
guardia pasada, que es justo lo que se decidió. Arreglo en la prueba: entrada y salida en los
tercios del tramo `guardia_desde() → now()` (siempre dentro de la guardia y nunca en el futuro,
también a las 07:00:00).

## Auditoría de lo frágil (B)

Revisado con grep (`now()`, `current_date`, intervalos, `guardia_desde`, `fecha_merida`,
`fecha_bitacora`, `isodow`, horas literales, `clock_timestamp`) y con la matriz de horas.

| Archivo | Qué | ¿Frágil? | Acción |
|---|---|---|---|
| tests/044 §2/§9 | cirugías `now() − 3 h … − 1 h` contadas por guardia | **sí** (07:00–10:00) | corregido |
| tests/080 §PIN | `like '%1234%'` sobre el JSON de la bitácora | **sí** (aleatorio, ~1 de cada pocas decenas de corridas) | corregido |
| tests/013, 014, 016, 040, 077, 080 | `current_date` (zona de sesión) | dependía del `timezone` del servidor | → `app.fecha_merida(now())` |
| tests/031 y `concurrencia_turnos.sh` | horario `"00:00"–"23:59"` con `cierra` exclusivo | **sí**, de 23:59:00 a 23:59:59 (y un cruce de medianoche de segundos en la de concurrencia) | **Requiere decisión** (abajo); demostrado a las 23:58:50 |
| tests/031 "día sin atención" | `isodow` relativo a hoy | no | — |
| tests/016, 040 (prealta 24 h), 071, 093 | cirugías `now() − N h`; asertan relojes relativos a `now()`, no a la guardia | no | — |
| tests/020 (semilla) | `fecha_bitacora(salida) >= fecha_bitacora(now()) − 1` y prealtas `> now()` | no (semilla ya acotada; toda la prueba en una transacción) | — |
| tests/001 | fechas literales (cruce de año, 07:00) | no: son instantes fijos | — |
| tests/010, 011, 012, 018, 050, 070, 076, 077, 080 | `now() ± intervalo` relativos dentro de una transacción | no | — |
| `semilla.sql` | `semilla_hora()` acotada a `[medianoche de hoy, now() − 10 min]`, labs con `least(…, now())`, cirugías realizadas ≥ 1 día o `hace_horas` ≥ 17 | no (matriz verde) | — |
| `e2e/apoyo/*.ts`, `jefatura.spec.ts`, `censo-adjuntos.spec.ts`, `calendario-zona.spec.ts` | `Date.now() − N h`, fecha de Mérida con UTC−6, hora `00:00` de hoy, reloj fijo | no para la hora; ver "cruces" abajo | — |
| pruebas unitarias (vitest) | ninguna usa `new Date()`/`Date.now()` sin inyectar `ahora` | no: 565/565 a 00:10, 06:50, 07:05, 07:25, 07:57, 12:00, 23:50 y 31-dic 23:55 con `TZ=UTC` y libfaketime | — |
| migraciones | `::date` / `current_date` / `extract(hour…)` sin zona | no hay: todo pasa por `fecha_merida`/`fecha_bitacora`/`at time zone 'America/Merida'` | — |

Cruces que ninguna hora fija detecta (no corregibles en la prueba, documentados): una prueba que
abre dos transacciones o dos peticiones HTTP separadas por las 07:00:00 o las 00:00:00 (p. ej. e2e
"egresar y Deshacer": el deshacer vale hasta el corte de las 07:00, por diseño). Ventana: segundos
por día. La matriz incluye 06:59:30 (la suite cruza las 07:00 a media corrida) y pasó.

## Mecanismo (C): `scripts/bd-reloj.sh`

```bash
scripts/bd-reloj.sh "2026-11-30 07:57"                         # una hora
BD_RELOJ_PARALELO=1 scripts/bd-reloj.sh "07:05" "00:10" "2026-12-31 23:55"   # varias a la vez
BD_RELOJ_ZONA_SERVIDOR=America/Merida scripts/bd-reloj.sh "23:50"            # otra zona de sesión
```

- `initdb` en un directorio temporal, puerto propio (55432 o el que digas en `BD_RELOJ_PUERTO`;
  consecutivos en paralelo), solo `localhost`, `fsync=off`. Arranca con
  `LD_PRELOAD=libfaketime.so.1 FAKETIME=±Ns` (desfase fijo respecto del reloj real, el mismo en
  postmaster, backends y cliente; el reloj sigue corriendo) y corre `scripts/bd-local.sh todo`
  contra él. Al terminar lo detiene y borra. Sin Docker; no toca el Postgres compartido.
- Requisitos: `postgresql-16` (servidor) y `faketime` (`apt-get install faketime`). Como root usa el
  usuario `postgres` para `initdb`/`pg_ctl`.
- Sirve igual para vitest: `TZ=UTC LD_PRELOAD=…/libfaketime.so.1 FAKETIME=±Ns npx vitest run`.

### Por qué no un reloj en la base (`app.ahora()`)

Evaluado y descartado. Para desplazarlo hace falta algo que la sesión pueda fijar, y en Postgres
cualquier rol (incluidos `authenticated` y `anon`, vía cualquier función que lo permita o
`set_config`) puede fijar un parámetro con punto; restringirlo exige una extensión en C con un GUC
`PGC_SUSET`, que Supabase no permite. Un desplazamiento alcanzable desde la app burlaría el plazo
de deshacer egreso (corte 07:00), la caducidad de enlaces y cartillas, la ventana de subida, el
bloqueo de dispositivo/PIN, los límites de intentos y los sellos de la cadena de auditoría. Además
obligaría a cambiar cada `now()` y `default now()` de 40 de las 55 migraciones. libfaketime vive solo en el
servidor desechable de pruebas: en producción no existe ninguna puerta.

## Matriz de horas (America/Merida)

Suite completa (`bd-local.sh todo`: migraciones + 29 `.sql` + 7 `.sh`). Servidor en UTC salvo donde
se indica. "Antes" = `origin/foundation` sin estos cambios (mismo arnés).

| Hora de Mérida | Antes | Después |
|---|---|---|
| 2026-11-30 00:10 (lun) | ✓ | ✓ |
| 2026-11-30 06:50 | ✓ | ✓ |
| 2026-11-30 07:05 | ✗ 044 (`cirugias_hoy.realizadas = 0`) | ✓ |
| 2026-11-30 07:25 | ✗ 044; en otra corrida ✗ 080 (PIN como subcadena) | ✓ |
| 2026-11-30 07:57 | ✗ 044 (el caso reportado; también con el reloj real) | ✓ |
| 2026-11-30 12:00 | ✓ | ✓ |
| 2026-11-30 23:50 | ✓ | ✓ |
| 2026-11-30 23:55 (fin de mes) | — | ✓ |
| 2026-12-31 23:55 (fin de año, jue) | ✗ `concurrencia_turnos.sh` (corrida cargada: llegó a las 23:59) | ✓ |
| 2027-01-01 06:50 (año nuevo antes del corte) | ✓ | ✓ |
| 2026-12-01 06:59:30 (la suite cruza las 07:00) | — | ✓ |
| 2026-12-05 12:00 (sábado) | ✓ | ✓ (también con servidor en `America/Merida`) |
| 2027-02-28 23:50 (fin de febrero, dom) | ✓ (23:55) | ✓ |
| 2026-11-30 07:05 y 23:50 con servidor en `America/Merida` | — | ✓ |
| 2026-11-30 23:58:50 (demostración) | — | ✗ 031 "Fuera del horario de atención": conocido, ver Requiere decisión |

Además: `BD_LOCAL=gd_sin_hora npm run bd:todo` contra el Postgres compartido con el reloj real
(08:31 de Mérida, dentro de la ventana del caso 3): verde.

## Verificación

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run pruebas` ✓ (565/565, y también bajo libfaketime en
  las 8 horas) · `npm run verificar` ✓ · `npm run build` ✓ · formato de lo cambiado ✓.
- `bd:todo` en la matriz de arriba ✓.

## Lo que no corrí

- **e2e**: no toqué semilla, migraciones ni fixtures de `e2e/` (solo pruebas SQL, guiones y CI), así
  que no los corrí. Tampoco `supabase:probar` (Supabase en Docker): las pruebas SQL cambiadas son las
  mismas que corre ese paso, y ya pasan en Postgres 16 a todas las horas.
- `pruebas:worker`: no tiene dependencias de hora (revisado) y no lo toqué.
- El job nuevo de CI no lo pude ver correr (sin `push`). Supone `ubuntu-latest` con `apt`; si la
  imagen no trae `postgresql-16`, el paso lo instala.
- No reinicié el daemon de Docker ni lo usé.

## Requiere decisión

1. **Turnos de atención: el último minuto del día no se puede abrir.** `cierra` es `HH:MM` hasta
   `23:59` y exclusivo (`ahora < cierra`), así que ninguna configuración atiende de 23:59:00 a
   23:59:59. Por eso 031 y `concurrencia_turnos.sh` (que configuran "todo el día" como
   `00:00–23:59`) fallan si corren en ese minuto (demostrado a las 23:58:50), y no hay forma de que
   la prueba lo evite sin debilitarla. Opciones: (a) aceptar `"24:00"` como cierre ("hasta
   medianoche") en `app.turnos_atencion_validos` (migración 0140+) **y** en
   `src/lib/dominio/turnos.ts` (si no, `leerConfigTurnos` trataría la configuración como basura) y
   ver cómo lo captura la pantalla (hoy un selector de hora no llega a 24:00); o (b) dejarlo: el uso
   real es consulta matutina; el CI tiene ~1/1440 de probabilidad de caer en ese minuto (por eso el
   job de horas corre el fin de mes a las 23:50 y no a las 23:55). No lo cambié porque toca producto
   y pantalla.
2. **Cirugía que cruza las 07:00.** "Cirugías de hoy" y "posoperados" usan
   `coalesce(entrada_quirofano, salida_quirofano)`: una cirugía que entra a las 06:30 y sale a las
   08:00 cuenta en la guardia anterior y no aparece en la actual. Es coherente con lo decidido, pero
   conviene confirmarlo con el dueño (alternativa: contar por salida).
3. ¿Mantener el job `base-de-datos-horas` en cada PR o solo en `push` a `develop`/`main`? Hoy corre
   en ambos (≈ 2–2.5 min en paralelo con los demás jobs).
