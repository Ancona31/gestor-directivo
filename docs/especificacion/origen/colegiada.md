# Modo colegiado de Quirófano

Ángel lo pidió el 8 y 9 de diciembre de 2026, en la sesión de Quirófano. Este documento guarda sus
palabras y lo acordado con él. Nada está construido. Las etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador y Ángel lo aceptó de forma expresa.
- **[Claude]**: valor o agregado del orquestador que Ángel no confirmó (confirmar o ajustar).
- **[Descartado]**: se habló y no se construye.
- **[No se habló]**: queda abierto.

Cambia lo anotado el 1 de diciembre (`docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md`:
«Colegiación: casilla en Configuración, apagada de fábrica; encendida, lo programado nace
"propuesto"») y contesta el «No se habló» de `quirurgico.md` §4 («si la plataforma debe modelar los
comités colegiados») y su §7 («qué significa "turno autorizado"»): **sí se modela, completo.**

Investigación de apoyo (norma IMSS, procedimientos 2660-003-066 y 2430-003-006): la sesión colegiada
es semanal, reparte el tiempo quirúrgico por sala, turno y especialidad, revisa lo incumplido del
programa anterior y produce el programa diario de operaciones. La norma no fija hora de la junta,
hora de cierre ni liberación de tiempo no usado.

## 1. Por qué y qué es

- [Ángel] «El módulo de quirófano tiene que tener la capacidad del modo colegiado. Como sabes, en un
  hospital hay juntas colegiadas para la programación quirúrgica, donde van varios servicios.
  Regularmente en ortopedia siempre tenemos disponibles nuestras propias salas… no ocupa ir a la
  programación colegiada. Pero en ocasiones las salas son colegiadas, hasta las de ortopedia.»
- [Ángel] «Eso va a ser un modo aparte de la programación quirúrgica del servicio. Nosotros podemos
  ver nuestras cirugías de manera global, pero si entramos a modo colegiado, entonces veremos el
  total de las salas del hospital con lo que han programado todos los demás servicios.»
- [Ángel] «La colegiada es para evitar suspensiones.»

## 2. Salas y turnos del hospital

- [Ángel] «Cuántos quirófanos tiene el hospital donde está el servicio, 5, 10, 15 quirófanos, eso va
  a ser configurable.» Las salas son del hospital (contesta P1 de la especificación v2).
- [Ángel] Turnos: «matutino, vespertino y nocturno, jornada acumulada también, eso se expande a todos
  los servicios».
- [Ángel] Horarios de fábrica, editables «porque cada hospital es diferente»: matutino «empieza a las
  8 de la mañana… termina antes de las 2»; vespertino «de las 2 a las 8:30»; nocturno «de 8:30 en
  adelante»; la jornada acumulada «empieza a las 8 de la mañana y así los demás turnos».
  Sustituye los valores del 1-dic (vespertino 14:00–20:00; jornada acumulada 07:00–23:00).
- [Aceptada] Reparto de salas: cada sala y turno de cada día es de un servicio o colegiada, con una
  semana tipo y excepciones por fecha (la «distribución del tiempo quirúrgico semanal» del IMSS).
- [Ángel] Huecos sin usar de una sala propia: «si un servicio no llenó su sala propia, se puede
  ofrecer a los demás. Efectivamente así debe de ser… Hay salas bloqueadas, como por ejemplo la de
  ginecología, que rara vez la da alguien, o ortopedia, que son salas muy saturadas… de preferencia
  no se bloquea ninguna, pero también que haya opción de bloquearla.»

## 3. Quiénes entran

- [Ángel] «Debe poder interactuar con personas ajenas al servicio de ortopedia, es decir, los otros
  jefes del servicio o la persona encargada de la programación de los otros servicios.»
- [Ángel] Grupos de usuarios: «Primer grupo, los médicos de base del servicio. Segundo grupo, los
  residentes del servicio. Tercer grupo, los médicos que se incluyen en la colegiada», «únicamente
  para el modo colegiado».
