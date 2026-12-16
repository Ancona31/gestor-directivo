/**
 * t1 · La cama admite hasta 8 caracteres (0500, decisión de Ángel del 4 dic). Las más anchas que se
 * pueden escribir («WWWWWWWW», «AISLADO3») salen completas en el censo impreso (tres estilos y el de
 * siempre, tres papeles, tres tamaños de letra) y en la celda «Cama» de los siete formatos: sin «…»,
 * sin partirse a media letra y sin encimarse con otra palabra. Con poppler (pdftotext), como el
 * resto de las pruebas del impreso.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { COLUMNAS_PREAJUSTE } from "@/lib/dominio/censo/opciones-impreso";
import { LARGO_MAXIMO_CAMA } from "@/lib/dominio/censo/cama";
import { CATALOGOS_FABRICA, FORMATOS_DE_PISO } from "@/lib/dominio/formatos";
import { ajustarCama, anchoTexto, partirCama } from "../ajustar-texto";
import { MEDIDAS_HOJA } from "../DocumentoPDF";
import { renderizarPDF } from "../renderizar";
import { anchoCamaDelImpreso, MARGENES_CENSO, medidasDeLetra, PlantillaCenso } from "./censo";
import type { DatosCenso } from "./censo-datos";
import { ESTILOS_CENSO, TAMANOS_LETRA_CENSO } from "./censo-estilos";
import { datosCensoDemo } from "./demo";
import { anchoCampo } from "./formatos/piezas";
import { datosDemo, hojaDemo } from "./formatos/demo";
import { DocumentoFormatos, type HojaFormato } from "./formatos/hojas";

const ANCHAS = ["WWWWWWWW", "AISLADO3", "MMMMMMMM"] as const;

describe("ajustarCama", () => {
  it("en un renglón si cabe; si no, en dos tras el guion o a la mitad; nunca se sale", () => {
    expect(ajustarCama("305", 30, { maximo: 10, minimo: 6 })).toEqual({
      tamano: 10,
      renglones: ["305"],
      cabe: true,
    });
    expect(partirCama("WWWWWWWW")).toEqual(["WWWW", "WWWW"]);
    expect(partirCama("MI-214")).toEqual(["MI-", "214"]);
    expect(partirCama("AISLADO 3")).toEqual(["AISLADO", "3"]);
    const w = ajustarCama("WWWWWWWW", 30, { maximo: 10, minimo: 6 });
    expect(w.cabe).toBe(true);
    expect(w.renglones).toEqual(["WWWW", "WWWW"]);
    for (const r of w.renglones) expect(anchoTexto(r, w.tamano)).toBeLessThanOrEqual(30);
    // Una cama de antes de 0500 (hasta 20): en la mínima y con «…», sin salirse.
    const vieja = ajustarCama("AISLADO DE TERCER PISO", 30, { maximo: 10, minimo: 6 });
    expect(vieja.cabe).toBe(false);
    for (const r of vieja.renglones) expect(anchoTexto(r, 6)).toBeLessThanOrEqual(30);
  });

  it("8 caracteres anchos caben completos en la columna «Cama» de todos los censos impresos", () => {
    expect(LARGO_MAXIMO_CAMA).toBe(8);
    for (const tamano of ["carta", "a4", "oficio"] as const)
      for (const letra of TAMANOS_LETRA_CENSO)
        for (const [preajuste, claves] of Object.entries(COLUMNAS_PREAJUSTE)) {
          const m = medidasDeLetra(letra);
          const anchoTabla = MEDIDAS_HOJA[tamano].largo - 2 * MARGENES_CENSO.lados;
          const ancho = anchoCamaDelImpreso(claves, m, anchoTabla);
          for (const cama of ANCHAS) {
            const a = ajustarCama(cama, ancho, { maximo: m.letra, minimo: m.letra * 0.75 });
            expect(a.cabe, `${cama} en ${tamano} ${letra} ${preajuste}`).toBe(true);
            expect(a.renglones.join(""), cama).toBe(cama);
          }
        }
  });

  it("y en la celda «Cama» de los formatos (carta, normal y densa)", () => {
    for (const denso of [false, true])
      for (const cama of ANCHAS) {
        const maximo = denso ? 10.5 : 13;
        const a = ajustarCama(cama, anchoCampo(1, denso), {
          maximo,
          minimo: denso ? 5.5 : 6.5,
          alto: maximo * 1.05,
        });
        expect(a.cabe, `${cama} ${denso ? "densa" : "normal"}`).toBe(true);
        expect(a.renglones.join(""), cama).toBe(cama);
        // Dos renglones no hacen crecer la fila (la hoja sigue en una página).
        expect(a.renglones.length * a.tamano * 1.05).toBeLessThanOrEqual(maximo * 1.05 + 1e-6);
      }
  });
});

// ── En el PDF de verdad ────────────────────────────────────────────────────────
interface Palabra {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: string;
}

function palabras(pdf: Buffer): Palabra[] {
  const dir = mkdtempSync(path.join(tmpdir(), "cama-larga-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    const html = execFileSync("pdftotext", ["-bbox", "-f", "1", "-l", "1", archivo, "-"], {
      encoding: "utf8",
    });
    return [
      ...html.matchAll(
        /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
      ),
    ].map((m) => ({
      x0: Number(m[1]),
      y0: Number(m[2]),
      x1: Number(m[3]),
      y1: Number(m[4]),
      t: m[5].replace(/&amp;/g, "&"),
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const seEnciman = (a: Palabra, b: Palabra) =>
  a.x0 < b.x1 - 0.2 && b.x0 < a.x1 - 0.2 && a.y0 < b.y1 - 0.2 && b.y0 < a.y1 - 0.2;

/**
 * Las piezas de `cama` en la hoja: la cama entera o sus dos mitades (`partirCama`), sin «…» ni
 * cortes a media letra, y ninguna encima de otra palabra.
 */
