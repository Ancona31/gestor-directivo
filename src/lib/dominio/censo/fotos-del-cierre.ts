/**
 * La foto con que se cierra un pendiente de imagen (Ángel, 26 dic): cómo se llama y qué dice su cierre. Qué fotos son las
 * de ese cierre lo anota la base (1406). Puro.
 */
import { ETIQUETA_PENDIENTE } from "./etiquetas";
import type { TipoPendiente } from "./tipos";

/** Lo que dice el cierre con foto; el de la lesión y el control sigue con sus vistas («Con foto: Rx AP», 1129). */
export const NOTA_CON_FOTO = "Con foto";

/** Como se lee en la hoja de fotos y en su aviso: «TAC de tobillo», «Tele de tórax». */
export const nombreDeImagen = (p: { tipo: TipoPendiente; descripcion?: string | null }): string =>
  p.descripcion?.trim() || ETIQUETA_PENDIENTE[p.tipo];

/** Lo que se dice al deshacer: si la foto no era de ese toque, o no consta, se queda y se dice. */
export const avisoDeDeshecho = (fotoSeQueda: boolean, mensaje?: string) => ({
  titulo: "Se deshizo",
  mensaje:
    [fotoSeQueda ? "La foto se queda" : null, mensaje].filter(Boolean).join(" · ") || undefined,
});
