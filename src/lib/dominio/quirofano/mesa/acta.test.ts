import { describe, expect, it } from "vitest";
import {
  actaMesaDeLaBase,
  anexoSemanal,
  cirugiaDeCompromiso,
  cirugiaDeCompromisoCorta,
  conAnexoSemanal,
  diasCerrados,
  firmantes,
  firmantesConCargo,
  lugarActa,
  porResponsable,
  rejillaActa,
  resumenCierre,
  resumenPorServicio,
  textoDesacuerdo,
  turnosSinCirugias,
} from "./acta";
import { ACTA_CON_ANEXO_DE_PRUEBA, ACTA_MESA_DE_PRUEBA } from "./acta-de-prueba";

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

describe("acta con anexo semanal (versión 2)", () => {
  const acta = actaMesaDeLaBase(ACTA_CON_ANEXO_DE_PRUEBA);

  it("un acta de antes no lo lleva y no gana datos que no tenía", () => {
    const vieja = actaMesaDeLaBase(ACTA_MESA_DE_PRUEBA);
    expect(conAnexoSemanal(vieja)).toBe(false);
    expect(vieja.turnos).toBeUndefined();
    const c = vieja.cirugias[0].lista[0];
    for (const k of ["edad", "cirujano", "turnoCompleto", "salaId", "inicioMin"])
      expect(k in c, k).toBe(false);
    expect(conAnexoSemanal(acta)).toBe(true);
  });

  it("la semana por día, sala y turno: libre, cerrada y con cirugías", () => {
    const a = anexoSemanal(acta);
    expect(a.dias.map((d) => [d.fecha.slice(8), d.total])).toEqual([
      ["11", 1],
      ["16", 1],
      ["17", 0],
    ]);
    expect(diasCerrados(a)).toBe("Sin salas abiertas: mar 12, mié 13, jue 14 y vie 15.");
    const lunes = a.dias[0];
    expect(lunes.turnos).toEqual(["matutino"]);
    expect(turnosSinCirugias(lunes)).toBe(
      "Sin cirugías: vespertino (Sala 1 libre); nocturno (Sala 1 libre).",
    );
    const [m, v] = a.celdas("s2", "2027-01-11");
    expect([m.abierto, m.cirugias.length, v.abierto]).toEqual([true, 0, false]);
    const c = a.celdas("s1", "2027-01-11")[0].cirugias[0];
    expect([c.servicio, c.edad, c.cirujano]).toEqual(["URO", 60, "Dr. Cirujano Ficticio"]);
  });

  it("resumen: un turno que se llena cuenta como completo", () => {
    expect(resumenPorServicio(acta)).toEqual([
      { servicio: "Urología", cirugias: 2, dias: 2, completos: 1, minutos: 180, fuera: 1 },
    ]);
  });

  it("firmas con cargo, servicio y quién moderó; compromisos con el servicio de su cirugía", () => {
    expect(firmantesConCargo(acta)).toEqual([
      { nombre: "Dr. Moderador de Prueba", detalle: "Moderador (moderó)" },
      { nombre: "Dra. Urología Prueba", detalle: "Jefa de Urología, Urología" },
    ]);
    expect(cirugiaDeCompromisoCorta(acta, acta.compromisosNuevos[0])).toBe(
      "URO · Nefrolitotomía ficticia (55.04)",
    );
    expect(textoDesacuerdo("Desacuerdo: prefería otro")).toBe("Prefería otro");
  });
});
