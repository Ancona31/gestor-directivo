/**
 * Cortes de laboratorio que pinta el censo (decisiones de Ángel, 28-nov-2026,
 * `docs/decisiones/2026-11-28-censo.md`). Son solo de referencia: marcan en
 * rojo, nunca bloquean. TSH no tiene corte confirmado todavía.
 */
export type ClaveLab = "hb" | "tp" | "plaquetas" | "glucosa" | "tsh";

interface Corte {
  /** Fuera de corte si el valor es estrictamente menor. */
  menorQue?: number;
  /** Fuera de corte si el valor es estrictamente mayor. */
  mayorQue?: number;
}

export const CORTES_LAB: Record<ClaveLab, Corte | null> = {
  hb: { menorQue: 10 }, // g/dL
  tp: { mayorQue: 15 }, // segundos; un TP bajo no es problema
  plaquetas: { menorQue: 150_000 }, // /µL
  glucosa: { menorQue: 60, mayorQue: 190 }, // mg/dL: hipoglucemia y descontrol (0711)
  tsh: null, // pendiente de definir con Ángel
};

export const LAB = {
  hb: { etiqueta: "Hb", unidad: "g/dL" },
  tp: { etiqueta: "TP", unidad: "s" },
  plaquetas: { etiqueta: "Plaq", unidad: "/µL" },
  glucosa: { etiqueta: "Glu", unidad: "mg/dL" },
  tsh: { etiqueta: "TSH", unidad: "mUI/L" },
} as const satisfies Record<ClaveLab, { etiqueta: string; unidad: string }>;

/** ¿El valor queda fuera del corte? Sin corte definido, nunca. */
export function fueraDeCorte(clave: ClaveLab, valor: number): boolean {
  const corte = CORTES_LAB[clave];
  if (!corte) return false;
  if (corte.menorQue !== undefined && valor < corte.menorQue) return true;
  if (corte.mayorQue !== undefined && valor > corte.mayorQue) return true;
  return false;
}

/** Estancia prolongada: más de 7 días naturales. */
export const DIAS_ESTANCIA_PROLONGADA = 7;
export const estanciaProlongada = (dias: number) => dias > DIAS_ESTANCIA_PROLONGADA;

/** Sangrado transquirúrgico por arriba del cual se sugiere Hb posquirúrgica. */
export const SANGRADO_SUGIERE_HB_ML = 100;
export const sangradoSugiereHb = (ml: number) => ml > SANGRADO_SUGIERE_HB_ML;
