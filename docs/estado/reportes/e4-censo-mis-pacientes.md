# e4 · Censo: orden que enseña qué falta, «Mis pacientes» y pendientes del médico de base

Rama `e4-censo-mis-pacientes` desde `origin/foundation` (`c55e530`). Fuente:
`docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md`, puntos 17, 18 y 19; recorrido de
`docs/propuestas/mesa/02-piso.md` (flujos 2 y 12, propuesta 5 y la 18 de «Las demás»). Solo datos
ficticios.

| Commit | Qué |
|---|---|
| `a15da34` | Base: 0350 (orden de fábrica), 0351 («Mi vista» en la computadora del piso), 0352 (pendientes que pide el médico de base y su asignación); pruebas 350–352, 205, 290, 999; `bd.ts` |
| `e788f5a` | App: orden, «Mis pacientes», chips del teléfono, buscar, lo colapsado no se imprime, diálogo del médico de base y leyenda en `textoPendiente` |
| `cc68b56` | e2e, capturas y este reporte |

## Por punto

### 1. Orden de fábrica que enseña qué falta (punto 18)

- Nuevo orden de fábrica: **Cama (fija) · Nombre · Diagnóstico · Estado · Pendientes · Médico**, y
  después NSS, Agregado, Edad y género, #, Ingreso, Días, Hb, Laboratorios, VPO · VPA (siguen ahí
  para copiar). Base: `0350_orden_de_fabrica_que_ensena_que_falta.sql` reemplaza
  `app.columnas_censo_fabrica()`; app: `COLUMNAS_ORDENABLES` (`src/lib/dominio/censo/columnas.ts`) y
  el impreso de fábrica (`COLUMNAS_CENSO_FABRICA`) en el mismo orden.
- A 1280 px: Estado completo y Pendientes visible sin desplazar (≈ 190–250 px de la columna, según
  lo ancha que venga la cama). Diagnóstico bajó de 260 a 230 px para eso (sigue completo, parte
  renglón). Captura `escritorio-1280-fabrica.png`.
- **No se sobrescribe la Oficial de nadie.** Es solo el valor de fábrica: un orden que el jefe ya
  guardó vive en `banderas.censo.orden_columnas` y se conserva tal cual (`fn_ordenar_columnas_censo`
  nunca guarda uno igual al de fábrica, así que todo lo guardado es decisión del jefe). Prueba 350.
- **Staging/demo:** la siembra de la demo no guarda orden, así que la demo muestra el nuevo de
  fábrica en cuanto se aplique 0350. Si el jefe de staging ya había movido columnas a mano, su
  orden sigue; para ver el nuevo basta «Columnas › Restablecer» en la Oficial (no lo forcé).

### 2. «Mis pacientes» de un toque (puntos 17 y 18)

- **Médico de base:** sus pacientes como tratante (`medico_tratante.id` = la persona de la sesión).
  **Abre con «Mis pacientes» puesto** («Al abrir ve sus pacientes», punto 17) si tiene al menos uno;
  un toque en el botón o en «Quitar filtros» muestra a todos (no se recuerda: cada vez que abre ve
  los suyos).
- **Residente:** el modelo no tiene pacientes asignados a residentes (solo el tratante temporal del
  ingreso, que es transitorio), así que **no ve el botón**; no inventé asignaciones.
- **Jefe:** lo ve solo si es tratante de alguno.
- Escritorio: botón «Mis pacientes N» junto a las pestañas Oficial / Mi vista (en la barra recortaba
  las pestañas rápidas, como D6). Teléfono: primer chip de la fila. **Teléfono 6 → 1 toque**;
  escritorio 2 → 1.
- Activo dispara el aviso «Viendo N de M pacientes · Quitar filtros · mis pacientes» y **se respeta
  al imprimir**: el cuerpo lleva `rapidos.mios = true` y el servidor toma a la persona de la sesión
  (`captura.personalId` en `/api/censo/impreso`); ningún id viaja en el pedido. Sin persona, el
  filtro no quita a nadie.

### 3. Filtros rápidos visibles en el teléfono (punto 18)

