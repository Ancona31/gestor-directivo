import { describe, expect, it } from "vitest";
import {
  avisoDeMedida,
  medidaConUnidad,
  medidaDeClave,
  rangoDeDiametro,
  rangoDeLongitud,
  rangoDeOrificios,
} from "./rangos";

/** Descripciones reales del catálogo nacional público (docs/referencias/catalogo-nacional). */
const KIRSCHNER =
  "Agujas para hueso, tipo kirschner, no roscado con punta de trocar. Diámetro de 1.0 mm a 2.5 mm y Longitud de 100.0 mm a 350.0 mm. Incluye medidas intermedias entre las especificadas.";
const ALAMBRE =
  "Alambre para osteosíntesis blando, en rollo de 10 m. Diámetro de 1.0 a 1.25 mm. Incluye medidas intermedias entre las especificadas.";
const DCP =
  "Placas rectas, con orificios de compresión dinámica para tornillos de 3.5 y 4.0 mm de diámetro. Número de orificios: de 2 a 12. Incluye medidas intermedias entre las especificadas.";
const CORTICAL =
  "Tornillos para hueso cortical, de 4.5 mm de diámetro. Longitud: de 14.0 mm a 94.0 mm. Incluye medidas intermedias entre las especificadas.";
const BLOQUEO_DHS =
  "Placas para tornillo dinámico de cadera y cóndilos. Tornillo de compresión, para tornillo de tracción. Longitud de 30 mm a 45 mm. Incluye medidas intermedias entre las especificadas.";
const PFN =
  "Clavo intramedular para cadera, de acero inoxidable o aleación de titanio, de 10.0 mm a 12.0 mm diámetro distal, de 9.0 mm a 17.0 mm diámetro proximal por 200.0 mm a 380.0 mm de longitud con uno o dos tornillos deslizantes compatibles.";

const mm = (min: number, max = min) => ({ min, max, unidad: "mm" });

describe("rango de longitud", () => {
  it("lo que va después de «longitud» y lo que va antes de «de longitud»", () => {
    expect(rangoDeLongitud(KIRSCHNER)).toEqual(mm(100, 350));
    expect(rangoDeLongitud(CORTICAL)).toEqual(mm(14, 94));
    expect(rangoDeLongitud(BLOQUEO_DHS)).toEqual(mm(30, 45));
    expect(rangoDeLongitud(PFN)).toEqual(mm(200, 380));
    expect(rangoDeLongitud("autorroscantes de titanio puro de 10 mm a 18 mm de longitud")).toEqual(
      mm(10, 18),
    );
    expect(rangoDeLongitud("Longitudes de 80 mm y de 95 mm a 120 mm, con incrementos")).toEqual(
      mm(80, 120),
    );
    expect(rangoDeLongitud("de 8.0 mm de diámetro por 7 cm de longitud.")).toEqual(mm(70));
  });

  it("la rosca y la hoja no son la longitud de la pieza; los metros no cuentan", () => {
    expect(
      rangoDeLongitud(
        "cabeza esferoidal y rosca de 32 mm de longitud. Longitud: de 45.0 mm a 110.0 mm.",
      ),
    ).toEqual(mm(45, 110));
    expect(rangoDeLongitud("Longitud de la hoja: de 50.0 mm a 110.0 mm.")).toBeNull();
    expect(rangoDeLongitud("Longitud de rosca 20 mm ó 35 mm.")).toBeNull();
    expect(rangoDeLongitud("Longitud variable.")).toBeNull();
    expect(rangoDeLongitud("Longitud 2 m.")).toBeNull();
    expect(rangoDeLongitud(DCP)).toBeNull();
    expect(rangoDeLongitud(null)).toBeNull();
  });
});

