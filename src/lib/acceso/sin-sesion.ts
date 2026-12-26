/**
 * El proxy manda a una entrada porque la petición ya no trae ninguna sesión: lo dice en la dirección
 * para que un documento que ya enseñó algo se vuelva a cargar (CuidaPestana.tsx), que en cuanto lo lee
 * lo quita. No borra nada, ni distingue «nunca hubo» de «terminó». No basta con estar en la entrada: también llega quien sigue con su
 * sesión (un enlace que no sirve, un residente que toca la de jefatura).
 */
const CAMPO = "sin-sesion";

export const porSinSesion = (destino: string) =>
  `${destino}${destino.includes("?") ? "&" : "?"}${CAMPO}=1`;

/** La misma dirección sin el aviso, o null si no lo trae. */
export function sinMotivo(direccion: string): string | null {
  const u = new URL(direccion);
  if (!u.searchParams.has(CAMPO)) return null;
  u.searchParams.delete(CAMPO);
  return u.pathname + u.search + u.hash;
}
