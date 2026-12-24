/**
 * El trabajo pesado de una foto (decodificar, reducir, recortar, enderezar y codificar en JPEG), igual
 * en los dos lugares donde corre: en el taller (un Worker con OffscreenCanvas, taller-trabajador.ts),
 * para no detener la pantalla, y en el hilo principal (<img> y <canvas>) donde el navegador no
 * lo permite. Nadie lo llama directo: comprimir.ts y recortar.ts lo piden por taller.ts, que elige.
 *
 * Volver a codificar también quita los metadatos EXIF (ubicación GPS, modelo del teléfono), así que
 * la orientación queda en los píxeles: lo guardado nunca sale girado ni en espejo.
 *
 * Memoria (iPhone, WebKit): una foto de 12 MP decodificada pesa ~48 MB y un lienzo de ese tamaño
 * puede rebasar el tope de WebKit. Por eso:
 *  - la foto completa se decodifica una vez por trabajo y se suelta enseguida; el taller hace un
 *    trabajo a la vez (varias fotos no se decodifican juntas);
 *  - al preparar el recorte solo quedan la versión de pantalla (≤ LADO_VISTA) y la de detección
 *    (≤ LADO_DETECCION); al aplicarlo se lee la fuente a la escala justa (≤ 3200 px, escalaDeFuente);
 *  - cada lienzo temporal se vacía (width = 0) al terminar: WebKit libera su memoria así.
 */
import {
  BYTES_MAXIMOS_ESTUDIO,
  OBJETIVO_ESTUDIO,
  dimensionesReducidas,
  siguienteIntentoEstudio,
  type IntentoDeCompresion,
} from "./reglas";
import {
  dimensionesJpeg,
  dimensionesOrientadas,
  orientacionExif,
  orientacionPendiente,
  sinOrientacion,
  transformacionOrientacion,
} from "./orientacion";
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
/** Calidad del JPEG recortado que alguien más va a comprimir. */
const CALIDAD_RECORTE = 0.92;
/** Lo que se lee del principio del archivo para su orientación y sus medidas. */
const BYTES_CABEZA = 256 * 1024;

export type LienzoDeFoto = HTMLCanvasElement | OffscreenCanvas;
type Contexto = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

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

const enTaller = () => typeof document === "undefined";

function lienzo(ancho: number, alto: number, suave = true) {
  const a = Math.max(1, Math.round(ancho));
  const b = Math.max(1, Math.round(alto));
  let c: LienzoDeFoto;
  if (enTaller()) c = new OffscreenCanvas(a, b);
  else {
    c = document.createElement("canvas");
    c.width = a;
    c.height = b;
  }
  const ctx = c.getContext("2d") as Contexto | null;
  if (!ctx) throw new ErrorRecorte("lienzo", "El navegador no permite procesar la foto");
  // Al reducir, un <img> siempre se suaviza bien; una imagen de bits (taller), solo si se pide.
  if (suave || enTaller()) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }
  return { c, ctx };
}

export const soltarLienzo = (c: LienzoDeFoto) => {
  c.width = 0;
  c.height = 0;
};

async function jpegDe(c: LienzoDeFoto, calidad: number): Promise<Blob> {
  const blob =
    "convertToBlob" in c
      ? await c.convertToBlob({ type: "image/jpeg", quality: calidad })
      : await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", calidad));
  if (!blob) throw new ErrorRecorte("codificar", "No se pudo guardar la foto");
  return blob;
}

// ── Decodificar ───────────────────────────────────────────────────────────────

export interface FotoOrientada {
  ancho: number;
  alto: number;
  /** Pinta la foto orientada llenando ancho × alto del contexto. */
  pintar: (ctx: Contexto, ancho: number, alto: number) => void;
  cerrar: () => void;
}

/** Los píxeles entregados, con el giro que les falta. */
function conGiro(
  imagen: HTMLImageElement | ImageBitmap,
  entregada: { ancho: number; alto: number },
  falta: number,
  cerrar: () => void,
): FotoOrientada {
  return {
    ...dimensionesOrientadas(entregada.ancho, entregada.alto, falta),
    pintar: (ctx, w, h) => {
      ctx.save();
      // Los píxeles entregados, escalados a la caja final antes de orientar.
      const [aw, ah] = falta >= 5 ? [h, w] : [w, h];
      ctx.setTransform(...transformacionOrientacion(falta, aw, ah));
      ctx.drawImage(imagen, 0, 0, aw, ah);
      ctx.restore();
    },
    cerrar,
  };
}

