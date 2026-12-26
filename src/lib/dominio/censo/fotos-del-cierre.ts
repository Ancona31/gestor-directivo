/**
 * La foto con que se cerró un pendiente de imagen (Ángel, 26 dic): cómo se llama y cuáles se guardaron en ese mismo
 * guardado, para que «Deshacer» regrese las dos cosas, la foto y el pendiente. Puro.
 */
import { esDeImagen } from "./ciclo";
import { ETIQUETA_PENDIENTE } from "./etiquetas";
import type { Adjunto } from "./laboratorios";
import type { TipoPendiente } from "./tipos";

/** Lo que dice el cierre con foto; el de la lesión y el control sigue con sus vistas («Con foto: Rx AP», 1129). */
export const NOTA_CON_FOTO = "Con foto";

/** Como se lee en la hoja de fotos y en su aviso: «TAC de tobillo», «Tele de tórax». */
export const nombreDeImagen = (p: { tipo: TipoPendiente; descripcion?: string | null }): string =>
  p.descripcion?.trim() || ETIQUETA_PENDIENTE[p.tipo];

/** Un cierre ya guardado, como lo traen las listas. */
export interface CierreDePendiente {
  pendienteId: string;
  tipo: TipoPendiente;
  cerradoEn: string | null;
  /** Quién lo cerró. */
  por: string | null;
  nota: string | null;
}

export const seCerroConSuFoto = (c: Pick<CierreDePendiente, "tipo" | "nota">): boolean =>
  esDeImagen(c.tipo) && Boolean(c.nota?.startsWith(NOTA_CON_FOTO));

/** Entre una foto y la que sigue, o el cierre, no hay más que la red: más de esto ya es otro guardado. */
const MISMO_GUARDADO_MS = 2 * 60_000;

/**
 * Las fotos que se guardaron junto con ese cierre: de quien cerró, en ese pendiente, una tras otra justo antes. Las de
 * otra persona y las que ya tenía se quedan.
 */
export function fotosDeEseCierre(fotos: readonly Adjunto[], c: CierreDePendiente): string[] {
  if (!c.cerradoEn || !c.por || !seCerroConSuFoto(c)) return [];
  let hasta = Date.parse(c.cerradoEn);
  const suyas: string[] = [];
  const deAtras = fotos
    .filter((f) => f.pendiente_id === c.pendienteId && f.creado_por?.id === c.por)
    .filter((f) => Date.parse(f.subido_en) <= hasta)
    .sort((a, b) => Date.parse(b.subido_en) - Date.parse(a.subido_en));
  for (const f of deAtras) {
    if (hasta - Date.parse(f.subido_en) > MISMO_GUARDADO_MS) break;
    suyas.push(f.archivo_id);
    // Solo la lesión y el control guardan varias a la vez; las demás van en una.
    if (!f.vista) break;
    hasta = Date.parse(f.creado_en);
  }
  return suyas;
}