- Fila de chips que se desliza de lado, a la vista, sin menú: **Mis pacientes** (si aplica),
  **Con pendientes**, **+7 días**, **Sin actualizar**, **Egresos** y, si se eligió un médico desde
  «⋯», su chip con ✕. Un toque prende, otro apaga. Sustituye al control segmentado en el teléfono;
  el filtro por columna de «Mi vista» sigue en su botón «Filtros».
- **Buscar:** mientras el buscador tiene el foco se esconden las tarjetas de cifras y los chips, y
  con texto también las cifras; si la lista es larga, la búsqueda sube bajo la barra. El primer
  resultado pasa de media pantalla (≈ 620 px) a ≈ 330 px: queda sobre el teclado
  (`telefono-390-buscando.png`).

### 4. Mi vista (punto 19)

- **(a) La columna colapsada NO sale en el impreso:** en «Mi vista» (`vista.colapsadas`) y también en
  la Oficial (las colapsadas de esa pantalla viajan en `presentacion.colapsadas`; con alguna, el
  impreso va por POST). `columnasDelImpreso(orden, apagadas, colapsadas)`. La cama y el nombre
  siempre salen (son el renglón del paciente en el papel); Hb/Laboratorios comparten celda: sale si
  una de las dos está abierta. Captura `impreso-diagnostico-colapsado-1.png`.
- **(b) En la computadora compartida «Mi vista» se guarda por persona:** `0351` quita la exclusión de
  la sesión compartida en la política de lectura de `vistas_de_censo` y en
  `app.persona_vista_censo`. La persona es la declarada al desbloquear con nombre y PIN (la misma que
  firma lo capturado). Sin fugas: cada quien lee solo la suya (persona y servicio de la sesión);
  «Terminar»/bloqueo borra la persona y la sesión queda sin servicio (nada se lee ni guarda); quien
  desbloquea después ve la suya, no la del anterior; la de la computadora y la del teléfono son la
  misma fila. Prueba 351 (dos unidades, dos personas en la misma computadora) y la 290 ajustada.
- Se mantienen: «Mi vista» puede mostrar columnas que el jefe apagó; en la Oficial solo el jefe
  oculta columnas.

### 5. El médico de base pide pendientes a su nombre (punto 17)

- Mismo diálogo «Agregar pendiente». Si quien lo abre es médico de base (lo dice el servidor al
  abrir): la descripción avisa «queda «Solicitado por Dra. Cámara»» y aparece **«¿Para un residente?
  (opcional)»**: «Nadie en especial» marcado y la **lista corta** de residentes de la guardia de
  ahora («R4 Chi», «R3 May»…; sin guardia configurada, los primeros seis) con «Otros residentes · N»
  para los demás activos. Un toque elige; otro agrega el rápido (o «Agregar» el escrito).
- **No es prioritario ni urgente:** pendiente común (`origen manual`, `del_jefe = false`, misma
  antigüedad `nacio_en`, mismo «Hecho»). Sin avisos, realertas ni «prioritario del jefe».
- **Leyenda** en ficha, censo (tabla, filtro «contiene» e impreso) y entrega, por el helper compartido
  `textoPendiente`: «Tele de tórax · Solicitado por Dra. Cámara». Con asignación: el residente
  asignado lee **«… · Para ti · lo pidió Dra. Cámara»**; los demás (y quien lo pidió) «… · Solicitado
  por Dra. Cámara · para R4 Chi»; el impreso, la forma neutra. Distinta de «Del jefe» (que sigue en
  la línea de abajo para lo que crea el jefe).
