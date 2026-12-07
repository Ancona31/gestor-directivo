# k1 · Historial de censos

Rama local `k1-historial-de-censos`, desde `origin/foundation`. Sin push ni PR. Migración **0680**.
Pedido de Ángel (6 dic): «un historial de censos por dia, que se ordenen por año, mes y dia,
evidentemente ya no seran modificables pero la app debe de guardar ese snapshot del censo en
especifico». Origen completo: `docs/especificacion/origen/historial-de-censos.md`.

## Qué quedó

| Pieza | Dónde |
|---|---|
| Tabla `censos_diarios` (una copia por servicio y día; `unidad_id` y `servicio_id` con llave compuesta a `servicios`; `unique (servicio_id, fecha)`; RLS activa y forzada; solo el jefe de su servicio lee; disparador que impide actualizar o borrar) | `supabase/migrations/0680_historial_de_censos.sql` |
| Toma de la copia: `app.tomar_censos_diarios()` cada minuto (pg_cron), servicio por servicio, con su excepción aislada; `app.tomar_censo_diario_servicio(servicio)` idempotente; `app.congelar_censo` arma el contenido con las mismas lecturas del censo de la app | misma migración |
| Contexto de tarea (`privado.servicio_de_tarea`, ligado a la transacción y borrado al terminar) para que `app.servicio_id()`/`unidad_id()` funcionen dentro de la tarea sin sesión y sin parámetro que el cliente pueda fijar | misma migración |
| Prueba SQL: tres unidades (Mérida, Ciudad de México y una que falla a propósito), igualdad copia = lectura del dispositivo, idempotencia, contexto limpio, inmutable, congelada tras cambiar al paciente, RLS (jefe A solo A, jefe B solo B, residentes y anónimo nada) | `supabase/tests/680_historial_de_censos.sql` |
| Vaciar pacientes: `censos_diarios` se vacía, `privado.servicio_de_tarea` se conserva | `supabase/demo/vaciar-pacientes.sql`, `scripts/probar-vaciar.sh` |
| Lectura y armado de la copia en TS (mismo `armarCenso` que el censo de hoy) | `src/lib/datos/censo/historial.ts`, `src/lib/dominio/historial-censos.ts` |
| PDF: la misma hoja del censo impreso (`generarCensoImpreso` con `congelado`), marcada «Copia del censo del … · solo lectura» | `src/lib/servidor/censo-impreso.ts`, `src/app/api/censo/historial/[fecha]/impreso/route.ts` |
| Hoja de impresión genérica (vista previa + Imprimir/compartir), usada por el reporte del piso y por la copia | `src/componentes/impresion/HojaImprimirPDF.tsx` |
| Pantallas: «Censos anteriores» (años → meses), días del mes, censo del día | `src/app/(personal)/jefatura/censos/**` |
| Entrada en el tablero del jefe, junto a «Imprimir reporte del piso» | `src/app/(personal)/jefatura/Tablero.tsx` |
| E2E | `e2e/historial-de-censos.spec.ts` |

## Capturas

`docs/estado/reportes/k1-capturas/` (datos ficticios de la prueba E2E):

| Escritorio | Teléfono |
|---|---|
| `escritorio-1-tablero.jpg` | `telefono-1-tablero.jpg` |
| `escritorio-2-anios-y-meses.jpg` | `telefono-2-anios-y-meses.jpg` |
| `escritorio-3-dias-del-mes.jpg` | `telefono-3-dias-del-mes.jpg` |
| `escritorio-4-censo-del-dia.jpg` | `telefono-4-censo-del-dia.jpg` |
| `escritorio-5-imprimir.jpg` | — |

`censo-copia-e2e.pdf` es el PDF que sirvió la ruta en la prueba. En las capturas la copia dice
«tomado tarde, a las 18:17» porque la prueba la toma a la hora en que corre.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | 27 archivos, todos con formato |
| `npm run pruebas` | 142 archivos, 1551 de 1551 |
| `BASE_REF=origin/develop npm run verificar` | todo en verde (frontera, secretos, aislamiento sin `"America/Merida"` nuevo) |
| `npm run build` | compila |
| `BD_LOCAL=gd_k1 npm run bd:todo` | 124 de 124 archivos de `supabase/tests/` (incluye `680_historial_de_censos.sql`) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | 124 de 124 a cada hora |
| `scripts/probar-vaciar.sh` | 8 de 8 pasos |
| E2E nueva `historial-de-censos.spec.ts` | 2 de 2 (toma la copia, cambia al paciente y la copia no cambia; año → mes → día en escritorio y teléfono; vista previa, Imprimir y el texto del PDF; bitácora; el residente no entra, recibe 403 en el PDF y la RLS no le deja leer) |
| E2E completa (`--trace off`) | 514 pasaron, 137 saltadas, 2 fallaron: `barra-pegada-abajo.spec.ts:159` (chromium y webkit) |

`barra-pegada-abajo` sola, tres veces: 2 de 4 fallaron, luego 1 de 4, luego 1 de 4, cada vez en un
tamaño distinto (507×1100, 767×1024) y en pantallas del residente (`/hoy`, censo) que esta rama no
toca. Es intermitente y ajena.

## Decisiones para que el jefe confirme

1. **La hora «tarde».** La copia sale a las 7:00; si se toma más de 15 minutos después, dice
   «tomado tarde, a las …». ¿Le sirve ese margen?
2. **El primer día.** El día que se instale, la copia de ese día sale a la hora de la instalación y
   dice «tomado tarde». Desde el día siguiente, a las 7:00.
3. **El PDF no se guarda.** Se guarda el censo congelado; el PDF se dibuja con la misma hoja del
   censo impreso cada vez que se pide (con el logotipo y estilo de impresión vigentes del servicio).
   Los datos no cambian; si un día cambia el diseño de la hoja, las copias viejas se imprimen con
   el nuevo.
4. **Quién lo ve.** Solo quien tiene la jefatura vigente; si delega la jefatura a un suplente, el
   suplente también lo ve.
5. **Cuánto ocupa.** Unos 3.7 KB por paciente; con 40 pacientes, unos 55 MB por servicio al año.
6. **Cuánto se guarda.** Por ahora nunca se borra. Falta que el jefe decida la retención.
7. **Bitácora.** Abrir un día y pedir su PDF queda registrado como lectura.

## Pendiente

- **Retención:** por ahora las copias nunca se borran. Cuánto se guardan lo decide el jefe.
- Desplegar la migración 0680 en staging (la tarea programada se crea sola donde existe pg_cron).
