# Acceso (9 dic 2026)

Lo que Ángel dijo y decidió sobre el módulo de acceso, con el origen de cada punto. Cambia lo del
30-nov (`docs/decisiones/2026-11-30-acceso.md`): enlace personal que el jefe regenera y PIN de 4
dígitos creado desde el teléfono registrado. La especificación final irá en
`docs/especificacion/acceso.md`. Nada construido todavía.

## El problema

- [Ángel] Con el enlace personal «cada quien va a perder su enlace»; no queda guardado en la app y
  el jefe tiene que regenerarlo uno por uno. «Imagínate si la base de usuarios crece a 100, 200…
  es un cuento de nunca acabar.»
- [Ángel] «Debe de haber un punto de entrada en la página donde cada quien pueda seleccionar el
  nombre que es y poner su PIN o sus credenciales.»
- [Ángel] El encargado de la aplicación «ya tiene demasiada sobrecarga de configuración como para
  todavía estar restableciendo contraseñas».
- [Ángel] Encargo: la forma de dar acceso a muchos usuarios «más fácil y sencilla de administrar»
  para el encargado y para quienes entran, y segura.

## Decidido el 9-dic (antes de la propuesta)

- [Decidido 9-dic] Una dirección fija por hospital; cada quien escribe su nombre y pone su PIN.
- [Decidido 9-dic] PIN de 6 dígitos.
- [Decidido 9-dic] El usuario restablece solo su PIN olvidado, sin depender del jefe.
- [Decidido 9-dic] Jefe, suplente y moderador de la colegiada entran con cuenta, contraseña y huella.

## Grupos que entran

- [Ángel, vía la sesión de Quirófano] Médicos de base; residentes (incluye rotantes con fecha de
  fin); médicos de la colegiada (jefes o encargados de programación de otros servicios del mismo
  hospital; solo el «modo colegiado», nunca Piso); asistentes de la colegiada (enfermería, almacén
  y otros; solo calendario de la colegiada y sus compromisos); con cuenta: jefe, suplente y
  moderador de la colegiada. El directorio de la colegiada y lo que ven lo define Quirófano.

## Propuesta aceptada el 9-dic («Procede con todas tus recomendaciones»)

- [Aceptada] Entrada: una dirección por hospital (con QR en el servicio). Teléfono recordado abre
  con huella o cara; equipo nuevo, nombre + PIN y queda recordado (o huella guardada en la cuenta
  de Apple/Google); computadora del piso, nombre + el mismo PIN.
- [Aceptada] Alta en bloque: el encargado pega la lista de nombres y sale una hoja imprimible con
  un código de un solo uso (y QR) por persona, válido 7 días; cada quien crea su PIN y registra su
  huella.
- [Aceptada] PIN olvidado con teléfono recordado: «Olvidé mi PIN», huella, PIN nuevo.
- [Decidido 9-dic, pregunta 1B] PIN olvidado sin teléfono: SOLO el jefe o el suplente (en la
  colegiada, el moderador) generan el código de 10 minutos y de un solo uso; se avisa al afectado y
  queda registrado. El código no da de alta a nadie: solo sirve para alguien que ya está en la
  plantilla y solo para crear PIN nuevo.
  - [Ángel] Primero aceptó la recomendación (cualquier médico de base) con duda: «estos cabrones
    van a poder dar de alta a cualquier persona dentro de la aplicación».
  - [Ángel] Tras la aclaración: «Prefiero que esa función solamente sea del jefe y del suplente,
    porque… un residente podría suplantar un médico de base, que ese sería el pedo.»
  - [Descartado] Que un médico de base (o cualquier compañero) genere el código.
- [Aceptada, 2A] Equipo nuevo: nombre + PIN basta, con límites y aviso al teléfono anterior.
- [Decidido 9-dic] Nombre: en TODOS los equipos, incluida la computadora del piso, se escribe el
  nombre o el apellido y con 3 letras aparecen las coincidencias para elegir. Nunca se muestra la
  lista completa.
  - [Ángel, al ver la maqueta] «En la pantalla de la computadora de piso… que sea algo así como
    escribe tu nombre… sale la lista desplegable y ellos eligen su nombre, porque mostrar todos los
    nombres de todos los registrados es un pedo… ellos ponen su apellido, nombre y ahí se encuentra.»
  - [Descartado] Lista completa de nombres en la computadora del piso (era parte de la 3A).
