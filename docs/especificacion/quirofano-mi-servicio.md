# Especificación · «Mi servicio» por bloques (dic-2026)

**Estado: construido; maqueta aprobada por Ángel (v2, 20-dic).** Reemplaza el tablero por horas de
`quirofano-servicio.md` (lo demás de ese documento sigue: colas, consulta externa, catálogos) y §9 de
`quirofano-colegiada-mesa.md`. El cálculo de bloques es el de la mesa (§3 de ese documento).

## 1. Qué se ve

- **Solo las salas propias del servicio.** Sala propia = sus chips «Servicios que pueden usarla» tienen
  a UN solo servicio; con «Todos» o varios es de la colegiada. Se cambia en Configuración › Quirófano ›
  Salas y horario (el engrane de «Mi servicio» lleva ahí; el de la mesa lleva a Colegiada) y se refleja
  al instante en los dos tableros. Lo del servicio en salas de la colegiada va en la franja «En la
  colegiada», en lectura.
- Escritorio (≥ 1000 px): Semana, Día y Mes; «Por programar» en una tira con cajón (fija si cabe).
  Plegable y tableta (700–999): Semana en rejilla, con días enteros, y la cola como hoja. Teléfono: §7.
  Una sola lectura de datos por visita.

- A quien modera la colegiada le sale arriba la franja «Liberar la de mañana»
  (`quirofano-colegiada-mesa.md` §11).

## 2. Programar

- Tocar un «+» y elegir, tomar una de la cola y tocar un «+», o **arrastrar** (ratón, o el dedo con
  pulsación larga de 350 ms). Mover, reordenar y «Turno completo», igual. **Deshacer** hasta 10 pasos.
- **Se ve al soltarla**, marcada «Guardando»: mientras la base no confirma no se imprime, no cuenta como
  programada ni se puede volver a mover. Si no queda, regresa a su lugar con el motivo, y ese aviso no se
  quita solo. Se pueden soltar varias seguidas; se guardan de una en una.
- La semana anterior y la siguiente se leen por adelantado, solo en la memoria de la pantalla abierta: al
  pasar se ven en el acto con «Actualizando…» (sin poder tocarlas) mientras se vuelven a leer.
- **Orden de la cola:** Piso, sugerido: cadera con reloj, mayor estancia, niños y mayores; los detenidos al
  final. «Acomodar» (o arrastrar, con la cola fija) la ordena a mano y se guarda para el servicio («A mano»);
  «Volver al sugerido» lo quita. Suspendidas: fecha, causa y qué falta; no las que quitó un egreso (1424).
- **Cambió después de publicar:** lápiz en la cirugía (con su burbuja), además del aviso del Día.
- Es directo: sin junta ni autorización, también con la junta abierta. No se pasa del fin aprovechable.
- El código se pide en el mismo paso. Festivo, «sin protocolo completo» y laboratorios alterados piden
  confirmar. Lo que falte de VPO, VPA o laboratorios de la mesa **avisa y no bloquea** en sala propia.
- La **ficha** dice y cambia: tiempo de sala, turno completo, código («Poner código»), cirujano, sangre,
  notas y material (pedir, cambiar, confirmar); muestra «Subida a la cola» y «Programada … por …»; y
  lleva a mover, volver a la cola, imprimir su hoja y el cierre (cualquiera del servicio).
- **Los detalles desde la cola** (Ángel, 29-dic; 1496): un botón «i» en cada renglón de «Por programar», también en las
  detenidas y suspendidas. Abre edad, afiliación, diagnóstico, cirugía con su tiempo y el protocolo punto por punto: hasta cuándo
  vale, cuándo venció o por qué falta, con las mismas reglas que deciden si está completo. En computadora flota junto a la cola; en
  celular es una hoja. Tocar el renglón sigue tomándola para programar. «Donadores» cuenta como falta solo si se pidió sangre y no
  hay ninguno; si en Piso ya dijeron que están, no falta. Junto dice lo que cuenta Piso: «en Piso, 1 de 2» (1515).
- **Corregir el procedimiento de una ya programada** (Ángel, 29-dic; 1498): «Cambiar», junto al procedimiento, abre el buscador
  de siempre con el código de ahora ya buscado; el complemento se conserva y también se puede corregir solo. Lo ven quien la
  programó, el jefe y su suplente, hasta que se cierra la cirugía. Debajo queda «Antes: … Lo cambió …», con día y hora; la base
  guarda cada cambio y no se borra. Si ya se había pedido material o impreso su hoja, avisa para que se revisen. Si otra persona lo
  cambió mientras tanto, dice cuál hay y se elige.
