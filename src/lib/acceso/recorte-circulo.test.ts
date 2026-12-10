import { describe, expect, it } from "vitest";
import {
  ENCUADRE_INICIAL,
  MARCO_ENCUADRE,
  ZOOM_MAXIMO,
  acercarHacia,
  escalaEnPantalla,
  holgura,
  limitarEncuadre,
  regionDeRecorte,
  tipoDeImagenPorContenido,
} from "./recorte-circulo";

const horizontal = { ancho: 4000, alto: 3000 };
const vertical = { ancho: 3000, alto: 4000 };
const cuadrada = { ancho: 1000, alto: 1000 };

describe("encuadre en círculo (0809)", () => {
  it("con zoom 1 la foto llena la caja por su lado corto", () => {
    expect(escalaEnPantalla(horizontal, 1)).toBeCloseTo(260 / 3000);
    expect(escalaEnPantalla(vertical, 2)).toBeCloseTo((260 / 3000) * 2);
  });

  it("la holgura deja el círculo siempre cubierto", () => {
    // Foto cuadrada a zoom 1: 260 px en pantalla, círculo de 220 → ±20 px.
    expect(holgura(cuadrada, 1)).toEqual({ x: 20, y: 20 });
    const h = holgura(horizontal, 1);
    expect(h.y).toBeCloseTo(20);
    expect(h.x).toBeCloseTo((4000 * (260 / 3000) - 220) / 2);
  });

  it("limita zoom y desplazamiento", () => {
    expect(limitarEncuadre({ x: 999, y: -999, zoom: 9 }, cuadrada)).toEqual({
      x: (260 * ZOOM_MAXIMO - 220) / 2,
      y: -(260 * ZOOM_MAXIMO - 220) / 2,
      zoom: ZOOM_MAXIMO,
    });
    expect(limitarEncuadre({ x: Number.NaN, y: 5, zoom: Number.NaN }, cuadrada)).toEqual({
      x: 0,
      y: 5,
      zoom: 1,
    });
  });

  it("centrado: recorta el cuadrado del centro, del lado del círculo", () => {
    const r = regionDeRecorte(cuadrada, ENCUADRE_INICIAL);
    const lado = 220 / (260 / 1000);
    expect(r.lado).toBeCloseTo(lado);
    expect(r.sx).toBeCloseTo((1000 - lado) / 2);
    expect(r.sy).toBeCloseTo((1000 - lado) / 2);
  });

  it("mover la foto a la derecha recorta más a la izquierda de la foto", () => {
    const centro = regionDeRecorte(horizontal, ENCUADRE_INICIAL);
    const movida = regionDeRecorte(horizontal, { x: 50, y: 0, zoom: 1 });
    expect(movida.sx).toBeLessThan(centro.sx);
    expect(movida.sy).toBeCloseTo(centro.sy);
  });

  it("el recorte nunca se sale de la foto", () => {
    for (const dims of [horizontal, vertical, cuadrada, { ancho: 300, alto: 2000 }]) {
      for (const e of [
        { x: 9999, y: 9999, zoom: 1 },
        { x: -9999, y: 9999, zoom: 3 },
        { x: 0, y: -9999, zoom: 2 },
      ]) {
        const r = regionDeRecorte(dims, e);
        expect(r.sx).toBeGreaterThanOrEqual(0);
        expect(r.sy).toBeGreaterThanOrEqual(0);
        expect(r.sx + r.lado).toBeLessThanOrEqual(dims.ancho + 1e-9);
        expect(r.sy + r.lado).toBeLessThanOrEqual(dims.alto + 1e-9);
      }
    }
  });

  it("acercar al doble recorta la mitad", () => {
    const a = regionDeRecorte(cuadrada, { x: 0, y: 0, zoom: 1 });
    const b = regionDeRecorte(cuadrada, { x: 0, y: 0, zoom: 2 });
    expect(b.lado).toBeCloseTo(a.lado / 2);
  });

  it("el pellizco acerca hacia los dedos: el punto bajo ellos no se mueve", () => {
    const e = { x: 0, y: 0, zoom: 1 };
    const punto = { x: 30, y: -20 };
    const s0 = escalaEnPantalla(cuadrada, 1);
    const antes = { x: (punto.x - e.x) / s0, y: (punto.y - e.y) / s0 };
    const n = acercarHacia(e, 2, punto, cuadrada);
    const s1 = escalaEnPantalla(cuadrada, 2);
    expect((punto.x - n.x) / s1).toBeCloseTo(antes.x);
    expect((punto.y - n.y) / s1).toBeCloseTo(antes.y);
    expect(n.zoom).toBe(2);
  });

  it("el marco por omisión es el de la maqueta", () => {
    expect(MARCO_ENCUADRE).toEqual({ caja: 260, circulo: 220 });
  });
});

describe("tipo de imagen por contenido (no por extensión)", () => {
  const bytes = (...v: number[]) => new Uint8Array(v);
  const texto = (s: string) => new TextEncoder().encode(s);

  it("reconoce JPEG, PNG y WebP por su firma", () => {
    expect(tipoDeImagenPorContenido(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe("jpeg");
    expect(
      tipoDeImagenPorContenido(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)),
    ).toBe("png");
    expect(tipoDeImagenPorContenido(texto("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  });

  it("reconoce HEIC para avisar y rechaza lo demás", () => {
    expect(tipoDeImagenPorContenido(texto("\0\0\0\x18ftypheic\0\0\0\0"))).toBe("heic");
    expect(tipoDeImagenPorContenido(texto("<svg xmlns="))).toBeNull();
    expect(tipoDeImagenPorContenido(texto("GIF89a"))).toBeNull();
    expect(tipoDeImagenPorContenido(texto("%PDF-1.7"))).toBeNull();
    expect(tipoDeImagenPorContenido(bytes())).toBeNull();
    // Un «.jpg» que es texto no pasa.
    expect(tipoDeImagenPorContenido(texto("hola.jpg"))).toBeNull();
  });
});
