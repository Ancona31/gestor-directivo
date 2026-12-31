# Especificación · Mesa de la colegiada (19-dic-2026)

**Estado: construida (migraciones 1150–1187, piezas P0–P7 y correcciones del 19-dic).** Reemplaza, para la colegiada, a
`quirofano-colegiada.md` §3–§6 (reparto por horas, «propuesto» por horas, arrastre e intercambio en
el tablero colegiado, panel de la junta). El ciclo semanal, la configuración de juntas, las personas
de la colegiada, el enlace público y Acceso siguen como dice ese documento. Lo marcado «Descartado» en
`origen/colegiada.md` sigue sin construirse (firma en pantalla, ocultar el paciente entre servicios,
clave en el enlace público, «por autorizar» como marca aparte del paciente de piso, la rejilla que se
pinta). Maqueta aprobada: `scratchpad/maqueta-mesa-colegiada` v10 (capturas v8–v10). Lo que no venía
decidido por Ángel va marcado **(supuesto)**.

## 1. Qué es

La colegiada se reparte en **espacios** en lugar de horas: una rejilla de salas × días × turnos. Cada
turno nace con N espacios (2 de fábrica). Un jefe **aparta** un espacio con una cirugía de su cola; la
hora sale sola por su lugar. En la junta el moderador acomoda, propone y cierra; lo apartado queda
confirmado. Después del cierre, lo que cambie un jefe queda **por autorizar**.

| Término | Significado |
|---|---|
| Turno | Matutino / Vespertino / Nocturno; sábado y domingo (jornada acumulada) se rotulan Mañana / Tarde / Noche. |
| Espacio extra | El N+1 (N+2…) que aparece cuando los N están llenos y sobra **más** del umbral (180 min de fábrica). |
| Turno completo | Una cirugía ocupa todo el turno; solo con el turno vacío. |
| Tiempo de sala | Desde que entra el paciente hasta que la sala queda limpia (anestesia, cirugía, salida y aseo). |
| Estados | Apartado (aro interior) · Propuesto (contorno punteado) · Confirmado (sólido) · Por autorizar (rayado y aro ámbar) · Lugar guardado (color del servicio atenuado, candado y flecha «pidió moverse a…»). |

## 2. Quién entra por dónde (una entrada por rol)

| Rol | Entrada | Qué ve |
|---|---|---|
| Jefe o suplente con cuenta (Argus) | Quirófano › Colegiada (`/quirofano/colegiada`) | La mesa con «Mi cola», «Me piden» y su contador. |
| Moderador (jefe del anfitrión de fábrica, jefe de quirófano o de anestesiología) | Con jefatura: Quirófano › Colegiada. Sin jefatura: `/colegiada` › «Mesa de la colegiada» (`/colegiada/tablero`) | La mesa con el orden del día, presentes, por autorizar, oficial y ajustes. |
| Médico de la colegiada (nombre y PIN) | `/colegiada` › «Abrir la mesa de la colegiada» (dentro de su inicio) | La misma mesa para su servicio; «Subir cirugía» lleva a «Anotar cirugía» (`/colegiada/anotar`). |
| Servicio de apoyo (Banco de Sangre, CEyE, Almacén…) | `/colegiada` | «Mis compromisos» por fecha y «Ver la mesa» en lectura. |
| Médico de base y residente | Quirófano › Mi servicio | No entran a la mesa; ven lo de su servicio (también lo apartado) en «Mi servicio». |

**Regreso (19-dic):** quien tiene jefatura ve `/colegiada` y sus sub-pantallas dentro de la app (barra
de arriba con Inicio y los bloques, «Colegiada» marcada en la barra lateral; en el teléfono, la
píldora del bloque): `/colegiada` lleva «‹ Mesa», cada sub-pantalla «‹ Colegiada», y
`/colegiada/tablero` y `/colegiada/configuracion` lo mandan a la mesa del bloque y a Configuración ›
Quirófano › Colegiada. La gente de la colegiada y el moderador sin jefatura no tienen más app que
`/colegiada`: cada sub-pantalla lleva «‹ Colegiada» con el encabezado estándar.

