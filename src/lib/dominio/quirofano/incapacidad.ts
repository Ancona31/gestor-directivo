/**
 * Incapacidad de la consulta externa (quirofano-servicio.md §4; Ángel, 10-dic): riesgo de trabajo
 * (RT) o enfermedad general (EG), con su fecha de inicio. «Prolongada» la calcula la app: MÁS de
 * 100 días desde el inicio, sea RT o EG (umbral `incapacidad_prolongada_dias`, 0002). En compacto
 * es una píldora «RT» o «EG» con su color; prolongada, la misma píldora en rojo. No se escribe
 * «prolongada»: los días se ven en el detalle.
 */

import { diasEntre } from "./dia";

export type TipoIncapacidad = "RT" | "EG";

export interface Incapacidad {
  tipo: TipoIncapacidad;
  /** «AAAA-MM-DD». */
  inicio: string;
}

/** Umbral de fábrica: más de 100 días es prolongada. */
export const PROLONGADA_DIAS_DE_FABRICA = 100;

export const NOMBRE_INCAPACIDAD: Record<TipoIncapacidad, string> = {
  RT: "Riesgo de trabajo",
  EG: "Enfermedad general",
};

/** Días desde el inicio (el día de inicio cuenta como 0; nunca negativo). */
export function diasDeIncapacidad(inc: Incapacidad, hoy: string): number {
  return Math.max(0, diasEntre(inc.inicio, hoy));
}

/** ¿Prolongada? Más de `umbral` días (100 no; 101 sí). */
export function esProlongada(
  inc: Incapacidad | null | undefined,
  hoy: string,
  umbral: number = PROLONGADA_DIAS_DE_FABRICA,
): boolean {
  return !!inc && diasDeIncapacidad(inc, hoy) > umbral;
}

export type GrupoIncapacidad = "RT" | "EG" | "prolongada" | "sin";

/** Grupo para el orden sugerido de la cola. */
export function grupoIncapacidad(
  inc: Incapacidad | null | undefined,
  hoy: string,
  umbral: number = PROLONGADA_DIAS_DE_FABRICA,
): GrupoIncapacidad {
  if (!inc) return "sin";
  return esProlongada(inc, hoy, umbral) ? "prolongada" : inc.tipo;
}

export interface PildoraIncapacidad {
  texto: TipoIncapacidad;
  /** Color: el de RT, el de EG, o rojo si es prolongada. */
  tono: "rt" | "eg" | "prolongada";
  dias: number;
  /** «Riesgo de trabajo · 132 días · prolongada». */
  descripcion: string;
}

export function pildoraIncapacidad(
  inc: Incapacidad | null | undefined,
  hoy: string,
  umbral: number = PROLONGADA_DIAS_DE_FABRICA,
): PildoraIncapacidad | null {
  if (!inc) return null;
  const dias = diasDeIncapacidad(inc, hoy);
  const prol = dias > umbral;
  return {
    texto: inc.tipo,
    tono: prol ? "prolongada" : inc.tipo === "RT" ? "rt" : "eg",
    dias,
    descripcion: `${NOMBRE_INCAPACIDAD[inc.tipo]} · ${dias} día${dias === 1 ? "" : "s"}${
      prol ? " · prolongada" : ""
    }`,
  };
}
