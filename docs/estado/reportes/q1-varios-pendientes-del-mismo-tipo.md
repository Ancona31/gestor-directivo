# q1 · Varios pendientes del mismo tipo

Rama local `q1-varios-pendientes-del-mismo-tipo`, sale de `foundation` (431452a). No hay push ni PR.
Usa la migración 0605 y solo datos ficticios. No toca PHEDS ni ningún otro sistema del IMSS.

**Origen:** Ángel, 6 dic, sobre la regla de «uno abierto por tipo» que dejó n1 (0604): «tiene que
haber varios, se deben poder poner varios tipos. Así que no, ese más bien es un defecto.»

## Qué había

Un paciente solo podía tener un pendiente abierto de Hb posquirúrgica, Transfundir, Curación,
Material de osteosíntesis o Donadores; de los demás tipos, uno por texto. La regla estaba en
cuatro capas:

1. **Índices únicos parciales** de `public.pendientes`:
   - `pendientes_uno_abierto` (estancia, tipo).
   - `pendientes_texto_abierto` (estancia, tipo, texto) para los tipos «por texto» (0461).
2. **`app.pendiente_datos_pedido`** (0604): un segundo escrito con otro texto daba 23505 «Ya hay un
   pendiente de ese tipo abierto…».
3. **`app.crear_pendiente_manual`**: `on conflict do nothing`, que devolvía el que ya estaba abierto.
   Esa unicidad era también la protección contra el doble toque cuando no había residente asignado.
4. **En la app**, `porQueNoSePide` apagaba el tipo con «Ya hay uno abierto» (ficha, pase, censo y
   hoja del prioritario).

## Qué cambió

### SQL: `0605_varios_pendientes_del_mismo_tipo`

- **Lo escrito queda fuera de la unicidad.** Lo que se escribe en «Agregar pendiente» lleva
  `datos.escrito`. Desde ahora eso incluye también al pendiente simple. Esos pendientes ya no
  entran en los dos índices. Cada envío es su propio pendiente, con su texto, temporalidad,
  asignados, ciclo y prioridad.
- **Lo demás no cambia.** Lo que nace por reglas o de los rápidos de antes (sin `escrito`) sigue con
  uno abierto por tipo o por texto, como siempre. Esos pendientes no estorban a los escritos.
- **Clave del envío, para el doble toque.** La tabla nueva `public.pendiente_envios` guarda
  (servicio, clave) → pendiente. Su clave única incluye el servicio. Tiene RLS activo y forzado,
  lectura por `app.servicio_id()`, es inmutable, está auditada y no admite escritura directa.
  - Repetir la misma clave devuelve el mismo pendiente.
  - Una clave ya usada con otro paciente da 22023.
  - No se agregaron columnas a `pendientes` (regla 2 de la pendientera).
- **Firmas nuevas.** `app.crear_pendiente_manual` y `app.fn_crear_pendiente` reciben `p_clave`, que
  es opcional. Se cambiaron las firmas: la vieja se borra y queda una sola. `fn_pedir_pendiente`
  (médico de base) y `fn_pendiente_prioritario_crear` (jefe) ya pasan su clave.
- **Llamadas sin clave** (de antes): un escrito con el mismo tipo y texto que otro escrito abierto
  devuelve ese, como protección. Con otro texto es otro pendiente.
- **El disparador** `app.pendiente_datos_pedido` ya no rechaza un segundo pendiente del mismo tipo.
  El resto de sus validaciones no cambia.
- **Búsquedas de «el abierto de ese tipo».** Las que van tras un `on conflict` ahora buscan solo
  entre los no escritos, que son los únicos que pueden chocar. Se ajustaron sobre la definición
  vigente: si cambió, la migración falla, como en 0461.
  - `fn_deshacer_pendiente`: deshacer reabre el suyo y nunca devuelve el otro.
  - `serie_nueva_vuelta`: una serie de antes solo adopta un suelto no escrito.
  - `hilo_crear_pedidos`: la marca «nuevo».
  - `fn_detener_programar`, por «material» y «otro»: un `update … returning into` sobre varias
    filas habría fallado.
- **Antigüedad** (`pendiente_nacimiento`): un escrito solo hereda la antigüedad de uno cerrado con
  su mismo texto. Una curación nueva de la rodilla no hereda la de la curación del codo.
- **Series** (0599): una serie escrita no adopta un pendiente suelto; su vuelta nace propia.
  `pendiente_serie_vueltas_una_abierta` sigue impidiendo dos vueltas abiertas de la misma serie, y
  `pendiente_series_una_viva` sigue igual (una serie viva por paciente, tipo y texto).

### App

- **`porQueNoSePide` / `tiposDeLaLista`** ya no reciben los abiertos; solo «Se repite» apaga un
  tipo. Se quitaron `TIPOS_POR_TEXTO`, el prop `abiertos` de `TipoDelPendiente` y de la hoja del
  prioritario, y el mensaje «Ya hay un pendiente de … abierto».
- **`armarPedido`**: el pendiente simple también lleva `{ escrito: true }`. Se lee igual: su nombre
  es el texto tal cual.
- **«Agregar pendiente»** (residente, y jefe sin opciones) genera una clave al abrir el diálogo y la
  renueva tras guardar, igual que ya hacían el médico de base, el jefe con opciones, las series y
  el prioritario.
  - `crearPedidoAccion` la exige.
  - `agregarPendienteDelJefeAccion` la pasa también al crear.
  - `crearPendiente` (datos) la acepta.
- **`src/tipos/bd.ts`** se regeneró con la CLI contra el stack local. Trae las firmas nuevas y la
  tabla `pendiente_envios`.
- **Especificación** `docs/especificacion/agregar-pendiente.md` al día.

