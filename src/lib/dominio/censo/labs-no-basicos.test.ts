import { describe, expect, it } from "vitest";
import { filaPrueba } from "./fixtura.test-util";
import { labsNoBasicos } from "./labs-no-basicos";

const EN = "2026-12-20T15:00:00Z";
const AYER = "2026-12-19T15:00:00Z";
const otros = (xs: { nombre: string; valor: string; unidad: string | null; tomado_en: string }[]) =>
  ({
    total: xs.length,
    ultimos: xs.map((x, i) => ({ id: `${i}`, ...x })),
  }) as unknown as NonNullable<ReturnType<typeof filaPrueba>["labs_personalizados"]>;

describe("los estudios que no son los cinco básicos (pedido 98)", () => {
  it("sin ninguno, lista vacía", () => {
    expect(labsNoBasicos(filaPrueba())).toEqual([]);
  });

  it("los escritos con su nombre salen con su unidad y nunca se juzgan", () => {
    const p = filaPrueba({
      labs_personalizados: otros([
        { nombre: "Ferritina", valor: "12", unidad: null, tomado_en: AYER },
        { nombre: "proBNP", valor: "1450", unidad: "pg/mL", tomado_en: EN },
      ]),
    });
    expect(labsNoBasicos(p)).toEqual([
      {
        texto: "proBNP 1450 pg/mL",
        nombre: "proBNP",
        valor: "1450 pg/mL",
        tomadoEn: EN,
        fuera: false,
      },
      { texto: "Ferritina 12", nombre: "Ferritina", valor: "12", tomadoEn: AYER, fuera: false },
    ]);
  });

  it("creatinina: con el rango del servicio, y sin repetir donde ya tiene su lugar", () => {
    const p = filaPrueba({
      labs_ultimos: { creatinina: [{ valor: 4.2, unidad: null, tomado_en: EN, otro: false }] },
    });
    const [c] = labsNoBasicos(p);
    expect(c.nombre).toBe("Creatinina");
    expect(c.fuera).toBe(true);
    expect(labsNoBasicos(p, undefined, ["creatinina"])).toEqual([]);
  });
});
