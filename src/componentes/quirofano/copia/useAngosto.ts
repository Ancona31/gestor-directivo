import { useCallback, useSyncExternalStore } from "react";

/** ¿La ventana mide menos de `px`? (en el servidor, no). */
export function useAngosto(px: number): boolean {
  const consulta = `(max-width: ${px - 1}px)`;
  const suscribir = useCallback(
    (cb: () => void) => {
      const q = window.matchMedia(consulta);
      q.addEventListener("change", cb);
      return () => q.removeEventListener("change", cb);
    },
    [consulta],
  );
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}
