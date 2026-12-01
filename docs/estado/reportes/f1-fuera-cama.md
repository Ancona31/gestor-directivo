# f1-fuera-cama — ¿se guarda su cama? y pacientes esperando cama en Urgencias

Rama local `f1-fuera-cama`, desde `foundation` (cf3b1ac), fusionada tres veces con `foundation`:
2d20578 (e4cbf86: marca Argus, indicadores, decisiones del 1 dic, entrega de guardia a guardia con
0185), 4c987d2 (52f4a6c: censo impreso real, demo de staging, 0190) y 330d14d (854c2bb: la entrega
solo la cierra la guardia que entrega, 0186–0187, y el arranque de la rotación como ancla).
Conflictos resueltos en `tablero.test.ts` (las dos pruebas), en la plantilla del impreso (ver
«Impreso y demo») y, en la tercera, en `Tablero.tsx` (las dos importaciones), `src/tipos/bd.ts`
(las dos funciones; luego regenerado con la CLI) y `vigencia-listos.spec.ts` (se tomó la de
foundation: el mismo arreglo de «nunca futura» con otro margen). Ninguna función de 0191–0195 se
redefine en 0185–0190 ni al revés.
Dos partes, en commits separados:

- **Parte 1** — c1c361d: «Sale de la unidad» pregunta si su cama se guarda o se libera (0191–0192).
- **Parte 2** — 045a646, 809fc4d, e1749a6 y 63b1505: pacientes del servicio esperando cama en
  Urgencias (0193) y, por decisión del 1 dic, el reloj de fractura de cadera desde la llegada a
  urgencias (0194, commit 63b1505).

Migraciones nuevas: **0191, 0192, 0193, 0194, 0195** (rango 0191–0195; no hizo falta 0195–0199). Ninguna trae
`America/Merida`: la hora de los mensajes sale de `app.zona_horaria_servicio(servicio)`
(`unidades.zona_horaria`).

---

## Parte 1 · ¿Se guarda su cama?

### Modelo (0191–0192)

- Se reutiliza el patrón de «Pasa a otro servicio» (0151): **liberar = quitar la cama a la
  estancia** (`estancias.cama = null`) y dejar en el evento lo que tenía, para deshacer e
  historial. `cama_ajena` no cambia (no está a cargo de otro servicio). Devolver o tomar una cama
  pasa siempre por la regla de cama única (`app.censo_cama`), con un mensaje que dice quién la ocupa
  (`app.salida_tomar_cama`).
- `public.salidas_de_unidad` (sin tabla nueva) gana la liberación: `cama_liberada`,
  `cama_liberada_en`, `cama_liberada_por`, `clave_liberacion` (único **por servicio**) y
  `cama_al_regresar`. El disparador `fijo` permite cambiarlas solo con la salida abierta; nunca se
  borra; la tabla ya estaba auditada (`auditoria.activar`), así que liberar y deshacer quedan en la
  bitácora con quién.
- **Fuera sin cama** = salida abierta y la estancia sin cama propia ni ajena
  (`app.fuera_sin_cama`). No ocupa ni espera cama mientras está fuera: `app.ocupacion_servicio`
  (misma forma) la descuenta de `estancias_activas` y `en_espera_cama`; `contadoresEncabezado`,
  el tablero y Hoy hacen lo mismo. `app.camas_libres` (sin catálogo) cuenta como usada la cama
  liberada. `hoy_en_el_piso.ingresos.sin_cama` no la cuenta.
