import { describe, expect, it } from "vitest";
import { minutoDeHora, TURNOS_DE_FABRICA } from "../tiempo";
import { VIGENCIAS_DE_FABRICA } from "../vigencias";
import { disposicionDia } from "./disposicion-dia";
import type { CirugiaTablero, ContextoTablero, SalaTablero } from "./tipos";

const ctx: ContextoTablero = {
  hoy: "2026-12-10",
  turnos: TURNOS_DE_FABRICA,
  preparacionMin: 45,
  festivos: {},
  vigencias: VIGENCIAS_DE_FABRICA,
  esperaDiasHabiles: 20,
  prolongadaDias: 100,
  puedeProgramar: true,
  cirujanos: [],
  desde: "2026-12-01",
  hasta: "2027-01-31",
  servicio: "Ortopedia",
};
const S1: SalaTablero = {
  id: "s1",
  nombre: "Sala 1",
  turnos: ["matutino", "vespertino", "nocturno"],
  finDeSemana: true,
};
const S2: SalaTablero = { id: "s2", nombre: "Sala 2", turnos: ["matutino"], finDeSemana: false };

let n = 0;
const cir = (fecha: string, sala: string, hora: string, dur: number): CirugiaTablero => ({
  id: `c${++n}`,
  salaId: sala,
  fecha,
  inicioMin: minutoDeHora(hora),
  duracionMin: dur,
  estado: "programada",
  origen: "piso",
  paciente: `Paciente ${n}`,
  edad: 40,
  nss: "",
  agregado: "",
  diagnostico: "Dx",
  diagnosticoCie10: "",
  procedimiento: "Op",
  procedimientoCie9: "",
  cirujano: "",
  version: 1,
});

describe("vista Día con las horas", () => {
  it("corta en las horas en punto y en cada cirugía; cada pieza va de su inicio a su fin", () => {
    const a = cir("2026-12-14", "s1", "08:00", 150);
    const b = cir("2026-12-14", "s1", "11:15", 90);
    const [mat] = disposicionDia(ctx, [S1], [a, b], "2026-12-14");
    expect(mat.turno).toBe("matutino");
    const m = (x: number) => mat.cortes[x];
    // 08:00 … 14:00 cada hora, más 10:30 (fin de a), 11:15 y 12:45 (b) y el hueco libre que
    // queda tras la preparación (13:30).
    expect(mat.cortes).toEqual(
      [
        "08:00",
        "09:00",
        "10:00",
        "10:30",
        "11:00",
        "11:15",
        "12:00",
        "12:45",
        "13:00",
        "13:30",
        "14:00",
      ].map(minutoDeHora),
    );
    const g = mat.salas[0].grupos;
    const deA = g.find((x) =>
      x.elementos.some((e) => e.tipo === "cirugia" && e.cirugia.id === a.id),
    )!;
    expect([m(deA.desde), m(deA.hasta)]).toEqual([minutoDeHora("08:00"), minutoDeHora("10:30")]);
    const deB = g.find((x) =>
      x.elementos.some((e) => e.tipo === "cirugia" && e.cirugia.id === b.id),
    )!;
    expect([m(deB.desde), m(deB.hasta)]).toEqual([minutoDeHora("11:15"), minutoDeHora("12:45")]);
    // Las horas a la izquierda: solo las en punto (y el inicio del turno).
    expect(mat.horas.map(m)).toEqual(
      ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"].map(minutoDeHora),
    );
    // Nada se cruza: cada grupo empieza donde (o después de donde) acaba el anterior.
    for (let i = 1; i < g.length; i++) expect(g[i].desde).toBeGreaterThanOrEqual(g[i - 1].hasta);
  });

  it("tres cirugías en un turno, sin cruzarse; la sala sin ese turno queda sin ventana", () => {
    const L = [
      cir("2026-12-14", "s1", "14:00", 90),
      cir("2026-12-14", "s1", "16:15", 60),
      cir("2026-12-14", "s1", "18:00", 120),
    ];
    const secciones = disposicionDia(ctx, [S1, S2], L, "2026-12-14");
    const ves = secciones.find((s) => s.turno === "vespertino")!;
    expect(ves.salas.find((s) => s.salaId === "s2")!.ventana).toBeNull();
    const g = ves.salas.find((s) => s.salaId === "s1")!.grupos;
    expect(g.filter((x) => x.elementos[0].tipo === "cirugia")).toHaveLength(3);
    for (let i = 1; i < g.length; i++) expect(g[i].desde).toBeGreaterThanOrEqual(g[i - 1].hasta);
  });

  it("dos que se cruzan en la misma sala se apilan en un solo grupo", () => {
    const a = cir("2026-12-14", "s1", "08:00", 120);
    const b = cir("2026-12-14", "s1", "09:00", 60);
    const [mat] = disposicionDia(ctx, [S1], [a, b], "2026-12-14");
    const conCirugias = mat.salas[0].grupos.filter((x) =>
      x.elementos.some((e) => e.tipo === "cirugia"),
    );
    expect(conCirugias).toHaveLength(1);
    expect(conCirugias[0].elementos).toHaveLength(2);
  });

  it("un día que ya pasó no muestra huecos; hoy sí", () => {
    const pasado = disposicionDia(ctx, [S1], [], "2026-12-09");
    expect(pasado.flatMap((s) => s.salas.flatMap((x) => x.grupos))).toHaveLength(0);
    const hoy = disposicionDia(ctx, [S1], [], "2026-12-10");
    expect(hoy.flatMap((s) => s.salas.flatMap((x) => x.grupos)).length).toBeGreaterThan(0);
  });
});