- [Ángel] «Cada usuario se va a identificar con su nombre y su cargo. Jefe del servicio tal, cirugía,
  ginecología, del que sea, se lo tenemos que dar de alta.»
- [Ángel] También asisten «las jefas de enfermería e inclusive algunos servicios no quirúrgicos para
  hacer compromisos». «Regularmente deben de entrar los demás servicios que no programan.»
- [Ángel] Asistentes guardados: «Está bien que el moderador los anote presentes con nombre y cargo.
  Eso debe quedar guardado en la aplicación porque… estarlos escribiendo cada una de las veces, pues
  está cabrón.»
- [Aceptada] Los médicos de la colegiada nunca ven Piso (censo, ficha, pendientes).
- [Ángel] La entrada: «todos entran con su enlace, está correcto», pero el enlace personal se pierde
  y regenerarlo no escala; se decide una dirección fija por hospital con nombre y PIN. Eso lo lleva
  el módulo de **Acceso** (sesión aparte, abierta el 9-dic); la colegiada lo consume.
- [Ángel] «El jefe y el moderador siguen entrando con cuenta, contraseña y huella.»

## 4. Qué se ve

- [Ángel] «Un panel global de todas las cirugías, y también tiene que poderse filtrar por servicio, o
  por usuario.» «Cada usuario de la colegiada va a poder ver sus cirugías en el quirófano donde
  están.»
- [Ángel] «Deben de poder entrar a la colegiada para ver horarios disponibles, ver si pueden agendar
  ellos cirugía o no.»
- [Ángel] «Todos los servicios ven todo de las cirugías» (nombre y NSS incluidos). [Descartado]
  ocultar el paciente a los otros servicios.
- [Aceptada] Quien no tiene censo en la app (otros servicios) agenda con un formulario corto con lo
  que pide el programa diario: paciente, NSS, edad, diagnóstico, operación, cirujano, duración, y si
  requiere material o sangre.

## 5. El ciclo de la colegiada

- [Ángel] Carga preliminar: «el médico jefe ingresa para ver los espacios, mete sus pacientes y a
  veces gana el que gana el espacio… cada jefe debe llegar ya con sus fechas tentativas… ya
  programadas adentro del calendario de la colegiada… cuando inicie la colegiada ya debe estar como
  una carga preliminar de cómo van a quedar las cirugías. Todavía eso no está autorizado.»
- [Ángel] Durante la junta: «se llega a acuerdos para mover cirugías, aunque ya estén apartadas…
  Mientras tanto se pueden hacer todos los cambios que quieran. Los cambios los hace el moderador,
  jefe de anestesiología, de quirófano o nosotros.»
- [Ángel] Cierre: «cuando ya se cierra la colegiada, ya se dan por visto bueno las cirugías como
  quedaron».
- [Ángel] Moderador: «el jefe de quirófano, de anestesiología o evidentemente nosotros los dueños de
  la plataforma».
- [Ángel] Automático: «el ciclo de la colegiada debe de ser automático. El encargado de la colegiada
  tiene muchas otras cosas que hacer… se le puede olvidar. Se debe abrir una vez a la semana,
  dependiendo de qué día se reúnan. Eso debe ser programable: qué día se abre la colegiada, a partir
  de cuándo se cierra.»
- [Ángel] Controles manuales: «para abrirla antes, para retrasar la colegiada o para adelantarla…
  también opción de que se cierre la colegiada por un tiempo indefinido. Todo debe ser configurable
  y de modo manual, pero también debe haber un modo automático.»
- [Claude] Cambios después del cierre: solo el moderador, con motivo, marcados «cambio posterior a la
  colegiada». Las urgencias van por su camino.
- [No se habló] Si el moderador no cierra a la hora configurada: ¿la app autoriza sola o solo
  congela la carga y avisa?
- [No se habló] Qué semana cubre cada colegiada (la siguiente completa, de lunes a domingo, u otro
  rango) y si puede haber más de una junta por semana.

## 6. Compromisos