- Funciones (security definer; servicio de la sesión vía `app.exigir_captura` en la primera línea y
  `censo_tomar_estancia`; sin ids libres fuera de lo que valida la sesión):
  - `fn_sale_de_unidad(…, p_guarda_cama)`: con cama propia la respuesta es **obligatoria** (sin
    valor por omisión). Firma vieja borrada (no quedan dos en la API).
  - `fn_liberar_cama_fuera(estancia, clave)`: liberar después (ficha y «Liberar y usar»).
  - `fn_deshacer_liberar_cama(salida)`: 10 min, quien la liberó o el jefe, solo si la cama sigue
    libre y él sigue fuera y sin cama.
  - `fn_regreso_a_unidad(…, p_cama, p_en_espera)`: si su cama se liberó, pide cama (pista
    `pide_cama`) o «en espera»; firma vieja borrada.
  - `fn_deshacer_salida_unidad`: deshacer la salida le devuelve la cama o, si ya la ocupa otro,
    **no deshace** y lo dice: «No se puede deshacer la salida: registra «Regresó» y elige cama. La
    cama 201 ya la ocupa …». Deshacer el regreso lo deja otra vez fuera y sin cama.
  - `app.camas_apartadas(servicio)` y `datos_para_ingreso.camas_apartadas`.
- Coherencia probada en SQL: egreso/traslado estando fuera sin cama cierra la salida (y deshacer el
  egreso la reabre sin cama); pase a cama de otro servicio la cierra sola (0179); grave y fuera
  conviven; una cama apartada no se ofrece ni se toma (23505).

### Interfaz

- Embudo: tras la hora, **«¿Se guarda su cama?»** → «Se guarda» / «Se libera», sin opción marcada
  ni «Sugerido» (solo con cama propia). Resumen: «Su cama 104 queda apartada» o «Su cama 104 queda
  libre para otro paciente» (no usé «queda libera»: errata del pedido). «Hecho» lo repite.
- Marca «Fuera · … · sin cama» en censo (lista, tabla: celda «Fuera» en gris, no «Espera»), Hoy y
  entrega; `CajaCama` dice «Fuera». La ficha dice «cama 104 apartada» o «su cama 104 se liberó».
- Ficha: «Liberar su cama» con confirmación en la misma tarjeta (sin `confirm()`), aviso con
  Deshacer y, durante 10 min, «Deshacer liberación».
- Selector de cama (cambio de cama e ingreso): bloque «Apartadas · N» con «Apartada · Nombre ·
  Fuera desde 22:22 · Interconsulta en …» y «Liberar y usar»; la confirmación se abre en el renglón
  (Cancelar / «Liberar y usar la 103»). En el ingreso se libera ya y la cama queda elegida.
- «Regresó» con la cama liberada abre «¿A qué cama regresa?»: primero «104 · su cama» si sigue
  libre (un toque), luego las libres y «En espera»; sin camas libres lo dice y ofrece solo «Sin cama
  · espera en Urgencias» (no inventa camas). Desde Hoy en el piso igual.
- Entrega: «… · fuera de la unidad · cama liberada» en la portada y «cama liberada (tenía la 104):
  al volver hay que asignarle cama». Historial: «cama 104 liberada 10:30, regresó a la 102».
  Tablero: «N fuera de la unidad · M sin cama». Impreso: grupo «Fuera de la unidad, sin cama» y
  celda «Fuera · liberó 104» (`PacienteCenso.camaLiberada`).

## Parte 2 · Pacientes esperando cama en Urgencias

Construido **sobre lo que ya existía** (estancia sin cama propia ni ajena = «en espera de cama», el
mismo estado de «Regresa a Ortopedia en espera» y del regreso sin cama de la parte 1; el «N en
espera de cama» del tablero y de Hoy). No hay estado nuevo: se agrega la medición.

### Modelo (0193)

- `public.esperas_de_cama` (unidad_id y servicio_id obligatorios con llaves compuestas; RLS activa
  y forzada, solo `select` para jefe y personal del servicio; sin escritura directa; sin `delete`;
  auditada): un tramo por espera con `ubicacion` («URG» de fábrica, texto ≤ 40), `desde` (llegada
  a Urgencias), `hasta`, `cierre` (`cama`, `otro_servicio`, `egreso`, `fuera`) y la `cama` con que
  terminó. **Es el dato consultable para el porcentaje mensual** (no depende de la auditoría).
- Se abre y se cierra sola (disparadores sobre `estancias` y `salidas_de_unidad`): abre sin cama,
  no egresado y no fuera; cierra al tener cama (del servicio o prestada/escrita), al pasar a cama de
  otro servicio, al egresar/trasladar o al salir de la unidad. Al volver a quedar sin cama reabre la
  **misma** espera (con su hora) si se cerró por salir de la unidad o hace < 10 min (deshacer); si no,
  abre otra. El regreso de fuera sin cama libre cae aquí (desde = hora del regreso).
