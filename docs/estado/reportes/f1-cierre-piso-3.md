# f1-cierre-piso-3 — los últimos pendientes del módulo de Piso

Rama local `f1-cierre-piso-3`, desde `foundation` (36dc1aa, avance rápido; después, a pedido del
coordinador, avance rápido a d26cd6d con la auditoría de cierre de Piso). Sin push. Migraciones
nuevas **0221–0222** (rango 0221–0229; `BASE_REF=origin/develop node scripts/verificar-migraciones.mjs`:
en orden). Supabase propio (proyecto `gd-cierre3`, API 57521, base 57522, carpeta en mi
scratchpad, `SUPABASE_WORKDIR` propio; app de las e2e en `E2E_PUERTO=3571`).

## Commits (uno por punto)

| Commit | Punto |
|---|---|
| `b784d74` | 1 · Egresos de hoy en el censo y en la entrega (0221), con el hallazgo 7 de la auditoría |
| `4ea2129` | 2 · Egreso con hora anterior: hoy, ayer o antier desde la pantalla |
| `27795e3` | 3 · Entrega «No se entregó»: aviso del día y cuenta del mes (0222) |
| `26a3b3a` | 4 · Confirmados, con prueba |
| `e7fc69f` | 5 · Pregunta de un toque en WebKit |
| `2b42945` | 6 · Configuración › Servicio: carga real y camas propias |
| (este) | Capturas y reporte |

## 1. «Egresos de hoy» (0221)

- **Dónde:** un segmento más del censo, `Todos · Pend. · +7 días · Sin act. · Egresos`. Un toque.
  Escritorio: tabla densa de solo lectura (cama fija; nombre, NSS, diagnóstico `CÓDIGO -
  Complemento`, egreso —tipo y medio; traslado con su unidad—, hora real con su marca, quién lo
  registró), con búsqueda, orden y copiar como el censo. Teléfono: la lista equivalente. No hay
  ficha ni historial de egresados en la app: las filas no abren nada (no inventé pantalla).
- **Qué entra:** día natural 00:00–24:00 en la zona de la unidad del servicio
  (`app.zona_horaria_servicio`). Excluye el registro inválido.
- **Auditoría, hallazgo 7 (pedido del coordinador):** también entran, **marcados aparte**, los
  egresos *registrados hoy* con hora real de un día anterior (dentro de las 72 h): «registrado hoy ·
  salió ayer 23:10». En el teléfono van en su propio grupo («Registrados hoy, salieron antes»); en
  la tabla, con la marca bajo la hora («ayer 23:10»). Un egreso registrado tarde ya no queda
  invisible. Lo de ayer registrado ayer no sale.
- **Marca «registrado después»** (captura > 1 min después de la hora real): discreta, gris, con
  ícono de reloj; la hora de captura al pasar el puntero.
- **Defunción:** mismo tono sobrio que las demás (sin color ni ícono propio).
- **Conteo del pie:** «Egresos» del pie del censo = largo de esta lista (incluye los registrados
  hoy con hora anterior). El impreso **no cambia** (sigue con la bitácora de las 07:00).
- **Entrega de guardia:** la revisión final trae «Egresos de la guardia · N» (07:00–07:00) con la
  hora real y la marca («registrado después» o «registrado en la guardia · salió hoy 06:09»).
- **Base:** `estancias.egreso_registrado_por` (la pone solo el disparador `estancia_egreso_sello`
  con la persona de la sesión si es del servicio; la computadora del piso sin nombre la deja nula;
  sin grant de escritura; deshacer el egreso la borra). `app.egresos_entre` (interna, sin
  EXECUTE), `app.egresos_de_hoy` y `app.egresos_de_la_guardia` (`security definer`, servicio de la
  sesión en la primera línea, grant solo a `authenticated`). Índice `(servicio_id,
  egreso_capturado_en)`. No toqué `app.censo_fila` ni `app.censo_del_dia`.
- **Mensaje de la validación que agregará f1-endurecer-piso** («egreso no anterior al último
  evento»): el embudo ya muestra el mensaje de la base para 22023/P0001 con el mecanismo existente
  (`errorCenso`); no hice nada en esa zona.
