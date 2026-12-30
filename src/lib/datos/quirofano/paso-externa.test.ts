import { describe, expect, it } from "vitest";
import { cirugiaLigableDeLaBase } from "./paso-externa";

describe("cirugiaLigableDeLaBase (forma de app.cirugias_ligables, 0951)", () => {
  it("programada: para operarse, con su nombre", () => {
    expect(
      cirugiaLigableDeLaBase({
        cirugia_id: "c1",
        version: 3,
        origen: "externa",
        estado: "programada",
        para: "operarse",
        diagnostico: { cie10: "S52.3", texto: "Fractura de radio" },
        procedimiento: { cie9: "79.32", texto: "RAFI de radio" },
        cirujano: null,
        programada: {
          fecha: "2026-12-21",
          turno: "matutino",
          inicio: "2026-12-21T14:00:00+00:00",
          texto: "21 de diciembre, turno matutino, primera hora",
        },
        cerrada_en: null,
      }),
    ).toMatchObject({
      cirugiaId: "c1",
      version: 3,
      para: "operarse",
      programada: { texto: "21 de diciembre, turno matutino, primera hora" },
    });
  });
  it("suspendida (1525): cuándo, por qué y si hay que volver a pedir su material", () => {
    const suspendida = { fecha: "2026-01-12", causa: "Falta de material", falta_material: true };
    expect(
      cirugiaLigableDeLaBase({ cirugia_id: "c1", para: "operarse", suspendida }),
    ).toMatchObject({
      programada: null,
      suspendida: { fecha: "2026-01-12", causa: "Falta de material", faltaMaterial: true },
    });
  });
  it("realizada: posoperado; basura: nada", () => {
    expect(
      cirugiaLigableDeLaBase({ cirugia_id: "c2", origen: "urgencia", para: "posoperado" }),
    ).toMatchObject({ origen: "urgencia", para: "posoperado", programada: null });
    expect(cirugiaLigableDeLaBase(null)).toBeNull();
    expect(cirugiaLigableDeLaBase({})).toBeNull();
  });
});
