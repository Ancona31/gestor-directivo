import type { EstadoModo } from "./tipos";

/**
 * ¿Lo que se fue de la vista se fue por algo que hizo quien mira? No se anota al tocar: cancelar una
 * hoja o un guardado que falla dejaría la marca puesta, y lo siguiente que hiciera otra persona pasaría
 * por propio. Se compara lo que quien mira tenía hecho en ese pendiente cuando se vio y lo que tiene
 * ahora: solo cuenta lo nuevo que ya consta en la base (o el «Hecho» en camino, que se quita si falla).
 * Puro.
 */
export type Actos = Readonly<Record<string, readonly string[]>>;

/** Cómo se suelta un paso cuando fue quien lo llevaba; «otro_lo_hizo» y lo que venció no son suyos. */
const POR_MI = new Set(["hecho", "paso", "mas_tarde", "no_se_pudo"]);

export function actosPropios(
  id: string,
  estado: EstadoModo | null,
  oculto: (id: string) => boolean,
  saltados: ReadonlySet<string>,
): readonly string[] {
  const r: string[] = [];
  if (oculto(id)) r.push("hecho");
  if (saltados.has(id)) r.push("saltado");
  if (!estado?.yo) return r;
  for (const t of estado.tomas) {
    if (t.pendienteId !== id || t.persona.id !== estado.yo) continue;
    r.push(`tomado:${t.tomadaEn}`);
    if (t.soltadaMotivo && POR_MI.has(t.soltadaMotivo)) r.push(`soltado:${t.soltadaEn}`);
  }
  for (const a of estado.aplazamientos)
    if (a.pendienteId === id && a.persona.id === estado.yo) r.push(`aplazado:${a.en}`);
  return r;
}

/** Todos los que se veían llevan algo nuevo de quien mira. */
export function loHizoQuienMira(antes: Actos, ahora: (id: string) => readonly string[]): boolean {
  const vistos = Object.entries(antes);
  return (
    vistos.length > 0 &&
    vistos.every(([id, habia]) => ahora(id).some((acto) => !habia.includes(acto)))
  );
}
