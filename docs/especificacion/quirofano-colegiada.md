# Especificación · Modo colegiado de Quirófano (borrador 5, 9-dic-2026)

**Estado: aprobado por Ángel para construir (11-dic-2026); ver `quirofano.md`.** Desde el 19-dic-2026 el
reparto (§3–§6: horas, «propuesto» por horas, arrastre en el tablero colegiado, panel de la junta) lo
reemplaza la **mesa de la colegiada** por espacios: `quirofano-colegiada-mesa.md`. El origen de cada punto está
en `docs/especificacion/origen/colegiada.md` (etiquetas [Ángel], [Aceptada], [Claude], [No se habló]).
Aquí, lo que no salió de Ángel va marcado **(por confirmar)**.

Depende de: salas y turnos del hospital (Quirófano, etapa de configuración), «programar» del servicio
(mismas piezas de cirugía y hueco) y el módulo de **Acceso** (entrada con nombre y PIN, grupos de
usuarios).

## 1. Qué es

Dos vistas de Quirófano:

- **Mi servicio**: las cirugías del servicio, en sus salas y en las colegiadas.
- **Colegiado**: todas las salas del hospital con lo programado por todos los servicios.

La colegiada es un ciclo semanal: los servicios cargan su propuesta, la junta la ajusta, el moderador
la cierra y queda autorizada, con sus compromisos y su acta. Sirve para evitar suspensiones.

## 2. Personas y permisos

| Quién | Cómo entra | Qué hace en modo colegiado |
|---|---|---|
| **Moderador** (el jefe dueño de la plataforma, de fábrica; además el jefe de quirófano o de anestesiología; puede haber varios) | Cuenta, contraseña y huella | Todo: configura el ciclo, mueve cualquier cirugía, palomea asistencia, anota compromisos, cierra, imprime el acta, cambia después del cierre |
| **Jefe del servicio** y su suplente | Cuenta, contraseña y huella | Carga y mueve lo de su servicio durante la carga preliminar; ve todo |
| **Médicos de la colegiada** (jefe o encargado de programación de otro servicio) | Nombre y PIN | Igual que el jefe, para su servicio. Si su servicio está en Argus, ven y tocan solo lo que su jefe ya subió. No ven Piso |
| **Asistentes** (enfermería, almacén, banco de sangre, otros no quirúrgicos) | Nombre y PIN | Ven el tablero y sus compromisos; no marcan nada |
| Médicos de base y residentes del servicio | Nombre y PIN | Ven el modo colegiado; no cargan ni mueven |

- **Quién ve de qué paciente es** (nombre, edad y NSS): su servicio y quien modera. Los demás ven la cirugía sin
  esos datos.
- **Lo subido (Ángel, 29-dic-2026; 1463):** un médico de la colegiada ve y toca lo que el jefe de su servicio ya
  subió. Si el jefe la coloca directo en la mesa, cuenta como subida mientras conserve ese lugar; si la quita sin
  haberla subido, se oculta otra vez. Lo programado en una sala propia, desde «Mi servicio», no cuenta. Quien
  modera ve los requisitos, los cambia o la adelanta cuando ya se subió o ya tiene lugar en la mesa. Subir y
  quitar de la colegiada es del jefe.
- El **directorio de la colegiada** guarda a médicos de la colegiada y asistentes con nombre, cargo y
  servicio. Se dan de alta una vez; se pueden dar de baja. Lo administran el moderador y el jefe.
- El catálogo de **servicios del hospital** (Cirugía general, Ginecología, Almacén…) se configura
  junto con el directorio; cada servicio lleva nombre, abreviatura y color, y si programa o solo
  asiste. Viene precargado y editable con las especialidades quirúrgicas (Angiología, Oftalmología,
  Urología, Neurocirugía, Otorrinolaringología, Maxilofacial, Cirugía plástica, Cirugía pediátrica,
  Oncología quirúrgica, Cardiotórax, Coloproctología, Ginecología, Cirugía general, Traumatología y
  Ortopedia, Endoscopia).
- **La abreviatura identifica** (única en el hospital, 2 a 4 letras); el color solo ayuda. Paleta de
  12 colores asignada sola; con más de 12 servicios se repite color, nunca entre los que comparten
  sala ese día. El tablero tiene «Resaltar mi servicio» (lo propio a color, lo demás en gris).
