# I2 · Integración de la segunda tanda de Quirófano (11 dic 2026)

Rama local `i2-integra-tanda2` (sin push), desde `origin/quirofano` (`44bc2ca`: Q0, Q2C, Q2T y Q1).
Fusiona con `--no-ff` `q1f-festivos` (`b7c6b24`) y `q0b-entrada-quirofano` (`b0c7911`) y cierra las
costuras entre paquetes. Stack propio de Supabase `argus-i2` (API 55010, base 55011), base simple
`gestor_i2`.

## Fusiones y conflictos

| Archivo | Cómo |
|---|---|
| `src/tipos/bd.ts` | No a mano: regenerado con `npm run tipos:bd` contra el stack propio con 0850–0885. Es la unión exacta de los dos lados (+71 renglones de 0870 sobre `quirofano`); 0871 no lo cambia (`tipos:bd:verificar` en verde). |
| `supabase/tests/999_guardas_globales.sql` | Guarda 12 (lista blanca de quién ejecuta cada función): se conservan las 36 firmas de 0860–0862 (Q1) y las 12 de 0870 (Q1F), cada una con sus roles tal cual. Ninguna guarda se relajó. |
| `scripts/probar-vaciar.sh` | `CONSERVADAS`: las siete tablas del hospital (0860) y `festivos` (0870). `vaciar-pacientes.sql` se fusionó solo (las ocho «conservar»). |
| `q0b-entrada-quirofano` | Sin conflictos. |

## Costuras (migración 0871 y app)

**0871_quirofano_costuras_festivos.sql** (única migración nueva; no se editó ninguna ajena):

1. **Huella.** `app.quirofano_version` = la de 0862 (material del servicio de la sesión y las siete
   tablas del hospital, igual) + `public.festivos`. Festivos: TODOS los de la unidad, no solo los del
   rango: un festivo cambia los días hábiles de esperas que empezaron antes del rango visible
   (semáforo de 20 días hábiles) y la tabla es chica.
   **Guarda 22** (999): toda tabla de `public` con el disparador `quirofano` debe leerse en la huella
   filtrada por la unidad (`from public.<tabla> x where [x.servicio_id = v_servicio and]
   x.unidad_id = v_unidad`). Se autoprueba creando en un savepoint una tabla con el disparador y sin
   huella (debe nombrarla). Sin 0871 falla con «… fuera de la huella: festivos».
2. **Jornada electoral al estrenar.** La siembra va dentro de la PRIMERA siembra de
   `app.quirofano_sembrar` (0860, interna; cuerpo idéntico más `perform app.sembrar_festivos`).
   `app.fn_estrenar_quirofano` llega a ella sin cambiar firma ni cuerpo (por
   `quirofano_exigir_configurar`), y además la recibe la unidad cuyo anfitrión estrenó Acceso
   (`fn_estrenar_colegiada`) y cuyo jefe configura algo antes de pasar por el estreno: redefinir solo
   `fn_estrenar_quirofano` dejaba ese hueco. No se tocó ninguna función de Acceso. Idempotente y no
   revive la que el jefe anuló (lo decide `sembrar_festivos`).

Prueba `supabase/tests/871_quirofano_costuras.sql` (dos unidades): A sin anfitrión estrena → tiene la
jornada 2027-06-06 (`de_fabrica`); estrenar otra vez no la duplica; anulada no revive; B (anfitrión
sembrado por operador después de las migraciones) la recibe en su primera `fn_guardar_sala`; la
huella se mueve con un festivo de A dentro y fuera del rango y no con los de B (y al revés); B no ve
los festivos de A (directo ni con `festivos_de`), no anula un festivo vigente de A (P0002) y lo que
guarda va a B. Sin 0871 falla.

**Duplicados en TS** (`src/lib/dominio/quirofano/`):

| Qué | Antes | Ahora |
|---|---|---|
| `TurnoQuirurgico` | literal en `tiempo.ts` (Q2T) y del enum en `tipos.ts` (Q0) | `tiempo.ts` lo re-exporta de `tipos.ts` |
| `ORDEN_TURNOS` / `TURNOS_QUIRURGICOS` | dos arreglos iguales | `ORDEN_TURNOS = TURNOS_QUIRURGICOS` |
| `NOMBRE_TURNO` / `ETIQUETA_TURNO` | dos tablas iguales | `NOMBRE_TURNO = ETIQUETA_TURNO` |
| `EstadoMaterial` | literal en `tablero/tipos.ts` y del enum en `tipos.ts` | re-exportado de `tipos.ts` |

No se contradecían (mismos valores), pero podían divergir; el plan pone los tipos del contrato en
`tipos.ts`. Prueba nueva en `tipos.test.ts` (son el mismo objeto). Nombres y consumidores intactos.

Se dejan (adaptadores pendientes de Q2A, sin contradicción):
- `turnos.ts` (Q1) reutiliza `ventanaDeTurno`, `turnoDelMinuto` y `diaQuirurgico` de `tiempo.ts`
  (Q2T): el plan los ponía en `turnos.ts`; moverlos es solo cambio de lugar.
- `textoHorario` («20:30 en adelante», tablero) y `textoTurno` («… a 07:00 del día siguiente»,
  configuración): dos rótulos para dos pantallas.
- `tablero/ocupacion.ts` `ventanaEnSala` (sala con `turnos`/`finDeSemana`, `sinQuirofano`) frente a
  `tramos.ts` `duenoDelTramo` (espejo de la base): el tablero usará los tramos de la base cuando Q2A
  lo conecte.
