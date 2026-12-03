/**
 * Los siete formatos: cada uno en UNA hoja carta vertical, lleno, en blanco y con los datos más
 * largos que admite cada campo; laboratorio solo, rayos solo y los dos juntos. Con
 * FORMATOS_PDF_DIR=<carpeta> deja los PDF para mirarlos (pdftoppm).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { CATALOGOS_FABRICA, FORMATOS, type Formato } from "@/lib/dominio/formatos";
import { renderizarPDF } from "../../renderizar";
import { contenidoDemo, contenidoLargo, datosDemo, datosLargos, hojaDemo } from "./demo";
import {
  DECLARACION_CONSENTIMIENTO,
  DocumentoFormatos,
  FUNDAMENTO_CONSENTIMIENTO,
  nssImpreso,
  type HojaFormato,
} from "./hojas";

const paginas = (pdf: Buffer) =>
  pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0;
const cajas = (pdf: Buffer) =>
  [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map(
    (m) => [Number(m[1]), Number(m[2])],
  );

const DIR = process.env.FORMATOS_PDF_DIR;

async function pdfDe(hojas: HojaFormato[], nombre: string): Promise<Buffer> {
  const pdf = await renderizarPDF(
    createElement(DocumentoFormatos, {
      hojas,
      titulo: nombre,
      catalogo: CATALOGOS_FABRICA.laboratorio,
    }),
  );
  if (DIR) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(join(DIR, `${nombre}.pdf`), pdf);
  }
  return pdf;
}

describe("formatos imprimibles: una hoja carta vertical", { timeout: 60_000 }, () => {
  for (const formato of FORMATOS) {
    it(`${formato}: lleno, en blanco y con datos largos`, async () => {
      for (const [nombre, h] of [
        ["lleno", hojaDemo(formato)],
        ["blanco", hojaDemo(formato, { blanco: true })],
        [
          "largo",
          hojaDemo(formato, {
            datos: datosLargos(),
            contenido: contenidoLargo(formato as Formato),
          }),
        ],
      ] as const) {
        const pdf = await pdfDe([h as HojaFormato], `${formato}-${nombre}`);
        expect(paginas(pdf), `${formato} ${nombre}`).toBe(1);
        expect(cajas(pdf)).toEqual([[612, 792]]);
      }
    });
  }

  it("laboratorio solo, rayos solo y los dos (una hoja cada uno)", async () => {
    const d = datosDemo();
    const ambos = contenidoDemo("estudios", d);
    const lab = await pdfDe(
      [hojaDemo("estudios", { contenido: { laboratorio: ambos.laboratorio } })],
      "estudios-laboratorio-solo",
    );
    const rx = await pdfDe(
      [hojaDemo("estudios", { contenido: { rayos: ambos.rayos } })],
      "estudios-rayos-solo",
    );
    const dos = await pdfDe([hojaDemo("estudios", { contenido: ambos })], "estudios-los-dos");
    for (const pdf of [lab, rx, dos]) expect(paginas(pdf)).toBe(1);
  });

  it("el paquete prequirúrgico sale en un PDF de varias hojas, una por formato", async () => {
    const pdf = await pdfDe(
      (["hoja_quirurgica", "consentimiento", "material", "transfusion"] as const).map(
        (f) => hojaDemo(f) as HojaFormato,
      ),
      "paquete-prequirurgico",
    );
    expect(paginas(pdf)).toBe(4);
  });

  it("el consentimiento cita la NOM-004 con la ortografía corregida", () => {
    expect(FUNDAMENTO_CONSENTIMIENTO).toMatch(/NOM-004-SSA3-2012/);
    expect(FUNDAMENTO_CONSENTIMIENTO).not.toMatch(/NOM-168/);
    expect(DECLARACION_CONSENTIMIENTO).toMatch(/El médico me informó/);
    expect(DECLARACION_CONSENTIMIENTO.endsWith(".")).toBe(true);
    expect(CATALOGOS_FABRICA.riesgos).toMatch(/infarto/);
    expect(CATALOGOS_FABRICA.riesgos).not.toMatch(/inferto/);
    expect(CATALOGOS_FABRICA.riesgos.match(/(^|, )sangrado,/g)?.length).toBe(1);
  });

  it("NSS como en el papel", () => {
    expect(nssImpreso("00994600123")).toBe("0099 46 0012 3");
    expect(nssImpreso("9900390001")).toBe("9900 39 0001");
  });
});
