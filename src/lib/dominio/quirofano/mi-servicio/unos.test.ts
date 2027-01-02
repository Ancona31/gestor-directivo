import { describe, expect, it } from "vitest";
import type { CirugiaMs, ColaMs, ItemColaMs, LecturaMiServicio, TurnoMs } from "./tipos";
import { unirLoDeUnos, type LeidoDeUnos, type SemanaVista } from "./unos";

const DIAS = ["2027-01-04", "2027-01-05", "2027-01-06"];
const item = (id: string, mas: Partial<ItemColaMs> = {}) =>
  ({
    ref: { tipo: "estancia", id },
    posicion: null,
    detenido: null,
    diasEstancia: 1,
    relojHoras: null,
    paciente: { edad: 40 },
    ...mas,
  }) as unknown as ItemColaMs;
const cirugia = (id: string, fecha: string) => ({ cirugiaId: id, fecha }) as unknown as CirugiaMs;
const turno = (fecha: string, ids: string[], noRealizadas: string[] = []) =>
  ({
    fecha,
    espacios: ids.map((id) => ({ cirugia: cirugia(id, fecha) })),
    noRealizadas: noRealizadas.map((id) => cirugia(id, fecha)),
  }) as unknown as TurnoMs;
const lectura = (dias: string[], mas: Partial<LecturaMiServicio> = {}) =>
  ({
    lunes: DIAS[0],
    dias,
    hoy: DIAS[0],
    salas: [{ id: "s1" }],
    reglas: {},
    turnos: [],
    franjaColegiada: [],
    fueraDeTurno: [],
    festivos: {},
    publicados: {},
    generadoEn: "completa",
    ...mas,
  }) as unknown as LecturaMiServicio;
const semana = (l: LecturaMiServicio, mas: Partial<SemanaVista> = {}): SemanaVista => ({
  ...{ lectura: l, hojasImpresas: [], sinComoSale: [], sinIngresar: [] },
  ...mas,
});
const COLA: ColaMs = { piso: [], externa: [], suspendidas: [] };
const leido = (mas: Partial<LeidoDeUnos> = {}): LeidoDeUnos => ({
  ...{ hoy: DIAS[0], ids: [], cola: COLA, relojes: {}, semana: null },
  orden: { externa: [], suspendidas: [] },
  ...mas,
});
const ids = (l: readonly ItemColaMs[] | undefined) => l?.map((i) => i.ref.id);

describe("unir lo leído de unos cuantos", () => {
  const visto = { semana: semana(lectura(DIAS)) };

  it("Piso: el que cambió en su lugar, el que salió se quita y el reloj de los demás avanza", () => {
    const cola = {
      ...COLA,
      piso: [item("a", { relojHoras: 10 }), item("b", { diasEstancia: 9 }), item("c")],
    };
    const r = unirLoDeUnos(
      { ...visto, cola },
      leido({ ids: ["b", "c"], cola: { ...COLA, piso: [item("c", { diasEstancia: 20 })] } }),
    );
    expect(ids(r?.cola.piso)).toEqual(["c", "a"]);
    expect(r?.cola.piso[1].relojHoras).toBeNull();
    const conReloj = unirLoDeUnos({ ...visto, cola }, leido({ relojes: { a: 11 } }));
    expect(conReloj?.cola.piso[0]).toMatchObject({ ref: { id: "a" }, relojHoras: 11 });
  });

  it("externa y suspendidas van en el orden de la base; si no cuadra, hay que leer completo", () => {
    const cola = { ...COLA, externa: [item("a"), item("b")], suspendidas: [item("x")] };
    const nuevo = { ids: ["c"], cola: { ...COLA, externa: [item("c")] } };
    const orden = (externa: string[], suspendidas = ["x"]) => ({ orden: { externa, suspendidas } });
    const une = (o: object) => unirLoDeUnos({ ...visto, cola }, leido({ ...nuevo, ...o }));
    expect(ids(une(orden(["b", "c", "a"]))?.cola.externa)).toEqual(["b", "c", "a"]);
    expect(une(orden(["b", "c"])), "sobra uno").toBeNull();
    expect(une(orden(["a", "b", "c", "d"])), "falta uno").toBeNull();
    expect(une(orden(["a", "b", "c"], [])), "una suspendida que ya no").toBeNull();
  });

  it("la semana: solo cambian los días leídos, y lo de sus cirugías", () => {
    const antes = semana(
      lectura(DIAS, {
        turnos: [turno(DIAS[0], ["a"]), turno(DIAS[1], ["b"], ["n"]), turno(DIAS[2], ["c"])],
        fueraDeTurno: [cirugia("f", DIAS[1])],
        publicados: { [DIAS[0]]: "1", [DIAS[1]]: "1" },
      }),
      { sinComoSale: ["a", "b", "n", "f"], hojasImpresas: ["c"] },
    );
    const nueva = semana(
      lectura([DIAS[1]], {
        turnos: [turno(DIAS[1], ["d"])],
        generadoEn: "corta",
      }),
      { sinComoSale: ["d"] },
    );
    const s = unirLoDeUnos({ cola: COLA, semana: antes }, leido({ semana: nueva }))?.semana;
    expect(s?.lectura.turnos.map((t) => t.espacios[0].cirugia?.cirugiaId)).toEqual(["a", "d", "c"]);
    expect(s?.lectura.fueraDeTurno).toEqual([]);
    expect(s?.lectura.publicados).toEqual({ [DIAS[0]]: "1" });
    expect(s?.sinComoSale).toEqual(["a", "d"]);
    expect(s?.hojasImpresas).toEqual(["c"]);
    expect(s?.lectura.dias).toEqual(DIAS);
    expect(s?.lectura.generadoEn, "es de cuándo se leyó completa").toBe("completa");
  });

  it("sin días suyos, la semana queda tal cual", () => {
    const r = unirLoDeUnos({ ...visto, cola: COLA }, leido());
    expect(r?.semana).toBe(visto.semana);
  });

  it("cambió el día, las salas o las reglas: hay que leer completo", () => {
    const une = (r: Partial<LeidoDeUnos>) => unirLoDeUnos({ ...visto, cola: COLA }, leido(r));
    expect(une({ hoy: DIAS[1] })).toBeNull();
    expect(une({ semana: semana(lectura([DIAS[1]])) })).not.toBeNull();
    for (const cambio of [{ salas: [] }, { puedeProgramar: true }, { faseJunta: "cerrada" }])
      expect(une({ semana: semana(lectura([DIAS[1]], cambio as never)) })).toBeNull();
  });
});
