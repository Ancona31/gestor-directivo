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

// ── La regla de captura (Quirófano y Piso; Ángel 17-dic) ──────────────────────
/*
 * En todo formulario donde alguien teclea un NSS: 10 dígitos obligatorios; el undécimo, el dígito
 * verificador, es OPCIONAL y, si se escribe, se comprueba con `validarNss`.
 *
 *   - 10 dígitos → válido.
 *   - 11 dígitos → si el verificador no cuadra, no se deja guardar («El dígito verificador no
 *     coincide; revisa el número.»); si cuadra, se acepta y se guardan solo los 10.
 *   - Menos de 10, más de 11, o algo que no sea número (espacios, guiones y puntos pegados no
 *     cuentan) → inválido.
 *
 * La forma que se guarda es siempre la de 10 (`nssParaGuardar`), en el cliente y otra vez en el
 * servidor antes de llamar a la base.
 */

/** Los dígitos obligatorios. */
export const NSS_DIGITOS = 10;
/** Con el dígito verificador (opcional). */
export const NSS_CON_VERIFICADOR = 11;

export const MENSAJE_VERIFICADOR_NSS = "El dígito verificador no coincide; revisa el número.";

export type MotivoNssCaptura = "vacio" | "caracteres" | "corto" | "largo" | "verificador";

export type ResultadoNssCaptura =
  | {
      valido: true;
      /** Los 10 dígitos que se guardan. */
      nss: string;
      /** Si se escribió también el verificador (y cuadró). */
      conVerificador: boolean;
    }
  | { valido: false; motivo: MotivoNssCaptura; mensaje: string };

const MENSAJES_CAPTURA: Record<MotivoNssCaptura, string> = {
  vacio: "Falta el NSS.",
  caracteres: "El NSS solo lleva números.",
  corto: "El NSS lleva 10 dígitos.",
  largo: "El NSS lleva 10 dígitos (11 con el verificador).",
  verificador: MENSAJE_VERIFICADOR_NSS,
};

const invalidoCaptura = (motivo: MotivoNssCaptura): ResultadoNssCaptura => ({
  valido: false,
  motivo,
  mensaje: MENSAJES_CAPTURA[motivo],
});

/** La regla de captura de arriba. */
export function validarNssCaptura(entrada: string | null | undefined): ResultadoNssCaptura {
  const limpio = normalizarNss(String(entrada ?? ""));
  if (limpio === "") return invalidoCaptura("vacio");
  if (!/^\d+$/.test(limpio)) return invalidoCaptura("caracteres");
  if (limpio.length < NSS_DIGITOS) return invalidoCaptura("corto");
  if (limpio.length > NSS_CON_VERIFICADOR) return invalidoCaptura("largo");
  const r = validarNss(limpio);
  if (!r.valido) return invalidoCaptura("verificador");
  return { valido: true, nss: r.nss, conVerificador: r.conVerificador };
}

/** Los 10 dígitos que se guardan, o null si el NSS no es válido. */
export function nssParaGuardar(entrada: string | null | undefined): string | null {
  const r = validarNssCaptura(entrada);
  return r.valido ? r.nss : null;
}

/** Lo que se deja escribir en el campo: solo dígitos, a lo más 11. */
export const limpiarNssCaptura = (s: string) => s.replace(/\D/g, "").slice(0, NSS_CON_VERIFICADOR);

export type TonoPistaNss = "ok" | "error" | null;

/**
 * El contador bajo el campo: «4 de 10 dígitos» → «NSS completo»; con el undécimo, «Verificador
 * correcto» o, si no cuadra, el aviso en rojo.
 */
export function pistaNssCaptura(entrada: string): { tono: TonoPistaNss; texto: string | null } {
  const limpio = normalizarNss(entrada ?? "");
  if (!limpio) return { tono: null, texto: null };
  const r = validarNssCaptura(limpio);
  if (r.valido)
    return { tono: "ok", texto: r.conVerificador ? "Verificador correcto" : "NSS completo" };
  if (r.motivo === "corto") return { tono: null, texto: `${limpio.length} de 10 dígitos` };
  return { tono: "error", texto: r.mensaje };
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