- La lista de pacientes «Listos para programar» solo la ve el servicio dueño de la plataforma.

## 3. Salas, turnos y reparto

- Salas del hospital: cantidad y nombre configurables.
- Turnos de fábrica, editables: matutino 08:00–14:00, vespertino 14:00–20:30, nocturno 20:30 en
  adelante, jornada acumulada (sábados y domingos) con los mismos tres turnos y horarios que entre semana.
- **Reparto**: cada sala × turno × día es *de un servicio* o *colegiada*. Semana tipo y excepciones
  por fecha.
  - Sala propia: su servicio programa directo en cualquier momento del ciclo (también durante la
    junta y después del cierre), sin pasar por la junta.
  - Sala colegiada: lo que se carga nace **propuesto** y se autoriza al cierre.
- **Huecos sin usar** de una sala propia: de fábrica quedan «disponibles»; cualquier servicio los
  pide en la carga preliminar como en una sala colegiada (propuesta hasta el cierre). Cada sala
  tiene el interruptor **«No se ofrece»**.
- **Preparación de sala** entre cirugías: 45 minutos de fábrica, editable; admite 0 con el aviso «No
  se recomienda dejarlo en 0».

## 4. Regla de oro: nada se encima

- Cada cirugía ocupa una sala de una hora de inicio a una hora de fin estimada (inicio + duración).
- En una misma sala no puede existir otra cirugía cuyo horario se encime. Lo impide la base de datos;
  si dos personas toman el mismo tramo a la vez, entra una y la otra recibe «Ese horario se acaba de
  ocupar».
- Caben las que quepan en el turno mientras no se pisen.
- Solo avisan, no bloquean: menos del tiempo de preparación de sala entre dos cirugías; terminar
  después del fin del turno.
- El moderador puede soltar una cirugía en cualquier lugar. Si cae sobre un horario ocupado, la app
  pregunta «Intercambiar las dos» o «Recorrer las siguientes»; al terminar nada queda encimado.
- Mover una cirugía es una sola operación: o queda en el lugar nuevo o se queda donde estaba.

## 5. El ciclo semanal

Configuración (moderador): día y hora de la junta (de lunes a viernes; de fábrica jueves); cuándo se
abre la carga preliminar; rango que cubre (de fábrica la semana siguiente completa, de lunes a
domingo; editable); hora de corte de la carga; hora límite para cerrar. Lo normal es una junta por
semana; se puede configurar más de una, cada una con su rango.

Al elegir el día de la junta se ofrece cubrir **los siete días que siguen**, aunque crucen dos semanas
(junta en jueves: de viernes a jueves). Lunes a domingo sigue igual para quien no lo cambie. Lo ya
abierto o cerrado no se mueve: la colegiada que sigue empieza después del último día repartido, sin
empalmarse y sin dejar días sin cubrir. Si una semana de la mesa toca dos colegiadas, cada día sigue
la fase de la suya. [Ángel, 27-dic-2026]

**Copia guardada.** De cada colegiada se guarda sola UNA copia, a las 23:59 del último día que cubre,
en la hora de su hospital, con cómo quedó al final; aunque nadie la haya cerrado, liberado ni impreso.
Ya no cambia ni se borra. Se consulta en «Colegiadas anteriores» (el reloj junto a los ajustes; en el
teléfono, en «Más opciones»), solo para leer. La ve quien ve la mesa, con lo mismo que ya ve en ella:
los nombres, según la regla de la mesa, y las alergias, solo las de su servicio. [Ángel, 27-dic-2026]

| Momento | Empieza | Quién mueve | Estado de las cirugías |
|---|---|---|---|
| **Carga preliminar** | Sola, el día configurado | Cada servicio lo suyo; el moderador todo | Propuestas |
| **En sesión** | Sola, a la hora de la junta | Solo el moderador | Propuestas |
| **Cerrada** | Cuando el moderador toca «Cerrar colegiada» | Solo el moderador, con motivo; queda marcado «cambio posterior» | Autorizadas |

- Controles manuales del moderador: abrir antes, adelantar o retrasar la junta, y **pausar por
  tiempo indefinido** (las semanas en pausa no abren ciclo; las salas colegiadas quedan sin
  autorizar hasta reanudar).
