# x1 · Pendientes recurrentes

La rama local es `x1-pendientes-recurrentes` y sale de `origin/foundation` (que llega hasta 0598).
No hubo push ni PR. Todos los datos son ficticios. No hay nada de PHEDS ni de otros sistemas del
IMSS, ni nada del módulo de Quirófano.

**Referencias:**

- Origen: `docs/especificacion/origen/pendientes-recurrentes.md`. Tiene las palabras de Ángel del
  5 dic, lo que aceptó con sus cuatro respuestas, lo que decidió el escritor y lo que no se habló.
  También hay un renglón nuevo en el README de origen.
- Migración: `supabase/migrations/0599_pendientes_recurrentes.sql`.
- Prueba SQL: `supabase/tests/599_pendientes_recurrentes.sql`. Usa dos unidades, A en Mérida y B en
  Hermosillo.
- Otros cambios en SQL:
  - lista blanca en `999_guardas_globales.sql`;
  - las 3 tablas clasificadas en `supabase/demo/vaciar-pacientes.sql`;
  - el conteo de disparadores `en_vivo` en `590_en_vivo.sql` pasa de 16 a 18.
- Dominio: `src/lib/dominio/pendientes-recurrentes.ts`, con sus pruebas en
  `pendientes-recurrentes.test.ts`. La gemela del periodo, las marcas y los textos están ahí.
- Datos: `src/lib/datos/series.ts` y `src/app/(personal)/_piso/acciones-series.ts`.
- Pantallas:
  - `src/app/(personal)/_piso/Series.tsx`, con «Se repite», la sección de la ficha, «Cambiar», la
    marca de omisiones y el renglón del tablero;
  - `Ficha.tsx` (AgregarPendiente, que es el mismo en la ficha, el pase y el censo);
  - `MarcarPrioritario.tsx`, `CicloPendiente.tsx` (la foto obligatoria), `contexto.tsx` y
    `MarcoPiso.tsx`;
  - `hoy/pase/TarjetaPase.tsx`, `jefatura/Tablero.tsx`, `DarDeAlta.tsx`,
    `pendientes/PendientesDeHoy.tsx` y `componentes/censo/salidas/PaginaSalida.tsx`.
- E2E: `e2e/pendientes-recurrentes.spec.ts`.
- Capturas: `docs/capturas/x1-pendientes-recurrentes/` (390 y 1280).

## Qué se hizo, en palabras simples

1. **Pedirlo.** «Agregar pendiente» tiene el interruptor «Se repite». Al encenderlo aparecen:
   - la frecuencia, con un toque: cada turno, cada 12 h, diario (la opción por omisión), cada 2
     días, cada 3 días o semanal;
   - hasta cuándo: hasta el alta (por omisión), unas veces (con escalón) o hasta una fecha;
   - «Pide foto en cada vuelta», solo para la curación, la transfusión y el pendiente escrito.

   Sirve para los pendientes rápidos que se pueden repetir y para el escrito con su categoría.
   Lo piden el jefe, los médicos de base y los residentes. «Para» y «Prioritario» funcionan como
   siempre. La hoja «Prioritario» del jefe también lo tiene.
2. **La vuelta es un pendiente normal.** Nace de inmediato la del periodo en curso, con la marca
   «se repite · diario · con foto». Asignar, prioritario, aviso de asignados (0595), en vivo (0590),
   candado (0591), categorías (0565), «Pendientes de hoy» (0575) y el reporte del piso la tratan
   como a cualquier otro pendiente.
3. **Hacerla.** Si pide foto, «¿Quedó hecho?» no deja tocar «Hecho» sin la foto: «Tomar la foto
   de hoy» toma la foto, la recorta y la guarda como PDF ligado a la vuelta. La siguiente vuelta
   nace cuando empieza su periodo, no antes.
4. **La ficha.** Debajo de los pendientes está la sección «Se repite · N». Cada serie muestra su
   frecuencia, hasta cuándo, si pide foto y la marca de omisiones, y debajo la tira de las últimas
   7 vueltas: vigente, hecha (quién y cuándo, con «Ver la foto»), no realizada (con su motivo),
   cancelada o terminada. «Cambiar» permite pausar, reanudar, cambiar la frecuencia o terminar la
   serie.
