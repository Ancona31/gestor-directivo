# t6 · Otro servicio: manejo conjunto, pasa a su cargo e ingreso de otro servicio

Rama local `t6-otro-servicio-conjunto-e-ingreso`, creada desde `origin/foundation` (`715c104`) y
mezclada después con `origin/foundation` (`353254f`, t5). No hubo push ni PR. Solo se usaron datos
ficticios. Quirófano, `_piso/DarDeAlta.tsx` y lo de PHEDS u otros sistemas del IMSS quedaron sin
tocar. `TarjetaPase.tsx` solo ganó la marca de manejo conjunto.

**Referencias:**
- origen: `docs/especificacion/origen/otro-servicio-conjunto-e-ingreso.md` (lo que dijo Ángel el
  4-dic, lo aceptado y lo que no se habló);
- migraciones: `supabase/migrations/0555_cambio_de_servicio_tipos.sql` a
  `0559_a_cargo_a_manejo_conjunto.sql`;
- dominio: `src/lib/dominio/censo/conjunto.ts` (pruebas en `conjunto.test.ts`);
- prueba SQL: `supabase/tests/556_manejo_conjunto.sql` (dos unidades);
- pantallas: `src/app/(personal)/_piso/ManejoConjunto.tsx`, los embudos de
  `src/componentes/censo/salidas/` y `src/componentes/censo/ingreso/`;
- e2e: `e2e/otro-servicio-conjunto.spec.ts`;
- capturas: `docs/capturas/t6-otro-servicio-conjunto-e-ingreso/` (390 y 1280).

## Qué cambió, en palabras simples

### A. Manejo conjunto es una marca, no un pendiente

- Antes, «Pasa a otro servicio» abría el pendiente «a cargo de otro servicio». Ese pendiente dejaba
  al paciente colgado en el censo y no le dejaba «Dar de alta» (la cama 230 de la demo).
- Ahora queda la **marca** «Manejo conjunto · Medicina Interna» (tabla `manejos_conjuntos`, 0556).
  Se ve en tres lugares:
  - la ficha, en una tarjeta con el motivo, desde cuándo y quién;
  - el censo, como chip bajo el nombre (tabla y teléfono);
  - la tarjeta del pase.
- La marca no es un pendiente:
  - no cuenta como algo vivo;
  - no está en «Les falta algo» ni en la pendientera;
  - no impide «Dar de alta» (en la captura 01, «Dar de alta» aparece junto a la marca).
- En la tarjeta de la ficha hay dos salidas:
  - **«Ortopedia termina: pasa a cargo de Medicina Interna»** lleva al egreso por cambio de
    servicio con el servicio ya elegido;
  - **«Ya no hay manejo conjunto»** es un toque, sigue en Ortopedia y deja «Deshacer» en el aviso.
- Cualquier egreso termina la marca sola. Si se deshace el egreso, la marca vuelve. Nunca se borra:
  queda quién y cuándo la inició y la concluyó.
- Sigue pidiendo «Actualizar hoy» cada guardia, como lo pedía el pendiente. Hoy en el piso lo lista
  en «Sin actualizar hoy» con «Manejo conjunto con X».
- **Migración (0559):** los pendientes «a cargo de…» que seguían abiertos pasan a marca (origen
  `migrado`) y se cierran como resueltos. Nada se borra.

### B. «Otro servicio»: ¿manejo conjunto o pasa a su cargo?

- La acción de la ficha se llama ahora **«Otro servicio»** (antes «Pasa a otro servicio / manejo
  conjunto»). Su primera pregunta es «¿Manejo conjunto o pasa a su cargo?».
  - **Manejo conjunto:** el mismo embudo de antes (servicio, motivo, cama), pero termina en la
    marca. Se confirma con «Guardar manejo conjunto». Antes el botón decía lo mismo que el renglón
    «Manejo conjunto con · X» del resumen, y tocarlo abría ese renglón.
  - **Pasa a su cargo:** se elige en un toque y lleva al egreso por cambio de servicio.

### C. Egreso por cambio de servicio («Pasa a otro servicio»)

- Es un tipo de egreso propio (`cambio_servicio`, 0555) y cuenta como egreso en:
  - los contadores;
  - «Egresos de hoy»;
  - el total de la foto de ocupación.
- Pregunta:
  - **«¿A qué servicio pasa?»**: ya elegido si viene de la marca;
  - **«¿Y su cama?»**: «Se queda en su cama» va sugerido; si no, «Otra cama de X», escrita o «No sé
    la cama».