describe("rango de diámetro", () => {
  it("del catálogo, con la unidad solo al final o errata del cuadro", () => {
    expect(rangoDeDiametro(KIRSCHNER)).toEqual(mm(1, 2.5));
    expect(rangoDeDiametro(ALAMBRE)).toEqual(mm(1, 1.25));
    expect(rangoDeDiametro(CORTICAL)).toEqual(mm(4.5));
    expect(rangoDeDiametro(PFN)).toEqual(mm(10, 12));
    expect(rangoDeDiametro("Diámetro: 14.0.0 mm a 25.0 mm.")).toEqual(mm(14, 25));
    expect(
      rangoDeDiametro("Diámetro sin expandir de 8.5 mm y 10 mm y diámetro expandido de 13.5 mm"),
    ).toEqual(mm(8.5, 10));
  });

  it("el de los tornillos que recibe una placa no es el de la placa", () => {
    expect(rangoDeDiametro(DCP)).toBeNull();
    expect(
      rangoDeDiametro("Tubos de transporte de 7.0 mm a 9.0 mm de diámetro interno."),
    ).toBeNull();
  });
});

describe("rango de orificios", () => {
  it("de placas; lo demás, null", () => {
    expect(rangoDeOrificios(DCP)).toEqual({ min: 2, max: 12, unidad: "orificios" });
    expect(
      rangoDeOrificios("con 3 orificios en la cabeza y de 3 a 6 orificios en el vástago"),
    ).toEqual({ min: 3, max: 6, unidad: "orificios" });
    expect(rangoDeOrificios("Número de orificios: 4. Longitud: 50.0 mm")).toMatchObject({
      min: 4,
      max: 4,
    });
    expect(rangoDeOrificios(KIRSCHNER)).toBeNull();
    expect(rangoDeOrificios("con dos orificios proximales de ángulo fijo")).toBeNull();
  });
});

describe("la medida que se fija en un sistema", () => {
  it("diámetro en clavos K, orificios en placas, largo en tornillos; nada si no dice", () => {
    expect(medidaDeClave(KIRSCHNER)?.texto).toBe("1 a 2.5 mm de diámetro");
    expect(medidaDeClave(DCP)?.texto).toBe("2 a 12 orificios");
    expect(medidaDeClave(CORTICAL)?.texto).toBe("14 a 94 mm de largo");
    expect(medidaDeClave("Placa con gancho")).toBeNull();
  });

  it("al número solo le pone su unidad", () => {
    expect(medidaConUnidad(" 2.0 ", KIRSCHNER)).toBe("2.0 mm");
    expect(medidaConUnidad("1,6", KIRSCHNER)).toBe("1.6 mm");
    expect(medidaConUnidad("6", DCP)).toBe("6 orificios");
    expect(medidaConUnidad("mediana", DCP)).toBe("mediana");
    expect(medidaConUnidad("", KIRSCHNER)).toBe("");
  });

  it("avisa fuera del rango; dentro, sin medida o sin rango, no", () => {
    expect(avisoDeMedida("2.0 mm", KIRSCHNER)).toBeNull();
    expect(avisoDeMedida("250 mm", KIRSCHNER)).toBeNull();
    expect(avisoDeMedida("3.0 mm", KIRSCHNER)).toBe(
      "En el catálogo esta clave va de 1 a 2.5 mm de diámetro. Revisa, o déjalo así.",
    );
    // El caso que preguntó Claude el 22-dic: alambre blando de 2.0 no hay.
    expect(avisoDeMedida("2.0 mm", ALAMBRE)).toContain("va de 1 a 1.25 mm");
    expect(avisoDeMedida("5, 6 y 14 orificios", DCP)).toContain("va de 2 a 12 orificios");
    expect(avisoDeMedida("5, 6 y 7 orificios", DCP)).toBeNull();
    expect(avisoDeMedida("mediana", KIRSCHNER)).toBeNull();
    expect(avisoDeMedida("9 mm", "Placa con gancho")).toBeNull();
    expect(avisoDeMedida(null, KIRSCHNER)).toBeNull();
  });
});
