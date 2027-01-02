/**
 * Una lista que la pantalla lee aparte (asignados, series), puesta al día con el registro de cambios: se
 * lee al montar si la página no la trajo y, después, solo cuando cambia algo de sus clases.
 */
import { esCursor, esPosterior } from "./cursor";
import type { Mirador, Mirando } from "./desde";
import { interesaASuLista, type PantallaQueMira } from "./por-cambios";

export interface OpcionesLectura<T> {
  clases: PantallaQueMira;
  /** Con el que la página la trajo, o con el que se pintó ella si se da `primera`; null: hay que leerla. */
  cursor: string | null;
  /**
   * La página no la trajo: se lee al montar. Sin pedir otro cursor: se lee después que la página, así que trae al
   * menos lo mismo. null: no se pudo.
   */
  primera?: () => Promise<T | null | undefined>;
  /** Los internamientos de la lista; null si aún no se lee. Sin esto, le toca lo de cualquiera. */
  suyos?: () => ReadonlySet<string> | null;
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
  let leida = false;
  /** El de lo más nuevo que se ha visto. */
  let ultimo = o.cursor;
  const empezar = (cursor: string | null) => {
    mirando = o.mirar({
      cursor,
      interesa: interesaASuLista(o.clases, o.suyos ?? (() => null)),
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
    // Salió antes que lo que ya se ve y llegó después: no lo tapa.
    if (valor !== null && esPosterior(ultimo, r!.cursor))
      return mirando ? mirando.termino() : empezar(ultimo);
    if (valor !== null) {
      leida = true;
      o.recibir(valor);
    }
    const cursor = valor !== null && r && esCursor(r.cursor) ? r.cursor : null;
    ultimo = cursor ?? ultimo;
    if (!mirando) return empezar(cursor);
    mirando.pintado(cursor);
    mirando.termino();
  }
  async function empezarLeyendo(primera: NonNullable<typeof o.primera>) {
    const valor = (await primera().catch(() => null)) ?? null;
    // Mientras, cambió algo suyo y ya se leyó otra vez.
    if (!vigente || leida) return;
    if (valor !== null) o.recibir(valor);
    else mirando?.pintado(null);
  }
  if (o.cursor === null) void leer();
  else {
    empezar(o.cursor);
    if (o.primera) void empezarLeyendo(o.primera);
  }
  return {
    pintado(cursor) {
      if (cursor === null) return;
      if (!esPosterior(ultimo, cursor)) ultimo = cursor;
      mirando?.pintado(cursor);
    },
    dejar() {
      vigente = false;
      mirando?.dejar();
    },
  };
}
