# f1-cierre-final-piso — integración del cierre del módulo de Piso

Rama local `f1-cierre-final-piso` (sin push), desde `foundation` (`cd77b13`, avance rápido; su
árbol es idéntico a `origin/develop`). Integra, en este orden y con `--no-ff`:

| # | Rama | Migraciones | Qué trae |
|---|---|---|---|
| 1 | `f1-rendimiento-censo` | 0230–0231 | lectura del censo en un paso; prueba de equivalencia 230 |
| 2 | `f1-cimientos-indicadores` | 0240–0245 | foto diaria de ocupación, una sola ocupación, esperas por tramo, zona por unidad en estancia y guardias, umbral oficial |
| 3 | `f1-arrastre-columnas-webkit` | — | ayudante de arrastre de la e2e de columnas (WebKit con las fuentes del CI) |
| 4 | `f1-endurecer-piso` | 0250–0255 | sin escrituras directas, sin `fn_egresar`, persona declarada para capturar, egreso no antes de lo registrado, configuración validada |
| 5 | `f1-ausencias-sin-motivo` | 0270 | de las ausencias ajenas solo «ausente» |
| — | esta rama | 0280 | «Egresos de hoy» en la zona de la unidad (defecto que venía de `develop`) |

**No** se integró `f2-festivos-y-dominio-quirofano` (0260–0261) ni se usó ningún número 0260–0269.
La migración propia es la **0280** (rango libre; `verificar-migraciones` en orden frente a
`origin/develop`).

## Commits de esta rama (además de los cinco merges)

| Commit | Qué |
|---|---|
| `1006c9c` | Prueba del impreso: la comprobación funcional sin reloj y la medida en tiempo de CPU |
| `2d89609` | Egresos de hoy: «salió ayer/hoy» y la hora en la zona de la unidad (0280), y su e2e sin depender de la hora |
| `c9e3282` | Cruces: la reconstrucción de fotos con su razón (funciones concedidas) y la prueba de zonas sin literal |
| `dee826b` | Prueba 270 con 0250: la fila ajena se prueba con la columna que sí se escribe |
| (último) | Este reporte |

## Conflictos y cruces, y cómo se resolvieron

**Conflictos de texto: ninguno.** Git fusionó solo los cinco: `999_guardas_globales.sql` conserva
las listas blancas de todas las ramas (rendimiento: `censo_filas`, `censo_reglas`, `semaforo_de`…;
cimientos: esperas por tramo, zona, umbral, ocupación, fotos, `fotos_ocupacion` exenta de
auditoría; endurecer: guarda 21 completa; ausencias: `motivo_ausencia_visible` → `{}` y
`ausentes` → `{authenticated}`). La guarda 999 pasa en `bd:todo`, en las cinco horas de
`bd-reloj` y sobre la demo.

**`src/tipos/bd.ts`:** se regeneró con la CLI (supabase@3.4.0) contra mi Supabase con 0001–0280.
Salió idéntico al resultado del merge (0280 no cambia firmas); `tipos:bd:verificar` en verde.

**Cruces que sí rompían algo al juntar (cada rama pasaba sola):**

1. **Endurecer × ausencias (prueba 270).** 0250 cerró `update (nota)` de `ausentismos`; la 270
   intentaba «tocar» la fila ajena con `set nota = nota` y recibía 42501 antes de llegar a la RLS
   (la prueba se cortaba en su línea 237). Ahora prueba el alcance con `anulado_en` (la única
   columna que la app escribe; el update no alcanza la fila ajena) y, aparte, que la nota ya no
   se escribe directo. La política nueva `ausentismos_leer` y la guarda 21 no chocan (0270 solo
   cambia la lectura).
2. **Endurecer × cimientos (`funciones-concedidas.test.mjs`).** La prueba nueva de endurecer
   exige que toda acción `fn_*` concedida a authenticated tenga quien la llame en `src/` o una
   razón escrita. `app.fn_reconstruir_fotos_ocupacion` (0244, solo el jefe) no tiene pantalla: se
   agregó a las excepciones con su razón (ver «Requiere decisión»).

**Cruces que se comprobaron y no rompían:**

- **Rendimiento × cimientos.** `censo_filas` llama por nombre a `llegada_urgencias`,
  `dias_estancia`, `espera_cama_json`, `ocupacion_servicio` y `guardia_desde`; el objeto
  `ocupacion` de `censo_del_dia` sale de `to_jsonb(app.ocupacion_servicio(...))` y trae el
  desglose de 0243. La **230 pasa** en `bd:todo`, en las cinco horas de `bd-reloj`, en la demo con
  reloj (07:02 y 13:30) y en `bd:demo:probar` («mismo resultado que antes con la demo»); 240, 242,
  243 y 244 pasan.