/**
 * Decodifica la foto ya orientada como debe verse (orientacion.ts): con un <img>, que aplica la
 * etiqueta EXIF en todos los navegadores, y girándola aquí si el navegador no lo hizo. Nunca
 * espeja: el resultado es la foto tal como la vio la cámara trasera.
 */
export async function fotoOrientada(original: Blob): Promise<FotoOrientada> {
  const cabeza = new Uint8Array(await original.slice(0, BYTES_CABEZA).arrayBuffer());
  const url = URL.createObjectURL(original);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  const entregada = { ancho: img.naturalWidth, alto: img.naturalHeight };
  const falta = orientacionPendiente(orientacionExif(cabeza), dimensionesJpeg(cabeza), entregada);
  return conGiro(img, entregada, falta, () => URL.revokeObjectURL(url));
}

/**
 * Lo mismo en el taller, donde no hay <img>. createImageBitmap aplica la etiqueta EXIF según la
 * versión del navegador (orientacion.ts): se le entrega la foto con la etiqueta en 1 y el giro se
 * hace aquí, siempre. Solo JPEG, y PNG sin EXIF: lo demás (HEIC, WebP…) lo decodifica el <img> del
 * hilo principal, como siempre.
 */
async function bitsOrientados(original: Blob): Promise<FotoOrientada> {
  const cabeza = new Uint8Array(await original.slice(0, BYTES_CABEZA).arrayBuffer());
  const jpeg = cabeza[0] === 0xff && cabeza[1] === 0xd8;
  if (!jpeg && !(await esPngSinExif(original, cabeza))) throw new Error("Formato para el <img>");
  const orientacion = orientacionExif(cabeza);
  const bits = await createImageBitmap(
    orientacion === 1
      ? original
      : new Blob([sinOrientacion(cabeza), original.slice(cabeza.length)], { type: original.type }),
  );
  const cerrar = () => bits.close();
  return conGiro(bits, { ancho: bits.width, alto: bits.height }, orientacion, cerrar);
}

/** Recorre los bloques de un PNG sin leer sus píxeles. */
async function esPngSinExif(b: Blob, cabeza: Uint8Array): Promise<boolean> {
  if (![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => cabeza[i] === x))
    return false;
  for (let i = 8; i + 8 <= b.size;) {
    const v = new DataView(await b.slice(i, i + 8).arrayBuffer());
    if (v.getUint32(4) === 0x65584966) return false; // eXIf
    i += 12 + v.getUint32(0);
  }
  return true;
}

async function decodificar(original: Blob): Promise<FotoOrientada> {
  try {
    return await (enTaller() ? bitsOrientados(original) : fotoOrientada(original));
  } catch {
    throw new ErrorRecorte("decodificar", "No se pudo leer la foto");
  }
}

// ── Comprimir ─────────────────────────────────────────────────────────────────

/** Con qué se guarda: una calidad fija (hojas) o el objetivo de peso de un estudio (reglas.ts). */
export type Salida = { calidad: number } | "estudio";

/** Codifica lo que pinte `pintar`; el estudio baja calidad y luego tamaño mientras pese de más. */
async function codificar(
  medidas: { ancho: number; alto: number },
  ladoMaximo: number,
  salida: Salida,
  pintar: (ctx: Contexto, ancho: number, alto: number) => void,
): Promise<Blob> {
  const estudio = salida === "estudio";
  let intento: IntentoDeCompresion = {
    ladoMaximo,
    calidad: estudio ? OBJETIVO_ESTUDIO.calidadInicial : salida.calidad,
  };
  let l: ReturnType<typeof lienzo> | null = null;
  try {
    for (;;) {
      const { ancho, alto } = dimensionesReducidas(medidas.ancho, medidas.alto, intento.ladoMaximo);
      // Se pinta una vez por tamaño: bajar solo la calidad no vuelve a leer la foto.
      if (!l || l.c.width !== ancho || l.c.height !== alto) {
        if (l) soltarLienzo(l.c);
        l = lienzo(ancho, alto, false);
        pintar(l.ctx, ancho, alto);
      }
      const blob = await jpegDe(l.c, intento.calidad);
      const otro = estudio ? siguienteIntentoEstudio(intento, blob.size) : null;
      if (!otro) {
        if (estudio && blob.size > BYTES_MAXIMOS_ESTUDIO)
          throw new Error("La foto pesa demasiado aun comprimida");
        return blob;
      }
      intento = otro;
    }
  } finally {
    if (l) soltarLienzo(l.c);
  }
}

