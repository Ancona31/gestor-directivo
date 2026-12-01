# f1-ausencias-sin-motivo — de las ausencias ajenas, solo «ausente»

Rama local `f1-ausencias-sin-motivo`, desde `foundation` (fast-forward). Sin push. Migración **0270**
(el rango 0270–0279 es mío; 0271–0279 quedan libres).

Regla (dueño, 1 dic; `docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md` ronda 1;
`docs/especificacion/quirurgico.md` Agenda punto 9; `docs/propuestas/modelo-quirofano-y-agenda.md`
§9.2): **de las ausencias de otras personas, el personal solo ve «ausente» y las fechas para operar
(hoy falta, hasta cuándo); el motivo lo ven el jefe (y su suplente vigente) y la propia persona
sobre las suyas.**

No cambié quién captura ausencias ni su modelo, ni grants de escritura (eso es de
`f1-endurecer-piso`), ni la Agenda ni la programación.

## Qué cambió en la base (0270)

Se hace cumplir en la base, no solo en la interfaz. Quién puede ver el motivo se decide en un
solo lugar:

- **`app.motivo_ausencia_visible(persona)`** (security definer, sin EXECUTE para nadie): verdadero
  si la sesión es del jefe (`app.es_jefe()`, que ya incluye al suplente con suplencia vigente) o si
  `persona` es la declarada en la sesión (`app.personal_declarado()`, su teléfono o la computadora
  del piso que desbloqueó con su PIN) en ámbito personal o quirófano. Sin sesión del servicio:
  falso.
- **Política `ausentismos_leer`** (reemplazada): `servicio_id = app.servicio_id()` y (jefe, o
  ámbito personal/quirófano con `personal_id = app.personal_declarado()`). Es decir: la fila
  (tipo y nota) solo la leen el jefe y la propia persona. RLS sigue activa y forzada; sin cambio de
  grants (el `select` de tabla de 0016 se queda; quien no pasa la política no ve filas).
- **`app.cobertura_personas`** (misma firma, mismo cálculo): la columna `motivo` pasa a
  `case when au.desde is not null and app.motivo_ausencia_visible(p.id) then au.tipo::text end`.
  Con eso `app.cobertura_guardia`, `app.guardia_en` (Hoy en el piso, tablero, entrega),
  `app.calendario_guardias` (solo jefe) y cualquier lectura futura de la cobertura lo respetan sin
  tocar su código. `ausente` y `ausente_hasta` no cambian: la entrega (`guardia_que_cierra`,
  0219/0222) sigue igual.
- **`app.ausentes(p_desde, p_hasta)`** (nueva; `authenticated`): ausencias vigentes del servicio en
  un periodo de hasta 93 días: persona, tipo de personal, desde, hasta y `motivo` (nulo si no es
  visible). Es la lectura que prevé el modelo §9.2 para «los demás»; hoy ninguna pantalla la usa
  (la usará la Agenda). Servicio de la sesión en su primera línea; jefe, personal o quirófano.

### Para integrar con los otros escritores

- **`f1-cimientos-indicadores` (0245)** reescribe `app.dia_de_guardia`, `app.guardia_desde` y
  `app.guardia_en`. **No toqué ninguna de las tres, ni `app.cobertura_guardia`: cero líneas cambiadas en ellas.** De 0174 solo reescribí `app.cobertura_personas`,
  y en ella una sola expresión (el 5.º campo del `select`): `au.tipo::text` →
  `case when au.desde is not null and app.motivo_ausencia_visible(p.id) then au.tipo::text end`.
  El resto del cuerpo es idéntico a 0174 (comprobado contra `0174_guardias_funciones.sql:71-86`).
  0245 y 0270 se aplican en cualquier orden sin conflicto.
- **`f1-endurecer-piso` (0250)** revoca `insert, update` de `ausentismos` y vuelve a dar
  `insert (…)` y `update (anulado_en)`. No toqué grants ni las políticas de alta/edición; solo la
  de lectura (`ausentismos_leer`). El alta del jefe con `.select("id")` sigue pasando (lee su fila).