- **Pruebas:** `221_egresos_de_hoy.sql` (dos unidades; zona fija de mediodía para no depender de la
  hora; hoy, registrado hoy con hora de ayer, ayer registrado ayer, anulado, computadora sin
  nombre, deshacer, la vecina); `014` (la columna sellada entra en la auditoría del egreso);
  `egresos-hoy.test.ts`; e2e `egresos-de-hoy.spec.ts` (1440, 390, WebKit iPhone oscuro y la entrega).

## 2. Egreso con hora anterior hasta 72 h en la pantalla

«Otra hora» pregunta **el día con un toque** (Hoy · Ayer · Antier, con su fecha; sin los días que
terminaron antes del ingreso) y luego la hora. Si solo puede ser hoy (ingresó hoy), no pregunta el
día. Hora futura, anterior al ingreso o de más de 72 h: el motivo se lee bajo el campo y «Continuar»
no avanza (la base lo valida igual). «Ahora» sigue precargado. Mismo control en alta, traslado,
alta voluntaria y defunción (`pasosEgreso`). El resumen dice «antier 12:00». El día no lleva
renglón propio en el resumen.

**Toques** (desde abrir el embudo, paciente listo para alta):

| Caso | Toques |
|---|---|
| Ahora (sin cambio) | 2: «Por sus medios» y «Egresar · Alta» |
| Hace 30 min / 1 h / 2 h | 4: + «Hora del egreso» y la opción |
| Otra hora de hoy (ingresó hoy) | 5 + teclear: «Hora del egreso», «Otra hora», hora, «Continuar» |
| Otra hora de ayer o antier | 6 + teclear: + el día (un toque) |

## 3. Entrega «No se entregó»

- (a) Pasado el corte sin cerrarse: Hoy en el piso y el tablero (cabecera de escritorio y fila del
  teléfono) dicen **«Entrega de hoy: No se entregó · le tocaba a la Guardia A»**, con el ícono y el
  «No se entregó» en el naranja de atención existente. «Le tocaba» es la guardia que entregaba o,
  si nadie de ella estuvo su día de guardia, la que recibía (la misma regla de 0219). La pantalla
  de la entrega lo repite.
- (b) **Cuenta del mes**, solo el jefe, en el tablero (tarjeta «Entrega de guardia» en escritorio,
  segunda línea de su fila en el teléfono): «Entregas no hechas este mes: Guardia A 2 · Guardia C
  1». Si no hubo ninguna, no se muestra. Sin tabla nueva: `app.entregas_no_hechas(servicio, desde,
  hasta)` (interna) recorre los relevos cuyo corte ya pasó, sin entrega registrada, con las dos
  guardias en la rotación; no cuentan los anteriores al ancla de la rotación ni al relevo de la
  primera entrega registrada; **sin ninguna entrega registrada nunca, no cuenta nada** (el servicio
  aún no usa la entrega). `app.entregas_no_hechas_mes()` (solo jefe; mes calendario en la zona de
  la unidad). No la puse en Configuración › Guardias.
- Pruebas: `222_entregas_no_hechas.sql` (días fijos H−25…H−5, siempre en el pasado: no depende de
  la hora; el «pasó el corte» de hoy ya lo prueba 219 con su patrón), `tablero.test.ts`,
  `datos-tablero.test.tsx` (aviso en naranja, cuenta en escritorio y teléfono, nada si no hubo o
  si no se pudo leer).

## 4. Confirmados (sin cambios), con prueba

- Ausencias del día de guardia: `222` (la ausencia del día de guardia hace que le toque a la que
  recibe; una que empieza el día del corte no cuenta).
- El jefe no tiene casillas «solo para su pantalla»: aserción en `columnas-tipo-hospital.spec.ts`.
- El tipo de hospital vive en la unidad: `223` (dos servicios del mismo hospital; el jefe de
  cualquiera lo cambia para los dos; la vecina no se entera).
- Pendientes viejos con «tercer nivel» conservan su texto: `223` y `traslado.test.ts`.

## 5. Toque sobre el texto de una opción en WebKit