- `fn_espera_cama(estancia, ubicacion, desde)`: dónde espera y hora de llegada (no futura, ≤ 72 h).
- Umbral: `banderas.censo.espera_cama_alerta_horas` (8 h de fábrica; opciones 4/6/8/12/24),
  `fn_configurar_alerta_espera_cama` (solo jefe) y **un único punto de lectura**:
  `app.umbral_espera_cama(servicio)` en SQL y `umbralEsperaCama(cfg)` en la app, para derivarlo
  después del tipo de unidad (12 h segundo nivel, 8 h tercero) sin tocar a quien lo lee.
- `censo_fila.espera_cama` (con `umbral_horas`, para la entrega). Las existentes sin cama se
  sembraron con `desde = ingreso_en`.

### Interfaz

- Ingreso, paso de la cama: «Sin cama · espera en Urgencias» (llegó ahora, **un toque**, igual que
  elegir cama) y «Sin cama · llegó antes» (campo de hora, nunca futura, y Continuar); «¿Dónde
  espera? (opcional)» con «URG · p. ej. Pasillo 1». Resumen «Sin cama · URG · Pasillo 1 · llegó
  04:10».
- Censo: grupo propio «En espera de cama · N» (teléfono), filtro «Estado › En espera de cama» con
  el más antiguo primero; la columna de cama lee «Pasillo 1»/«URG» y el tiempo; la marca
  «⏳ URG · Pasillo 1 · 19 h» no corta el tiempo; `CajaCama` dice «URG».
- Ficha: tarjeta «Esperando cama · URG · desde 04:01 · 19 h» (tono de atención pasado el umbral),
  «Cambiar dónde espera» (texto y hora opcional en la tarjeta) y «Asignar cama» (el cambio de cama
  de siempre; su «Hecho» dice «esperó 19 h en URG · Camilla 4»).
- Hoy en el piso: «N esperando cama (M más de 8 h)», lista con el más antiguo arriba.
- Tablero: sobre «N en espera de cama» agrega «· M más de 8 h · el más antiguo Nombre (URG · …,
  19 h)»; **dos números**: «Carga real 180 % · 14 en piso · 2 prestadas · 2 en urgencias» (a cargo ÷
  censables, puede pasar de 100) y «Camas propias ocupadas 100 % (20 de 20)». La «Sobreocupación»
  y `ocupacion_servicio` no cambian de definición (salvo descontar fuera sin cama, parte 1).
- Entrega (sin tocar el paso final ni el registro): portada «URG · Camilla 4 · 19 h · Nombre»,
  marca en la tarjeta y primer párrafo «Espera cama en URG · … desde las 04:01 (19 h).».
- Impreso: celda de cama con «URG · Pasillo 1 · 19 h» (`PacienteCenso.espera`) y el grupo «En espera
  de cama (urgencias)» ordenado por `esperaDesde`.
- Configuración › Servicio: lista «Esperando cama» (Más de 4/6/8/12/24 h, «De fábrica» en 8).

### Reloj de fractura de cadera desde la llegada a urgencias (0194)

- `app.llegada_urgencias(estancia)` (base) e `inicioRelojMeta(fila)` (app) son el único punto de
  verdad: la llegada es el inicio de la espera de cama **del ingreso** (la hora capturada; si «llegó
  antes», la anotada); sin espera en urgencias, el ingreso, como antes. Una espera que empezó después
  del ingreso (p. ej. un cambio a «en espera») no cuenta. `censo_fila.llegada_urgencias` la trae.
- Al subir a piso la espera se cierra pero la llegada queda: el reloj no se reinicia (SQL: cadera
  que espera 30–31 h y sube; vitest: 30 h en urgencias + 2 h en piso = 32 h; e2e: «30 h de 48 h
  desde que llegó» en la tarjeta de espera y, ya en cama, «Desde la llegada a urgencias» en la ficha).
