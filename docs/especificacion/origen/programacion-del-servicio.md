# Tablero de programación del servicio y cola «Por programar»

Ángel lo dijo el 9 y 10 de diciembre de 2026, en la sesión de Quirófano. Nada está construido.
Complementa `quirurgico.md` (27-nov), las rondas 1 a 6 del 1-dic y `colegiada.md`. Etiquetas:
**[Ángel]** lo dijo él · **[Aceptada]** propuesta del orquestador que él aceptó · **[Claude]** valor
del orquestador sin confirmar · **[Descartado]** · **[No se habló]**.

## 1. El tablero del servicio

- [Ángel] «El módulo de quirófano es la programación de cirugías en piso… necesitamos el tablero de
  las cirugías del servicio… por día y por semana, pero únicamente de las cirugías del servicio…
  Más o menos con la misma estética.»
- [Ángel] Mes: «por día, por semana, inclusive por mes, para ir apartando cirugías programadas por
  mes, para proyectarlas» (por la consulta externa).
- [Ángel] «Debe estar conectada con la colegiada, para que se vayan cargando también las cosas.»
- [Aceptada] Es la misma cirugía vista desde dos lados: en sala propia queda programada directo; en
  sala colegiada o hueco disponible entra como propuesta al ciclo de esa semana; lo que mueva el
  moderador se ve al instante en el tablero del servicio.

## 2. Quién da fecha

- [Ángel] «Las fechas del tablero del servicio solamente las asigna jefatura. O sea, yo directamente
  o el suplente. A los médicos de base… no se les libera su agenda porque regularmente siempre
  programan lo que es más conveniente para ellos, y el servicio tiene otras prioridades, tanto piso
  como consulta externa, riesgos de trabajo, etcétera.» Confirma el 1-dic.
- [Aceptada] Los médicos de base mandan pacientes a la cola, ven el tablero y pueden meter una
  urgencia; «programar sin protocolo / de urgencia» sigue como se decidió el 6-dic.

## 3. Dos colas

- [Ángel] «Debe de haber 2 colas, la cola de piso y la cola de consulta externa, para no mezclarlas.
  A final de cuentas van al mismo sitio, pero necesitamos tener una separación.» Sustituye la «una
  sola cola» aceptada el 27-nov (`quirurgico.md` §5).
- [Ángel] Piso: pacientes con protocolo completo (como ya funciona).

## 4. Consulta externa

- [Ángel] Entrada: «como ya hay entrada con su nombre y con su PIN, como cualquier médico de base
  para entrar a mandar pacientes. Está bien eso.» [Descartado] el enlace público sin cuenta para el
  formulario (27-nov).
- [Ángel] Antes: «tenía yo una hoja de Excel donde les ponía a los médicos de la consulta que
  eligieran opciones y ya tenían el protocolo completo».
- [Ángel] Protocolo: el médico palomea lo que ya tiene y queda registrado que él lo declaró; subir
  archivos «es opcional, solamente que por un mensaje que se recomienda ampliamente subir un
  screenshot o un documento para corroborar el protocolo en dado caso de que hubiera necesidad».
  Archivos: «los laboratorios en PDF como las valoraciones en PDF o capturas de pantalla».
- [Ángel] Solo completos: «Los médicos de base ya saben que no deben de mandar a programación un
  paciente que esté incompleto, no tiene sentido. Solamente cuando se complete el protocolo, ahí se
  debe de mandar.» [Descartado] apartar fecha con protocolo incompleto.
- [Ángel] Fechas de cada estudio: «agregar en el formulario las fechas de los estudios del protocolo:
  qué fecha se tomaron los laboratorios, de qué fecha es la valoración preoperatoria, de qué fecha
  es la valoración preanestésica, porque estos tienen una vigencia. La valoración preoperatoria
  regularmente tiene vigencia hasta 6 meses, dependiendo del hospital. La preanestésica de 3 meses y
  los laboratorios también creo que de 3 meses. También esto puede ser configurable.»
- [Ángel] Incapacidad: «también debe de ir si el paciente está incapacitado y si sí, qué tipo de
  incapacidad tiene, para poder agruparlos en los grupos de prolongado, riesgo de trabajo,
  enfermedad general». (Fecha de inicio de la incapacidad: 27-nov.)
- [No se habló] La vigencia de laboratorios en Piso quedó en 30 días (30-nov); para externa dijo
  «creo que de 3 meses». ¿Es distinta por origen o cambia también la de Piso?
- [No se habló] «Prolongado»: ¿lo marca el médico o lo calcula la app por días desde el inicio?
- [No se habló] Cómo pasa al censo el paciente de externa que ingresa (pendiente desde el 27-nov).

