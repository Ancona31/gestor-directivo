import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cambio, Clase, Desde, Hasta } from "./cursor";
import { juntarHasta, trae } from "./cursor";
import { crearVigia, TIEMPOS, type Puente } from "./desde";
import type { FiltroQuirofano } from "./filtro-quirofano";
import { mirarLectura } from "./lectura-por-cambios";
import {
  alAterrizarQuirofano,
  mirarPantalla,
  mirarQuirofano,
  type ReleerUnos,
} from "./pantalla-por-cambios";
import {
  CLASES_DE,
  DE_TODO_EL_HOSPITAL,
  pacientesDe,
  loQueNoTraen,
  renglonesDe,
  type PantallaQueMira,
} from "./por-cambios";

const YO = "0b0e0a0c-0000-4000-8000-000000000001";
const OTRO = "0b0e0a0c-0000-4000-8000-000000000002";
const P1 = "0b0e0a0c-0000-4000-8000-0000000000a1";
const P2 = "0b0e0a0c-0000-4000-8000-0000000000a2";
const en = (tx: number) => `${"a".repeat(16)}.${tx + 1}:${tx + 1}:`;
const cambio = (clase: Clase, sujeto: string | null = P1): Cambio => ({ clase, sujeto, dia: null });
const pasa = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** La base y la vigía de la pestaña. */
function pestana() {
  const libreta: { tx: number; cambio: Cambio }[] = [];
  let ahora = 10;
  const preguntar = vi.fn(async (cursor: string | null): Promise<Desde> => {
    const desde = cursor === null ? null : Number(/:(\d+):$/.exec(cursor)![1]);
    return {
      acceso: true,
      cursor: en(ahora),
      cambios: desde === null ? "todo" : libreta.filter((l) => l.tx >= desde).map((l) => l.cambio),
    };
  });
  const vigia = crearVigia({ visible: () => true, preguntar, azar: () => 0.5 });
  vigia.estado(true);
  return {
    vigia,
    preguntar,
    base: () => en(ahora),
    /** Alguien guarda. `avisa`: false si su aviso se pierde. */
    async guarda(cambios: Cambio[], { por = OTRO, avisa = true } = {}) {
      ahora += 1;
      libreta.push(...cambios.map((c) => ({ tx: ahora, cambio: c })));
      if (avisa) vigia.aviso({ tx: `${ahora}`, por, cambios });
      await pasa(avisa ? 400 : 0);
    },
  };
}

function abrir(
  p: ReturnType<typeof pestana>,
  pantalla: PantallaQueMira,
  filtro?: (pasar: (e: string | null, propio: boolean) => void) => FiltroQuirofano,
  releerSolo?: (estancias: ReadonlySet<string>, hasta: Hasta) => Promise<boolean> | null,
) {
  const s = { pintada: p.base() as string | null, seguro: true, guardando: false };
  const releer = vi.fn();
  const cambiaron = vi.fn<(lote: unknown, hasta: Hasta) => void>();
  const suya = mirarPantalla({
    pantalla,
    pintada: () => s.pintada,
    seguro: () => s.seguro,
    guardando: () => s.guardando,
    yo: YO,
    releer,
    cambiaron,
    releerSolo,
    filtro,
    mirar: p.vigia.mirar,
  });
  return {
    s,
    releer,
    cambiaron,
    suya,
    /** Llega la lectura de la página. */
    aterriza() {
      s.pintada = p.base();
      suya.pintadaNueva();
      suya.refrescoTermino();
    },
  };
}

