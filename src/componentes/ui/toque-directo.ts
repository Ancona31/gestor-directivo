import type { MouseEvent, TouchEvent } from "react";

/**
 * Para los botones que se tocan justo después de deslizar una foto: tras un deslizamiento rápido,
 * Chrome puede tragarse el clic del siguiente toque. Con el dedo se responde al levantarlo (dentro
 * del botón) y se cancela el clic que vendría después, así que nunca cuenta doble ni le cae a lo que
 * quede debajo al cerrar. Con ratón y teclado, el clic de siempre.
 */
export function toqueDirecto(accion: (() => void) | undefined) {
  return {
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      if (!e.defaultPrevented) accion?.();
    },
    onTouchEnd: (e: TouchEvent<HTMLButtonElement>) => {
      const t = e.changedTouches[0];
      if (!t || e.touches.length > 0 || !e.cancelable) return;
      const r = e.currentTarget.getBoundingClientRect();
      const dentro =
        t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      if (!dentro) return;
      e.preventDefault();
      accion?.();
    },
  };
}
