import { describe, expect, it } from "vitest";
import { semanaInicial } from "./carga";

describe("semanaInicial (la semana con que abre la mesa)", () => {
  it("la pedida manda (su lunes)", () => {
    expect(semanaInicial("2027-01-14", "2026-12-19", null)).toBe("2027-01-11");
  });
  it("sin pedir: la que reparte la colegiada vigente", () => {
    expect(semanaInicial(null, "2026-12-19", { desde: "2026-12-21", hasta: "2026-12-27" })).toBe(
      "2026-12-21",
    );
  });
  it("ciclo ya terminado: la de hoy; en domingo, la que empieza mañana", () => {
    expect(semanaInicial(null, "2026-12-16", { desde: "2026-12-07", hasta: "2026-12-13" })).toBe(
      "2026-12-14",
    );
    expect(semanaInicial(null, "2026-12-20", null)).toBe("2026-12-21");
  });
  it("una fecha inválida se ignora", () => {
    expect(semanaInicial("2026-02-31", "2026-12-16", null)).toBe("2026-12-14");
  });
});
