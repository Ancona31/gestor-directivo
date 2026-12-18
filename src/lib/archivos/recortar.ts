/**
 * Recorte en el navegador (lienzo): prepara las versiones reducidas de la foto para mostrar y
 * para detectar la hoja, y aplica la corrección de perspectiva a resolución de salida. La
 * matemática es pura y está en recorte.ts. Solo en el navegador.
 *
 * Memoria (iPhone, WebKit): una foto de 12 MP decodificada pesa ~48 MB y un lienzo de ese
 * tamaño puede rebasar el tope de WebKit. Por eso:
 *  - la foto completa solo se decodifica dos veces y se suelta enseguida: al preparar (para
 *    pintar la versión de pantalla, ≤ LADO_VISTA, y la de detección, ≤ LADO_DETECCION) y al
 *    aplicar (para leer la fuente a la escala justa, ≤ 3200 px, escalaDeFuente);
 *  - la interacción (arrastrar, lupa) usa solo la versión de pantalla;
 *  - cada lienzo temporal se vacía (width = 0) al terminar: WebKit libera su memoria así.
 */
import { fotoOrientada } from "./comprimir";
import {
  LADO_DETECCION,
  cuadrilateroDeMarco,
  detectarHoja,
  enderezar,
  escalaDeFuente,
  grisDeRgba,
  recorteRecto,
  tamanoEnderezado,
  type Cuadrilatero,
  type Deteccion,
  type Lienzo,
  type Marco,
} from "./recorte";

/** Lado mayor de la versión de pantalla: nítida en un iPhone (3×) y ligera. */
export const LADO_VISTA = 1440;
/** Calidad del JPEG recortado (luego lo comprime cada flujo con su objetivo). */
const CALIDAD_RECORTE = 0.92;

export interface FotoPreparada {
  /** Medidas de la foto orientada completa. */
  ancho: number;
  alto: number;
  /** Versión de pantalla (también la usa la lupa). */
  vista: HTMLCanvasElement;
  /** La hoja propuesta; null si se preparó sin buscarla (abre en el marco recto). */
  deteccion: Deteccion | null;
}

function lienzo(ancho: number, alto: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(ancho));
  c.height = Math.max(1, Math.round(alto));
  const ctx = c.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new ErrorRecorte("lienzo", "El navegador no permite procesar la foto");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

export const soltarLienzo = (c: HTMLCanvasElement) => {
  c.width = 0;
  c.height = 0;
};

/** Error con un código corto para el mensaje ("ref.: recorte · <codigo>"). */
export class ErrorRecorte extends Error {
  constructor(
    readonly codigo: "decodificar" | "lienzo" | "memoria" | "codificar",
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorRecorte";
  }
}

async function orientada(original: Blob) {
  try {
    return await fotoOrientada(original);
  } catch {
    throw new ErrorRecorte("decodificar", "No se pudo leer la foto");
  }
}

/**
 * Propone las esquinas de la hoja sobre la versión de pantalla (ya reducida), no sobre la foto
 * completa: se lleva a ≤ LADO_DETECCION y se suelta enseguida.
 */
export function detectarEnVista(vista: HTMLCanvasElement): Deteccion {
  const ed = Math.min(1, LADO_DETECCION / Math.max(vista.width, vista.height));
  const det = lienzo(vista.width * ed, vista.height * ed);
  try {
    det.ctx.drawImage(vista, 0, 0, det.c.width, det.c.height);
    const rgba = det.ctx.getImageData(0, 0, det.c.width, det.c.height).data;
    return detectarHoja(grisDeRgba(rgba, det.c.width, det.c.height));
  } finally {
    soltarLienzo(det.c);
  }
}

/**
 * Versión de pantalla y, con `detectar` (por omisión, como siempre), propuesta de esquinas. El
 * marco recto no la necesita al abrir: se busca al tocar «Enderezar hoja» (detectarEnVista).
 */
export async function prepararFoto(
  original: Blob,
  { detectar = true }: { detectar?: boolean } = {},
): Promise<FotoPreparada> {
  const foto = await orientada(original);
  try {
    const ev = Math.min(1, LADO_VISTA / Math.max(foto.ancho, foto.alto));
    const vista = lienzo(foto.ancho * ev, foto.alto * ev);
    foto.pintar(vista.ctx, vista.c.width, vista.c.height);
    // Se muestra tal cual en el escenario del recorte (ocupa su caja).
    vista.c.style.width = "100%";
    vista.c.style.height = "100%";
    vista.c.style.display = "block";
    vista.c.setAttribute("aria-hidden", "true");
    vista.c.dataset.vistaRecorte = "";
    const deteccion = detectar ? detectarEnVista(vista.c) : null;
    return { ancho: foto.ancho, alto: foto.alto, vista: vista.c, deteccion };
  } finally {
    foto.cerrar();
  }
}

