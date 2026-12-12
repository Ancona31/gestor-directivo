# QY · «Mi servicio» con el tablero al frente

Rama `qy-mi-servicio-tablero` (sale de `origin/develop`). **Sin migraciones ni cambios de SQL.**
Maqueta aprobada: `docs/maquetas/quirofano-mi-servicio-tablero.html` (traída de `origin/quirofano`).
Entorno: Supabase propio `argus-qy` (API 56610, base 56611, `SUPABASE_WORKDIR` en el scratchpad),
`BD_LOCAL=gestor_qy`, app de las e2e en `E2E_PUERTO=3663`.

## Qué se construyó

- **El tablero llena el panel.** La pantalla ya no usa `Pantalla`. Su alto es exactamente lo que
  queda: sin la barra del jefe ni las pestañas del teléfono. Arriba hay una sola barra: título,
  ‹ ›, rango, «Hoy», Día | Semana | Mes, «Por programar N», «Urgencias N», «N sin cierre» (solo si
  hay) y ⋯. Todo lo demás es el calendario, que se desplaza por dentro con `Desplazable`. Las barras
  de desplazamiento solo se ven al desplazar, en claro y en oscuro. Para esto `Desplazable` ganó
  las opciones `llenar` y `fijaArriba`.
- **Semana.** Los siete días van en columnas y los turnos reales de la unidad en renglones, con su
  horario. Hay un renglón delgado «En sala colegiada». Los encabezados de día y la columna de turnos
  quedan fijos.
  - Columna de 168 px: ahí caben la hora y todas las etiquetas en un renglón, o bajan completas al
    segundo.
  - Con datos normales, a 1440×900 se ven los tres turnos y la colegiada sin desplazar (captura 7;
    el alto se comprueba en la prueba de esa captura).
- **Día con las horas.** Las salas van en columnas y las horas en renglones, cortados en cada hora
  en punto y en el inicio y fin de cada pieza (`disposicion-dia.ts`, con pruebas). El alto de cada
  pieza sigue a su duración; si su contenido pide más, el renglón crece, sin encimarse. La tarjeta
  muestra «08:00–09:30».
- **Mes:** como antes; fuera del teléfono.
- **«Por programar» es un cajón.** Va en una capa fija sobre el tablero; en el teléfono es una hoja
  que sube. Conserva las pestañas Piso, Externa y Suspendidas, órdenes, filtros RT/EG, «Volver al
  sugerido», Detenidos y el reacomodo a mano.
  - Se quita solo en cuanto el paciente arrastrado sale de él. Si no se suelta en ningún lado,
    vuelve.
  - Tocar al paciente y luego el turno también programa (teléfono y teclado): aparece la guía
    «Toca un turno para X», con «Detalle» y «Cancelar», y los destinos se iluminan.
  - El fantasma propio sigue igual. Mover una cirugía sigue siendo instantáneo, con «Deshacer».
- **Programar para hoy.** `evaluarSoltar` solo rechaza los días pasados («Ese día ya pasó»).
  - Las cirugías de hoy se mueven de sala o de hora, nunca a otro día (la misma regla que
    `quirofano_puede_mover`).
  - La hoja de programar ofrece hoy, y los huecos de hoy son tocables.
  - Desprogramar sigue siendo solo de mañana en adelante (regla de la base).
  - Una e2e programa desde la cola para hoy de punta a punta (arrastre → hoja → base).
- **Textos.** Ya no dice «de mañana en adelante» en ninguna parte. `mensajes-fecha.ts` traduce por
  su `hint` los mensajes de la base:
  - `hoy` en desprogramar → «Las cirugías de hoy no se desprograman: se suspenden al registrar cómo
    terminó».
  - `hoy` al mover → «Las cirugías de hoy no cambian de día: solo de sala o de hora».
  - `pasado` → «Ese día ya pasó».

  Se aplica en las acciones de programar, cierre/reprogramar y publicar.
