/**
 * Número de Seguridad Social (NSS) del IMSS: 11 dígitos.
 * Estructura: subdelegación (2) · año de alta (2) · año de nacimiento (2) ·
 * consecutivo (4) · dígito verificador (1). El verificador es un Luhn sobre
 * los 10 primeros dígitos (pesos 1,2,1,2,… de izquierda a derecha).
 *
 * La especificación del censo (§3) admite capturarlo con o sin el verificador:
 * con `{ verificadorOpcional: true }` se aceptan 10 dígitos (sin comprobar) u
 * 11 (comprobando el verificador).
 */

export type MotivoNssInvalido = "vacio" | "caracteres" | "longitud" | "verificador";

export type ResultadoNss =
  | { valido: true; nss: string; conVerificador: boolean }
  | { valido: false; motivo: MotivoNssInvalido; mensaje: string };

const MENSAJES: Record<MotivoNssInvalido, string> = {
  vacio: "El NSS está vacío.",
  caracteres: "El NSS solo puede tener dígitos.",
  longitud: "El NSS debe tener 11 dígitos (o 10 sin el verificador, donde se permita).",
  verificador: "El dígito verificador del NSS no coincide.",
};

/** Quita espacios, guiones y puntos. No valida. */
export function normalizarNss(entrada: string): string {
  return entrada.replace(/[\s\-.]/g, "");
}

/** Dígito verificador (0–9) para los 10 primeros dígitos de un NSS. */
export function digitoVerificadorNss(diezDigitos: string): number {
  if (!/^\d{10}$/.test(diezDigitos)) {
    throw new Error("Se esperaban exactamente 10 dígitos.");
  }
  let suma = 0;
  for (let i = 0; i < 10; i++) {
    let producto = Number(diezDigitos[i]) * (i % 2 === 0 ? 1 : 2);
    if (producto > 9) producto -= 9;
    suma += producto;
  }
  return (10 - (suma % 10)) % 10;
}

function invalido(motivo: MotivoNssInvalido): ResultadoNss {
  return { valido: false, motivo, mensaje: MENSAJES[motivo] };
}

export interface OpcionesNss {
  /** Aceptar 10 dígitos sin verificador (captura del censo). Por omisión, no. */
  verificadorOpcional?: boolean;
}

/** Normaliza y valida un NSS. Si es válido devuelve la forma normalizada. */
export function validarNss(entrada: string, opciones: OpcionesNss = {}): ResultadoNss {
  const nss = normalizarNss(entrada);
  if (nss === "") return invalido("vacio");
  if (!/^\d+$/.test(nss)) return invalido("caracteres");
  if (opciones.verificadorOpcional && nss.length === 10) return { valido: true, nss, conVerificador: false };
  if (nss.length !== 11) return invalido("longitud");
  if (digitoVerificadorNss(nss.slice(0, 10)) !== Number(nss[10])) {
    return invalido("verificador");
  }
  return { valido: true, nss, conVerificador: true };
}

/** Generador pseudoaleatorio determinista (mulberry32). */
function generador(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function semillaNumerica(semilla: number | string): number {
  if (typeof semilla === "number") return Math.trunc(semilla);
  let h = 2166136261;
  for (let i = 0; i < semilla.length; i++) {
    h = Math.imul(h ^ semilla.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/**
 * NSS de formato válido (verificador correcto) para datos ficticios.
 * Determinista: la misma semilla produce siempre el mismo NSS.
 * Solo para datos de prueba: no garantiza que el número no exista.
 */
export function generarNssDePrueba(semilla: number | string): string {
  const azar = generador(semillaNumerica(semilla));
  let diez = "";
  for (let i = 0; i < 10; i++) diez += Math.floor(azar() * 10).toString();
  return diez + digitoVerificadorNss(diez).toString();
}
