# Pase de visita en vivo y candado contra el doble trabajo

Ángel lo pidió el 4 de diciembre de 2026, después de probar el pase de visita con otras personas y
otros aparatos. Este documento guarda lo que pidió y lo que se construyó con ello (rama
`u4-tiempo-real-pase`, migraciones 0590 y 0591). Las etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: una decisión del escritor al construirlo.
- **[No se habló]**: queda abierto.

## Lo que dijo

[Ángel] «Estuve usando el pase de visita con otros dispositivos y con otras personas. Mientras el
jefe marca pendientes, a los demás no les aparece, y el pase de visita es muy dinámico. Tendría que
actualizarse solo en todos los dispositivos que estén viendo esa pantalla. Si el jefe marca 3
pendientes, quita 3, agrega 2, los demás se quedan con los pendientes viejos. Inclusive pueden
seleccionar “yo voy por ese pendiente” cuando el jefe ya lo cerró. Es de las partes sensibles del
flujo de todo el piso: donde se valoran todos los pendientes en la mañana y se dan las mayores
decisiones del día.»

[Ángel] Sobre dos personas haciendo lo mismo: «con un piso de 50 pacientes va a ser un desmadre».

## Decisión de alcance

- [Ángel] **Etapa 1**: solo el pase de visita (`/hoy/pase`), en teléfono y computadora.
- [Ángel] **Etapa 2**: llevarlo a modo pendientes (y a Pendientes de hoy). No se conecta todavía:
  queda listo el gancho reutilizable para hacerlo.

## Puntos

**Que se actualice solo**
- [Ángel] Lo que otra persona del servicio cambia aparece solo en todos los aparatos que tienen el
  pase abierto.
- [Aceptada] En 1–2 segundos.
- [Aceptada] Sin mover a nadie: no cambia de paciente, no pierde el desplazamiento de la tarjeta, no
  cierra hojas ni embudos abiertos, no borra lo que se está escribiendo y no reacomoda el carril bajo
  el dedo. Respeta la lista congelada de «Faltan de ver» y el arreglo del carril de t5.
- [Aceptada] El canal en vivo es solo una SEÑAL («algo cambió en tu servicio»): los datos llegan por
  el camino de siempre, con los permisos de siempre.
- [Aceptada] Ráfagas juntas (300–500 ms), reconexión sola y, si el canal no está, un sondeo de
  respaldo.
- [Aceptada] Un aviso discreto «Sin conexión en vivo» cuando el canal no está.
- [Aceptada] El renglón que cambió otra persona se resalta un instante (respetando movimiento
  reducido).
- [Claude] El canal es privado por servicio y lo autoriza la base con la sesión de quien mira: otra
  unidad no puede oírlo aunque adivine el nombre. Por él viaja el id del internamiento y el id de
  quien lo cambió; nada del paciente.

**Que no se haga dos veces**
- [Ángel] Que nadie pueda decir «yo voy por ese pendiente» (tomarlo, completarlo, cerrarlo,
  avanzarlo) cuando otro ya lo cerró.
- [Aceptada] Vale en todos los caminos, no solo en el pase: cerrar, tomar, completar y avanzar.
- [Aceptada] Si dos cierran a la vez, uno gana y el otro recibe un rechazo que dice quién y cuándo:
  «Ya lo cerró Dr. X · hace 2 min», «Ya lo tomó R2 Y».
- [Aceptada] El doble toque de la misma persona sigue siendo idempotente (no es un rechazo).
- [Aceptada] La pantalla lo dice como aviso amable (no como error rojo), pone el renglón al día y no
  deja a nadie atorado; en modo pendientes pasa al siguiente.
- [Claude] La misma persona en otro aparato cuenta como «la misma persona»: recibe lo que ya estaba.

**Lo que no**
- [Aceptada] Nada de submit automático, scraping ni integración con PHEDS u otro sistema del IMSS.
- [No se habló] Quién está viendo el mismo paciente a la vez (presencia) y avisar «R2 Tun está
  cerrando esto»: no se pidió y no se construyó.

## Etapa 3: en vivo en toda la app (6 dic, rama `l1-en-vivo-en-toda-la-app`, migración 0690)

Ángel probó el pase con dos aparatos reales y funcionó. Su decisión, 6 de diciembre:

[Ángel] «La función de en tiempo real… la íbamos a aplicar para toda la app».

Con eso se juntan la etapa 2 (modo pendientes y Pendientes de hoy) y el resto del piso.

**Qué pantallas**
- [Aceptada] Se ponen al día solas: censo (tabla y lista; las vistas Tarjetas y Tablero se
  quitaron el 1 dic), la ficha completa (pendientes, completados, labs, valoraciones, estudios y
  fotos, estado, cama, registro), modo pendientes, Pendientes de hoy, Pendientes más antiguos,
  Resumen de piso y el tablero del jefe. El pase de visita sigue como estaba.
- [Claude] No se conectan, a propósito: la entrega de guardia (es un recorrido paso a paso por
  paciente; que se reacomode a medio recorrido estorba), los embudos (`/censo/<paciente>/…`, son
  formularios), la vista previa del reporte del piso y la del impreso (son el papel tal como se va
  a imprimir), «Entregas anteriores» y «Más» (no enseñan nada del censo de hoy).