- **`supabase/tests/999_guardas_globales.sql`**: dos renglones nuevos en la lista blanca de la guarda
  12, justo después de `app.calendario_guardias(date, date)`:
  `app.motivo_ausencia_visible(uuid)` → `{}` y `app.ausentes(date, date)` → `{authenticated}`. Si
  otra rama agrega renglones en ese mismo punto, el conflicto es solo de texto.
- **`supabase/tests/016_ajustes_censo.sql`**: dos aserciones fijaban la regla vieja («el personal
  ve las ausencias», «quirófano ve las ausencias», `count = 1`). Ahora comprueban la nueva: la fila
  no la leen (`count = 0`) y por `app.ausentes` saben que está ausente, sin motivo. No es relajar:
  el dueño cambió la regla.
- **`src/tipos/bd.ts`** regenerado con la CLI (solo agrega `ausentes` y `motivo_ausencia_visible`).

## Inventario de lecturas revisadas

Grep de `ausentismos`, `personal_ausente`, `cobertura_personas`, `cobertura_guardia`, `faltan`,
`motivo`, `ausente_hasta` en `supabase/migrations`, `src`, `worker`, `scripts`, `e2e`, demo y semilla.

| Lectura | Quién | ¿Entregaba el motivo ajeno? | Ahora |
|---|---|---|---|
| Tabla `public.ausentismos` (política `ausentismos_leer`, 0016) | jefe, personal, quirófano | **Sí**: fila completa (tipo y nota) | Jefe todas; los demás solo las propias |
| `app.cobertura_personas` (0174) → `cobertura_guardia` → `guardia_en` | jefe, personal, quirófano | **Sí**: `faltan[].motivo` | Motivo nulo salvo jefe o la propia persona |
| `app.calendario_guardias` (0174) | solo jefe | Al jefe (correcto) | Igual |
| `app.guardia_que_cierra`, `entregas_no_hechas`, `estado_entrega`, `entrega_del_relevo` (0219, 0222) | interno | No (solo `ausente`) | Igual |
| «No se entregó» y estado de la entrega en Hoy y tablero (`app.estado_entrega`, `app.entregas_no_hechas_mes`, `_piso/LineaEntrega.tsx`; 0219, 0222) | todos | No: guardias y conteos, sin personas ni motivos | Igual |
| `app.personal_ausente` (0016) → rol, ingreso, carga por médico (0030, 0071, 0074, 0075) | interno / jefe | No (booleano) | Igual |
| `app.rol_del_servicio` (0030) | solo jefe | No (`ausente`, `ausente_hasta`) | Igual |
| `auditoria.cambios` (lleva `antes`/`despues` de `ausentismos`) | nadie de la app (guarda 9) | No | Igual |
| Vistas de `public` | — | No hay ninguna sobre `ausentismos` (la prueba lo comprueba) | — |
| Realtime | — | Apagado (`config.toml`); además respeta RLS | — |
| Impreso del censo (`src/lib/datos/censo/impreso.ts:240`) | quien imprime | No: solo nombres («falta: …») | Igual |
| Plantilla y Residentes (`jefatura/datos.ts:120`, lee la tabla) | solo jefe | Al jefe (correcto) | Igual |
| `src/lib/datos/guardias.ts` (`leerGuardiaEn`, `relevoDeLaEntrega`) | todos | Pasaba lo que daba la base | Tipo `motivo: string \| null` |
| Línea «Guardia de hoy» (Hoy en el piso y tablero, `_piso/LineaGuardia.tsx`) | todos | **Sí**: «Falta: X (vacaciones)» | «Falta: X (ausente)»; jefe y la propia persona, el motivo |
| Entrega de guardia (`EntregaGuardia.tsx`, último paso) | todos | **Sí**: «Falta · Vacaciones» | «Ausente»; jefe y la propia persona, «Falta · Vacaciones» |
| Pantalla de Guardias (`jefatura/guardias/Guardias.tsx`) | solo jefe | Al jefe (correcto) | Usa `textoAusencia` (si un día llegara nulo, «Ausente hasta el 5 dic») |
| Calendario de muestra (`componentes/calendario`, `/muestra-calendario`) | maqueta con datos ficticios | Pintaba el motivo | Acepta motivo nulo: «ausente» / «Ausente, sin suplente» (lista para la Agenda) |
| Worker (Telegram) | — | No lee ausencias | — |
| Demo y semilla (`supabase/demo`, `supabase/seed`) | dueño | — | Sin cambio; `bd:demo:probar` en verde |