## 5. Respuestas del 10 de diciembre

- [Ángel] Vigencia de laboratorios: «Los laboratorios de consulta externa tienen más vigencia porque
  son pacientes programados, o sea, que no entraron directamente por una fractura o están
  hospitalizados con patologías… hasta 3 meses.» La de Piso (30 días) no cambia.
- [Ángel] Prolongada: «los médicos regularmente no la marcan. Debe calcular la aplicación. Más de 100
  días es una incapacidad prolongada, ya sea de enfermedad general o riesgo de trabajo.»

## 6. Observaciones a la maqueta 1 del tablero del servicio (10 de diciembre)

- [Ángel] Diseño: «No me gusta el diseño, siento que está muy cargado de texto. Necesito que lo hagas
  más simple a simple vista; en dado caso de querer ver más información, se puede clicar dentro del
  evento… debe ser algo más dinámico. Entiendo la necesidad de poner información en las cards de los
  eventos, pero necesitas hacerlo más compacto. Están bien los colores y los códigos de colores, eso
  está excelente, pero está muy cargado de texto… es un pedo entenderle.» Pidió «otras dos opciones
  de diseño aparte de esta».
- [Ángel] Mes: «La vista del mes se rompe en los viewports pequeños… en dispositivos pequeños la
  vista de mes va a quedar ausente, solamente día o semana.»
- [Ángel] Protocolo de externa: «solamente ocupamos laboratorios, valoración preoperatoria y
  valoración preanestésica. Radiografía de la lesión, tele de tórax y electrocardiograma, eso ya lo
  damos por sentado porque alguien ya validó en la consulta el caso… Esos tres salen sobrando… El
  resto está bien.»
- [Ángel] Arrastrar y soltar: lo esperaba y no lo encontró («cuestión que ahorita no está»).
- [Ángel] Embudo: «Estoy de acuerdo más o menos cómo hiciste el embudo de las cirugías, donde están
  las de piso y las de consulta externa.»
- [Ángel] «En la solicitud de la consulta externa se te olvidó agregar el agregado del número de
  afiliación. Eso también es importante.»
- [Claude] El agregado va también en el formulario corto de los otros servicios en la colegiada, en
  el acta y en el enlace público (el programa diario lo pide).

## 7. Sobre los tres diseños (10 de diciembre)

- [Ángel] «Parece que el diseño 2 es el adecuado» (compacto con detalle al tocar). [Descartado] el
  diseño 1 (cargado de texto) y el 3 (calendario por horas con panel).
- [Ángel] Arrastrar: «en el diseño 2… en la mano del drag no aparece nada que traigo yo»; en el 3 sí
  se veía la tarjeta al agarrarla y soltarla. Debe verse igual en el 2.
- [Ángel] Solo el servicio: «recuerda que es del servicio, no tienes por qué meter los demás
  servicios ni las demás salas. Aquí solamente vemos la sala de ortopedia… por muy grande que sea el
  servicio, no creo que tenga más de 2 salas… vamos a hacer la visión con una sala de ortopedia
  donde se opere mañana, tarde y noche, con el objetivo de ampliar a 2 salas por servicio, pero no
  tiene sentido que metas las cirugías de los demás servicios.»
- [Ángel] Tarjetas: «está bien que la hayas recortado, pero tiene que venir el nombre y el
  diagnóstico… Nombre, diagnóstico y cirugía que se va a realizar es lo que tiene que venir en cada
  card.»
- [Ángel] Duración: «la duración de la cirugía la ponemos nosotros cuando programamos directamente,
  cuando se programa el evento. No es algo que ya viene por default.»
- [No se habló] Dónde se ven en el tablero del servicio las cirugías propias que quedaron en una
  sala colegiada.
- [Ángel] Cirugías propias en sala colegiada: «que se vean en ese renglón aparte» (10-dic).
- [Ángel] Incapacidad en las tarjetas (10-dic): «no es necesario que me pongas en las cards
  prolongada. Solamente que sea RT o enfermedad general, asigna un color a RT y asigna un color a
  enfermedad general. Si están prolongadas, ese color por default cambiará a rojo y será RT rojo y
  ya yo sabré que es una prolongada, igual con enfermedad general.»

## 8. Observaciones a la maqueta compacta (10 de diciembre)

- [Ángel] «Mejoró bastante, me gusta más.»
- [Ángel] Detalle: «cuando doy clic a los pacientes o en los eventos, aparece la burbuja y quiero
  hacer el scroll para abajo, la burbuja se cierra. Eso no debe ser así, me debe permitir hacer
  scroll.»