- Se ve en la tarjeta «Esperando cama» de la ficha (con el color del reloj) y en el reloj de la
  ficha. El censo y el tablero no mostraban el reloj de cadera antes de esta rama; no lo agregué ahí
  (ver «Requiere decisión»).

## Impreso y demo de staging (tras la segunda fusión)

- El impreso real (`src/lib/datos/censo/impreso.ts`, de foundation) ya traía `espera:
  EsperaDeCama` («URG», el lugar y las horas) sin llenar: ahora se llena desde `espera_cama`; además
  `camaLiberada` y la marca «… · sin cama». La plantilla conserva el formato de foundation para la
  espera (grupo «En espera de cama», ordenado por más horas) y agrega «Fuera de la unidad, sin
  cama» con la celda «Fuera · liberó 104». Prueba nueva en `impreso.test.ts`.
- `supabase/demo/sembrar.sql` llamaba a `fn_sale_de_unidad` sin `p_guarda_cama` (con 0191 habría
  fallado en staging): ahora una salida guarda su cama y la de 10 h la libera (7b). Sección 7a
  llena: cuatro pacientes esperando cama en Urgencias (reciente, > 8 h, varios días y uno grave;
  «URG», «Pasillo 1», «Camilla 4», «Cama 10 de choque»). `esperas_de_cama` entra a `demo_fechar`.
  `scripts/probar-demo.sh`: rangos de internados +4, graves 4 y comprobaciones nuevas (cama
  liberada, esperas, lugares). En verde (idempotente, corrida nueva y retiro).

## Cierre (tercera fusión): llegada aproximada, demo y capturas

- **0195 · hora de llegada aproximada** (lo único de las decisiones que faltaba: «si no se sabe, se
  marca aproximada desde el ingreso»). `esperas_de_cama.llegada_aproximada`; las esperas que 0193
  sembró para quienes ya esperaban (desde = ingreso, sin quién) quedan marcadas. `fn_espera_cama`
  gana `p_aproximada` (firma vieja borrada; con hora y «no se sabe» a la vez la rechaza): cuenta
  desde el ingreso y la marca; anotar la hora después la vuelve exacta; cambiar solo el lugar la
  conserva. `espera_cama_json.aproximada` y `censo_fila.llegada_aproximada`
  (`app.llegada_urgencias_aproximada`, misma espera que `app.llegada_urgencias`).
- Ingreso, paso de la cama: tercera opción **«Sin cama · no se sabe cuándo llegó»** (un toque,
  «Cuenta desde el ingreso, marcada aproximada»); resumen «Sin cama · URG · llegada aprox.
  (ingreso)». Las tres opciones: «llegó ahora» (un toque), «llegó antes» (hora, nunca futura) y «no
  se sabe». Nunca se sugiere ni se asigna cama.
- En todas partes el tiempo de una llegada aproximada lleva «~» (`tiempoEsperaDe`): censo, Hoy,
  tablero («el más antiguo … ~2 días»), portada y párrafo de la entrega («…, hora aproximada del
  ingreso»), «Hecho» de asignar cama e impreso («~52 h»). Ficha: «desde 22:10 (aprox., hora del
  ingreso)»; el reloj de cadera dice «desde que llegó (aprox.)» y, ya en piso, «Desde el ingreso
  (no se supo la llegada a urgencias)».
- Repaso contra las decisiones: umbral leído solo por `app.umbral_espera_cama(servicio)` /
  `umbralEsperaCama(cfg)`; llegada «Ahora», anterior (no futura, ≤ 72 h) o aproximada; el regreso
  sin cama libre abre la misma espera («Sin cama · espera en Urgencias», desde la hora del
  regreso); sin sugerencias ni asignación automática; la entrega y el tablero muestran a quienes
  esperan y el paso final de la entrega no se tocó (es de foundation, 0187).
