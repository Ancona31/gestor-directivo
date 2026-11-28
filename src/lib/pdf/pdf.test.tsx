import { describe, expect, it } from "vitest";
import { trazoCode128 } from "./CodigoBarras";
import { trazoQR } from "./CodigoQR";
import { MEMBRETE_DE_FABRICA, aclarar, colorSeguro, textoSobre } from "./membrete";
import { FILAS_MUESTRA, PlantillaMuestra, filasDeMuestra } from "./plantillas/muestra";
import { renderizarPDF } from "./renderizar";
import { validarNss } from "@/lib/dominio/nss";

const paginas = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0;

describe("membrete", () => {
  it("el de fábrica es neutro: sin logo ni institución", () => {
    expect(MEMBRETE_DE_FABRICA.logo).toBeNull();
    expect(JSON.stringify(MEMBRETE_DE_FABRICA)).not.toMatch(/imss|seguro social/i);
  });

  it("colores: valida, contrasta y aclara", () => {
    expect(colorSeguro("rojo")).toBe(MEMBRETE_DE_FABRICA.color);
    expect(textoSobre("#000000")).toBe("#FFFFFF");
    expect(textoSobre("#FFFF00")).toBe("#000000");
    expect(aclarar("#000000", 1)).toBe("#ffffff");
    expect(aclarar("#204060", 0)).toBe("#204060");
  });
});

describe("códigos", () => {
  it("QR: matriz cuadrada de versión válida", () => {
    const { lado, d } = trazoQR("https://gestor.invalid/x");
    expect((lado - 17) % 4).toBe(0);
    expect(d.startsWith("M0 0h7")).toBe(true); // patrón de posición arriba a la izquierda
  });

  it("Code 128: símbolos de 11 módulos más el paro de 13", () => {
    // Juego B sin pares de dígitos: inicio + 7 datos + control + paro
    expect(trazoCode128("ABC-XYZ").modulos).toBe(11 * (7 + 2) + 13);
    // Con dígitos, bwip-js cambia al juego C y compacta: siempre múltiplo de 11 + 13
    expect((trazoCode128("DEMO-0001").modulos - 13) % 11).toBe(0);
    expect(() => trazoCode128("ñ")).toThrow();
  });
});

describe("plantilla de muestra", () => {
  it("las filas son ficticias y con NSS de formato válido", () => {
    const filas = filasDeMuestra();
    expect(filas).toHaveLength(FILAS_MUESTRA);
    for (const f of filas) {
      expect(f.nombre).toMatch(/^Paciente Ficticio /);
      expect(validarNss(f.nss).valido).toBe(true);
    }
  });

  it("renderiza un PDF de varias páginas", async () => {
    const pdf = await renderizarPDF(<PlantillaMuestra generadoEn={new Date("2026-11-28T16:30:00Z")} />);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(paginas(pdf)).toBeGreaterThan(1);
  }, 30_000);
});