- Si el moderador no cierra: la carga queda congelada y la app le avisa; nada se autoriza solo.
  - **Pendiente para la sesión de Telegram:** el aviso de junta sin cerrar irá también por Telegram
    cuando se construya Telegram (hoy sale dentro de la aplicación).
- Todo cambio queda registrado con quién, cuándo y de dónde a dónde, y se ve en vivo en todas las
  pantallas.
- Al iniciar la junta, el primer paso del moderador es **«Revisar compromisos de la sesión pasada»**:
  marca cada uno cumplido o no cumplido. Nadie más los marca. Queda en el acta.
- Suspendidas de la semana pasada: salen solas las del servicio dueño de la plataforma (las registra
  en la app); de los demás servicios, el moderador puede anotar una a mano.
  - **Decidido por Ángel (16-dic-2026):** jefe y suplente pueden quitar del concentrado una cirugía
    suspendida, no solo las que esperan fecha (ya construido).

### 5.1 Cambios después del cierre

- Sala propia: sin trámite (§3).
- Sala colegiada: el servicio toca **«Solicitar cambio»** (mover, cancelar o agregar en un hueco
  libre) con motivo. Al moderador le llega para **aprobar o rechazar con un toque**; el rechazo lleva
  motivo de un toque (sin hueco, afecta a otro servicio, falta material, otro).
- **Decidido por Ángel (16-dic-2026):** con su «agregar» pendiente, el paciente de la cola sale «Ya
  solicitado» y la base impide pedirlo otra vez hasta que el moderador conteste (rechazada → se pide).
- El moderador también cambia directo, con motivo.
- Todo queda marcado «cambio posterior», se avisa a los servicios afectados y se imprime un
  **«Anexo al acta»** con los cambios.

## 6. Pantallas

### 6.1 Tablero colegiado (todos)

- Dos vistas, siempre disponibles, como un calendario: barra propia con flechas de anterior y
  siguiente, título del periodo y un control grande **Semana | Día**:
  - **Semana completa** (la de entrada en computadora): todos los días del rango y todas las salas a
    la vez, con cada cirugía en compacto (hora, abreviatura del servicio, paciente). Tocar un día o
    una cirugía lleva al detalle. El moderador puede arrastrar de un día a otro.
  - **Día**: columnas de salas y filas de turno, con las cirugías en su horario y todo su detalle.
  - En teléfono: la semana es una lista por día que se despliega; el día, sala por sala.
- **Ancho seguro de columna**: las columnas del tablero (salas en la vista de día, días en la de
  semana) no se comprimen con la pantalla ni con el número de salas; tienen un ancho mínimo en el
  que el texto se lee. Si no caben (un hospital con 15 salas), el tablero se desplaza de lado por
  dentro, con la columna de turnos fija. Las barras de desplazamiento no se ven: aparecen solo
  mientras se desplaza.
- Cada cirugía: hora y duración, servicio (color y abreviatura), paciente, operación, cirujano,
  marcas (propuesta / autorizada, material, sangre, compromiso pendiente, cambio posterior).
  - **Ángel, 17-dic (QC1):** «el evento tiene un chip de un color del servicio, pero el evento global
    debe ser del color del estado». El evento: programada (también autorizada o en sala propia)
    pizarra, propuesta morada, operada verde; el servicio, un chip con su abreviatura sobre su
    color. Leyenda «Colores» en Filtros (con suspendida, cancelada y «Libre»).
  - **Ángel, 18-dic (QT1, 1141):** suspendidas y canceladas de hoy y días pasados atenuadas en su
    lugar, con el chip del servicio, igual que en «Mi servicio»; «Libre» azul grisáceo.
- Dueño de cada tramo a la vista («Ortopedia», «Colegiada», «Disponible», «No se ofrece»).
- Filtros: servicio, usuario («mis cirugías»), sala, día. Huecos libres resaltados.
- Encabezado con el momento del ciclo («Carga preliminar · la junta es el jueves 12:00»).

### 6.2 Agregar o mover una cirugía

- Tocar un hueco libre o «Agregar cirugía». Quien tiene censo elige de sus pacientes listos para
  programar; los otros servicios llenan el formulario corto: paciente, NSS y agregado, edad, diagnóstico,
  operación, cirujano, duración estimada, material sí/no y cuál, sangre sí/no.
