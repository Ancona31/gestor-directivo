/**
 * «Actualizando»: se ve lo último de un módulo mientras llega lo de ahora. Lo enciende quien pone al
 * día la pantalla (AlInstante al volver por un enlace, el en vivo al volver con «atrás») y lo dice la
 * pila de avisos.
 */
import { useSyncExternalStore } from "react";

let cuantos = 0;
const oyentes = new Set<() => void>();
const sumar = (n: number) => {
  cuantos += n;
  for (const f of oyentes) f();
};

/** Devuelve con qué terminar (dos veces no descuenta de más). */
export function empezarActualizacion(): () => void {
  let termino = false;
  sumar(1);
  return () => {
    if (termino) return;
    termino = true;
    sumar(-1);
  };
}

export const useActualizando = () =>
  useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    () => cuantos > 0,
    () => false,
  );
