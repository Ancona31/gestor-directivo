## Qué cambia

La base ya no guarda sobre lo que nadie vio en egreso, otro servicio, actualizar y valoración. Entre la última lectura de la pantalla y el guardado quedaban de 22 a 43 ms (más con mala red) en que otra persona podía cambiar algo.

- **La pantalla manda lo que enseñaba** (cama, estado, pendientes, la actualización de hoy, la respuesta de la valoración) y la base lo compara con el paciente ya apartado. Si otra persona cambió algo, no guarda nada y contesta qué hay, quién y cuándo.
- **Se ve el mismo aviso de siempre** («Algo del paciente cambió mientras elegías. No se guardó nada: revísalo y vuelve a tocar.»), con lo de ahora arriba y lo escrito en su lugar.
- **«Ya no aplican» y «Ya se resolvieron»** no se llevan un pendiente que no se vio; tampoco se cierra solo un prioritario nuevo en una defunción. De uno en uno, la base sigue diciendo cuál falta.
- **Lo que cambió la misma persona no se le pregunta**, y que otra persona ya haya cerrado un pendiente no estorba.
- **Repetir con la misma clave** lo que ya quedó se contesta antes de comparar.
- **Decisiones de una valoración:** con dos estudios que no se pudieron, lo contestado para uno ya no queda en el otro. La base recibe cuál decisión se vio y no guarda si ya se decidió, se deshizo o la que sigue es otra (aquí también cuenta lo de uno mismo). Enviada dos veces a la vez, decide una sola; antes podía decidir también la siguiente. Sustituye a la revisión que el 364 hacía antes de mandar.
- **Una pestaña vieja** no manda lo visto y guarda como hasta ahora.

Migración `1446_piso_guardar_lo_visto.sql` (la 1445 ya la usa otra rama). Agrega `p_visto`, opcional, a nueve funciones, y `p_decision_vista`, opcional, a dos; quita la firma anterior y conserva los permisos:

| Pantalla | Función |
| -------- | ------- |
| Egreso | `fn_egresar_censo`, `fn_egresar_cambio_servicio` |
| Otro servicio | `fn_pasa_a_otro_servicio` (la que usa la pantalla), `fn_a_cargo_otro_servicio`, `fn_manejo_conjunto` |
| Actualizar | `fn_actualizacion_diaria`, `fn_ya_en_condiciones` |
| Valoración | `fn_valoracion_no_apta`, `fn_agregar_pedido` |
| Decisiones | `fn_decidir_no_se_pudo`, `fn_decidir_no_candidato` |

Cada función parte de su versión vigente: si el texto donde entra la comparación cambió, la migración se detiene.

También: `concurrencia_clinico.sh`, caso e), acepta «Ya pasó el corte de las 07:00» solo si la ráfaga cruzó el corte según la base, y la lista de errores que imprime usa el mismo filtro.

## Lo que queda

- **Salida del operado** (`fn_salida_operado`): sigue sin comparar el estado. La llaman tres funciones de Quirófano; no se tocó.
- Falta probarlo en el navegador.
- «Todavía no está en condiciones» (`fn_todavia_no_en_condiciones`) tampoco compara.

## Cómo se probó

- `1446_guardar_lo_visto.sql`: dos hospitales y otro servicio; cada función contra cada dato que otra persona puede cambiar, claves repetidas, dos estudios en la misma valoración, permisos y firmas únicas.
- `1446_guardar_lo_visto.sh`: dos conexiones de verdad, una prueba por función. «A y B deciden el mismo primero»: vale la primera y el segundo estudio sigue sin decidir. Con las comparaciones anuladas a propósito, falla.
- `concurrencia_clinico.sh`: sin cruzar el corte, el rechazo cuenta como raro; cruzándolo, no.
- Con develop al día (#364 y #366): `npm run bd:todo` 379 de 379, unitarias 5006 de 5006, tipos iguales al generador, lint y `verificar`.
- Se pusieron al día las firmas en 215, 340, 460, 467, 556, 670 y 999. En la 1487 los números por grupo se mueven porque cambian las firmas: comparada función por función, ninguna sube y dos bajan (`fn_a_cargo_otro_servicio` y `fn_manejo_conjunto`, a cero).

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Cualquiera de estos embudos, si nadie cambió nada | igual | igual |
| Si otra persona cambió algo en el instante de guardar | se guardaba encima | uno más: volver a tocar |

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