Bajo 700 px la misma dirección monta la colegiada de teléfono (§2.1). En pantalla grande el calendario manda
(19-dic, fotos del dueño en laptop y plegable): Semana muestra solo días enteros, todos de la misma
medida (laptop ≈ 3, plegable ≈ 2, proyector ≈ 5) y se desplaza de lado por días; el encabezado de la
mesa va en un renglón y la bandeja (por autorizar, me piden) es un botón de la barra de arriba. El
panel de las colas va fijo (≈ 300 px) con ancho de mesa ≥ 1500 px o en la junta desde 1300 px; si
no, es una tira angosta con un chip por servicio que abre su cola en un cajón encima de la mesa (se
pliega solo al tomar una cirugía; «Cancelar» lo regresa). Bajo 1000 px de mesa (plegable abierto,
tableta) la cola es una hoja desde abajo. Quien mira puede fijarlo o plegarlo (se recuerda en su
navegador). El Equilibrio del panel va plegado en un renglón («N de M ocupados»); en el paso 2 abre
desplegado y en la vista Todos va completo. Las direcciones de prueba de cada pieza
(`/colegiada/mesa`, `/colegiada/autorizar`, `/quirofano/colegiada/junta`,
`/quirofano/colegiada/compromisos`) llevan a la mesa. «Mi acceso» (`/colegiada/mi-acceso`) y lo de
Acceso no cambian.

## 2.1 En el teléfono (maqueta de celular, aprobada por Ángel el 22-dic)

Calendario primero, con las piezas comunes del bloque Quirófano (`src/componentes/quirofano/telefono/`);
lo propio vive en `mesa/telefono/`. Reemplaza las pestañas «Lo mío · Me piden · Espacios».

- **Arriba:** el bloque con las siglas del servicio (o «‹» para quien entra con nombre y PIN), Día ·
  Semana · Mes y «Más opciones». Debajo, el momento de la junta (toca y abre la junta), las flechas de
  semana y la tira de días con los lugares libres de cada uno.
- **Calendario:** Día con las salas en columnas (la de un solo servicio, al final) y Semana con los días
  en columnas; se desliza por dentro. Cada cirugía dice siglas, hora, iniciales con edad y procedimiento
  (complemento), y su alto sale de su tiempo de sala. Los espacios libres seguidos de un turno son **un
  solo «+»** con lo que queda; un turno lleno no lleva «+». El Mes dice cuántos espacios libres tiene cada
  día (la base no da la ocupación por turno) y, al tocar un día, sus cirugías.
- **Abajo:** «Deshacer», «Mi cola» (moderador: «Colas», por servicio) y «Me piden» (moderador:
  «Autorizar»). «Me piden» incluye lo que el moderador le propone y los avisos de la mesa.
- **Poner y mover:** tocar un «+» («¿A quién pones?»), tomar una de la cola (con su tiempo de sala y
  «Turno completo») o arrastrar con el dedo mantenido, de la cola o de un lugar a otro turno, sala o día
  (quedarse sobre un día lo abre). «Mover» en la ficha hace lo mismo con toques. Reglas y permisos: los de
  pantalla grande (`puedeMover`, `evaluarSoltar`, `revisarLugar` y las mismas operaciones). Soltarla en su
  mismo turno no la mueve. Después del cierre, lo del jefe queda por autorizar.
- **Corregir el procedimiento** (Ángel, 29-dic; 1498), en computadora y teléfono: «Cambiar» en la ficha, igual que en «Mi
  servicio» (`quirofano-mi-servicio.md`). Lo ven el jefe del servicio de la cirugía, su suplente y quien la puso en la mesa,
  hasta que se cierra. La de su sala propia se corrige en «Mi servicio».
- **Deshacer:** los últimos 10 cambios de esa pantalla (apartar, mover, regresar a la cola, tiempo de
  sala), con la operación contraria: la base vuelve a revisar todo. No se ofrece para lo que quedó por
  autorizar ni si alguien más ya cambió esa cirugía. Tocado mientras la pantalla se actualiza, se hace al
  terminar; si ya no se puede, lo dice.
- **Moderador en el teléfono:** iniciar la junta, autorizar, mover, y acta y cierre. Presentes, junta
  pasada, compromisos por lista, proponer espacios, equilibrio y decidir lo que «ya no está lista» se
  llevan en pantalla grande, y la pantalla lo dice. Un compromiso sí se levanta desde la ficha.
- **Programación oficial en el teléfono:** cuando toca liberar, su aviso sale bajo el renglón de la junta
  (un toque); siempre está en «Más opciones» (dos toques).
- **Iniciar la junta siempre pide confirmación** («Todavía no» / «Sí, iniciar»), también en pantalla
  grande y en Configuración.
