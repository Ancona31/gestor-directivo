import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  normalizarIdentidad,
  svgSeguro,
  textosDeIdentidad,
  tipoDeLogo,
  validarArchivoLogo,
  LOGO_BYTES_MAX,
} from "@/lib/dominio/identidad";
import { pngDesdePixeles } from "@/lib/pdf/logoDePrueba";
import { enGrises, ErrorIdentidad, logoComoPNG } from "./identidad";

const png = (lado: number) =>
  pngDesdePixeles(lado, lado, (x, y) => [(x * 7) % 255, (y * 3) % 255, 120, 255]);
const SVG = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#204060"/><circle cx="50" cy="50" r="30" fill="#fff"/></svg>`;

describe("identidad de la unidad: forma", () => {
  it("normaliza lo que devuelve la base y descarta lo raro", () => {
    const i = normalizarIdentidad({
      instituciones: ["  Institución  de prueba ", "", 4, "Dos", "Tres", "Cuatro"],
      unidad: "Hospital\nde prueba",
      unidad_registrada: "Hospital registrado",
      servicio: "Ortopedia",
      ciudad: "Ciudad de Prueba",
      logo: {
        ruta: "11111111-2222-3333-4444-555555555555/logo-principal-11111111-2222-3333-4444-555555555555.png",
      },
      logo_secundario: { ruta: "../otro.png" },
      editable: true,
    });
    expect(i.instituciones).toEqual(["Institución de prueba", "Dos", "Tres"]);
    expect(i.unidad).toBe("Hospital de prueba");
    expect(i.logo?.ruta).toMatch(/logo-principal/);
    expect(i.logoSecundario).toBeNull();
    expect(i.editable).toBe(true);
  });

  it("los textos que se mandan a guardar no llevan llaves ajenas ni ids", () => {
    const t = textosDeIdentidad({
      instituciones: ["A", "B", "C", "D"],
      servicio_id: "x",
      ciudad: "  C ",
    });
    expect(t).toEqual({
      instituciones: ["A", "B", "C"],
      unidad: null,
      delegacion: null,
      ciudad: "C",
    });
  });
});

describe("logo: validación por bytes y conversión a PNG", () => {
  it("reconoce PNG, JPG y SVG por sus bytes, no por el nombre", async () => {
    expect(tipoDeLogo(png(80))).toBe("png");
    const jpg = await sharp(png(80)).jpeg().toBuffer();
    expect(tipoDeLogo(jpg)).toBe("jpg");
    expect(tipoDeLogo(new TextEncoder().encode(SVG))).toBe("svg");
    expect(tipoDeLogo(new TextEncoder().encode("GIF89a…"))).toBeNull();
    expect(validarArchivoLogo(new Uint8Array(LOGO_BYTES_MAX + 1))).toEqual({ error: "grande" });
    expect(validarArchivoLogo(new Uint8Array())).toEqual({ error: "vacio" });
  });

  it("rechaza SVG con scripts, manejadores o referencias externas", () => {
    expect(svgSeguro(SVG)).toBe(true);
    expect(svgSeguro(`<svg><script>alert(1)</script></svg>`)).toBe(false);
    expect(svgSeguro(`<svg onload="x()"></svg>`)).toBe(false);
    expect(svgSeguro(`<svg><image href="https://ejemplo.invalid/x.png"/></svg>`)).toBe(false);
    expect(svgSeguro(`<svg><image xlink:href="file:///etc/passwd"/></svg>`)).toBe(false);
    expect(svgSeguro(`<!DOCTYPE svg [<!ENTITY x "y">]><svg/>`)).toBe(false);
    expect(svgSeguro(`<svg><use href="#a"/></svg>`)).toBe(true);
  });

  it("convierte PNG, JPG y SVG a PNG de lado mayor ≤ 1000 px; la versión en grises es PNG", async () => {
    const grande = await sharp({
      create: {
        width: 1600,
        height: 800,
        channels: 4,
        background: { r: 32, g: 64, b: 96, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    for (const entrada of [grande, await sharp(png(300)).jpeg().toBuffer(), Buffer.from(SVG)]) {
      const salida = await logoComoPNG(new Uint8Array(entrada));
      expect(tipoDeLogo(salida)).toBe("png");
      const m = await sharp(salida).metadata();
      expect(Math.max(m.width!, m.height!)).toBeLessThanOrEqual(1000);
      const gris = await sharp(await enGrises(salida)).metadata();
      expect(gris.format).toBe("png");
      expect(gris.channels).toBeLessThanOrEqual(2);
    }
  });

  it("rechaza lo ilegible o demasiado chico con un mensaje para la persona", async () => {
    await expect(logoComoPNG(new Uint8Array(png(20)))).rejects.toBeInstanceOf(ErrorIdentidad);
    const roto = Buffer.concat([png(100).subarray(0, 40)]);
    await expect(logoComoPNG(new Uint8Array(roto))).rejects.toThrow(/leer|chico/);
    await expect(logoComoPNG(new TextEncoder().encode(`<svg><script/></svg>`))).rejects.toThrow(
      /SVG/,
    );
  });
});
