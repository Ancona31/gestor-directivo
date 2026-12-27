import { describe, expect, it } from "vitest";
import { textoDeFalta } from "./texto-falta";

describe("lo que falta, dicho una vez", () => {
  it("lo de Piso ya trae «Falta»: no se repite", () => {
    expect(textoDeFalta(["Falta elegir el material"])).toBe("Falta elegir el material");
    expect(textoDeFalta(["Falta elegir el material"], "sigue")).toBe("falta elegir el material");
    expect(textoDeFalta(["Falta elegir el material"], "lista")).toBe("Falta: Elegir el material");
    expect(textoDeFalta(["Falta hemoglobina", "Faltan plaquetas"])).toBe(
      "Falta hemoglobina, plaquetas",
    );
    expect(textoDeFalta(["Faltan laboratorios prequirúrgicos", "Falta VPA"], "sigue")).toBe(
      "faltan laboratorios prequirúrgicos, VPA",
    );
  });

  it("los requisitos por su nombre; a media oración, con minúscula", () => {
    const externa = [
      "Valoración preoperatoria",
      "Falta elegir el material",
      "Valoración de anestesia",
    ];
    expect(textoDeFalta(externa)).toBe(
      "Falta valoración preoperatoria, elegir el material, valoración de anestesia",
    );
    expect(textoDeFalta(externa, "lista")).toBe(
      "Falta: Valoración preoperatoria, Elegir el material, Valoración de anestesia",
    );
  });

  it("no baja siglas ni nombres", () => {
    expect(textoDeFalta(["Falta TSH", "Falta valoración preanestésica (VPA)", "VPO"])).toBe(
      "Falta TSH, valoración preanestésica (VPA), VPO",
    );
    expect(textoDeFalta(["Falta la firma del Dr. Uc"])).toBe("Falta la firma del Dr. Uc");
  });

  it("lo que no es un faltante va aparte, tal cual", () => {
    const alterados = "Laboratorios alterados en Piso";
    const marcado = "Marcado «Sin protocolo completo» en Piso";
    expect(textoDeFalta([alterados])).toBe(alterados);
    expect(textoDeFalta([alterados], "sigue")).toBe(alterados);
    expect(textoDeFalta([marcado, "Falta elegir el material", alterados], "sigue")).toBe(
      `falta elegir el material. ${marcado}. ${alterados}`,
    );
    expect(textoDeFalta(["Piel o infección en el sitio: flictenas."], "lista")).toBe(
      "Piel o infección en el sitio: flictenas",
    );
  });

  it("sin saber qué falta", () => {
    expect(textoDeFalta([])).toBe("Falta completar el protocolo");
    expect(textoDeFalta([], "lista", "protocolo")).toBe("Falta: Protocolo");
  });
});
