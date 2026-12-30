# Especificación · Tablero de programación del servicio (borrador 1, 10-dic-2026)

**Estado: aprobado por Ángel para construir (11-dic-2026); ver `quirofano.md`.** Origen:
`docs/especificacion/origen/programacion-del-servicio.md`, `origen/quirurgico.md`,
`docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md` y `origen/fallas-de-fondo-6-dic.md`.
Lo que no salió de Ángel va marcado **(por confirmar)**. El modo colegiado está en
`quirofano-colegiada.md`; aquí solo lo del servicio.

> **El tablero por horas se retiró (dic-2026).** «Mi servicio» va por bloques: manda
> `quirofano-mi-servicio.md`. De aquí siguen vigentes las colas, la consulta externa y los catálogos.

## 1. Qué es

La pantalla del jefe para programar las cirugías de su servicio: a un lado las colas «Por programar»
y al otro el tablero de sus cirugías por día, semana y mes. Solo el jefe y su suplente dan fecha.

## 2. Personas

| Quién | Qué hace |
|---|---|
| Jefe y suplente | Programan, mueven, desprograman, publican, imprimen |
| Médicos de base | Mandan pacientes de consulta externa a la cola; ven el tablero; meten urgencias; «programar sin protocolo / de urgencia» según el 6-dic |
| Residentes | Ven el tablero y la hoja del día |

## 3. Colas «Por programar»

Dos colas separadas, en pestañas, más las suspendidas:

- **Piso**: entran solos al quedar «Listo para programar». Cada renglón: cama, días de estancia,
  edad, reloj de cadera si aplica, diagnóstico, operación, médico tratante, material («Material
  solicitado» con quién y cuándo), sangre (paquetes y tipo), avisos del protocolo (analíticas
  anormales, «Sin protocolo completo»). Orden sugerido: cadera con reloj → mayor estancia → niños y
  adultos mayores; el jefe reacomoda.
- **Consulta externa**: las solicitudes de los médicos. Cada renglón: días esperando (semáforo al
  acercarse a 20 días hábiles), grupo de incapacidad (riesgo de trabajo · enfermedad general ·
  prolongada · sin incapacidad) con días desde su inicio, prioridad que marcó el médico, quién lo
  mandó, diagnóstico, operación, material, sangre, ambulatoria o con ingreso, y vigencia del
  protocolo («Vence VPA en 12 días»). Orden sugerido: riesgo de trabajo y prolongados → enfermedad
  general → sin incapacidad; el jefe reacomoda.
- **Prioritaria de la jefatura** (Ángel, 29-dic; 1495): el jefe o su suplente la marca y la quita en el detalle de la solicitud,
  en «Solicitudes». Al marcarla sube sola al principio de consulta externa (Piso sigue antes); si después el jefe la acomoda a mano,
  queda donde la puso. En «Solicitudes» lleva «Prioritaria · Jefatura» y hay un filtro «Prioritarias». La prioridad que puso el
  médico va aparte, como «Prioridad del médico»; en «Mis solicitudes» la marca de la jefatura no sale.
- **Ordenar y filtrar dentro de la cola:**
  - Piso: por días de estancia (de más a menos o al revés), además del orden sugerido.
  - Consulta externa: filtros **RT** y **EG** (sin ninguno marcado se ven todos; no hay filtro
    «Todos», «Prolongadas» ni «Sin incapacidad»); ordenar por días de incapacidad y por tiempo
    esperando fecha desde que el médico lo mandó (de más a menos o al revés). El contador de espera
    corre mientras no tenga fecha.
