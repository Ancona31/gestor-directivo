/**
 * Los pendientes nuevos que quien mira acaba de ver al abrir la ficha: su marca se quita en todas
 * las listas en el momento, sin volver a leer el censo. Los datos que ya están en pantalla (o en
 * memoria, al regresar con «atrás») todavía dicen «nuevo»; esto lo corrige hasta la siguiente
 * lectura. Si no se guardó, la marca vuelve. Solo ids, solo en memoria.
 */
import { useSyncExternalStore } from "react";

const NINGUNO: ReadonlySet<string> = new Set();
let vistos: ReadonlySet<string> = NINGUNO;
const oyentes = new Set<() => void>();

function poner(nuevos: ReadonlySet<string>) {
  vistos = nuevos;
  oyentes.forEach((f) => f());
}

export function darPorVistos(ids: readonly string[]) {
  if (ids.some((id) => !vistos.has(id))) poner(new Set([...vistos, ...ids]));
}

/** No se guardó: vuelven a ser nuevos. */
export function volverANuevos(ids: readonly string[]) {
  if (ids.some((id) => vistos.has(id)))
    poner(new Set([...vistos].filter((id) => !ids.includes(id))));
}

/** Puede entrar otra persona en este aparato: lo que vio la anterior no cuenta para ella. */
export function olvidarVistos() {
  if (vistos.size) poner(NINGUNO);
}

export function useVistos(): ReadonlySet<string> {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => vistos,
    () => NINGUNO,
  );
}

/** ¿Sigue siendo nuevo para quien mira? */
export function sigueNuevo(
  x: { id: string; nuevo?: boolean | null },
  deVistos: ReadonlySet<string>,
): boolean {
  return Boolean(x.nuevo) && !deVistos.has(x.id);
}
