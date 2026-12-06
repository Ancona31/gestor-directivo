# p1 · Decisiones del piso (entrevista del 6 dic)

Rama local `p1-decisiones-del-piso`, desde `origin/foundation` (95553fc). Sin push ni PR. Fuente:
`docs/especificacion/origen/entrevista-6-dic.md` (candado de prioritario al egreso, pendientes que se
repiten, reporte del piso, aviso de asignados). Migración `0602_decisiones_del_piso.sql` (0601 queda
para otro escritor). Solo datos ficticios. No se tocó: `Ficha.tsx` (modal), `AjustesDelPendiente.tsx`,
`PedidoConPreguntas.tsx`, `MarcarPrioritario.tsx`, `pedido.ts`, `etiquetas.ts` ni las hojas de
impresión de formatos.

## Qué quedó, por punto

| Punto | Estado | Dónde |
|---|---|---|
| 1. Candado de prioritario al egreso | Hecho. Con un prioritario del jefe abierto, la base bloquea **solo alta y cambio de servicio**. Defunción, alta voluntaria y traslado a otra unidad salen: el prioritario se cierra (cancelado, tomas sueltas) con nota de su tipo: «Al egreso: no se completó (alta voluntaria)» / «(traslado a otra unidad)» / «ya no aplica (defunción)»; en «Mis prioritarios» del jefe: «No se completó: alta voluntaria / traslado a otra unidad». Deshacer ese egreso reabre el pendiente y la prioridad vuelve con él (`prioridad_sigue_al_reabierto` ahora sigue también a `egreso_deshecho`). Pantalla: el aviso de bloqueo sale solo para alta y «Pasa a su cargo», dice qué sí se puede y ofrece «Alta voluntaria», «Traslado a otra unidad» y «Fue defunción»; el paso «¿Cómo egresa?» ya no ofrece alta ni cambio de servicio si hay prioritario; el resumen del embudo dice cómo se cierra el prioritario. | `0602` §1, `salidas/flujo-salidas.ts`, `PaginaSalida.tsx`, `EmbudosSalida.tsx`, `dominio/prioritarios.ts` |
| 2a. «Terminar» pregunta antes | Hecho. En la hoja de la serie, «Terminar serie» muestra en el sitio «¿Terminar «Curación»? Ya no nacen más vueltas y no se puede deshacer.» con «Sí, terminar» (rojo) y «Cancelar». Sin `confirm()`. | `_piso/Series.tsx` |
| 2b. Deshacer egreso revive series | Hecho. `fn_deshacer_egreso` devuelve a su estado previo (activa o pausada) las series que terminaron **con ese egreso** (motivo `egreso`, al capturarlo); las terminadas a mano o por cumplir vueltas/fecha no. Corren desde el deshacer (`vigente_desde = now()`): el tiempo fuera no cuenta omisiones. Si el periodo de la última vuelta sigue en curso, esa vuelta vuelve vigente con su pendiente reabierto en cadena; si ya pasó, nace la del periodo actual. Constancia en `pendiente_serie_cambios` («reanudar», motivo `egreso_deshecho`). El candado `pendiente_serie_fija` solo deja volver de «terminada» por ese camino. | `0602` §2 (`app.series_vuelven_al_deshacer`, sin permisos para nadie) |
| 2c. Omisiones en el reporte impreso | Hecho. Sección «Pendientes que se repiten»: «N series activas · M omisiones en total» y el renglón «No se hicieron en su último periodo» con las camas (y «2 series», «3 seguidas» cuando aplica). El servidor pone las series al día (`fn_series_al_dia`) antes de leer. | `0602` §3, `dominio/reporte-del-piso.ts`, `servidor/reporte-del-piso-impreso.ts` |
| 3. Reporte del piso | Hecho. «Esperan traslado» → **«Esperan envío a otra unidad»**, cuenta pacientes con pendiente abierto de envío a tercer nivel u otra unidad. **Altas voluntarias** como quinta columna de Movimiento («Voluntarias de ayer»), aparte de «Altas de ayer» (la base ya no las suma ahí). **Estancia promedio** en la nota de «Estancia prolongada»: «promedio: 12.5 días (52 internados)» (de los internados hoy, días del censo). «Hoy» era ya el día de guardia 07–07; ahora el membrete lo dice: de madrugada, «Guardia del sábado 5 de diciembre de 2026 · corte: 6 dic 2026 a las 03:10 h». Mismo diseño (opción C, verde sobrio, carta vertical, sin nombres). | `0602` §3, `dominio/reporte-del-piso.ts`, `pdf/plantillas/reporte-del-piso.tsx` |
| 4. Marca «visto» | Hecho. Columna `pendiente_asignaciones.vista_en` (una vez; no se cambia ni se borra; nadie la escribe directo). La pone `app.fn_asignados_vistos(uuid[])` (solo las asignaciones vigentes del propio residente, en el servicio de la sesión, ≤ 200) cuando el residente tiene el aviso a la vista: el banner de lo nuevo o la franja abierta (sus renglones visibles), con la pestaña visible, en un solo paquete por segundo. Quien asignó lee discreto «Solicitado por Dra. Cámara · para R2 Tun · visto 14:32» (hora de la unidad); el residente sigue leyendo «Para ti», los demás no ven «visto» y el papel tampoco. En vivo: el cambio dispara la señal del servicio (0590), así que el pase de quien asignó se refresca solo; la ficha, al recargar. | `0602` §4, `dominio/asignados.ts`, `dominio/censo/solicitud.ts`, `_piso/Asignados.tsx`, `_piso/acciones-asignados.ts`, `datos/asignados.ts`, `datos/censo/lectura.ts` |