- **«Solicitudes» de jefatura, selector «Médico de base»** (Ángel, 26-dic): «Todos», «Mis solicitudes» y todos los médicos de base activos del servicio con cuántas solicitudes tiene cada uno, aunque sean 0; también quien ya mandó y hoy está de baja. Cuenta con los demás filtros puestos y lo cargado; los del mismo nombre llevan la matrícula. Reemplaza a los chips.
- **«Solicitudes», menú «Protocolo»** (Ángel, 29-dic; también en «Mis solicitudes»): Todos, Por vencer (algún estudio vence en 30 días o menos), Vencido (alguno ya venció o vence antes de su cirugía) e Incompleto (falta uno: lo pidieron de nuevo al suspenderla, o ya está internado y en Piso no hay uno vigente), con cuántas hay de cada uno con los demás filtros puestos. Reemplaza a «Vigencia por vencer». Una solicitud puede salir en más de uno; las operadas y cerradas, en ninguno.
- **«Material · sangre»** (Ángel, 29-dic): un renglón para cada uno, siempre con su nombre: «Material: no requiere», «Sangre: no requiere».
- **Suspendidas por reprogramar**: con su causa y qué falta; se reprograman sin volver a capturar.

## 4. Solicitud de consulta externa (médico de base, con su nombre y PIN)

Formulario corto, lista de ajustes:

- Paciente: NSS y **agregado** (obligatorios), nombre, edad y **dos teléfonos de contacto** (Ángel,
  29-dic; 1490): el primero es obligatorio y el segundo puede ir vacío. Se guardan los 10 dígitos, sin
  la clave del país. Administrativo los usa para llamarle. También se ven,
  y se tocan para llamar, al abrir el detalle de la solicitud, en «Solicitudes» y en «Mis solicitudes»
  (Ángel, 30-dic); en la lista, no.
- **Observaciones para la jefatura** (Ángel, 29-dic; 1494), al final: opcional, hasta 500 letras. Las lee la jefatura al abrir el
  detalle de la solicitud, y quien la mandó en «Mis solicitudes». El proveedor no las ve: lo del material se escribe en Material.
- Diagnóstico (buscador CIE-10) y operación planeada (buscador CIE-9): código del catálogo y
  complemento opcional del médico (ver quirofano.md, «Código y complemento», 18-dic).
- Material de osteosíntesis: sí/no; si sí, se elige una **plantilla por cirugía** (p. ej. «DHS») que
  trae sus renglones con clave del catálogo y cantidad, ajustables; o se arma a mano buscando en el
  catálogo. Sangre: paquetes y tipo.
- Incapacidad: sí/no; tipo (riesgo de trabajo · enfermedad general); fecha de inicio. **«Prolongada»
  la calcula la app**: más de 100 días desde el inicio, sea riesgo de trabajo o enfermedad general;
  el médico no la marca. En compacto se ve como una píldora **«RT»** o **«EG»**, cada una con su
  color; al pasar de 100 días la misma píldora se pone **roja**. No se escribe «prolongada»; los
  días se ven en el detalle.
- Prioridad: prioritario o puede esperar. Ruta: ambulatoria o con ingreso.
- **Protocolo**: tres puntos, cada uno con palomita y **su fecha**: laboratorios, valoración
  preoperatoria (apto) y valoración preanestésica (apto). Queda registrado que el médico lo declaró.
  No se piden radiografía de la lesión, tele de tórax ni electrocardiograma: se dan por hechos si el
  médico ya lo mandó y ya hay valoraciones.
- **Archivos** (opcional): PDF o captura por cada punto. Mensaje fijo: «Se recomienda ampliamente
  subir el documento o una captura para corroborar el protocolo si hiciera falta».
- Solo se puede enviar con el protocolo completo y vigente; lo que falta o está vencido se dice en
  llano. No se aparta fecha a un incompleto.
- **La fecha palomea el estudio** (Ángel, 26-dic): al ponerla queda palomeado y al borrarla se quita; quitar la paloma borra la fecha, y tocarla vacía lleva a poner la fecha. Una vencida o futura se avisa igual.
- Vigencias de fábrica para consulta externa, configurables por el jefe: valoración preoperatoria 6
  meses, preanestésica 3 meses, laboratorios 3 meses. Son más largas que en Piso (laboratorios 30
  días) porque son pacientes programados, no hospitalizados; la de Piso no cambia.
