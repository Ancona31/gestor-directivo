/**
 * La dirección con que Next armó la pantalla: la de la carga o la de la última navegación (la anota
 * src/instrumentation-client.ts). Deja de ser la de la barra si una navegación aún va en camino, si la
 * pantalla la cambió con `history.replaceState` (pase, mesa, Mi servicio) o si el servidor llevó a otra.
 */
let deLaPantalla: string | null = typeof window === "undefined" ? null : window.location.href;

export function anotarNavegacion(url: string, tipo: string) {
  // «Atrás» vuelve a una dirección que la pantalla pudo haber cambiado: no se sabe.
  deLaPantalla = tipo === "traverse" ? null : new URL(url, window.location.href).href;
}

/** ¿Ir a la dirección de la barra es releer, tal cual, la pantalla que se ve? Con ancla no: Next la repite. */
export const mismaDireccion = () => deLaPantalla === window.location.href && !window.location.hash;
