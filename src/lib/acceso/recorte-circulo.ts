/**
 * Foto de perfil: encuadre en círculo y recorte (0809; spec docs/especificacion/acceso.md §6.7).
 *
 * El paso «Encuadra tu cara» muestra la foto llenando una caja cuadrada con un círculo encima; la
 * persona la arrastra y acerca. Aquí vive la geometría (pura, se prueba sin navegador) y el recorte
 * en el navegador: un cuadrado de 512 px alrededor del círculo, vuelto a codificar (WebP si el
 * navegador sabe, si no JPEG). Volver a codificar quita los metadatos EXIF (ubicación, modelo del
 * teléfono) y deja la orientación en los píxeles (fotoOrientada, src/lib/archivos/comprimir.ts).
 *
 * El servidor no confía en nada de esto: vuelve a revisar el archivo por su contenido
 * (tipoDeImagenPorContenido, no por la extensión ni el tipo declarado) y lo vuelve a codificar.
 */

/** Lado del cuadrado guardado (px): nítido en el avatar más grande (132 px a 3×). */
export const LADO_FOTO_PERFIL = 512;
/** Lo más que el navegador manda al servidor: cabe en una acción de servidor (tope de 1 MB). */
export const BYTES_MAXIMOS_ENVIO_FOTO = 921_600;
/** Tope del WebP guardado (igual que app.limite_bytes_foto_perfil, 0809). */
export const BYTES_MAXIMOS_FOTO_PERFIL = 262_144;
/** Tipos que se aceptan para el envío (por contenido). */
export const TIPOS_FOTO_PERFIL = ["jpeg", "png", "webp"] as const;
export type TipoFotoPerfil = (typeof TIPOS_FOTO_PERFIL)[number];

/** Acercamiento: 1 = la foto llena la caja; hasta 3 veces. */
export const ZOOM_MINIMO = 1;
export const ZOOM_MAXIMO = 3;

/** Caja de encuadre y círculo, en px de pantalla (maqueta: caja 260, círculo 220). */
export interface Marco {
  caja: number;
  circulo: number;
}
export const MARCO_ENCUADRE: Marco = { caja: 260, circulo: 220 };

/** Desplazamiento del centro de la foto respecto al de la caja (px de pantalla) y acercamiento. */
export interface Encuadre {
  x: number;
  y: number;
  zoom: number;
}
export const ENCUADRE_INICIAL: Encuadre = { x: 0, y: 0, zoom: ZOOM_MINIMO };

export interface Dimensiones {
  ancho: number;
  alto: number;
}

function validarDimensiones({ ancho, alto }: Dimensiones) {
  if (!(ancho > 0 && alto > 0)) throw new Error("Dimensiones inválidas");
}

/** Escala (px de pantalla por px de la foto) con el acercamiento dado: la foto cubre la caja. */
export function escalaEnPantalla(dims: Dimensiones, zoom: number, marco: Marco = MARCO_ENCUADRE) {
  validarDimensiones(dims);
  return (marco.caja / Math.min(dims.ancho, dims.alto)) * zoom;
}

export function limitarZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return ZOOM_MINIMO;
  return Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, zoom));
}

/** Cuánto se puede mover la foto sin que el círculo quede descubierto (px de pantalla, ±). */
export function holgura(dims: Dimensiones, zoom: number, marco: Marco = MARCO_ENCUADRE) {
  const s = escalaEnPantalla(dims, limitarZoom(zoom), marco);
  return {
    x: Math.max(0, (dims.ancho * s - marco.circulo) / 2),
    y: Math.max(0, (dims.alto * s - marco.circulo) / 2),
  };
}

/** El encuadre válido más cercano: zoom en su rango y el círculo siempre cubierto por la foto. */
export function limitarEncuadre(
  e: Encuadre,
  dims: Dimensiones,
  marco: Marco = MARCO_ENCUADRE,
): Encuadre {
  const zoom = limitarZoom(e.zoom);
  const h = holgura(dims, zoom, marco);
  const acotar = (v: number, m: number) => (Number.isFinite(v) ? Math.min(m, Math.max(-m, v)) : 0);
  return { x: acotar(e.x, h.x), y: acotar(e.y, h.y), zoom };
}

/**
 * Cambia el acercamiento dejando quieto lo que está bajo `punto` (px desde el centro de la caja):
 * el pellizco acerca hacia los dedos, no hacia el centro. El resultado ya está limitado.
 */
export function acercarHacia(
  e: Encuadre,
  zoomNuevo: number,
  punto: { x: number; y: number },
  dims: Dimensiones,
  marco: Marco = MARCO_ENCUADRE,
): Encuadre {
  const z0 = limitarZoom(e.zoom);
  const z1 = limitarZoom(zoomNuevo);
  const k = z1 / z0;
  return limitarEncuadre(
    { x: punto.x - (punto.x - e.x) * k, y: punto.y - (punto.y - e.y) * k, zoom: z1 },
    dims,
    marco,
  );
}

/**
 * La región de la foto (px de la foto) que queda dentro del círculo: un cuadrado de lado `lado`
 * con esquina en (sx, sy), siempre dentro de la foto.
 */
