/**
 * Identidad de la unidad y sus logos (0390), en el servidor. Todo con el cliente de QUIEN LLAMA: la
 * base y las políticas de Storage deciden el servicio (la carpeta del bucket es el id del servicio
 * de la sesión) y que solo el jefe escriba. Ningún id de servicio, unidad o persona llega del
 * cliente: la ruta del objeto se arma aquí con el servicio que devuelve la sesión del jefe.
 *
 * El archivo que sube el jefe (PNG, JPG o SVG, hasta 1 MB) se valida por sus bytes y se convierte
 * a PNG (lado mayor de hasta 1000 px) antes de guardarlo: nunca se guarda ni se sirve un SVG. La
 * versión en escala de grises se genera al imprimir; no se guarda.
 */
import { randomUUID } from "node:crypto";
import sharp, { type Metadata, type Sharp } from "sharp";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { CHOQUE } from "@/lib/datos/jefatura/comun";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { jefeVigente } from "@/lib/datos/sesion";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import {
  MENSAJE_ERROR_LOGO,
  normalizarIdentidad,
  textosDeIdentidad,
  validarArchivoLogo,
  type Identidad,
  type RanuraLogo,
  type TextosIdentidad,
} from "@/lib/dominio/identidad";

export const BUCKET_IDENTIDAD = "identidad";
const LADO_MAXIMO = 1000;
const PNG_MAXIMO = 2_097_152;

export class ErrorIdentidad extends Error {
  constructor(
    readonly estado: 400 | 401 | 403 | 409 | 500 | 503,
    mensaje: string,
    /** Otra persona cambió antes el mismo dato: qué hay, quién y cuándo. */
    readonly choque?: Choque,
  ) {
    super(mensaje);
    this.name = "ErrorIdentidad";
  }
}

function errorDeBase(e: { code?: string; message?: string } | null, que: string): ErrorIdentidad {
  if (e?.code === "42501")
    return new ErrorIdentidad(403, "Solo el jefe titular cambia el logo y el membrete.");
  if (e?.code === "22023") return new ErrorIdentidad(400, `${que}: revisa lo escrito.`);
  return new ErrorIdentidad(500, `No se pudo guardar: ${que.toLowerCase()}. Vuelve a intentarlo.`);
}

/**
 * La identidad del servicio de la sesión; null si la base dice que la sesión no la ve;
 * `SIN_COMPROBAR` si no se pudo leer.
 */
export async function comprobarIdentidad(
  cliente: ClienteSupabase,
): Promise<Identidad | null | typeof SIN_COMPROBAR> {
  const r = await comprobar(
    (async () => {
      const { data, error } = await cliente.schema("app").rpc("fn_identidad");
      if (error && codigoDeSqlstate(error.code) !== "sin_permiso")
        throw new Error(`No se pudo leer la identidad: ${error.message}`);
      return error ? null : data;
    })(),
  );
  if (r === SIN_COMPROBAR) return r;
  return r ? normalizarIdentidad(r) : null;
}

/** La identidad para dibujar; null si no la hay o no se pudo leer (el impreso sigue neutro). */
export async function leerIdentidad(cliente: ClienteSupabase): Promise<Identidad | null> {
  const identidad = await comprobarIdentidad(cliente);
  if (identidad === SIN_COMPROBAR) return null;
  return identidad;
}

/**
 * Guarda los textos del membrete. Va el formulario entero y lo que decía al abrir: la base guarda solo
 * la diferencia (1431).
 */
export async function configurarIdentidad(
  cliente: ClienteSupabase,
  crudo: unknown,
  p?: Proteccion<TextosIdentidad>,
): Promise<Identidad> {
  const { data, error } = await cliente.schema("app").rpc("fn_configurar_identidad", {
    p_identidad: textosDeIdentidad(crudo),
    p_visto: p && textosDeIdentidad(p.visto),
    p_clave: p?.clave,
  });
  if (error) {
    const choque = choqueDeError(error);
    if (choque) throw new ErrorIdentidad(409, CHOQUE, choque);
    throw errorDeBase(error, "Identidad de la unidad");
  }
  return normalizarIdentidad(data);
}