- **Demo de staging**: `corrida=2` en `supabase/demo/EJECUTAR` (`accion=sembrar`), para que staging
  muestre 0191–0195. El de varios días (Bernardo Caamal Yam, Camilla 4) es la llegada
  aproximada; la cadera de 11 h en Pasillo 1 (Leticia Balam Noh) y la grave en «Cama 10 de
  choque» (Ofelia Dzib Chablé, cadera) muestran el reloj. `probar-demo.sh` comprueba la marca.
  Dos fallas de `bd:demo:probar` con causa en foundation, corregidas en `sembrar.sql`:
  1. *La segunda siembra no era idempotente* (+1 en la bitácora): con el ancla de 0186,
     `fn_fijar_rotacion` guarda la fila desde AYER con su ancla, y la demo comparaba `desde` con
     «hace 13 días»: volvía a fijar la rotación en cada siembra. Ahora compara
     `coalesce(ancla, desde)`.
  2. *Intermitente en la corrida 2* («conflicting key value violates exclusion constraint
     estancia_estados…»): `demo_fechar` adelantaba en un solo `update` el estado que terminó
     «ahora» y el que empezó «ahora»; la exclusión sin traslape se comprueba renglón por renglón,
     y según el orden físico el nuevo `[t, …)` chocaba con el viejo `[ayer, ahora)` antes de que
     éste se acortara. Ahora primero se acorta el que terminó y luego se adelanta el otro.
- Prueba e2e nueva (`espera-cama.spec.ts`): «no se sabe cuándo llegó» en 1 toque, la base guarda
  `desde = ingreso` con la marca y la ficha la dice. SQL (`182_espera_de_cama.sql`) y vitest
  (`espera.test.ts`, `impreso.test.ts`, `flujo-ingreso.test.ts`) con la marca.
- Tablero en el teléfono: la tarjeta compacta de Ocupación no traía los dos números (solo
  «34 / 32 camas» y la sobreocupación). Ahora dice «Carga real 131 % · Camas propias 94 %» en una
  línea (sin el desglose, que sigue en escritorio).
- `vigencia-listos.spec.ts`: al resolver el conflicto de la tercera fusión tomé el archivo de
  foundation entero y se perdió el cambio de esta rama («Sin cama · espera en Urgencias» en lugar
  de «En espera de cama»); la primera corrida del e2e lo encontró (1 falla) y se restauró.
- Capturas nuevas con la demo sembrada (`e2e/capturas-fuera-cama-demo.spec.ts`,
  `CAPTURAS_FUERA_CAMA_DEMO=1`): tablero con los dos números, censo con «En espera de cama», ficha
  en urgencias pasado el umbral (cadera), ficha con llegada aproximada y la hoja impresa con el grupo
  (`impreso-censo-*.png`).

## Toques medidos (e2e; «Fila» = abrir la ficha = 1)

| Flujo | Toques | Escritos |
| --- | --- | --- |
| Sale de la unidad, se guarda (antes 7) | 8 | 0 |
| Sale de la unidad, se libera | 8 | 0 |
| Regresó, cama apartada | 2 (sin cambio) | 0 |
| Regresó pidiendo cama, a la suya que sigue libre | 3 | 0 |
| Liberar después desde la ficha (con confirmación) | 3 | 0 |
| «Liberar y usar» desde el paso de cama del cambio de cama | 2 (+1 abrir) | 0 |
| Ingreso: sin cama (llegó ahora) en el paso de la cama | 1 (= elegir cama) | 0 (ubicación opcional) |
| Ingreso: sin cama, llegó antes | 2 | 1 (hora) |
| Ingreso: sin cama, no se sabe cuándo llegó | 1 | 0 |
| Subir a piso desde la ficha («Asignar cama» › cama) | 3 | 0 |
| Cambiar dónde espera (ficha) | 3 | 1 |

Los toques del ingreso completo (`ingreso.spec.ts`) no cambian.

## Pruebas

- SQL nuevas con dos unidades: `180_fuera_cama.sql` y `182_espera_de_cama.sql` (la vecina no ve,
  no libera, no toma ni reutiliza claves; sus camas con los mismos nombres no chocan).
  Actualizadas: `165_fuera_de_la_unidad.sql` (las salidas con cama dicen `p_guarda_cama => true`:
  cambio de comportamiento pedido) y `999_guardas_globales.sql` (lista blanca y grants).
