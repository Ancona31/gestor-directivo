/**
 * j1 · El censo impreso salía corrido y cortado a la izquierda: el diálogo del navegador estaba en
 * A4 con carta en la bandeja (el navegador no toma el tamaño del PDF). Aquí: el PDF sale en el
 * papel elegido, con su caja exacta y sin giro; el contenido centrado con el margen mínimo seguro
 * (14 pt) en los cuatro lados; y la cabecera dice completos institución, unidad y guardia, con el
 * sello «DATOS DE PRUEBA» en su lugar. También la cabecera de los siete formatos.
 * Con poppler (pdftoppm, pdftotext), como el resto de las pruebas del impreso.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { COLUMNAS_PREAJUSTE } from "@/lib/dominio/censo/opciones-impreso";
import { CATALOGOS_FABRICA, FORMATOS_DE_PISO, type Formato } from "@/lib/dominio/formatos";
import { LIMITES_IDENTIDAD } from "@/lib/dominio/identidad";
import { ajustarTexto, guardiaQueCabe } from "../ajustar-texto";
import { logoDePrueba } from "../logoDePrueba";
import { renderizarPDF } from "../renderizar";
import { MARGENES_CENSO, PlantillaCenso } from "./censo";
import type { DatosCenso } from "./censo-datos";
import { anchoTextoSemi, ESTILOS_CENSO } from "./censo-estilos";
import { datosCensoDemo } from "./demo";
import { hojaDemo } from "./formatos/demo";
import { DocumentoFormatos, type HojaFormato } from "./formatos/hojas";

function enCarpeta<T>(pdf: Buffer, hacer: (archivo: string, dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), "censo-papel-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    return hacer(archivo, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Cajas de cada hoja según pdfinfo: MediaBox, CropBox y giro. */
function cajas(pdf: Buffer) {
  return enCarpeta(pdf, (archivo) => {
    const t = execFileSync("pdfinfo", ["-box", "-f", "1", "-l", "99", archivo], {
      encoding: "utf8",
    });
    const num = (re: RegExp) => [...t.matchAll(re)].map((m) => m.slice(1).map(Number));
    return {
      media: num(/MediaBox:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/g),
      recorte: num(/CropBox:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/g),
      giro: num(/rot:\s+(\d+)/g).map(([g]) => g),
    };
  });
}

/** Distancia (pt) de la tinta a cada borde de la primera hoja, rasterizada a 144 ppp en gris. */
function margenesDeTinta(pdf: Buffer) {
  return enCarpeta(pdf, (archivo, dir) => {
    execFileSync("pdftoppm", [
      "-r",
      "144",
      "-f",
      "1",
      "-l",
      "1",
      "-gray",
      archivo,
      path.join(dir, "p"),
    ]);
    const d = readFileSync(
      path.join(
        dir,
        readdirSync(dir).find((f) => f.endsWith(".pgm"))!,
      ),
    );
    const cab = d.subarray(0, 40).toString("latin1").split(/\s+/);
    const w = Number(cab[1]);
    const h = Number(cab[2]);
    const px = d.subarray(d.length - w * h);
    let izq = w,
      der = -1,
      arr = h,
      aba = -1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (px[y * w + x] < 200) {
          if (x < izq) izq = x;
          if (x > der) der = x;
          if (y < arr) arr = y;
          if (y > aba) aba = y;
        }
    const k = 72 / 144;
    return { izq: izq * k, der: (w - 1 - der) * k, arriba: arr * k, abajo: (h - 1 - aba) * k };
  });
}

interface Palabra {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: string;
}
function palabras(pdf: Buffer): Palabra[] {
  return enCarpeta(pdf, (archivo) => {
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
  });
}
const seEnciman = (a: Palabra, b: Palabra) =>
  a.x0 < b.x1 - 0.2 && b.x0 < a.x1 - 0.2 && a.y0 < b.y1 - 0.2 && b.y0 < a.y1 - 0.2;

const DEMO = () => datosCensoDemo("2026-12-02", new Date("2026-12-02T15:00:00Z"));

/** La cabecera de la foto de Ángel: unidad larga, sello de prueba y la guardia con cinco nombres. */
function comoEnLaFoto(d: DatosCenso = DEMO()): DatosCenso {
  return {
    ...d,
    leyenda: "DATOS DE PRUEBA",
    guardia:
      "Guardia B · Ana Prueba (R4), Beto Prueba (R3), Carla Prueba (R2), Dulce Prueba (R1), Alonso Prueba (R1)",
    membrete: {
      ...d.membrete,
      titulos: ["Institución de prueba"],
      organo: "Delegación de prueba",
      unidad: "Hospital General Regional No. 1 Cd. Obregón",
      imagenIzquierda: { src: logoDePrueba("#1F4E3D", 64) },
    },
  };
}

