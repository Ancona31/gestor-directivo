/**
 * La sesión se bloqueó, terminó o ahora es de otra persona: quien guarde en memoria algo de un paciente
 * (fotos, direcciones firmadas, lo leído de la ficha, lo que está a medio subir) lo suelta en el acto,
 * sin esperar a que cargue la pantalla de desbloqueo.
 */
const EVENTO = "gestor:sesion-cerrada";

export const SESION_CERRADA = "Tu sesión terminó. Vuelve a entrar para seguir.";

export const anunciarSesionCerrada = () => void window.dispatchEvent(new Event(EVENTO));

export function alCerrarseLaSesion(soltar: () => void): () => void {
  window.addEventListener(EVENTO, soltar);
  return () => window.removeEventListener(EVENTO, soltar);
}