## Interfaz

Misma distribución y mismos toques; solo cambia el texto cuando la base no manda el motivo.
`textoAusencia(motivo)` (`src/lib/dominio/plantilla.ts`) da el nombre del tipo o «Ausente».

Capturas en `docs/capturas/f1-ausencias-sin-motivo/` (390 px en WebKit/iPhone 15 y 1440 px en
Chromium; el residente de la Guardia A está de vacaciones; las ve un residente de la Guardia B y el
jefe): `*-residente-hoy` («Falta: … (ausente)»), `*-residente-entrega` («Ausente»),
`*-jefe-tablero` («Falta: … (vacaciones)»), `*-jefe-entrega` («Falta · Vacaciones»).
Se regeneran con `CAPTURAS_AUSENCIAS=1 npx playwright test e2e/capturas-ausencias-sin-motivo.spec.ts`.

## Pruebas

- **SQL `supabase/tests/270_ausencias_sin_motivo.sql`** (adversaria, dos unidades). Papeles: jefe de
  A; suplente de jefatura vigente (y la misma cuenta sin suplencia); médico de base sin ausencia;
  médico de base con ausencia propia; residente con ausencia propia y el compañero; computadora del
  piso bloqueada al nacer, desbloqueada con el PIN de un residente y vuelta a bloquear con
  «Terminar» (`fn_bloquear_ahora`); quirófano sin nombre; teléfono de un residente de la unidad B y
  jefe de B; sin sesión. Vías: tabla (también filtrando por `tipo` y pidiendo la fila por id),
  `update` sobre la fila ajena (no la alcanza), `guardia_en` (actual y las dos guardias del relevo),
  `calendario_guardias`, `ausentes`, y llamadas directas a `cobertura_personas`,
  `cobertura_guardia` y `motivo_ausencia_visible` (sin EXECUTE). Comprueba además que el `hasta`
  sí llega, que hay una sola política de lectura, que ninguna vista expone la tabla, y que B no ve,
  anula ni da de alta nada de A. **Prueba de mutación**: con la política vieja falla («base tabla:
  nada ajeno»); con `motivo_ausencia_visible` siempre verdadera falla («base guardia: …»).
- Vitest: `plantilla.test.ts` (nuevo, `textoAusencia`) y un caso en `apariencia.test.ts`.
- E2E `residentes-guardias.spec.ts` («un residente de vacaciones…»): un médico de base lee
  «(ausente)» y no «vacaciones»; el propio residente, en su teléfono, «(vacaciones)»; el jefe, en
  su tablero, «(vacaciones)». La prueba de capturas también lo afirma en la entrega (390 WebKit y
  1440 Chromium).

## Verificación

Supabase propio: proyecto `gd-ausencias`, API 58421, base 58422, carpeta
`<scratchpad>/ausencias-sb`; app en `E2E_PUERTO=3174`. Base local de bd-local: `BD_LOCAL=ausencias`.

Corrida final sobre el árbol final (HEAD con `foundation` cd77b13 ya incluida: `git merge foundation`
→ «Already up to date»; 0221–0222 y las lecturas nuevas de entrega estaban en la base de la rama).
El contenedor se reinició a media tarea: levanté de nuevo `dockerd`/Postgres y mi stack, y repetí
**toda** la verificación.

