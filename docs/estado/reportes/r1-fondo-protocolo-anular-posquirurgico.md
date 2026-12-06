# r1 · Fallas de fondo del 6 dic: protocolo, anular, Hb posquirúrgica y material

Rama `r1-fondo-protocolo-anular-posquirurgico`, sobre `foundation` (8bbf915, con t1, v1 y c1b ya
fusionados). Migraciones **0640–0642** (0631–0639 quedan para u1). Origen, citas de Ángel y
decisiones del coordinador: `docs/especificacion/origen/fallas-de-fondo-6-dic.md`. Especificación
actualizada: `docs/especificacion/censo.md` (sección «Protocolo: un juez…») y
`docs/especificacion/agregar-pendiente.md`. Solo datos ficticios; no se arregló ningún paciente
concreto (no hay backfill: los existentes se leen con la regla nueva).

## Qué había

- **Tres jueces del protocolo.** El semáforo (`app.semaforo_de` → `app.estado_derivado`), la
  función de «Programar» (`app.protocolo_de`) y, en la app, `faltaDelProtocolo` decidían cada uno
  qué le faltaba al paciente. Resultado visto: «Listo para programar» con un «Programar» que dice
  «le falta», o la página «Completar protocolo» diciendo «no le falta nada» con la base sin listo.
- **Laboratorios fuera de rango bloqueaban** (Hb, TP, plaquetas, glucosa, TSH), aunque la
  especificación decía «nunca bloquean».
- **Una VPA cancelada sin capturar** dejaba «Falta VPA» sin pendiente donde capturarla.
- **Anular según el tipo**, no según el origen: una Hb posquirúrgica o una Rx escritas a mano no
  las podía quitar nadie desde la ficha, y lo nacido por regla solo se podía anular.
- **Hb posquirúrgica en cualquier paciente**, aunque no se hubiera operado.
- **Una captura de Hb cerraba todas** las Hb posquirúrgicas abiertas.
- **Material de osteosíntesis** con segundo tiempo («Confirmar que llegó»).
- No había forma registrada de programar sin protocolo completo (salvo la urgencia aceptada de
  0467).

## Qué cambió

| | Base | App |
|---|---|---|
| A. Un juez | `app.protocolo_detalle` (la lista de motivos con clave), `app.protocolo_juicio` (motivos + detenciones de «Programar»; listo = sin motivos), `app.estado_derivado` y `app.protocolo_de` leen de ahí; `app.recalcular_estado` sincroniza «Programar» antes de derivar; `app.fn_cambiar_estado` termina recalculando. VPA reabierta encadenada si su pendiente se cerró sin capturarla. | La fila trae `protocolo` (motivos, avisos, `sin_protocolo_completo`); ficha, `/protocolo`, programar y salida muestran eso, sin recalcular. |
| Avisos | `app.protocolo_es_aviso` / `app.protocolo_avisos`: hb_baja, tp_prolongado, plaquetas_bajas, glucosa_alta, tsh_elevada, tsh_baja, tsh_critica. No bloquean. | `AVISOS_DEL_PROTOCOLO` (espejo con prueba), `avisosDelProtocolo` con número y umbral, `leyendaAvisos`. |
| Reprogramar | — (se calcula al leer; nada se guarda) | `sugerenciaReprogramar` (grave, VPO/VPA no apto, glucosa no operable, TSH crítica) → `BurbujaReprogramar` cerrable sobre la tarjeta y chip `MarcaReprogramar` en la fila. |
| B. Anular / No aplica | `app.pendiente_nace_solo` por origen real (manual + `datos.escrito` = escrito a mano); `app.puede_no_aplica_de`: lo nacido solo, «No aplica» con motivo por cualquiera del servicio que completa pendientes (salvo «Programar cirugía» y «A cargo de otro servicio», que conservan su operación). | «⋯» ofrece Anular (escrito, 10 min / jefe) o «No aplica» con motivo de un toque; «Cerrar» en lugar de «Cancelar». |
| C. Operado | `app.estancia_operada` (cirugía realizada o ingreso posquirúrgico); disparador: Hb posquirúrgica solo en operado (22023, `no_operado`). | «Hb posquirúrgica» apagada con «No está operado». |
| D. Hb | Una captura cierra **una**: la que se recaba si se capturó desde ella; si no, la más antigua. Convive con `resultado_ligar` de 0630 (prueba 630 en verde). | — |
| Camino 2 (0641) | `public.protocolo_excepciones` (RLS forzado, unidad y servicio, idempotencia, auditoría), `app.fn_programar_sin_protocolo` (solo jefe y médicos de base), `app.fn_deshacer_sin_protocolo` (quien la puso o el jefe), termina sola en `recalcular_estado`; la urgencia aceptada se lee como excepción. | Página `/censo/[estancia]/sin-protocolo`, `ProgramarSinProtocolo`, marca «Sin protocolo completo» en ficha, censo y pase. |
| Material (0642) | Disparador en `pendiente_solicitudes`: la primera solicitud (impresa o sin imprimir) cierra «Hecho · Material solicitado» a nombre de quien la registró; la heredada al «Deshacer» no. `app.material_solicitado_de(estancia)` para Quirófano. | Sin cambios de pantalla: el pendiente pasa a completados con su nota. |

