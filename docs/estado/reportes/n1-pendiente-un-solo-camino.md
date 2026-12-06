# n1 · Agregar pendiente: un solo camino

Rama local `n1-pendiente-un-solo-camino`, sale de `origin/foundation` (0f01ac2). No hay push ni PR.
Usa la migración 0604 y solo datos ficticios. No toca PHEDS ni ningún otro sistema del IMSS.

**Referencias:**
- Origen: `docs/especificacion/origen/agregar-pendiente-ordenado.md` («Segunda vuelta», 6 dic).
- Especificación final: `docs/especificacion/agregar-pendiente.md`.

## Qué se hizo

1. **Se quitaron los rápidos.** «Agregar pendiente» tiene un solo camino: se escribe, se elige
   «Tipo», se completan las opciones y se toca «Agregar». Es igual para jefe, médico de base y
   residente, en la ficha, el pase y el censo, y en la hoja «Agregar pendiente prioritario».
   - Se fueron `PENDIENTES_RAPIDOS`, `ETIQUETA_RAPIDO`, `rapidosDisponibles`,
     `hbManualDisponible`, `crearPendienteAccion`, `crearPendienteLibreAccion` y las vistas de
     segundo paso.
2. **El texto es obligatorio** en la app (`armarPedido`) y en la base (0604), y es el nombre que
   todos leen. La regla de presentación está en la especificación.
3. **Renglón «Tipo»** (`TipoDelPendiente`, `PedidoConPreguntas.tsx`):
   - Aparece con la primera letra y con la lista ya abierta. Trae los 10 tipos con icono y ayuda,
     y «Pendiente simple» viene elegido.
   - Al elegir, la lista se cierra; se puede reabrir.
   - Los subpasos de interconsulta (dentro o fuera, servicio) y de donadores (tipo de sangre,
     paquetes) van como renglones del mismo grupo.
   - Los tipos que no caben se ven apagados con su porqué (`porQueNoSePide`): «Ya hay uno abierto»,
     «No se repite» o «No pide foto en cada vuelta».
4. **Cada tipo conserva su comportamiento.** Ciclo de dos tiempos, formatos, captura de la Hb
   (0593), `serie.admite`, idempotencia, avisos y «¿Se difiere el alta?» siguen igual. Los
   pendientes de antes sin texto siguen con su nombre de siempre, y los que nacen por reglas no
   cambian.
5. **Iconos** (`iconoDePendiente`): Transfundir con la gota y Donadores con personas.
6. **Hemoderivados de Donadores**: «Transfusiones previas» arranca en «No».
7. **Tipo de hospital**: se guarda al tocar. Dice «Guardando…» mientras guarda y deja el error bajo
   las opciones si falla. No hay botón «Guardar» a la vista.
8. **Anillo de foco del renglón con campo**: ahora es una sombra interior que respeta las esquinas
   del grupo (`claseRenglonCampo`). Antes era un `outline` que el `overflow` del grupo recortaba.

## Regla del texto

El nombre es el texto tal cual. Si empieza con un conector (de, para, cada, …) o con un número, se
antepone el nombre del tipo. El pendiente simple siempre va tal cual.

- Curación, «De herida quirúrgica cada 24 h» → «Curación de herida quirúrgica cada 24 h».
- Transfundir, «2 paquetes globulares antes de cirugía» → «Transfundir 2 paquetes globulares antes
  de cirugía».
- Laboratorio, «Solicitar PCR de tuberculosis» → «Solicitar PCR de tuberculosis».

## SQL: 0604_pendiente_con_texto_y_tipo

`create or replace` de `app.pendiente_datos_pedido()`, el disparador de 0565, sin tablas nuevas ni
`grant`:

- `datos.escrito` vale para los 10 tipos de la lista; con otro tipo la base responde «Ese tipo de
  pendiente no existe».
- Un escrito exige descripción no vacía. Los donadores escritos exigen paquetes.
- En los tipos de uno abierto por paciente (hb_posquirurgica, transfundir, curacion,
  material_osteosintesis, donadores), un escrito manual con otro texto cuando ya hay uno abierto
  da 23505 «Ya hay un pendiente de ese tipo abierto: «…». Complétalo o elige otro tipo.». El mismo
  toque repetido sigue devolviendo el mismo pendiente. Las series siguen adoptando el abierto.

La prueba `supabase/tests/604_pendiente_con_texto_y_tipo.sql` siembra dos unidades. Cubre los 10
tipos; los rechazos de texto en blanco, tipo inválido, donadores sin paquetes y duplicado; la
idempotencia; los pendientes de antes; el médico de base y las series. La unidad vecina no ve ni
toca nada. En 565 se ajustó una aserción (curación escrita ahora es válida).

## Decisiones (a confirmar con el dueño)

- **Laboratorio → `lab_especial`.** Tiene solicitud impresa con el texto, admite varios y se
  recaba. `actualizar_labs` (que se cierra con la captura de laboratorios) ya no se crea a mano;
  sigue naciendo por reglas.
- **Estudio de imagen → `rx_control`**, como antes.
- **Tipo de hospital**: con teclado, Intro guarda la opción marcada mediante un botón invisible.

## E2E

Las pruebas que usaban `data-rapido` (o el nombre del rápido) ahora pasan por un helper
compartido, `e2e/apoyo/agregar-pendiente.ts` (`agregarPendiente`). Son pendientes-con-categoria,
ver-y-asignar, iniciar-protocolo, pendientes-con-ciclo, dar-de-alta,
diferir-alta-donadores-protocolo, censo-mis-pacientes y pendientes-recurrentes. Además:

- dialogos-del-piso comprueba que la hoja del prioritario use «Tipo».
- capturas-z1-agregar-pendiente toma los estados de n1.

Ninguna prueba depende de la hora.

## Verificación

| Comprobación | Resultado |
| --- | --- |
| `npm ci`, `lint`, `tipos`, `formato:verificar`, `build` | ✓ |
| `pruebas` | ✓ 130 archivos, 1435 pruebas |
| `BASE_REF=origin/develop npm run verificar` | ✓ (migraciones, frontera, secretos, aislamiento) |
| `npm run bd:todo` (base aislada `gd_n1`) | ✓ 120 de 120 |
| `bd-reloj` 07:05, 11:45, 16:40 y 23:50 | ✓ 120 de 120 en cada hora |
| `BD_RELOJ_ACCION=vaciar bd-reloj "07:05"` | ✓ |
| E2E completa (stack propio `gd-n1`) | 475 ✓, 136 omitidas, 3 ✗ |

De las 3 fallas de la E2E completa:

- Dos eran pruebas que tocaban el rápido «Curación» por su nombre (censo-mis-pacientes y
  pendientes-recurrentes). Se pasaron al helper y ya pasan, 8 de 8.
- La tercera, diferir-alta-donadores-protocolo:210, falló solo con la suite completa cargada. Pasa
  sola y pasó en la corrida de las afectadas.

Las fallas ya conocidas que lista el pedido no aparecieron en esta corrida.

## Capturas

Hay 96 capturas: Chromium y WebKit; jefe, médico de base y residente; iPad y 375 px; claro y
oscuro. Cada combinación tiene cuatro estados:

1. Vacío.
2. Primera letra con «Tipo» abierto.
3. Interconsulta con su subpaso.
4. Curación con «Se repite» encendido.

Se generan con `CAPTURAS_Z1=1 CAPTURAS_Z1_DIR=<dir>` y quedan fuera del repo.
