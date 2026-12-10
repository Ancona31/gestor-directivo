import { describe, expect, it } from "vitest";
import { describirMiEquipo, nombreDelEquipo, type EquipoDeLaBase } from "./mis-equipos";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function fila(o: Partial<EquipoDeLaBase>): EquipoDeLaBase {
  return {
    sesion_id: "s",
    navegador: IPHONE,
    creado_en: "2026-12-02T16:00:00Z",
    ultimo_uso: null,
    es_este: false,
    recordado: true,
    huella: false,
    creado_dia: "2026-12-02",
    uso_dia: null,
    hoy: "2026-12-10",
    ...o,
  };
}

describe("nombreDelEquipo", () => {
  it("teléfonos por su sistema y computadoras con su navegador (maqueta A1 y H)", () => {
    expect(nombreDelEquipo(IPHONE)).toEqual({ nombre: "iPhone", tipo: "telefono" });
    expect(nombreDelEquipo(ANDROID)).toEqual({ nombre: "Android", tipo: "telefono" });
    expect(nombreDelEquipo(WINDOWS_CHROME)).toEqual({
      nombre: "Computadora (Chrome)",
      tipo: "computadora",
    });
    expect(nombreDelEquipo(null).nombre).toBe("Equipo");
  });
});

describe("describirMiEquipo", () => {
  it("este equipo: «Este equipo · desde el 2 dic» (sin «usado»)", () => {
    expect(describirMiEquipo(fila({ es_este: true, uso_dia: "2026-12-10" })).detalle).toBe(
      "Este equipo · desde el 2 dic",
    );
  });

  it("otro equipo: «Desde el 15 nov · usado ayer»", () => {
    const e = describirMiEquipo(
      fila({ navegador: ANDROID, creado_dia: "2026-11-15", uso_dia: "2026-12-09" }),
    );
    expect(e.nombre).toBe("Android");
    expect(e.detalle).toBe("Desde el 15 nov · usado ayer");
  });

  it("computadora: «usada hace 9 días»", () => {
    const e = describirMiEquipo(
      fila({ navegador: WINDOWS_CHROME, creado_dia: "2026-11-20", uso_dia: "2026-12-01" }),
    );
    expect(e.detalle).toBe("Desde el 20 nov · usada hace 9 días");
    expect(e.tipo).toBe("computadora");
  });

  it("solo esta vez, de hoy y de otro año", () => {
    expect(
      describirMiEquipo(fila({ recordado: false, creado_dia: "2026-12-10", uso_dia: "2026-12-10" }))
        .detalle,
    ).toBe("Solo esta vez · desde hoy · usado hoy");
    expect(describirMiEquipo(fila({ creado_dia: "2025-12-31", es_este: true })).detalle).toBe(
      "Este equipo · desde el 31 dic 2025",
    );
  });
});
