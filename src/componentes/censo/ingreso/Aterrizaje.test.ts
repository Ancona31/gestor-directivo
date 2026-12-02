import { describe, expect, it } from "vitest";
import { textoCompletar } from "./Aterrizaje";

describe("final del ingreso: un solo botón", () => {
  it("«Completar protocolo · faltan N», «falta 1» o sin cuenta", () => {
    expect(textoCompletar(6)).toBe("Completar protocolo · faltan 6");
    expect(textoCompletar(1)).toBe("Completar protocolo · falta 1");
    expect(textoCompletar(0)).toBe("Completar protocolo");
  });
});