- **Gente de la colegiada (nombre y PIN):** el médico entra directo a la mesa una vez por visita (si no
  tiene avisos por ver) y «‹» lo regresa a `/colegiada` (pendientes, anotar y su acceso). No ve la barra
  de abajo ni el selector de bloques. «Anotar cirugía» está en su cola y en «Más opciones».
- **Servicio de apoyo:** sus compromisos por fecha desde arriba, con lo que debe llevar en grande, y
  «Mesa» en lectura.

## 3. Reglas de cálculo

- **Horario por sala:** el del hospital o el «horario propio» de la sala, por jornada y turno: horario en
  papel, primera cirugía, fin aprovechable y «2.º no antes de». Fábrica: M 07:30–14:00 (08:00 / 13:30 /
  10:00), V 14:00–20:30 (15:00 / 20:30 / 17:00), N 20:30–07:00 (21:00 / 07:00 / 23:00). Solo sábado y
  domingo son jornada acumulada **(supuesto: los festivos no cambian la jornada)**.
- **Cadena:** el espacio 1 empieza a la primera cirugía; cada uno sigue al anterior; si el 1 está vacío,
  el 2 empieza no antes de su hora. Lo que «Mi servicio» puso con hora queda fijo (relojito). Las horas se
  muestran con minuto 59 (08:00–09:59) y se recalculan solas en cada cambio.
- **Regla de la suma:** lo puesto debe terminar a más tardar en el fin aprovechable. El jefe no puede
  pasarse («No cabe: terminaría a las…»); el moderador sí, con aviso naranja; «Proponer espacios» nunca
  se pasa. Nunca se encima con el turno siguiente (la base lo rechaza).
- **Espacio extra:** con los N llenos y sobrando más del umbral (estricto), aparece un «+» al final.
- **Dónde se aparta (una sola regla, 1186, correcciones de Ángel del 19-dic):** la sala abre ese día y
  turno, y sus chips «Servicios que pueden usarla» admiten al servicio (Todos o su lista). Una
  sala con UN solo servicio en sus chips es su **sala propia**: se programa en «Mi servicio»
  (`quirofano-mi-servicio.md`) y en la mesa solo se aparta lo que su dueño presta u ofrece. El
  protocolo completo es requisito duro para todos.
- El primero que toca un «+» gana; el otro ve «Ese espacio se acaba de ocupar».
- **Código obligatorio (1185):** sin el código CIE-9 de la operación (y el CIE-10 si la estancia no lo
  trae) no se aparta. Al elegir una cirugía de Piso sin código, la mesa lo pide ahí mismo con la pieza
  de 1138 (código del catálogo y complemento) y luego la aparta; «Proponer espacios» la deja en la cola.
- La mesa no muestra operadas aparte (siguen sólidas en su lugar), ni suspendidas ni canceladas (su
  espacio queda libre).
- En la pantalla compartida el paciente va con iniciales y edad («M.E.T. · 82 a»); el nombre completo
  solo en la ficha (al tocar) y en la programación oficial impresa.
- Quien mira y no puede apartar (jefe durante la junta, lectura, apoyo) ve los libres como libres
  (contorno verde, sin «+») con el porqué en una burbuja.

## 4. Apartar, proponer y pedir lugar

- **Carga:** el jefe toca «+» → «Elige la cirugía» con su cola (qué cabe, qué falta, interruptor «Turno
  completo» si el turno está vacío); un toque la aparta. Si nadie de la cola puede ir ahí, la hoja dice
  por qué (cola vacía, o la sala no admite a esos servicios).
- **Turno completo junto al tiempo de sala (19-dic):** la misma opción, con el icono de los cuadros
  que se funden, en la hoja del «+», en el detalle de una de la cola («Colocar en un turno vacío») y en
  el aviso de arriba al tomarla (tiempo de sala con «− / +» al lado), y en la ficha de una ya colocada
  (la convierte a turno completo si es la única del turno, o la regresa a un espacio; es mover al
  mismo turno). Con turno completo solo se resaltan los turnos vacíos; los demás dicen por qué. El tiempo de sala viene de la cirugía; las de
  Argus sin duración se prellenan del catálogo o 120 min y se ajustan con «− / +» de 15 min.
- **Junta:** los jefes no apartan; el moderador toca «+» y elige de la cola del servicio en turno, o
  «Proponer espacios» (borrador que se manda con «Enviar al jefe»). El jefe acepta o dice «Prefiero
  otro»; si no acepta, decide el moderador y el acta lo registra; sin respuesta, se confirma al cerrar.