| Comando | Resultado |
|---|---|
| `npm run lint` | limpio |
| `npm run tipos` | limpio |
| `npx vitest run --maxWorkers=3` | 75 archivos, **812 pruebas, todas pasan** (en una corrida anterior con carga ~25 en 4 núcleos fallaron dos pruebas de tiempo del PDF, `pdf.test.tsx` «< 8000 ms»; solas pasan y en la corrida final pasan) |
| `npm run build` | correcto |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0270 libre frente a develop), frontera, secretos y aislamiento limpios (sin `'America/Merida'` nuevo) |
| `BD_LOCAL=ausencias npm run bd:todo` | **62/62** (incluye 270 y 999) |
| `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"` | las tres horas en verde (186 ✓, 0 ✗) |
| `BD_LOCAL=ausencias_demo npm run bd:demo:probar` | verde (siembra, resiembra, retira; guardas globales en verde) |
| `src/tipos/bd.ts` | regenerado con la CLI (`supabase gen types --workdir <mía>`); tras el reinicio, idéntico |
| E2E completa (`--workers=3`, Chromium y los WebKit de cada spec) | **239 pasan, 89 omitidas, 3 fallan.** `censo-pantallas:36` (cifras de la semilla) pasó sola. `egresos-de-hoy:122` y `:182` fallan también solas: dependen de la hora UTC (la prueba fija la zona de la unidad en la que «ahora es mediodía» y espera «salió ayer» para un egreso de hace 13 h; corridas a las 23:29 UTC la app pinta «hoy»). Son de `foundation` (f1-cierre-piso-3), no leen ausencias y no las toqué. Las de esta rama pasan: `residentes-guardias:487` y `capturas-ausencias-sin-motivo` (con `CAPTURAS_AUSENCIAS=1`) |

Limpieza: stack `gd-ausencias` detenido por nombre (`supabase stop --workdir <mía> --no-backup`), su
carpeta del scratchpad borrada, bases `ausencias` y `ausencias_demo` eliminadas, y `.next`,
`test-results`, `.env.local` y cachés de la rama borrados.

## Requiere decisión

1. **El jefe en una sesión de dispositivo.** «Jefe» es la cuenta de jefatura (o la del suplente con
   suplencia vigente). Si el jefe desbloquea la computadora del piso con su PIN o usa un enlace
   personal en su teléfono, esa sesión es de personal: ve «Ausente» en las ausencias ajenas (y el
   motivo de las suyas). Me pareció lo prudente (la computadora del piso la ve más gente). ¿Así, o
   el jefe con su nombre declarado debe ver el motivo en cualquier sesión?
2. **Texto de la línea de guardia.** Quedó «Falta: Nombre (ausente)» para quien no es jefe,
   siguiendo el formato de antes. Alternativa más corta: «Falta: Nombre». No cambia toques.
3. **`app.ausentes`** existe y está probada, pero ninguna pantalla la usa todavía: es la lectura
   prevista para la Agenda («Mis días», «Hoy y mañana»). Si se prefiere no tenerla hasta la Agenda,
   se retira sin tocar lo demás.
4. **La propia persona no tiene dónde ver sus ausencias** fuera de la línea de guardia (si es
   residente y le toca). La base ya se lo permite (tabla y `ausentes`); la pantalla es de la Agenda.
5. **Suplencias de guardia (futuras, `guardia_suplencias.motivo`)** y la lista de choques de la Agenda
   (revisión I21 a) tendrán el mismo problema: el motivo de la suplencia suele decir por qué falta el
   otro. Cuando se construyan, que pasen por `app.motivo_ausencia_visible` o queden solo para el
   jefe.
6. El espejo de dominio `src/lib/dominio/guardias.ts` sigue calculando `faltan` con el tipo (es la
   vista del jefe y sus pruebas reflejan las de la base); no lo usa ninguna pantalla para el personal.