- **Días pasados apagados** en Semana, Día y Mes: rayado y atenuados, y no aceptan soltar. **Hoy**
  va resaltado (píldora «Hoy» y columna teñida).
  - Abre en la semana de hoy, con hoy a la vista: si la columna de hoy no se ve, el tablero se
    desplaza a ella.
  - **Si hoy es domingo, abre en la semana siguiente**, porque la de hoy solo tiene hoy. «Hoy»
    regresa.
- **Teléfono.** El tablero ocupa la pantalla y abre en Día. «Por programar» y «Urgencias» flotan
  abajo, en su propia franja: así no tapan el tablero. El cajón es una hoja que sube.

## Inventario: dónde quedó cada función de la pantalla anterior

| Antes | Ahora |
|---|---|
| Título grande «Mi servicio» y subtítulo «Quirófano» | h1 en la barra; en el teléfono del jefe, junto a la píldora del bloque |
| «Mis solicitudes» / «Solicitar cirugía» (barra y bajo el título en el teléfono) | Computadora: barra lateral (ya estaban). Teléfono: menú ⋯ de la barra |
| Tarjeta «Urgencias de la guardia»: lista, burbuja de la guardia, «Solicitar urgencia», «Paquete», «Cerrar a mano», guardias anteriores sin cerrar | Botón «Urgencias N» (punto naranja si hay abiertas) → hoja con todo eso; las anteriores sin cerrar ya desplegadas. Teléfono: flotante abajo. Sin quirófano estrenado, la tarjeta sigue igual |
| «Sin cierre registrado» (jefe) | Botón rojo «N sin cierre», solo si hay → hoja con la lista y su «Cerrar» |
| Cola a la izquierda (pestañas, órdenes, filtros, «Volver al sugerido», Detenidos, reacomodar arrastrando) | Cajón «Por programar», con todo igual |
| Detalle del paciente (lugares propuestos, «Retirar de la cola») | Médico y residente: al tocar. Jefe: al tocar elige turno y «Detalle» está en la guía |
| ‹ ›, título, Día/Semana/Mes | En la barra única |
| «Ir a la semana que se programa» | «Hoy» |
| Atajos «Hoy» y «Mañana» | «Hoy» en la barra; «Ver hoy» y «Ver mañana» en el menú ⋯ |
| «Solo las salas y las cirugías de …» | Burbuja del icono (i) junto al título |
| Banda del día Q3A (Tentativa/Publicada, quién y cuándo, Publicar, hoja del día, hojas quirúrgicas, festivo, material, cambió/agregada tras publicar con «Reimprimir su hoja», quitadas, «Solo el jefe la publica») | Franja de un renglón: estado, fecha y versión (lo demás en burbuja), «N avisos» desplegable con todos los avisos y el reimprimir, «Publicar», «Hoja del día» y «Hojas quirúrgicas (N)» (en el teléfono, iconos con pista) |
| Tira de 7 días en la vista Día (cambiar de día y soltar en un día) | Cambiar de día: ‹ ›. Soltar en un día: encabezados de Semana y Mes. Se quitó del Día para no restarle alto al tablero |
| Detalle de cirugía (cerrar a mano, material confirmado, desprogramar), mover con «Deshacer», confirmar festivo, «¿A quién programas aquí?» al tocar un hueco, colegiada, en vivo | Igual |

## Cero colisiones

e2e permanente `e2e/quirofano-mi-servicio-tablero.spec.ts` con datos pesados:
- tres cirugías de consulta externa en el mismo turno, con nombres y diagnósticos largos, material
  pedido, sangre 2 O−, festivo con nombre largo, publicada y luego movida (cambió tras publicar);
- una cirugía hoy;
- cola con un paciente de Piso y uno de externa de nombre largo.

Recorre **todo** el tablero, de lado y hacia abajo, una pantalla a la vez, con el script del repo
`e2e/apoyo/colisiones.ts`. Además comprueba que la página no se desplaza de lado y que ningún botón
de la barra se sale de la ventana.