- [Ángel] «Debe de haber también un panel donde el que vaya llevando la colegiada, o sea, el
  moderador, empiece anotando los compromisos de los servicios correspondientes. Si ortopedia
  programó una prótesis de rodilla y solicitó al servicio de almacén que tuviera listo el material,
  el compromiso va a ser que el servicio de almacén o el usuario tal se comprometió a tener tal listo
  para la fecha de programación de X paciente.»
- [Claude] Cada compromiso se marca después «cumplido» o «no cumplido»; los no cumplidos y las
  suspensiones salen al abrir la colegiada siguiente (la norma pide revisar lo incumplido). Ángel lo
  oyó y no lo objetó; falta su sí expreso.
- [Claude] La cirugía muestra su compromiso también en la vista del servicio.
- [No se habló] Quién marca el compromiso como cumplido: el responsable, el moderador o ambos.

## 7. Acta

- [Ángel] «Al final de la colegiada poder generar un documento que va a ser el acta de la colegiada y
  que se pueda firmar por todos los presentes.»
- [Ángel] «El acta se imprime y se firma de manera física, porque se guarda una parte física.»
  [Descartado] firma en pantalla.
- [Ángel] «Se debe imprimir en el acta literalmente cómo quedó organizado el quirófano en la semana.
  Como un tipo censo, pero de la colegiada: sala 1, mañana tiene esta cirugía, en la tarde tiene
  esta, o sea, el tablero quirúrgico de las cirugías.»
- [No se habló] Guardar en la app la foto del acta firmada (se propuso; Ángel solo habló del papel).

## 8. Tiempo real y regla de oro

- [Ángel] «Las modificaciones de la colegiada deben de estar en tiempo real también, así como el
  resto de la aplicación… No puede atrasarse.»
- [Ángel] «No se pueden agendar 2 cirugías en el mismo tiempo ni empalmarse. Esa es una regla de
  oro.»
- [Ángel] Alcance: «si una cirugía ya está programada de 9 a 11 de la mañana y de repente alguien
  quiere meter una de 10:30 en adelante, eso no es posible… pero si de antemano se organizan el
  tiempo de la sala para meter 4 y ninguna se está pisando a otra, no debe de haber problema…
  Evidentemente, aún así pasará que se suspendan por falta de tiempo quirúrgico porque una u otra
  cirugía se alargó.»
- [Aceptada] Lo impone la base de datos, no solo la pantalla: de dos intentos simultáneos entra uno y
  al otro se le dice que el hueco se acaba de ocupar.
- [Claude] El tiempo de aseo entre cirugías (45 min) y pasarse del final del turno solo avisan, no
  bloquean (coherente con `quirurgico.md` §3). Se le dijo a Ángel como valor por omisión; no lo
  objetó.

## 9. Frontera

- [Aceptada] Ninguna conexión con PHEDS, INDOQ ni otro sistema del IMSS. El programa y el acta son
  hojas para imprimir y copiar a mano.

## 10. Respuestas y observaciones del 9 de diciembre (sobre la maqueta 1)

**Respuestas (contestan «No se habló» y «por confirmar» de arriba)**
- [Aceptada] Sala propia: su servicio programa en cualquier momento, también durante la junta y
  después del cierre; no pasa por la colegiada.
- [Aceptada] Huecos «disponibles» (los que un servicio no usó): cualquier servicio los pide en la
  carga preliminar, como en sala colegiada; quedan propuestos hasta el cierre.
- [Aceptada] Si el moderador no cierra a tiempo: la carga se congela y la app le avisa; nada se
  autoriza solo.
- [Ángel] «Sí, déjame como moderador»: el jefe dueño de la plataforma es moderador de fábrica.

**Servicios: colores y abreviaturas**
- [Ángel] «Valorar si los colores y las abreviaturas de los servicios serán suficientes, recuerda que
  hay muchas especialidades quirúrgicas como angio, oftalmo que no estás incluyendo, debemos poder
  soportar todas sin que haya conflictos de color.»
- [Aceptada] La abreviatura identifica (única, 2 a 4 letras); el color solo ayuda. Catálogo
  precargado y editable de especialidades quirúrgicas. Paleta de 12 colores asignada sola; si hay
  más servicios se repite color, nunca entre los que comparten sala ese día. «Resaltar mi servicio».

