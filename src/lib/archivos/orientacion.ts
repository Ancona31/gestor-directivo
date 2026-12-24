/**
 * Orientación de las fotos del teléfono (prueba 1 de Ángel: en el iPhone el documento salía en
 * espejo). La cámara guarda los píxeles "de lado" y una etiqueta EXIF (Orientation, 1–8) dice
 * cómo girarlos. Antes se decodificaba con createImageBitmap(…, { imageOrientation:
 * "from-image" }), una opción que cambió de significado entre versiones de la especificación
 * ("none"/"flipY" → "from-image"/"flipY") y cuya combinación con la etiqueta depende del motor.
 * Una foto vertical (Orientation 6 u 8) girada 90° y además volteada en vertical queda
 * exactamente como el espejo horizontal de la foto bien orientada (Orientation 5/7): lo que vio
 * Ángel. WebKit de Linux y Chromium la orientan bien (probado); el iPhone no se puede emular
 * aquí, así que no se depende de esa opción.
 *
 * Ahora se decodifica con un <img> (camino de todos los navegadores: aplican EXIF al pintar,
 * image-orientation: from-image) y, además, se comprueba con los propios bytes: si la foto pide
 * girarse 90° y el navegador la entregó sin girar (mismas medidas que los píxeles guardados), el
 * giro se aplica aquí con la transformación exacta de la etiqueta. Las funciones de este archivo
 * son puras (bytes y números) y se prueban en orientacion.test.ts.
 */

/** Ancho, alto y componentes de un JPEG, de su marcador SOF. null si no es un JPEG legible. */
export function dimensionesJpeg(
  b: Uint8Array,
): { ancho: number; alto: number; componentes: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const marcador = b[i + 1];
    // Marcadores sin longitud: relleno, RSTn, SOI, EOI.
    if (marcador === 0xff) {
      i++;
      continue;
    }
    if ((marcador >= 0xd0 && marcador <= 0xd9) || marcador === 0x01) {
      i += 2;
      continue;
    }
    const largo = (b[i + 2] << 8) | b[i + 3];
    // SOF0–SOF15 salvo DHT (C4), JPG (C8) y DAC (CC).
    if (
      marcador >= 0xc0 &&
      marcador <= 0xcf &&
      marcador !== 0xc4 &&
      marcador !== 0xc8 &&
      marcador !== 0xcc
    ) {
      const alto = (b[i + 5] << 8) | b[i + 6];
      const ancho = (b[i + 7] << 8) | b[i + 8];
      const componentes = b[i + 9];
      return ancho > 0 && alto > 0 ? { ancho, alto, componentes } : null;
    }
    i += 2 + largo;
  }
  return null;
}

/**
 * Orientation (etiqueta 0x0112) del EXIF de un JPEG: 1 a 8; 1 si no hay o no se entiende.
 * Solo lee el segmento APP1 "Exif" (TIFF en orden Intel o Motorola, IFD0).
 */
export function orientacionExif(b: Uint8Array): number {
  return ubicarOrientacion(b)?.valor ?? 1;
}

/**
 * Copia de los bytes con la etiqueta puesta en 1 («tal cual»): así el navegador entrega los píxeles
 * guardados sin girarlos ni voltearlos, cualquiera que sea su versión, y el giro lo hace la app.
 */
export function sinOrientacion(b: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const o = ubicarOrientacion(b);
  if (!o) return b;
  const copia = b.slice();
  copia.set(o.intel ? [1, 0] : [0, 1], o.lugar);
  return copia;
}

/** Dónde está la etiqueta y cuánto vale; null si no hay o no se entiende. */
function ubicarOrientacion(b: Uint8Array): { valor: number; lugar: number; intel: boolean } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marcador = b[i + 1];
    if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      i += 2;
      continue;
    }
    // Inicio de la imagen comprimida o fin: ya no hay EXIF.
    if (marcador === 0xda || marcador === 0xd9) return null;
    const largo = (b[i + 2] << 8) | b[i + 3];
    if (largo < 2) return null;
    const inicio = i + 4;
    if (
      marcador === 0xe1 &&
      inicio + 14 <= b.length &&
      b[inicio] === 0x45 && // E
      b[inicio + 1] === 0x78 && // x
      b[inicio + 2] === 0x69 && // i
      b[inicio + 3] === 0x66 && // f
      b[inicio + 4] === 0 &&
      b[inicio + 5] === 0
    ) {
      const tiff = inicio + 6;
      const intel = b[tiff] === 0x49 && b[tiff + 1] === 0x49;
      const motorola = b[tiff] === 0x4d && b[tiff + 1] === 0x4d;
      if (!intel && !motorola) return null;
      const fin = Math.min(b.length, i + 2 + largo);
      const u16 = (p: number) => (intel ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]);
      const u32 = (p: number) =>
        intel
          ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0
          : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
      if (tiff + 8 > fin || u16(tiff + 2) !== 42) return null;
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > fin) return null;
      const entradas = u16(ifd);
      for (let k = 0; k < entradas; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > fin) return null;
        if (u16(e) === 0x0112) {
          const valor = u16(e + 8);
          return valor >= 1 && valor <= 8 ? { valor, lugar: e + 8, intel } : null;
        }
      }
      return null;
    }
    i += 2 + largo;
  }
  return null;
}

/** Orientaciones 5 a 8 intercambian ancho y alto (giro de 90°). */
export const giraNoventa = (orientacion: number) => orientacion >= 5 && orientacion <= 8;

/** Medidas de la foto ya orientada, a partir de las de sus píxeles guardados. */
export function dimensionesOrientadas(ancho: number, alto: number, orientacion: number) {
  return giraNoventa(orientacion) ? { ancho: alto, alto: ancho } : { ancho, alto };
}

/**
 * Transformación del lienzo (a, b, c, d, e, f de setTransform) para pintar los píxeles
 * GUARDADOS (ancho × alto de la imagen sin orientar, ya escalados) de modo que el lienzo de
 * dimensionesOrientadas() quede como la foto debe verse. Tabla estándar de EXIF.
 */
export function transformacionOrientacion(
  orientacion: number,
  ancho: number,
  alto: number,
): [number, number, number, number, number, number] {
  switch (orientacion) {
    case 2:
      return [-1, 0, 0, 1, ancho, 0]; // espejo horizontal
    case 3:
      return [-1, 0, 0, -1, ancho, alto]; // 180°
    case 4:
      return [1, 0, 0, -1, 0, alto]; // espejo vertical
    case 5:
      return [0, 1, 1, 0, 0, 0]; // transpuesta
    case 6:
      return [0, 1, -1, 0, alto, 0]; // 90° a la derecha
    case 7:
      return [0, -1, -1, 0, alto, ancho]; // transversa
    case 8:
      return [0, -1, 1, 0, 0, ancho]; // 90° a la izquierda
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/**
 * ¿Hay que girar a mano? Solo si la etiqueta pide un giro de 90° y el navegador entregó la
 * imagen con las medidas de los píxeles guardados (no la giró). Los volteos sin giro (2, 3, 4)
 * no se pueden comprobar por las medidas: ahí se confía en el <img>, que los aplica en todos los
 * navegadores actuales.
 */
export function orientacionPendiente(
  orientacion: number,
  guardada: { ancho: number; alto: number } | null,
  entregada: { ancho: number; alto: number },
): number {
  if (!guardada || !giraNoventa(orientacion) || guardada.ancho === guardada.alto) return 1;
  return entregada.ancho === guardada.ancho && entregada.alto === guardada.alto ? orientacion : 1;
}
