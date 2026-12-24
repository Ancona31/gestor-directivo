/**
 * La sesión se bloqueó, terminó o ahora es de otra persona: quien guarde en memoria algo de un paciente
 * (fotos, direcciones firmadas, lo leído de la ficha, lo que está a medio subir) lo suelta en el acto,
 * sin esperar a que cargue la pantalla de desbloqueo.
 */
const EVENTO = "gestor:sesion-cerrada";

export const SESION_CERRADA = "Tu sesión terminó. Vuelve a entrar para seguir.";

export const anunciarSesionCerrada = () => void window.dispatchEvent(new Event(EVENTO));

const oir = (evento: string, f: () => void) => {
  window.addEventListener(evento, f);
  return () => window.removeEventListener(evento, f);
};
export const alCerrarseLaSesion = (soltar: () => void) => oir(EVENTO, soltar);

/** El servidor contestó a una lectura que la sesión se bloqueó o terminó: además, la app sale. */
const EVENTO_VENCIDA = "gestor:sesion-vencida";
export function anunciarSesionVencida() {
  anunciarSesionCerrada();
  window.dispatchEvent(new Event(EVENTO_VENCIDA));
}
export const alVencerLaSesion = (salir: () => void) => oir(EVENTO_VENCIDA, salir);

/** Una lectura de fondo no trajo lo suyo y pudo ser por la sesión: que se revise. */
const EVENTO_REVISAR = "gestor:revisar-sesion";
export const pedirRevisarSesion = () => void window.dispatchEvent(new Event(EVENTO_REVISAR));
export const alPedirRevisarSesion = (revisar: () => void) => oir(EVENTO_REVISAR, revisar);