**Agregar cirugía**
- [Ángel] Los bloques de horas del día «tienen una disposición en fila, esto debe ser en columnas
  similar al tablero para que no se confunda el usuario».
- [Ángel] «El tiempo de preparación de la sala (limpieza, etc.) por default está en 45 min, pero debe
  ser editable y puede estar en 0 min, evidentemente con anuncio de que no se recomienda dejar en 0.»
- [Ángel] La lista de pacientes listos: «solo deben de estar disponibles para el dueño de la
  plataforma, los servicios invitados no deben de ver la lista de los pacientes listos».

**Panel del moderador**
- [Ángel] «Agregar drag and drop para las cirugías.»
- [Ángel] «Mover a»: los huecos sugeridos están bien, «pero solo se puede mover a esos; los
  movimientos de cirugías en el panel de administrador deben ser al lugar que sea sin ser
  bloqueante». «El modal de mover a… es 0% visual, trae puro texto, así que no sirve para identificar
  de manera sencilla un lugar.»
- [Aceptada] Al soltar sobre un horario ocupado la app pregunta «Intercambiar las dos» o «Recorrer
  las siguientes»; al terminar nada queda encimado (la regla de oro sigue).
- [Aceptada] «Mover a» es un mini tablero de salas y horas con los huecos sugeridos resaltados.

**Suspendidas y compromisos**
- [Ángel] Las suspendidas de la semana pasada «solo podrán ser alimentadas por el servicio de
  ortopedia porque son donde se registrarán… los demás servicios no habrá manera de marcarlas porque
  no están dentro del sistema, no es queja, solo es para tomar en cuenta».
- [Claude] Un renglón para que el moderador anote a mano una suspendida de otro servicio.
- [Ángel] «No hay manera de saber si los compromisos se cumplieron o no, eso solo se podrá corroborar
  que al iniciar la colegiada se revisen si se cumplieron los compromisos de la sesión pasada de
  manera manual.»
- [Aceptada] Nadie marca compromisos por su cuenta: al iniciar la junta el moderador revisa los de la
  sesión pasada y marca cumplido o no cumplido; queda en el acta. Sustituye lo de §6 («cada
  compromiso se marca después…») y que el asistente marque los suyos.

**Cambios después del cierre**
- [Ángel] «¿Qué pasa si alguien quiere modificar algo tiempo después de que la sesión colegiada
  cerró? Actualmente no se puede, pero en hospital real en ocasiones es necesario hacerlo, hay que
  pensar en soluciones.»
- [Aceptada] Un servicio «solicita cambio» (mover, cancelar o agregar en hueco libre) con motivo; al
  moderador le llega para aprobar o rechazar con un toque (el rechazo lleva motivo de un toque: sin
  hueco, afecta a otro servicio, falta material, otro). El moderador también cambia directo con
  motivo. Todo queda marcado «cambio posterior», se avisa a los servicios afectados y se imprime un
  «anexo al acta».

**Otros**
- [Ángel] «Los menús desplegables del modo oscuro están rotos, no tienen adecuado contraste.»

## 11. Respuestas del 9 de diciembre (sobre la maqueta 2)

- [Ángel] Semana que cubre: «La semana siguiente completa, efectivamente, de lunes a domingo, junta
  por semana… las juntas para la colegiada son una semana antes… la colegiada es de la mitad de la
  semana en adelante, ya sea jueves o viernes, o inclusive el miércoles. En mi hospital regularmente
  eran los jueves, pero los días de la colegiada pueden ser de lunes a viernes.»
- [Ángel] El rango que cubre es configurable («efectivamente es un rango») y «puede haber más de una
  junta por semana, sí, está bien, pero regularmente es una».
- [Ángel] Pacientes de piso: «Regularmente los pacientes de piso en ortopedia se programan directo.
  No se colegian porque son de piso. Regularmente la colegiada sirve para consulta externa. Sugiero
  que pasen directamente ya programados.» [Descartado] la marca «por autorizar» para el paciente de
  piso.
