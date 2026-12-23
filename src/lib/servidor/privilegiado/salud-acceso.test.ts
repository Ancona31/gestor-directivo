import { describe, expect, it } from "vitest";
import { esFaltaComprobada } from "./salud-acceso";

describe("esFaltaComprobada (tercera auditoría: 503 solo ante faltas comprobadas)", () => {
  it("un 4xx de Supabase sí comprueba la falta", () => {
    for (const s of [400, 401, 403, 404, 499]) expect(esFaltaComprobada(s)).toBe(true);
  });
  it("sin respuesta, tiempo agotado o Supabase caído: no se pudo comprobar", () => {
    for (const s of [0, 500, 502, 503, 504, undefined]) expect(esFaltaComprobada(s)).toBe(false);
  });
});