**Que no estorbe**
- [Aceptada] Si la persona está escribiendo, tiene una hoja o un diálogo abierto, o un envío o una
  captura en curso, la pantalla no se mueve: se pone al día al terminar. Es la definición única de
  `src/lib/navegacion/momento-seguro.ts` (la misma de la recarga sola de la app).
- [Claude] Dos matices para el en vivo: la ficha en el inspector del escritorio no cuenta como
  diálogo (es la pantalla misma), y el texto cuenta mientras se escribe (el campo tiene el foco o se
  tecleó hace menos de 3 s). Un dato fresco no borra lo escrito (nada se desmonta), así que un
  borrador olvidado en un campo no congela la pantalla para siempre.
- [Claude] El pase de visita sigue «directo», como lo aprobó Ángel en la etapa 1: con la hoja
  abierta se ve el renglón irse detrás.
- [Aceptada] No se pierde lo escrito, el desplazamiento, las secciones abiertas ni el foco.

**Que sea barato**
- [Aceptada] Una sola suscripción por pantalla (en el marco), no una por pieza. Ráfagas juntas
  (400 ms, tope 1.5 s). Con la pestaña oculta se pausa y se pone al día al volver.
- [Aceptada] Si el aviso trae al paciente, las lecturas aparte de la ficha (historial, fotos,
  estudios, labs, registro) se repiten solo en la ficha de ESE paciente; la de otro no se recarga.
- [Claude] Modo pendientes conserva su latido de 8 s (dice desde dónde trabaja cada quien y trae
  la versión del modo, que incluye cosas que no son del censo); el canal lo adelanta.

**Lo que avisa (0690)**
- [Claude] Se sumaron los disparadores que faltaban con el mismo patrón de 0590 (solo ids, por
  servicio): resultados de pendientes y lo agregado al laboratorio especial, estudios y fotos
  (adjuntos), baterías de laboratorio, estado del paciente, salidas de la unidad y del operado,
  cambios de servicio, egreso deshecho, cirugías y su preparación, «Programar», excepciones del
  protocolo, formatos emitidos, «Vigilar» de la entrega, envíos, aplazamientos y cambios de
  series, el hilo de valoraciones, pacientes (por su internamiento), camas, configuración del
  servicio (umbrales y cuota), entregas de guardia y sus acuses, entregas pedidas, guardias y «No
  se pudo» de prioritarios. El material solicitado ya avisaba (es una solicitud). La huella del
  sondeo de respaldo creció con todas.
- [Claude] No avisan: el latido de modo pendientes (cada 8 s por persona, sería ruido) y lo que es
  de una sola persona (vistos, vistas del censo, apariencia).

## Al quedar suscrito (9 dic, rama `q2-en-vivo-al-suscribir`, migración 0701)

**El hueco.** Lo que cambiaba entre que el servidor pintaba la pantalla y el momento en que el
canal quedaba suscrito (SUBSCRIBED) no llegaba nunca: el aviso salía antes de que la pantalla
escuchara, y el sondeo de respaldo comparaba contra la primera huella que él mismo leía (ya con el
cambio), así que tampoco lo veía. Además la huella (`app.en_vivo_version()`, 0590/0690/0700) se
armaba con máximos de `actualizado_en` y de `xmin`: un cambio que no tocaba `actualizado_en`, uno
con sello más viejo, el de una fila que no era la más reciente, o el de un archivo que quedaba
listo, no la movía.

**Decisión**
- [Claude] Cada pantalla sabe con qué huella se pintó: el servidor la lee antes que cualquier dato
  de la petición (`capturaDeLaPeticion` en `_piso/datos.ts`; el tablero en `leerTablero`) y la pasa
  al `ProveedorEnVivo`. Leída antes, cualquier cambio que la pantalla no alcanzó a enseñar mueve la
  huella después; lo peor que pasa es una lectura de más, nunca una de menos.
- [Claude] Un solo lugar decide: `src/lib/en-vivo/al-dia.ts` (`crearPuestaAlDia`). Al quedar
  suscrito, al reconectar, al volver de una pestaña oculta y en el sondeo de respaldo hace lo mismo:
  lee la huella y la compara con la de la pantalla (o la última vista). Si cambió, se pone al día
  UNA vez por el camino normal (`router.refresh` con las mismas reglas de «que no estorbe»); si es
  igual, no pide nada. Censo, ficha, pase, modo pendientes, Pendientes de hoy, Resumen y tablero
  pasan todos por ahí (`useEnVivo`).
- [Claude] Sin carrera nueva: mientras compara o mientras hay una recarga en vuelo, un aviso que
  llega se junta con lo que esté por hacerse (una sola lectura, con «todos» si la huella cambió, o
  solo su paciente si no); una comparación pedida a media recarga se hace al aterrizar ésta.
- [Claude] La huella nueva (0701) cuenta las filas y suma `hashtext(xmin)` de cada tabla que avisa,
  incluidos `archivos` (0700) y cuántos están listos. El orden en que se confirman las transacciones
  ya no importa. Alcance: los renglones de los internamientos vivos o de hoy (y los pendientes
  abiertos), y lo que no es de un paciente, todo lo del servicio. Una prueba SQL falla si una tabla
  con disparador `en_vivo` no está en la huella.
- [Claude] El canal sigue llevando solo ids. La huella es un md5; no dice nada de pacientes.
- [Claude] La espera de la suscripción que tenía `e2e/dar-de-alta.spec.ts` se quitó: ya no hace
  falta, la comparación al suscribir cubre el hueco.