/** Lo más largo que admite «Identidad de la unidad»: 3 × 90 de institución, 120 de unidad, 2 logos. */
const INSTITUCIONES = [
  "Institución de prueba con un nombre largo que llena el renglón completo de la identidad abc",
  "Órgano de operación de prueba con un nombre que también llega al límite de noventa letras ab",
  "Tercer renglón de la institución de prueba con un texto que llega al tope de noventa letras",
].map((t) => t.slice(0, LIMITES_IDENTIDAD.institucion));
const UNIDAD_LARGA =
  "Hospital General Regional de Prueba con un nombre larguísimo de verdad para llegar justo al límite de ciento veinte"
    .padEnd(LIMITES_IDENTIDAD.unidad, " x")
    .slice(0, LIMITES_IDENTIDAD.unidad);
function conIdentidadLarga(d: DatosCenso): DatosCenso {
  return {
    ...comoEnLaFoto(d),
    membrete: {
      ...comoEnLaFoto(d).membrete,
      titulos: INSTITUCIONES,
      organo: "Delegación de prueba con nombre largo",
      unidad: UNIDAD_LARGA,
      imagenDerecha: { src: logoDePrueba("#7A2E2E", 64) },
    },
  };
}

/** Todas las palabras de `texto`, en orden, entre las de la cabecera (y < 60 pt). */
function estaCompleto(ps: Palabra[], texto: string) {
  const cabecera = ps
    .filter((p) => p.y0 < 60)
    .map((p) => p.t)
    .join(" ");
  return cabecera.includes(texto.replace(/\s+/g, " ").trim());
}

describe("papel del censo impreso (j1)", { timeout: 120_000 }, () => {
  it("cada papel con su caja exacta, horizontal de verdad (sin giro) y sin recorte distinto", async () => {
    const esperado = { carta: [792, 612], a4: [841.89, 595.28], oficio: [1008, 612] } as const;
    for (const tamano of ["carta", "a4", "oficio"] as const) {
      const c = cajas(
        await renderizarPDF(
          <PlantillaCenso datos={DEMO()} opciones={{ estilo: "barra", tamano }} />,
        ),
      );
      expect(c.media.length).toBeGreaterThan(0);
      for (const [i, [x0, y0, x1, y1]] of c.media.entries()) {
        expect([x0, y0]).toEqual([0, 0]);
        expect(x1).toBeCloseTo(esperado[tamano][0], 0);
        expect(y1).toBeCloseTo(esperado[tamano][1], 0);
        expect(c.recorte[i]).toEqual(c.media[i]);
        expect(c.giro[i]).toBe(0);
      }
    }
  });

  it("márgenes mínimos seguros y simétricos: 14 pt en los cuatro lados, contenido centrado ±1 pt", async () => {
    expect(MARGENES_CENSO.lados).toBeGreaterThanOrEqual(12); // ≥ 4.2 mm: láser de oficina
    for (const estilo of ESTILOS_CENSO)
      for (const tamano of ["carta", "a4", "oficio"] as const)
        for (const letra of ["compacto", "grande"] as const) {
          const m = margenesDeTinta(
            await renderizarPDF(
              <PlantillaCenso datos={comoEnLaFoto()} opciones={{ estilo, tamano, letra }} />,
            ),
          );
          const donde = `${estilo} ${tamano} ${letra}: ${JSON.stringify(m)}`;
          for (const lado of [m.izq, m.der, m.arriba, m.abajo]) {
            expect(lado, donde).toBeGreaterThanOrEqual(MARGENES_CENSO.lados - 0.5);
            expect(lado, donde).toBeLessThanOrEqual(MARGENES_CENSO.lados + 1);
          }
          expect(Math.abs(m.izq - m.der), donde).toBeLessThanOrEqual(1);
        }
  });

  it("la unidad sale completa y el sello no se le encima (foto de Ángel y lo más largo permitido)", async () => {
    for (const [nombre, datos, unidad] of [
      ["foto", comoEnLaFoto(), "Hospital General Regional No. 1 Cd. Obregón"],
      ["larga", conIdentidadLarga(DEMO()), UNIDAD_LARGA],
    ] as const)
      for (const letra of ["compacto", "normal", "grande"] as const) {
        const ps = palabras(
          await renderizarPDF(
            <PlantillaCenso datos={datos} opciones={{ estilo: "banda", letra }} />,
          ),
        );
        const donde = `${nombre} ${letra}`;
        expect(estaCompleto(ps, unidad), `${donde}: unidad completa`).toBe(true);
        if (nombre === "larga")
          for (const t of INSTITUCIONES)
            expect(estaCompleto(ps, t.toUpperCase()), `${donde}: «${t}»`).toBe(true);
        const i = ps.findIndex((p) => p.y0 < 60 && p.t === "DATOS");
        const sello = ps.slice(i, i + 3);
        expect(sello.map((p) => p.t).join(" "), donde).toBe("DATOS DE PRUEBA");
        const otras = ps.filter((p) => p.y0 < 60 && !sello.includes(p));
        for (const s of sello)
          for (const o of otras)
            expect(seEnciman(s, o), `${donde}: «${s.t}» encima de «${o.t}»`).toBe(false);
      }
  });

  it("«Guardia de hoy» termina en «y N más», nunca a media lista", async () => {
    const ps = palabras(
      await renderizarPDF(<PlantillaCenso datos={comoEnLaFoto()} opciones={{ estilo: "barra" }} />),
    );
    const cab = ps
      .filter((p) => p.y0 < 60)
      .map((p) => p.t)
      .join(" ");
    expect(cab).toMatch(/Guardia B · Ana Prueba \(R4\)(, [A-Za-z]+ Prueba \(R\d\))* y \d más/);
    expect(cab).not.toMatch(/\(R\d\), [A-Za-z]+ (?!Prueba)/);
  });
});

