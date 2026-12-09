import { describe, expect, it } from "vitest";
import {
  GLUCOSA_FABRICA,
  avisoGlucosa,
  bandaGlucosa,
  nivelGlucosa,
  textoBandasGlucosa,
} from "./glucosa";

describe("glucosa en tres bandas (Ángel, 9 dic; 0711)", () => {
  const f = GLUCOSA_FABRICA;

  it("de fábrica: 60–125 normal, hasta 190 alerta", () => {
    expect(f).toEqual({ min: 60, max: 125, noOperable: 190 });
  });

  it("bordes: 59, 60, 125, 126, 190, 191 (los extremos del normal son normales)", () => {
    expect(bandaGlucosa(59, f)).toBe("hipoglucemia");
    expect(bandaGlucosa(60, f)).toBe("normal");
    expect(bandaGlucosa(125, f)).toBe("normal");
    expect(bandaGlucosa(126, f)).toBe("alerta");
    expect(bandaGlucosa(190, f)).toBe("alerta");
    expect(bandaGlucosa(191, f)).toBe("descontrol");
    expect([59, 60, 125, 126, 190, 191].map((v) => nivelGlucosa(v, f))).toEqual([
      "rojo",
      null,
      null,
      "alerta",
      "alerta",
      "rojo",
    ]);
  });

  it("el 86 que se veía «bajo» es normal", () => {
    expect(bandaGlucosa(86, f)).toBe("normal");
    expect(avisoGlucosa(86, f)).toBeNull();
  });

  it("decimales entre bandas", () => {
    expect(bandaGlucosa(59.9, f)).toBe("hipoglucemia");
    expect(bandaGlucosa(125.4, f)).toBe("alerta");
    expect(bandaGlucosa(190.1, f)).toBe("descontrol");
  });

  it("textos", () => {
    expect(avisoGlucosa(59, f)).toBe("Glucosa menor de 60: hipoglucemia");
    expect(avisoGlucosa(150, f)).toBe("Glucosa mayor de 125: alerta");
    expect(avisoGlucosa(195, f)).toBe("Glucosa mayor de 190: descontrol metabólico, no operable");
    expect(textoBandasGlucosa(f)).toBe(
      "Normal 60–125 · alerta hasta 190 · menos de 60, hipoglucemia; más de 190, no operable",
    );
  });

  it("límites del servicio", () => {
    const l = { min: 70, max: 140, noOperable: 250 };
    expect(bandaGlucosa(69, l)).toBe("hipoglucemia");
    expect(bandaGlucosa(200, l)).toBe("alerta");
    expect(bandaGlucosa(251, l)).toBe("descontrol");
  });
});