- **Pedir este lugar** (carga): un jefe toca el chip de otro servicio y elige cuál de las suyas iría
  ahí; se ve a dónde pasaría la del otro. El dueño acepta o no; aceptar mueve la suya al primer lugar
  donde cabe. Una petición pendiente por cirugía **(supuesto: caduca al iniciar la junta)**.

**Dos personas a la vez (1453, con el interruptor de guardados encendido).** Apartar, mover, regresar a la cola, el tiempo y
«Proponer espacios» siguen las mismas reglas que «Mi servicio» (`quirofano-mi-servicio.md` §2). De quien la cambió se dice el nombre
y cuándo. En el lote, si una ya tiene lugar no se aparta ninguna y se dice cuál; «Dejar el de ahora» la suelta y aparta las demás.
«Deshacer» existe solo en el teléfono, como antes.

## 5. Requisitos

Se ven y se palomean en la ficha y en el detalle de la cola:

| Requisito | Bloquea apartar | Quién lo palomea |
|---|---|---|
| Valoración preoperatoria, de anestesia, laboratorios | Sí | Argus: se leen de Piso o de la solicitud de consulta externa. Otros servicios: el jefe de ese servicio **(supuesto: el moderador no palomea el protocolo de otro servicio)**. |
| Material | No (aviso naranja si no está confirmado) | Su origen (solicitud de material). |
| Donación de hemocomponentes | **No**; cumplida con 1 donador | El jefe del servicio y el moderador (Donadores 0 · 1 · 2). |

Si Piso pidió donadores, su servicio ve junto a los de la mesa lo que cuenta Piso: «En Piso · Donadores: 1 de 2» (1515). Ninguno
de los dos números cambia al otro, y los demás servicios no lo ven.

Un apartado que deja de estar listo conserva su lugar con aviso; el moderador decide «Se queda»,
«Cambiar por otra» o «Liberar».

Una cirugía ya operada no tiene requisitos por cumplir (1484): su protocolo cuenta como completo, su ficha
no los enseña, ni en la mesa ni en «Mi servicio», y la mesa no ofrece decidir, mover ni liberar su lugar. Si
se anula el cierre, se revisa como antes.

## 6. La junta (moderador)

Orden del día en el panel izquierdo, con los pasos en la barra: 1 Junta pasada (compromisos de la junta
anterior: Cumplido / No cumplido, y lo que quedó fuera) · 2 Lo apartado (por servicio y Equilibrio) ·
3 Acomodo (servicio en turno, su cola, Proponer espacios) · 4 Compromisos (de esta junta por responsable)
· 5 Cierre y acta (resumen, vista previa del acta y «Cerrar y generar el acta»). Al cerrar, lo apartado
y propuesto queda confirmado, las aceptaciones pendientes se dan por aceptadas, se genera el acta y se
crea el enlace público (con su envío encargado, si está encendido). Fuera de la junta el panel es
«Turnos abiertos» (Equilibrio y colas); con la junta cerrada, arriba van el acta y la programación
oficial.

**Presentes:** quien abre la mesa durante la junta queda presente («En la app · HH:MM»); el moderador
quita (no vuelve solo), vuelve a agregar, agrega del directorio o da de alta a una persona nueva (nombre,
servicio —o uno nuevo «solo asiste»— y cargo): entra al directorio de la colegiada, queda «Alta en la
junta» y se le muestra su QR y código de la hoja de códigos de Acceso para crear su PIN en su teléfono.

**Compromisos:** solo el moderador los levanta, desde la ficha de la cirugía (o «General» desde la vista
Compromisos). Responsable: un servicio de apoyo; persona opcional; rápidos («Sangre disponible»,
«Material listo», «Cama de terapia», «Equipo», «Personal») o texto; para el día de la cirugía. El chip
muestra cuántos tiene. La vista Compromisos filtra por responsable y por servicio quirúrgico. El
servicio de apoyo ve solo los suyos.

## 7. Después del cierre

- Lo que un jefe aparta, mueve o libera queda **por autorizar**; al mover, su lugar anterior se guarda
  (nadie lo toma) hasta que el moderador decide. El jefe no cambia la duración (el moderador sí). Lo
  que hace un moderador entra directo y queda registrado. **(Supuesto:** en un turno de su sala fija el
  jefe cambia directo).
- Bandeja «Por autorizar» (panel derecho; en el teléfono del moderador, «Autorizar»): Autorizar / No
  autorizar con motivo de un toque. Avisos dentro de la app al moderador y al jefe cuando se resuelve
  (Telegram pausado).