describe("ajustes de texto (j1)", () => {
  it("guardia: completa si cabe; si no, quita nombres del final y dice cuántos faltan", () => {
    const g = "Guardia A · Ana Uno (R4), Beto Dos (R3), Caro Tres (R1) · falta: Dani Cuatro";
    expect(guardiaQueCabe(g, 1000, 5.3)).toBe(g);
    const corta = guardiaQueCabe(
      g,
      anchoTextoSemi("Guardia A · Ana Uno (R4), Beto Dos (R3) y 1 más · falta: Dani Cuatro", 5.3),
      5.3,
    );
    // Antes de quitar un nombre, la lista de faltantes se vuelve cuenta.
    expect(corta).toBe("Guardia A · Ana Uno (R4), Beto Dos (R3), Caro Tres (R1) · falta: 1");
    const sinFalta = "Guardia A · Ana Uno (R4), Beto Dos (R3), Caro Tres (R1)";
    expect(
      guardiaQueCabe(
        sinFalta,
        anchoTextoSemi("Guardia A · Ana Uno (R4), Beto Dos (R3) y 1 más", 5.3),
        5.3,
      ),
    ).toBe("Guardia A · Ana Uno (R4), Beto Dos (R3) y 1 más");
    expect(guardiaQueCabe(g, 60, 5.3, 2)).toMatch(/ y \d más · falta: (1|Dani Cuatro)$/);
    expect(guardiaQueCabe(g, 20, 5.3, 2)).toBe("Guardia A · 3 residentes · falta: 1");
  });

  it("ajustarTexto: la letra más grande que cabe en los renglones; nunca se sale de la caja", () => {
    const a = ajustarTexto("Hospital General Regional No. 1 Cd. Obregón", 208, {
      maximo: 8.2,
      minimo: 4.6,
      maxRenglones: 2,
    });
    expect(a).toMatchObject({ tamano: 8.2, cabe: true });
    expect(a.renglones).toHaveLength(1);
    const b = ajustarTexto(UNIDAD_LARGA, 208, { maximo: 8.2, minimo: 4.6, maxRenglones: 2 });
    expect(b.cabe).toBe(true);
    expect(b.renglones.length).toBeLessThanOrEqual(2);
    expect(b.renglones.join(" ")).toBe(UNIDAD_LARGA.replace(/\s+/g, " ").trim());
    for (const r of b.renglones) expect(anchoTextoSemi(r, b.tamano)).toBeLessThanOrEqual(208);
  });
});

/** Una identidad real de largo (ficticia): institución, órgano regional y la unidad de la foto. */
const INSTITUCIONES_REALES = [
  "Institución de Seguridad Social de Prueba",
  "Órgano de Operación Administrativa Desconcentrada Regional de Prueba",
];

async function formatoPDF(formato: Formato, instituciones: string[], unidad: string) {
  const h = hojaDemo(formato);
  const hoja = { ...h, identidad: { ...h.identidad, instituciones, unidad } } as HojaFormato;
  const pdf = await renderizarPDF(
    createElement(DocumentoFormatos, {
      hojas: [hoja],
      titulo: formato,
      catalogo: CATALOGOS_FABRICA.laboratorio,
    }),
  );
  const ps = palabras(pdf);
  const arriba = ps
    .filter((p) => p.y0 < 110)
    .map((p) => p.t)
    .join(" ");
  return {
    hojas: pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0,
    completo: (texto: string) => arriba.includes(texto.replace(/\s+/g, " ").trim()),
    arriba,
  };
}

