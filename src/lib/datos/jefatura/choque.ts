import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import { CHOQUE, type Resultado } from "./comun";

/**
 * Guardar con la regla de «esto es lo que vi» (docs/propuestas/fase-1-guardados.md §3): la pantalla
 * manda lo visto al abrir y su clave contra repetidos; si otra persona ya cambió ese dato, la base
 * no guarda y aquí se entrega el choque para la tarjeta.
 */

/** Lo que acompaña a un guardado. `visto` solo se hace con `congelar()` o `useVisto`. */
export interface ConLoVisto<T extends object> {
  visto: Visto<T>;
  clave: string;
}

export type ResultadoConChoque<T = undefined> =
  Resultado<T> | { ok: false; error: string; choque: Choque };

export interface SalidaConChoque<T = undefined> {
  resultado: ResultadoConChoque<T>;
  refrescar: boolean;
}

/** El choque que trae el error, con recarga; null si el error es otro. */
export function malPorChoque(error: {
  hint?: string | null;
  details?: string | null;
}): SalidaConChoque<never> | null {
  const choque = choqueDeError(error);
  return choque && { resultado: { ok: false, error: CHOQUE, choque }, refrescar: true };
}