- **Sangre**: si la cirugía requiere sangre se captura **cuántos paquetes** (1 · 2 · 3 · 4 de un
  toque; «Otro» hasta 10) y el **tipo de sangre** (grupo y Rh: O+, O−, A+, A−, B+, B−, AB+, AB−). El
  tipo es obligatorio; si aún no se conoce se marca «Sin tipificar» y la cirugía lo muestra como
  pendiente. Para pacientes del servicio se precarga del expediente si ya está. Se ve en el tablero
  («Sangre 2 · O−»), en el detalle, en el acta y en el enlace público (con su botón de copiar).
- Diagnóstico y operación con el buscador de Piso, sin cambios: se escribe («fractura húmero»), salen
  al instante las opciones que traen esas palabras, se elige el código (CIE-10 para el diagnóstico,
  CIE-9 para la operación) y aparte, si se quiere, el complemento (decisión de Ángel, 18-dic: se
  guardan código y complemento; ver quirofano.md, «Código y complemento»). Catálogos
  CIE-10 y CIE-9 completos, uno solo para toda la app (Piso incluido), con los sinónimos de
  ortopedia que ya existen.
- La app propone el primer horario libre del tramo; se puede cambiar la hora. El día se muestra en
  columnas por sala con sus bloques de horas, igual que el tablero.
- Mover: arrastrar y soltar; «Mover a…» abre un mini tablero de salas y horas donde se toca el
  lugar, con los huecos sugeridos resaltados. No se limita a los sugeridos.

### 6.2 bis Cirugías pendientes del médico de la colegiada (decidido por Ángel, 17-dic-2026)

Maqueta aceptada «Mis cirugías, colegiada» (construida en E4K, migración 1121).

- El médico de la colegiada entra a su **inicio** (en `/colegiada`): el ciclo, «Anotar cirugía»
  (principal), «Abrir tablero colegiado», la tira «Anota · Arrastra · Elige la hora», sus
  **«Pendientes de programar»** (ordenables: más días esperando, más recientes, más largas; los días
  en naranja de 15 a 30 y en rojo de más), lo de su servicio **«Ya en el tablero»** y «Mi acceso».
  Al tocar una pendiente: su detalle con «Programar en el tablero», «Editar» y «Quitar» (con
  confirmación y «Deshacer»).
- **«Anotar cirugía»**: embudo de tres pasos SIN fecha (paciente; diagnóstico y operación; detalles)
  con los campos del formulario corto. Al guardar: «Anotada» con «Anotar otra» (conserva el
  cirujano y cuenta las de hoy), «Ir al tablero» y «Volver al inicio». El mismo embudo edita.
- **NSS: 10 dígitos obligatorios; el 11.º (verificador) opcional y comprobado** (Ángel, 17-dic;
  regla única de Quirófano en `lib/dominio/quirofano/nss.ts`: «n de 10 dígitos» → «NSS completo»
  o «Verificador correcto»; si no cuadra, «El dígito verificador no coincide; revisa el número» y
  no deja guardar; se guardan solo los 10). **El agregado calcula la edad** (reglas del ingreso de
  Piso). También en el formulario corto del tablero; lo revisa también la base.
- La lista es **por servicio del hospital**: todos sus médicos de la colegiada ven y editan las
  mismas. El **moderador** ve las de todos los servicios, solo para consultar (cajón
  «Pendientes» del tablero).
- **Tablero**: cajón «Mis pendientes (n)», discreto como «Por programar» de «Mi servicio» (se quita
  al empezar a arrastrar). Arrastrar a un hueco → hoja corta (lugar, hora de inicio que propone el
  primer momento libre, duración, avisos) → queda en el tablero con «Deshacer». En teléfono: tocar
  la pendiente → «Elegir hueco» → tocar el hueco. Su tramo propio queda programado; «Colegiada» y
  «Disponible», propuesta según la fase (las mismas reglas que el formulario corto: nada se encima,
  «No alcanza el tiempo quirúrgico para esta cirugía», «Ese tramo es de otro servicio»); después
  del cierre, en sala colegiada, se pide al moderador con motivo.
- Una cirugía de su servicio ya acomodada tiene **«Regresar a mis pendientes»** (vuelve sin fecha,
  con sus días de espera). Una pendiente que no se programa se queda para la siguiente colegiada:
  sin caducidad.

### 6.3 Panel del moderador (solo en sesión y después)

- A un lado el tablero, con arrastrar y soltar; al otro tres listas: **Asistentes** (directorio con palomita de presente),
  **Compromisos** y **Pendientes del ciclo anterior**.
