import { describe, expect, it } from "vitest";
import { alLeerDeNuevo, alReabrir, elDeAhora, type Reabiertos } from "./reabiertos";

const NADA: Reabiertos = new Map();

describe("el pendiente de ahora tras «Deshacer»", () => {
  it("sin deshacer, o si la base dejó el mismo, es él", () => {
    expect(elDeAhora(NADA, "a")).toBe("a");
    expect(elDeAhora(alReabrir(NADA, "a", "a"), "a")).toBe("a");
  });
  it("deshecho dos veces, el último; los demás no cambian", () => {
    const r = alReabrir(alReabrir(NADA, "a", "b"), "b", "c");
    expect(elDeAhora(r, "a")).toBe("c");
    expect(elDeAhora(r, "b")).toBe("c");
    expect(elDeAhora(r, "z")).toBe("z");
  });
  it("si no se supo cuál, nadie actúa sobre el viejo hasta la lectura siguiente", () => {
    const r = alReabrir(alReabrir(NADA, "a", undefined), "b", "c");
    expect(elDeAhora(r, "a")).toBeNull();
    const leido = alLeerDeNuevo(r);
    expect(elDeAhora(leido, "a")).toBe("a");
    expect(elDeAhora(leido, "b")).toBe("c");
    expect(alLeerDeNuevo(leido)).toBe(leido);
  });
  it("no se queda dando vueltas", () => {
    expect(elDeAhora(alReabrir(alReabrir(NADA, "a", "b"), "b", "a"), "a")).toBe("a");
  });
});
