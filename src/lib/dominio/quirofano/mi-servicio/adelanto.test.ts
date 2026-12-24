import { describe, expect, it } from "vitest";
import {
  adelantoDeMover,
  adelantoDeProgramar,
  colaSinAdelantos,
  conAdelantos,
  versionAlMandar,
  type Adelanto,
} from "./adelanto";
import { confirmadas, cirugiasDelTurno } from "./fuera-de-turno";
import type { CirugiaMs, ColaMs, ItemColaMs, LecturaMiServicio, LugarMs, TurnoMs } from "./tipos";

const FECHA = "2027-01-05";
const horario = { papel0: 450, papel1: 840, P: 480, F: 810, S: 600, L: 330 };
const lugar = (salaId: string, espacio = 1, x: Partial<LugarMs> = {}): LugarMs => ({
  salaId,
  fecha: FECHA,
  turno: "matutino",
  espacio,
  ...x,
});
const cirugia = (id: string, salaId: string, espacio: number, dur = 120) =>
  ({
    programacionId: id,
    cirugiaId: `cx-${id}`,
    ref: { tipo: "cirugia", id: `cx-${id}` },
    version: 3,
    salaId,
    fecha: FECHA,
    turno: "matutino",
    espacio,
    duracionMin: dur,
    turnoCompleto: false,
    horaFija: false,
    inicioMin: 480,
    finMin: 480 + dur,
  }) as CirugiaMs;
const turno = (salaId: string, cs: CirugiaMs[] = [], abierto = true) => {
  const espacios = [1, 2].map((espacio) => ({
    espacio,
    extra: false,
    cirugia: cs.find((c) => c.espacio === espacio) ?? null,
    prestamo: null,
    bloqueo: null,
    inicioMin: null,
    finMin: null,
  }));
  return {
    salaId,
    fecha: FECHA,
    turno: "matutino",
    abierto,
    horario,
    espacios,
    turnoCompleto: false,
    quedanMin: 330 - cs.reduce((n, c) => n + c.duracionMin, 0),
    extraLibre: null,
    noRealizadas: [],
  } as unknown as TurnoMs;
};
const lectura = (...turnos: TurnoMs[]) =>
  ({
    dias: [FECHA],
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180, tiempoSalaMin: 120 },
    turnos,
    fueraDeTurno: [],
  }) as unknown as LecturaMiServicio;
/** «sala: espacio id guardando» de lo que se ve. */
const seVe = (l: LecturaMiServicio) =>
  l.turnos.map((t) =>
    t.espacios
      .filter((e) => e.cirugia)
      .map(
        (e) =>
          `${t.salaId}${e.espacio} ${e.cirugia!.programacionId}${e.cirugia!.guardando ? "…" : ""}`,
      )
      .join(),
  );
const confirmado = (a: Adelanto, version: number): Adelanto => ({ ...a, version });