- El médico ve sus solicitudes y su estado (en cola, programada con fecha, suspendida).
- **Comprobante del paciente** (Ángel, 29-dic; 1491): al mandar la solicitud, el botón principal es «Imprimir comprobante»: una
  media carta con el hospital y el servicio, el paciente, la cirugía como la escribió el médico, quién la solicitó y qué día.
  Sin número de afiliación ni diagnóstico, y dice que no es una fecha de cirugía. Su código QR abre la entrada del paciente de
  Administrativo (1483), donde revisa si ya tiene fecha tentativa; si el hospital aún no abre esa dirección, sale sin código. Se
  vuelve a imprimir desde «Mis solicitudes» mientras la cirugía siga pendiente. Lo imprimen quien la mandó y la jefatura, y cada
  impresión queda en la bitácora.
- **«Mis solicitudes»** (Ángel, 26-dic): en la computadora (640 o más de ancho) es la misma tabla, los
  mismos filtros y el mismo panel que «Solicitudes» de la jefatura, sin el médico, con «Nueva
  solicitud» y, bajo el estado, lo que necesita del médico. En el teléfono, en grupos (Necesita algo
  de ti, Con fecha, En espera, Terminadas); «Filtros y orden» ordena dentro de cada grupo. Es una
  sola pieza (`Concentrado`), no una copia. También enseña material, sangre, sala, historial y espera.
  Una fecha solo propuesta sale «En cola», sin la fecha.
- **Actualizar estudios** (Ángel, 26-dic; 1416): mientras no se opere, quien mandó la solicitud, desde
  «Mis solicitudes», o la jefatura, desde «Solicitudes», pone la fecha del estudio nuevo (Hoy, Ayer u
  otra) y su archivo, si lo tiene. Se pueden varios en un solo «Guardar». A quien la mandó se le abren
  solos los que vencieron o se pidieron. La fecha no puede ser futura, anterior a la que había ni ya
  vencida. Agregar un archivo a la fecha que ya tenía: «La misma».
  - Primero se guarda la fecha y luego sube el archivo; si no sube, la fecha queda y se ofrece «Subir
    otra vez». Caben 3 archivos por estudio vigente; los de antes quedan en «Anteriores», con su fecha.
  - Se ve quién lo actualizó y cuándo, si no fue quien la mandó.
  - **Suspendida:** al suspender una de consulta externa se marca, si se quiere, qué estudio falta, junto
    a «Nota». Quien la mandó lo ve en «Necesita algo de ti». Al completarlo todo, la jefatura recibe un
    solo aviso en su tablero, que la abre para reprogramar; se quita solo al reprogramarla o
    retirarla. No se avisa de lo que la jefatura misma completó.
  - **Internada con protocolo:** los estudios se leen de Piso; aquí no se capturan.
  - **Dos personas:** si la otra puso una fecha más nueva, queda la suya y se dice; si no, se elige cuál.

## 5. Tablero del servicio

- **Diseño elegido: compacto con detalle al tocar.** La tarjeta de cada cirugía muestra hora,
  **nombre del paciente, diagnóstico y cirugía a realizar**, más colores e iconos (cama, material,
  sangre); todo lo demás se ve al tocar. El renglón de la cola: dos líneas como máximo.
- El detalle que se abre al tocar no se cierra al desplazar la página; se cierra al tocar fuera, con
  su botón o con Esc.
- Barras de desplazamiento delgadas, que solo aparecen mientras se desplaza y siguen el tema claro u
  oscuro.
- Arrastrar y soltar de la cola al tablero, con ratón y con el dedo; la tarjeta que se lleva se ve
  en la mano mientras se arrastra.
- En pantallas pequeñas no hay vista de mes: solo Día y Semana.
- Misma barra de calendario que el colegiado, con **Día | Semana | Mes**.
  - **Día**: las salas del servicio por turno (matutino, vespertino, nocturno), con cada cirugía.
  - **Semana**: días en columnas, salas del servicio y turnos en filas, y lo libre.
  - **Mes**: cada día con cuántas cirugías tiene (piso y externa) y cuánto tiempo queda libre;
    festivos y días sin quirófano marcados; tocar un día lo abre. Solo en pantallas grandes.
