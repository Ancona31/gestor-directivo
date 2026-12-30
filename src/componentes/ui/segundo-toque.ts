/**
 * Al tocar un botón que se quita (el de un aviso), el segundo de un doble toque caía en lo que estaba detrás, o lo
 * elegía dos veces. Durante un momento no cuenta lo que se toque ahí mismo, hasta que se toque
 * en otro lugar.
 */

/** Los dobles toques medidos llegan a 0.7 s. */
export const SEGUNDO_TOQUE_MS = 800;
/** El dedo no cae dos veces en el mismo punto. */
const CERCA_PX = 32;
const TOQUES = ["pointerdown", "mousedown", "click"] as const;

export function sinSegundoToque(primero: Pick<MouseEvent, "clientX" | "clientY" | "detail">): void {
  // Con el teclado no hay un lugar donde caiga.
  if (!primero.detail) return;
  const terminar = () => {
    window.clearTimeout(reloj);
    for (const t of TOQUES) window.removeEventListener(t, tragar, { capture: true });
  };
  const tragar = (e: MouseEvent) => {
    if (e.type === "click" && !e.detail) return;
    // Ya tocó otra cosa: si regresa aquí, es a propósito.
    if (Math.hypot(e.clientX - primero.clientX, e.clientY - primero.clientY) > CERCA_PX)
      return terminar();
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // En `window` y al bajar: antes que cualquier otro.
  for (const t of TOQUES) window.addEventListener(t, tragar, { capture: true });
  const reloj = window.setTimeout(terminar, SEGUNDO_TOQUE_MS);
}
