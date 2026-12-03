/**
 * La línea de resumen de una sección plegada del Resumen de piso (S1): qué lleva (cuenta, partes,
 * rojo, vacía) y cómo se arma. La comparten todas las secciones (`secciones.ts`) y «Les falta algo»
 * (`resumen-les-falta.ts`).
 */

// ── El resumen de cada sección ────────────────────────────────────────────────

export interface ResumenSeccion {
  /** Lo que va en la pastilla: pacientes, renglones o la letra de la guardia. null = nada. */
  cuenta: string | null;
  /** Las partes de la línea, de más a menos grave (lo urgente primero). */
  partes: string[];
  /** Algo de adentro es urgente según la regla corta de la sección (§5.3). */
  rojo: boolean;
  /** Sin nada adentro: la sección no desaparece, se apaga. */
  vacia: boolean;
}

/** Cuántas partes caben en la línea (si no caben a lo ancho, se cortan en la segunda). */
export const PARTES_EN_LINEA = 3;

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** La línea completa, con la primera letra en mayúscula. */
export function lineaDe(r: Pick<ResumenSeccion, "partes">): string {
  const t = r.partes.join(" · ");
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

/**
 * Arma la línea: primero lo rojo, luego lo demás; hasta `PARTES_EN_LINEA`. Del médico de base,
 * «· N son tus pacientes» siempre al final (le toma el último lugar).
 */
export function armar(rojas: string[], grises: string[], tusPacientes = 0): string[] {
  const max = tusPacientes > 0 ? PARTES_EN_LINEA - 1 : PARTES_EN_LINEA;
  const partes = [...rojas, ...grises].slice(0, max);
  if (tusPacientes > 0)
    partes.push(tusPacientes === 1 ? "1 es tu paciente" : `${tusPacientes} son tus pacientes`);
  return partes;
}

export const vacia = (texto: string): ResumenSeccion => ({
  cuenta: null,
  partes: [texto],
  rojo: false,
  vacia: true,
});
