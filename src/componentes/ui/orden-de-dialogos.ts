/**
 * Qué ventana va encima de cuál. Next conserva la pantalla anterior oculta (<Activity>): sus <dialog> se cierran al
 * salir y, al volver, cada pieza abre el suyo en el orden en que está escrita, no en el que se abrieron, y la de abajo
 * podía quedar encima. Aquí se recuerda ese orden.
 */
const turnos = new WeakMap<HTMLDialogElement, number>();
let ultimo = 0;

/** `showModal`, y encima quedan las que se abrieron después de esta. */
export function mostrarDialogo(d: HTMLDialogElement) {
  const turno = turnos.get(d) ?? ++ultimo;
  turnos.set(d, turno);
  d.showModal();
  const encima = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")]
    .filter((x) => (turnos.get(x) ?? 0) > turno)
    .sort((a, b) => turnos.get(a)! - turnos.get(b)!);
  for (const x of encima) {
    x.close();
    x.showModal();
  }
}

/** Quien la abrió la cerró: si se vuelve a abrir, va encima de las que haya. No al ocultarse la pantalla. */
export const olvidarTurno = (d: HTMLDialogElement) => void turnos.delete(d);