- **Programación oficial** (solo moderadores): §11.
- **Acta** (solo moderadores la imprimen): asistentes con cómo se registraron, revisión de compromisos,
  cirugías por servicio, la semana como quedó, cesiones, desacuerdos, compromisos nuevos, lo que quedó
  fuera y firmas (en papel).

## 8. Configuración (moderadores y la jefatura del anfitrión)

Configuración › Quirófano › Colegiada (`/configuracion/quirofano/colegiada`, un solo grupo con la
junta y las actas; el engrane de la mesa lleva ahí; `/configuracion/quirofano/mesa` redirige). El
moderador sin jefatura entra por `/colegiada/configuracion` (misma pieza, «‹ Colegiada»):
el horario, las reglas, los días y turnos y los servicios de cada sala viven en Configuración ›
Quirófano › **Salas y horario** (uno solo para la mesa y «Mi servicio»); aquí quedan servicios de apoyo
que responden compromisos e icono y siglas de cada servicio (catálogo por categorías o «Sin icono»;
siglas de 2 a 4 letras con las minúsculas del dueño: TyO, GyO, URO, CG, NCX, OFT, ORL…, que son las de
fábrica desde 1185). Los iconos
se ven en los chips (Semana, Día), la cola, el Equilibrio, Todos y los compromisos; en lo impreso solo
siglas.

## 9. «Mi servicio»

Va por bloques, con el mismo cálculo, y solo con las salas propias del servicio: ver
`quirofano-mi-servicio.md`. Lo apartado en la mesa se ve ahí en la franja «En la colegiada», en lectura.

## 10. Supuestos que conviene confirmar con Ángel

1. Festivos: no cambian la jornada (solo sábado y domingo son acumulada).
2. Duración de cirugías de Argus sin tiempo guardado: catálogo o 120 min, ajustable.
3. Configura la mesa: moderadores y jefe/suplente del anfitrión.
4. (Caducó: lo propio se cambia en «Mi servicio».)
5. Cola de otro servicio vista por el moderador: iniciales, código + complemento, duración y protocolo
   (sin nombre completo ni NSS).
6. Jefes en la junta: no apartan; aceptan o no lo propuesto.
7. Pedir lugar: solo en carga; una petición pendiente por cirugía; caduca al iniciar la junta.
8. Donación: cumplida con 1 donador; la palomean el jefe del servicio y el moderador. Los donadores del
   pendiente de Piso no se leen para esto.
9. Encimado entre turnos por un forzado del moderador: la base lo rechaza.
10. Días fuera del rango del ciclo: se ven, no se apartan.
11. «No autorizar» con motivo opcional de un toque.
12. Abreviaturas con minúsculas (TyO): `^[A-Z][A-Za-z]{1,3}$`, únicas sin distinguir mayúsculas; las
    de fábrica son TyO y GyO (1185), también en Ajustes de quirófano.
13. El enlace público se conserva y muestra lo confirmado.
14. (Decidido el 22-dic, §2.1) El moderador en el teléfono: iniciar la junta, autorizar, mover, acta y
    cierre; lo demás de la junta se lleva en pantalla grande.
15. Mover no exige protocolo (apartar sí). Lo de «ofrecer huecos» caducó: ver «Mi servicio» §3.

## 11. Programación oficial (22-dic-2026)

Aprobada por Ángel sobre la maqueta «Programación oficial» (22-dic). Pantalla propia de la mesa
(`…/oficial`), solo moderadores. Base 1244–1247; `src/componentes/quirofano/mesa/oficial/`.

- **La franja «Liberar la de mañana»** (maqueta aprobada por Ángel el 25-dic; sustituye al aviso de las
  14:00). Arriba de «Mi servicio» y de la Colegiada, en celular y computadora, solo a moderadores. Dos
  toques: la franja y, en su hoja, «Liberar», viendo antes cuántas cirugías van y qué les
  falta. Estados: aún no es hora («se libera a las 14:00», imprime el borrador) · falta liberar ·
  atrasada, en rojo (ya empezó el día sin liberar) · con cambios («La de mañana tiene 1 cambio sin publicar», qué cambió y «Publicar versión 2») · ya liberada
  («Compartir», la dirección pública). Sin cirugías por delante, no sale. Si desde
  las 14:00 faltan la de hoy y la de mañana, pide la de mañana y la de hoy se libera desde la misma
  hoja. No tiene «×». Mientras se arrastra una cirugía no cambia y, en el
  celular, mientras se coloca o se mueve una por toques, se quita para dejar ver el calendario. Qué falta liberar es la misma cuenta
  del tablero del jefe (`porLiberarOficial`); las palabras, en `mesa/franja.ts`.