- **Datos (0352), compatibles con la pendientera:**
  - Leyenda: `pendientes.datos.solicitado_por = {id, nombre}`, escrita **una vez al insertar** por
    `app.fn_pedir_pendiente`. No se agrega columna ni se toca la fila después, ni `nacio_en`, ni
    `app.censo_fila_fija`. `app.fn_crear_pendiente` (misma firma) ahora quita esa llave de lo que
    mande el cliente: nadie la imita. «Deshacer» la conserva (copia `datos`).
  - Asignación: tabla aparte **`public.pendiente_asignaciones`** (`unidad_id`/`servicio_id` con
    llaves compuestas a servicios, estancias y personal; `asignada_a`, `asignada_por`, `origen`
    (hoy solo `medico_base`; la pendientera agrega los suyos), `asignada_en`, `retirada_en/por`,
    `clave_idempotencia` única por servicio; una vigente por pendiente; fila fija salvo retirarla una
    vez; RLS activo y forzado, solo lectura del servicio, sin escritura directa ni delete, auditada).
    Es «a quién se le pidió», distinta de `pendiente_tomas` («lo tomo») de la especificación.
  - `app.fn_pedir_pendiente(p_estancia, p_tipo, p_descripcion, p_para, p_clave)`: `exigir_captura`
    primero; solo médico de base activo del servicio; `p_para` debe ser residente activo del mismo
    servicio; reasignar retira la anterior con fecha; idempotente por clave.
  - `app.asignaciones_de_pendientes()`: lectura pequeña aparte (las vigentes de pendientes abiertos
    del servicio, con «para mí») que `leerCensoDelDia` hace en paralelo con el censo. **No toca
    `app.censo_filas`** (sigue en una pasada; la prueba 230 sin cambios). Si falla, el censo se ve
    igual, sin asignaciones.

## Decisiones que tomé (revisar con Ángel si alguna no le cuadra)

1. **El médico de base abre el censo con «Mis pacientes» puesto** (punto 17, «al abrir ve sus
   pacientes»); no se recuerda si lo quita. El aviso «Viendo 8 de 42 · Quitar filtros» lo hace
   evidente.
2. **El residente no tiene «Mis pacientes»**: no hay asignación de pacientes a residentes en el
   modelo; el tratante temporal del ingreso no cuenta como asignación.
3. **«Mis pacientes» junto a las pestañas en escritorio**, no en la barra (allí recortaba «+7 días»,
   «Sin act.» y «Egresos» a 1280, el defecto D6).
4. **Al imprimir con columnas colapsadas, la cama y el nombre salen siempre.**
5. **La leyenda va dentro del texto del pendiente** (no en la línea de «Nuevo · Del jefe»), para que
   el helper compartido la lleve a la entrega y al impreso sin tocar esas pantallas.
6. **En «Hoy en el piso» las listas por tipo no muestran la leyenda**: `app.hoy_en_el_piso` no
   devuelve `datos` y esa pantalla es de otro escritor; la ficha abierta desde Hoy sí la muestra
   (usa el censo). La entrega muestra «Solicitado por…» pero no la asignación (su lectura es
   `entrega_de_guardia`; no la toqué).
7. **Si el pendiente ya estaba abierto** (mismo tipo, o «Otro» con el mismo texto) no se duplica:
   queda el que había, sin leyenda propia, y solo se asigna («Para ti · lo pidió …» toma el nombre de
   quien asignó). Para cambiar de residente, el médico lo vuelve a pedir y elige a otro (la
   asignación anterior queda retirada con fecha). No hay botón «quitar asignación» (no se pidió).
8. **«Deshacer» un pendiente asignado** reabre un renglón nuevo: conserva la leyenda (`datos`), no
   la asignación (la pendientera decidirá si las tomas/asignaciones siguen al reabierto).
9. **Base de datos local:** `bd:todo` en un Postgres 16 desechable propio (`/tmp/pg-e4censo`, puerto
   58440; el usuario `postgres` no entra al scratchpad) y Supabase propio `gd-e4censo` (API 58421,
   BD 58422) en `scratchpad/e4/sb`, app de e2e en 3584.