- [Aceptada, 4A] Transición: los enlaces actuales sirven 30 días; al abrirlos se pide crear el PIN;
  luego se apagan.
- [Aceptada] Seguridad: 5 fallos pausan ese nombre 10 min y cada tanda espera más; a los 10 el PIN
  se apaga y el dueño crea otro; los fallos desde equipos desconocidos no bloquean el teléfono
  recordado; tope por hospital; PIN obvios rechazados; misma respuesta si el nombre no existe o el
  PIN está mal; avisos de equipo nuevo y de PIN restablecido; PIN guardado de modo que una copia de
  la base no lo revele.

## Maqueta aprobada el 9-dic

- [Ángel] «Me parece bien», con el cambio de la computadora del piso de arriba. Maqueta:
  `maquetas/acceso.html`. Con eso quedan aceptados los supuestos que la maqueta listaba:
  - [Aceptada] A la gente de la colegiada el código de 10 minutos se lo da el moderador.
  - [Aceptada] Máximo 2 equipos recordados por persona; con 2 ocupados, cerrar uno o «Entrar solo
    esta vez».
  - [Aceptada] Teléfono sin huella ni cara: pide el PIN cada vez que se bloquea.
  - [Aceptada] «Agregar personas» pide lo mínimo (nombre, grupo, fecha de fin); lo demás en
    Plantilla. A la colegiada no la agrega esa pantalla.
  - [Aceptada] Avisos de equipo nuevo y PIN cambiado: solo dentro de la app por ahora.

## Foto de perfil (9-dic, tras aprobar la maqueta)

- [Ángel] «Actualmente… se ve como un circulito que es como el avatar que dice la primera letra del
  nombre y el apellido. Sería bueno… que cuando estén dando de alta a los usuarios introduzcan una
  foto de ellos. Así en formato circular para que en lugar del avatar con la letra aparezca la foto
  de ellos. En residentes esto debe ser obligatorio.»
- [Decidido 9-dic, 1A] La sube cada quien en su primer ingreso, después de crear su PIN (cámara o
  galería, encuadre en círculo). El encargado no sube fotos.
- [Decidido 9-dic, 2A] Obligatoria para residentes (no terminan sin foto); opcional para médicos de
  base y colegiada, con recordatorio discreto.
- [Decidido 9-dic, 3A] La cambia la persona en «Mi acceso»; el jefe puede quitar una foto no
  adecuada (el residente sube otra al volver a entrar).
- [Aceptada] Los que ya están la suben al crear su PIN en la transición.
- [Claude] Se guarda privada; antes del PIN (búsqueda de nombre) se muestran iniciales, nunca fotos.

## Luz verde para construir (9-dic)

- [Ángel] Sobre la maqueta con la foto: no encontraba el paso («en ningún puto lado veo cuándo es
  que se toma la foto de perfil en el flujo… de registro»). Se añadió la sección «Foto de perfil»
  con todos los pasos a la vista y la tira de pasos en el primer ingreso.
- [Ángel] «Me parece ya cómo quedó completo. Ya puedes iniciar la construcción.»
- [Ángel] «Me imagino que toda esta configuración va a ir en una parte especial de mi perfil en
  cada usuario, ¿verdad?» [Claude] Sí: «Mi acceso» de cada usuario (foto, PIN, huella, equipos).

## No se habló

- [No se habló] Quién da de alta a médicos y asistentes de la colegiada (lo define Quirófano).

## Códigos por Telegram (10 dic 2026)

**Lo que dijo Ángel:** imprimir la hoja de códigos le parece poco práctico. Prefiere agregar al usuario con su número de teléfono y que el sistema le mande por Telegram su código y lo necesario para registrarse; lo mismo cuando haya que relanzar credenciales por un bloqueo. No descarta la hoja. Aclaró que no quiere un bot para esto: el envío sale de la aplicación por la API, por su acción directa.

**Lo investigado:** el servicio de códigos de verificación de Telegram (Gateway) escribe a un número sin que la persona abra un bot, pero solo manda un código de 4 a 8 números con texto fijo (sin instrucciones ni dirección), cuesta 0.01 USD por código entregado y exige que el dueño del número haya consentido recibirlo. Un bot no puede iniciar la conversación; automatizar una cuenta personal se descartó (el servidor tendría acceso a toda la cuenta y Telegram la puede suspender).

**Aceptado (respuestas «1C 2A 3A»):**
- Alta y bloqueos por el servicio de códigos de Telegram, y compartir a mano (menú de compartir con el mensaje completo) cuando Telegram no sirve.
- La hoja impresa queda como respaldo.
- Los moderadores de la colegiada envían igual que el jefe y el suplente.

