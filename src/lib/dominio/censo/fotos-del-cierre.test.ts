import { describe, expect, it } from "vitest";
import type { Adjunto } from "./laboratorios";
import { fotosDeEseCierre, nombreDeImagen, seCerroConSuFoto } from "./fotos-del-cierre";

const foto = (id: string, seg: number, x: Partial<Adjunto> = {}) => {
  const en = new Date(Date.UTC(2026, 11, 26, 12, 0, seg)).toISOString();
  return {
    archivo_id: id,
    pendiente_id: "p",
    creado_en: en,
    subido_en: en,
    creado_por: { id: "ana", nombre: "Ana" },
    vista: "ap",
    ...x,
  } as unknown as Adjunto;
};
const cierre = {
  pendienteId: "p",
  tipo: "rx_control" as const,
  cerradoEn: "2026-12-26T12:01:00Z",
  por: "ana",
  nota: "Con foto: Rx AP y lateral",
};

describe("las fotos de ese guardado", () => {
  it("las dos vistas, seguidas; no la de otra persona, la de antes, la de después ni la de otro pendiente", () => {
    expect(
      fotosDeEseCierre(
        [
          foto("vieja", -600),
          foto("ap", 50),
          foto("lateral", 55, { vista: "lateral" }),
          foto("de beto", 57, { creado_por: { id: "beto", nombre: "Beto" } } as Partial<Adjunto>),
          foto("de otro", 58, { pendiente_id: "q" }),
          foto("despues", 65),
        ],
        cierre,
      ),
    ).toEqual(["lateral", "ap"]);
  });
  it("la que va sin vista es una sola", () => {
    const sin = { vista: null } as Partial<Adjunto>;
    expect(
      fotosDeEseCierre([foto("uno", 40, sin), foto("dos", 55, sin)], {
        ...cierre,
        tipo: "rx_torax",
        nota: "Con foto",
      }),
    ).toEqual(["dos"]);
  });
  it("lo que se cerró sin foto, o no es una imagen, no lleva ninguna", () => {
    expect(fotosDeEseCierre([foto("ap", 55)], { ...cierre, nota: null })).toEqual([]);
    expect(seCerroConSuFoto({ tipo: "otro", nota: "Con foto" })).toBe(false);
  });
});

it("la hoja se llama como el pendiente", () => {
  expect(nombreDeImagen({ tipo: "rx_control", descripcion: " TAC de tobillo " })).toBe(
    "TAC de tobillo",
  );
  expect(nombreDeImagen({ tipo: "ecg", descripcion: null })).toBe("Electrocardiograma");
});
