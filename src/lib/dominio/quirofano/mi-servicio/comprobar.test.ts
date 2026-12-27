import { describe, expect, it } from "vitest";
import { comprobar, comprobarCola, fechaParaComprobar, pistaDePaso } from "./comprobar";
import type { CirugiaMs, ColaMs, LecturaMiServicio, LugarMs, TurnoMs } from "./tipos";

const LUGAR: LugarMs = { salaId: "s1", fecha: "2027-01-05", turno: "matutino", espacio: 2 };

const cirugia = (id: string, x: Partial<CirugiaMs> = {}) =>
  ({
    programacionId: id,
    cirugiaId: `cx-${id}`,
    ref: { tipo: "estancia", id: `es-${id}` },
    duracionMin: 90,
    inicio: "i",
    fin: "f",
    turnoCompleto: false,
    ...x,
  }) as CirugiaMs;

const turno = (
  espacios: Partial<TurnoMs["espacios"][number]>[],
  x: Partial<TurnoMs> = {},
): TurnoMs =>
  ({
    salaId: "s1",
    fecha: "2027-01-05",
    turno: "matutino",
    espacios: espacios.map((e, i) => ({ espacio: i + 1, cirugia: null, prestamo: null, ...e })),
    noRealizadas: [],
    ...x,
  }) as unknown as TurnoMs;

const semana = (...turnos: TurnoMs[]) =>
  ({ turnos, fueraDeTurno: [] }) as unknown as LecturaMiServicio;
const cola = (...ids: string[]) =>
  ({
    piso: ids.map((id) => ({ ref: { tipo: "estancia", id } })),
    externa: [],
    suspendidas: [],
  }) as unknown as ColaMs;

