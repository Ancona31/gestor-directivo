import { deflateSync } from "node:zlib";

/**
 * Logo genérico de demostración, generado como PNG en memoria y devuelto como
 * data URI: un cuadro redondeado del color dado con un anillo blanco. No
 * imita ningún logo institucional. Solo para servidor (usa zlib de Node).
 */

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(datos: Buffer): number {
  let c = 0xffffffff;
  for (const b of datos) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** PNG RGBA a partir de una función de píxel. */
export function pngDesdePixeles(
  ancho: number,
  alto: number,
  pixel: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const crudo = Buffer.alloc((ancho * 4 + 1) * alto);
  for (let y = 0; y < alto; y++) {
    const fila = y * (ancho * 4 + 1);
    crudo[fila] = 0; // filtro "none"
    for (let x = 0; x < ancho; x++) crudo.set(pixel(x, y), fila + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque("IHDR", ihdr),
    bloque("IDAT", deflateSync(crudo)),
    bloque("IEND", Buffer.alloc(0)),
  ]);
}

export function logoDePrueba(color: string, lado = 128): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const radio = lado * 0.22;
  const c = lado / 2;
  const png = pngDesdePixeles(lado, lado, (x, y) => {
    // Cuadro redondeado
    const dx = Math.max(radio - x - 0.5, x + 0.5 - (lado - radio), 0);
    const dy = Math.max(radio - y - 0.5, y + 0.5 - (lado - radio), 0);
    if (Math.hypot(dx, dy) > radio) return [0, 0, 0, 0];
    // Anillo blanco
    const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
    if (d > lado * 0.2 && d < lado * 0.31) return [255, 255, 255, 255];
    return [r, g, b, 255];
  });
  return `data:image/png;base64,${png.toString("base64")}`;
}