**Descartado:** bot para el envío de códigos; automatizar una cuenta personal de Telegram.

**Consecuencias de diseño (del orquestador, por aprobar en la maqueta):** códigos de 8 números; «Tengo un código» pide primero el nombre y el código se anula a los 5 intentos fallidos; teléfono en la ficha, visible solo para jefe, suplente y moderador. Maqueta: `maquetas/acceso-telegram.html`.

**Ángel aprobó la maqueta (10 dic 2026)** con una objeción: en «Agregar personas» no quiere nombre y teléfono juntos en un mismo texto, porque se presta a errores (un dígito de más, etc.); pidió un formulario por persona o una forma de agregar a muchos sin errores. **Respuesta en la maqueta:** un renglón por persona con casillas separadas de nombre y teléfono, revisión al escribir (10 números exactos, sin repetidos), no deja avanzar con un teléfono mal escrito, «Pegar una lista» solo pega nombres, y una pantalla «Revisa antes de enviar». Pendiente su visto bueno a esa pantalla.

**Ángel aceptó el formulario por persona (10 dic 2026)** y pidió cuidar las colisiones de texto en la maqueta y en la versión final (señaló «Agregar personas»: «Grupo · Médico de base / Residente»). Regla para quien construya: a 360 px de ancho ningún texto se encima, se recorta ni se parte a media palabra; etiqueta arriba y control abajo cuando no caben en un renglón; los nombres largos dan vuelta; se comprueba con capturas a 360 y 390 px.

## Grupo «Proveedores» (10 dic 2026)

**Origen:** recado de la sesión de Quirófano (el detalle del proveedor de material está en `docs/especificacion/origen/proveedor-de-material.md`, rama `quirofano`). **Ángel confirmó** agregarlo a Acceso **después de Telegram**: el proveedor de material entra con nombre y PIN en un grupo nuevo, aislado como la colegiada (no ve Piso ni la colegiada), solo su página (la construye Quirófano). Lo dan de alta y de baja el jefe y el suplente; puede haber varias personas por empresa. **Moderación:** solo jefatura (jefe o suplente), a reserva de que Ángel diga otra cosa. **No se habló:** foto de perfil y computadora del piso para proveedores (propuesta del orquestador: sin ninguna de las dos, como la colegiada).

**Coordinación con Quirófano (10 dic 2026, dato técnico, no decisión de Ángel):** la ruta de aterrizaje será `/proveedor`, con el hueco `[data-reservado-quirofano]`. En Quirófano el proveedor es una empresa con varias personas; el alta debe aceptar y `app.contexto_acceso()` devolver una `referencia` uuid opaca de Quirófano (el id de su tabla de proveedores), como en la colegiada.

**Código de un solo uso de 4 números (10 dic 2026).** Ángel rechazó el código de 8 números: «es una aplicación para gestión de piso, no una aplicación del banco»; «no quiero códigos largos»; el código «solamente es para una vez», «debe de ser algo rápido». Los 8 dígitos fueron decisión del orquestador, no de él. **Aceptado:** el código de alta y el de PIN nuevo son de **4 números**. Se conserva lo que lo protege: atado a la persona, anulado al quinto fallo, un solo uso, vencimiento. **También dijo** que el acceso le parece «extremadamente complicado» y se quejó de que el PIN sea de 6 («ya le pusieron 6»); el PIN de 6 fue aprobado por él el 9 dic y **no se cambia sin que lo pida expresamente** (pendiente de preguntarle).

**PIN de 6 definitivo y acceso estandarizado (10 dic 2026).** Ángel: «Todos los pines deben de quedar de 6… ya no quiero que lo vuelvan a regresar a 4. Dejen todo en 6.» Los códigos que se mandan, «trata de reducirlo lo más que se pueda» (quedan en 4, el mínimo que admite Telegram). «Todo tiene que quedar estandarizado. Todos los usuarios tienen que estar igual, no tienen por qué ser diferentes el acceso.» Regla para quien construya: un solo flujo de entrada, un solo largo de PIN (6) y un solo largo de código (4) para todos los grupos (médicos de base, residentes, colegiada, proveedores); no se proponen variantes por grupo sin preguntarle.