- **Endurecer × rendimiento (`config_censo` con rangos).** La lectura del censo de la demo como
  jefe: `censo_del_dia` 124–145 ms, `hoy_en_el_piso` 54 ms, `entrega_de_guardia` 44 ms (el
  reporte de rendimiento daba 104–237 ms caliente/frío sin 0254): sin regresión; `config_censo`
  se calcula una vez por lectura.
- **Endurecer × cimientos (pruebas 240–245).** Siembran como dueño o por las funciones de la app;
  ninguna usa `update` directo como authenticated, `fn_egresar` ni un dispositivo sin nombre:
  pasan con 0250–0255. `fotos_ocupacion` ya entra a la guarda 21 sin escritura directa (ni
  authenticated ni service_role).
- **Endurecer 0253 × esperas 0242 × egresos 0221.** 221, 242 y 253 pasan juntas; la e2e de
  Egresos de hoy (que egresa con hora declarada) también.
- **Cimientos 0245 × ausencias 0270.** En la base final `cobertura_personas` filtra el motivo
  (`motivo_ausencia_visible`) y `dia_de_guardia`, `guardia_desde` y `guardia_en` leen la zona de
  la unidad (`zona_horaria_sesion`/`zona_horaria_servicio`); ninguna con el literal de Mérida. La
  270 y la 240 pasan juntas.
- **Rendimiento × ausencias (230).** La 230 compara `entrega_de_guardia` como jefe, dispositivo
  con nombre (residente), sin nombre, quirófano y sin sesión, con las copias viejas llamando a los
  auxiliares vigentes (incluida la cobertura con el motivo filtrado): en verde.

## Ocupación igual en todas las pantallas (demo)

Demo sembrada (corrida 3) con todo integrado. Como el jefe, `censo_del_dia.ocupacion`,
`hoy_en_el_piso.ocupacion` y `app.ocupacion_servicio` dan **el mismo JSON** (42 pacientes,
camas propias 30 de 32 = 93.8 %, carga real 41 = 128 %, sobreocupación +28, 7 en cama ajena,
4 en urgencias, 1 fuera sin cama). Pasado ese JSON por el código de cada pantalla:

| Pantalla | Muestra |
|---|---|
| Tablero del jefe | 30 de 32 camas (94 %), carga real 128 %, Sobreocupación +28 % |
| Encabezado del censo | «94 % ocupación · carga real 128 %» |
| Impreso | camas propias 30 de 32, 42 hospitalizados, 7 en cama ajena, 4 en espera |
| Hoy en el piso | 30/32 · 94 % · Sobreocupación +28 % |
| Configuración › Servicio | Carga real hoy 41 de 32 · 128 %; Camas propias ocupadas 30 de 32 · 94 % |

## Defecto de `develop` corregido de raíz: «salió ayer/hoy» en Egresos de hoy

**Causas comprobadas.**
- (b) Producto: `app.egresos_de_hoy` arma el día en la zona de la unidad, pero `diaYHora` (y
  `horaEgresoReal`) pintaban con Mérida fija. Con la unidad de la e2e en una zona donde son las
  12:xx, un egreso de hace 13 h era «ayer» para la base y «hoy» para la etiqueta después de las
  ~13:00 de Mérida. En una unidad real de otra zona pasaría igual.
- (a) Prueba: fechaba «hace 13 h» y calculaba la hora esperada con un segundo `Date.now()` (podía
  caer en otro minuto).

**Arreglo.**
- **0280**: `egresos_de_hoy` y `egresos_de_la_guardia` mandan `zona` (la de la unidad del
  servicio de la sesión, la misma con la que calcularon el periodo; sin el `'UTC'` de respaldo de
  0221: la de fábrica de la columna). Mismas firmas, nada viene del cliente.
- `fechas.ts`: `paredEnZona(instante, zona)` con `Intl` (horario de verano incluido; sin zona o con
  una desconocida, `ZONA_HORARIA`). `diaYHora`, `horaEgresoReal` y `marcaEgreso` reciben la zona;
  la lista del teléfono, la tabla, el texto copiado, la hora de captura y la entrega de guardia la
  pasan. Sin literales de zona nuevos (`verificar-aislamiento` en verde).
