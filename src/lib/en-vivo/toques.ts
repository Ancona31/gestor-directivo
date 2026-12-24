/**
 * ¿La persona usó esta pestaña hace poco? Solo así pudo guardar algo desde aquí; si no, un aviso
 * suyo viene de otro de sus equipos y no hay lectura propia que esperar (`pudoSerAqui`, al-dia.ts).
 */
const RECIENTE_MS = 30_000;

export function vigilarToques(doc: EventTarget = document) {
  let ultimo = -Infinity;
  const tocar = () => {
    ultimo = Date.now();
  };
  doc.addEventListener("pointerdown", tocar, { capture: true });
  doc.addEventListener("keydown", tocar, { capture: true });
  return {
    recientes: () => Date.now() - ultimo < RECIENTE_MS,
    quitar() {
      doc.removeEventListener("pointerdown", tocar, { capture: true });
      doc.removeEventListener("keydown", tocar, { capture: true });
    },
  };
}
