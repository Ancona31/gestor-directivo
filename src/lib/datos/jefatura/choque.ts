import type { Visto } from "@/lib/dominio/guardado";
import type { Resultado, Salida } from "./comun";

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

/** El resultado de siempre: su `choque` es lo que pinta la tarjeta. */
export type ResultadoConChoque<T = undefined> = Resultado<T>;
export type SalidaConChoque<T = undefined> = Salida<T>;
