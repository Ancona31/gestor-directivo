/**
 * El código se pide al programar (decisión de Ángel, 18-dic-2026; migración 1138).
 *
 * «El código es obligatorio en todos lados.» Al programar a un paciente de Piso cuya cirugía aún no
 * tiene código CIE-9 (o cuya estancia no tiene CIE-10), la hoja de programar pide el código y su
 * complemento ANTES de dar fecha; sin ellos no se programa. Si no falta nada, la hoja queda como
 * siempre. Lo mismo sirve para completar lo que ya se programó sin código (de antes de 1138).
 *
 * Puro: sin DOM ni red. La regla que manda es la de la base (app.fn_ms_programar,
 * app.fn_completar_codigo); esto es la cortesía de decirlo antes.
 */
import { errorComplementoDe, type CodigoYComplemento } from "./cie";

/** Qué le falta: el código de la operación, el del diagnóstico o los dos. */
export interface FaltaCodigo {
  operacion: boolean;
  diagnostico: boolean;
}

/** Lo que el médico eligió y escribió en la hoja. */
export interface CapturaCodigos {
  operacion: CodigoYComplemento;
  diagnostico: CodigoYComplemento;
}

/** Captura vacía (los buscadores empiezan sin código y el complemento vacío). */
export const CAPTURA_VACIA: CapturaCodigos = {
  operacion: { codigo: null, texto: "" },
  diagnostico: { codigo: null, texto: "" },
};

/**
 * Lo que todavía falta para poder programar, en una frase, o null si ya está (o si no faltaba
 * nada). Primero la operación, luego el diagnóstico.
 */
export function faltaParaProgramar(
  falta: FaltaCodigo | null | undefined,
  c: CapturaCodigos,
): string | null {
  if (!falta) return null;
  if (falta.operacion) {
    if (!c.operacion.codigo) return "Falta elegir el código de la operación.";
    const e = errorComplementoDe("cie9", c.operacion);
    if (e) return `${e}.`;
  }
  if (falta.diagnostico) {
    if (!c.diagnostico.codigo) return "Falta elegir el código del diagnóstico.";
    const e = errorComplementoDe("cie10", c.diagnostico);
    if (e) return `${e}.`;
  }
  return null;
}

/** Lo que se manda a la base: solo lo que faltaba, con su código y su complemento. */
export function codigosParaProgramar(
  falta: FaltaCodigo | null | undefined,
  c: CapturaCodigos,
): {
  operacion?: { codigo: string; complemento: string };
  diagnostico?: { codigo: string; complemento: string };
} {
  if (!falta) return {};
  const de = (x: CodigoYComplemento) =>
    x.codigo ? { codigo: x.codigo.codigo, complemento: x.texto.replace(/\s+/g, " ").trim() } : null;
  const op = falta.operacion ? de(c.operacion) : null;
  const dx = falta.diagnostico ? de(c.diagnostico) : null;
  return { ...(op ? { operacion: op } : {}), ...(dx ? { diagnostico: dx } : {}) };
}

/**
 * El error del complemento que se muestra bajo el campo: solo cuando ya escribió algo (vacío, lo
 * dice la línea de «Falta…»; no se pinta en rojo antes de escribir).
 */
export function errorVisibleComplemento(
  catalogo: "cie9" | "cie10",
  x: CodigoYComplemento,
): string | undefined {
  return (x.texto.trim() && errorComplementoDe(catalogo, x)) || undefined;
}
