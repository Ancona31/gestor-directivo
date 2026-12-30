import type { EstadoModo } from "./tipos";

/**
 * ¿Lo que se fue de la vista se fue por algo que hizo quien mira EN ESTA PANTALLA? La misma persona puede
 * tener dos aparatos con el mismo enlace: lo que hizo en el otro cuenta como cambio ajeno, igual que lo de
 * cualquier compañero. Por eso no basta con que conste a su nombre en la base:
 *
 *  · «Empezar»: la tanda lleva la clave que se generó al tocar aquí.
 *  · «Hecho»: se quita de la vista aquí, y vuelve si no se guardó.
 *  · «No ahora», «No se pudo», «Voy yo» e imprimir: se tocó aquí, se guardó desde aquí y consta en la base.
 *    Tocar sin guardar (cancelar la hoja, un error) no lo hace propio.
 * Puro.
 */
export type Actos = Readonly<Record<string, readonly string[]>>;

/** Lo que consta de la persona, sin importar desde dónde lo hizo. */
export interface Consta {
  en: string;
  acto: string;
}
/** Un toque en esta pantalla: lo que ya constaba y cuántos se habían guardado desde aquí. */
export interface Intento {
  previos: readonly string[];
  guardados: number;
  /** Lo que constó de él la primera vez que se vio. */
  suyos?: readonly string[];
}
export interface EstaPantalla {
  oculto: (id: string) => boolean;
  saltados: ReadonlySet<string>;
  /** Claves de las tandas que se empezaron aquí. */
  tandas: Pick<ReadonlySet<string>, "has">;
  intentos: ReadonlyMap<string, Intento>;
  /** Cuántas veces se guardó algo de ese pendiente desde aquí. */
  guardados: (id: string) => number;
  /** ¿Todavía se espera ver algo de lo que se le hizo aquí (`esperados.ts`)? */
  seEspera: (id: string) => boolean;
}

/** Cómo se suelta un paso cuando fue quien lo llevaba; «otro_lo_hizo» y lo que venció no son suyos. */
const POR_MI = new Set(["paso", "mas_tarde", "no_se_pudo"]);

export function loQueConsta(id: string, estado: EstadoModo | null): Consta[] {
  if (!estado?.yo) return [];
  const r: Consta[] = [];
  for (const t of estado.tomas) {
    if (t.pendienteId !== id || t.persona.id !== estado.yo) continue;
    r.push({ en: t.tomadaEn, acto: `tomado:${t.tomadaEn}` });
    if (t.soltadaEn && t.soltadaMotivo && POR_MI.has(t.soltadaMotivo))
      r.push({ en: t.soltadaEn, acto: `soltado:${t.soltadaEn}` });
  }
  for (const a of estado.aplazamientos)
    if (a.pendienteId === id && a.persona.id === estado.yo)
      r.push({ en: a.en, acto: `aplazado:${a.en}` });
  return r;
}

/** Lo que hizo el último toque de aquí. */
export function loDelIntento(
  id: string,
  aqui: Pick<EstaPantalla, "intentos" | "guardados" | "seEspera">,
  consta: readonly Consta[],
): readonly string[] {
  const intento = aqui.intentos.get(id);
  if (intento?.suyos) return intento.suyos;
  if (!intento || aqui.guardados(id) <= intento.guardados || !aqui.seEspera(id)) return [];
  // Es el primero que no constaba; los de después pueden ser del otro aparato.
  const nuevos = consta.filter((c) => !intento.previos.includes(c.acto));
  const primero = nuevos.reduce((m, c) => (!m || c.en < m ? c.en : m), "");
  return [...new Set(nuevos.filter((c) => c.en === primero).map((c) => c.acto))];
}

export function actosPropios(
  id: string,
  estado: EstadoModo | null,
  aqui: EstaPantalla,
  consta: readonly Consta[] = loQueConsta(id, estado),
): readonly string[] {
  const r: string[] = [];
  if (aqui.oculto(id)) r.push("hecho");
  if (aqui.saltados.has(id)) r.push("saltado");
  for (const t of estado?.tomas ?? [])
    if (t.pendienteId === id && aqui.tandas.has(t.tanda)) r.push(`tomado:${t.tomadaEn}`);
  for (const acto of loDelIntento(id, aqui, consta)) if (!r.includes(acto)) r.push(acto);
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
