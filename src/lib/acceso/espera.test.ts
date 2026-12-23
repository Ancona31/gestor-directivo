import { describe, expect, it } from "vitest";
import { esperaLegible } from "./espera";

describe("esperaLegible", () => {
  const ahora = Date.parse("2026-12-11T10:00:00Z");
  it("minutos, horas y días; nunca «0 min»", () => {
    expect(esperaLegible("2026-12-11T10:00:10Z", ahora)).toBe("en 1 min");
    expect(esperaLegible("2026-12-11T10:25:00Z", ahora)).toBe("en 25 min");
    expect(esperaLegible("2026-12-11T12:00:00Z", ahora)).toBe("en 2 h");
    expect(esperaLegible("2026-12-11T18:00:00Z", ahora)).toBe("en 8 h");
    expect(esperaLegible("2026-12-12T10:00:00Z", ahora)).toBe("en 1 día");
    expect(esperaLegible("2026-12-09T10:00:00Z", ahora)).toBe("en 1 min");
  });
  it("sin hora: en unos minutos", () => {
    expect(esperaLegible(null, ahora)).toBe("en unos minutos");
    expect(esperaLegible("no es fecha", ahora)).toBe("en unos minutos");
  });
});