- **La dirección pública de la programación** (1394, sobre 1334; maqueta aprobada por Ángel el 26-dic: «la
  misma dirección de siempre»). En `/dia/<token>`, sin cuenta, sin clave y solo lectura. No es el enlace
  semanal de la colegiada, que no cambia.
  - **Siempre la misma.** Una por hospital (la de quien libera), con las cirugías de todos los servicios. Enseña lo
    último liberado, de hoy en adelante en la hora de la unidad; no caduca y no guarda historial: un día que
    terminó no se vuelve a ver. Sin nada liberado abre y lo dice. Nace la primera vez que un moderador abre
    «Compartir»; antes de la primera liberación no existe.
  - **El moderador** la comparte (con su QR en computadora), la apaga y la enciende: vuelve la misma. Solo
    «Cambiarlo por otro» da otra, y avisa que la dirección guardada y el QR anterior dejan de servir. También
    se cambia estando apagada: sale una nueva, ya encendida, y la apagada no vuelve a abrir. La app no la manda
    a nadie.
  - **Varios moderadores.** Si alguien la apagó, la encendió o la cambió después de lo que se tenía a la vista
    (aunque haya quedado igual), no se toca nada: la hoja enseña cómo quedó, quién lo hizo y a qué hora del
    hospital. Si se perdió la respuesta y se repite, y lo propio sigue, contesta como la primera vez, sin crear
    otra.
  - **Los enlaces de un día repartidos antes de 1394** siguen abriendo lo suyo hasta que terminan y dicen que
    se pida el nuevo; ya no nacen más. Con la dirección apagada tampoco abren; al cambiarla se apagan.
  - **Qué enseña y nada más:** logo y nombre del hospital, de qué día a qué día, versión y hora en que se
    liberó; de cada cirugía, sala, turno y su horario, hora, nombre completo, cama, cirugía, servicio,
    cirujano y anestesiólogo. NSS, agregado, edad, sexo, diagnóstico, códigos y alergias no salen de la base
    (`app.oficial_fila_publica` copia campo por campo) y la página tampoco los pasaría (`mesa/enlace-dia.ts`).
  - **Por sala.** Desde 768 de ancho, tabla con la sala, el turno y su horario a la izquierda; el nombre de la
    sala va una vez, con sus turnos debajo. Desde 1200, cada dato en su columna. En el teléfono, una tarjeta
    por sala. «Cama» lleva solo la clave; de fuera, «EXT»; sin cama, un guion. Se elige el día, el servicio y
    (en ancho) la sala. Abre en claro, salvo que el aparato pida oscuro. El verde es `--color-institucional`
    (#1F4E3D), el mismo de los impresos.
  - **Cambios.** Con una versión nueva marca «CAMBIÓ», «NUEVA» y «YA NO VA», y «Ver solo los cambios». Si hay
    cambios sin liberar lo avisa sin decir cuáles. Lo que cambió y no se enseña ahí (el diagnóstico, por
    ejemplo) no se menciona. Si sale otra versión mientras se mira, entra sola en segundos, lo dice y no
    mueve lo que se está leyendo; el aviso de cambios sin liberar, cada 2 minutos.
  - **La que quitó un egreso (1424)** sale «YA NO VA» sin esperar otra versión, con la cama que se liberó y sin decir
    por qué. La copia liberada y la hoja impresa no cambian; la oficial la marca como cambio, igual que siempre. Si el
    egreso se deshace y vuelve a su lugar, se ve normal otra vez.
  - **Imprimir** (el día que se ve o todos): carta horizontal, siempre clara, con logo y encabezado en cada
    hoja, cada día en hoja nueva y «Hoja 1 de 5». Una sala que cabe completa no se parte; si no cabe, sigue en
    la otra y repite su nombre. Los filtros de la pantalla no cuentan.
  - **Al apagarse, deja de verse.** A la vista, pregunta cada 20 segundos si sigue vigente
    (`programacion_del_dia_huella`, sin datos) y, si se apagó o se cambió, se vacía. A la medianoche de la
    unidad se vacía sola, aunque no haya red, y vuelve a leer. Al salir de ella se vacía (menos mientras se
    imprime) y al volver comprueba antes de enseñar nada. Si en 2 minutos no logra preguntar, se vacía con
    «Sin conexión» y «Reintentar». Los datos no vienen en el código de la página: se piden aparte.
  - **Rápido desde un teléfono:** la primera lectura se pide desde el principio y se pinta sin esperar al
    programa de la página (`adelanto.ts`). Ese adelanto se quita solo a los 15 segundos si el programa no toma
    el control, con «Reintentar». Con el enlace apagado, o si no llegó respuesta, también lo dice sin el
    programa, con las mismas palabras. El logo se pide aparte y no detiene los nombres. Sin JavaScript, la
    página lo dice.
  - **Protección:** la base guarda solo la huella del token (`privado.programacion_enlaces`). El vigente abre
    siempre; el freno por origen es para quien prueba enlaces que nunca existieron. Cada lectura con datos
    queda registrada. Al robot que arma la vista previa de un mensaje se le entrega solo el título. Sin caché,
    sin Referer, fuera de buscadores y nunca dentro de otra página, también en `api/quirofano/dia`. Apagada,
    cambiada e inexistente se ven igual.
- **Publicar, imprimir y compartir van cada uno por su lado** (Ángel, 30-dic; maqueta aprobada). En la
  programación oficial y en la franja, «Imprimir», «Compartir» y publicar («Liberar» la primera vez,
  «Publicar versión 2» después) son botones distintos. Publicar solo publica: no abre la impresión ni la hoja
  para compartir. Antes de publicar una versión se ve qué cambió. Imprimir y compartir no publican: con
  cambios pendientes sale y se comparte la versión que sigue publicada, y se dice. En el teléfono, con
  cambios, la franja trae «Publicar», y en su hoja van también «Imprimir» y «Compartir». La franja nombra al
  paciente «Rosa M. K.» en Mi servicio y solo con iniciales en la Colegiada.
- **Cuándo se libera.** De lunes a jueves, a las 14:00, el día siguiente; el viernes a las 14:00, el
  sábado, el domingo y el lunes en un paquete (jornada acumulada). Con festivos (los de la unidad), el
  último día hábil libera todo hasta el siguiente día hábil, incluido. La hora es la de la unidad.
  Antes solo se imprime borrador. Lo que no se liberó a tiempo se puede liberar después (el sábado, o
  el mismo día); un día que ya pasó, no.
- **Quién y cómo.** «Liberar», un toque de un moderador; nunca se libera sola. A las 14:00
  la franja lo pide, dentro de la app; ni Telegram ni correo.
- **Lo que falta** (cirujano, CIE-10, CIE-9, diagnóstico, procedimiento, cama, afiliación, agregado,
  edad, sexo) se señala y no bloquea; en la hoja va en blanco. «Cama o externo» de un servicio sin
  Argus se completa ahí mismo.
- **Copia y versiones.** Al liberar se guarda una copia inmutable de cada día: contenido, versión,
  hora y quién. Los cambios se detectan comparando contra esa copia: sala, turno, hora, servicio,
  cirujano, diagnóstico, procedimiento y datos del paciente (la edad no), también en salas propias. «Publicar versión 2» es solo del día que cambió y marca cada cambio con marco grueso y
  franja negra: «CAMBIÓ» (antes y ahora), «NUEVA» o «YA NO VA» (tachada). Reimprimir una versión saca
  lo mismo.
- **Anestesiólogo**: opcional, por sala y turno, ajustable en una sola cirugía, con los nombres ya
  usados o escribiendo otro, antes o después de liberar. No crea versión: sale en la siguiente
  impresión. Una versión ya sustituida se reimprime con los que tenía.
- **Cama o externo** (23-dic): cambiar de cama, o pasar de externo a cama o al revés, no cuenta como
  cambio ni pide versión; la actual sale en la siguiente impresión, como el anestesiólogo. Una versión
  ya sustituida se reimprime con la que tenía.
- **Imprimir**: un día, la jornada acumulada o la semana; cada día en hoja nueva; lo no liberado dice
  «BORRADOR».
- **La hoja**: carta horizontal, nada bajo 8 pt, encabezado y columnas en cada hoja, «Hoja 1 de 3», una
  cirugía no se parte. Hora, procedencia, paciente (afiliación y agregado), edad, sexo, diagnóstico y
  procedimiento (código y complemento, nunca el nombre del catálogo), servicio, cirujano y
  anestesiólogo, por sala y turno. Todos los servicios, salas de la colegiada y propias. Sin
  urgencias.
- **Mi servicio ya no publica.** Liberar deja publicado el día de todos los servicios, y de ahí siguen
  saliendo «Cambió después de publicar» y las reimpresiones. Las hojas quirúrgicas con QR y la hoja
  del día se imprimen igual que antes, también antes de liberar.
- **«Cama o externo»** en el formulario corto de los servicios sin Argus; en los que usan Argus se toma
  de Piso (la cama) o de consulta externa («Externo»).


## 12. Todas las cirugías y el acta con anexo semanal (22-dic-2026)

**Construido (1256–1257).** Maquetas aprobadas por Ángel: «vista concentrada» y «acta colegiada».

### 12.1 Todas las cirugías de la semana

- **Dónde:** en la mesa, donde ya están las vistas: «Todos» para el moderador, «Cirugías» para el jefe. En
  «Mi servicio», «Cirugías» junto a Día, Semana y Mes (un toque) y «‹ Mi servicio» para regresar. En el
  teléfono, un icono de lista en el renglón de la junta (un toque; otro regresa al calendario) y, en «Mi
  servicio», un icono en el renglón del día y su renglón en el menú: con texto, la barra crecía y tapaba
  espacios al arrastrar.
- **Quién ve qué (lo pone la base, `app.mesa_cirugias`):** el moderador, todos los servicios, agrupados por
  servicio, con iniciales en la lista y el nombre al tocar. Cada jefe, suplente o médico de la colegiada,
  solo su servicio, por día y con nombres. Apoyo, médicos de base y residentes no la ven.
- **Filtros:** servicio (moderador), fecha, sala, turno, cirujano, procedencia y estado, con cuántas quedarían
  al elegir. En angosto, en una hoja. Se quitan con un toque.
- **Estados:** apartada, propuesta, programada, por autorizar, operada y suspendida (con su motivo). Lo
  desprogramado, cancelado o anulado no sale.
- **Procedencia:** piso (con cama), consulta externa o urgencia, de la cirugía. De un servicio sin Argus, la que
  anotó en su formulario (externo o su cama, 1244); si no la anotó, «Sin dato»; no se deduce.
- La vista de los servicios lado a lado con el Equilibrio sigue en «Resumen», dentro de «Todos»; durante la
  junta «Todos» abre ahí. `_solicitudes/Concentrado.tsx` es otra cosa y no cambió.

### 12.2 El acta

- **Orden:** asistentes, compromisos de la sesión anterior, resumen por servicio, cesiones y desacuerdos,
  quedaron fuera, compromisos nuevos y **firmas** (ahí termina). Reemplaza el orden de §7 para las actas nuevas.
- **Anexo semanal «La semana como quedó»**, en hoja aparte: una hoja general (salas × días, con libre y
  cerrada) y el detalle de cada cirugía por día, sala y turno: horario, servicio, iniciales y edad,
  procedimiento con su código y cirujano. Quien firma acepta el acta y ese anexo (dice cuántas hojas tiene).
- **No es el «Anexo al acta»**, que lista los cambios posteriores al cierre y sigue igual. En pantalla y en papel
  se llaman distinto: «Anexo semanal» y «Anexo al acta».
- **Se congela al cerrar** (`contenido.mesa`, `version: 2`): gana cirujano, edad, turno completo y los turnos
  que abrían. Las actas guardadas antes se abren e imprimen con su formato de siempre, sin completarles nada.
- **Turno completo:** la regla única (`app.mesa_horas`, `mesa/lleno.ts`): marcado, o una sola que lo llena.

## 13. Alergias (aprobado por Ángel, 26-dic-2026)

La misma burbuja y los mismos estados que en «Mi servicio» (`quirofano-mi-servicio.md` §2), solo en las
cirugías del servicio de quien mira. Computadora: arriba a la derecha, junto a los avisos (16 px en Semana, 18
en Día). Teléfono: a la derecha de las iniciales (18). En el detalle, al final del nombre; en la programación
oficial, bajo la hora. No mueve ningún texto, etiqueta ni alto.

- A quien modera no le salen en las tarjetas ni en «Cirugías», que se proyectan; las de su servicio, sí en el
  detalle y en la oficial. Las de otro servicio nunca llegan a su navegador (sigue abierto si debe verlas).
- Quien entra por la colegiada sin acceso a los expedientes no ve ninguna. No van en la hoja ni en el enlace.
