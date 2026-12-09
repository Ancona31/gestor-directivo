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
  - [Claude] El moderador para la gente de la colegiada es propuesta; Ángel solo nombró jefe y
    suplente. Por confirmar.
- [Aceptada, 2A] Equipo nuevo: nombre + PIN basta, con límites y aviso al teléfono anterior.
- [Aceptada, 3A] Nombre en equipo desconocido: 3 letras y aparecen coincidencias; lista completa
  solo en la computadora del piso.
- [Aceptada, 4A] Transición: los enlaces actuales sirven 30 días; al abrirlos se pide crear el PIN;
  luego se apagan.
- [Aceptada] Seguridad: 5 fallos pausan ese nombre 10 min y cada tanda espera más; a los 10 el PIN
  se apaga y el dueño crea otro; los fallos desde equipos desconocidos no bloquean el teléfono
  recordado; tope por hospital; PIN obvios rechazados; misma respuesta si el nombre no existe o el
  PIN está mal; avisos de equipo nuevo y de PIN restablecido; PIN guardado de modo que una copia de
  la base no lo revele.

## No se habló

- [No se habló] Cuántos equipos recordados por persona (30-nov: máximo 2).
- [No se habló] Quién da de alta a médicos y asistentes de la colegiada (lo define Quirófano).
- [No se habló] Teléfonos sin huella ni cara.