- Prueba SQL 221 §5: A en su zona de mediodía y B en America/Tijuana, cada una recibe la suya, con
  su día y sus cortes (00:00 y 07:00 locales); sin sesión, nada.
- e2e `egresos-de-hoy.spec.ts`: el egreso «de ayer» se fecha **por calendario** en la zona de la
  unidad (ayer 22:30; el de «ayer registrado ayer», 21:00 y 22:00), la hora esperada se calcula en
  esa zona y una sola vez.
- Vitest: la zona manda («ayer 23:09» donde Mérida diría «ayer 20:09»), Tijuana, zona desconocida,
  y un barrido de 48 h cada 7 min (fin de año, medianoche, 07:00) en tres zonas: un egreso de ayer
  por fecha siempre es «ayer» y uno de las 00:00 de hoy siempre «hoy».

**Demostración de que no depende de la hora.** La app no deja mover el reloj del servidor de Next
ni del Postgres de Docker, así que la e2e no se puede correr «a otra hora». Lo que sí: (1) la e2e
pasó a las 17:44, 17:58, 18:0x y 18:1x de Mérida (antes fallaba siempre después de las ~13:00);
(2) la 221 con `bd-reloj` a las 07:05, 00:10, 13:30, 30-nov 23:50 y 31-dic 23:50 (con §5 nuevo);
(3) el barrido de vitest de arriba, que recorre todas las horas del día.

### Pruebas que dependían de la hora o del día, revisadas (grep de horas relativas, `Date.now`, `new Date()`, `current_date`, `isodow`, `extract(hour`, «07:00», `getUTCHours`)

| Prueba | Dependencia | Qué se hizo |
|---|---|---|
| `e2e/egresos-de-hoy.spec.ts` (escritorio ~122 y teléfono ~182) | «hace 13 h» = ayer solo parte del día; doble `Date.now()` | **Corregida** (arriba) |
| `e2e/egresos-de-hoy.spec.ts` («ayer registrado ayer») | `now() - 14 h` | **Corregida**: por calendario |
| `src/lib/datos/censo/impreso.test.ts` («45 pacientes», 8 s de pared) | carga de la máquina | **Corregida** (abajo) |
| `e2e/espera-cama.spec.ts` «llegó hace 3 h» | HH:MM que cruza medianoche | Sin cambio: `instanteDeHoraPasada` toma la de ayer si la hora es futura |
| `e2e/fuera-de-la-unidad.spec.ts` «regresó antes» | HH:MM 8 h atrás | Sin cambio: misma regla |
| `e2e/egreso-hora.spec.ts` «una hora antes» / «antier 12:00» | antes de las 01:00 | Sin cambio: la prueba acepta los dos mensajes; «antier 12:00» cae entre 36 y 60 h a cualquier hora |
| `e2e/residentes-guardias.spec.ts` arranque «antes/después de las 19:00» | rama por hora | Sin cambio: la prueba elige la rama; queda una ventana de segundos si la corrida cruza las 19:00 exactas (anotado) |
| `e2e/jefatura.spec.ts` `fechaEn` | fecha de Mérida | Sin cambio: la unidad de la prueba es de Mérida, como la app |
| SQL 221, 244, 270, 031, 250, 155 | `now()`, `current_date`, `isodow` | Sin cambio: `now()` fijo en la transacción, zonas de mediodía, `dia_de_guardia`, `case` por día; `current_date` solo en llamadas que deben fallar o en fechas sin regla. Las cinco horas de `bd-reloj` en verde |
| `src/lib/dominio/tablero.test.ts` `new Date()` | — | Solo en casos que devuelven `null` |

## La prueba de tiempo del impreso

Separada en: (1) la comprobación funcional de siempre (lecturas, hojas, pie, cada paciente una
vez), **sin tope de reloj**; (2) una medición en **tiempo de CPU del proceso**
(`process.cpuUsage`) tras una corrida de calentamiento, con el mismo tope de 8 s. La CPU no crece
con la espera en la cola del sistema; si el dibujo se vuelve 4× más caro (objetivo < 2 s), falla
igual con o sin carga. Medido: sin carga 1.1 s CPU / 0.8 s pared; con 12 bucles ocupados en 4
núcleos, 1.3 s CPU / 3.5 s pared. `pdf.test.tsx` (que ausencias mencionó) no tiene tope de
tiempo: solo el plazo de 30 s de vitest.