/** La tabla de la propuesta (§4) con las correcciones de Piso: lo que cada pantalla no puede dejar de oír. */
describe("qué relee cada pantalla", () => {
  const casos: [PantallaQueMira, Clase[], Clase[]][] = [
    [
      "censo",
      ["paciente", "pendiente", "tarea", "estudio", "persona", "guardia", "tratante", "ajuste"],
      ["pase", "cirugia", "junta", "sala", "catalogo_material"],
    ],
    [
      "hoy",
      ["paciente", "pendiente", "tarea", "pase", "guardia", "tratante", "persona", "ajuste"],
      ["cirugia", "junta", "sala", "acceso"],
    ],
    [
      "pase",
      [
        "paciente",
        "pendiente",
        "tarea",
        "pase",
        "estudio",
        "material",
        "guardia",
        "tratante",
        "ajuste",
      ],
      ["cirugia", "junta", "sala", "atencion"],
    ],
    [
      "pendientes",
      ["pendiente", "tarea", "paciente", "estudio", "guardia", "tratante", "ajuste"],
      ["pase", "cirugia", "junta", "sala"],
    ],
    [
      "todas",
      ["paciente", "persona", "acceso", "guardia", "tratante", "atencion", "material"],
      ["cirugia", "junta", "sala", "aviso"],
    ],
  ];
  it.each(casos)("%s", async (pantalla, suyas, ajenas) => {
    const p = pestana();
    const v = abrir(p, pantalla);
    await pasa(0);
    for (const clase of ajenas) await p.guarda([cambio(clase)]);
    expect(v.releer).not.toHaveBeenCalled();
    for (const [i, clase] of suyas.entries()) {
      await p.guarda([cambio(clase)]);
      expect(v.releer, clase).toHaveBeenCalledTimes(i + 1);
      v.aterriza();
    }
  });

  it.each(["miServicio", "mesa", "oficial", "configuracionQuirofano", "ciclo"] as const)(
    "%s no se relee con un pendiente que no enseña",
    async (pantalla) => {
      const p = pestana();
      const v = abrir(p, pantalla);
      await pasa(0);
      await p.guarda([cambio("tarea")]);
      expect(v.releer).not.toHaveBeenCalled();
      await p.guarda([cambio("tarea"), cambio("cirugia")]);
      expect(v.releer).toHaveBeenCalledTimes(1);
    },
  );

  it("otro servicio del hospital mueve una cirugía, una sala o la junta: nada del piso se relee", async () => {
    const deQuirofano: PantallaQueMira[] = [
      "miServicio",
      "cirujanos",
      "mesa",
      "oficial",
      "configuracionQuirofano",
      "ciclo",
      "franjaOficial",
    ];
    for (const pantalla of Object.keys(CLASES_DE) as PantallaQueMira[]) {
      if (deQuirofano.includes(pantalla)) continue;
      const p = pestana();
      const v = abrir(p, pantalla);
      await pasa(0);
      for (const clase of DE_TODO_EL_HOSPITAL) await p.guarda([cambio(clase)]);
      expect(v.releer, pantalla).not.toHaveBeenCalled();
      expect(v.cambiaron, pantalla).not.toHaveBeenCalled();
      p.vigia.cancelar();
    }
  });

  it("si el aviso se pierde o el teléfono se durmió, lo halla la pregunta", async () => {
    const p = pestana();
    const v = abrir(p, "censo");
    await pasa(0);
    await p.guarda([cambio("pendiente")], { avisa: false });
    expect(v.releer).not.toHaveBeenCalled();
    p.vigia.revisar();
    await pasa(0);
    expect(v.releer).toHaveBeenCalledTimes(1);
  });

  it("lo que llegó incompleto se vuelve a pedir, sin prisa", async () => {
    const p = pestana();
    const v = abrir(p, "censo");
    await pasa(0);
    v.s.pintada = "lectura-incompleta";
    v.suya.pintadaNueva();
    await pasa(TIEMPOS.sinCanal);
    expect(v.releer).toHaveBeenCalledTimes(1);
  });
});

