import { describe, expect, it } from "vitest";
import {
  diasRestantesLab,
  labsRequeridos,
  textoLabsVencidos,
  textoVigencia,
  vigenciaDeLabs,
  vigenciaDeToma,
  vigenciaEnAtencion,
  type VigenciaLabs,
} from "./vigencia";

// Mismos casos que supabase/tests/155_vigencia_laboratorios.sql §1.
describe("diasRestantesLab (app.lab_dias_restantes)", () => {
  it("día 30 vence hoy (vigente); día 31 vencido", () => {
    expect(diasRestantesLab("2026-10-31T23:30:00-06:00", 30, "2026-11-30T23:59:00-06:00")).toBe(0);
    expect(diasRestantesLab("2026-10-31T23:30:00-06:00", 30, "2026-12-01T00:00:30-06:00")).toBe(-1);
    expect(diasRestantesLab("2026-10-31T23:30:00-06:00", 30, "2026-11-01T00:10:00-06:00")).toBe(29);
  });
  it("cuenta el día de Mérida, no el de UTC (cambio de mes)", () => {
    // 1 nov 03:00 UTC = 31 oct 21:00 en Mérida.
    expect(diasRestantesLab("2026-11-01T03:00:00Z", 30, "2026-12-01T05:59:00Z")).toBe(0);
    expect(diasRestantesLab("2026-11-01T03:00:00Z", 30, "2026-12-01T06:01:00Z")).toBe(-1);
    expect(diasRestantesLab("2026-11-01T00:10:00-06:00", 30, "2026-12-01T23:59:00-06:00")).toBe(0);
    expect(diasRestantesLab("2026-11-01T00:10:00-06:00", 30, "2026-12-02T00:01:00-06:00")).toBe(-1);
  });
  it("fin de año y febrero", () => {
    expect(diasRestantesLab("2026-12-15T10:00:00-06:00", 30, "2027-01-14T23:00:00-06:00")).toBe(0);
    expect(diasRestantesLab("2027-01-30T10:00:00-06:00", 30, "2027-03-01T08:00:00-06:00")).toBe(0);
    expect(diasRestantesLab("2027-01-30T10:00:00-06:00", 30, "2027-03-02T08:00:00-06:00")).toBe(-1);
  });
  it("plazo inválido: nunca menos de 1 día; vacío usa el de fábrica", () => {
    expect(diasRestantesLab("2026-11-01T10:00:00-06:00", 0, "2026-11-02T10:00:00-06:00")).toBe(0);
    expect(diasRestantesLab("2026-11-01T10:00:00-06:00", null, "2026-12-01T10:00:00-06:00")).toBe(
      0,
    );
    expect(
      diasRestantesLab("2026-11-01T10:00:00-06:00", Number.NaN, "2026-12-01T10:00:00-06:00"),
    ).toBe(0);
  });
});

describe("requeridos, vencidos y texto", () => {
  it("Hb, TP y plaquetas siempre; glucosa del diabético; TSH del tiroideo", () => {
    expect(labsRequeridos([])).toEqual(["hb", "tp", "plaquetas"]);
    expect(labsRequeridos(["tiroides", "diabetes"])).toEqual([
      "hb",
      "tp",
      "plaquetas",
      "glucosa",
      "tsh",
    ]);
  });
  it("vigenciaDeLabs: solo los requeridos con valor; el más próximo manda", () => {
    const ahora = "2026-12-01T09:00:00-06:00";
    const r = vigenciaDeLabs(
      {
        hb: { tomado_en: "2026-11-30T08:00:00-06:00" },
        tp: { tomado_en: "2026-10-31T08:00:00-06:00" },
        plaquetas: null,
        glucosa: { tomado_en: "2026-09-01T08:00:00-06:00" },
      },
      [],
      30,
      ahora,
    );
    expect(r).toEqual({ restantes: -1, vencidos: ["tp"] });
    expect(vigenciaDeLabs({}, [], 30, ahora)).toEqual({ restantes: null, vencidos: [] });
  });
  it("el motivo es el mismo de la base", () => {
    expect(textoLabsVencidos(["hb", "tp", "plaquetas"], 30)).toBe(
      "Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)",
    );
  });
  it("texto sobrio y atención solo vencidos o ≤ 3 días", () => {
    expect(textoVigencia(12)).toBe("Vence en 12 días");
    expect(textoVigencia(1)).toBe("Vence mañana");
    expect(textoVigencia(0)).toBe("Vence hoy");
    expect(textoVigencia(-4)).toBe("Vencidos");
    expect(vigenciaEnAtencion(4)).toBe(false);
    expect(vigenciaEnAtencion(3)).toBe(true);
    expect(vigenciaEnAtencion(-1)).toBe(true);
    expect(vigenciaEnAtencion(null)).toBe(false);
  });
});

describe("vigenciaDeToma", () => {
  const v: VigenciaLabs = {
    aplica: true,
    dias: 30,
    labs: {
      hb: { tomado_en: "x", laboratorio_id: "L2", vence_el: "2026-12-30", restantes: 29 },
      tp: { tomado_en: "x", laboratorio_id: "L1", vence_el: "2026-12-03", restantes: 2 },
      plaquetas: { tomado_en: "x", laboratorio_id: "L1", vence_el: "2026-12-03", restantes: 2 },
    },
    vence_el: "2026-12-03",
    restantes: 2,
    vencidos: [],
  };
  it("la toma que tiene el valor vigente dice cuándo vence", () => {
    expect(vigenciaDeToma(v, ["L1"])).toEqual({
      restantes: 2,
      texto: "Vence en 2 días",
      atencion: true,
    });
    expect(vigenciaDeToma(v, ["L2"])).toEqual({
      restantes: 29,
      texto: "Vence en 29 días",
      atencion: false,
    });
  });
  it("una toma reemplazada o sin requeridos no dice nada; sin protocolo tampoco", () => {
    expect(vigenciaDeToma(v, ["L0"])).toBeNull();
    expect(vigenciaDeToma({ ...v, aplica: false }, ["L1"])).toBeNull();
    expect(vigenciaDeToma(null, ["L1"])).toBeNull();
  });
});