- Compromiso: quién (persona o servicio del directorio), a qué (texto corto; rápidos: «Material
  listo», «Sangre disponible», «Cama de terapia», «Equipo», «Personal»), para cuándo (de fábrica la
  fecha de la cirugía) y de qué cirugía (opcional: puede ser general).
- Botón **«Cerrar colegiada»**: resume cuántas cirugías quedan autorizadas, cuántos compromisos y
  quiénes asistieron, y pide confirmar.

### 6.4 Compromisos (todos)

- Lista por responsable y por fecha; cada uno «Pendiente», «Cumplido» o «No cumplido» (lo marca el
  moderador al revisar en la junta siguiente).
- La cirugía muestra sus compromisos en el tablero y en la vista del servicio.

### 6.5 Acta (PDF)

1. Encabezado con la identidad de la unidad, fecha y hora de la junta, semana que cubre, moderador.
2. Asistentes: nombre, cargo, servicio.
3. **Tablero de la semana**: por día, sala por sala y turno por turno, cada cirugía con hora,
   paciente, NSS, diagnóstico, operación, cirujano y servicio.
4. Compromisos: responsable, compromiso, fecha, cirugía.
5. Pendientes del ciclo anterior y qué pasó con ellos.
6. Renglones de firma, uno por presente.

Se imprime y se firma a mano. La app guarda el archivo del acta tal como se generó (como el censo
de cada día) y, opcional, la foto del acta firmada.

### 6.7 Enlace público de la programación (solo lectura)

- **Siempre el mismo enlace y el mismo QR** (1415, 26-dic-2026), sin cuenta ni clave, con la misma pieza y
  la misma hoja que el de la programación (1394). Enseña las semanas autorizadas que no han terminado;
  si hay más de una, abre la primera y se elige la otra. Antes del cierre dice «La colegiada de esta
  semana aún no está autorizada» y no muestra nada. Después muestra el tablero autorizado (semana y día) y
  sus cambios posteriores resaltados con fecha y hora.
- Sirve de hoja de referencia para capturar a mano en el sistema institucional: **botón de copiar en
  cada dato** (nombre completo, NSS, edad, diagnóstico, código CIE-10, operación, código CIE-9,
  cirujano, sala, fecha, hora, duración) y «Copiar todo» por cirugía. Palomita «Ya lo capturé» por
  cirugía, guardada solo en ese equipo.
- La app no llena ni envía nada a ningún sistema del IMSS.
- El moderador lo comparte, lo apaga, lo enciende o lo cambia por otro. Apagarlo y encenderlo no lo cambia.
  Al cambiarlo, el anterior y su QR dejan de servir y hay que repartir el nuevo: se dice ahí mismo. No
  aparece en buscadores. La app todavía no lo manda a nadie.
- **Al quitar a alguien del directorio,** «Cambiar también el enlace» sale marcado y se puede desmarcar.
- **La página abierta se comprueba sola** cada 20 segundos: se tapa al apagarlo o cambiarlo, al terminar la
  semana, a los 2 minutos sin red y al salir de ella; al volver sigue donde se estaba.
- **Dos moderadores o repetir sin respuesta:** se compara con lo que cada quien veía; si ya cambió, no se
  toca nada y se dice cómo quedó, quién y cuándo. Repetir contesta como la primera vez.
- Los enlaces de una sola semana, repartidos antes, sirven hasta que termina, mientras el fijo no se apague
  ni se cambie.
- **Decidido por Ángel (16-dic-2026):** si el moderador apagó el enlace, cerrar no lo enciende: el
  resumen dice «El enlace está apagado» y ofrece «Encender enlace». Si nunca se apagó, se crea.

### 6.6 Configuración (moderador)

**Colegiada** (lista de ajustes): día y hora de la junta · apertura de la carga · rango que cubre ·
otra junta · pausa · moderadores · directorio (servicios y personas, con su correo o Telegram para el
envío del enlace) · enlace público (compartir, apagar, cambiar; envío automático, cuando exista).

Configuración tiene cuatro pestañas: Colegiada · Salas y turnos · Personas · Servicios.

**Personas** (un solo panel, una sola lista)