async function comprimir(original: Blob, ladoMaximo: number, salida: Salida): Promise<Blob> {
  const foto = await decodificar(original);
  try {
    return await codificar(foto, ladoMaximo, salida, foto.pintar);
  } finally {
    foto.cerrar();
  }
}

// ── Recortar ──────────────────────────────────────────────────────────────────

/**
 * Propone las esquinas de la hoja sobre la versión de pantalla (ya reducida), no sobre la foto
 * completa: se lleva a ≤ LADO_DETECCION y se suelta enseguida.
 */
export function detectarEnVista(vista: LienzoDeFoto): Deteccion {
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

export interface VistaPreparada {
  /** Medidas de la foto orientada completa. */
  ancho: number;
  alto: number;
  /** Del taller llega como imagen de bits (quien la recibe la cierra). */
  vista: HTMLCanvasElement | ImageBitmap;
  deteccion: Deteccion | null;
}

async function preparar(original: Blob, detectar: boolean): Promise<VistaPreparada> {
  const foto = await decodificar(original);
  try {
    const ev = Math.min(1, LADO_VISTA / Math.max(foto.ancho, foto.alto));
    const { c, ctx } = lienzo(foto.ancho * ev, foto.alto * ev);
    foto.pintar(ctx, c.width, c.height);
    const deteccion = detectar ? detectarEnVista(c) : null;
    const vista = "transferToImageBitmap" in c ? c.transferToImageBitmap() : c;
    return { ancho: foto.ancho, alto: foto.alto, vista, deteccion };
  } finally {
    foto.cerrar();
  }
}

/** Pinta la foto a la escala justa para el recorte y la suelta. */
async function leerFuente(original: Blob, esquinas: Cuadrilatero, lado: number) {
  const foto = await decodificar(original);
  try {
    const e = escalaDeFuente(foto, esquinas, lado);
    const f = lienzo(foto.ancho * e, foto.alto * e);
    foto.pintar(f.ctx, f.c.width, f.c.height);
    return f;
  } finally {
    foto.cerrar();
  }
}

/** El recorte ya en su lienzo: con `salida`, listo para guardarse; sin ella, JPEG de paso. */
const guardarRecorte = (c: LienzoDeFoto, ladoSalida: number, salida?: Salida) =>
  salida
    ? codificar({ ancho: c.width, alto: c.height }, ladoSalida, salida, (ctx, w, h) =>
        ctx.drawImage(c, 0, 0, w, h),
      )
    : jpegDe(c, CALIDAD_RECORTE);

async function recortarHoja(
  original: Blob,
  esquinas: Cuadrilatero,
  ladoSalida: number,
  salida?: Salida,
): Promise<Blob> {
  const f = await leerFuente(original, esquinas, ladoSalida);
  let s: ReturnType<typeof lienzo> | null = null;
  try {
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
    soltarLienzo(f.c);
    const recto = enderezar(
      { ancho: datos.width, alto: datos.height, datos: datos.data },
      px,
      t.ancho,
      t.alto,
    );
    s = lienzo(t.ancho, t.alto);
    s.ctx.putImageData(
      new ImageData(recto.datos as Uint8ClampedArray<ArrayBuffer>, t.ancho, t.alto),
      0,
      0,
    );
    return await guardarRecorte(s.c, ladoSalida, salida);
  } finally {
    soltarLienzo(f.c);
    if (s) soltarLienzo(s.c);
  }
}

async function recortarRecto(
  original: Blob,
  marco: Marco,
  lienzoMarco: Lienzo,
  ladoSalida: number,
  salida?: Salida,
): Promise<Blob> {
  const f = await leerFuente(original, cuadrilateroDeMarco(marco, lienzoMarco), ladoSalida);
  let s: ReturnType<typeof lienzo> | null = null;
  try {
    const r = recorteRecto(marco, lienzoMarco, { ancho: f.c.width, alto: f.c.height }, ladoSalida);
    s = lienzo(r.ancho, r.alto);
    s.ctx.drawImage(f.c, r.sx, r.sy, r.sw, r.sh, 0, 0, r.ancho, r.alto);
    soltarLienzo(f.c);
    return await guardarRecorte(s.c, ladoSalida, salida);
  } finally {
    soltarLienzo(f.c);
    if (s) soltarLienzo(s.c);
  }
}

/** Lo que se le puede pedir al taller. */
export const TRABAJOS = { comprimir, preparar, recortarHoja, recortarRecto };
export type Trabajos = typeof TRABAJOS;