describe("lo que se lee por paciente", () => {
  it("oye el pase del paciente aunque la página (el censo) no lo mire, y solo el suyo", async () => {
    const p = pestana();
    const v = abrir(p, "censo");
    await pasa(0);
    await p.guarda([cambio("pase")]);
    expect(v.releer).not.toHaveBeenCalled();
    expect(v.cambiaron).toHaveBeenCalledWith(new Set([P1]), { tx: ["11"], cursor: null });
    await p.guarda([cambio("guardia", null)]);
    expect(v.cambiaron).toHaveBeenCalledTimes(1);
  });

  it("la que ya trae ese guardado no se repite; la de antes, sí", async () => {
    const p = pestana();
    const v = abrir(p, "censo");
    await pasa(0);
    await p.guarda([cambio("pendiente")]);
    const [, hasta] = v.cambiaron.mock.calls[0];
    expect([trae(en(10), hasta), trae(en(11), hasta), trae(null, hasta)]).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("no lo repite en cada pregunta si nadie más cambió nada", async () => {
    const p = pestana();
    const v = abrir(p, "censo");
    await pasa(0);
    await p.guarda([cambio("paciente")]);
    v.aterriza();
    await pasa(TIEMPOS.conCanal * 1.2);
    const veces = v.cambiaron.mock.calls.length;
    // La pregunta lo repite a lo más una vez, con hasta dónde debe llegar lo leído.
    expect(veces).toBeLessThanOrEqual(2);
    await pasa(TIEMPOS.conCanal * 5);
    expect(v.cambiaron.mock.calls.length).toBe(veces);
  });

  it("dos cambios que se pintan juntos piden lo de los dos", () => {
    const a = { tx: ["11"], cursor: null };
    expect(juntarHasta(a, { tx: ["12"], cursor: en(10) })).toEqual({
      tx: ["11", "12"],
      cursor: en(10),
    });
    expect(juntarHasta("huella de antes", a)).toBe(a);
    expect(
      juntarHasta(
        { tx: Array.from({ length: 50 }, (_, i) => `${i + 1}`), cursor: null },
        { tx: ["99"], cursor: null },
      ),
    ).toBeNull();
  });

  it("sin paciente, o todo: los de todos", () => {
    expect(pacientesDe([cambio("paciente", null), cambio("pendiente")])).toBe("todos");
    expect(pacientesDe("todo")).toBe("todos");
    expect(pacientesDe([cambio("guardia", null), cambio("pendiente", P2)])).toEqual(new Set([P2]));
  });
});

describe("el censo que lee solo a quien cambió", () => {
  const abrirCenso = async (...contesta: (boolean | null | "nunca")[]) => {
    const p = pestana();
    const solo = vi.fn<(e: ReadonlySet<string>, h: Hasta) => Promise<boolean> | null>(() => {
      const r = contesta.shift() ?? true;
      return r === "nunca" ? new Promise<boolean>(() => undefined) : Promise.resolve(r);
    });
    const v = abrir(p, "censo", undefined, solo);
    await pasa(0);
    return { p, v, solo };
  };

  it("un paciente: se lee él y no la página, hasta ese guardado; el siguiente, igual", async () => {
    const { p, v, solo } = await abrirCenso();
    await p.guarda([cambio("paciente"), cambio("pendiente", P2)]);
    expect(solo.mock.calls).toEqual([[new Set([P1, P2]), { tx: ["11"], cursor: null }]]);
    await p.guarda([cambio("pendiente")]);
    expect(solo).toHaveBeenCalledTimes(2);
    expect(solo.mock.calls[1][0]).toEqual(new Set([P1]));
    // La pregunta de cada minuto lo nombra una vez más (no dice en qué guardado); el censo ya lo tiene (`yaLeidos`).
    await pasa(TIEMPOS.conCanal * 5);
    expect(solo).toHaveBeenCalledTimes(3);
    expect(solo.mock.calls[2][1]).toEqual({ tx: [], cursor: p.base() });
    expect(v.releer).not.toHaveBeenCalled();
    expect(await v.suya.comparar()).toBe("igual");
  });

  it("cambió otra cosa, o no dice de quién: la página", async () => {
    const { p, v, solo } = await abrirCenso();
    const casos = (["ajuste", "persona", "paciente", "tratante"] as const).map((c) => [
      cambio(c, null),
    ]);
    for (const [i, c] of casos.entries()) {
      await p.guarda([cambio("pendiente"), ...c]);
      expect(v.releer).toHaveBeenCalledTimes(i + 1);
      v.aterriza();
    }
    expect(solo).not.toHaveBeenCalled();
  });

  it("el que entra, con su turno de tratante: solo él", async () => {
    const { p, v, solo } = await abrirCenso();
    await p.guarda([cambio("paciente"), cambio("pendiente"), cambio("tratante")]);
    expect(solo.mock.calls.map(([quienes]) => quienes)).toEqual([new Set([P1])]);
    expect(v.releer).not.toHaveBeenCalled();
  });

  it("la guardia no sale en ningún renglón: sola se lee sin ninguno, y con un paciente, solo él", async () => {
    const { p, v, solo } = await abrirCenso();
    await p.guarda([cambio("guardia", null)]);
    await p.guarda([cambio("guardia", null), cambio("pendiente")]);
    expect(solo.mock.calls.map(([quienes]) => quienes)).toEqual([new Set(), new Set([P1])]);
    expect(v.releer).not.toHaveBeenCalled();
  });

  it("no se pudo o no alcanzó: la página, enseguida", async () => {
    const { p, v, solo } = await abrirCenso(false);
    await p.guarda([cambio("paciente")]);
    expect(solo).toHaveBeenCalledTimes(1);
    expect(v.releer).toHaveBeenCalledTimes(1);
    v.aterriza();
    await pasa(TIEMPOS.conCanal * 2);
    expect(v.releer).toHaveBeenCalledTimes(1);
  });

  it("lo que cambia mientras lee no se pierde", async () => {
    const { p, v, solo } = await abrirCenso();
    let listo: (b: boolean) => void = () => undefined;
    solo.mockImplementationOnce(() => new Promise((f) => (listo = f)));
    await p.guarda([cambio("paciente")]);
    await p.guarda([cambio("paciente")]);
    expect(solo).toHaveBeenCalledTimes(1);
    expect(await v.suya.comparar()).toBe("cambio");
    listo(true);
    await pasa(0);
    expect(solo).toHaveBeenCalledTimes(2);
    expect(solo.mock.calls[1][1]).toEqual({ tx: ["12"], cursor: null });
  });

  it("si no contesta se vuelve a pedir; lo que llegue tarde ya no cuenta", async () => {
    const { p, solo } = await abrirCenso("nunca");
    await p.guarda([cambio("paciente")]);
    await pasa(TIEMPOS.lecturaMaxima + TIEMPOS.sinCanal + 1);
    expect(solo).toHaveBeenCalledTimes(2);
  });

  it("al salir de la pantalla no relee nada", async () => {
    const { p, v, solo } = await abrirCenso();
    let listo: (b: boolean) => void = () => undefined;
    solo.mockImplementationOnce(() => new Promise((f) => (listo = f)));
    await p.guarda([cambio("paciente")]);
    v.suya.cancelar();
    listo(false);
    await pasa(0);
    expect(v.releer).not.toHaveBeenCalled();
  });
});

describe("en Quirófano", () => {
  it("un paciente que ahí no sale no la relee; si el filtro dice que sí, se relee", async () => {
    const p = pestana();
    let pasar: (e: string | null, propio: boolean) => void = () => undefined;
    const filtro = { aviso: vi.fn(), pintado: vi.fn(), cancelar: vi.fn() };
    const v = abrir(p, "pase", (f) => {
      pasar = f;
      return filtro;
    });
    await pasa(0);
    await p.guarda([cambio("pendiente"), cambio("sala", null)]);
    expect(filtro.aviso).toHaveBeenCalledExactlyOnceWith(P1, false);
    expect(v.releer).not.toHaveBeenCalled();
    pasar(P1, false);
    await pasa(400);
    expect(v.releer).toHaveBeenCalledTimes(1);
  });
});

/** Una pantalla de Quirófano que lee su página ella misma. */
function abrirQuirofano(
  p: ReturnType<typeof pestana>,
  pantalla: PantallaQueMira,
  aparte = false,
  filtro?: Parameters<typeof abrir>[2],
  releerUnos?: ReleerUnos,
) {
  const s = { pintada: p.base() as string | null };
  const releer = vi.fn();
  const suya = mirarQuirofano(
    {
      pantalla,
      pintada: () => s.pintada,
      seguro: () => true,
      guardando: () => false,
      yo: YO,
      releer,
      releerUnos,
      filtro,
      mirar: p.vigia.mirar,
    },
    { aparte },
  );
  return {
    s,
    releer,
    suya,
    aterriza() {
      s.pintada = p.base();
      suya.pintadaNueva();
      suya.refrescoTermino();
    },
  };
}

describe("una pantalla de Quirófano que lee por el registro", () => {
  it("relee ella sola, también lo del piso; el marco no repite, y sigue diciendo de quién cambió", async () => {
    const p = pestana();
    const marco = abrir(p, "quirofano");
    const q = abrirQuirofano(p, "miServicio");
    await pasa(0);
    for (const clase of ["cirugia", "sala", "junta", "pendiente", "guardia", "ajuste"] as const) {
      q.releer.mockClear();
      await p.guarda([cambio(clase)]);
      expect([clase, q.releer.mock.calls.length]).toEqual([clase, 1]);
      q.aterriza();
      await pasa(0);
    }
    expect(marco.releer).not.toHaveBeenCalled();
    expect(marco.cambiaron).toHaveBeenCalledTimes(1);
    expect(marco.cambiaron.mock.calls[0][0]).toEqual(new Set([P1]));
    // Nada quedó debiéndose en el marco: con el tiempo, tampoco.
    await pasa(TIEMPOS.conCanal * 3);
    expect(marco.releer).not.toHaveBeenCalled();
    marco.suya.cancelar();
    q.suya.cancelar();
  });

  it("al irse, el marco vuelve a leer lo suyo", async () => {
    const p = pestana();
    const marco = abrir(p, "quirofano");
    const q = abrirQuirofano(p, "miServicio");
    await pasa(0);
    q.suya.cancelar();
    await p.guarda([cambio("guardia", null)]);
    expect(marco.releer).toHaveBeenCalledTimes(1);
    marco.suya.cancelar();
  });

  it("la que mira solo una parte no calla al marco", async () => {
    const p = pestana();
    const marco = abrir(p, "quirofano");
    const q = abrirQuirofano(p, "cirujanos", true);
    await pasa(0);
    await p.guarda([cambio("guardia", null)]);
    expect(marco.releer).toHaveBeenCalledTimes(1);
    expect(q.releer).not.toHaveBeenCalled();
    await p.guarda([cambio("persona", null)]);
    expect(q.releer).toHaveBeenCalledTimes(1);
    marco.suya.cancelar();
    q.suya.cancelar();
  });

  it("la configuración no relee por un paciente; el encabezado de la junta, solo por lo suyo", async () => {
    const p = pestana();
    const c = abrirQuirofano(p, "configuracionQuirofano");
    const e = abrirQuirofano(p, "ciclo", true);
    await pasa(0);
    await p.guarda([cambio("paciente"), cambio("pendiente"), cambio("material"), cambio("aviso")]);
    expect(c.releer).not.toHaveBeenCalled();
    expect(e.releer).not.toHaveBeenCalled();
    await p.guarda([cambio("ajuste", null)]);
    expect(c.releer).toHaveBeenCalledTimes(1);
    expect(e.releer).not.toHaveBeenCalled();
    c.suya.cancelar();
    e.suya.cancelar();
  });

  it("un paciente que no sale en ella no la relee; su cirugía, sí", async () => {
    const p = pestana();
    const filtro = (pasar: (e: string | null, propio: boolean) => void): FiltroQuirofano => ({
      aviso: (e, propio) => (e === P1 ? pasar(e, propio) : undefined),
      pintado: () => {},
      cancelar: () => {},
    });
    const q = abrirQuirofano(p, "mesa", false, filtro);
    await pasa(0);
    await p.guarda([cambio("paciente", P2)]);
    expect(q.releer).not.toHaveBeenCalled();
    await p.guarda([cambio("paciente", P2), cambio("cirugia", P2)]);
    expect(q.releer).toHaveBeenCalledTimes(1);
    q.aterriza();
    await p.guarda([cambio("paciente", P1)]);
    expect(q.releer).toHaveBeenCalledTimes(2);
    q.suya.cancelar();
  });

  it("volver a la pestaña la relee aunque nadie haya guardado, y dice cuándo aterriza", async () => {
    const p = pestana();
    const q = abrirQuirofano(p, "miServicio");
    const llego = vi.fn();
    const dejar = alAterrizarQuirofano(llego);
    await pasa(0);
    q.suya.releer();
    await pasa(1_000);
    expect(q.releer).toHaveBeenCalledTimes(1);
    q.aterriza();
    expect(llego).toHaveBeenCalledTimes(1);
    dejar();
    await pasa(TIEMPOS.conCanal * 2);
    expect(q.releer).toHaveBeenCalledTimes(1);
    q.suya.cancelar();
  });
});

describe("Mi servicio lee solo a quienes cambiaron", () => {
  const abrirMs = async (contesta: boolean | null | Puente) => {
    const p = pestana();
    const unos = vi.fn<ReleerUnos>(() => (contesta === null ? null : Promise.resolve(contesta)));
    const q = abrirQuirofano(p, "miServicio", false, undefined, unos);
    const llego = vi.fn();
    const dejar = alAterrizarQuirofano(llego);
    await pasa(0);
    return { p, q, unos, llego, cerrar: () => (dejar(), q.suya.cancelar()) };
  };

  it("recibe los cambios completos; si basta, no se relee la pantalla y se dice que aterrizó", async () => {
    const { p, q, unos, llego, cerrar } = await abrirMs(true);
    const cx = { clase: "cirugia" as const, sujeto: P2, dia: "2027-01-05" };
    await p.guarda([cambio("paciente", null), cx]);
    expect(unos.mock.calls).toEqual([
      [[cambio("paciente", null), cx], { tx: ["11"], cursor: null }, en(10)],
    ]);
    expect(llego).toHaveBeenCalledTimes(1);
    await pasa(TIEMPOS.conCanal * 2);
    expect(q.releer).not.toHaveBeenCalled();
    cerrar();
  });

  it.each([false, null])("si no basta (%s), se lee completa, una vez", async (contesta) => {
    const { p, q, llego, cerrar } = await abrirMs(contesta);
    await p.guarda([cambio("cirugia")]);
    expect(q.releer).toHaveBeenCalledTimes(1);
    expect(llego).not.toHaveBeenCalled();
    q.aterriza();
    expect(llego).toHaveBeenCalledTimes(1);
    cerrar();
  });
});

describe("lo que dice además una lectura de unos cuantos", () => {
  const abrirConPuente = async (otros: readonly Cambio[], desde = en(10)) => {
    const p = pestana();
    const unos = vi.fn<ReleerUnos>(async () => ({ desde, cursor: p.base(), otros }));
    const q = abrirQuirofano(p, "miServicio", false, undefined, unos);
    await pasa(0);
    return { p, q, unos };
  };

  it("la pregunta de cada minuto ya no lo repite, y lo que cambie después sí llega", async () => {
    const { p, q, unos } = await abrirConPuente([]);
    await p.guarda([cambio("cirugia")]);
    await pasa(TIEMPOS.conCanal * 5);
    expect(unos).toHaveBeenCalledTimes(1);
    expect(p.preguntar).toHaveBeenLastCalledWith(en(11));
    await p.guarda([cambio("cirugia")], { avisa: false });
    await pasa(TIEMPOS.conCanal * 2);
    expect(unos).toHaveBeenCalledTimes(2);
    expect(q.releer).not.toHaveBeenCalled();
    q.suya.cancelar();
  });

  it("lo de otro que se perdió en medio se lee enseguida", async () => {
    const { p, q, unos } = await abrirConPuente([cambio("cirugia", P2)]);
    unos.mockImplementationOnce(async () => ({
      ...{ desde: en(10), cursor: p.base(), otros: [cambio("cirugia", P2)] },
    }));
    unos.mockImplementation(async () => true);
    await p.guarda([cambio("cirugia")]);
    expect(unos.mock.calls.map((c) => c[0])).toEqual([
      [cambio("cirugia")],
      [cambio("cirugia", P2)],
    ]);
    q.suya.cancelar();
  });

  it("si una pregunta movió el cursor mientras leía, no cuenta: se vuelve a decir", async () => {
    const { p, q, unos } = await abrirConPuente([], en(9));
    await p.guarda([cambio("cirugia")]);
    unos.mockImplementation(async () => true);
    await pasa(TIEMPOS.conCanal * 3);
    expect(unos).toHaveBeenCalledTimes(2);
    q.suya.cancelar();
  });

  it("qué queda fuera de lo que se leyó", () => {
    const cx = (sujeto: string | null, dia: string | null): Cambio => ({
      ...{ clase: "cirugia", sujeto, dia },
    });
    const leido = { ids: [P1], dias: ["2027-01-05"] };
    const fuera = [cx(P1, "2027-01-06"), cx(P2, null), cambio("sala", null), cambio("operado")];
    expect(
      loQueNoTraen(
        [cx(P1, "2027-01-05"), cambio("paciente", null), cambio("material"), ...fuera],
        leido,
      ),
    ).toEqual(fuera);
    expect(loQueNoTraen([cambio("paciente", null)], leido)).toEqual([cambio("paciente", null)]);
    expect(loQueNoTraen("todo", leido)).toBe("todo");
  });
});

describe("a quiénes lee Mi servicio", () => {
  const cx = (sujeto: string | null, dia: string | null = null): Cambio => ({
    ...{ clase: "cirugia", sujeto, dia },
  });

  it("los pacientes, las cirugías y los días que dicen los cambios, sin repetir", () => {
    expect(
      renglonesDe([
        cx(P2, "2027-01-05"),
        cx(P2, "2027-01-06"),
        cambio("paciente"),
        cambio("material"),
      ]),
    ).toEqual({ ids: [P2, P1], dias: ["2027-01-05", "2027-01-06"] });
  });

  it("un paciente sin decir de quién solo se pasa por alto si su cirugía sí lo dice", () => {
    expect(renglonesDe([cambio("paciente", null), cx(P2)])).toEqual({ ids: [P2], dias: [] });
    expect(renglonesDe([cambio("paciente", null), cambio("pendiente")])).toBeNull();
  });

  it("lo que no es de alguien, lo que no dice de quién, todo o muchos: completa", () => {
    expect(renglonesDe("todo")).toBeNull();
    expect(renglonesDe([])).toBeNull();
    expect(renglonesDe([cx(null)])).toBeNull();
    for (const clase of ["sala", "junta", "ajuste", "guardia", "operado", "persona"] as const)
      expect(renglonesDe([cx(P1), cambio(clase)]), clase).toBeNull();
    expect(renglonesDe(Array.from({ length: 9 }, (_, i) => cx(`${i}`)))).toBeNull();
  });
});

describe("asignados y series", () => {
  type Primera = (() => Promise<string[] | null>) | undefined;
  const armar = async (
    cursor: string | null,
    clases: "asignados" | "series" = "asignados",
    { suyos = new Set([P1]) as ReadonlySet<string> | null, primera = undefined as Primera } = {},
  ) => {
    const p = pestana();
    const recibir = vi.fn();
    const leer = vi.fn(async () => ({
      cursor: p.base() as string | null,
      valor: ["x"] as string[] | null,
    }));
    const esta = mirarLectura<string[]>({
      clases,
      cursor,
      suyos: () => suyos,
      primera,
      leer,
      recibir,
      guardando: () => false,
      yo: YO,
      mirar: p.vigia.mirar,
    });
    await pasa(0);
    return { p, recibir, leer, esta };
  };

  it("con lo de la página no lee al montar; sin ello, una vez", async () => {
    expect((await armar(en(10))).leer).not.toHaveBeenCalled();
    const sin = await armar(null);
    await pasa(1_000);
    expect(sin.leer).toHaveBeenCalledTimes(1);
  });

  it.each(["asignados", "series"] as const)(
    "%s: se entera de un egreso o un cambio de cama, no de la junta",
    async (clases) => {
      const { p, leer } = await armar(en(10), clases);
      await p.guarda([cambio("junta", null), cambio("guardia", null)]);
      expect(leer).not.toHaveBeenCalled();
      await p.guarda([cambio("paciente")]);
      await p.guarda([cambio("pendiente")]);
      expect(leer).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ["asignados", "asignado", null],
    ["series", "serie", P2],
  ] as const)(
    "%s: lo de un paciente que no está en su lista no la lee; lo que entra, sí",
    async (clases, suya, sujeto) => {
      const { p, leer } = await armar(en(10), clases);
      await p.guarda([cambio("pendiente", P2), cambio("paciente", P2), cambio("estudio", P2)]);
      // Ni con la pregunta de cada minuto.
      await pasa(TIEMPOS.conCanal * 2);
      expect(leer).not.toHaveBeenCalled();
      await p.guarda([cambio(suya, sujeto)]);
      expect(leer).toHaveBeenCalledTimes(1);
      // Sin decir de quién, también.
      await p.guarda([cambio("paciente", null)]);
      expect(leer).toHaveBeenCalledTimes(2);
    },
  );

  it("mientras no se sabe de quiénes es la lista, todo paciente cuenta", async () => {
    const { p, leer } = await armar(en(10), "series", { suyos: null });
    await p.guarda([cambio("pendiente", P2)]);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("si la página no la trajo, se lee una vez con el cursor de la página", async () => {
    const primera = vi.fn(async () => ["a"]);
    const { p, leer, recibir } = await armar(en(10), "series", { primera });
    await pasa(TIEMPOS.conCanal * 2);
    expect(primera).toHaveBeenCalledTimes(1);
    expect(recibir.mock.calls).toEqual([[["a"]]]);
    expect(leer).not.toHaveBeenCalled();
    await p.guarda([cambio("serie")]);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("la primera lectura que llega tarde no tapa una más nueva; si falla, se repite", async () => {
    let tarde: (l: string[]) => void = () => undefined;
    const { p, recibir } = await armar(en(10), "series", {
      primera: () => new Promise((f) => (tarde = f)),
    });
    await p.guarda([cambio("serie")]);
    expect(recibir.mock.calls).toEqual([[["x"]]]);
    tarde(["viejo"]);
    await pasa(0);
    expect(recibir).toHaveBeenCalledTimes(1);

    const mala = await armar(en(10), "series", { primera: async () => null });
    expect(mala.recibir).not.toHaveBeenCalled();
    await pasa(TIEMPOS.sinCanal);
    expect(mala.recibir).toHaveBeenCalledTimes(1);
  });

  it("asignados: también de la fase de una valoración", () => {
    expect(CLASES_DE.asignados).toContain("estudio");
  });

  it("si la página ya lo trajo, no se vuelve a leer", async () => {
    const { p, leer, esta } = await armar(en(10));
    const guarda = p.guarda([cambio("pendiente")], { por: YO });
    esta.pintado(en(11));
    await guarda;
    await pasa(5_000);
    expect(leer).not.toHaveBeenCalled();
  });

  it("si la lectura falla, se intenta otra vez, sin prisa; al irse, nada", async () => {
    const { p, leer, recibir, esta } = await armar(en(10));
    leer.mockResolvedValueOnce({ cursor: p.base(), valor: null });
    await p.guarda([cambio("pendiente")]);
    expect(recibir).not.toHaveBeenCalled();
    await pasa(TIEMPOS.sinCanal);
    expect(recibir).toHaveBeenCalledTimes(1);
    esta.dejar();
    await p.guarda([cambio("pendiente")]);
    expect(leer).toHaveBeenCalledTimes(2);
  });
});