- [Ángel] Mover a un hospitalizado en la junta: «si durante la colegiada se llega a mover algún
  paciente de ortopedia o algún paciente hospitalizado, al moderador le tiene que salir: este
  paciente tiene tantos días de estancia intrahospitalaria, está actualmente en la cama tal, ¿desea
  moverlo? Para que se recuerde que está en piso. Y eso se heredará en dado caso de que se vayan
  agregando los demás servicios a la app.»
- [Ángel] Acta: «se debe de grabar como el censo, así que se graba directamente el archivo. Como
  opcional… se puede subir una foto del acta firmada.»
- [Ángel] «Un moderador que no es de ortopedia no puede ver los pacientes» (la lista de listos).
- [Ángel] Vista de semana: «¿dónde está la vista por semana completa que te pedí?… sigo viendo la
  vista por días.» El tablero debe tener vista de **semana completa** además de la de día.

## 12. Enlace público y catálogos (9 de diciembre)

**Enlace público de la programación colegiada**
- [Ángel] «Vamos a agregar un enlace público donde todo el mundo puede entrar a ver cómo quedó la
  programación colegiada. Evidentemente a los que se les comparte el enlace. Va a ser únicamente
  como lectura y tiene que tener botones… para copiar tanto el nombre completo, como el número de
  afiliación, diagnósticos, todo eso.»
- [Ángel] Para qué: «para poder abrirlo mientras se tiene abierto el PHEDS… ya la secretaria o la
  asistente del jefe de quirófano… pueda tener su hoja de referencia para subirlo… únicamente
  copiando y pegando».
- [Ángel] Sin clave: «El enlace público no debe llevar clave, debe entrar directo… son pasos de
  fricción… Debe de ser un enlace efectivamente público.» [Descartado] la clave aparte.
- [Ángel] «Estoy de acuerdo en que se renueve cada colegiada… pero compartirlo debe ser de manera
  automática. Se puede mandar por correo o por Telegram… así solamente se compartiría
  automáticamente cada semana a los que estuvieron en el directorio.»
- [Ángel] Antes del cierre: «efectivamente no muestra nada».
- [Aceptada] Botón de copiar por dato y «Copiar todo» por cirugía; palomita «ya lo capturé» guardada
  solo en ese equipo; cambios posteriores resaltados; el moderador puede apagar o cambiar el enlace;
  caduca solo al terminar la semana; no aparece en buscadores.
- [Aceptada] La app no llena ni envía nada a PHEDS: todo es copiar y pegar a mano.
- [Claude] Riesgo dicho a Ángel: el enlace muestra nombres, NSS y diagnósticos a quien lo tenga; él
  eligió sin clave.

**Catálogos CIE-10 y CIE-9**
- [Ángel] «Para agregar un paciente programado aquí, es importante cargar el catálogo de CIE-10, así
  como lo tenemos en el censo de ortopedia, pero se tiene que cargar completo… del CIE-10 y del
  CIE-9… creo que es más trabajo filtrar el catálogo para saber qué es quirúrgico y qué no, que es
  más fácil subirlo completo.»
- [Ángel] Igual que en Piso: «uno busca, selecciona el padecimiento del CIE-10 y ya después anota el
  diagnóstico como quiera… eso quiero que lo hagas exactamente igual a piso. Aparece casi
  instantáneo… puedo poner yo fractura de húmero, y me salen… todas las opciones que tienen que ver
  fractura y húmero. Esa función está excelente y quiero que se conserve.»
- [Ángel] Un solo catálogo para toda la app: «no tener dos catálogos, uno para colegiada y otro para
  piso… es más limpio. Y ya queda listo en dado caso que agreguemos más especialidades.»
- [Aceptada] La operación funciona igual: se elige el CIE-9 y se escribe el nombre como se quiera. Se
  conservan los sinónimos de ortopedia. La velocidad se mide con el catálogo completo antes de
  entregar.

## 13. Vistas y configuración de salas (9 de diciembre, sobre la maqueta 3)

- [Ángel] Vistas: «quería las dos vistas, no solo una… Se tiene que tener las dos, como si fuera un
  calendario… Tanto semanal, para ver toda la semana, tanto día para ver los días y ver más amplio la
  información.» (La vista de día existía pero el cambio no se veía.)