/** Convierte el archivo validado a PNG (lado mayor ≤ 1000 px), sin metadatos. */
export async function logoComoPNG(bytes: Uint8Array): Promise<Buffer> {
  const v = validarArchivoLogo(bytes);
  if ("error" in v) throw new ErrorIdentidad(400, MENSAJE_ERROR_LOGO[v.error]);
  let imagen: Sharp;
  let meta: Metadata;
  try {
    imagen = sharp(Buffer.from(bytes), {
      density: v.tipo === "svg" ? 300 : undefined,
      limitInputPixels: 40_000_000,
      failOn: "error",
    });
    meta = await imagen.metadata();
  } catch {
    throw new ErrorIdentidad(400, MENSAJE_ERROR_LOGO.ilegible);
  }
  if (!meta.width || !meta.height || Math.max(meta.width, meta.height) < 64) {
    throw new ErrorIdentidad(400, MENSAJE_ERROR_LOGO.dimensiones);
  }
  const convertir = (lado: number) =>
    sharp(Buffer.from(bytes), {
      density: v.tipo === "svg" ? 300 : undefined,
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: lado, height: lado, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
  try {
    let png = await convertir(LADO_MAXIMO);
    if (png.length > PNG_MAXIMO) png = await convertir(600);
    if (png.length > PNG_MAXIMO) throw new ErrorIdentidad(400, MENSAJE_ERROR_LOGO.grande);
    return png;
  } catch (e) {
    if (e instanceof ErrorIdentidad) throw e;
    throw new ErrorIdentidad(400, MENSAJE_ERROR_LOGO.ilegible);
  }
}

/**
 * Sube el logo con la sesión del jefe y lo liga a la identidad. El servicio (la carpeta) sale de
 * la cuenta del jefe de la sesión; Storage vuelve a comprobarlo con su política.
 */
export async function subirLogo(
  cliente: ClienteSupabase,
  ranura: RanuraLogo,
  bytes: Uint8Array,
): Promise<Identidad> {
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) throw new ErrorIdentidad(503, TEXTO_SIN_COMPROBAR);
  if (!jefe) throw new ErrorIdentidad(403, "Solo el jefe cambia el logo.");
  if (!jefe.titular)
    throw new ErrorIdentidad(403, "Solo el jefe titular cambia el logo y el membrete.");
  const png = await logoComoPNG(bytes);
  const ruta = `${jefe.servicioId}/logo-${ranura}-${randomUUID()}.png`;
  const { error: errorSubida } = await cliente.storage
    .from(BUCKET_IDENTIDAD)
    .upload(ruta, png, { contentType: "image/png", upsert: false, cacheControl: "0" });
  if (errorSubida) throw new ErrorIdentidad(500, "No se pudo subir el logo. Vuelve a intentarlo.");
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_registrar_logo", { p_ranura: ranura, p_ruta: ruta });
  if (error) throw errorDeBase(error, "Logo");
  return normalizarIdentidad(data);
}

export async function quitarLogo(cliente: ClienteSupabase, ranura: RanuraLogo): Promise<Identidad> {
  const { data, error } = await cliente.schema("app").rpc("fn_quitar_logo", { p_ranura: ranura });
  if (error) throw errorDeBase(error, "Logo");
  return normalizarIdentidad(data);
}

/** Los bytes del logo guardado (PNG), con la sesión de quien lo pide. null si no se pudo. */
export async function bytesDelLogo(cliente: ClienteSupabase, ruta: string): Promise<Buffer | null> {
  const { data, error } = await cliente.storage.from(BUCKET_IDENTIDAD).download(ruta);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

const comoDataURI = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/** El PNG en escala de grises (para los formatos en blanco y negro y el censo en grises). */
export async function enGrises(png: Buffer): Promise<Buffer> {
  return sharp(png).grayscale().toColourspace("b-w").png({ compressionLevel: 9 }).toBuffer();
}

/**
 * Los logos listos para el motor PDF (data URI): a color o en escala de grises, generada al
 * imprimir. Un logo que no se pudo leer sale como hueco vacío (nunca detiene la impresión).
 */
export async function logosParaImprimir(
  cliente: ClienteSupabase,
  identidad: Identidad,
  grises: boolean,
): Promise<{ logo: string | null; logoSecundario: string | null }> {
  const uno = async (l: { ruta: string } | null) => {
    if (!l) return null;
    try {
      const png = await bytesDelLogo(cliente, l.ruta);
      if (!png) return null;
      return comoDataURI(grises ? await enGrises(png) : png);
    } catch {
      return null;
    }
  };
  const [logo, logoSecundario] = await Promise.all([
    uno(identidad.logo),
    uno(identidad.logoSecundario),
  ]);
  return { logo, logoSecundario };
}