**Decisiones del 10 dic 2026 (respuesta «1A, y apruebo la sección 9»):** el PIN anterior de 4 de quien aún entra con su enlace viejo se queda como está (sirve 30 días en su teléfono de siempre, mientras crea el de 6). Ángel **aprobó la sección 9 de la maqueta** `maquetas/acceso-telegram.html`: proveedores en lista propia debajo del personal en Jefatura › Accesos (no cuentan en «N de M ya crearon su PIN»), «Agregar proveedores» con la empresa arriba y el mismo formulario por persona, y el menú «⋯» con «Cambiar datos» (nombre y empresa).

## PIN del jefe (10 dic 2026, tarde)

- **Dicho por Ángel:** «Mi pin de jefe se queda en 4, así, o sea, con opción de cambiar a 6 si después yo lo cambio.»
- **Queda:** el PIN de la cuenta del jefe (Jefatura › Mi PIN) sigue siendo de 4 y nadie lo obliga a cambiarlo. Al cambiarlo, puede elegir uno de 4 o de 6.
- **Dicho por Ángel sobre Telegram (tercera vez):** los códigos se mandan solos por la API de Telegram; **no hay bot** en esto. No volver a proponer un bot para los códigos.

## Arranque y auditoría externa (10 dic 2026, noche)

- **Dicho por Ángel:** «¿Qué tal si alguien no lo pone? Entonces no va a poder accesar nadie… ¿Cómo se va a dar de alta a alguien si se tiene que configurar dentro de la aplicación si ni siquiera puede entrar?» y «eso se tiene que plantear primero, antes de construir». Ordenó pedir la opinión de un auditor experto en autenticación, corregir **todo** lo que dijera y volver a pedirle opinión al terminar.
- **Regla que queda:** nada del acceso puede depender de un paso manual dentro o fuera de la app que alguien pueda olvidar. Lo que por seguridad tenga que ponerse fuera (claves del servidor) se comprueba al desplegar y la app dice exactamente qué falta.
- **Hallazgos del auditor (a corregir todos):**
  - G1. El plazo de 30 días de los enlaces corre aunque la entrada nueva no funcione (sin dirección del hospital o sin clave de los PIN): ese día todos quedan fuera.
  - G2. Una clave de los PIN equivocada o perdida cuenta los intentos legítimos como fallos: apaga PIN, avisa a todos y bloquea el hospital.
  - G3. Los fallos del código de 4 se reinician cada día: se puede adivinar poco a poco sin que se anule. Contarlos por código, sin alargarlo.
  - G4. La dirección del hospital es la única barrera contra ver los nombres del personal y sabotear la entrada: debe ser al azar, no derivada del nombre, crearse sola al dar de alta la unidad y poder cambiarse si se filtra.
  - G5. Las pruebas sembraban a mano la dirección del hospital y la clave: ninguna arrancaba de un despliegue vacío con el flujo nuevo.
  - G6. Solo se puede dar de alta un hospital desde la app; zona horaria fija en el arranque y en la recuperación del jefe.
  - G7. Mensajes engañosos («Vuelve a intentarlo» ante configuración rota).
  - Requisitos de Supabase sin documentar ni comprobar: inicios anónimos encendidos, su límite por hora, `pg_cron` con `mantener_accesos` programada.
- **Descartado (propuesta del orquestador):** derivar la dirección del hospital del nombre del hospital.
- **Dicho por Ángel (11 dic):** «Déjalos sin fecha tope». **Queda:** el plazo de 30 días de los enlaces empieza con el primer canje con código o PIN nuevo del servicio; mientras eso no ocurra, los enlaces siguen sirviendo sin corte y Jefatura lo avisa. **Descartado:** un corte fijo (p. ej. a 60 días) pase lo que pase.

## Cierre del ciclo de auditorías (11 dic 2026)

