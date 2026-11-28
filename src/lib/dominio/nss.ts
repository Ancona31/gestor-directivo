/**
 * Número de Seguridad Social (NSS) del IMSS: 10 dígitos más un dígito verificador.
 * Estructura: subdelegación (2) · año de alta (2) · año de nacimiento (2) ·
 * consecutivo (4) · dígito verificador (1). El verificador es un Luhn sobre
 * los 10 primeros dígitos (pesos 1,2,1,2,… de izquierda a derecha).
 *
 * Se captura con o sin el verificador (10 u 11 dígitos; especificación del censo §3); si
 * viene, se valida. La forma canónica que se guarda es la de 10 dígitos: el verificador
 * siempre se recalcula (`nssCompleto`). Idéntico a `app.nss_canonico` en SQL (0016).
 * Con `{ verificadorOpcional: false }` se exigen los 11 (p. ej. al leer una cartilla).
 */

export type MotivoNssInvalido = "vacio" | "caracteres" | "longitud" | "verificador";

export type ResultadoNss =
  | {
      valido: true;
      /** Forma canónica: 10 dígitos, sin verificador. */
      nss: string;
      digitoVerificador: number;
      /** Los 11 dígitos, como en la cartilla. */
      completo: string;
      /** Si la captura traía el 11.º dígito. */
      conVerificador: boolean;
    }
  | { valido: false; motivo: MotivoNssInvalido; mensaje: string };

const MENSAJES: Record<MotivoNssInvalido, string> = {
  vacio: "El NSS está vacío.",
  caracteres: "El NSS solo puede tener dígitos.",
  longitud: "El NSS debe tener 10 dígitos (u 11 con el dígito verificador).",
  verificador: "El dígito verificador del NSS no coincide.",
};

const MENSAJE_ONCE = "El NSS debe tener 11 dígitos (con el verificador).";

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

/** Los 11 dígitos (con verificador) de un NSS canónico de 10. */
export function nssCompleto(diezDigitos: string): string {
  return diezDigitos + digitoVerificadorNss(diezDigitos).toString();
}

function invalido(motivo: MotivoNssInvalido): ResultadoNss {
  return { valido: false, motivo, mensaje: MENSAJES[motivo] };
}

export interface OpcionesNss {
  /**
   * Aceptar 10 dígitos sin verificador. Por omisión, sí (como la base de datos);
   * `false` exige los 11.
   */
  verificadorOpcional?: boolean;
}

/** Normaliza y valida un NSS de 10 u 11 dígitos. Si es válido devuelve la forma canónica. */
export function validarNss(entrada: string, opciones: OpcionesNss = {}): ResultadoNss {
  const limpio = normalizarNss(entrada);
  if (limpio === "") return invalido("vacio");
  if (!/^\d+$/.test(limpio)) return invalido("caracteres");
  if (opciones.verificadorOpcional === false && limpio.length !== 11) {
    return { valido: false, motivo: "longitud", mensaje: MENSAJE_ONCE };
  }
  if (limpio.length !== 10 && limpio.length !== 11) return invalido("longitud");
  const nss = limpio.slice(0, 10);
  const digitoVerificador = digitoVerificadorNss(nss);
  if (limpio.length === 11 && digitoVerificador !== Number(limpio[10])) {
    return invalido("verificador");
  }
  return {
    valido: true,
    nss,
    digitoVerificador,
    completo: nss + digitoVerificador.toString(),
    conVerificador: limpio.length === 11,
  };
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
 * NSS ficticio en su forma completa de 11 dígitos (verificador correcto), como
 * se ve en la cartilla; `validarNss` lo lleva a la forma canónica de 10.
 * Determinista: la misma semilla produce siempre el mismo NSS.
 * Solo para datos de prueba: no garantiza que el número no exista.
 */
export function generarNssDePrueba(semilla: number | string): string {
  const azar = generador(semillaNumerica(semilla));
  let diez = "";
  for (let i = 0; i < 10; i++) diez += Math.floor(azar() * 10).toString();
  return diez + digitoVerificadorNss(diez).toString();
}
