/**
 * Los siete formatos: cada uno en UNA hoja carta vertical (hemoderivados en dos), lleno, en blanco y con los datos más
 * largos que admite cada campo; laboratorio solo, rayos solo y los dos juntos. Con
 * FORMATOS_PDF_DIR=<carpeta> deja los PDF para mirarlos (pdftoppm).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { CATALOGOS_FABRICA, FORMATOS_DE_PISO, type Formato } from "@/lib/dominio/formatos";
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

/** Palabras de cada hoja con su altura (pdftotext). */
function palabrasPorHoja(pdf: Buffer): { t: string; y: number }[][] {
  const dir = mkdtempSync(join(tmpdir(), "formatos-"));
  try {
    const archivo = join(dir, "f.pdf");
    writeFileSync(archivo, pdf);
    return execFileSync("pdftotext", ["-bbox", archivo, "-"], { encoding: "utf8" })
      .split("<page ")
      .slice(1)
      .map((hoja) =>
        [...hoja.matchAll(/<word [^>]*yMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g)].map((m) => ({
          t: m[2],
          y: Number(m[1]),
        })),
      );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Hemoderivados lleva tres tantos: dos en la primera hoja y uno en la segunda. */
const HOJAS = (f: Formato) => (f === "transfusion" ? 2 : 1);

const DIR = process.env.FORMATOS_PDF_DIR;

async function textoDe(pdf: Buffer): Promise<string> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const doc = await tarea.promise;
  const partes: string[] = [];
  for (let n = 1; n <= doc.numPages; n++)
    for (const i of (await (await doc.getPage(n)).getTextContent()).items)
      if ("str" in i) partes.push(i.str);
  await tarea.destroy();
  return partes.join(" ").replace(/\s+/g, " ");
}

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

describe("formatos imprimibles: hoja carta vertical", { timeout: 60_000 }, () => {
  for (const formato of FORMATOS_DE_PISO) {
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
        expect(paginas(pdf), `${formato} ${nombre}`).toBe(HOJAS(formato));
        expect(cajas(pdf)).toEqual(Array(HOJAS(formato)).fill([612, 792]));
      }
    });
  }

  it("donación y transfusión: dos tantos en la primera hoja, el tercero completo en la segunda y del mismo tamaño", async () => {
    const donacion = { ...contenidoDemo("transfusion"), donacion: true, paquetes: 2 };
    const largo = contenidoLargo("transfusion");
    for (const [nombre, h] of [
      ["transfusion", hojaDemo("transfusion")],
      ["donacion", hojaDemo("transfusion", { contenido: donacion })],
      [
        "donacion-larga",
        hojaDemo("transfusion", {
          datos: datosLargos(),
          contenido: { ...largo, donacion: true },
        }),
      ],
      ["blanco", hojaDemo("transfusion", { blanco: true })],
    ] as const) {
      const hojas = palabrasPorHoja(await pdfDe([h as HojaFormato], `tantos-${nombre}`));
      const cuantas = (hoja: { t: string }[], t: string) => hoja.filter((p) => p.t === t).length;
      // Cada tanto entero: su primer renglón, uno de en medio y el de la firma, en la misma hoja.
      for (const t of ["PACIENTE", "TRANSFUSIONES", "SOLICITA", "FIRMA"])
        expect(
          hojas.map((x) =>
            cuantas(
              x.map((p) => ({ t: p.t.toUpperCase() })),
              t,
            ),
          ),
          `${nombre}: ${t}`,
        ).toEqual([2, 1]);
      const alto = (hoja: { t: string; y: number }[]) => {
        const y = (t: string) => hoja.find((p) => p.t.toUpperCase() === t)!.y;
        return y("FIRMA") - y("PACIENTE");
      };
      expect(alto(hojas[1]), nombre).toBeCloseTo(alto(hojas[0]), 1);
    }
  });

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

  it("el paquete prequirúrgico sale en un PDF de varias hojas; hemoderivados en dos", async () => {
    const pdf = await pdfDe(
      (["consentimiento", "material", "transfusion"] as const).map(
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

  // 1503: la hoja sale a nombre de quien dice la base; quien la imprime solo va en el pie.
  it("firma quien dice la regla, nunca quien imprime", async () => {
    const persona = { matricula: null, tipo: "medico_base", grado: null } as const;
    const datos = {
      ...datosDemo(),
      firma: { ...persona, nombre: "Dra. Suplente De Prueba" },
      tratante: { ...persona, nombre: "Dr. Tratante De Prueba" },
      quien: { ...persona, nombre: "Residente De Prueba" },
    };
    for (const formato of FORMATOS_DE_PISO) {
      const texto = await textoDe(
        await pdfDe([hojaDemo(formato, { datos }) as HojaFormato], `${formato}-firma`),
      );
      expect(texto, formato).toMatch(/Dra. Suplente De Prueba/);
      expect(texto, formato).not.toMatch(/Tratante De Prueba|Residente De Prueba/);
      // Sin matrícula: el espacio para escribirla, no la de otra persona. No es de la jefatura.
      expect(texto, formato).toMatch(/Médico de base · Mat\. ________/);
      expect(texto, formato).not.toMatch(/Encargado de la jefatura/);
      const nadie = await textoDe(
        await pdfDe(
          [hojaDemo(formato, { datos: { ...datos, firma: null } }) as HojaFormato],
          `${formato}-sin-firma`,
        ),
      );
      expect(nadie, formato).not.toMatch(/De Prueba · |Mat\. ____/);
    }
  });

  // 1512: el otro renglón del 4-30-8, y solo ahí.
  it("el directivo que autoriza, con su cargo y su matrícula, solo en la referencia", async () => {
    const jefe = {
      nombre: "Dr. Directivo De Prueba",
      matricula: "99000033",
      tipo: "medico_base",
      grado: null,
      suplente: true,
    } as const;
    for (const formato of FORMATOS_DE_PISO) {
      const texto = await textoDe(
        await pdfDe(
          [hojaDemo(formato, { datos: { ...datosDemo(), jefe } }) as HojaFormato],
          `${formato}-autoriza`,
        ),
      );
      if (formato === "referencia")
        expect(texto).toMatch(
          /Directivo De Prueba[\s\S]*Encargado de la jefatura · Mat\. 99000033/,
        );
      else expect(texto, formato).not.toMatch(/Directivo De Prueba|99000033/);
    }
  });

  it("NSS como en el papel", () => {
    expect(nssImpreso("00994600123")).toBe("0099 46 0012 3");
    expect(nssImpreso("9900390001")).toBe("9900 39 0001");
  });
});