## Verificación (árbol final)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` (`--maxWorkers=2`) | 87 archivos, 905 pruebas, todas pasan (con 3 trabajadores y la máquina a carga ~30, dos del PDF de `pdf.test.tsx` vencieron su límite de 30 s; solas y con 2 trabajadores pasan) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0350–0352 después de 0310), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=e4_censo npm run bd:todo` (Postgres 16 propio, puerto 58440) | **78 ✓, 0 ✗** (incluye 205, 230, 290, 350, 351, 352 y 999) |
| `BD_LOCAL=e4_demo npm run bd:demo:probar` (mismo Postgres) | en verde: siembra dos veces sin duplicar, 230 sobre la demo, lecturas (censo 218 ms con 42 renglones), corrida nueva y retirar |
| e2e **completa** en Chromium (`--trace off`, 2 trabajadores, Supabase propio `gd-e4censo` recién reiniciado, app en 3584) | 1.ª corrida: 255 ✓, 24 ✗, 108 omitidas. 20 de las fallas eran pruebas que daban por hecho el orden de fábrica anterior o el segmento del teléfono (`censo-contraido` hacía clic en la 5.ª celda, que ahora es el Estado y abre «Cambiar estado»; `columnas-tipo-hospital` arrastraba NSS; `egresos-de-hoy` tocaba el segmento «Egresos»): las ajusté al orden y a los chips decididos. Las otras 4 (tema, configuración 34, una de contraído) pasaron al repetirlas. **2.ª corrida completa: 274 ✓, 6 ✗, 108 omitidas**; las 6 (fechas en WebKit plegable, final del ingreso, enlaces de jefatura, dos de otro servicio) son de carga —la máquina compartida estuvo a carga 30 en 4 núcleos; «Cargando el ingreso…» al vencer 5 s— y **pasaron las 8 al repetirlas con un trabajador**. Las 108 omitidas son las de capturas (`CAPTURAS_*`), WebKit/ambientes que se piden aparte y las de CPU limitada por diseño, como en las rondas anteriores. |
| e2e nueva `e2e/censo-mis-pacientes.spec.ts` | 7 ✓: orden de fábrica y Estado/Pendientes visibles a 1280; «Mis pacientes» del médico de base (abre puesto, aviso, impreso con la persona de la sesión, un toque lo quita); el residente sin el botón; chips del teléfono y buscar esconde las cifras; la colapsada no sale en el impreso; pedir y asignar (base, ficha, «Para ti» del asignado, «para R1 Dos» del otro residente); «Mi vista» en la computadora del piso guardada a nombre de quien desbloqueó |

Pruebas nuevas o cambiadas: `supabase/tests/350_…`, `351_…`, `352_…` (nuevas, dos unidades y dos
usuarios del mismo servicio), `205_…` y `290_…` (al orden nuevo y a la computadora del piso), `999`
(lista blanca); `src/lib/dominio/censo/solicitud.test.ts` (nueva), `vista.test.ts`,
`columnas.test.ts`, `src/lib/datos/censo/impreso.test.ts` y `censo.test.ts`; e2e
`censo-mis-pacientes.spec.ts` (nueva), `capturas-censo-mis-pacientes.spec.ts` (solo con
`CAPTURAS_E4=1` y la demo), `censo-contraido`, `columnas-tipo-hospital` y `egresos-de-hoy`
(ajustadas).

No corrí `npm run tipos:bd:verificar` (usa el proyecto de Supabase por omisión del repo, como en c1):
`bd.ts` salió de `supabase gen types` 3.4.0 contra mi stack con 0001–0352 y solo agrega lo de 0352.

## Capturas

`docs/capturas/e4-censo-mis-pacientes/` (modo claro, demo ficticia; las revisé una por una):

- `escritorio-1280-fabrica.png`: orden de fábrica; Estado y Pendientes sin desplazar.
- `escritorio-1280-mis-pacientes.png`: médico de base, «Mis pacientes 8» activo con su aviso; la
  barra ya no recorta las pestañas rápidas.
- `escritorio-1280-diagnostico-colapsado.png` e `impreso-diagnostico-colapsado-1.png`: Diagnóstico
  colapsado en la Oficial y el PDF sin esa columna.
- `telefono-390-chips.png`, `telefono-390-mis-pacientes.png`, `telefono-390-buscando.png`.
- `escritorio-1280-pedir-pendiente-dialogo.png`: diálogo con la lista corta de la guardia y un
  residente elegido.
- `escritorio-1280-pendiente-solicitado.png` (ficha: «Curación · Solicitado por Dra. Cámara · para
  R4 Chi») y `telefono-390-para-ti.png` (el residente asignado: «Para ti · lo pidió Dra. Cámara»).
