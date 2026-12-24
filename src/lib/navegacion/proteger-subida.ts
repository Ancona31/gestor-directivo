import { ocupar } from "./momento-seguro";

/**
 * Pasado este rato sin tocar la pantalla, quien cierra la página no es la persona sino el bloqueo por
 * inactividad: no se le estorba con una pregunta (dejaría a la vista lo del paciente).
 */
const USO_RECIENTE_MS = 60_000;

const TOQUES = ["pointerdown", "keydown"] as const;
let ultimoToque = 0;
let activas = 0;

const alTocar = () => {
  ultimoToque = Date.now();
};
const alCerrar = (e: BeforeUnloadEvent) => {
  if (Date.now() - ultimoToque < USO_RECIENTE_MS) e.preventDefault();
};

/**
 * Mientras una foto o un documento no termina de guardarse: la app no se recarga sola y el navegador
 * pregunta antes de cerrar la pestaña (Safari de iPhone no lo permite). Devuelve con qué soltarla.
 */
export function protegerSubida(): () => void {
  const soltar = ocupar("subida");
  activas += 1;
  if (activas === 1) {
    // La subida empieza con un toque.
    alTocar();
    for (const t of TOQUES) window.addEventListener(t, alTocar, { capture: true, passive: true });
    window.addEventListener("beforeunload", alCerrar);
  }
  let suelta = false;
  return () => {
    if (suelta) return;
    suelta = true;
    soltar();
    activas -= 1;
    if (activas > 0) return;
    for (const t of TOQUES) window.removeEventListener(t, alTocar, { capture: true });
    window.removeEventListener("beforeunload", alCerrar);
  };
}
