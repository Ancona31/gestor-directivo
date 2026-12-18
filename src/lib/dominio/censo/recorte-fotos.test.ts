import { describe, expect, it } from "vitest";
import { ETIQUETA_PENDIENTE } from "./etiquetas";
import { modoDeRecorte } from "./recorte-fotos";
import type { TipoPendiente } from "./tipos";

describe("modoDeRecorte", () => {
  it("los estudios de imagen abren en el marco recto", () => {
    expect(modoDeRecorte("estudio")).toBe("marco");
    expect(modoDeRecorte("rx_lesion")).toBe("marco");
    expect(modoDeRecorte("rx_torax")).toBe("marco");
    expect(modoDeRecorte("rx_control")).toBe("marco");
  });

  it("la foto de la curación (la herida) abre en el marco recto", () => {
    expect(modoDeRecorte("curacion")).toBe("marco");
  });

  it("los papeles siguen en la hoja (cuatro puntos)", () => {
    for (const t of [
      "vpo",
      "vpa",
      "ecg",
      "labs_prequirurgicos",
      "labs_tomados",
      "actualizar_labs",
      "lab_especial",
      "consentimiento",
      "documento",
      "hoja_laboratorio",
      "formato_egreso",
    ] as const)
      expect(modoDeRecorte(t), t).toBe("hoja");
  });

  it("los dudosos (pendiente simple, estudio de gabinete) se quedan en la hoja", () => {
    expect(modoDeRecorte("otro")).toBe("hoja");
    expect(modoDeRecorte("estudio_gabinete")).toBe("hoja");
  });

  it("solo los estudios de imagen y la curación abren en el marco", () => {
    const enMarco = (Object.keys(ETIQUETA_PENDIENTE) as TipoPendiente[])
      .filter((t) => modoDeRecorte(t) === "marco")
      .sort();
    expect(enMarco).toEqual(["curacion", "rx_control", "rx_lesion", "rx_torax"]);
  });
});
