import { ocupacionesEnCurso } from "./momento-seguro";

/**
 * Salir de la cuenta corta lo que está subiendo: vive en la memoria de la pestaña y la sesión con la
 * que se guarda se cierra. Quien sale por su voluntad (cerrar sesión, terminar, cerrar sus accesos)
 * pasa por aquí: si hay algo sin terminar de guardar, primero se le pregunta.
 */
type Pregunta = (salir: () => void) => void;
let preguntar: Pregunta | null = null;

/** Quien enseña la pregunta (_piso/AntesDeSalir.tsx). Devuelve con qué quitarse. */
export function alPreguntarAntesDeSalir(f: Pregunta): () => void {
  preguntar = f;
  return () => {
    if (preguntar === f) preguntar = null;
  };
}

/** Sale en el acto si no hay nada sin guardar; si lo hay, solo cuando la persona lo confirma. */
export function salirConCuidado(salir: () => void): void {
  if (ocupacionesEnCurso().subida === 0 || !preguntar) return salir();
  preguntar(salir);
}