- vitest: `espera.test.ts`, casos nuevos en `fuera.test.ts`, `flujo-fuera.test.ts`,
  `contadores.test.ts`, `tablero.test.ts`, `flujo-ingreso.test.ts`.
- e2e: `fuera-cama.spec.ts` (4), `espera-cama.spec.ts` (4, con la cadera); actualizadas `fuera-de-la-unidad.spec.ts`
  (paso nuevo) y las que tocaban «En espera de cama» del ingreso (ahora «Sin cama · espera en
  Urgencias»): `ingreso`, `ingreso-estados`, `labs-bateria`, `vigencia-listos`, `capturas-ingreso*`.
- Fallas intermitentes con causa encontrada (vistas en la corrida completa, ajenas a esta rama y
  corregidas en su origen): `vigencia-listos.spec.ts` fabricaba los laboratorios «de hoy» a las 07:00
  de Mérida, que entre las 00:00 y las 07:00 es una hora futura (la base la rechaza): ahora toma el
  mínimo con «hace un minuto». `acceso-seguridad.spec.ts:78` envejecía la sesión antes de que /hoy
  terminara de cargar; la lectura de la página tocaba la sesión después y la renovaba: ahora espera
  a que la red quede quieta.
- Intermitentes del cierre (ajenas a la rama):
  - `primer-arranque.spec.ts` (recuperación de emergencia): falló 1 de 3 corridas. Causa: tras un
    rechazo, la prueba esperaba el texto de error, que ya estaba a la vista desde el intento
    anterior; el siguiente envío se llenaba mientras el anterior aún respondía y React vaciaba el
    formulario al terminar (la página mostraba los campos vacíos y el error). Ahora cada intento
    espera la respuesta de su propio envío y el botón listo. Sin relajar nada.
  - `bd:demo:probar` (corrida 2, exclusión de `estancia_estados`): ver «Cierre»; orden físico de
    los renglones.
  - `lector-configurando.spec.ts` «con la red lenta…»: 1 falla en 4 corridas completas (se quedó
    2 min en «Configurando el lector»; normalmente 11–13 s). No se reprodujo en 32 repeticiones
    aisladas y con carga (4 trabajadores, junto a `navegacion-inmediata`), y la corrida que falló
    no dejó traza (la borró el primer arranque que corre después). No toqué la prueba. Lo que sí
    encontré en el código: la descarga del lector (`descargarConProgreso`) y la creación del
    trabajador de Tesseract no tienen tope de tiempo, así que una respuesta que se atore deja la
    pantalla de configuración indefinidamente (queda «Escribir a mano»). Ver «Requiere decisión».
- Capturas (390 y 1440, claro y oscuro):
  - `docs/capturas/f1-fuera-cama/` 01–10: pregunta de la cama, resúmenes, «Hecho», ficha fuera sin
    cama, liberar, censo sin cama, selector con «Apartada», «Liberar y usar», regresó pidiendo cama.
  - `docs/capturas/f1-fuera-cama/` 11–14 (con la demo): tablero con los dos números, censo con «En
    espera de cama», ficha en urgencias pasado el umbral (cadera, 11 h) y ficha con llegada
    aproximada; `impreso-censo-1..3.png`: la hoja impresa (grupos «En espera de cama · 3» con
    «URG · Camilla 4 · ~52 h» y «Fuera de la unidad, sin cama · 1» con «Fuera · liberó 327»).
  - `docs/capturas/f1-espera-cama/` (8): ingreso sin cama (ya con «no se sabe cuándo llegó»),
    censo, filtro (solo 1440), ficha y cambiar dónde espera, Hoy y su lista, portada de la entrega.

## Resultados de la verificación (una sola corrida, árbol final)

Árbol final (commits ed81382 y c63227b), corrida 5 de `verificar.sh`, de una sola vez
(1 dic, 08:52–09:15 UTC = 02:52–03:15 de Mérida, de madrugada):