- El material: tarjeta en la ficha, estado en cada bloque y renglón, y «Falta material usado» en la barra
  (`material-de-osteosintesis.md` §7 ter). «Elegir material» sale también en la cola cuando es lo que detiene; «Retirar de la cola», al tomar una
  de consulta externa.
- Médicos de base y residentes ven; programan la jefatura y su suplente.
- **Alergias** (maqueta aprobada por Ángel, dic-2026): la burbuja del Censo de Piso (18 px) en Día, Semana,
  Mes de teléfono y la franja «En la colegiada», junto a la hora; en el detalle, al final del nombre; en
  «Cirugías» de un servicio, junto a la hora (tabla) o al final del nombre (teléfono). El Mes de computadora
  solo cuenta: no lleva. Rojo «!»: tiene, y al tocarla salen todas; naranja «?»: sin preguntar, o «sin alergias» de antes sin confirmar («Por confirmar», con el día en que se contestó: su pregunta está abierta en Piso o el paciente no está internado; cuenta su internamiento abierto aunque la cirugía no esté ligada); «s/d»: sin
  internamiento, o no se pudo leer (lo dice); escudo gris: sin alergias conocidas. Un hueco solo quiere decir
  «aquí no se muestra» (las suspendidas y canceladas en renglón chico de computadora las dicen en su aviso).
  - No mueve ni tapa nada: si no cabe junto a la hora, va tras las etiquetas; si no, al hueco más cercano.
  - Tocar fuera solo la cierra; tocarla no abre la cirugía; arrastrar desde ella mueve la tarjeta y la quita.
  - Solo las del propio servicio, con sus permisos de siempre: las de otro no viajan al navegador. No salen en
    «Cirugías» de quien modera (se proyecta), en el enlace ni en papel. En la colegiada:
    `quirofano-colegiada-mesa.md` §13.
  - Se contesta en Piso; si cambia ahí, la burbuja cambia sola.

### Dos personas a la vez (1452, con el interruptor de guardados encendido)

- Se compara el lugar que se veía, no la versión: que una se recorra porque movieron otra, o que le cambien el tiempo, no estorba
  para moverla. Sin choque, los mismos toques.
- Si otra persona ya la movió, la programó, la quitó o le cambió el tiempo, una tarjeta dice qué hay, quién y cuándo: «Poner el
  mío», «Dejar el de ahora» o la X, que no guarda. Lo que el turno ya no permite se dice antes, con su mensaje de siempre.
- Al acomodar el turno solo choca el orden; la que alguien agregó se queda en su sitio.
- «Deshacer» regresa a lo que ese guardado reemplazó, en su mismo lugar. Si otra persona ya la cambió, no la pisa: dice qué hay.
- Una recién programada para hoy se deshace solo desde su aviso, aquí y en la mesa: quien la programó, si nadie la movió y en
  menos de 30 segundos (1489). Al irse el aviso ya no se ofrece. Lo demás de hoy no se desprograma: se suspende.
- Si se perdió la respuesta y se repite, contesta lo mismo; si mientras tanto otra persona la cambió, lo dice. Esto último,
  también con el interruptor apagado.

## 3. Prestar y ofrecer

- Desde un «+»: **Prestar este espacio** (exactamente el que se tocó, el 1 o el 2, en cualquier orden) o
  **el turno completo** (vacío). En teléfono, donde lo libre seguido es un solo «+», un botón por espacio:
  «Prestar espacio 1», «Prestar espacio 2». Sin párrafo que lo explique; sí se dice por qué no se puede
  (Ángel, 24-dic: «se deben de poder prestar los 2 por igual y ahorrarse ese texto»).
- Lo prestado queda libre en la mesa para cualquier servicio y reserva el tiempo de sala de fábrica (120
  min). Se recupera mientras nadie lo tome; «Deshacer» lo vuelve a prestar en el mismo espacio. Tomado se
  ve «Prestado a CG», en lectura. Prestar o recuperar recorre la hora de lo que sigue en el turno.
- **Quien toma lo prestado, sin límite de tiempo** (Ángel, 24-dic): usa todo lo que quepa en el turno, aunque
  el dueño se quede sin el otro espacio; nunca encima de una cirugía que ya esté ahí. El turno completo solo
  se toma si se prestó completo (o si la sala se ofrece).
- «Ofrecer los espacios libres» (por sala, apagado de fábrica): lo libre aparece en la mesa al iniciar
  la junta; el dueño sigue programando ahí y gana el primero.
- Con la junta abierta no se presta ni se recupera; lo prestado y ofrecido lo mueven los moderadores.

## 4. Día de quirófano

Hoja del día y hojas quirúrgicas desde el Día. Aquí no se publica (22-dic): el día queda publicado al
liberar la programación oficial (`quirofano-colegiada-mesa.md` §11). Lo que cambia después se dice ahí,
con «Reimprimir su hoja».

