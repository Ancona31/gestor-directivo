import { describe, expect, it } from "vitest";
import {
  LADO_PAGINA,
  contarPaginasPdf,
  dimensionesJpeg,
  paginaDeImagen,
  pdfDeJpegs,
} from "./pdf-fotos";

/** JPEG mínimo sintético: SOI, APP0 corto, SOF0 con ancho/alto, datos y EOI (no es una foto real). */
function jpegFalso(ancho: number, alto: number, componentes = 3): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8, // SOI
    0xff,
    0xe0,
    0x00,
    0x04,
    0x4a,
    0x46, // APP0 (largo 4)
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    alto >> 8,
    alto & 0xff,
    ancho >> 8,
    ancho & 0xff,
    componentes,
    0x01,
    0x22,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
    0xff,
    0xda,
    0x00,
    0x02,
    0x12,
    0x34, // SOS + datos
    0xff,
    0xd9, // EOI
  ]);
}

const latin = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("dimensionesJpeg", () => {
  it("lee ancho, alto y componentes del SOF", () => {
    expect(dimensionesJpeg(jpegFalso(1600, 1200))).toEqual({
      ancho: 1600,
      alto: 1200,
      componentes: 3,
    });
    expect(dimensionesJpeg(jpegFalso(800, 2000, 1))?.componentes).toBe(1);
  });
  it("rechaza lo que no es JPEG", () => {
    expect(dimensionesJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(dimensionesJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
  });
});

describe("paginaDeImagen", () => {
  it("la página tiene la proporción exacta de la foto, sin margen", () => {
    const vertical = paginaDeImagen(1200, 1600);
    expect(vertical.h).toBeCloseTo(LADO_PAGINA, 5);
    expect(vertical.w / vertical.h).toBeCloseTo(1200 / 1600, 9);
    const horizontal = paginaDeImagen(2000, 1000);
    expect(horizontal).toEqual({ w: LADO_PAGINA, h: LADO_PAGINA / 2 });
    expect(() => paginaDeImagen(0, 10)).toThrow();
  });
});

describe("PDF sin márgenes", () => {
  it("MediaBox = imagen y la imagen se dibuja desde 0 0 con el tamaño de la página", () => {
    const t = latin(pdfDeJpegs([{ bytes: jpegFalso(1131, 1463) }]));
    const caja = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(t)!;
    const [w, h] = [Number(caja[1]), Number(caja[2])];
    expect(w / h).toBeCloseTo(1131 / 1463, 4);
    expect(Math.max(w, h)).toBeCloseTo(LADO_PAGINA, 1);
    expect(t).toContain(`q ${caja[1]} 0 0 ${caja[2]} 0 0 cm /Im0 Do Q`);
    expect(t).not.toMatch(/MediaBox \[0 0 612 792\]/);
  });
});

describe("pdfDeJpegs", () => {
  it("arma un PDF de una página por foto, con la tabla xref correcta", () => {
    const a = jpegFalso(1600, 1200);
    const b = jpegFalso(1200, 1600, 1);
    const pdf = pdfDeJpegs([{ bytes: a }, { bytes: b }]);
    const t = latin(pdf);
    expect(t.startsWith("%PDF-1.4\n")).toBe(true);
    expect(t.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(t).toContain("/Type /Pages /Count 2 /Kids [3 0 R 6 0 R]");
    expect(t).toContain("/Width 1600 /Height 1200 /ColorSpace /DeviceRGB");
    expect(t).toContain("/Width 1200 /Height 1600 /ColorSpace /DeviceGray");
    expect(contarPaginasPdf(pdf)).toBe(2);

    // Cada entrada de la xref apunta al inicio de "N 0 obj".
    const inicio = Number(t.match(/startxref\n(\d+)/)![1]);
    const xref = t.slice(inicio).split("\n");
    expect(xref[0]).toBe("xref");
    const total = Number(xref[1].split(" ")[1]);
    expect(total).toBe(9);
    for (let n = 1; n < total; n++) {
      const offset = Number(xref[2 + n].slice(0, 10));
      expect(t.slice(offset, offset + `${n} 0 obj`.length)).toBe(`${n} 0 obj`);
    }
    // El JPEG va tal cual (sin recomprimir).
    expect(t).toContain(latin(a));
  });
  it("falla sin páginas o con algo que no es JPEG", () => {
    expect(() => pdfDeJpegs([])).toThrow(/al menos una página/);
    expect(() => pdfDeJpegs([{ bytes: new Uint8Array([1, 2, 3]) }])).toThrow(/no es una foto JPEG/);
  });
});
