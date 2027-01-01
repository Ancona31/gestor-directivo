import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cambio, Clase, Desde, Hasta } from "./cursor";
import { juntarHasta, trae } from "./cursor";
import { crearVigia, TIEMPOS } from "./desde";
import type { FiltroQuirofano } from "./filtro-quirofano";
import { mirarLectura } from "./lectura-por-cambios";
import { mirarPantalla } from "./pantalla-por-cambios";
import { CLASES_DE, DE_TODO_EL_HOSPITAL, pacientesDe, type PantallaQueMira } from "./por-cambios";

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
      ["paciente", "pendiente", "estudio", "persona", "guardia", "ajuste"],
      ["pase", "cirugia", "junta", "sala", "catalogo_material"],
    ],
    [
      "hoy",
      ["paciente", "pendiente", "pase", "guardia", "persona", "ajuste"],
      ["cirugia", "junta", "sala", "acceso"],
    ],
    [
      "pase",
      ["paciente", "pendiente", "pase", "estudio", "material", "guardia", "ajuste"],
      ["cirugia", "junta", "sala", "atencion"],
    ],
    [
      "pendientes",
      ["pendiente", "paciente", "estudio", "guardia", "ajuste"],
      ["pase", "cirugia", "junta", "sala"],
    ],
    [
      "todas",
      ["paciente", "persona", "acceso", "guardia", "atencion", "material"],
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

  it("otro servicio del hospital mueve una cirugía, una sala o la junta: nada del piso se relee", async () => {
    for (const pantalla of Object.keys(CLASES_DE) as PantallaQueMira[]) {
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

describe("asignados y series", () => {
  const armar = async (cursor: string | null, clases: "asignados" | "series" = "asignados") => {
    const p = pestana();
    const recibir = vi.fn();
    const leer = vi.fn(async () => ({
      cursor: p.base() as string | null,
      valor: ["x"] as string[] | null,
    }));
    const esta = mirarLectura<string[]>({
      clases,
      cursor,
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
