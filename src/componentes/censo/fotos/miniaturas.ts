import { TOPE_ARCHIVOS_POR_PETICION } from "@/lib/archivos/ids";
import type { Miniaturas } from "@/lib/dominio/censo/miniaturas";
import { leerApi } from "@/lib/navegacion/leer-api";
import { crearLote } from "@/lib/navegacion/lote";

/** La miniatura de una foto (null: no tiene). Las de una pantalla se piden juntas. */
const pedirMiniatura = crearLote<string | null>(
  async (ids) => {
    const r = await leerApi(`/api/censo/adjuntos/miniaturas?archivos=${ids.join(",")}`);
    return ((await r.json()) as { valor: Miniaturas }).valor;
  },
  { tope: TOPE_ARCHIVOS_POR_PETICION },
);

export interface CajaDeMiniaturas {
  ver: (archivoId: string) => Promise<string | null>;
  /** Las que llegaron con la lista (su lectura ya se registró). */
  sembrar: (miniaturas: Miniaturas) => void;
  soltar: () => void;
}

/** En memoria, para la ficha o la tarjeta que se está viendo: cada una se pide una vez. */
export function crearMiniaturas(
  pedir: (archivoId: string) => Promise<string | null | undefined> = pedirMiniatura,
): CajaDeMiniaturas {
  const guardadas = new Map<string, Promise<string | null>>();
  return {
    ver(id) {
      let p = guardadas.get(id);
      if (!p) {
        p = pedir(id).then((m) => m ?? null);
        guardadas.set(id, p);
        // Si falla, se puede volver a pedir.
        p.catch(() => guardadas.delete(id));
      }
      return p;
    },
    sembrar(miniaturas) {
      for (const [id, m] of Object.entries(miniaturas)) guardadas.set(id, Promise.resolve(m));
    },
    soltar: () => guardadas.clear(),
  };
}
