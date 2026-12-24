import type { Adjunto } from "./laboratorios";

/** Por archivo: la imagen lista para `src`, o null si no tiene (se ve como antes). */
export type Miniaturas = Record<string, string | null>;

/** Solo las fotos vivas: un PDF sigue con su ícono y lo anulado ya no se enseña. */
export const puedeTenerMiniatura = (a: Pick<Adjunto, "mime"> & { anulado_en?: string | null }) =>
  a.mime.startsWith("image/") && !a.anulado_en;