- `tablero/tipos.ts` (`SalaTablero`, `CirugiaTablero`, `ContextoTablero.festivos`): tipos de vista.
- `festivos.ts`/`dias-habiles.ts`: Q1F completó el de Q2T sin cambiar firmas; prueba cruzada de diez
  años TS = base.

**Prueba 880 frágil.** Medía la mejor de tres corridas seguidas con tope 50 ms; bajo carga las tres
caen en la misma ráfaga («colles»: 25 ms en reposo; 74.9 y 57.8 ms con vitest y e2e al lado). Ahora:
el **mínimo de siete corridas separadas por 10 ms** (la carga solo suma; la pausa reparte las muestras
entre turnos del planificador) y **tope 100 ms**, justificado en la prueba: menos de la mitad de la
espera de 220 ms tras la tecla; ×4 sobre lo más lento en reposo; y las regresiones que protege siguen
muy arriba aun en reposo (sin el índice de trigramas «colles» tarda ~240 ms; sin el de texto completo,
~185 ms; medido aquí). Conserva primer resultado, conteos y demás.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 186 archivos, 1 982 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos, aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_i2 npm run bd:todo` | 166 de 166 (incluye 871, 880, 999, `festivos_cruzada.sh`) |
| `scripts/bd-reloj.sh` (matriz del CI) 07:05, 00:10 y 2026-12-31 23:50 | 498 de 498 |
| `BD_RELOJ_ACCION=demo` 07:02, 07:47, 00:10, 2026-12-31 23:50, 2027-01-01 07:02 | 5 de 5 |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde |
| Supabase propio (`supabase db reset`) + `npm run supabase:probar` | 166 de 166, con Realtime real |
| `npm run tipos:bd` + `npm run tipos:bd:verificar` | al día |
| e2e completa (`npm run e2e -- --trace off`) | **569 pasan**, 172 saltadas, 23 fallan: las 23 son WebKit (`Executable doesn't exist at /opt/pw-browsers/webkit-2359`; con el WebKit de `obra/pw`: «Host system is missing dependencies»), incluida `columnas-tipo-hospital:622`. Ninguna otra falló. |

## Intermitentes de la e2e (no fallaron en la corrida completa)

Se repitieron las doce reportadas por los escritores con carga artificial (vitest `--maxWorkers=3` +
`bd:todo` a la vez, Playwright `--workers=4`, `--repeat-each` 3–12) en esta rama y en `origin/develop`
limpio (`70d8985`, su propio build y el mismo stack reiniciado con sus migraciones). Fallas/corridas:

| Prueba | I2 | develop | Síntoma e hipótesis |
|---|---|---|---|
| `censo-contraido.spec.ts:325` | 1/3 | 3/6 | `route.fulfill: Route is already handled!` (343): el manejador de la prueba hace `fetch` y luego `fulfill` de una ruta que otra petición (reintento) ya resolvió. Prueba de Piso; no es de Quirófano. |
| `pase-de-visita.spec.ts:327` | 1/3 | 1/6 | Escape no regresa a `/hoy` en 20 s (387) / `[data-opciones-jefe]` no aparece (381): navegación lenta bajo carga. Preexistente. |
| `acceso-sin-telegram.spec.ts:39` | 1/15 | 1/18 | `mensaje` indefinido (78): la prueba lee `__compartido` justo tras el clic, sin esperar a que `navigator.share` se llame (carrera de la prueba). Preexistente. |
| `acceso-proveedores-jefatura.spec.ts:57` | 2/29 | 0/32 | No aparece «¿Le enviaste su código…» (113) tras «Compartir»: mismo paso y mecanismo que la anterior. Quirófano no toca ese código (Acceso, `agregar-personas`); diferencia no significativa (ambas fallas en la primera tanda tras reiniciar la base). Vigilar. |
| `ficha-lecturas.spec.ts:53` | 1/20 | 0/20 | `leerFotosDePendientesAccion` (`_piso/acciones-adjuntos.ts`) llamada 2 veces al abrir la ficha: la ficha se vuelve a montar bajo carga. Piso, sin cambios de Quirófano; no concluyente. |
| `en-vivo-en-toda-la-app.spec.ts:301`, `:335` | 0/3 | 0/6 | No se reprodujo con un build válido. |
| `diferir-alta-donadores-protocolo.spec.ts:210` | 0/9 | 0/12 | No se reprodujo. |
| `aviso-de-asignados:163`, `historico-de-laboratorios:422`, `estados-automaticos:75`, `acceso-telegram:228` | 0/3 | 0/3 | No se reprodujeron. |

(Una primera corrida en develop dio 11 fallas falsas: su build se hizo antes de escribir su
`.env.local` y el cliente no tenía URL de Supabase; se descartó y se repitió con el build correcto.)

## Dudas para el orquestador

1. La jornada se siembra en `quirofano_sembrar` y no en el cuerpo de `fn_estrenar_quirofano` (cubre
   también al anfitrión estrenado por Acceso). Si se prefiere literal en `fn_estrenar_quirofano`, es
   una línea.
2. `sembrar_festivos` siembra solo 2027-06-06: una unidad que estrene después de esa fecha recibe un
   festivo pasado (inofensivo). Jornadas 2030 en adelante siguen pendientes (duda 3 de Q1F).
3. La guarda 22 exige la forma `from public.<tabla> x where … x.unidad_id = v_unidad`; un paquete que
   escriba la huella de otra manera tendrá que ajustar la guarda o su consulta.
4. `acceso-proveedores-jefatura:57` y `acceso-sin-telegram:39` comparten un paso frágil
   (compartir): conviene que la sesión de Acceso espere la llamada a `navigator.share` en la prueba.