function revisarCama(ps: Palabra[], cama: string, donde: string) {
  const validas = new Set([cama, ...partirCama(cama)]);
  const piezas = ps.filter((p) => /^[WM]{2,}$|^AISL|^ADO3$/.test(p.t) && cama.startsWith(p.t[0]));
  expect(piezas.length, `${cama} en ${donde}`).toBeGreaterThan(0);
  for (const p of piezas) {
    expect(validas.has(p.t), `${donde}: «${p.t}» no es «${cama}» ni su mitad`).toBe(true);
    for (const otra of ps)
      if (otra !== p && !validas.has(otra.t))
        expect(seEnciman(p, otra), `${donde}: «${p.t}» encima de «${otra.t}»`).toBe(false);
  }
  expect(
    piezas.map((p) => p.t).join(""),
    `${donde}: ${cama} completa (${piezas.map((p) => p.t)})`,
  ).toContain(cama.slice(0, 4));
}

function conCamasAnchas(d: DatosCenso): DatosCenso {
  const pacientes = [...d.pacientes];
  const enPiso = pacientes
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.cama && !p.otroServicio && !p.fuera)
    .slice(0, 2);
  pacientes[enPiso[0].i] = { ...enPiso[0].p, cama: "WWWWWWWW" };
  pacientes[enPiso[1].i] = { ...enPiso[1].p, cama: "AISLADO3" };
  return { ...d, pacientes };
}

describe("cama de 8 caracteres en el impreso real", { timeout: 240_000 }, () => {
  it("censo: los tres estilos y el de siempre, en los tres papeles y los tres tamaños de letra", async () => {
    const datos = conCamasAnchas(datosCensoDemo("2026-12-02", new Date("2026-12-02T15:00:00Z")));
    const casos = [
      ...ESTILOS_CENSO.flatMap((estilo) =>
        TAMANOS_LETRA_CENSO.map((letra) => ({ estilo, letra, densidad: undefined })),
      ),
      // El impreso de siempre (sin estilo): su densidad en lugar del tamaño de letra.
      ...(["compacta", "comoda"] as const).map((densidad) => ({
        estilo: undefined,
        letra: undefined,
        densidad,
      })),
    ];
    for (const { estilo, letra, densidad } of casos)
      for (const tamano of ["carta", "a4", "oficio"] as const) {
        const ps = palabras(
          await renderizarPDF(
            <PlantillaCenso datos={datos} opciones={{ estilo, tamano, letra, densidad }} />,
          ),
        );
        const donde = `censo ${estilo ?? "de siempre"} ${tamano} ${letra ?? densidad}`;
        revisarCama(ps, "WWWWWWWW", donde);
        revisarCama(ps, "AISLADO3", donde);
      }
  });

  it("los siete formatos, con datos y en su celda «Cama»", async () => {
    for (const formato of FORMATOS_DE_PISO)
      for (const cama of ["WWWWWWWW", "AISLADO3"]) {
        const h = hojaDemo(formato, { datos: datosDemo({}, { cama }) }) as HojaFormato;
        const ps = palabras(
          await renderizarPDF(
            createElement(DocumentoFormatos, {
              hojas: [h],
              titulo: formato,
              catalogo: CATALOGOS_FABRICA.laboratorio,
            }),
          ),
        );
        revisarCama(ps, cama, `formato ${formato}`);
      }
  });
});
