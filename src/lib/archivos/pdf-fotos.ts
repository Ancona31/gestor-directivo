/**
 * Varias fotos JPEG → UN PDF, en el navegador y sin dependencias (documentos del paciente,
 * ronda 3). Cada foto es una página del tamaño y la proporción exactos de la foto, sin márgenes; el JPEG se
 * incrusta tal cual (filtro DCTDecode), así que no se vuelve a comprimir ni se pierde calidad:
 * la compresión ya la hizo comprimirFoto(). Pura (bytes de entrada → bytes de salida), probada
 * en pdf-fotos.test.ts. Se carga de forma diferida (import()) solo al armar un documento.
 */
import { dimensionesJpeg, orientacionExif } from "./orientacion";

export { dimensionesJpeg };

/**
 * Lado mayor de la página, en puntos (1/72 in): 11 in, como el lado largo de una carta, para que
 * se imprima a un tamaño razonable. La página toma la PROPORCIÓN EXACTA de la foto y la foto la
 * llena de borde a borde: sin márgenes ni fondo blanco (antes era una carta fija con margen de
 * 18 pt y la foto centrada "como una instantánea"; defecto visto por Ángel en el iPhone).
 */
export const LADO_PAGINA = 792;

export interface PaginaJpeg {
  /** Bytes de un JPEG (baseline o progresivo). */
  bytes: Uint8Array;
}

/** Página = imagen: mismo cociente ancho/alto, lado mayor de LADO_PAGINA puntos. */
export function paginaDeImagen(ancho: number, alto: number): { w: number; h: number } {
  if (!(ancho > 0 && alto > 0)) throw new Error("Dimensiones inválidas");
  const escala = LADO_PAGINA / Math.max(ancho, alto);
  return { w: ancho * escala, h: alto * escala };
}

const texto = new TextEncoder();
const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** Arma el PDF. Falla si alguna página no es un JPEG legible. */
export function pdfDeJpegs(paginas: readonly PaginaJpeg[]): Uint8Array {
  if (paginas.length === 0) throw new Error("El documento necesita al menos una página");
  const partes: Uint8Array[] = [];
  const offsets: number[] = [];
  let largo = 0;
  const poner = (p: Uint8Array | string) => {
    const b = typeof p === "string" ? texto.encode(p) : p;
    partes.push(b);
    largo += b.length;
  };
  const objeto = (n: number, cuerpo: (Uint8Array | string)[]) => {
    offsets[n] = largo;
    poner(`${n} 0 obj\n`);
    for (const c of cuerpo) poner(c);
    poner("\nendobj\n");
  };

  // Binario en el encabezado: los programas tratan el archivo como binario.
  poner("%PDF-1.4\n");
  poner(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: catálogo · 2: páginas · por página: 3+3k página, 4+3k imagen, 5+3k contenido.
  const idsPaginas = paginas.map((_, k) => 3 + 3 * k);
  objeto(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  objeto(2, [
    `<< /Type /Pages /Count ${paginas.length} /Kids [${idsPaginas.map((n) => `${n} 0 R`).join(" ")}] >>`,
  ]);
  paginas.forEach((p, k) => {
    const d = dimensionesJpeg(p.bytes);
    if (!d) throw new Error(`La página ${k + 1} no es una foto JPEG`);
    const [nPagina, nImagen, nContenido] = [3 + 3 * k, 4 + 3 * k, 5 + 3 * k];
    const { w, h } = paginaDeImagen(d.ancho, d.alto);
    // La imagen ocupa la página entera: MediaBox = imagen.
    const contenido = `q ${num(w)} 0 0 ${num(h)} 0 0 cm /Im${k} Do Q`;
    const espacio =
      d.componentes === 1 ? "/DeviceGray" : d.componentes === 4 ? "/DeviceCMYK" : "/DeviceRGB";
    objeto(nPagina, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(w)} ${num(h)}] ` +
        `/Resources << /XObject << /Im${k} ${nImagen} 0 R >> >> /Contents ${nContenido} 0 R >>`,
    ]);
    objeto(nImagen, [
      `<< /Type /XObject /Subtype /Image /Width ${d.ancho} /Height ${d.alto} ` +
        `/ColorSpace ${espacio} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`,
      p.bytes,
      "\nendstream",
    ]);
    objeto(nContenido, [`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`]);
  });

  const total = 3 + 3 * paginas.length;
  const inicioXref = largo;
  poner(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) poner(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  poner(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);

  const salida = new Uint8Array(largo);
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

const MARCA_FOTO = /\/Filter \/DCTDecode \/Length (\d{1,9}) >>\nstream\n/;
/** Lo más que hay de texto entre una foto y la siguiente (la lista de páginas va al principio). */
const TEXTO_ENTRE_FOTOS = 2048;

/**
 * Las fotos de un PDF armado por pdfDeJpegs, tal como entraron (sin copiarlas), para verlas sin
 * pdf.js. La certeza es volver a armarlo con ellas: si no da byte por byte el mismo archivo, es ajeno
 * (o de otra versión de este armado) y devuelve null.
 */
export function jpegsDePdfPropio(pdf: Uint8Array): Uint8Array[] | null {
  const latin1 = new TextDecoder("latin1");
  const fotos: Uint8Array[] = [];
  for (let i = 0; ;) {
    const m = MARCA_FOTO.exec(latin1.decode(pdf.subarray(i, i + TEXTO_ENTRE_FOTOS)));
    if (!m) break;
    const inicio = i + m.index + m[0].length;
    i = inicio + Number(m[1]);
    const foto = pdf.subarray(inicio, i);
    // Suelta se vería distinta que en su página: el <img> la giraría, o invertiría su CMYK.
    if (orientacionExif(foto) !== 1 || dimensionesJpeg(foto)?.componentes === 4) return null;
    fotos.push(foto);
  }
  if (fotos.length === 0) return null;
  let igual: Uint8Array;
  try {
    igual = pdfDeJpegs(fotos.map((bytes) => ({ bytes })));
  } catch {
    return null;
  }
  return igual.length === pdf.length && igual.every((x, i) => x === pdf[i]) ? fotos : null;
}

/** Cuenta las páginas de un PDF existente (aproximado, para mostrar; 1 si no se reconoce). */
export function contarPaginasPdf(b: Uint8Array): number {
  const t = new TextDecoder("latin1").decode(b);
  const n = (t.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  return Math.min(50, Math.max(1, n));
}
