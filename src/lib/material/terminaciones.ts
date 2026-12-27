/**
 * La terminación de una clave («060.725.5338.00.01» → «.00.01»). La misma clave del catálogo con distinta terminación son
 * piezas distintas (migración 1422): cada una con su renglón y su precio en el contrato, y en el pedido y en lo usado.
 */
export interface Terminacion {
  terminacion: string;
  /** Lo que dice de ella el Excel del contrato. */
  descripcion: string | null;
}
/** clave → las que trae su contrato ese día. Con terminación vacía, la clave sola: solo viene si además trae otras. */
export type Terminaciones = Record<string, Terminacion[]>;

const CON_TERMINACION = /^\d{2,3}[.\-_/ ]+\d{2,3}[.\-_/ ]+\d{3,4}((?:[.\-_/ ]+\d{2}){1,2})$/;

/** Lo que trae una clave escrita después de la del catálogo («.00.01»), o vacío. */
export const terminacionEscrita = (clave: string): string =>
  (CON_TERMINACION.exec(clave.trim())?.[1].match(/\d{2}/g) ?? []).map((x) => `.${x}`).join("");

export const claveCompleta = (r: { clave: string | null; terminacion?: string | null }): string =>
  `${r.clave ?? ""}${r.terminacion ?? ""}`;

/** Filas de app.terminaciones_material. */
export function terminacionesDe(v: unknown): Terminaciones {
  const t: Terminaciones = {};
  for (const f of Array.isArray(v) ? (v as Record<string, unknown>[]) : []) {
    if (typeof f?.clave !== "string" || typeof f.terminacion !== "string") continue;
    (t[f.clave] ??= []).push({
      terminacion: f.terminacion,
      descripcion: typeof f.descripcion === "string" && f.descripcion ? f.descripcion : null,
    });
  }
  return t;
}

/** ¿No se ha dicho cuál se quiere, o se dijo una que el contrato no trae? */
export const faltaTerminacion = (suyas: readonly Terminacion[], elegida: string): boolean =>
  suyas.length > (elegida ? 0 : 1) && !suyas.some((x) => x.terminacion === elegida);

/** La única que hay de una clave; vacío si no lleva o hay varias. */
export const unicaDe = (t: Terminaciones, clave: string | null): string => {
  const suyas = t[clave ?? ""] ?? [];
  return suyas.length === 1 ? suyas[0].terminacion : "";
};
