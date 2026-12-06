import { describe, expect, it } from "vitest";
import { fraseDeLaNota, FRASES_OTRO, textoDeFrase } from "./frases-del-cierre";

describe("«¿Quedó hecho?»: la frase elegida se ve marcada", () => {
  it("las frases de siempre, en su orden", () => {
    expect(FRASES_OTRO.map(textoDeFrase)).toEqual([
      "Hecho, sin novedad",
      "Se habló con el familiar",
      "No fue posible: …",
    ]);
  });

  it("una frase completa se marca solo si la nota es exactamente ella", () => {
    expect(fraseDeLaNota("Hecho, sin novedad")).toBe("Hecho, sin novedad");
    expect(fraseDeLaNota("Hecho, sin novedad. Se retiró la sonda")).toBeNull();
    expect(fraseDeLaNota("")).toBeNull();
  });

  it("«No fue posible: …» sigue marcada al escribir el porqué (defecto del 6 dic)", () => {
    expect(fraseDeLaNota("No fue posible: ")).toBe("No fue posible: ");
    expect(fraseDeLaNota("No fue posible: el paciente está en tomografía")).toBe(
      "No fue posible: ",
    );
    // Si se borra el inicio de la frase, ya no es esa frase.
    expect(fraseDeLaNota("No fue posib")).toBeNull();
  });
});
