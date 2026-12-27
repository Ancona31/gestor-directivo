import { describe, expect, it } from "vitest";
import type { AusenciaAgenda, GuardiaAgenda } from "./agenda";
import { avisosDeLaAgenda, siguienteQuincena, ventanaDeAvisos } from "./agenda-avisos";
import {
  diaDelCalendario,
  TODAS_LAS_CAPAS,
  type Calendario,
  type CirugiaCalendario,
} from "./agenda-calendario";

const HOY = "2026-12-28";
const mirada = (hoy = HOY, esJefe = true) => ({ esJefe, hoy, minuto: 600 });

const ausencia = (id: string, nombre: string, desde: string, hasta: string): AusenciaAgenda => ({
  id,
  persona: { id: `p-${id}`, nombre, tipo: "medico_base" },
  desde,
  hasta,
  tipo: "vacaciones",
  suplente: null,
});
const cirugia = (id: string, cirujanoId: string, dia: string): CirugiaCalendario => ({
  id,
  cirugiaId: `c-${id}`,
  dia,
  inicio: 480,
  duracion: 120,
  sala: "Sala 1",
  salaPropia: true,
  estado: "programada",
  cirujanoId,
  cirujano: "Dra. Ficción",
  procedimiento: "Ficticio",
  referencia: "Urgencia",
});
const guardia = (dia: string, corta: boolean, faltan = 1): GuardiaAgenda => ({
  dia,
  guardia: { id: "g", nombre: "A" },
  cubren: [],
  faltan: Array.from({ length: faltan }, (_, i) => ({
    id: `r${i}`,
    nombre: "Mar Ficticio Sol",
    grado: "R2",
    hasta: dia,
  })),
  suplente: null,
  corta,
});
const calendario = (x: {
  ausencias?: AusenciaAgenda[];
  guardias?: GuardiaAgenda[];
  cirugias?: CirugiaCalendario[];
  r1?: Calendario["agenda"]["r1"];
}): Calendario => ({
  agenda: {
    desde: HOY,
    hasta: "2027-01-15",
    hoy: HOY,
    ausencias: x.ausencias ?? [],
    eventos: [],
    guardias: x.guardias ?? [],
    sin_vacaciones: [],
    r1: x.r1 ?? {},
  },
  quirofano: { cirugias: x.cirugias ?? [], festivos: {}, salas: [] },
});
const textos = (c: Calendario, m = mirada()) => avisosDeLaAgenda(c, m).map((a) => a.texto);

describe("la siguiente quincena", () => {
  it("del 16 al último o del 1 al 15, también al cambiar de año", () => {
    expect(siguienteQuincena("2026-12-15")).toEqual({ desde: "2026-12-16", hasta: "2026-12-31" });
    expect(siguienteQuincena("2026-12-16")).toEqual({ desde: "2027-01-01", hasta: "2027-01-15" });
    expect(siguienteQuincena("2028-02-01")).toEqual({ desde: "2028-02-16", hasta: "2028-02-29" });
    expect(ventanaDeAvisos(HOY)).toEqual({ desde: "2026-12-27", hasta: "2027-01-15" });
  });
});