| Paso | Resultado |
| --- | --- |
| `npm run lint` | 0 errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=2` | 68 archivos, 763 pruebas en verde |
| `npm run build` | compila |
| `npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `BD_LOCAL=fueracama npm run bd:todo` | 53 de 53 (SQL y guiones), 0 fallas |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 2026-11-30 23:50 | las tres horas en verde |
| `npm run bd:demo:probar` | doble siembra idéntica, conteos, 999, lecturas, corrida 2 y retiro |
| `src/tipos/bd.ts` con la CLI (supabase@3.4.0) | idéntico al regenerado |
| e2e completo (Chromium + WebKit en sus pruebas) | 211 en verde, 79 omitidas (capturas y las que piden otra semilla), 0 fallas |
| `e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 en verde, 2 omitidas (las de «sin código») |

Corridas anteriores (mismo guion) y lo que encontraron: 1.ª, `vigencia-listos` (cambio perdido en la
fusión, corregido); 3.ª, `primer-arranque` (carrera de la prueba, corregida); 4.ª,
`lector-configurando` (no reproducida; ver «Pruebas»). Capturas aparte (`capturas-espera-cama`,
`capturas-fuera-cama`, `capturas-fuera-cama-demo`): en verde.

## Decisiones tomadas (sobrias, por confirmar)

1. La pregunta de la cama va al final del embudo (después de la hora) y solo si tiene cama propia.
2. Deshacer la salida con la cama ya ocupada por otro **no se hace** (se pide «Regresó» y elegir
   cama), en vez de dejarlo en espera sin avisar.
3. Una salida libera su cama a lo más una vez; si después se le asignó otra estando fuera, para
   dejarlo sin cama se usa «Cambiar de cama › En espera».
4. «Fuera sin cama» no cuenta en la ocupación ni en «en espera de cama» mientras está fuera, y
   tampoco tiene espera de Urgencias abierta (la espera de quien esperaba se pausa y se reanuda con
   su misma hora al volver).
5. La ubicación de espera se muestra «URG · Pasillo 1» (si escriben «URG pasillo» no se repite).
6. Prestadas = en cama de otro servicio (`cama_ajena`); una cama escrita fuera del catálogo cuenta
   «en piso». La espera se cierra con cualquiera de las dos.
7. En el teléfono, «En espera de cama» es un grupo propio de la lista (los graves siguen arriba);
   el filtro está en el menú «Estado» (un quinto segmento no cabía a 390 px).

## Requiere decisión

- Hora de llegada en el ingreso: «llegó ahora» toma la hora en que se abrió el embudo. ¿Basta, o
  se quiere la hora exacta del toque?
- ¿«Fuera sin cama» debe contar en la carga real? Hoy sí (es paciente a cargo) y aparece aparte en
  su desglose.
- ¿Cama escrita fuera del catálogo = «prestada» en el desglose? Hoy cuenta «en piso».
- ¿El tablero debe enlazar «el más antiguo» a su ficha? Hoy es texto.
- ¿Se ofrece «Liberar su cama» también desde Hoy en el piso? Hoy solo ficha y selectores.
- Reloj de cadera en el censo y el tablero: hoy solo vive en la ficha (y ahora en la tarjeta de
  espera). ¿Se agrega una marca en el censo y una cifra en el tablero?
- «~19 h» y «aprox.» para la llegada desconocida: ¿basta, o se quiere otra marca? En la ficha,
  «Cambiar dónde espera» permite anotar la hora (la vuelve exacta) pero no volver a «no se sabe».
- Demo: subí `corrida=2` (siembra al empujar a develop). Si staging ya tenía la corrida 1, ésta se
  retira y se siembra la 2 con los pacientes de urgencias.
- Lector de cartilla: ¿se pone un tope de tiempo a la descarga y al arranque del lector (p. ej.
  60 s sin avance → «No se pudo descargar el lector» con «Reintentar»)? Hoy no lo tiene; es la
  explicación más probable de la falla intermitente de `lector-configurando.spec.ts`.
- Nota de operación: el scratchpad es compartido; al escribir mi guion `verificar.sh` en él, el
  archivo ya existía (de otro escritor) y lo sobrescribí. Mis registros llevan prefijo `fc-`.