- **Solo el servicio**: el tablero muestra únicamente las salas del servicio (lo normal es una, con
  mañana, tarde y noche; crece a dos) y únicamente sus cirugías. No aparecen otras salas ni
  cirugías de otros servicios; eso es del modo colegiado, a un toque.
- Las cirugías del servicio que estén en una sala colegiada aparecen en un renglón aparte, «En sala
  colegiada», solo las propias, con su estado; ahí no se programa: para pedir tiempo en sala
  colegiada se va al modo colegiado.
- Cada cirugía: hora y duración, origen (piso con cama, o externa), paciente, operación, cirujano,
  material (sin pedir · solicitado · confirmado · no hay; en rojo si no está confirmado), sangre,
  estado («Programada», «Propuesta a la colegiada del jueves 10», «Cambió en la colegiada»).
- **Color de estado del evento (Ángel, 17-dic; QC1):** programada de piso azul y de consulta externa
  turquesa (como siempre); **operada** (cerrada como realizada, por QR o a mano) **verde**;
  **suspendida roja**; **cancelada roja y con el texto tachado**. El resultado se dice además con
  icono y burbuja («Operada», «Suspendida», «Cancelada»). Tokens `--color-cirugia-*` (claro y
  oscuro).
- **Suspendidas y canceladas en su lugar (Ángel, 18-dic; QT1, migración 1141):** suspender o
  cancelar libera el hueco (se puede programar otra ahí), pero **hoy y en días pasados** se siguen
  viendo **atenuadas en su lugar**: franja compacta en el borde de abajo de lo que haya ahí (la
  cirugía real manda y se ve completa; el «Libre» sigue tocable), o sola en su hora si su lugar ya
  no se dibuja. Suspendida roja con pausa; cancelada roja, tachada y con tache; «+N» si caen varias
  sobre una real. Al tocar: causa, qué falta, quién y cuándo, y «Reprogramar» (la suspendida). En
  días futuros no se ven. No cuentan para nada (encimarse, arrastre, hoja del día, publicación).
- **«Libre» azul grisáceo (Ángel, 18-dic):** token `--color-hueco-libre` (el verde es solo
  «operada»). Leyenda en «Más» → «Qué significa cada color».
- Nombre de la cirugía en toda la app: día + turno + orden u hora («3 de diciembre, turno matutino,
  primera hora»).

## 6. Programar

- Arrastrar un paciente de la cola al tablero, o «Programar» en su renglón: la app propone los
  primeros huecos (sala, día, hora) y se elige uno.
- La **duración la pone quien programa**, al programar; no viene de fábrica ni se pide en la
  solicitud. Hasta que se pone, el paciente no tiene tamaño en el tablero.
- Hoja de programar (lista de ajustes): fecha, sala, hora y duración, cirujano (de fábrica el
  tratante; aviso si está ausente o no es su día), material, sangre, notas. Regla de oro: nada se
  encima en la sala.
- Avisos que no impiden: pasarse del turno, menos preparación de sala, cirujano ausente, material sin
  confirmar, protocolo que vence antes de la fecha («Los laboratorios vencen el 3 de enero, antes de
  la cirugía»).
- **Cirujano ausente (Ángel, 30-dic; 1506): «quiero que sí deje, solamente que avise».** Al programar, al mover de
  día y al cambiar de cirujano, en «Mi servicio» y en la colegiada: «Dr. X está de vacaciones ese día y no tiene
  suplente. Considera conseguir uno para esa fecha.» Si ya tiene: «Su suplente es Dra. Y.»; el cirujano no cambia
  solo. El motivo de la ausencia lo leen la jefatura de su servicio y el propio médico; los demás, «no está ese día».
- Piso: reglas del 6-dic (bloquean protocolo incompleto o vencido, «no apto» y grave; única salida,
  «programar sin protocolo / de urgencia»). El paciente pasa a «Programado» de inmediato.