## Fallas «por carga» de las e2e (pedidas en el mensaje de endurecer)

Con todo integrado, las suites que fallaron por carga en los reportes (`censo-pantallas`,
`censo-pantallas-2`, `censo-contraido`, `ingreso` con foto, `lector-configurando`,
`residentes-guardias`) más `egresos-de-hoy`, con `--workers=3`:

| Carga (4 núcleos) | Resultado |
|---|---|
| ~3–5 (dentro de la e2e completa) | todas pasan |
| 8.4–13 (8 bucles ocupados) | **52 pasan, 0 fallan** |
| 15.5–22 (16 bucles ocupados) | **52 pasan, 0 fallan** |

No reaparecieron. Lo que las tumbaba (statement timeout de 8 s en Hoy/tablero, «no hidrató»)
dependía del tiempo de la lectura del censo, que rendimiento bajó de 1.4–2 s a 0.1–0.25 s. No
encontré otro punto frágil a esta carga; arriba de ~25 (los otros escritores con sus e2e) no lo
puedo reproducir sin ellos.

## Fuentes del CI (sin Inter)

`FONTCONFIG_FILE` con `<rejectfont>` para Inter y DejaVu Sans como `sans-serif` (comprobado con
una sonda: en WebKit «Inter» y `sans-serif` miden igual que DejaVu Sans; en Chromium «Inter» ya no
mide como Inter). Corridas con él: censo-pantallas, censo-pantallas-2, censo-contraido,
censo-impreso, censo-adjuntos, columnas-tipo-hospital, egresos-de-hoy y espera-cama (Chromium y
WebKit dentro de sus pruebas): **56 pasan, 1 omitida** (movimiento reducido, por diseño) en la
corrida exploratoria; en la final, con censo-cambiar-estado además, **59 pasan, 0 fallan**.

## Verificación final (árbol final, una sola vez, en orden)

Supabase propio: proyecto `gd-cierrefinal`, API 59321, base 59322, carpeta en mi scratchpad
(`SUPABASE_WORKDIR`, `SUPABASE_BD_PUERTO`); app de las e2e en `E2E_PUERTO=3593`; bases locales
`cierrefinal`, `cierrefinal_demo`, `cierrefinal_demoprueba`; `bd-reloj` en 55871–55882.
Corrida del 2 dic 00:09 UTC (1 dic 18:09 de Mérida) sobre `dee826b`.

| # | Comando | Resultado |
|---|---|---|
| 1 | `npm run lint` | sin errores |
| 2 | `npm run tipos` | sin errores |
| 3 | `npx vitest run --maxWorkers=3` | **79 archivos, 831 pruebas, todas pasan** (la del impreso en CPU incluida) |
| 4 | `npm run build` | compila |
| 5 | `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0280 después de 0270), frontera, secretos y aislamiento en verde |
| 6 | `npm run formato:verificar` | en verde |
| 7 | `BD_LOCAL=cierrefinal npm run bd:todo` | **72 ✓, 0 ✗** (incluye 221 con §5, 230, 240–245, 250–255, 270 y 999) |
| 8 | `scripts/bd-reloj.sh` 07:05 · 00:10 · 13:30 · 2026-11-30 23:50 · 2026-12-31 23:50 (en paralelo) | **las cinco ✓** (360 ✓, 0 ✗) |
| 9 | `BD_RELOJ_ACCION=demo scripts/bd-reloj.sh "07:02" "13:30"` | las dos ✓ (con «censo en un paso: mismo resultado que antes con la demo (230)») |
| 10 | `npm run bd:demo:probar` (`BD_LOCAL=cierrefinal_demoprueba`) | ✓: siembra, resiembra idéntica, 230 sobre la demo, lecturas (censo 124 ms), corrida nueva y retiro; guardas globales en verde |
| 11 | `npm run tipos:bd:verificar` (`bd.ts` regenerado con la CLI contra 0001–0280) | ✓ al día |
| 12 | e2e completa (`--workers=3`, Chromium y los WebKit de cada spec) | **243 pasan, 0 fallan, 89 omitidas** (todas por diseño: capturas, mediciones y `primer-arranque`, que va aparte). Ninguna repetida |
| 13 | Suites del censo con las fuentes del CI (`FONTCONFIG_FILE` sin Inter): censo-pantallas, -2, contraido, impreso, adjuntos, cambiar-estado, columnas-tipo-hospital, egresos-de-hoy, espera-cama | **59 pasan, 0 fallan, 1 omitida** (movimiento reducido) |
| 14 | `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas (por diseño). Aparecieron las dos líneas conocidas `[adjuntos] … permission denied for table archivos` justo tras el `db reset` (anotadas en reportes anteriores); la prueba pasa |