**Causa** (reproducida con una página mínima en WebKit escritorio y emulación de iPhone 13, y en
Chromium): al tocar la etiqueta, WebKit reenvía al radio un clic con `detail = 0` (`pointerdown
mouse/touch` → `click detail=0`); Chromium lo reenvía con `detail = 1`. `GrupoOpciones` tomaba
`detail = 0` por teclado y no llamaba a `alElegirConToque`. **Arreglo** en el componente: la
etiqueta anota el toque (`pointerdown` primario); el clic de esa misma opción en menos de 1,5 s
cuenta como toque. Las flechas y el espacio siguen eligiendo sin guardar; una tecla anula un toque
a medias; los inputs siguen siendo radios con su nombre. **Toques:** tipo de hospital en WebKit,
de 2 (opción + «Guardar») a 1. e2e `opciones-un-toque.spec.ts` (WebKit iPhone con `tap`, WebKit
escritorio, Chromium: texto y descripción guardan; teclado no) y `columnas-tipo-hospital` sin el
plan B de «Guardar». La suite completa cubre los demás usos (Embudo de ingreso, Desbloquear,
Elige tu nombre, Pregunta de jefatura).

## 6. Configuración › Servicio

Ya no dice que los de cama de otro servicio «no suman». La sección Camas muestra **Carga real hoy**
(«27 de 20 · 135 %», con «N en piso · N en cama prestada · N en urgencias · N fuera sin cama (no
cuenta)») y **Camas propias ocupadas**, con el mismo cálculo que el tablero (`cargaRealDelCenso`,
extraído de `armarTablero`). Pie y ayudas de «Camas censables» y del catálogo («deja de ser cama
censable: quien esté en ella cuenta como en cama prestada») dicen lo que hace la app. El impreso y
su comentario no cambian (su ocupación sigue siendo la del impreso).

## Verificación

Una sola corrida sobre el árbol final (`2b42945`; después solo van capturas, su guion y este
reporte), sin relajar pruebas:

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 74 archivos, 809 pruebas en verde |
| `npm run build` (desde `.next` borrado) | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=cierre3 npm run bd:todo` | 61 ✓, 0 ✗ (incluye 221, 222, 223 y 999) |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 2026-12-31 23:50 | las tres ✓ |
| `BD_LOCAL=cierre3_demo npm run bd:demo:probar` | ✓ (no toqué la siembra: `corrida` sin cambio) |
| `src/tipos/bd.ts` | regenerado con la CLI (supabase@3.4.0) contra mi stack con 0001–0222; idéntico tras la última reinicialización |
| e2e completa (`npx playwright test --workers=3`, Chromium y WebKit dentro de sus pruebas) | **242 pasan, 0 fallan**, 88 omitidas (capturas y las que piden su variable) |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas (las de «sin código», por diseño) |

Lo que se arregló antes de esa corrida (no son pruebas relajadas): `014` esperaba la lista de
columnas del egreso sin la nueva columna sellada `egreso_registrado_por` (mismo ajuste que hizo
0215); una primera versión de 0221 reinstalaba la auditoría de `estancias` sin sus columnas
exentas y la quité. Mis e2e nuevas fallaron al principio por el localizador del segmento y del
buscador (dos en el DOM) y se corrigieron.

Capturas en `docs/capturas/f1-cierre-piso-3/` (`CAPTURAS_CIERRE3=1`): egresos de hoy 1440 y 390
(claro y WebKit oscuro), entrega con sus egresos, embudo de egreso (hora, ¿qué día?, ¿a qué hora?,
resumen antier), tablero y Hoy con «No se entregó · le tocaba a la Guardia D» y la cuenta del mes
(1440 Chromium y 390 WebKit, claro y oscuro), Servicio y la pregunta de un toque. El aviso del día
depende de la hora (se ve entre el corte y las 19:00), por eso su barrido no es prueba.

Supabase propio detenido por nombre al acabar; borrados `.next`, `test-results`, `.env.local`,
`tsconfig.tsbuildinfo` y la carpeta del scratchpad.

## Requiere decisión

1. **Cuenta del mes sin ninguna entrega registrada:** hoy no cuenta nada hasta la primera entrega
   (lo leí de «anteriores a la primera entrega registrada»). ¿O debe contar desde el ancla aunque
   nunca hayan entregado?
2. **«Egresos de hoy» vs. el impreso:** el pie de pantalla cuenta el día natural (más los
   registrados hoy con hora anterior); el impreso sigue con la bitácora 07:00–07:00 y puede dar
   otro número el mismo día. ¿Se queda así?