- **«Programar sin protocolo quirúrgico» (pedido 143; Piso 1509, Quirófano 1510).** El jefe o un médico de base lo deja en la
  ficha de Piso y el paciente entra a la cola de «Mi servicio», también si ya se operó y sigue «En evolución». Su renglón
  dice «Sin protocolo completo» y sus detalles, quién lo decidió y qué faltaba, sin motivo. No se vuelve a confirmar.
  Si falta elegir el material se programa y se avisa; si nadie ha contestado si esta cirugía lleva, su renglón y el aviso dicen
  «Falta decir si lleva material». Lo de la cirugía anterior no cuenta ni se toca: lo que se elige es de la que sigue. Una detención de Piso (piel, infección u otra) sí lo detiene, y si se puso grave después, su cirugía se pide como urgencia.
  Al programarlo no cambia su «En evolución» ni su cirugía anterior. La colegiada sigue pidiendo el protocolo completo.
  - Si ya se operó en este internamiento, su renglón dice «Segunda cirugía».
  - Desde la ficha se llega con `/quirofano?programar=<estancia>` (encuentra también a su suspendida) y, si está grave, con
    `/quirofano/urgencia?paciente=<estancia>`. La cola y la pantalla de programar siguen siendo de la jefatura.
- **Código al programar (Ángel, 18-dic: «Pedirlo al programar»; 1138).** Si a la cirugía de un
  paciente de Piso le falta el código CIE-9 de la operación (o la estancia no tiene CIE-10), la hoja
  lo pide arriba, antes de la fecha, con su complemento obligatorio; el texto de Piso es la búsqueda
  inicial y, al elegir el código, ya queda en el complemento (26-dic; quirofano.md). Sin ellos no se programa (lo impone la base). Si
  no falta nada, la hoja es la de siempre. Lo programado antes sin código no se inventa: el jefe lo
  ve en «N sin código» y lo completa ahí; no impide moverlo ni publicar.
- Sala propia: queda programada. Sala colegiada o hueco disponible de otro servicio: entra como
  propuesta al ciclo de la colegiada de esa semana (los hospitalizados quedan programados directo).
- Al terminar se ofrece el paquete de hojas (hoja quirúrgica, consentimiento, vale de material,
  hemoderivados) y la hoja del día en PDF.
- **Mover una cirugía ya programada es instantáneo**: se arrastra a otro turno o día y queda ahí,
  con su misma duración y sus mismos datos, sin abrir ninguna hoja (aviso breve con «Deshacer»). Si
  ahí se encima con otra, no se deja soltar y dice «No alcanza el tiempo quirúrgico para esta
  cirugía». La hoja de programar solo sale la primera vez (paciente sin fecha).
- Mover y desprogramar: solo fechas futuras; el mismo día solo cambia sala, hora u orden.

## 6 bis. Material de osteosíntesis

- **Regla vigente desde el 16-dic (sustituye a la del 10-dic de abajo para los pacientes de Piso).**
  Ángel: «necesito que al programar al paciente me dé la opción de agregar material de
  osteosíntesis, ya sea desde piso o desde el tablero de programación… sale en el tablero que este
  paciente no ocupa material de osteosíntesis. Pero si… en ese momento quiero agregarle un material,
  no me debe bloquear.»
  - En la hoja de programar de un paciente de Piso siempre está el renglón «Material de
    osteosíntesis» con su estado (No requiere · Sin contestar · Solicitado: nombre · Confirmado ·
    Sin existencia). El jefe y su suplente lo piden ahí con un toque («Sí requiere» y «¿Qué
    material?»; sin texto, «Material a medida») y se pide junto con programar. Si ya estaba pedido,
    «Cambiar» edita el texto. «No requiere» nunca bloquea. No hay «No» que borre un pedido.
  - Un «Detenido · Falta elegir el material» (Piso contestó «Sí» y no se entregó el vale) se destraba
    desde su detalle en el tablero: «Elegir material». El pendiente de Piso queda «Hecho · Material
    solicitado» y el paciente se puede programar.
  - La cola de consulta externa no cambia: su material se captura en la solicitud.
  - Base: `app.fn_pedir_material_simple` (0980); `app.material_de_estancia` dice además si la
    pregunta de Piso está contestada.
- ~~El material **se elige y se pide antes de programar**, no al programar: en Piso, al quedar listo
  para programar (pendiente de material y su vale), y en consulta externa, en la solicitud del
  médico. Programar es solo dar fecha.~~ *(Regla del 10-dic, sustituida el 16-dic por la de arriba
  para Piso; para consulta externa sigue igual.)*
