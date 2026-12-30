import { describe, expect, it } from "vitest";
import { partesDelMotivo } from "./motivo-del-estado";
import { motivoDelBase, PETICION_DEL_BASE, TOPE_RAZON_DEL_BASE } from "./peticion-del-base";

describe("«Por petición del médico de base»", () => {
  it("la misma frase que guarda el cierre, y la tarjeta la reconoce", () => {
    const frase = motivoDelBase("  Vigilar el colgajo ");
    expect(frase).toBe("Por petición del médico de base: Vigilar el colgajo");
    expect(partesDelMotivo(frase)).toEqual({
      quien: PETICION_DEL_BASE,
      motivo: "Vigilar el colgajo",
    });
  });
  it("sin razón no hay motivo", () => {
    for (const v of [undefined, null, "", "   "]) expect(motivoDelBase(v)).toBeNull();
  });
  it("el tope es el del cierre, y cabe en la base (300)", () => {
    const justo = "a".repeat(TOPE_RAZON_DEL_BASE);
    expect(partesDelMotivo(motivoDelBase(justo)).motivo).toBe(justo);
    expect(motivoDelBase(`${justo}b`)).toBe(motivoDelBase(justo));
    expect(motivoDelBase(justo)!.length).toBeLessThanOrEqual(300);
  });
});