describe("pintar por adelantado", () => {
  const a = cirugia("a", "s1", 1);
  const mover = adelantoDeMover("k", a, lugar("s2"));

  it("mover: una sola vez, en su lugar, y su turno de antes queda libre", () => {
    const l = conAdelantos(lectura(turno("s1", [a]), turno("s2")), [mover]);
    expect(seVe(l)).toEqual(["", "s21 a…"]);
    expect(l.turnos[0].quedanMin).toBe(330);
    expect(l.turnos[1].quedanMin).toBe(210);
    expect(l.turnos[1].espacios[0].cirugia).toMatchObject({ inicioMin: 480, finMin: 600 });
    // Ocupa el lugar, pero no cuenta como programada.
    expect(confirmadas(cirugiasDelTurno(l.turnos[1]))).toEqual([]);
  });

  it("una relectura a medio guardar que ya la trae no la duplica ni la quita", () => {
    const yaLlego = { ...a, ...lugar("s2"), version: 4 } as CirugiaMs;
    const l = lectura(turno("s1"), turno("s2", [yaLlego]));
    expect(seVe(conAdelantos(l, [mover]))).toEqual(["", "s21 a…"]);
    // Confirmada: manda la lectura.
    expect(seVe(conAdelantos(l, [confirmado(mover, 4)]))).toEqual(["", "s21 a"]);
    // Confirmada y la lectura aún es la de antes: sigue en su lugar, ya sin «Guardando».
    const vieja = lectura(turno("s1", [a]), turno("s2"));
    expect(seVe(conAdelantos(vieja, [confirmado(mover, 4)]))).toEqual(["", "s21 a"]);
    // Después de confirmada otro la movió: lo más nuevo gana.
    const otro = lectura(turno("s1", [{ ...a, version: 6 }]), turno("s2"));
    expect(seVe(conAdelantos(otro, [confirmado(mover, 4)]))).toEqual(["s11 a", ""]);
  });

  it("programar: sale de la cola; con la lectura nueva, la de la base", () => {
    const item = {
      ref: { tipo: "estancia", id: "e1" },
      paciente: {},
      protocolo: { completo: true, falta: [] },
    } as unknown as ItemColaMs;
    const p = adelantoDeProgramar("k", item, lugar("s1", 2), 90, "tyo");
    const l = conAdelantos(lectura(turno("s1", [a])), [p]);
    expect(seVe(l)).toEqual(["s11 a,s12 adelanto-k…"]);
    expect(l.turnos[0].espacios[1].cirugia).toMatchObject({ inicioMin: 600, finMin: 690 });
    const cola = { piso: [item], externa: [], suspendidas: [] } as ColaMs;
    expect(colaSinAdelantos(cola, [p]).piso).toEqual([]);
    expect(colaSinAdelantos(cola, [])).toBe(cola);
    const real = { ...cirugia("real", "s1", 2, 90), ref: { tipo: "estancia", id: "e1" } };
    expect(seVe(conAdelantos(lectura(turno("s1", [a, real as CirugiaMs])), [p]))).toEqual([
      "s11 a,s12 adelanto-k…",
    ]);
  });

  it("dos seguidas: la segunda toma el lugar que dejó la primera", () => {
    const b = cirugia("b", "s2", 2);
    const l = lectura(turno("s1", [a]), turno("s2", [b]));
    const otra = adelantoDeMover("k2", b, lugar("s1"));
    expect(seVe(conAdelantos(l, [mover, otra]))).toEqual(["s11 b…", "s21 a…"]);
    // La base rechazó la primera: regresa, y la segunda no se le encima.
    expect(seVe(conAdelantos(l, [otra]))).toEqual(["s11 a,s13 b…", ""]);
  });

  it("turno completo, turno lleno y lugar que ya no abre", () => {
    const entero = adelantoDeMover("k", a, lugar("s2", 1, { completo: true }));
    const l = conAdelantos(lectura(turno("s1", [a]), turno("s2")), [entero]);
    expect(l.turnos[1]).toMatchObject({ turnoCompleto: true });
    expect(l.turnos[1].espacios).toHaveLength(1);
    const cerrada = lectura(turno("s1", [a]), turno("s2", [], false));
    expect(seVe(conAdelantos(cerrada, [mover]))).toEqual(["s11 a", ""]);
    // A otra semana: solo se va de esta.
    const lejos = adelantoDeMover("k", a, { ...lugar("s2"), fecha: "2027-01-12" });
    expect(seVe(conAdelantos(lectura(turno("s1", [a])), [lejos]))).toEqual([""]);
  });

  it("la versión al mandar: la de ahora solo si sigue donde se tomó", () => {
    const l = (c: CirugiaMs) => lectura(turno("s1", [c]), turno("s2"));
    expect(versionAlMandar(a, l({ ...a, version: 5 }))).toBe(5);
    expect(versionAlMandar(a, l({ ...a, espacio: 2, version: 5 }))).toBe(3);
    expect(versionAlMandar(a, lectura())).toBe(3);
    expect(versionAlMandar(a, null)).toBe(3);
  });
});