- **Dicho por Ángel:** «Sube a staging la versión que aprobó la quinta auditoría, tal cual… Ahí termina tu tarea. No lances más auditorías ni correcciones. El avance a medias de la sexta ronda no se usa. Las cuatro fallas del freno de PIN quedan anotadas como pendientes de producción; no las toques hasta que yo te lo pida.»
- **Queda:** a staging sube la versión de la quinta auditoría (migraciones 0822–0827). El avance posterior (migración 0828, «orígenes de confianza») quedó solo en la rama de respaldo `acceso-arranque`, sin revisar, y **no se usa**.
- **Regla para quien siga:** una corrección y una revisión de lo corregido. Lo nuevo que encuentre un auditor se anota aquí y se le pregunta a Ángel; no se corrige en automático ni se lanza otra auditoría sin que él lo pida.
- **Pendientes de producción del freno de PIN (no tocar hasta que Ángel lo pida).** Ninguno expone datos; son formas de estorbar la entrada:
  1. Desde la red del hospital, intentos con nombres que no existen llenan el freno por red del servidor y nadie entra con PIN en un equipo nuevo mientras dure (igual con códigos y con la búsqueda de nombres).
  2. Con un ataque en curso (presupuesto de la unidad o de la persona agotado), un error de dedo deja a la persona unas 24 h en espera desde esa red aunque luego ponga bien su PIN.
  3. Desde fuera, con 3 redes y unos 11 minutos se apaga el PIN de una persona; con unas 20 redes se detiene 15 minutos la entrada con PIN en equipos nuevos de todo el hospital. Sin dirección de red (no ocurre en Vercel), 10 peticiones apagan un PIN.
  4. Un anónimo puede hacer crecer sin límite la tabla de cuentas de intentos sin conocer ninguna dirección de hospital.
- **Menores de la misma auditoría, también pendientes:** el índice por prefijo de las cuentas de intentos no se usa; con cientos de redes un atacante llegaría a unos 264 000 intentos al mes contra un hospital de 400 (ruidoso, con avisos); una cuenta por pareja puede sobrevivir a un cambio de PIN simultáneo; direcciones IPv4 escritas como IPv6 caen todas en un mismo origen en la base; la clave del freno del servidor no lleva la unidad; `version_de_codigos_nuevos` no filtra por unidad.
- **Propuesta del auditor (no aceptada ni descartada por Ángel):** tratar como «de confianza» la red desde la que varias personas distintas ya entraron bien, y poner tope diario por hospital solo a las demás.

## Registro con un enlace o QR y bandeja de autorización (16–17 dic 2026)

- **Dicho por Ángel:** quiere «una forma de que los usuarios se registren solos y que el jefe no tenga que mandar de manera manual cada enlace… con 10, 20 personas estaría imposible». «Se comparte un enlace o QR único, el usuario se loguea con su nombre completo, con su categoría… y entonces directamente a jefatura sale un anuncio de que están pendientes las autorizaciones… y uno con un clic autoriza o no autoriza.»
- **Maqueta aprobada (17 dic):** `docs/especificacion/origen/maquetas/acceso-registro.html` («Me parece bien tu maqueta»). Plan: `docs/propuestas/acceso-registro-plan.md`.
- **Aceptado (17 dic):**
  1. La persona crea su PIN de 6 al registrarse; queda guardado sin servir hasta que Jefatura autorice. El jefe no entrega ningún código.
  2. A la gente de la colegiada la autoriza el jefe en su bandeja y también el moderador; vale lo que haga el primero.
  3. «Médico de otra especialidad o de otro servicio» entra como médico de la colegiada.
- **Dicho por Ángel sobre quién ve qué (17 dic):** «El médico de la colegiada solamente ve colegiada, no ve piso ni nada más.» «La colegiada solamente la ven los que estén dentro de la colegiada, ni médicos de base ni residentes.» «Los médicos de base del servicio solamente pueden ver el tablero de programación del servicio. El tablero colegiado es aparte. Solamente lo puede ver el jefe, el moderador y los médicos o los usuarios que estén logueados como dentro de la colegiada.»
- **Aceptado (17 dic, «Elijo A»):** se construye por partes. Primera entrega: enlace o QR, formulario y bandeja para residentes y médicos de base de Ortopedia. La colegiada va en una segunda entrega, coordinada con Quirófano.
- **Aceptado (17 dic):** el suplente del jefe también autoriza solicitudes de registro («Sí, está bien que el suplente autorice esas cosas»).
- **Segunda entrega: la colegiada (17 dic).** Ángel se retiró y pidió terminarla sin él:
  - Empezarla «solo si no choca con nada más».
  - Categorías nuevas en el formulario: «Médico de otra especialidad u otro servicio» y «Asistente de la colegiada», como en la maqueta.
  - La persona elige su servicio del hospital de una lista cerrada, de un toque (no texto libre). Sin cargo (la maqueta no lo muestra).
  - Los autoriza el jefe o su suplente en su bandeja y también el moderador de la colegiada; vale lo que haga el primero.
  - Quien entra por la colegiada solo ve colegiada. No se construye «pasarlo a Piso» desde el menú (dejado fuera a propósito).
  - PIN creado al registrarse, inservible hasta la autorización, igual que la primera entrega.