- No pregunta «¿Cómo se va?»: sigue en el hospital.
- Pasa por la decisión de pendientes de siempre.
- Guarda el servicio en `egreso_destino` y la cama en la columna nueva `estancias.egreso_cama_destino`.
- «Deshacer» funciona como en cualquier egreso.

### D. Ingreso «De otro servicio»

- Después de «¿En qué servicio está internado?» y su cama, pregunta **«¿Quién lo lleva?»**:
  - **Pasa a cargo de Ortopedia:** sigue «¿Se queda en su cama o cama nueva?». «Se queda en su cama»
    va sugerido. La cama nueva es de Ortopedia (0558, `p_cama_propia`).
  - **Interconsulta · manejo conjunto:** entra con la marca. El motivo se pregunta como antes si no
    se va a operar.
- Si no se contesta, queda el pendiente «¿Pasa a cargo de Ortopedia o es interconsulta (manejo
  conjunto)?».
- **Reingreso:** quien egresó por cambio de servicio y vuelve se reconoce por su NSS como
  reingreso, con «· pasó a Medicina Interna». Al elegirlo se precargan el servicio y la cama a donde
  se fue, y esas dos preguntas ya no se hacen.

## Flujos y toques (medidos en la e2e)

Desde la fila; la fila cuenta como 1 toque.

| Flujo | Toques |
|---|---|
| «Ya no hay manejo conjunto» | 2 |
| «Ortopedia termina: pasa a cargo de X» → «Se queda en su cama» → confirmar | 4 |
| «Otro servicio» → «Pasa a su cargo» → servicio → otra cama (1 escrito) → confirmar | 8 |
| Manejo conjunto conservando su cama | 8 (antes 7: se suma «¿Manejo conjunto o pasa a su cargo?») |
| Manejo conjunto con cama de otro servicio | 9, con 1 escrito (antes 8) |

## Demo

- La cama 230 (Dolores Cab Couoh) queda en manejo conjunto con Medicina Interna y **al corriente**:
  actualizada en esta guardia. En la ficha se ven la marca y «Dar de alta».
- `supabase/demo/EJECUTAR`: `corrida=14`.
- `pg_temp.demo_fechar` también fecha `manejos_conjuntos`.
- Los conteos de `scripts/probar-demo.sh` no cambiaron, así que no hubo que tocarlo.

## Decisiones que tomé

- **La marca es una tabla** (`manejos_conjuntos`), no un tipo de pendiente:
  - lleva `unidad_id` y `servicio_id` con llaves compuestas;
  - tiene RLS activo y forzado, con políticas por `app.servicio_id()`;
  - permite una sola vigente por estancia;
  - su clave de idempotencia es por servicio;
  - no se borra ni se cambia, salvo para concluirla o reabrirla.
- `app.fn_a_cargo_otro_servicio` (0042) conserva su firma, pero ya no abre el pendiente: inicia la
  marca. Así siguen funcionando la salida del operado, la semilla y la demo.
- **Estado al iniciar la marca:** desde «Pasa a otro servicio» queda «en evolución» con el motivo,
  como antes. Desde el ingreso no cambia el estado.
- **«Actualizar hoy»:** con marca, `fn_actualizacion_diaria` ya no exige «en evolución». Se permite
  «puede irse», y «Regresa a Ortopedia» queda en la bitácora con o sin el pendiente viejo (se relajó
  el check `pendiente_actualizaciones_regresa`).
- **Día de guardia en «Regresa a Ortopedia»:** se usa
  `app.fecha_local(now() - 7 h, zona de la unidad del servicio)`, no `app.fecha_bitacora`.
  - Así se cumple la regla de aislamiento.
  - No se agregó ningún `'America/Merida'`.
- **Pasa a cargo de Ortopedia y «Se queda en su cama»:** la cama sigue siendo del otro servicio
  (`cama_ajena`). «Regresa a Ortopedia» le da una cama propia cuando haga falta.
- **«Cama nueva» sin elegir cama:** se queda en la suya.
- **Foto de ocupación:** el desglose no tiene columna `cambio_servicio`, pero el total sí lo cuenta.
- **Egreso por cambio de servicio en su misma cama de Ortopedia:** el aviso dice «cama 102 libre».
  La cama deja de ser de Ortopedia aunque el paciente siga en ella.

## Verificación