## 5. Lo que ya existía (conversión, 1200 y 1230)

- Cada sala «fija» de un servicio queda con ese servicio como único chip, **aunque sus chips dijeran
  «Todos»**: es su sala propia.
- Las cirugías de **otros servicios** que ya estaban en esa sala no se mueven ni cambian de hora: su
  dueño las ve «Prestado a …» y su servicio (o el moderador) las sigue cambiando en la mesa. Si se
  liberan, ese lugar regresa al dueño de la sala.
- Lo propio apartado en la mesa en esa sala queda programado; lo que espera autorización, no se toca.
- Lo programado por horas conserva su hora (relojito) hasta que se mueva o se reordene.

## 6. Supuestos que conviene confirmar con Ángel

1. Una lista de UN servicio, aunque la sala nunca haya sido «fija», también es sala propia.
2. Pasar una sala de propia a colegiada no mueve lo programado; al revés se niega si hay cirugías
   futuras de otros servicios.
3. «Mi servicio» no mueve a salas de la colegiada: se vuelve a la cola y se aparta en la mesa.
4. Reordenar o mover cambia también la hora de las demás del turno (se recorre la cadena): Piso ve la
   hora nueva.
5. El turno de una hora se ubica con el horario en papel de entre semana (07:30 es matutino).

## 7. Teléfono (menos de 700 px)

Maqueta «Quirófano en celular», aprobada por Ángel (23-dic). Sustituye el Día por tarjetas y la Semana en
lista; y lo del 10-dic de no llevar Mes al teléfono.

- **Un calendario, el mismo para la colegiada** (`src/componentes/quirofano/telefono/`): columnas anchas
  que se deslizan por dentro, el turno con su color y su riel fijo, la cirugía tan alta como su
  duración. La página nunca se desplaza de lado; ningún texto se corta.
- **Día:** una columna por sala (se asoma la siguiente). **Semana:** un día ancho con la orilla del
  siguiente; al deslizar cambia el día elegido. **Mes:** la ocupación de cada turno (minutos usados
  entre aprovechables de las salas propias) y abajo las cirugías del día que se toca.
- Lo libre seguido es **un solo «+»** con lo que queda; lleno o sin minutos no hay «+» (`mesa/lleno.ts`).
- Lo del servicio en la colegiada va en su propia columna (Día) o franja (Semana), en lectura.
- **Arrastrar:** el dedo quieto 350 ms. Se suelta en cualquier parte del turno. Quedarse medio segundo
  sobre un día de la tira (o del Mes) lo abre; sobre las flechas, cambia de semana. Soltarla donde estaba
  no cambia nada. Siempre con «Deshacer». También se mueve por toques («Mover» en la ficha).
- **Por programar:** diagnóstico y cirugía desde el primer renglón; el orden y RT / EG en un botón; el
  asa acomoda a mano, sin otro modo, y al salir de la hoja lleva al calendario.
- **«¿A quién pones?»** (tocar «+»): primero la cola; prestar queda al pie, siempre a la vista.
- **Ficha:** la cirugía, sus acciones y el tiempo de sala; el material en su tarjeta y lo demás en «Más
  datos».
- La **campana** junta «Sin cierre», «Sin código» y «Falta material usado» (esta, también para los médicos). Las hojas del día, en el botón de imprimir.
  «Publicar» no está en el teléfono.
- **«Cirugías» (§12.1 de la colegiada):** un icono en el renglón del día, un toque, y su renglón en «⋯»;
  no agrega renglón a la cabecera. La barra de abajo no tapa espacios ni destinos: el calendario termina
  arriba de ella y, al arrastrar a su orilla, se desplaza solo hasta el final.
- **Barra de abajo del bloque:** Mi servicio, Colegiada, Solicitudes y Más; «Ajustes de quirófano» está en
  «Más». El médico de base ve Mi servicio, Solicitar, Solicitudes (las suyas) y Más; el residente, Mi
  servicio y Más. El icono de arriba a la izquierda cambia de bloque (sin jefatura: Piso y Quirófano).
- En ningún lado se muestra el nombre del catálogo: diagnóstico y cirugía son lo que se escribió.

## Programaciones anteriores (1470)

De cada día se guarda sola UNA copia de «Mi servicio», a las 23:59 de la noche anterior, en la hora de
su hospital, aunque nadie la haya liberado ni impreso. Ya no cambia ni se borra. Se llega por el menú
«⋯» › «Programaciones anteriores» › el mes › el día, y se pasa al día de junto con un toque. Se ve como
la vista Día, sin nada que tocar. La ve todo el que ve «Mi servicio» de ese servicio. No se imprime.
Lo que se guarda al liberar o imprimir sigue igual, aparte. [Ángel, 27-dic-2026]
