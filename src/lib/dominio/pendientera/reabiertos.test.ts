import { describe, expect, it } from "vitest";
import { alLeerDeNuevo, alReabrir, elDeAhora, elQueSeVe, type Reabiertos } from "./reabiertos";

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
  it("en la pantalla sigue con el id de antes hasta que llega la lectura", () => {
    const una = alReabrir(NADA, "a", "b");
    const dos = alReabrir(una, "b", "c");
    const vieja = new Set(["a", "z"]);
    expect(elQueSeVe(NADA, "a", vieja)).toBe("a");
    expect(elQueSeVe(una, "b", vieja)).toBe("a");
    expect(elQueSeVe(dos, "c", vieja)).toBe("a");
    // Llegó con el segundo; o ya con el último.
    expect(elQueSeVe(dos, "c", new Set(["b", "z"]))).toBe("b");
    expect(elQueSeVe(dos, "c", new Set(["a", "c"]))).toBe("c");
    // El que no está en esta pantalla, él mismo; nunca otro.
    expect(elQueSeVe(dos, "c", new Set(["z"]))).toBe("c");
    expect(elQueSeVe(dos, "y", vieja)).toBe("y");
  });
  it("no se queda dando vueltas", () => {
    expect(elDeAhora(alReabrir(alReabrir(NADA, "a", "b"), "b", "a"), "a")).toBe("a");
  });
});