export function regionDeRecorte(
  dims: Dimensiones,
  e: Encuadre,
  marco: Marco = MARCO_ENCUADRE,
): { sx: number; sy: number; lado: number } {
  const v = limitarEncuadre(e, dims, marco);
  const s = escalaEnPantalla(dims, v.zoom, marco);
  const lado = Math.min(marco.circulo / s, dims.ancho, dims.alto);
  const cx = dims.ancho / 2 - v.x / s;
  const cy = dims.alto / 2 - v.y / s;
  const sx = Math.min(dims.ancho - lado, Math.max(0, cx - lado / 2));
  const sy = Math.min(dims.alto - lado, Math.max(0, cy - lado / 2));
  return { sx, sy, lado };
}

/**
 * Tipo de imagen por sus primeros bytes (nunca por la extensión ni por el tipo que declara el
 * navegador). JPEG, PNG y WebP se aceptan; HEIC se reconoce para dar un mensaje claro; lo demás, null.
 */
export function tipoDeImagenPorContenido(bytes: Uint8Array): TipoFotoPerfil | "heic" | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v))
    return "png";
  const ascii = (desde: number, n: number) =>
    String.fromCharCode(...Array.from(b.subarray(desde, desde + n)));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "webp";
  if (
    b.length >= 12 &&
    ascii(4, 4) === "ftyp" &&
    /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(8, 4))
  )
    return "heic";
  return null;
}

/** Texto para la persona según lo que falló (servidor y navegador dicen lo mismo). */
export const MENSAJES_FOTO = {
  tipo: "Esa foto no se puede usar. Elige una foto JPG, PNG o WebP.",
  heic: "Ese formato no se puede leer aquí. Toma la foto con la cámara o elige otra.",
  ilegible: "No se pudo abrir esa foto. Elige otra.",
  pequena: "La foto es muy pequeña. Elige otra.",
  grande: "La foto pesa demasiado. Elige otra.",
} as const;
export type ProblemaFoto = keyof typeof MENSAJES_FOTO;

/** Calidades que se prueban, de mejor a menor, hasta que el recorte quepa en el envío. */
const CALIDADES = [0.86, 0.78, 0.7, 0.6];

function lienzo(ancho: number, alto: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(ancho));
  c.height = Math.max(1, Math.round(alto));
  return c;
}

function aBlob(c: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolver) => c.toBlob(resolver, tipo, calidad));
}

/**
 * Recorta la foto al cuadrado del círculo y la reduce a 512 px, sin metadatos. Solo navegador.
 * Devuelve WebP si el navegador lo sabe codificar (Safari viejo no: JPEG).
 */
export async function recortarCirculo(
  foto: Blob,
  encuadre: Encuadre,
  marco: Marco = MARCO_ENCUADRE,
): Promise<Blob> {
  const { fotoOrientada } = await import("@/lib/archivos/comprimir");
  const orientada = await fotoOrientada(foto);
  try {
    const dims = { ancho: orientada.ancho, alto: orientada.alto };
    const { sx, sy, lado } = regionDeRecorte(dims, encuadre, marco);
    // Lienzo intermedio con la foto ya orientada, a la escala justa para sacar 512 px (nunca más
    // grande que la foto): la orientación de fotoOrientada usa su propia transformación.
    const k = Math.min(1, LADO_FOTO_PERFIL / lado);
    const intermedio = lienzo(dims.ancho * k, dims.alto * k);
    const ci = intermedio.getContext("2d");
    if (!ci) throw new Error("El navegador no permite procesar la foto");
    orientada.pintar(ci, intermedio.width, intermedio.height);

    const salida = lienzo(LADO_FOTO_PERFIL, LADO_FOTO_PERFIL);
    const cs = salida.getContext("2d");
    if (!cs) throw new Error("El navegador no permite procesar la foto");
    cs.fillStyle = "#ffffff";
    cs.fillRect(0, 0, salida.width, salida.height);
    cs.imageSmoothingEnabled = true;
    cs.imageSmoothingQuality = "high";
    cs.drawImage(
      intermedio,
      sx * k,
      sy * k,
      lado * k,
      lado * k,
      0,
      0,
      LADO_FOTO_PERFIL,
      LADO_FOTO_PERFIL,
    );
    intermedio.width = intermedio.height = 0;

    let ultimo: Blob | null = null;
    for (const calidad of CALIDADES) {
      let b = await aBlob(salida, "image/webp", calidad);
      if (!b || b.type !== "image/webp") b = await aBlob(salida, "image/jpeg", calidad);
      if (!b) break;
      ultimo = b;
      if (b.size <= BYTES_MAXIMOS_FOTO_PERFIL) break;
    }
    salida.width = salida.height = 0;
    if (!ultimo) throw new Error("No se pudo preparar la foto");
    if (ultimo.size > BYTES_MAXIMOS_ENVIO_FOTO) throw new Error(MENSAJES_FOTO.grande);
    return ultimo;
  } finally {
    orientada.cerrar();
  }
}