## Decisiones tomadas sin preguntar (a confirmar)

- «Esperan envío a otra unidad» cuenta **solo pendientes abiertos** de envío (tercer nivel u otra
  unidad); ya no cuenta la marca registrada de envío a tercer nivel sin pendiente abierto.
- Altas voluntarias como **columna** «Voluntarias de ayer» y el promedio de estancia en la **nota** de
  la sección: con los renglones nuevos el piso lleno (30 en 30) ya no cabía al 100 % de letra. Aun así
  baja un paso: piso lleno al 95 % (antes 100 %), 52 en 30 al 90 % (igual que antes), sin abreviar.
  La prueba de la plantilla se ajustó a «≥ 95 %».
- «Devolver al censo» (`fn_restituir_estancia`, retiro por error) **no** revive series: el punto 2b
  habla del deshacer del egreso.
- «Visto» cuenta cuando la franja está **abierta** (la plegada del teléfono, solo con el título, no).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run pruebas` | ✓ 130 archivos, 1444 pruebas |
| `npm run build` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ (migraciones, frontera, secretos, aislamiento) |
| `npm run bd:todo` (Postgres 16 propio, `BD_LOCAL=gd_p1`) | ✓ (602 nueva; 593, 596 y 999 ajustadas) |
| `npm run tipos:bd:verificar` (stack propio `gd-p1`) | ✓ tras regenerar `src/tipos/bd.ts` |
| `scripts/bd-reloj.sh` 00:10, 07:05, 11:45, 16:40, 23:50 | ✓ las cinco |
| `BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh "07:05"` | ✓ |
| E2E nuevas/ajustadas: prioritarios-al-egreso, pendientes-recurrentes, aviso-de-asignados, reporte-del-piso | ✓ 9 |
| E2E de regresión: embudos-cortos, ingreso-tras-alta-voluntaria, egresos-de-hoy, prioritarios-jefe, egreso-hora, fuera-de-la-unidad, dar-de-alta, pendientes-con-ciclo, pase-de-visita | ✓ 48, 1 omitida por la propia prueba |

No se corrió la suite E2E completa (131 archivos).

## Capturas

Reporte de 3, 52 y 120 pacientes (PDF y PNG) generados con la plantilla y los datos ficticios de
prueba; fuera del repositorio (carpeta de trabajo de la sesión, `p1-capturas/`).
