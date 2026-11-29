/**
 * Varias fotos JPEG → UN PDF, en el navegador y sin dependencias (documentos del paciente,
 * ronda 3). Cada foto es una página tamaño carta con la imagen centrada y ajustada; el JPEG se
 * incrusta tal cual (filtro DCTDecode), así que no se vuelve a comprimir ni se pierde calidad:
 * la compresión ya la hizo comprimirFoto(). Pura (bytes de entrada → bytes de salida), probada
 * en pdf-fotos.test.ts. Se carga de forma diferida (import()) solo al armar un documento.
 */

/** Carta en puntos (1/72 in). */
const ANCHO_PAGINA = 612;
const ALTO_PAGINA = 792;
const MARGEN = 18;

export interface PaginaJpeg {
  /** Bytes de un JPEG (baseline o progresivo). */
  bytes: Uint8Array;
}

/**
 * Ancho, alto y componentes de color de un JPEG, leídos de su marcador SOF. null si no es un
 * JPEG reconocible.
 */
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

/** Tamaño y posición de la imagen ajustada a la página, centrada, sin deformarla. */
export function ajustarAPagina(ancho: number, alto: number) {
  const anchoUtil = ANCHO_PAGINA - 2 * MARGEN;
  const altoUtil = ALTO_PAGINA - 2 * MARGEN;
  const escala = Math.min(anchoUtil / ancho, altoUtil / alto);
  const w = ancho * escala;
  const h = alto * escala;
  return { w, h, x: (ANCHO_PAGINA - w) / 2, y: (ALTO_PAGINA - h) / 2 };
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
    const { w, h, x, y } = ajustarAPagina(d.ancho, d.alto);
    const contenido = `q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im${k} Do Q`;
    const espacio =
      d.componentes === 1 ? "/DeviceGray" : d.componentes === 4 ? "/DeviceCMYK" : "/DeviceRGB";
    objeto(nPagina, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO_PAGINA} ${ALTO_PAGINA}] ` +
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

/** Cuenta las páginas de un PDF existente (aproximado, para mostrar; 1 si no se reconoce). */
export function contarPaginasPdf(b: Uint8Array): number {
  const t = new TextDecoder("latin1").decode(b);
  const n = (t.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  return Math.min(50, Math.max(1, n));
}