describe("comprobar: ¿quedó lo que se mandó guardar?", () => {
  it("mover: solo si está justo donde se pidió", () => {
    const op = { op: "mover", programacionId: "a", lugar: LUGAR } as const;
    const a = cirugia("a");
    expect(comprobar(op, null, semana(turno([{}, { cirugia: a }])))).toEqual({
      quedo: "si",
      datos: { programacionId: "a", inicio: "i", fin: "f" },
    });
    expect(comprobar(op, null, semana(turno([{ cirugia: a }, {}]))).quedo).toBe("no");
    expect(comprobar(op, null, semana(turno([{}, { cirugia: cirugia("b") }]))).quedo).toBe("no");
    expect(comprobar(op, null, semana()).quedo).toBe("no");
  });

  it("mover a turno completo o quitarlo: cuenta lo marcado, no solo el espacio", () => {
    const completo = { ...LUGAR, espacio: 1, completo: true };
    const op = { op: "mover", programacionId: "a", lugar: completo } as const;
    const con = (turnoCompleto: boolean) =>
      semana(turno([{ cirugia: cirugia("a", { turnoCompleto }) }]));
    expect(comprobar(op, null, con(true)).quedo).toBe("si");
    expect(comprobar(op, null, con(false)).quedo).toBe("no");
    const quitar = { ...op, lugar: { ...completo, completo: false } };
    expect(comprobar(quitar, null, con(true)).quedo).toBe("no");
    expect(comprobar(quitar, null, con(false)).quedo).toBe("si");
  });

  it("programar: la reconoce por su estancia o por su cirugía y da su programación", () => {
    const l = semana(turno([{}, { cirugia: cirugia("a") }]));
    for (const ref of [
      { tipo: "estancia", id: "es-a" },
      { tipo: "cirugia", id: "cx-a" },
    ] as const)
      expect(
        comprobar({ op: "programar", ref, lugar: LUGAR, duracionMin: 90 }, null, l),
      ).toMatchObject({ quedo: "si", datos: { programacionId: "a" } });
    const otra = { tipo: "cirugia", id: "cx-z" } as const;
    expect(
      comprobar({ op: "programar", ref: otra, lugar: LUGAR, duracionMin: 90 }, null, l).quedo,
    ).toBe("no");
  });

  it("ordenar: todas, en ese orden", () => {
    const l = semana(turno([{ cirugia: cirugia("b") }, { cirugia: cirugia("a") }]));
    const op = { op: "ordenarTurno", salaId: "s1", fecha: LUGAR.fecha, turno: "matutino" } as const;
    expect(comprobar({ ...op, orden: ["b", "a"] }, null, l).quedo).toBe("si");
    expect(comprobar({ ...op, orden: ["a", "b"] }, null, l).quedo).toBe("no");
  });

  it("desprogramar: que ya no esté no basta (otro pudo moverla); tiene que estar en la cola", () => {
    const op = { op: "desprogramar", programacionId: "a" } as const;
    const antes = semana(turno([{ cirugia: cirugia("a") }]));
    expect(comprobar(op, antes, antes, cola("es-a")).quedo).toBe("no");
    expect(comprobar(op, antes, semana(), cola("es-a")).quedo).toBe("si");
    expect(comprobar(op, antes, semana(), cola("es-z")).quedo).toBe("no_se_sabe");
    expect(comprobar(op, antes, semana(), null).quedo).toBe("no_se_sabe");
    // La que se había reprogramado queda en Suspendidas.
    const enSuspendidas = {
      piso: [],
      externa: [],
      suspendidas: [{ ref: { tipo: "cirugia", id: "cx-a" } }],
    } as unknown as ColaMs;
    const externa = semana(
      turno([{ cirugia: { ...cirugia("a"), ref: { tipo: "cirugia", id: "cx-a" } } as never }]),
    );
    expect(comprobar(op, externa, semana(), enSuspendidas)).toMatchObject({
      quedo: "si",
      datos: { suspendida: true, cirugiaId: "cx-a" },
    });
    // Deshacer una de otra semana: se sabe por el paso.
    const pista = pistaDePaso({
      tipo: "programar",
      programacionId: "a",
      ref: { tipo: "estancia", id: "es-a" },
      lugar: LUGAR,
      duracionMin: 90,
    });
    expect(fechaParaComprobar(op, semana(), pista)).toBe(LUGAR.fecha);
    expect(fechaParaComprobar(op, semana())).toBeNull();
    expect(comprobar(op, semana(), semana(), cola("es-a"), pista).quedo).toBe("si");
  });

  it("datos de la ficha: los tres iguales, con las notas como las guarda la base", () => {
    const c = cirugia("a", {
      cirujanoId: "m1",
      sangre: { paquetes: 2, tipo: "O-" },
      notas: "Torre",
    });
    const l = semana(turno([{ cirugia: c }]));
    const op = {
      op: "datos",
      programacionId: "a",
      cirujanoId: "m1",
      sangre: { paquetes: 2, tipo: "O-" },
      notas: " Torre ",
    } as const;
    expect(comprobar(op, null, l).quedo).toBe("si");
    expect(comprobar({ ...op, cirujanoId: null }, null, l).quedo).toBe("no");
    expect(comprobar({ ...op, sangre: null }, null, l).quedo).toBe("no");
    expect(comprobar({ ...op, sangre: { paquetes: 2, tipo: "O+" } }, null, l).quedo).toBe("no");
    expect(comprobar({ ...op, notas: "" }, null, l).quedo).toBe("no");
    expect(comprobar(op, null, semana()).quedo).toBe("no_se_sabe");
    const sin = semana(turno([{ cirugia: cirugia("a") }]));
    const nada = { ...op, cirujanoId: null, sangre: null, notas: "" };
    expect(comprobar(nada, null, sin).quedo).toBe("si");
    // Otra persona cambió la sangre a la vez: lo que tocó esta (las notas) sí quedó.
    const soloNotas = { ...op, sangre: null, tocados: ["notas"] } as const;
    expect(comprobar(soloNotas, null, l).quedo).toBe("si");
    expect(comprobar({ ...soloNotas, notas: "Otra" }, null, l).quedo).toBe("no");
  });

  it("cola a mano: las que siguen, en ese orden; sin ids, el sugerido", () => {
    const con = (x: Record<string, number | null>) =>
      ({
        piso: Object.entries(x).map(([id, posicion]) => ({ ref: { id }, posicion })),
        externa: [],
        suspendidas: [],
      }) as unknown as ColaMs;
    const op = { cola: "piso", ids: ["b", "a", "z"] } as const;
    expect(comprobarCola(op, con({ b: 1, a: 2, c: null })).quedo).toBe("si");
    expect(comprobarCola(op, con({ a: 1, b: 2, c: null })).quedo).toBe("no");
    expect(comprobarCola(op, con({ a: null, b: null })).quedo).toBe("no");
    expect(comprobarCola({ cola: "piso", ids: [] }, con({ a: null })).quedo).toBe("si");
    expect(comprobarCola({ cola: "piso", ids: [] }, con({ a: 1 })).quedo).toBe("no");
  });

  it("tiempo de sala, prestar y recuperar", () => {
    const l = semana(turno([{ cirugia: cirugia("a") }]));
    const dur = { op: "duracion", programacionId: "a" } as const;
    expect(comprobar({ ...dur, duracionMin: 90 }, l, l).quedo).toBe("si");
    expect(comprobar({ ...dur, duracionMin: 105 }, l, l).quedo).toBe("no");
    expect(comprobar({ ...dur, duracionMin: 90 }, l, semana()).quedo).toBe("no_se_sabe");

    const k = (id: string) =>
      ({ id, turnoCompleto: false }) as TurnoMs["espacios"][number]["prestamo"];
    const antes = semana(turno([{ prestamo: k("k1") }, {}]));
    const ahora = semana(turno([{ prestamo: k("k1") }, { prestamo: k("k2") }]));
    const lugar = {
      salaId: "s1",
      fecha: LUGAR.fecha,
      turno: "matutino",
      espacio: 2,
      completo: false,
    } as const;
    expect(comprobar({ op: "prestar", ...lugar }, antes, ahora)).toMatchObject({
      quedo: "si",
      datos: { prestamoId: "k2" },
    });
    expect(comprobar({ op: "prestar", ...lugar }, antes, antes).quedo).toBe("no");
    // Se prestó otro espacio del turno: el pedido no quedó.
    expect(
      comprobar({ op: "prestar", ...lugar, espacio: 1 }, semana(turno([{}, {}])), ahora),
    ).toMatchObject({
      datos: { prestamoId: "k1" },
    });
    expect(comprobar({ op: "prestar", ...lugar, espacio: 1 }, antes, ahora).quedo).toBe("no");
    expect(comprobar({ op: "prestar", ...lugar }, null, ahora).quedo).toBe("no_se_sabe");
    expect(comprobar({ op: "recuperar", prestamoId: "k1" }, antes, antes).quedo).toBe("no");
    expect(comprobar({ op: "recuperar", prestamoId: "k1" }, antes, semana()).quedo).toBe("si");
  });
});