describe("cabecera de los siete formatos (j1)", { timeout: 180_000 }, () => {
  it("institución y unidad completas con lo más largo permitido; una hoja con una identidad real", async () => {
    for (const formato of FORMATOS_DE_PISO) {
      const largo = await formatoPDF(formato, INSTITUCIONES, UNIDAD_LARGA);
      expect(largo.completo(UNIDAD_LARGA), `${formato}: unidad en «${largo.arriba}»`).toBe(true);
      expect(
        largo.completo(INSTITUCIONES.join(" · ").toUpperCase()),
        `${formato}: institución en «${largo.arriba}»`,
      ).toBe(true);
      // Hemoderivados (tres tantos de media cabecera) ya pasaba a dos hojas con lo más largo
      // antes de j1; las demás caben en una aun así.
      if (formato !== "transfusion") expect(largo.hojas, formato).toBe(1);
      const real = await formatoPDF(
        formato,
        INSTITUCIONES_REALES,
        "Hospital General Regional No. 1 Cd. Obregón",
      );
      expect(real.hojas, `${formato} con identidad real`).toBe(1);
      expect(real.completo("Hospital General Regional No. 1 Cd. Obregón"), formato).toBe(true);
    }
  });
});

// ── Filas «como en pantalla»: nunca menos pacientes por hoja (3 dic, punto 3) ────────────────

/**
 * Pacientes por hoja: una palabra de cama (3 dígitos, URG, REC, Sin, Espera, Fuera; k1 0410) junto
 * al margen izquierdo, antes de las cirugías.
 */
function porHoja(pdf: Buffer): number[] {
  return enCarpeta(pdf, (archivo) =>
    execFileSync("pdftotext", ["-bbox", archivo, "-"], { encoding: "utf8" })
      .split("<page ")
      .slice(1)
      .map((pag) => {
        const corte = />Cirugías<\/word>\s*<word[^>]*>realizadas</.exec(pag)?.index ?? -1;
        let n = 0;
        for (const m of pag.matchAll(/<word xMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g)) {
          if (corte >= 0 && (m.index ?? 0) > corte) break;
          if (Number(m[1]) < 70 && /^(\d{3}|URG|REC|Sin|Espera|Fuera)$/.test(m[2])) n++;
        }
        return n;
      }),
  );
}

/**
 * Los nombres en el orden del PDF, cada uno la primera vez que sale (la tabla de cirugías del día
 * previo, al final, repite algunos).
 */
function nombres(pdf: Buffer): string[] {
  return enCarpeta(pdf, (archivo) => [
    ...new Set(
      execFileSync("pdftotext", [archivo, "-"], { encoding: "utf8" }).match(
        /Paciente Prueba \d{2}\b/g,
      ) ?? [],
    ),
  ]);
}

describe("filas «como en pantalla» (3 dic, punto 3)", { timeout: 300_000 }, () => {
  it("en el mismo orden, sin los renglones de grupo nunca salen menos pacientes por hoja", async () => {
    const d = DEMO();
    const datos: DatosCenso = {
      ...d,
      pacientes: [0, 1, 2].flatMap((c) =>
        d.pacientes.map((p, i) => ({
          ...p,
          id: `${c}-${p.id}`,
          nombre: `Paciente Prueba ${String(c * 24 + i + 1).padStart(2, "0")}`,
          cama: p.cama ? String(301 + c * 24 + i) : null,
        })),
      ),
    };
    const acumulado = (xs: number[]) =>
      xs.reduce<number[]>((a, x) => [...a, (a.at(-1) ?? 0) + x], []);
    for (const columnas of [undefined, COLUMNAS_PREAJUSTE.menos, COLUMNAS_PREAJUSTE.mas])
      for (const estilo of ESTILOS_CENSO) {
        const opciones = { estilo, letra: "compacto" as const, columnas };
        const grupos = await renderizarPDF(<PlantillaCenso datos={datos} opciones={opciones} />);
        // Las mismas filas en el orden en que las dejaron los grupos: solo cambian los títulos.
        const orden = nombres(grupos);
        expect(orden).toHaveLength(72);
        const enOrden = {
          ...datos,
          pacientes: orden.map((n) => datos.pacientes.find((p) => p.nombre === n)!),
        };
        const pantalla = await renderizarPDF(
          <PlantillaCenso
            datos={enOrden}
            opciones={{ ...opciones, comoEnPantalla: "Como en pantalla" }}
          />,
        );
        expect(nombres(pantalla)).toEqual(orden);
        const g = acumulado(porHoja(grupos));
        const p = acumulado(porHoja(pantalla));
        expect(p.at(-1), estilo).toBe(72);
        p.forEach((n, i) =>
          expect(
            n,
            `${estilo} ${columnas?.length ?? 14} columnas, hoja ${i + 1}`,
          ).toBeGreaterThanOrEqual(g[Math.min(i, g.length - 1)]),
        );
      }
  });
});