- [Ángel] Barra de desplazamiento: «tiene errores cuando cambia de claro a oscuro, además está muy
  amplia. No siempre debe estar visible, debe aparecer únicamente cuando se realiza el scroll y
  terminando debe desaparecer.»
- [Ángel] Cola de piso: «deben de poderse agrupar… en piso únicamente por días de estancia».
- [Ángel] Cola de externa: «no todos esos filtros se ocupan. Me gustaría que aparecieran filtro de
  riesgo de trabajo, filtro de enfermedad general, que eso se pudiera ordenar de pacientes que más
  tienen incapacidades a los que tienen menos y viceversa. No es necesario tener un filtro para
  pacientes sin incapacidad. No es necesario tener un filtro para todos; esa es la vista por
  default.»
- [Ángel] Tiempo esperando: «también un filtro por tiempo de programación… el jefe filtra por
  pacientes que tienen ya mucho tiempo programados y que no han podido concretarse… que los médicos
  lo mandaron a programar y todavía no tiene fecha tentativa. Esos pacientes deben de correr su
  contador.»

## 9. Jornada acumulada (10 de diciembre)

- [Ángel] «La jornada tiene los 3 turnos… para fines de programación quirúrgica, igual son los
  mismos, mañana, tarde y noche, solamente que la jornada acumulada son los días sábados y domingos,
  pero los turnos quirúrgicos son igual, 2 en la mañana de 8 a 2, 2 en la tarde de 2 a 8… y nocturno
  de 9 en adelante.» Sustituye la jornada como tramo único.
- [No se habló] Hora exacta de fábrica del fin del vespertino y del inicio del nocturno: el 8-dic
  dijo «de las 2 a las 8:30» y «de 8:30 en adelante»; hoy, «8 y media, bueno, 8 de la noche, y
  nocturno de 9 en adelante». Son editables; falta fijar el valor de fábrica.
- [Ángel] Horario de fábrica confirmado (10-dic): «Vespertino de 2 a 8:30 y nocturno de 8:30 en
  adelante.» Cierra el «No se habló» anterior.

## 10. Mover al instante y material (10 de diciembre)

- [Ángel] Mover: «si yo quiero cambiar una cirugía a otro turno o moverla de día, debe de ser fácil…
  a pesar de que ya está programado y yo hago el drag and drop, me abre el modal de mover la cirugía
  gigante… esto debe de ser instantáneo. Si ya tiene la duración y toda la configuración, no es
  necesario que me vuelva a mostrar el modal completo… el drag and drop ya directamente en la tabla
  debe de ser automático. Solamente en dado caso que se encimen los tiempos, ahí sí no debe permitir
  el drop y debe salir un anuncio de que no alcanza el tiempo quirúrgico para esta cirugía.»
- [Ángel] Hoja de programar (primera vez): fecha, sala y hora de inicio se quedan «para que no haya
  errores».
- [Ángel] Material en la hoja: «la petición de material es mucho más extensa y además ya debe de
  estar llena. Esto nada más para programar agregaría demasiados problemas al flujo… que sí aparezca
  el material de osteosíntesis y… el estado… solamente vamos a cambiar esos estados por solicitado y
  confirmado, porque si no está pedido o no hay, no tiene sentido programar la cirugía. En ese caso,
  que se programe ya que esté esa disposición.»
- [Ángel] Catálogo y plantillas: «vamos a precargar el catálogo del material con las claves. Y
  crearemos también plantillas de los materiales por cirugías ya con las claves precargadas. Por
  ejemplo, un DHS: el tornillo dinámico, el bloqueo del tornillo dinámico, la placa telescopada, los
  tornillos corticales, únicamente para seleccionar la plantilla. Y aquí va a salir el nombre de la
  plantilla, DHS, y solicitado o confirmado, para no tener que ver todo el material uno por uno en
  la programación.»
- [Ángel] Dónde se elige: «creo que la selección del material probablemente tenga que ser desde
  piso, directamente ya listo para programar, o desde la consulta externa, para que aquí ya esté
  todo disponible y nomás le asignemos la fecha, porque si no va a ser un problema con mucha
  fricción.»
- [Claude] Tras mover al instante sale un aviso breve con «Deshacer». Pasarse del turno al mover
  sigue siendo solo aviso.
- [No se habló] Si la falta de material solicitado bloquea el camino normal o solo se avisa; quién
  marca «Confirmado».
- [Aceptada] (10-dic, «vamos con A1 y B1») Sin material al menos solicitado no se programa por el
  camino normal («Detenidos · Falta pedir el material»); «Confirmado» lo marca el jefe o su suplente
  y también el compromiso cumplido de almacén en la colegiada.