Diagnóstico para staging: `docs/estado/diagnosticos/deteccion.sql`, consultas (E) estado vs juez y
(F) excepciones vigentes.

## Invariantes (con prueba)

1. «Listo para programar» ⇔ «Programar» abierto y el juez sin motivos (640, matriz).
2. Lo que bloquea y lo que avisa están en una sola lista; la de la app es su espejo
   (`motivos-protocolo.test.ts`, 640).
3. Un laboratorio fuera de rango nunca impide «Listo para programar» (040, 044, 640).
4. «Programado» no retrocede por laboratorios, valoraciones ni grave (640).
5. En protocolo sin VPA con resultado siempre hay una VPA abierta (598, 640).
6. Lo escrito a mano se anula; lo nacido solo se marca «No aplica»; nunca se borra (141, 143, 640).
7. Hb posquirúrgica solo en una estancia operada (593, 604, 605, 630, 640).
8. Una captura de Hb cierra una sola Hb posquirúrgica (640).
9. Camino 2: solo jefe y médico de base; motivo obligatorio; guarda lo que faltaba; termina sola al
   completarse; la vecina no ve ni toca nada (641).
10. Material: la solicitud lo cierra una vez; la heredada no; la vecina no ve nada (642).

## Eventos que recalculan el estado

Pasan por `app.recalcular_estado` (que ahora sincroniza «Programar», termina la excepción del
camino 2 y deriva con el juez): captura de laboratorios y de valoraciones; cerrar, anular, «No
aplica» y deshacer pendientes; marcar o quitar grave; iniciar protocolo; registrar cirugía;
`fn_cambiar_estado`; programar o deshacer sin protocolo. Los **avisos** y «Se sugiere
reprogramar» no se guardan: se calculan al leer.

## Decisiones conservadoras tomadas (para que el jefe las confirme)

- «Escrito a mano» = origen manual **y** `datos.escrito`. Los rápidos viejos sin `escrito` se
  tratan como nacidos solos («No aplica», no «Anular»).
- El médico de base sin la capacidad de completar pendientes no puede marcar «No aplica».
- Sin backfill: los pacientes existentes se leen con la regla nueva al siguiente evento o lectura.
- La urgencia aceptada (0467) se lee como excepción del camino 2: sus casos existentes muestran
  «Sin protocolo completo» por regla.
- El cierre de la burbuja «Se sugiere reprogramar» se recuerda **por dispositivo** (localStorage),
  no por persona en la base.
- El camino 2 no salta las detenciones de «Programar» (piel o infección, otro).
- Material: los que hoy están en «Confirmar que llegó» siguen así hasta que alguien los cierre; la
  detención «Espera material» termina cuando su pendiente se cierra al solicitarlo.

## Lo no verificado

- «Programado» todavía no lo produce el piso (lo fija Quirófano, que no existe): las pruebas lo
  ponen directo como dueño. La burbuja y el invariante 4 están probados así, no con el flujo real.
- El flujo de Quirófano que lea `app.material_solicitado_de` no se construyó.
- El desplazamiento de la lista de tipos en «Agregar pendiente» no se reprodujo en Chromium sin
  pantalla; queda para un dispositivo real.
- La solicitud de material **impresa** se prueba en la e2e (`iniciar-protocolo`); en SQL solo la
  «sin imprimir» y la heredada.

## Verificación (sobre el resultado fusionado con `foundation` 8bbf915)

| Paso | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con estilo Prettier |
| `npm run pruebas` | 138 archivos, 1511 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde (se quitó de `ZONA_PERMITIDA_SRC` la página de protocolo, que ya no tiene el literal) |
| `npm run build` | compila |
| `bd:todo` (`BD_LOCAL=gd_r1`) | 127 pruebas, todas pasan |
| `scripts/bd-reloj.sh` 2026-12-07 07:57 y 2026-12-31 23:55 | las dos en verde (a las 23:55 fallaban 640 y 641 por usar `current_date` del servidor; ahora usan `app.fecha_merida(now())`) |
| `scripts/probar-vaciar.sh` | todo en verde (la tabla nueva `protocolo_excepciones` está clasificada) |
| e2e tocadas o nuevas (15 archivos, 93 pruebas) | 89 pasan, 4 omitidas por diseño; `resultados-en-completados` (t1) fallaba por la regla C y se arregló marcando operado a su paciente: 5/5 |