describe("lo que hay por resolver", () => {
  it("de madrugada cuenta la cirugía de la noche, que es del día anterior, y nada más de ayer", () => {
    const ayer = "2026-12-27";
    const c = calendario({
      ausencias: [ausencia("a", "Dra. Nora Ficción", "2026-12-20", ayer)],
      cirugias: [
        { ...cirugia("1", "p-a", ayer), inicio: 1500 },
        { ...cirugia("2", "p-a", ayer), inicio: 480 },
      ],
      guardias: [guardia(ayer, true)],
    });
    const a = avisosDeLaAgenda(c, { esJefe: true, hoy: HOY, minuto: 20 });
    expect(a.map((x) => [x.tipo, x.dia])).toEqual([["cirugias", ayer]]);
    expect(avisosDeLaAgenda(c, { esJefe: true, hoy: HOY, minuto: 600 })).toEqual([]);
  });

  it("un médico ausente con cirugías va primero, uno por ausencia y con sus días", () => {
    const a = ausencia("a", "Dra. Nora Ficción", "2026-12-28", "2027-01-05");
    const c = (...dias: string[]) =>
      calendario({
        ausencias: [ausencia("b", "Dr. Leo Invento", HOY, HOY), a],
        cirugias: dias.map((d, i) => cirugia(`${i}`, "p-a", d)),
      });
    expect(textos(c("2026-12-30", "2026-12-29", "2026-12-29"))).toEqual([
      "Dra. Ficción está ausente y tiene 3 cirugías el 29 y 30 dic",
      "Dr. Invento está ausente, sin suplente",
      "Dra. Ficción está ausente, sin suplente",
    ]);
    expect(textos(c("2026-12-31"))[0]).toBe("Dra. Ficción está ausente y tiene cirugía el 31 dic");
    expect(textos(c("2026-12-31", "2027-01-02"))[0]).toMatch(/2 cirugías el 31 dic y 2 ene$/);
    expect(textos(c("2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"))[0]).toMatch(
      /4 cirugías desde el 28 dic$/,
    );
  });

  it("buscar suplente dice cuándo sale; con suplente o si es residente, no avisa", () => {
    const con = {
      ...ausencia("c", "Dra. Sol Trazo", HOY, HOY),
      suplente: { id: "x", nombre: "X" },
    };
    const res = ausencia("d", "Mar Ficticio Sol", HOY, HOY);
    res.persona.tipo = "residente";
    expect(
      textos(
        calendario({
          ausencias: [
            ausencia("a", "Dra. Nora Ficción", "2027-01-04", "2027-01-20"),
            ausencia("b", "Dr. Leo Invento", "2026-12-30", "2026-12-31"),
            con,
            res,
          ],
        }),
      ),
    ).toEqual([
      "Dr. Invento sale el 30 dic, sin suplente",
      "La siguiente quincena sale Dra. Ficción, sin suplente",
    ]);
  });

  it("guardias con poca gente: solo las de hoy en adelante donde falta alguien", () => {
    const g = [guardia("2026-12-27", true), guardia("2026-12-29", true, 0), guardia(HOY, false)];
    expect(textos(calendario({ guardias: g }))).toEqual([]);
    expect(textos(calendario({ guardias: [...g, guardia("2027-01-02", true)] }))).toEqual([
      "Falta gente en la guardia del 2 ene",
    ]);
    expect(
      textos(calendario({ guardias: [guardia("2027-01-02", true), guardia("2026-12-30", true)] })),
    ).toEqual(["Falta gente en 2 guardias, desde el 30 dic"]);
  });

  it("los R1: del 15 de febrero al 1 de marzo, si hay guardias y no se ha decidido", () => {
    const c = calendario({ guardias: [guardia("2027-02-20", false, 0)] });
    const el = (dia: string, x = c) => textos(x, mirada(dia));
    expect(el("2027-02-14")).toEqual([]);
    expect(el("2027-02-15")).toEqual(["Entran los R1 el 1 mar: decide las guardias"]);
    expect(el("2027-03-01")).toHaveLength(1);
    expect(el("2027-03-02")).toEqual([]);
    expect(el("2027-02-15", calendario({}))).toEqual([]);
    expect(el("2027-02-15", { ...c, agenda: { ...c.agenda, r1: { "2027": "rearmar" } } })).toEqual(
      [],
    );
  });

  it("el suplente de fuera con cirugías en días que no suple a nadie", () => {
    const de = (extra: Partial<AusenciaAgenda> = {}) => ({
      ...ausencia("a", "Dra. Nora Ficción", HOY, "2026-12-30"),
      suplente: { id: "x", nombre: "Dr. Suplente Prueba" },
      ...extra,
    });
    const con = (a: AusenciaAgenda) => ({
      ...calendario({
        ausencias: [a],
        cirugias: [cirugia("c1", "x", "2026-12-30"), cirugia("c2", "x", "2026-12-31")],
      }),
      deFuera: ["x"],
    });
    const c = con(de());
    expect(textos(c)).toEqual([
      expect.stringMatching(/ ya no tiene acceso y tiene cirugía el 31 dic$/),
    ]);
    expect(diaDelCalendario(c, TODAS_LAS_CAPAS, mirada(), "2026-12-30").alertas).toEqual([]);
    expect(diaDelCalendario(c, TODAS_LAS_CAPAS, mirada(), "2026-12-31").alertas).toHaveLength(1);
    // Se acortó la ausencia: también la del 30.
    expect(textos(con(de({ hasta: "2026-12-29" })))[0]).toContain("2 cirugías el 30 y 31 dic");
    expect(textos({ ...c, deFuera: [] })).toEqual([]);
    expect(textos(c, mirada(HOY, false))).toEqual([]);
  });

  it("a quien no es jefe no se le avisa nada", () => {
    const c = calendario({
      ausencias: [ausencia("a", "Dra. Nora Ficción", HOY, HOY)],
      guardias: [guardia("2027-02-15", true)],
    });
    expect(textos(c, mirada(HOY, false))).toEqual([]);
    expect(diaDelCalendario(c, TODAS_LAS_CAPAS, mirada(HOY, false), "2027-02-15").r1).toBeNull();
  });
});

describe("el recordatorio en el calendario", () => {
  it("cae el 15 de febrero, con la capa de guardias y si ese día hay guardia", () => {
    const c = calendario({
      guardias: [guardia("2027-02-15", false, 0)],
      r1: { "2027": "cambiar" },
    });
    const el = (x: Calendario, dia: string, guardias = true) =>
      diaDelCalendario(x, { ...TODAS_LAS_CAPAS, guardias }, mirada(), dia).r1;
    expect(el(c, "2027-02-15")).toEqual({ anio: 2027, decision: "cambiar" });
    expect(el({ ...c, agenda: { ...c.agenda, r1: {} } }, "2027-02-15")).toEqual({
      anio: 2027,
      decision: null,
    });
    expect(el(c, "2027-02-15", false)).toBeNull();
    expect(el(c, "2027-02-16")).toBeNull();
    expect(el(calendario({}), "2027-02-15")).toBeNull();
  });
});