5. **Cuando no se hace.** Al vencer el periodo, la vuelta se cierra sola como «no realizada» y no
   se avisa a nadie. Si el paciente estuvo en quirófano, fuera de la unidad o en espera de cama
   durante el periodo, el motivo lo dice, pero cuenta igual. Nace la vuelta del periodo nuevo. La
   marca discreta aparece:
   - en la ficha: «no se hizo ayer · 3 omisiones (2 seguidas)»;
   - en la tarjeta del pase: «Curación · no se hizo ayer · 1 omisión».
6. **El jefe.** En la tarjeta del piso de su tablero aparece el renglón «Se repiten · N». Dice
   cuántas series no se hicieron en su último periodo y las omisiones en total, y cama por cama
   cuál fue. El tablero no se rehízo.
7. **Alta y egreso.**
   - La vuelta no cuenta para «Dar de alta» (`app.alta_bloqueos` y la gemela `bloqueosDelAlta`).
   - «¿Para cuándo?» avisa «Se repite Curación (diario): sigue hasta el egreso y ahí termina sola».
   - Al egresar, `fn_egresar_censo` termina las series del paciente antes de pedir decisión sobre
     lo abierto; la vuelta queda «terminada» y no se pregunta por ella.
   - Un disparador en estancias termina las series en cualquier otro egreso.
   - Una vuelta prioritaria del jefe sí bloquea, porque es su marca explícita (0593).
8. **Por dentro (0599).**
   - Hay tres tablas: `pendiente_series`, `pendiente_serie_vueltas` (una por periodo, con
     `unique (servicio, serie, inicio del periodo)`) y `pendiente_serie_cambios` (quién y cuándo;
     inmutable).
   - Las tres llevan `unidad_id` y `servicio_id` con llaves compuestas y RLS activo y forzado, se
     leen por `app.servicio_id()`, tienen auditoría y no admiten escritura directa ni `delete`.
   - El periodo lo calcula una sola función, `app.periodo_de_serie`, en la zona de la unidad del
     servicio. `app.serie_poner_al_dia` es idempotente y la llaman:
     - la tarea programada cada 5 min, servicio por servicio (`app.series_al_dia_todas`);
     - la pantalla antes de leer (`fn_series_al_dia`);
     - las operaciones sobre la serie.
   - Para las pruebas, `app.series_al_dia_en(servicio, instante)` no se concede a nadie.
   - El pendiente de la vuelta no tiene columnas nuevas. Lleva `datos.serie`, que se escribe una
     sola vez al nacer, y así las lecturas existentes muestran la marca sin reescribirse.

## Decisiones del escritor

- **«No realizada» por dentro.** El pendiente queda cancelado con la decisión `no_aplica` y la nota
  del sistema «No se realizó en su periodo (estaba en quirófano)». El resultado que manda es el de
  la vuelta: `hecha`, `no_realizada`, `cancelada` o `terminada`, con su motivo. Así no hubo que
  tocar el enum ni las lecturas de pendientes.
- **Turnos de «cada turno».** Son 07–14, 14–21 y 21–07, dentro del día de guardia. El dominio solo
  tenía el día de guardia (07:00) y el corte de las 19:00, así que es una propuesta (ver
  preguntas).
- **Huecos.** Si un periodo pasó entero sin vuelta (nadie abrió la app y la tarea no corrió),
  queda como `no_realizada` sin pendiente y cuenta como omisión.
- **Pausa.** Al pausar, la vuelta abierta queda cancelada («La serie se pausó»). En pausa no hay
  omisiones. Al reanudar nace la vuelta del periodo en curso.
- **Cambio de frecuencia.** Aplica al terminar la vuelta en curso. El primer periodo nuevo se
  recorta para empezar donde acabó esa vuelta, así no se encima ni deja hueco.
- **Omisiones.** Se muestran el total y la racha seguida, esta solo si es distinta del total: «3
  omisiones (2 seguidas)». «No se hizo ayer» (o «el turno pasado», etc.) solo aparece si la última
  vuelta cerrada fue la omitida.
- **Foto.** Solo la piden la curación, transfundir y el pendiente escrito, porque se cierran en un
  paso. La foto se reserva contra cualquier vuelta de la cadena de su pendiente
  (`app.serie_cadena_de_pendiente`). En la ficha, cada vuelta hecha muestra sus fotos.
- **Prioritario.** Marca solo la vuelta de ahora, no las siguientes.
- **Serie repetida.** Se rechaza con «Ya se repite «Curación» para este paciente» (pista
  `serie_repetida`).
