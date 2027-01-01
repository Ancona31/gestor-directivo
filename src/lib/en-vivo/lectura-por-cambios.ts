/**
 * Una lista que la pantalla lee aparte (asignados, series), puesta al día con el registro de cambios: se
 * lee al montar si la página no la trajo y, después, solo cuando cambia algo de sus clases.
 */
import { esCursor } from "./cursor";
import type { Mirador, Mirando } from "./desde";
import { interesaA, type PantallaQueMira } from "./por-cambios";

export interface OpcionesLectura<T> {
  clases: PantallaQueMira;
  /** Con el que la página la trajo; null: hay que leerla. */
  cursor: string | null;
  /** La lista y el cursor con que se leyó (`leerConCursor`). Sin lista, no se pudo. */
  leer: () => Promise<{ cursor: string | null; valor: T | null } | null | undefined>;
  recibir: (valor: T) => void;
  guardando: () => boolean;
  yo: string | null;
  mirar: (m: Mirador) => Mirando;
}

export interface LecturaAlDia {
  /** La página la volvió a traer, con este cursor. */
  pintado: (cursor: string | null) => void;
  dejar: () => void;
}

export function mirarLectura<T>(o: OpcionesLectura<T>): LecturaAlDia {
  let vigente = true;
  let mirando: Mirando | null = null;
  const empezar = (cursor: string | null) => {
    mirando = o.mirar({
      cursor,
      interesa: interesaA(o.clases),
      // No mueve la pantalla: llega aunque se esté escribiendo.
      seguro: () => true,
      guardando: o.guardando,
      yo: o.yo,
      aplicar: () => void leer(),
    });
  };
  async function leer() {
    const r = await o.leer().catch(() => null);
    if (!vigente) return;
    const valor = r?.valor ?? null;
    if (valor !== null) o.recibir(valor);
    const cursor = valor !== null && r && esCursor(r.cursor) ? r.cursor : null;
    if (!mirando) return empezar(cursor);
    mirando.pintado(cursor);
    mirando.termino();
  }
  if (o.cursor === null) void leer();
  else empezar(o.cursor);
  return {
    pintado: (cursor) => cursor !== null && mirando?.pintado(cursor),
    dejar() {
      vigente = false;
      mirando?.dejar();
    },
  };
}
