## Qué cambia

La base ya no guarda sobre lo que nadie vio en egreso, otro servicio, actualizar y valoración. Entre la última lectura de la pantalla y el guardado quedaban de 22 a 43 ms (más con mala red) en que otra persona podía cambiar algo.

- **La pantalla manda lo que enseñaba** (cama, estado, pendientes, la actualización de hoy, la respuesta de la valoración) y la base lo compara con el paciente ya apartado. Si otra persona cambió algo, no guarda nada y contesta qué hay, quién y cuándo.
- **Se ve el mismo aviso de siempre** («Algo del paciente cambió mientras elegías. No se guardó nada: revísalo y vuelve a tocar.»), con lo de ahora arriba y lo escrito en su lugar.
- **«Ya no aplican» y «Ya se resolvieron»** no se llevan un pendiente que no se vio; tampoco se cierra solo un prioritario nuevo en una defunción. De uno en uno, la base sigue diciendo cuál falta.
- **Lo que cambió la misma persona no se le pregunta**, y que otra persona ya haya cerrado un pendiente no estorba.
- **Repetir con la misma clave** lo que ya quedó se contesta antes de comparar.
- **Decisiones de una valoración:** con dos estudios que no se pudieron, lo contestado para uno ya no queda en el otro. La base recibe cuál decisión se vio y no guarda si ya se decidió, se deshizo o la que sigue es otra (aquí también cuenta lo de uno mismo). Enviada dos veces a la vez, decide una sola; antes podía decidir también la siguiente. Sustituye a la revisión que el 364 hacía antes de mandar.
- **Una pestaña vieja** no manda lo visto y guarda como hasta ahora.

Migración `1459_piso_guardar_lo_visto.sql`. Agrega `p_visto`, opcional, a nueve funciones, y `p_decision_vista`, opcional, a dos; quita la firma anterior y conserva los permisos:

| Pantalla | Función |
| -------- | ------- |
| Egreso | `fn_egresar_censo`, `fn_egresar_cambio_servicio` |
| Otro servicio | `fn_pasa_a_otro_servicio` (la que usa la pantalla), `fn_a_cargo_otro_servicio`, `fn_manejo_conjunto` |
| Actualizar | `fn_actualizacion_diaria`, `fn_ya_en_condiciones` |
| Valoración | `fn_valoracion_no_apta`, `fn_agregar_pedido` |
| Decisiones | `fn_decidir_no_se_pudo`, `fn_decidir_no_candidato` |

Cada función parte de su versión vigente: si el texto donde entra la comparación cambió, la migración se detiene.

También: `concurrencia_clinico.sh`, caso e), acepta «Ya pasó el corte de las 07:00» solo si la ráfaga cruzó el corte según la base, y la lista de errores que imprime usa el mismo filtro.

## Compatible con MCP: sí

- **La regla está en la base.** Quien llame a esas funciones, sea la web u otro proceso, recibe el mismo rechazo.
- **Cada guardado es una función de `src/lib/datos/censo/`** que recibe el `cliente` y datos planos, sin Next. Lo visto se limpia ahí dentro (`operaciones.ts`, `salidas.ts`), no en la acción: `mandar-lo-visto.test.ts`.
- **La acción** solo crea el cliente, comprueba la sesión y entrega lo visto tal cual.
- **La unidad y el servicio** salen de la sesión; lo visto no los trae y los ids de otro servicio no se encuentran.
- `verificar-capas` pasa sin subir ninguna excepción.

## Lo que queda

- **Salida del operado** (`fn_salida_operado`): sigue sin comparar el estado. La llaman tres funciones de Quirófano; no se tocó.
- «Todavía no está en condiciones» (`fn_todavia_no_en_condiciones`) no compara: solo agrega pedidos, no cierra ni cambia nada de otra persona.
- **Orden de publicación:** la migración antes que la app. App vieja con base nueva: guarda como antes. App nueva con base vieja: no guarda y lo dice.

## Cómo se probó

- `1459_guardar_lo_visto.sql`: dos hospitales y otro servicio; cada función contra cada dato que otra persona puede cambiar, claves repetidas, dos estudios en la misma valoración, permisos y firmas únicas.
- `1459_guardar_lo_visto.sh`: dos conexiones de verdad, una prueba por función. «A y B deciden el mismo primero»: vale la primera y el segundo estudio sigue sin decidir. Con las comparaciones anuladas a propósito, falla.
- `concurrencia_clinico.sh`: sin cruzar el corte, el rechazo cuenta como raro; cruzándolo, no.
- Con `develop` hasta el #371 (011bf52c9): `npm run bd:todo` 394 de 394, unitarias 5178 de 5178, tipos, formato, lint sin errores, `verificar` y `build`.
- Navegador, Chromium, una sola tanda: 146 de 155. `cambio-al-guardar.spec.ts` (nueva), 9 de 9: el cambio ajeno entra después de la lectura previa y antes del guardado; se ve el aviso, lo escrito sigue, la base queda igual y con otro toque se guarda. Las 9 que fallan:
  - `borrador-retomado` :264 y :297: la mayúscula de «Motivo de la segunda», que corrige el #388.
  - `corregir-motivo` :186, :231 y :256, en 390 y 1280: esperan el aviso de antes del #364. No se pisa nada; sale «Ya cambió su estado» desde la lectura previa, que esta rama no cambia. No se han corrido en `develop` para confirmarlo; las atiende el #388.
  - `egresos-de-hoy` :297: abre WebKit, que no está instalado donde se corrió.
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