Carga de la máquina durante la corrida: 0.8–7.8 (el pico, con las cinco horas de `bd-reloj` en
paralelo). Las e2e corrieron de las 18:17 a las 18:32 de Mérida, después de la hora en que antes
fallaban las de Egresos de hoy.

Antes de esta corrida (exploratorias, no cuentan como verificación): una e2e completa a las 17:44
de Mérida (243 pasan, 0 fallan), las suites frágiles bajo carga (52/52 dos veces) y las del censo
con las fuentes del CI (56/56). La primera e2e exploratoria falló entera por no pasar
`SUPABASE_BD_PUERTO` (las ayudas de psql apuntaban al puerto por omisión): error de operación
mío, no de la app; corregido al lanzarla.

## Qué cambia a la vista del usuario (todo el paquete)

| Dónde | Antes | Ahora | Rama |
|---|---|---|---|
| Censo, Hoy, tablero, entrega, impreso | el censo tardaba 1.4–2 s (42) y 3.4–4.9 s (96) en la base; el tablero podía pasar 8 s y fallar | 0.1–0.25 s; el tablero 0.2–0.6 s | rendimiento |
| Tablero (cifra grande y barra) | «34/32 · 106 %», sobreocupación +6 % | «30/32 · 94 %» camas propias, **carga real 128 %**, sobreocupación +28 % | cimientos |
| Encabezado del censo | «106 % ocupación» | «94 % ocupación · carga real 128 %» (con sobreocupación) | cimientos |
| Impreso, Hoy, Configuración › Servicio | 34 de 32 | 30 de 32 (camas propias) y la carga real aparte | cimientos |
| Espera de cama tras salir y volver | una sola espera que sumaba el tiempo fuera | lo que se ve («URG · 19 h») no cambia; por dentro, tramos | cimientos |
| Fin de la espera al egresar | la hora de captura | la hora declarada del egreso | cimientos |
| Unidad en otra zona horaria | días de estancia y relevo a las 07:00 de Mérida | los de su zona (en Mérida, igual que antes) | cimientos |
| Teléfono con enlace de grupo sin nombre | capturaba «a nombre de nadie» | lee igual; para capturar pide «Elige tu nombre» primero | endurecer |
| Egreso con hora anterior a una salida, regreso o cambio de cama ya registrados | se aceptaba | «La hora del egreso (08:46) es anterior a lo ya registrado: salió de la unidad a las 09:46…» | endurecer |
| `/muestra*` y `/api/pdf/demo/*` en producción | respondían sin sesión | 404 con `VERCEL_ENV=production` (local y vistas previas igual) | endurecer |
| Configuración fuera de rango guardada antes | se usaba tal cual | vale lo de fábrica | endurecer |
| Línea «Guardia de hoy» y entrega, para quien no es jefe | «Falta: X (vacaciones)» / «Falta · Vacaciones» | «Falta: X (ausente)» / «Ausente» (el jefe y la propia persona siguen viendo el motivo) | ausencias |
| Egresos de hoy y egresos de la guardia | «salió hoy/ayer» y la hora en Mérida aunque la unidad fuera de otra zona | en la zona de la unidad (en Mérida, igual que antes) | esta rama |
| Arrastre de columnas | — | sin cambio (solo la prueba) | arrastre |

## Requiere decisión (consolidada, sin duplicados)

**Ocupación e indicadores**
1. **A cargo de otro servicio, ¿cuenta en la ocupación?** Hoy sí. Se cambia en una sola función;
   la foto diaria guarda los dos datos. *(cimientos)*
2. **Cifra grande del tablero:** ahora son las camas propias (30/32) con la sobreocupación real
   (+28 %). ¿Se prefiere la carga real (41/32) como cifra grande? *(cimientos)*
3. **Encabezado del censo con sobreocupación:** «94 % ocupación · carga real 128 %». ¿Basta, o se
   quieren los dos números siempre? *(cimientos)*
4. **Ingreso y egreso el mismo día:** ¿cuenta 1 día en el promedio de estancia? Hoy da 0; la foto
   guarda esos egresos aparte. *(cimientos)*
