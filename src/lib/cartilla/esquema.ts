/**
 * Esquema de la salida del proveedor y su validación estricta. El mismo esquema se le pide a
 * Gemini como salida estructurada (subconjunto de JSON Schema que acepta) y aquí se vuelve a
 * validar: la salida del modelo se trata como datos no confiables. Lo que no cuadra exactamente
 * se rechaza (no se "arregla").
 */
import {
  CALIDADES_FOTO,
  ESTADOS_TRANSCRIPCION,
  OBSTRUCCIONES,
  RENGLONES,
  type CalidadFoto,
  type EstadoTranscripcion,
  type LecturaCruda,
  type NombreRenglon,
  type Obstruccion,
  type RenglonLeido,
} from "./tipos";

/** Tope de caracteres por renglón: el más largo de la cartilla (nombres) cabe de sobra. */
export const MAXIMO_CARACTERES_RENGLON = 80;

const DESCRIPCIONES: Record<NombreRenglon, string> = {
  nss: "Valor bajo 'No. SEG SOCIAL:' tal como está impreso (10 dígitos, guion y verificador).",
  agregado: "Valor bajo 'AGREGADO MEDICO', 8 caracteres sin espacios.",
  apellidos: "Primer renglón de 'NOMBRE:' (los apellidos), en mayúsculas como está impreso.",
  nombres: "Segundo renglón de 'NOMBRE:' (el o los nombres), en mayúsculas como está impreso.",
  curp: "Valor de 'CURP:' (18 caracteres).",
  edad: "Casilla 'EDAD:' tal como está, con ceros a la izquierda.",
  nacimiento_dia: "Casilla 'DIA' de 'LUGAR Y FECHA DE NACIMIENTO:'.",
  nacimiento_mes: "Casilla 'MES' de 'LUGAR Y FECHA DE NACIMIENTO:'.",
  nacimiento_anio: "Casilla 'AÑO' de 'LUGAR Y FECHA DE NACIMIENTO:'.",
};

function esquemaRenglon(descripcion: string) {
  return {
    type: "object",
    description: descripcion,
    properties: {
      texto: {
        type: ["string", "null"],
        description:
          "Transcripción literal. Cada carácter que no se distinga con certeza va como '?'. null si no se ve nada.",
      },
      estado: { type: "string", enum: [...ESTADOS_TRANSCRIPCION] },
      obstruccion: { type: "string", enum: [...OBSTRUCCIONES] },
    },
    required: ["texto", "estado", "obstruccion"],
  } as const;
}

/** JSON Schema de la lectura (lo que se le pide al modelo). */
export const ESQUEMA_LECTURA = {
  type: "object",
  properties: {
    es_cartilla: {
      type: "boolean",
      description: "true solo si la foto es una cartilla con el layout descrito.",
    },
    calidad: { type: "string", enum: [...CALIDADES_FOTO] },
    renglones: {
      type: "object",
      properties: Object.fromEntries(RENGLONES.map((n) => [n, esquemaRenglon(DESCRIPCIONES[n])])),
      required: [...RENGLONES],
    },
  },
  required: ["es_cartilla", "calidad", "renglones"],
} as const;

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function soloClaves(o: Record<string, unknown>, permitidas: readonly string[]): boolean {
  return Object.keys(o).every((k) => permitidas.includes(k));
}

function validarRenglon(x: unknown): RenglonLeido | null {
  if (!esObjeto(x) || !soloClaves(x, ["texto", "estado", "obstruccion"])) return null;
  const { texto, estado, obstruccion } = x;
  if (texto !== null && typeof texto !== "string") return null;
  if (typeof texto === "string" && texto.length > MAXIMO_CARACTERES_RENGLON) return null;
  if (!ESTADOS_TRANSCRIPCION.includes(estado as EstadoTranscripcion)) return null;
  if (!OBSTRUCCIONES.includes(obstruccion as Obstruccion)) return null;
  // Sin caracteres de control (saltos de línea incluidos): un renglón es un renglón.
  if (typeof texto === "string" && /[\u0000-\u001f\u007f]/.test(texto)) return null;
  const limpio = typeof texto === "string" && texto.trim() !== "" ? texto.trim() : null;
  return {
    texto: limpio,
    estado: estado as EstadoTranscripcion,
    obstruccion: obstruccion as Obstruccion,
  };
}

/** Valida la salida del proveedor. Devuelve null si no cumple el esquema exactamente. */
export function validarLecturaCruda(x: unknown): LecturaCruda | null {
  if (!esObjeto(x) || !soloClaves(x, ["es_cartilla", "calidad", "renglones"])) return null;
  if (typeof x.es_cartilla !== "boolean") return null;
  if (!CALIDADES_FOTO.includes(x.calidad as CalidadFoto)) return null;
  const r = x.renglones;
  if (!esObjeto(r) || !soloClaves(r, RENGLONES)) return null;
  const renglones = {} as Record<NombreRenglon, RenglonLeido>;
  for (const nombre of RENGLONES) {
    const v = validarRenglon(r[nombre]);
    if (!v) return null;
    renglones[nombre] = v;
  }
  return { es_cartilla: x.es_cartilla, calidad: x.calidad as CalidadFoto, renglones };
}
