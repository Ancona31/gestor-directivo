import { crc32 } from "node:zlib";

/**
 * ZIP mínimo «sin comprimir» (método 0, store) que se arma por partes: cada archivo se entrega en
 * cuanto está listo y nada se guarda salvo el índice (nombre, tamaño, CRC y dónde empieza). Sirve
 * para bajar un mes del historial de censos (m1, 0691) sin tener todos los PDF en memoria: el PDF ya
 * viene comprimido por dentro, así que comprimirlo otra vez solo gastaría tiempo.
 *
 * Sin dependencias: el CRC-32 es el de Node (`zlib.crc32`). Formato: APPNOTE de PKWARE (encabezado
 * local, datos, directorio central y fin de directorio), sin ZIP64: hasta 65 535 archivos y 4 GB,
 * de sobra para un mes. Nombres en UTF-8 (bit 11).
 */

const UTF8 = 0x0800;
const LIMITE = 0xffffffff;

interface Entrada {
  nombre: Buffer;
  crc: number;
  tamano: number;
  desplazamiento: number;
  hora: number;
  fecha: number;
}

/** Fecha y hora en el formato de MS-DOS que guarda el ZIP (hora de pared de quien la pasa). */
export function fechaDos(d: Date): { hora: number; fecha: number } {
  const anio = Math.min(Math.max(d.getUTCFullYear(), 1980), 2107);
  return {
    hora: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    fecha: ((anio - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

export class ZipPorPartes {
  private readonly entradas: Entrada[] = [];
  private escrito = 0;
  private cerrado = false;

  /**
   * Encabezado local y datos de un archivo. `fecha`: la que mostrará el ZIP (se toma su hora de
   * pared UTC: quien llama pasa ya la hora local como si fuera UTC).
   */
  archivo(nombre: string, datos: Uint8Array, fecha: Date): Uint8Array[] {
    if (this.cerrado) throw new Error("El ZIP ya se cerró");
    if (this.entradas.length >= 0xffff) throw new Error("Demasiados archivos para un ZIP");
    const n = Buffer.from(nombre, "utf8");
    if (n.length === 0 || n.length > 0xffff) throw new Error("Nombre de archivo inválido");
    const tamano = datos.byteLength;
    if (tamano >= LIMITE || this.escrito + 30 + n.length + tamano >= LIMITE)
      throw new Error("El ZIP pasaría de 4 GB");
    const { hora, fecha: dia } = fechaDos(fecha);
    const crc = crc32(datos) >>> 0;
    const e: Entrada = { nombre: n, crc, tamano, desplazamiento: this.escrito, hora, fecha: dia };
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4); // versión necesaria
    h.writeUInt16LE(UTF8, 6);
    h.writeUInt16LE(0, 8); // store
    h.writeUInt16LE(hora, 10);
    h.writeUInt16LE(dia, 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(tamano, 18);
    h.writeUInt32LE(tamano, 22);
    h.writeUInt16LE(n.length, 26);
    h.writeUInt16LE(0, 28);
    this.entradas.push(e);
    this.escrito += h.length + n.length + tamano;
    return [h, n, datos];
  }

  /** Directorio central y fin: lo último del ZIP. */
  cerrar(): Uint8Array[] {
    if (this.cerrado) throw new Error("El ZIP ya se cerró");
    this.cerrado = true;
    const partes: Uint8Array[] = [];
    const inicio = this.escrito;
    let tamanoDirectorio = 0;
    for (const e of this.entradas) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(0x0314, 4); // hecho por: Unix, versión 2.0
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(UTF8, 8);
      c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.hora, 12);
      c.writeUInt16LE(e.fecha, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.tamano, 20);
      c.writeUInt32LE(e.tamano, 24);
      c.writeUInt16LE(e.nombre.length, 28);
      c.writeUInt16LE(0, 30); // extra
      c.writeUInt16LE(0, 32); // comentario
      c.writeUInt16LE(0, 34); // disco
      c.writeUInt16LE(0, 36); // atributos internos
      c.writeUInt32LE((0o100644 << 16) >>> 0, 38); // -rw-r--r--
      c.writeUInt32LE(e.desplazamiento, 42);
      partes.push(c, e.nombre);
      tamanoDirectorio += c.length + e.nombre.length;
    }
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(0, 4);
    fin.writeUInt16LE(0, 6);
    fin.writeUInt16LE(this.entradas.length, 8);
    fin.writeUInt16LE(this.entradas.length, 10);
    fin.writeUInt32LE(tamanoDirectorio, 12);
    fin.writeUInt32LE(inicio, 16);
    fin.writeUInt16LE(0, 20);
    partes.push(fin);
    return partes;
  }
}

/** Lee el índice de un ZIP sin comprimir (para las pruebas): nombre y contenido de cada archivo. */
export function leerZip(
  zip: Uint8Array,
): { nombre: string; datos: Uint8Array; crcBien: boolean }[] {
  const b = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  const finEn = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (finEn < 0) throw new Error("No es un ZIP");
  const total = b.readUInt16LE(finEn + 10);
  let p = b.readUInt32LE(finEn + 16);
  const salida: { nombre: string; datos: Uint8Array; crcBien: boolean }[] = [];
  for (let i = 0; i < total; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error("Directorio central dañado");
    const crc = b.readUInt32LE(p + 16);
    const tamano = b.readUInt32LE(p + 20);
    const largo = b.readUInt16LE(p + 28);
    const extra = b.readUInt16LE(p + 30);
    const comentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nombre = b.subarray(p + 46, p + 46 + largo).toString("utf8");
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const datos = b.subarray(inicio, inicio + tamano);
    salida.push({ nombre, datos, crcBien: crc32(datos) >>> 0 === crc });
    p += 46 + largo + extra + comentario;
  }
  return salida;
}
