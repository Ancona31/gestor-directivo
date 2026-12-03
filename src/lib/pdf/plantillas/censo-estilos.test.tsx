import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { COLUMNAS_PREAJUSTE } from "@/lib/dominio/censo/opciones-impreso";
import { MEMBRETE_CENSO_FABRICA } from "../membrete-censo";
import { renderizarPDF } from "../renderizar";
import {
  MARGENES_CENSO,
  medidasDeLetra,
  PlantillaCenso,
  pesosDelImpreso,
  titulosDelImpreso,
} from "./censo";
import {
  COLUMNAS_CENSO,
  COLUMNAS_CENSO_FABRICA,
  type ColumnaCenso,
  type DatosCenso,
  type OpcionesCenso,
} from "./censo-datos";
import {
  anchoParaTitulo,
  anchosUtiles,
  anchoTextoSemi,
  CALENDARIO_EN_LETRAS,
  gris,
  ICONO_CALENDARIO,
  paletaCenso,
  TAMANOS_LETRA_CENSO,
  ESTILOS_CENSO,
  TITULOS_CENSO,
} from "./censo-estilos";
import { datosCensoDemo } from "./demo";
import { logoDePrueba } from "../logoDePrueba";

const ANCHO_TABLA = 792 - 2 * MARGENES_CENSO.lados;
const PREAJUSTES: Record<string, readonly ColumnaCenso[]> = COLUMNAS_PREAJUSTE;
const PREAJUSTE_SET = new Set<readonly ColumnaCenso[]>(Object.values(PREAJUSTES));

describe("encabezados que no chocan (decisión 38 del 2 dic)", () => {
  it("la tabla de anchos de Inter SemiBold es la de la fuente incrustada", () => {
    const fontkit = createRequire(import.meta.url)("fontkit") as {
      openSync: (ruta: string) => {
        unitsPerEm: number;
        layout: (t: string) => { advanceWidth: number };
      };
    };
    const fuente = fontkit.openSync(
      path.join(process.cwd(), "src", "lib", "pdf", "fuentes", "Inter-SemiBold.otf"),
    );
    const titulos = Object.values(TITULOS_CENSO)
      .flat()
      .filter((t) => t !== ICONO_CALENDARIO);
    for (const t of titulos) {
      const real = (fuente.layout(t).advanceWidth * 5.4) / fuente.unitsPerEm;
      // Sin interletraje la tabla da un pelo de más, nunca de menos.
      expect(anchoTextoSemi(t, 5.4)).toBeGreaterThanOrEqual(real - 0.05);
      expect(anchoTextoSemi(t, 5.4) - real).toBeLessThan(1);
    }
  });

  it("Género es «M/F»; Sangre «Gpo/Rh» o «Rh»; Ingreso el calendario si el texto choca", () => {
    const m = medidasDeLetra("compacto");
    const mas = titulosDelImpreso(COLUMNAS_PREAJUSTE.mas, m, ANCHO_TABLA);
    expect(mas.genero.titulo).toBe("M/F");
    expect(["Gpo/Rh", "Rh"]).toContain(mas.tipoSangre.titulo);
    expect(mas.ingreso.titulo).toBe(ICONO_CALENDARIO);
    // Con las de fábrica, «Ingreso» cabe escrito (como siempre).
    expect(titulosDelImpreso(COLUMNAS_PREAJUSTE.fabrica, m, ANCHO_TABLA).ingreso.titulo).toBe(
      "Ingreso",
    );
  });

  it("ningún encabezado se encima: todos los preajustes × los tres tamaños, y combinaciones al azar", () => {
    const revisar = (
      claves: readonly ColumnaCenso[],
      letra: (typeof TAMANOS_LETRA_CENSO)[number],
    ) => {
      const m = medidasDeLetra(letra);
      const titulos = titulosDelImpreso(claves, m, ANCHO_TABLA);
      const utiles = anchosUtiles(
        claves,
        pesosDelImpreso(claves, m, ANCHO_TABLA),
        ANCHO_TABLA,
        m.relleno.horizontal,
        0.35,
      );
      for (const c of claves) {
        const { titulo: t, tamano } = titulos[c];
        const ancho =
          t === ICONO_CALENDARIO ? tamano * CALENDARIO_EN_LETRAS : anchoTextoSemi(t, tamano);
        // En los preajustes, siempre con la letra del encabezado (nada se reduce).
        if (claves !== COLUMNAS_CENSO && claves.length <= 17 && PREAJUSTE_SET.has(claves))
          expect(tamano, `${c} en ${letra} con ${claves.length}`).toBe(m.encabezadoTabla);
        expect(ancho, `${c} «${t}» en ${letra} con ${claves.length} columnas`).toBeLessThanOrEqual(
          anchoParaTitulo(c, utiles[c], m.relleno.horizontal),
        );
      }
    };
    for (const letra of TAMANOS_LETRA_CENSO)
      for (const claves of [...Object.values(PREAJUSTES), COLUMNAS_CENSO]) revisar(claves, letra);
    // 200 combinaciones de columnas (la cama siempre primero), con un generador fijo.
    let semilla = 7;
    const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    const resto = COLUMNAS_CENSO.filter((c) => c !== "cama");
    for (let i = 0; i < 200; i++) {
      const claves: ColumnaCenso[] = ["cama", ...resto.filter(() => azar() < 0.6)];
      revisar(claves, TAMANOS_LETRA_CENSO[i % 3]);
    }
  });
});