- Catálogo precargado con claves y **plantillas por cirugía** con sus claves y cantidades (depende de
  los Exceles de contratos que entregará Ángel).
- En la hoja de programar, en las tarjetas y en el detalle, el material aparece en una línea: nombre
  de la plantilla (o «Material a medida») y su estado, **Solicitado** o **Confirmado**. El detalle
  completo, renglón por renglón, se abre aparte.
- Estados «sin pedir» y «no hay» no existen en la programación: una cirugía que requiere material y
  no lo tiene al menos solicitado **no se programa por el camino normal**; el paciente aparece en
  «Detenidos» con «Falta elegir el material» y acceso a pedirlo. La urgencia conserva su camino.
- **Hasta tres opciones de material** por cirugía (la primera obligatoria). Cada opción es una
  **plantilla**: un sistema completo con sus claves y cantidades y **el proveedor que lo trae**. El
  proveedor va ligado a la plantilla, no a la solicitud; nadie elige proveedor al pedir.
- Todos los proveedores confirman desde el principio su opción. El material queda «Confirmado» en
  cuanto esté confirmada la opción 1, o la siguiente en orden si la 1 no hay («Confirmado · opción
  2: DCS»). «Sin existencia», en rojo y con lo que falta, solo si ninguna quedó confirmada: la
  cirugía sigue programada y le llega aviso al jefe, que decide.
- También pasa a «Confirmado» cuando lo marca el jefe o su suplente, o cuando almacén cumple su
  compromiso en la colegiada. Queda registrado quién y cuándo.
- Si la cirugía cambia de fecha después de confirmada, el material regresa a «Solicitado» y el
  proveedor reconfirma.
- **Todo lo de material lo construye Quirófano** (catálogo, plantillas, proveedores, panel de
  solicitud y página del proveedor); Piso cambiará su vale de texto libre por el panel nuevo.

### Configuración de material (jefatura)

Proveedores · catálogo de claves · plantillas por sistema (nombre, proveedor, claves y cantidades),
con «Crear plantilla» y «Duplicar y ajustar».

### Panel de solicitud de material (el mismo en Piso y en consulta externa)

Opción 1, opción 2 y opción 3: en cada una se elige una plantilla y llega con claves, cantidades y
proveedor; se ajustan cantidades, se agrega una clave suelta, y se puede «Guardar como plantilla».
Al final se imprime el vale y el estado pasa a «Solicitado».

### Página del proveedor

- Entra con nombre y PIN, en un grupo propio «Proveedores» (módulo de Acceso). Solo ve su página y
  solo las opciones que son suyas.
- **Mínima fricción**: confirmar es solo tocar; nada que escribir. La nota es opcional.
- **Lo que ve al entrar: solo cirugías con fecha, hasta un mes hacia adelante**, por día y por
  semana. De cada una: nombre, NSS y agregado, diagnóstico, día y turno, médico que opera y sus
  opciones de material con clave, descripción y cantidad. Marca clave por clave («Tengo todo» las
  marca todas) y cierra con «Confirmar». Puede cambiar su respuesta hasta el día anterior.
- **Sin fecha: escondido y solo informativo.** Un acceso discreto, «Próximos por programar», muestra
  en solo lectura lo pedido que aún no tiene fecha, diciendo exactamente qué es cada uno: «Paciente
  hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.» o «Paciente de
  consulta externa. Todavía no está programado. Solo informativo.» No se puede marcar nada.
- Lo programado a más de un mes no aparece ni se le avisa hasta que entra en ese mes.
- **Concentrado de material**: las claves pedidas con fecha, sumadas, imprimible.

## 7. Pendiente de otras tandas

Publicación de la programación de mañana, día de quirófano (entró, salió, cierre), suspensiones,
urgencias, paso del paciente de externa al censo, agenda con ausencias y festivos, catálogo de
material y proveedor, estadística por cirujano.

## 8. Preguntas abiertas

Ninguna por ahora.