- Disposición lista y editor, como Salas: a la izquierda las personas (buscador, filtros por servicio
  y papel, iconos de por dónde reciben el enlace y estado de acceso); a la derecha todo lo de la
  persona elegida: nombre, cargo, servicio, papel (médico de la colegiada o asistente), moderador,
  enlace público por correo, Telegram, ambos o ninguno (con el dato de contacto; si falta, lo dice),
  acceso y quitar. En teléfono, tocar una persona abre su pantalla con «Atrás».
- Resumen arriba: cuántas personas, cuántas programan y asisten, a cuántas les llegará el enlace por
  cada vía («Para cuando se mande el enlace: N por correo, N por Telegram»; hoy no sale ningún mensaje) y
  cuántas tienen un dato faltante. Agregar una persona o varias pegando una lista.
- Los moderadores entran con cuenta, contraseña y huella; los demás con nombre y PIN (lo da el
  módulo de Acceso, igual que el restablecimiento del PIN).
- Un servicio que solo asiste no puede tener médicos que programen.

**Servicios**

- Dos grupos: **Especialidades que operan** y **Servicios de apoyo que asisten** (Anestesiología,
  Enfermería quirúrgica, CEyE, Banco de sangre, Almacén, Terapia intensiva y otros).
- Vienen de fábrica ya marcados; la primera vez el moderador solo desmarca los que su hospital no
  tiene y agrega los que falten. Después se pueden agregar, quitar y editar (nombre, abreviatura
  única, color, si opera o solo asiste).
- No es una lista larga: casillas compactas por grupo.

**Salas y turnos**

- Salas del hospital: agregar, renombrar y **quitar**. Quitar la desaparece por completo de la
  configuración y de las vistas; si tiene cirugías programadas a futuro no se puede y la app lo dice
  («tiene N cirugías programadas; muévelas o cancélalas primero»). Las cirugías pasadas conservan el
  nombre de la sala en su historial. Tablero, «Mover a», acta y enlace público se adaptan al número
  de salas.
- Turnos del hospital, con horarios editables (§3) y la preparación de sala.
- Disposición: lista angosta de salas a la izquierda, siempre a la vista, y editor ancho de la sala
  elegida a la derecha; en teléfono, tocar una sala abre su pantalla con «Atrás».
- Lo primero del editor de cada sala: **«¿Esta sala es fija de un solo servicio?»**
  - **Sí** → se elige el servicio. Toda la semana tipo queda de ese servicio. También la jornada
    acumulada (fin de semana); prestarla un día es una excepción por fecha. «Ofrecer los huecos
    libres a otros servicios» arranca apagado y se puede encender (no es bloqueante).
  - **No** → **«¿Qué servicios pueden usarla?»**: «Todos (colegiada)» o una lista de servicios
    elegidos. En la semana tipo cada casilla solo admite esos servicios, «Colegiada» (entre los
    permitidos) o «Sin turno»; y solo esos servicios pueden cargar o pedir huecos en ella.
- Por sala: qué turnos opera (matutino, vespertino, nocturno, jornada acumulada). Un turno apagado
  sale «Sin turno».
- Reparto por sala: semana tipo, día × turno, cada casilla de un servicio, «Colegiada» o «Sin
  turno»; excepciones por fecha (fecha, turno, a quién o «cerrada», motivo).
- Por sala: «No se ofrece a otros servicios».

## 7. Encaje con «Mi servicio» y con Piso

- Los pacientes hospitalizados del servicio se programan directo y pasan a «Programado» de
  inmediato, también si caen en sala colegiada; no llevan marca «por autorizar». La colegiada sirve
  sobre todo para consulta externa.
- Si el moderador mueve en la junta a un paciente hospitalizado, la app le recuerda antes de mover:
  «Este paciente lleva N días hospitalizado y está en la cama X. ¿Desea moverlo?». Vale para todo
  servicio que use Piso.
- Un moderador que no es del servicio no ve la lista de pacientes listos de ese servicio.
- En la ficha se nombra como siempre: día, turno y hora.
- Las reglas de programar del servicio (protocolo, «no apto», grave, camino 2) no cambian; los otros
  servicios no tienen esas reglas porque no usan Piso.

## 8. Fuera de alcance

- Conexión con PHEDS, INDOQ u otro sistema del IMSS.
- Firma del acta en pantalla.
- Ocultar datos del paciente entre servicios.
- Que los otros servicios usen Piso.

## 9. Preguntas abiertas

Ninguna por ahora.