Corrido de verdad con dos cosas mías:
- un stack de Supabase propio (`gd-t6-conjunto`, puertos 59630–59632);
- un PostgreSQL 16 simple en el puerto 59633, como el del CI, para `bd:todo` y `probar-demo.sh`.
  Sobre la base del stack, `0017` falla por pg_cron fuera de la base `postgres`.

`supabase/config.toml` quedó como estaba y el stack se detuvo al final.

**Antes de mezclar t5:**
- `npm run lint`: limpio.
- `npm run tipos`: limpio.
- `npm run formato:verificar`: limpio.
- `npm run build`: compila.
- `npm run pruebas`: 113 archivos y 1255 pruebas pasan. Después se sumaron `conjunto.test.ts` y las
  pruebas nuevas de `flujo-otro-servicio.test.ts` y `flujo-ingreso.test.ts`; también pasan.
- `BASE_REF=origin/develop npm run verificar`: migraciones, frontera, secretos y aislamiento en
  verde.
- `npm run bd:todo` (PostgreSQL 16 simple): 104 en verde, 0 fallas, incluida `556_manejo_conjunto.sql`.
  - La prueba siembra dos unidades y comprueba que la vecina no ve ni toca nada.
  - También vuelve a correr 0559 sobre un pendiente viejo.
- `scripts/probar-demo.sh`: pasa (siembra, idempotencia, fechas, guardas, corrida nueva y retiro).
- `scripts/bd-reloj.sh "07:02" "23:55"`: las dos horas en verde. La demo también pasa a esas dos
  horas (`BD_RELOJ_ACCION=demo`).
- `e2e/otro-servicio-conjunto.spec.ts`: 10 de 10. No depende de la hora del día.
- e2e completa con `--trace off` (2 trabajadores): 398 pasan, 130 omitidas y 2 fallan.
  - Las dos fallas eran las pruebas viejas de manejo conjunto (`salidas.spec.ts` y
    `otro-servicio-programar.spec.ts`).
  - El botón para confirmar decía lo mismo que un renglón del resumen, y la prueba tocaba el
    renglón.
  - Se corrigió el botón («Guardar manejo conjunto»).

**Después de mezclar `origin/foundation` (t5):**
- Hubo conflictos en `Ficha.tsx`, `_piso/acciones.ts` y el README de origen. Se resolvieron
  conservando las dos partes: la tarjeta de alta de t5 y la tarjeta de manejo conjunto.
- `lint`, `tipos`, `formato:verificar`, `BASE_REF=origin/develop npm run verificar` y `build`:
  limpios.
- `pruebas`: 114 archivos, 1269 pruebas, todas pasan.
- Stack reiniciado con todas las migraciones (0550, 0551 y 0555–0559). `tipos:bd:verificar`:
  `bd.ts` al día.
- `bd:todo` (PostgreSQL 16 simple): 106 en verde, 0 fallas.
- `probar-demo.sh`: pasa.
- `bd-reloj.sh "07:02" "23:55"`: las dos horas en verde.
- e2e completa con `--trace off`: 406 pasan, 130 omitidas y 1 falla.
  - La falla fue `dar-de-alta.spec.ts` «pase a 390×560, 320×568 y 844×390…»: el elemento se
    desmontó al hacer scroll.
  - Sola pasa: 8 de 8 con `--repeat-each 2`. No toca nada de este cambio; la reporto como falla
    bajo carga.

## Preguntas abiertas

1. **Salida del operado:** «en evolución · a cargo de otro servicio» sigue creando la marca de
   manejo conjunto. ¿Conviene preguntar ahí también «¿Manejo conjunto o pasa a su cargo?»?
2. **«Actualizar hoy» cada guardia** para quien está en manejo conjunto, aunque no esté en
   evolución. Se conservó lo de antes. ¿Está bien?
3. **Ocupación:** los días en manejo conjunto en cama de otro servicio cuentan como contaba «a cargo
   de otro» (`app.ocupacion_cuenta_a_cargo_de_otro`). ¿Se queda así?
4. **Un toque más para el manejo conjunto** (7 → 8) por la pregunta nueva. ¿Se acepta, o preferimos
   que «Otro servicio» abra directo en el manejo conjunto y que «Pasa a su cargo» sea un enlace
   aparte?
5. **Firma del commit:** el orquestador pidió «Claude Fable 5.2», pero la instrucción del sistema de
   esta sesión fija «Co-Authored-By: Claude Opus 5.5». Usé la del sistema.