- **Cambios en componentes compartidos.**
  - `TarjetaModal` (la base de `Modal`) no reabría si se pedía abrir otra vez a media salida. Le
    pasaba a «¿Quedó hecho?» al volver rápido del recorte de la foto: la tarjeta quedaba cerrada y
    sin botones. Se corrigió igual que se había hecho en `Hoja` (t2): la salida se interrumpe y
    no cierra si ya se volvió a pedir abrir. Para que el cierre normal no se quede a medias, la
    marca de «abierto» se pone al día en el mismo efecto que anima. La primera versión del
    arreglo la ponía al día después, y la e2e completa lo atrapó: `pase-de-visita` se quedaba con
    el `<dialog>` inerte tras Escape.
  - `PaginaSalida` no lista las vueltas como «pendientes por decidir» al egresar, salvo una
    prioritaria.

## Verificación

- `git fetch origin foundation && git merge origin/foundation`: ya estaba al día.
- `npm run lint`, `npm run tipos`, `npm run formato:verificar`: limpios.
- `BASE_REF=origin/develop npm run verificar` (migraciones, frontera, secretos, aislamiento): en
  verde. Para no meter un `'America/Merida'` nuevo, la prueba de periodos usa `ZONA_HORARIA`.
- `npm run pruebas`: 127 archivos y 1418 pruebas en verde.
- `npm run build`: en verde.
- `BD_LOCAL=gd_x1 npm run bd:todo`: todo en verde salvo `580_recien_ingresado_y_guardia.sql`. Esa
  prueba depende de la hora: falla igual en `origin/foundation` intacto a las 16:40 de Mérida. Lo
  comprobé con `scripts/bd-reloj.sh "2026-12-05 16:40"` sobre una copia de foundation. No es de
  esta rama.
- `scripts/bd-reloj.sh` en verde a las 07:05, 00:10, 06:59 y 19:01 del 5 dic, y el 31 dic a las
  23:50. La de 19:01 se corrió sola, porque en paralelo con las demás no arrancó.
- `bd:demo:probar` y `bd:demo:vaciar:probar` (estricto): en verde.
- `npm run tipos:bd:verificar` contra el Supabase local: `src/tipos/bd.ts` al día.
- E2E nueva en modo CI: en verde. Hace este recorrido:
  1. el residente pide «Curación» diaria con foto y la hace con su foto;
  2. con la función de pruebas, la base se pone al día un minuto antes del fin del periodo (sigue
     una vuelta) y después de él (nace la segunda);
  3. pasa otro día: la vuelta queda no realizada y la marca y el conteo aparecen en la ficha y en
     el pase;
  4. el jefe la ve en el tablero con la cama.
- E2E completa en modo CI (`--trace off`), dos corridas:
  - **Primera:** 465 pasaron, 5 pasaron al reintentar y 4 fallaron. Dos fallas eran de
    `pase-de-visita` y las causaba la primera versión del arreglo a `TarjetaModal`: tras Escape,
    el `<dialog>` quedaba inerte. Se corrigió y se reconstruyó.
  - **Segunda, después del arreglo:** 472 pasaron, 130 se saltaron y 2 fallaron, sin
    reintentos. Las dos que fallan son `censo-impreso-papel.spec.ts:86` y
    `censo-impreso.spec.ts:125` («con visor de PDF»). Esperan `navigator.pdfViewerEnabled ===
    true`, y el `chromium_headless_shell` de este contenedor no tiene visor de PDF. Fallan
    igual en las dos corridas, en una aserción del entorno antes de tocar la app, así que no
    son de esta rama.

## Preguntas abiertas para Ángel

1. ¿Los turnos de «cada turno» son 07–14, 14–21 y 21–07, o los define el servicio?
2. Si se deshace un egreso, ¿las series deben volver solas? Hoy no vuelven y se piden otra vez.
3. ¿Quiere las omisiones también en el reporte impreso del piso, o le bastan en el tablero?
4. En «Lo último» de la tarjeta del pase, la vuelta no realizada se lee «Curación · ya no aplica»,
   porque la lectura del pase (0480) solo conoce la decisión del pendiente. ¿Se cambia a «no se
   realizó»? Implica tocar esa lectura.
5. ¿Quién puede pausar o terminar una serie? Hoy puede cualquiera del servicio con captura, como
   cualquier pendiente, y queda registrado. ¿Debería ser solo quien la pidió o el jefe?
6. ¿Se quiere ver la foto de cada vuelta junto a la anterior para comparar la herida? Hoy se ven en
   orden en la tira, una por una.