| Rol | Anchos | Temas | Cajón | Vistas | Resultado |
|---|---|---|---|---|---|
| Jefe | 1440, 1280, 1024, 820, 390, 320 | claro y oscuro | cerrado y abierto (las 3 pestañas) | Semana y Día (avisos desplegados) | 0 hallazgos; además la hoja de urgencias |
| Médico de base | igual | igual | igual | igual | 0 hallazgos |
| Residente | igual | igual | igual | igual | 0 hallazgos |

La e2e de etapa 3 (I4) también pasa con el nuevo acomodo: urgencias y «sin cierre» abiertas en su
hoja, a 1440/1280/820/390/320, claro y oscuro, con los tres roles.

**Cambio en el script de colisiones.** Una palabra tapada *en parte* por algo pegado (sticky)
dentro de una caja **ya desplazada** ahora cuenta como tapada; antes solo contaba si estaba tapada
en su centro. Es lo que pasa al desplazar un tablero con encabezados y columna fijos: lo de abajo
pasa por debajo. Con la caja sin desplazar, la regla no cambia: un encimado real sigue saliendo.

**RT/EG en la tarjeta programada:** la tarjeta lo muestra si viene (`CirugiaTablero.incapacidad`),
pero `app.tablero_servicio` no lo manda para las ya programadas. Hace falta SQL (duda 1). La
etiqueta RT de la batería sale del cajón (cola externa) y de la muestra.

## Verificación

| Comprobación | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | OK |
| `npx vitest run --maxWorkers=3` | 209 archivos, **2143 pruebas pasan** (nuevas: `disposicion-dia`, `mensajes-fecha` y casos de hoy/pasado en `ocupacion`) |
| `BASE_REF=origin/develop npm run verificar` | OK (migraciones, frontera, secretos, aislamiento) |
| `npm run build` | OK |
| `BD_LOCAL=gestor_qy npm run bd:todo` | OK (sin SQL nuevo) |
| e2e nueva `quirofano-mi-servicio-tablero` | 5 de 5 (más 2 de capturas, con `CAPTURAS_QY=1`) |
| e2e de Quirófano ajustadas (arrastre, programar, cola externa, retirar, cierre, etapa 3, publicar) | todas pasan |
| e2e completa (`npx playwright test --workers=3 --trace off`, 830 pruebas) | **621 pasan, 186 omitidas** (capturas sin su variable), **23 fallan: todas por WebKit no instalado** en el contenedor («Executable doesn't exist at /opt/pw-browsers/webkit-2359»); ninguna de Chromium falla |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 7 pasan, 2 omitidas (por diseño) |

Las capturas ajenas que regeneró la e2e completa (m1, m2 y otras) se devolvieron a como estaban
(`git checkout`). No se corrió con WebKit, porque no está instalado aquí.

## Capturas

`docs/capturas/qy-mi-servicio/`, con datos ficticios pesados y a escala 2:
1. 1440 oscuro, Semana, cajón cerrado.
2. 1440 oscuro, cajón abierto.
3. 1440 oscuro, arrastre a medio camino.
4. 1440 oscuro, Día con horas.
5. 1280 claro, Semana.
6. 390 oscuro, teléfono.
7. 1440 oscuro, Semana con datos normales.

## Decisiones

- Domingo: abre la semana siguiente.
- El teléfono abre en Día.
- Los lugares sugeridos en el detalle del paciente siguen proponiendo de mañana en adelante: hoy
  pueden ser horas que ya pasaron. Hoy se programa soltando o tocando el turno.
- En el teléfono, los botones flotantes van en su propia franja y no encima del tablero.
- El cajón vive en una capa fija (portal): no lo recorta ningún contenedor.

## Dudas para el orquestador

1. RT/EG de las cirugías ya programadas: ¿agregar `incapacidad` a `app.quirofano_cirugia_vista`
   (otra sesión, con migración)? La interfaz ya lo pinta si llega.
2. En el teléfono, la primera pintura sale en Semana y cambia a Día al hidratar (el servidor no
   sabe el ancho).
3. La pantalla «sin quirófano estrenado» se dejó como estaba (tarjeta de urgencias y botones de
   consulta externa), porque ahí no hay tablero.
