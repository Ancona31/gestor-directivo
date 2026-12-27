/**
 * «Actualizando»: se ve lo último de un módulo mientras llega lo de ahora. Lo enciende quien pone al
 * día la pantalla (AlInstante al volver por un enlace, el en vivo al volver con «atrás») y lo dice la
 * pila de avisos.
 */
import { useSyncExternalStore } from "react";
import { sinRed } from "@/lib/navegacion/sin-red";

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

/**
 * Lo de ahora ya se leyó, o no hay lectura en camino. false: no llegó en `topeMs`, o no hay red. Para no guardar sobre lo
 * que la pantalla enseña de antes.
 */
export function esperarLoDeAhora(topeMs: number): Promise<boolean> {
  if (cuantos === 0) return Promise.resolve(true);
  if (sinRed() || !navigator.onLine) return Promise.resolve(false);
  return new Promise((contestar) => {
    const terminar = (llego: boolean) => {
      clearTimeout(tope);
      oyentes.delete(mirar);
      contestar(llego);
    };
    const mirar = () => {
      if (cuantos === 0) terminar(true);
    };
    const tope = setTimeout(() => terminar(false), topeMs);
    oyentes.add(mirar);
  });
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