/**
 * Endereza el cuadrilátero (normalizado) de la foto y devuelve un JPEG de lado mayor ≤
 * `ladoSalida`. Lo que se comprime y entra al PDF es esto: solo el documento.
 */
export async function aplicarRecorte(
  original: Blob,
  esquinas: Cuadrilatero,
  ladoSalida: number,
): Promise<Blob> {
  const foto = await orientada(original);
  let fuente: HTMLCanvasElement | null = null;
  let salida: HTMLCanvasElement | null = null;
  try {
    const e = escalaDeFuente(foto, esquinas, ladoSalida);
    const f = lienzo(foto.ancho * e, foto.alto * e);
    fuente = f.c;
    foto.pintar(f.ctx, f.c.width, f.c.height);
    foto.cerrar();
    const px = esquinas.map((p) => ({
      x: p.x * f.c.width,
      y: p.y * f.c.height,
    })) as unknown as Cuadrilatero;
    const t = tamanoEnderezado(px, ladoSalida);
    let datos: ImageData;
    try {
      datos = f.ctx.getImageData(0, 0, f.c.width, f.c.height);
    } catch {
      throw new ErrorRecorte("memoria", "El teléfono no tuvo memoria para recortar la foto");
    }
    const recto = enderezar(
      { ancho: datos.width, alto: datos.height, datos: datos.data },
      px,
      t.ancho,
      t.alto,
    );
    soltarLienzo(f.c);
    fuente = null;
    const s = lienzo(t.ancho, t.alto);
    salida = s.c;
    s.ctx.putImageData(
      new ImageData(recto.datos as Uint8ClampedArray<ArrayBuffer>, t.ancho, t.alto),
      0,
      0,
    );
    const blob = await new Promise<Blob | null>((r) =>
      s.c.toBlob(r, "image/jpeg", CALIDAD_RECORTE),
    );
    if (!blob) throw new ErrorRecorte("codificar", "No se pudo guardar el recorte");
    return blob;
  } finally {
    foto.cerrar();
    if (fuente) soltarLienzo(fuente);
    if (salida) soltarLienzo(salida);
  }
}

/**
 * Recorte recto (el marco): `marco` en unidades de `lienzoMarco` (los píxeles de la foto orientada
 * completa). Lee la foto a la escala justa (escalaDeFuente, ≤ 3200 px) y copia el rectángulo a un
 * JPEG de lado mayor ≤ `ladoSalida` con el suavizado del navegador: sin perspectiva ni muestreo
 * propio, así no pierde nitidez.
 */
export async function aplicarRecorteRecto(
  original: Blob,
  marco: Marco,
  lienzoMarco: Lienzo,
  ladoSalida: number,
): Promise<Blob> {
  const foto = await orientada(original);
  let fuente: HTMLCanvasElement | null = null;
  let salida: HTMLCanvasElement | null = null;
  try {
    const esquinas = cuadrilateroDeMarco(marco, lienzoMarco);
    const e = escalaDeFuente(foto, esquinas, ladoSalida);
    const f = lienzo(foto.ancho * e, foto.alto * e);
    fuente = f.c;
    foto.pintar(f.ctx, f.c.width, f.c.height);
    foto.cerrar();
    const r = recorteRecto(marco, lienzoMarco, { ancho: f.c.width, alto: f.c.height }, ladoSalida);
    const s = lienzo(r.ancho, r.alto);
    salida = s.c;
    s.ctx.drawImage(f.c, r.sx, r.sy, r.sw, r.sh, 0, 0, r.ancho, r.alto);
    soltarLienzo(f.c);
    fuente = null;
    const blob = await new Promise<Blob | null>((ok) =>
      s.c.toBlob(ok, "image/jpeg", CALIDAD_RECORTE),
    );
    if (!blob) throw new ErrorRecorte("codificar", "No se pudo guardar el recorte");
    return blob;
  } finally {
    foto.cerrar();
    if (fuente) soltarLienzo(fuente);
    if (salida) soltarLienzo(salida);
  }
}
