import type { KeyboardEvent, SyntheticEvent } from "react";
import type { ControlZoom } from "./control";

const noSube = (e: SyntheticEvent) => e.stopPropagation();
/**
 * Un visor se monta dentro de la tarjeta o de la hoja, y en React lo que se toca en él sube hasta
 * ellas: sin esto, deslizar la foto movía o cerraba también la hoja de atrás.
 */
export const SIN_SUBIR = {
  onPointerDown: noSube,
  onPointerMove: noSube,
  onPointerUp: noSube,
  onPointerCancel: noSube,
};

/** + − 0 y, ampliada, las flechas (las de un campo, un menú o una barra son suyas). */
export function teclaDeZoom(e: KeyboardEvent, zoom: Pick<ControlZoom, "tecla">): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if ((e.target as Element).closest("select, input, textarea, [role='slider']")) return false;
  if (!zoom.tecla(e.key)) return false;
  e.preventDefault();
  return true;
}
