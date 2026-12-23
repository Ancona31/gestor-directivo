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

  it("la evidencia que no es un documento abre en el marco recto", () => {
    for (const t of [
      "estudio_gabinete",
      "donadores",
      "transfundir",
      "solicitar_ambulancia",
      "a_cargo_otro_servicio",
      "anotar_cama",
      "programar_cirugia",
      "en_condiciones",
      "otro",
      "preguntar_cronicas",
      "preguntar_alergias",
      "preguntar_anticoagulante",
      "preguntar_cirugia",
      "codigo_cie10",
      "complemento_diagnostico",
    ] as const)
      expect(modoDeRecorte(t), t).toBe("marco");
  });

  it("solo los documentos en papel abren en la hoja", () => {
    const enHoja = (Object.keys(ETIQUETA_PENDIENTE) as TipoPendiente[])
      .filter((t) => modoDeRecorte(t) === "hoja")
      .sort();
    expect(enHoja).toEqual(
      [
        "actualizar_labs",
        "consentimiento",
        "ecg",
        "envio_tercer_nivel",
        "hb_posquirurgica",
        "hoja_quirurgica",
        "interconsulta",
        "lab_especial",
        "labs_prequirurgicos",
        "labs_tomados",
        "material_osteosintesis",
        "otra_unidad",
        "tomar_tsh",
        "vpa",
        "vpo",
      ].sort(),
    );
  });
});