- [Aceptada] Barra de calendario propia con flechas, título del periodo y control grande «Semana |
  Día»; tocar un día en la semana lo abre; «Volver a la semana». Igual en el panel del moderador y
  en el enlace público.
- [Ángel] Salas: «en esta configuración debe poderse agregar salas o quitar salas. No todos los
  hospitales van a tener 6 salas. Además también se debe poder configurar qué turno se ofrece para
  operar esa sala. Matutino, vespertino, nocturno, jornada acumulada… Ahorita solamente sale la
  opción de si ofrece o no se ofrece.»
- [Aceptada] «Salas y turnos» en Configuración: agregar, renombrar y dar de baja salas; horarios de
  los turnos; qué turnos opera cada sala; reparto por semana tipo (día × turno: un servicio,
  colegiada o sin turno) con excepciones por fecha; «No se ofrece».
- [Ángel] Quitar sala: «Dar de baja una sala sí la tiene que quitar por completo. Si tiene eventos ya
  programados a futuro, va a decir no se puede borrar porque hay cirugías. Pero sí se debe poder
  desaparecer… va a ser porque alguien se equivocó… no debe ser bloqueante… Solamente que si ya
  tienen programados eventos, no deben de poderse borrar. Eso sí, debe de avisar.» Sustituye la
  «baja desde una fecha».
- [Claude] Las cirugías pasadas de una sala quitada conservan su nombre en el historial.

## 14. Configuración de cada sala (9 de diciembre, sobre la maqueta comparativa)

- [Ángel] Disposición: «En definitiva queda la mía, opción A»: lista angosta de salas y editor ancho;
  en teléfono, tocar una sala abre su pantalla con «Atrás». [Descartado] la rejilla que se pinta.
- [Ángel] Sala fija: «En las salas no hay ninguna forma de fijarla o bloquearla directamente para un
  servicio… Debe de haber al principio de la edición de cada sala una pregunta donde esta sala está
  fija únicamente para un servicio, y si es así, seleccionar el servicio… Y entonces ahí sí se apaga
  el botón de ofrecerlos a otros servicios. O puede estar fija la sala de ortopedia y ofrecer turnos
  libres para otros servicios. Eso no debe ser bloqueante.»
- [Ángel] Sala de varios servicios: «si esa sala se ofrece a múltiples servicios, agregar a qué
  servicio se va a ofrecer».
- [Claude] En la sala de varios servicios, además de la lista de elegidos existe «Todos
  (colegiada)».
- [Ángel] «La sala fija que opera en jornada acumulada también es de su servicio.»

## 15. Usuarios de la colegiada en un solo panel (9 de diciembre)

- [Ángel] «Así como corregimos la vista de cómo se configuran las salas, también debe de haber algo
  similar con los usuarios… se repite mucho toda la lista de usuarios, uno para darlos de alta, otros
  para los que van a recibir el correo. Debe haber un panel de gestión de usuarios para agregarlos,
  quién va a recibir el correo o Telegram o por ambas vías… todo lo que tenga que ver con los
  usuarios agregados debe de estar en un panel nada más, así como se configuran las salas. No tiene
  sentido que haya la misma lista de todos los usuarios 2 veces.»
- [Ángel] Pidió alternativas maquetadas solo de esa parte para elegir.

## 16. Sangre: paquetes y tipo (9 de diciembre)

- [Ángel] «En los requerimientos de cirugía veo que hay una opción para ver si se va a solicitar
  sangre o no. Está bien, pero también tiene que haber… cuántos va a haber en cantidad y el tipo de
  sangre, porque hay veces en que los pacientes son O negativo y eso tiene que permanecer ahí
  colegiado, debe estar escrito que sea O negativo, porque si nomás dice sangre y nosotros no
  sabemos qué, ahí va a haber un pedo.»
- [Claude] Paquetes de un toque (1 a 4; «Otro» hasta 10), como en «Donadores» de Piso. Tipo
  obligatorio con salida «Sin tipificar», que queda a la vista como pendiente. Se muestra en
  tablero, acta y enlace público.