### Lo que se revisó y no necesitó cambio

Todo esto va por id de pendiente: dos del mismo tipo se muestran y se cierran por separado.

- Cierre y «Hecho».
- Marcar prioritario, tomas y asignaciones.
- «Visto».
- `ModoPendientes` y fotos de pendientes.
- Laboratorios: `lab_especial` ya admitía varios por texto, y `LabsPersonalizados` no busca por
  tipo.

El reporte del piso cuenta pacientes («¿espera envío / material?»), no pendientes.

## Decisiones tomadas (a confirmar con el jefe)

1. **El mismo texto dos veces son dos pendientes**, si se agregan en dos envíos distintos (abrir el
   diálogo dos veces). Solo el doble toque dentro del mismo diálogo se junta. Se eligió así porque
   juntarlos «en silencio» fue lo que n1 quiso evitar.
2. **Lo que nace solo sigue siendo uno por tipo.** Ejemplos: la Hb del ingreso posquirúrgico o del
   regreso de quirófano, el material del protocolo, los laboratorios por captura y los pendientes
   de «Programar cirugía». Si ya hay uno escrito a mano del mismo tipo, el automático nace aparte
   en lugar de «adoptar» el escrito. Antes se juntaban.
3. **La captura de una Hb posquirúrgica cierra todas las Hb posquirúrgicas abiertas** del paciente,
   igual que antes cerraba «la» abierta (`censo_capturar_fijos`, 0593). Con dos Hb pedidas («a las
   6 h» y «a las 24 h»), una captura cierra las dos. No se cambió; si se quiere que cierre solo una,
   hay que decidir cuál.
4. **La hoja de transfusión impresa cuenta como solicitud de todos los Donadores abiertos** del
   paciente (`donadores_con_hoja`, 0566). Con dos pedidos de donadores, una hoja cubre ambos. No se
   cambió.
5. **Las series escritas ya no adoptan un pendiente suelto del mismo tipo.** Ejemplo: si hay una
   «Curación de herida» suelta abierta y se crea la serie «Curación de herida diaria», quedan dos
   abiertas, la suelta y la vuelta. Lo pidió el encargo: «que no estorbe a pendientes sueltos».

## Verificación

| Comprobación | Resultado |
| --- | --- |
| `npm ci`, `lint`, `tipos`, `formato:verificar`, `build` | ✓ |
| `pruebas` | ✓ 130 archivos, 1451 pruebas |
| `BASE_REF=origin/develop npm run verificar` | ✓ (migraciones, frontera, secretos, aislamiento) |
| `npm run bd:todo` (base aislada `gd_q1`) | ✓ 123 de 123 |
| `bd-reloj` 06:58 y 23:50 | ✓ 123 de 123 en cada hora |
| `tipos:bd` con la CLI (stack propio `gd-q1`) | regenerado; solo cambia lo de 0605 |
| E2E nueva `varios-pendientes-del-mismo-tipo` | ✓ (y 3 de 3 con `--repeat-each 3`) |
| E2E de «Agregar pendiente» y pendientes (13 archivos) | ✓ 55; 10 omitidas (solo capturas) |

**Pruebas SQL:**

- La nueva `supabase/tests/605_varios_pendientes_del_mismo_tipo.sql` siembra dos unidades y cubre:
  - Dos abiertos de cada uno de los 10 tipos.
  - Mismo envío (misma clave) → mismo pendiente, incluso para el médico de base y el prioritario
    del jefe.
  - Otro envío con el mismo texto → otro pendiente.
  - Clave usada con otro paciente → rechazo.
  - Lo de reglas sigue siendo único y no estorba a lo escrito.
  - Cerrar uno y deshacerlo no toca al otro.
  - Antigüedad por texto.
  - La serie no adopta sueltos ni duplica su vuelta tras ponerse al día dos veces.
  - La vecina no ve pendientes ni envíos de A; su misma clave crea el suyo; no puede escribir
    directo.
  - Sin hora fija.
- `604` se ajustó: el segundo del mismo tipo ya no se rechaza, y la serie ya no adopta el suelto.
- `352` y `999` usan las firmas nuevas.

**E2E:** stack propio `gd-q1`, puertos 55620–55622 y app en 3161.

- La nueva prueba agrega dos curaciones al mismo paciente: la segunda con doble clic en «Agregar»,
  y quedan exactamente dos. Comprueba que las dos se ven en la ficha y que al resolver una la otra
  sigue abierta.
- `pendientes-con-categoria`, prueba de la Hb: antes afirmaba que la segunda Hb se apagaba con «Ya
  hay uno abierto». Ahora agrega una segunda Hb y comprueba que hay dos abiertas.
- Corrieron además, y pasan: censo-mis-pacientes, dar-de-alta, dialogos-del-piso,
  diferir-alta-donadores-protocolo, historial-pendientes, iniciar-protocolo, pendientes-con-ciclo,
  pendientes-recurrentes, prioritarios-al-egreso, prioritarios-jefe y ver-y-asignar.
- Una primera corrida dio 5 fallas. La causa: la app se compiló antes de que existiera el
  `.env.local` del stack, y la consola decía «Faltan NEXT_PUBLIC_SUPABASE_URL…». Al recompilar con
  él, todas pasaron.

## Lo que no se verificó

- La E2E completa (todas las especificaciones). Solo corrieron las que tocan pendientes.
- Capturas de pantalla: el diálogo solo pierde la marca «Ya hay uno abierto», y la vista no cambia.
- El despliegue a staging. Al aplicar 0605, PostgREST necesita recargar su esquema por las firmas
  nuevas de `fn_crear_pendiente`; la app y la migración deben salir juntas.