describe("estilos: paletas y escala de grises", () => {
  it("en gris no queda ningún color: rellenos al gris de su luminosidad, texto negro", () => {
    expect(gris("#FFFFFF")).toBe("#FFFFFF");
    expect(gris("#000000")).toBe("#000000");
    for (const estilo of ESTILOS_CENSO) {
      const p = paletaCenso(estilo, "#1F4E3D", true);
      const colores = JSON.stringify(p).match(/#[0-9A-Fa-f]{6}/g) ?? [];
      for (const c of colores) expect(c.slice(1, 3), `${estilo} ${c}`).toBe(c.slice(3, 5));
      expect(p.texto).toBe("#000000");
      expect(p.secundario).toBe("#000000");
    }
  });
});

// ── Pacientes por hoja: la rejilla no cambia (decisión 33) ─────────────────────

/** 72 pacientes de demostración (los 24 de la demo, tres veces, camas 301–372). */
function datos72(conFiltro: boolean): DatosCenso {
  const d = datosCensoDemo("2026-12-02", new Date("2026-12-02T15:00:00Z"));
  const pacientes = [0, 1, 2].flatMap((c) =>
    d.pacientes.map((p, i) => ({
      ...p,
      id: `${c}-${p.id}`,
      nombre: `Paciente Prueba ${String(c * 24 + i + 1).padStart(2, "0")}`,
      cama: p.cama ? String(301 + c * 24 + i) : null,
    })),
  );
  return {
    ...d,
    pacientes,
    membrete: {
      ...MEMBRETE_CENSO_FABRICA,
      colorBanda: "#1F4E3D",
      unidad: "Hospital General de Demostración",
      servicio: "Traumatología y Ortopedia",
    },
    leyenda: "DATOS DE PRUEBA",
    filtro: conFiltro
      ? "Viendo 72 de 80 pacientes · filtros: con pendientes; Médico: Prueba Uno"
      : null,
  };
}

/**
 * Filas de pacientes por hoja: una palabra de cama (3 dígitos, URG, REC, Sin, Espera, Fuera) junto al margen
 * izquierdo, antes de la tabla de cirugías. Con pdftotext -bbox (poppler-utils, como en CI).
 */
function porHoja(pdf: Buffer): number[] {
  const dir = mkdtempSync(path.join(tmpdir(), "censo-hojas-"));
  try {
    const archivo = path.join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    const html = execFileSync("pdftotext", ["-bbox", archivo, "-"], { encoding: "utf8" });
    return html
      .split("<page ")
      .slice(1)
      .map((pag) => {
        const corte =
          /&gt;Cirugías<\/word>|>Cirugías<\/word>\s*<word[^>]*>realizadas</.exec(pag)?.index ?? -1;
        let n = 0;
        for (const m of pag.matchAll(/<word xMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g)) {
          if (corte >= 0 && (m.index ?? 0) > corte) break;
          if (Number(m[1]) < 70 && /^(\d{3}|URG|REC|Sin|Espera|Fuera)$/.test(m[2])) n++;
        }
        return n;
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * La identidad de la unidad (0390) en su caso más cargado: tres renglones de institución,
 * delegación, unidad larga y los dos logos. Entra en la cabecera sin hacerla crecer.
 */
function conIdentidad(d: DatosCenso): DatosCenso {
  return {
    ...d,
    membrete: {
      ...d.membrete,
      titulos: [
        "Institución de prueba con un nombre largo",
        "Órgano de operación de prueba",
        "Tercer renglón",
      ],
      organo: "Delegación de prueba",
      unidad: "Hospital General Regional de Prueba con un nombre largo de verdad",
      imagenIzquierda: { src: logoDePrueba("#1F4E3D", 128) },
      imagenDerecha: { src: logoDePrueba("#7A2E2E", 128) },
    },
  };
}

/**
 * Prioritarios del jefe (0380) junto con la identidad (integración h1 + h2): uno de cada ocho
 * pacientes con pendientes lleva su primer pendiente como prioritario (se queda en su lugar,
 * marcado; la marca «PRIORITARIO» va superpuesta, i1). Como en la demo: tres de 24.
 */
function conPrioritarios(d: DatosCenso, cada = 8): DatosCenso {
  let n = 0;
  return {
    ...d,
    pacientes: d.pacientes.map((p) => {
      if (!p.pendientes.length || n++ % cada !== 0) return p;
      return { ...p, prioritarios: [p.pendientes[0]] };
    }),
  };
}

const acumulado = (xs: number[]) => xs.reduce<number[]>((a, x) => [...a, (a.at(-1) ?? 0) + x], []);

describe("los tres estilos en «Compacto» no pierden pacientes por hoja", () => {
  // El impreso de antes (lo que sacaba el botón: tinta «ahorro», compacta) con los mismos datos.
  const ANTES: OpcionesCenso = { tamano: "carta", densidad: "compacta", tinta: "ahorro" };
  /**
   * Pacientes por hoja que daba el impreso ANTES de g1 (código de e647fcc, sin los encabezados
   * abreviados) con estos mismos 72 pacientes, sin y con leyenda de filtro. Medido una vez con
   * pdftotext -bbox; el impreso de antes ya no existe tal cual para medirlo en vivo.
   */
  const MEDIDO_EN_E647FCC: Record<string, [number[], number[]]> = {
    "de fábrica": [
      [22, 30, 20],
      [22, 30, 20],
    ],
    menos: [
      [28, 32, 12],
      [27, 33, 12],
    ],
    más: [
      [20, 27, 25],
      [20, 27, 25],
    ],
  };
  for (const [nombre, columnas] of [
    ["de fábrica", undefined],
    ["menos", COLUMNAS_PREAJUSTE.menos],
    ["más", COLUMNAS_PREAJUSTE.mas],
  ] as const)
    it(`${nombre}: después de cada hoja salen al menos tantos pacientes como antes (con y sin filtro)`, async () => {
      for (const filtro of [false, true]) {
        const datos = datos72(filtro);
        const vivo = porHoja(
          await renderizarPDF(<PlantillaCenso datos={datos} opciones={{ ...ANTES, columnas }} />),
        );
        expect(vivo.reduce((a, b) => a + b, 0)).toBe(72);
        // Se compara con lo más exigente de los dos: el de antes medido y el de antes en vivo.
        const medido = MEDIDO_EN_E647FCC[nombre][filtro ? 1 : 0];
        const antes = acumulado(medido).map((m, i) =>
          Math.max(m, acumulado(vivo)[Math.min(i, vivo.length - 1)]),
        );
        for (const estilo of ESTILOS_CENSO)
          for (const grises of [false, true]) {
            // Con la identidad de la unidad y sus dos logos (0390): la cabecera no crece.
            const ahora = porHoja(
              await renderizarPDF(
                <PlantillaCenso
                  datos={conIdentidad(datos)}
                  opciones={{ estilo, grises, letra: "compacto", columnas }}
                />,
              ),
            );
            expect(ahora.reduce((a, b) => a + b, 0)).toBe(72);
            expect(
              ahora.length,
              `${estilo} ${grises ? "gris" : "color"}: hojas`,
            ).toBeLessThanOrEqual(Math.max(medido.length, vivo.length));
            const a = antes;
            acumulado(ahora).forEach((n, i) =>
              expect(
                n,
                `${estilo} ${grises ? "gris" : "color"} filtro=${filtro}, hoja ${i + 1}`,
              ).toBeGreaterThanOrEqual(a[Math.min(i, a.length - 1)]),
            );
          }
      }
    }, 240_000);

  it("la identidad de la unidad con sus logos no cambia cuántos pacientes salen en cada hoja", async () => {
    for (const filtro of [false, true]) {
      const datos = datos72(filtro);
      for (const estilo of ESTILOS_CENSO) {
        const sin = porHoja(
          await renderizarPDF(<PlantillaCenso datos={datos} opciones={{ estilo }} />),
        );
        const con = porHoja(
          await renderizarPDF(<PlantillaCenso datos={conIdentidad(datos)} opciones={{ estilo }} />),
        );
        expect(con, `${estilo} filtro=${filtro}`).toEqual(sin);
      }
    }
  }, 120_000);

  it("identidad con logos y prioritarios del jefe juntos: los mismos pacientes por hoja", async () => {
    // La identidad no mueve ni un paciente aunque haya prioritarios, en los tres preajustes y los
    // tres estilos; y, en los tres preajustes (también «Más», la celda de pendientes más angosta),
    // los prioritarios tampoco: la marca no agrega alto de fila (i1; antes, con «Más», un
    // «PRIORITARIO: …» podía bajar un renglón y mandar un paciente a la hoja siguiente).
    for (const filtro of [false, true]) {
      const datos = datos72(filtro);
      expect(conPrioritarios(datos).pacientes.filter((p) => p.prioritarios?.length).length).toBe(9);
      for (const [nombre, columnas] of [
        ["de fábrica", undefined],
        ["menos", COLUMNAS_PREAJUSTE.menos],
        ["más", COLUMNAS_PREAJUSTE.mas],
      ] as const)
        for (const estilo of ESTILOS_CENSO) {
          const grises = nombre === "de fábrica" && estilo === "barra";
          const opciones = { estilo, grises, columnas };
          const soloPrioritarios = porHoja(
            await renderizarPDF(
              <PlantillaCenso datos={conPrioritarios(datos)} opciones={opciones} />,
            ),
          );
          const juntos = porHoja(
            await renderizarPDF(
              <PlantillaCenso datos={conIdentidad(conPrioritarios(datos))} opciones={opciones} />,
            ),
          );
          const donde = `${nombre} ${estilo} filtro=${filtro}`;
          expect(
            juntos.reduce((x, y) => x + y, 0),
            donde,
          ).toBe(72);
          expect(juntos, donde).toEqual(soloPrioritarios);
          expect(soloPrioritarios, donde).toEqual(
            porHoja(await renderizarPDF(<PlantillaCenso datos={datos} opciones={opciones} />)),
          );
        }
    }
  }, 300_000);

  it("un prioritario nunca agrega alto de fila: «Más», todos con prioritario, mismos pacientes por hoja", async () => {
    // El caso del reporte de la integración: con «Más» la celda de pendientes es angosta. Aquí
    // TODOS los pacientes con pendientes llevan uno prioritario (el más largo posible: el primero
    // de su celda) y salen exactamente los mismos pacientes en cada hoja que sin ninguno.
    for (const filtro of [false, true]) {
      const datos = datos72(filtro);
      for (const estilo of ESTILOS_CENSO) {
        const opciones = { estilo, columnas: COLUMNAS_PREAJUSTE.mas };
        const sin = porHoja(
          await renderizarPDF(<PlantillaCenso datos={datos} opciones={opciones} />),
        );
        const con = porHoja(
          await renderizarPDF(
            <PlantillaCenso datos={conPrioritarios(datos, 1)} opciones={opciones} />,
          ),
        );
        expect(con, `${estilo} filtro=${filtro}`).toEqual(sin);
      }
    }
  }, 180_000);

  it("con letra más grande salen más hojas, nunca menos pacientes", async () => {
    const datos = datos72(false);
    const hojas = [];
    for (const letra of TAMANOS_LETRA_CENSO) {
      const h = porHoja(
        await renderizarPDF(<PlantillaCenso datos={datos} opciones={{ estilo: "barra", letra }} />),
      );
      expect(h.reduce((a, b) => a + b, 0)).toBe(72);
      hojas.push(h.length);
    }
    expect(hojas[0]).toBeLessThan(hojas[1]);
    expect(hojas[1]).toBeLessThan(hojas[2]);
  }, 120_000);
});

describe("cirugías realizadas (decisión 39)", () => {
  it("siempre se escribe la cirugía que se realizó, aunque sea la planeada; nunca «la planeada»", async () => {
    const datos = datos72(false);
    const cirugias = datos.cirugiasDiaPrevio.map((c, i) => ({
      ...c,
      planeada: `Cirugía planeada de prueba ${i + 1}`,
      fueLaPlaneada: i % 2 === 0,
      realizada: i % 2 === 0 ? null : `Cirugía distinta de prueba ${i + 1}`,
    }));
    for (const estilo of [undefined, "barra"] as const) {
      const pdf = await renderizarPDF(
        <PlantillaCenso
          datos={{ ...datos, pacientes: [], cirugiasDiaPrevio: cirugias }}
          opciones={{ estilo }}
        />,
      );
      const dir = mkdtempSync(path.join(tmpdir(), "censo-cx-"));
      try {
        writeFileSync(path.join(dir, "c.pdf"), pdf);
        const texto = execFileSync("pdftotext", [path.join(dir, "c.pdf"), "-"], {
          encoding: "utf8",
        }).replace(/\s+/g, " ");
        expect(texto).not.toMatch(/la planeada/i);
        // La planeada sale dos veces (planeada y realizada) cuando fue la misma.
        expect(texto.split("Cirugía planeada de prueba 1").length - 1).toBe(2);
        expect(texto).toContain("Cirugía distinta de prueba 2");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }, 60_000);
});

it("las columnas de fábrica siguen siendo las 14 de siempre", () => {
  expect(COLUMNAS_CENSO_FABRICA).toHaveLength(14);
});