- [No se habló] Otros hemoderivados (plasma, plaquetas): hoy solo paquetes globulares.

## 17. Personas y servicios (9 de diciembre)

- [Ángel] Personas: «Me quedo con la opción A» (lista y editor). [Descartado] tabla única y vista por
  servicio.
- [Ángel] Servicios: «cómo vamos a introducir los servicios aquí en la colegiada… si no mal recuerdo
  también es una lista gigante… hay que corregir eso… tanto las especialidades como los servicios
  asistentes, como terapia intensiva, banco de sangre, CEyE, todo eso.»
- [Ángel] «Podemos añadir una lista de predeterminados ya elegidos, y el usuario la primera vez que
  configure esa pantalla, que pongan el checkbox los que les sirvan… que pueda agregar los servicios
  que le hagan falta o quitar los que no tenga. Y los asistentes que no son servicios médicos,
  almacén y esas cosas, dejarlos marcados igual por default y que el usuario deje los que le hagan
  falta y quite los que no… algo predeterminado para poder empezar ya.»
- [Ángel] «Hay que maquetar también esta parte… y no listas a lo pendejo gigantes.»
- [Claude] Un servicio con personas, salas o cirugías futuras no se quita sin antes moverlas; la app
  dice qué tiene.

## 18. Ancho de las columnas del tablero (10 de diciembre)

- [Ángel] «Las columnas de las salas se van adaptando dependiendo del viewport y se van comprimiendo
  o ensanchando. No debe ser así. Imagínate que tienes un hospital con 15 salas: vas a terminar con
  una columna de 1 centímetro, saturada de texto y con un chingo de colisiones. Debes ajustarla a un
  tamaño seguro de amplitud para que salga bien el texto, y en dado caso que se pase de eso, debe de
  haber un scroll lateral. No quiero barras de scroll visibles: la barra únicamente aparece cuando
  se mueve hacia lateral y desaparece cuando se termina de scrollear.»

## 19. Programación oficial (22 de diciembre)

- [Ángel, 22-dic] «la programación oficial… regularmente esa se imprime por día, pero también se podría
  imprimir por semana, la programación oficial del día siguiente regularmente se libera a las 2 pm… la
  programación de la jornada acumulada sale el viernes a las 2 a 3 pm y esta programación incluye
  sábado, domingo y lunes».
- [Ángel, 22-dic] Aprobó la maqueta «Programación oficial» (pantalla y los dos PDF: un día y jornada
  acumulada).
- [Claude, aceptado con la maqueta] Copia inmutable por día y versión; «Sacar versión 2» solo del día
  que cambió, con lo cambiado marcado para que se entienda en blanco y negro; anestesiólogo opcional
  por sala y turno que no crea versión; aviso a las 14:00 dentro de la app; lo que falta se señala y no
  bloquea; con festivos, el último día hábil libera hasta el siguiente hábil incluido.
- [Ángel, 23-dic, decidido] Si después de liberar solo cambia la cama, no cuenta como cambio ni pide
  versión 2: la cama actual sale en la siguiente impresión, igual que el anestesiólogo. (Pasar de
  externo a cama o al revés se trata igual.)
- [Descartado] «Publicar día» en Mi servicio: liberar deja publicado el día de todos los servicios.
- [Ángel, 25-dic] Liberar la programación con fácil acceso; de las tres opciones de la maqueta (franja
  arriba, botón en la barra, o menú y campana) eligió «Franja arriba».
- [Claude, aceptado con la maqueta] Dos toques; atrasada cuando ya empezó el día sin liberar; la franja
  sustituye al aviso de las 14:00 y no tiene «×».
- [Ángel, 25-dic] Enlace público de la programación del día: de las dos versiones de la maqueta eligió
  «Con nombre completo».
- [Claude, aceptado con la maqueta] Un enlace para los días que se liberan juntos; enseña la última
  versión liberada y avisa si hay cambios sin decir cuáles; sin NSS, edad, agregado ni diagnóstico.
