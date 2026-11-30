/**
 * Mensajes de passkey que el servidor y la pantalla comparten (las acciones "use server" solo
 * pueden exportar funciones, así que el texto vive aquí).
 *
 * La huella o cara del teléfono queda ligada a la SESIÓN de ese dispositivo (la que creó el
 * enlace al abrirlo). Si el enlace se vuelve a abrir en el mismo teléfono (otra pestaña, el
 * mensaje de nuevo, el navegador que lo reabre), el canje crea una sesión nueva y cierra la
 * anterior: la passkey registrada era de la anterior. Una pestaña que seguía mostrando
 * "Desbloquear" de la sesión vieja pedía entonces la huella de la nueva, que no tiene ninguna, y
 * decía "Este dispositivo no tiene huella registrada" en un teléfono donde sí se había
 * registrado (prueba de Ángel en staging). Ahora la pantalla se vuelve a pintar con lo que esta
 * sesión sí tiene: su PIN, o proteger el teléfono otra vez.
 */
export const SESION_SIN_HUELLA =
  "Este teléfono abrió tu enlace otra vez y empezó una sesión nueva; la huella o cara anterior quedó con la sesión que se cerró.";
