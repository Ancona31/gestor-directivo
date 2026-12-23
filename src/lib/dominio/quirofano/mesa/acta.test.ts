import { describe, expect, it } from "vitest";
import {
  actaMesaDeLaBase,
  cirugiaDeCompromiso,
  firmantes,
  lugarActa,
  porResponsable,
  rejillaActa,
  resumenCierre,
} from "./acta";
import { ACTA_MESA_DE_PRUEBA } from "./acta-de-prueba";

describe("acta de la mesa", () => {
  it("lee el contenido congelado y rellena lo que falte", () => {
    const a = actaMesaDeLaBase(ACTA_MESA_DE_PRUEBA);
    expect(a.asistentes[1].origen).toBe("alta_en_junta");
    expect(a.cirugias[0].lista[0].iniciales).toBe("PU");
    const vacia = actaMesaDeLaBase({ encabezado: {} });
    expect(vacia.cirugias).toEqual([]);
    expect(vacia.actaId).toBeNull();
    expect(
      actaMesaDeLaBase({ asistentes: [{ nombre: "X", origen: "raro" }] }).asistentes[0].origen,
    ).toBe("moderador");
  });

  it("compromisos por servicio responsable, en el orden del hospital", () => {
    const a = actaMesaDeLaBase(ACTA_MESA_DE_PRUEBA);
    const g = porResponsable(a, a.compromisosNuevos);
    expect(g.map((x) => [x.servicio, x.compromisos.length])).toEqual([
      ["Banco de Sangre", 1],
      ["Almacén", 1],
    ]);
    expect(cirugiaDeCompromiso(a.compromisosNuevos[0])).toBe("PU · 55.04 Nefrolitotomía ficticia");
    expect(cirugiaDeCompromiso(a.compromisosNuevos[1])).toBe("General");
  });

  it("resumen del cierre y la semana en bloques (por espacio)", () => {
    const a = actaMesaDeLaBase(ACTA_MESA_DE_PRUEBA);
    expect(resumenCierre(a)).toEqual({ conEspacio: 2, compromisos: 2, cesiones: 1, fuera: 1 });
    const r = rejillaActa(a);
    expect(r.dias).toHaveLength(7);
    expect(r.salas.map((s) => s.nombre)).toEqual(["Sala 1", "Sala 2"]);
    expect(r.bloques("s1", "2027-01-11", "matutino").map((b) => b.servicio)).toEqual(["URO", "CG"]);
    expect(r.bloques("s2", "2027-01-16", "vespertino")).toEqual([
      { servicio: "URO", completo: true },
    ]);
    expect(r.bloques("s2", "2027-01-11", "matutino")).toEqual([]);
    expect(lugarActa(a.cirugias[0].lista[1])).toBe("Sala 2 · sáb 16 · Tarde");
  });

  it("firman los asistentes (o los moderadores si nadie quedó registrado)", () => {
    const a = actaMesaDeLaBase(ACTA_MESA_DE_PRUEBA);
    expect(firmantes(a)).toHaveLength(2);
    expect(firmantes({ ...a, asistentes: [] })).toEqual([
      { nombre: "Dr. Moderador de Prueba", cargo: "Moderador" },
    ]);
  });
});