5. **Espera que sigue tras salir de la unidad:** para los indicadores de urgencias, ¿la «salida
   de urgencias» es cuando salió a estudio o cuando subió a piso (sin contar el tiempo fuera)?
   *(cimientos)*
6. **Hora de llegada a urgencias en todo ingreso:** la base ya lo guarda; falta decidir el paso
   del embudo («Ahora» / otra hora / «no sé» también con cama). *(cimientos)*
7. **Fotos de días anteriores al despliegue:** la tarea reconstruye 31 días sola. ¿Más? La
   reconstrucción del jefe (hasta 400 días) existe y está concedida, pero no tiene pantalla: ¿se
   deja concedida hasta Indicadores o se retira el permiso mientras? *(cimientos + esta
   integración)*

**Permisos y captura**
8. **Tablas sin pantalla sin escritura directa** (catálogos del servicio, incapacidades, cirugías,
   turnos): cuando se construyan, irán por función. ¿De acuerdo? *(endurecer)*
9. **Columnas de jefatura cerradas que la app no usaba:** el turno en los días quirúrgicos, la
   nota de la ausencia, corregir fechas de ausencias y suplencias (hoy se anula y se registra
   otra). ¿Se quiere alguna? *(endurecer)*
10. **Enlaces de grupo en staging:** ya no capturan sin nombre, pero siguen leyendo. Revocarlos
    cierra también las sesiones que ya eligieron nombre. Hay una consulta lista en el reporte de
    endurecer para ver si existen. *(endurecer)*
11. **Persona declarada dada de baja:** ¿exigir que siga activa para capturar? *(endurecer)*
12. **Egreso antes de lo registrado:** ¿rechazar (lo construido) o avisar y ajustar? ¿Cuentan el
    cambio de cama y la cama asignada? *(endurecer)*
13. **Egresos «sin quién» en Egresos de hoy:** con la persona declarada obligatoria ya no nacen;
    confirmar que la lista no necesita ese caso para filas nuevas. *(endurecer)*
14. **Demostraciones en producción:** se apagan con `VERCEL_ENV=production`; si staging se
    despliega como «production» en Vercel, ahí también. *(endurecer)*
15. **Restricciones de camas y quirófano `NOT VALID`:** validarlas tras revisar los datos de
    staging. *(endurecer)*

**Ausencias**
16. **El jefe en una sesión de dispositivo** (computadora del piso con su PIN o su enlace
    personal): ve «Ausente» en las ajenas. ¿Así, o el motivo en cualquier sesión con su nombre?
    *(ausencias)*
17. **Texto de la línea de guardia:** «Falta: Nombre (ausente)» o solo «Falta: Nombre».
    *(ausencias)*
18. **`app.ausentes`** está lista para la Agenda pero ninguna pantalla la usa: ¿se deja o se
    retira hasta entonces? La propia persona aún no tiene dónde ver sus ausencias. *(ausencias)*
19. **Suplencias de guardia y choques de la Agenda** (futuros): su motivo debe pasar por la misma
    regla o quedar solo para el jefe. *(ausencias)*

**Zona horaria**
20. **Lo que sigue en Mérida fija:** `app.fecha_bitacora` (bitácora de las 07:00 del censo) y, en
    la interfaz, las horas de todas las pantallas menos Egresos de hoy (que ya usa la zona de la
    unidad). Para una unidad de otra zona habría que pasarlas a la suya. *(cimientos + esta
    integración)*

**Rendimiento**
21. **Lectura de un solo renglón** para los embudos de salida, protocolo e «ingresar/listo» (hoy
    leen el censo entero, ~0.1–0.25 s) y el plan para 96 internados (identidad por sentencia,
    uniones repetidas): ¿se hace ya o cuando haga falta? *(rendimiento)*

Resueltos en la integración (ya no requieren decisión): «salió ayer/hoy» de Egresos de hoy
(cimientos 9; corregido aquí), la zona fija de `app.programacion_servicio` (cimientos 7; la quitó
rendimiento), y el costo de `config_censo` con rangos (endurecer 8; se calcula una vez por
lectura y no hay regresión medible).

## Limpieza

Supabase `gd-cierrefinal` detenido por nombre (`supabase stop --workdir <mía> --no-backup`); bases
locales `cierrefinal`, `cierrefinal_demo` y `cierrefinal_demoprueba` eliminadas; los Postgres
desechables de `bd-reloj` los borra el propio guion; borrados `.next`, `test-results`,
`.env.local`, `node_modules` de la copia y la carpeta de mi scratchpad.
