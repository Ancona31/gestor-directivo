/**
 * Identidad de la unidad (0390): lo que sale arriba en el censo impreso y en los siete formatos.
 * Cada jefatura la escribe; la plataforma no trae logos ni nombres institucionales. Reglas puras.
 */

export type RanuraLogo = "principal" | "secundario";
export const RANURAS_LOGO: readonly RanuraLogo[] = ["principal", "secundario"];

export interface Identidad {
  /** Hasta tres renglones de la institución. */
  instituciones: string[];
  /** Nombre de la unidad como se imprime; null = el registrado. */
  unidad: string | null;
  /** Nombre registrado de la unidad (unidades.nombre). */
  unidadRegistrada: string;
  /** Nombre del servicio (servicios.nombre). */
  servicio: string;
  delegacion: string | null;
  ciudad: string | null;
  logo: { ruta: string } | null;
  logoSecundario: { ruta: string } | null;
  version: number | null;
  /** Solo el jefe la cambia. */
  editable: boolean;
}

export const IDENTIDAD_VACIA: Identidad = {
  instituciones: [],
  unidad: null,
  unidadRegistrada: "Unidad médica",
  servicio: "Servicio",
  delegacion: null,
  ciudad: null,
  logo: null,
  logoSecundario: null,
  version: null,
  editable: false,
};

export const LIMITES_IDENTIDAD = {
  instituciones: 3,
  institucion: 90,
  unidad: 120,
  delegacion: 80,
  ciudad: 80,
} as const;

/** Un renglón: sin saltos ni caracteres de control, espacios juntos; vacío = null. */
export function renglon(x: unknown, maximo: number): string | null {
  if (typeof x !== "string") return null;
  const t = x
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t ? t.slice(0, maximo) : null;
}

const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

const ruta = (x: unknown): { ruta: string } | null => {
  const r = objeto(x).ruta;
  return typeof r === "string" &&
    /^[0-9a-f-]{36}\/logo-(principal|secundario)-[0-9a-f-]{36}\.png$/.test(r)
    ? { ruta: r }
    : null;
};

/** Lo que devuelve app.fn_identidad, tolerante. */
export function normalizarIdentidad(crudo: unknown): Identidad {
  const d = objeto(crudo);
  return {
    instituciones: Array.isArray(d.instituciones)
      ? d.instituciones
          .map((x) => renglon(x, LIMITES_IDENTIDAD.institucion))
          .filter((x): x is string => x !== null)
          .slice(0, LIMITES_IDENTIDAD.instituciones)
      : [],
    unidad: renglon(d.unidad, LIMITES_IDENTIDAD.unidad),
    unidadRegistrada: renglon(d.unidad_registrada, 200) ?? IDENTIDAD_VACIA.unidadRegistrada,
    servicio: renglon(d.servicio, 200) ?? IDENTIDAD_VACIA.servicio,
    delegacion: renglon(d.delegacion, LIMITES_IDENTIDAD.delegacion),
    ciudad: renglon(d.ciudad, LIMITES_IDENTIDAD.ciudad),
    logo: ruta(d.logo),
    logoSecundario: ruta(d.logo_secundario),
    version: typeof d.version === "number" ? d.version : null,
    editable: d.editable === true,
  };
}

/** Los textos del membrete, con los nombres de la base. */
export type TextosIdentidad = {
  instituciones: string[];
  unidad: string | null;
  delegacion: string | null;
  ciudad: string | null;
};

/** Lo que manda la pantalla de Identidad, limpio para app.fn_configurar_identidad. */
export function textosDeIdentidad(crudo: unknown): TextosIdentidad {
  const d = objeto(crudo);
  return {
    instituciones: (Array.isArray(d.instituciones) ? d.instituciones : [])
      .map((x) => renglon(x, LIMITES_IDENTIDAD.institucion))
      .filter((x): x is string => x !== null)
      .slice(0, LIMITES_IDENTIDAD.instituciones),
    unidad: renglon(d.unidad, LIMITES_IDENTIDAD.unidad),
    delegacion: renglon(d.delegacion, LIMITES_IDENTIDAD.delegacion),
    ciudad: renglon(d.ciudad, LIMITES_IDENTIDAD.ciudad),
  };
}

/** El nombre de la unidad que se imprime. */
export function unidadImpresa(i: Identidad): string {
  return i.unidad ?? i.unidadRegistrada;
}

// ── Validación del archivo del logo (antes de convertirlo) ─────────────────────
export const LOGO_BYTES_MAX = 1_048_576;
export type TipoLogo = "png" | "jpg" | "svg";

/** Tipo real del archivo por sus primeros bytes (no por lo que dice el navegador). */
export function tipoDeLogo(bytes: Uint8Array): TipoLogo | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "jpg";
  const inicio = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, 1024))
    .replace(/^﻿/, "")
    .trimStart()
    .toLowerCase();
  if ((inicio.startsWith("<?xml") || inicio.startsWith("<svg")) && inicio.includes("<svg"))
    return "svg";
  return null;
}

/**
 * Un SVG sin nada activo ni externo: sin scripts, manejadores, objetos incrustados, entidades ni
 * referencias fuera del propio archivo. (Igual se convierte a PNG en el servidor y nunca se sirve
 * como SVG; esto evita que el convertidor siga referencias.)
 */
export function svgSeguro(texto: string): boolean {
  const t = texto.toLowerCase();
  if (/<script|<foreignobject|<iframe|<object|<embed|<!entity|<!doctype/.test(t)) return false;
  if (/\son[a-z]+\s*=/.test(t)) return false;
  // href / xlink:href solo a anclas internas (#id) o a imágenes en línea (data:image/…).
  for (const m of t.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/g)) {
    const destino = m[1].trim();
    if (!destino.startsWith("#") && !/^data:image\/(png|jpeg|gif|webp);base64,/.test(destino))
      return false;
  }
  if (/url\(\s*["']?(?!#)/.test(t)) return false;
  return true;
}

export type ErrorLogo = "vacio" | "grande" | "tipo" | "svg" | "dimensiones" | "ilegible";

export const MENSAJE_ERROR_LOGO: Record<ErrorLogo, string> = {
  vacio: "Elige un archivo.",
  grande: "El logo debe pesar como máximo 1 MB.",
  tipo: "El logo debe ser PNG, JPG o SVG.",
  svg: "Ese SVG trae elementos que no se admiten (scripts o referencias externas). Expórtalo como PNG.",
  dimensiones: "El logo es demasiado chico: usa uno de al menos 64 px por lado.",
  ilegible: "No se pudo leer la imagen. Prueba con otro archivo PNG o JPG.",
};

export function validarArchivoLogo(bytes: Uint8Array): { tipo: TipoLogo } | { error: ErrorLogo } {
  if (!bytes.length) return { error: "vacio" };
  if (bytes.length > LOGO_BYTES_MAX) return { error: "grande" };
  const tipo = tipoDeLogo(bytes);
  if (!tipo) return { error: "tipo" };
  if (tipo === "svg" && !svgSeguro(new TextDecoder().decode(bytes))) return { error: "svg" };
  return { tipo };
}
