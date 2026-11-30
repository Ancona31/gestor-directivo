import { describe, expect, it } from "vitest";
import {
  agruparPorDia,
  diaMerida,
  esDeProtocolo,
  estadoRenglon,
  nacimiento,
  type RenglonHistorial,
} from "./historial";

const r = (
  id: string,
  cerrado_en: string | null,
  extra: Partial<RenglonHistorial> = {},
): RenglonHistorial => ({
  id,
  tipo: "otro",
  descripcion: id,
  estado: cerrado_en ? "resuelto" : "abierto",
  origen: "manual",
  cierre_decision: cerrado_en ? "hecho" : null,
  cierre_nota: null,
  creado_en: "2026-11-01T12:00:00Z",
  cerrado_en,
  cerrado_por: null,
  fotos: [],
  ...extra,
});

describe("historial de pendientes", () => {
  it("agrupa por día de Mérida, del más reciente al más antiguo", () => {
    const g = agruparPorDia([
      r("a", "2026-11-28T15:00:00Z"),
      r("b", "2026-11-30T02:00:00Z"), // 29 nov 20:00 en Mérida (UTC−6)
      r("c", "2026-11-30T18:00:00Z"),
      r("d", "2026-11-29T16:00:00Z"),
      r("abierto", null),
    ]);
    expect(g.map((x) => x.dia)).toEqual(["2026-11-30", "2026-11-29", "2026-11-28"]);
    expect(g[1].renglones.map((x) => x.id)).toEqual(["b", "d"]);
    expect(g.flatMap((x) => x.renglones).some((x) => x.id === "abierto")).toBe(false);
  });

  it("escala a estancias largas sin perder renglones", () => {
    const muchos = Array.from({ length: 300 }, (_, i) =>
      r(`p${i}`, new Date(Date.UTC(2026, 9, 1) + i * 4 * 3600_000).toISOString()),
    );
    const g = agruparPorDia(muchos);
    expect(g.reduce((s, x) => s + x.renglones.length, 0)).toBe(300);
    expect(g.length).toBeGreaterThanOrEqual(49);
  });

  it("día de Mérida y estado legible", () => {
    expect(diaMerida("2026-12-01T05:59:00Z")).toBe("2026-11-30");
    expect(estadoRenglon({ estado: "abierto", cierre_decision: null })).toBe("pendiente");
    expect(estadoRenglon({ estado: "resuelto", cierre_decision: "hecho" })).toBe("hecho");
    expect(estadoRenglon({ estado: "cancelado", cierre_decision: "no_aplica" })).toBe("no_aplica");
    expect(estadoRenglon({ estado: "resuelto", cierre_decision: "consulta_externa" })).toBe(
      "consulta_externa",
    );
    // La anulación (0141) es un cancelado con su propia decisión, distinta de "no aplica".
    expect(estadoRenglon({ estado: "cancelado", cierre_decision: "anulado" })).toBe("anulado");
  });

  it("el nacimiento manda sobre el registro (0141)", () => {
    expect(
      nacimiento({ creado_en: "2026-11-30T10:00:00Z", nacio_en: "2026-11-26T10:00:00Z" }),
    ).toBe("2026-11-26T10:00:00Z");
    expect(nacimiento({ creado_en: "2026-11-30T10:00:00Z" })).toBe("2026-11-30T10:00:00Z");
  });

  it("protocolo prequirúrgico", () => {
    expect(esDeProtocolo("vpa")).toBe(true);
    expect(esDeProtocolo("labs_tomados")).toBe(true);
    expect(esDeProtocolo("rx_lesion")).toBe(true);
    expect(esDeProtocolo("otro")).toBe(false);
    expect(esDeProtocolo("rx_control")).toBe(false);
  });
});
