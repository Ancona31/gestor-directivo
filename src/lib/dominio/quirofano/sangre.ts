/**
 * Sangre de la cirugía: paquetes globulares (1–10) y tipo (plan técnico §1.2: `sangre_paquetes`,
 * `sangre_tipo` en `O+`, `O-`, …, `sin_tipificar`). En pantalla el signo menos es «−» y el Rh
 * negativo se resalta («2 · O−»); sin tipificar se ve «¿?».
 */

export const TIPOS_SANGRE = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"] as const;
export type TipoSangreConocido = (typeof TIPOS_SANGRE)[number];
export type TipoSangre = TipoSangreConocido | "sin_tipificar";

export interface Sangre {
  paquetes: number;
  tipo: TipoSangre;
}

export function esTipoSangre(valor: string): valor is TipoSangre {
  return valor === "sin_tipificar" || (TIPOS_SANGRE as readonly string[]).includes(valor);
}

/** «O-» → «O−»; sin tipificar → «¿?». */
export function tipoVisible(tipo: TipoSangre): string {
  return tipo === "sin_tipificar" ? "¿?" : tipo.replace("-", "−");
}

export function esRhNegativo(tipo: TipoSangre): boolean {
  return tipo !== "sin_tipificar" && tipo.endsWith("-");
}

/** «2 · O−». */
export function textoSangreCorto(s: Sangre): string {
  return `${s.paquetes} · ${tipoVisible(s.tipo)}`;
}

/** «Sangre: 2 paquetes O−» · «Sangre: 1 paquete sin tipificar». */
export function textoSangre(s: Sangre): string {
  return `Sangre: ${s.paquetes} paquete${s.paquetes === 1 ? "" : "s"} ${
    s.tipo === "sin_tipificar" ? "sin tipificar" : tipoVisible(s.tipo)
  }`;
}

/** Paquetes válidos (1–10, entero). */
export function paquetesValidos(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 10;
}
