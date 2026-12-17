import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { armarHistorico, type HistoricoCrudo } from "@/lib/dominio/historico-labs";
import { encabezadoToma, puntosSerie, tablaDeTomas } from "./resultados";

const ZONA = ZONA_HORARIA;

const fijo = (id: string, tomado_en: string, valores: Record<string, number>) => ({
  id,
  bateria_id: id,
  tomado_en,
  con_hora: true,
  contexto: null,
  secuencia: 1,
  valores,
  pcr_unidad: null,
  anulado_en: null,
  anulado_motivo: null,
});

const crudo: HistoricoCrudo = {
  estancia_id: "e",
  ingreso_en: "2026-12-07T12:00:00Z",
  egreso_en: null,
  zona: ZONA,
  config: null,
  fijos: [
    fijo("b1", "2026-12-08T12:00:00Z", { hb: 12, glucosa: 100 }),
    fijo("b2", "2026-12-09T12:00:00Z", { hb: 10.5 }),
    fijo("b3", "2026-12-10T12:00:00Z", { hb: 9.2, creatinina: 1 }),
  ],
  otros: [],
  cirugias: [],
};

describe("resultados del pase", () => {
  it("las últimas tomas, la más reciente primero, con los del pase arriba", () => {
    const t = tablaDeTomas(armarHistorico(crudo), ["glucosa", "hb"], 2);
    expect(t.total).toBe(3);
    expect(t.tomas.map((x) => x.id)).toEqual(["b3", "b2"]);
    // La glucosa no tiene valor en esas dos tomas: no sale.
    expect(t.filas.map((f) => f.clave)).toEqual(["hb", "creatinina"]);
    const hb = t.filas[0];
    expect(hb.celdas.map((c) => c?.fuera)).toEqual([true, false]);
    expect(hb.serie).toEqual([12, 10.5, 9.2]);
    expect(hb.ultimoFuera).toBe(true);
    expect(t.filas[1].celdas[1]).toBeNull();
  });

  it("el encabezado dice Hoy, Ayer o el día, con la hora", () => {
    expect(
      encabezadoToma({ en: "2026-12-10T13:30:00Z", conHora: true }, "2026-12-10", ZONA),
    ).toEqual({ dia: "Hoy", hora: "07:30" });
    expect(
      encabezadoToma({ en: "2026-12-09T13:30:00Z", conHora: false }, "2026-12-10", ZONA),
    ).toEqual({ dia: "Ayer", hora: null });
    expect(
      encabezadoToma({ en: "2026-12-01T13:30:00Z", conHora: false }, "2026-12-10", ZONA).dia,
    ).toBe("1 dic");
  });

  it("la gráfica chica necesita dos valores y no se sale del cuadro", () => {
    expect(puntosSerie([5], 50, 20)).toBeNull();
    const p = puntosSerie([1, 3, 2], 50, 20)!
      .split(" ")
      .map((x) => x.split(",").map(Number));
    expect(p).toHaveLength(3);
    for (const [x, y] of p) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(50);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(20);
    }
    // Una serie plana no divide entre cero.
    expect(puntosSerie([4, 4], 50, 20)).not.toContain("NaN");
  });
});
