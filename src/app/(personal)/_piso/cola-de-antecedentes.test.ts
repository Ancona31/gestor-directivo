import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enviosSinRespuesta, olvidarSinRespuesta } from "@/lib/navegacion/acciones";
import type { CambioAntecedente } from "@/lib/dominio/censo";
import type { guardarAntecedenteAccion, Resultado } from "./acciones";
import {
  baseVale,
  crearColaDeAntecedentes,
  sinRenglon,
  type DeQuien,
  type PantallaDelPiso,
} from "./cola-de-antecedentes";
import { crearColaDeNoSePudo, ESPERA_MAXIMA_MS } from "./cola-de-no-se-pudo";

const acciones = vi.hoisted(() => ({
  guardarAntecedenteAccion: vi.fn(),
  deshacerPreguntaAccion: vi.fn(),
}));
vi.mock("./acciones", () => acciones);

/** Lo que contesta la base, por turno; null: se perdió la señal. */
type Guardado = Awaited<ReturnType<typeof guardarAntecedenteAccion>>;
const quedo = (lista: string[] | null, abierta = false): Guardado => ({
  ok: true,
  valor: { nota: null, quedo: lista, abierta, cambio: true, leidoEn: "2026-12-26T10:00:00Z" },
});

const ROSA: DeQuien = {
  estanciaId: "e-rosa",
  pregunta: "alergias",
  paciente: "Rosa Prueba",
  pendienteId: "p-1",
};
const agregar = (valor: string): CambioAntecedente => ({ tipo: "agregar", valor });

function montar(
  respuestas: (Guardado | null | Promise<Guardado>)[],
  antesDeMandar?: () => Promise<unknown>,
) {
  const contestar = vi.fn(
    async (...x: Parameters<typeof guardarAntecedenteAccion>): Promise<Guardado> => {
      void x;
      const r = await respuestas.shift();
      if (!r) throw new TypeError("Failed to fetch");
      return r;
    },
  );
  acciones.guardarAntecedenteAccion.mockImplementation(contestar);
  const hay: boolean[] = [];
  const cola = crearColaDeAntecedentes({
    alHaberPendientes: (x) => void hay.push(x),
    antesDeMandar,
  });
  const pantalla = () => {
    const p = {
      version: () => "2026-12-26T09:00:00Z",
      avisar: vi.fn(),
      revisar: <T>(r: Resultado<T>): r is { ok: true; valor: T } => r.ok,
      ocultar: vi.fn(),
      mostrarDeNuevo: vi.fn(),
      refrescar: vi.fn(),
    } satisfies PantallaDelPiso;
    return { p, irse: cola.conPantalla(p) };
  };
  const tocar = (cambio: CambioAntecedente, visto: string[] | null = null, extra: object = {}) =>
    cola.seguir(ROSA.estanciaId, ROSA.pregunta, { de: ROSA, cambio, visto, ...extra });
  const falta = () => sinRenglon(cola.vista(), []);
  const s = () => cola.vista().estados.get("e-rosa:alergias")!;
  return { cola, contestar, hay, pantalla, tocar, falta, s };
}
const quieto = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.spyOn(console, "error").mockImplementation(() => {});
  olvidarSinRespuesta();
});
afterEach(() => vi.unstubAllGlobals());

describe("con el «No se pudo» de la pregunta en camino", () => {
  it.each([
    ["lo contestado se manda cuando termina", false, 1],
    ["si cambia la sesión, no se manda", true, 0],
  ])("%s", async (_, cambiaLaSesion, veces) => {
    let termina = () => {};
    const { contestar, tocar, cola } = montar(
      [quedo(["Látex"])],
      () => new Promise<void>((r) => (termina = r)),
    );
    tocar(agregar("Látex"));
    await quieto();
    expect(contestar).not.toHaveBeenCalled();
    if (cambiaLaSesion) cola.soltarTodo();
    termina();
    await quieto();
    expect(contestar).toHaveBeenCalledTimes(veces);
  });

  /** El «No se pudo» de su pregunta va de verdad en camino, y termina como diga `mandar`. */
  const conNoSePudo = (
    mandar: Parameters<ReturnType<typeof crearColaDeNoSePudo>["decir"]>[0]["mandar"],
  ) => {
    const noSePudo = crearColaDeNoSePudo();
    void noSePudo.decir({ id: "x", pendientes: ["p-1"], de: "la 301", motivo: "Otro", mandar });
    return { ...montar([quedo(["Látex"])], () => noSePudo.esperar("p-1")), noSePudo };
  };
  const nunca = () => new Promise<never>(() => {});
  it.each([
    ["el servidor lo rechaza", async () => ({ ok: false as const, error: "No", abiertos: [] })],
    ["falla la red", () => Promise.reject(new TypeError("Failed to fetch"))],
    [
      "lanza al mandarlo",
      () => {
        throw new Error("No se pudo mandar");
      },
    ],
  ])("si %s, lo contestado se manda", async (_, mandar) => {
    const { contestar, tocar, falta } = conNoSePudo(mandar);
    tocar(agregar("Látex"));
    await quieto();
    expect(contestar).toHaveBeenCalledTimes(1);
    expect(falta()).toEqual([]);
  });
  it.each([
    ["lanza", () => Promise.reject(new Error("falló la espera"))],
    [
      "lanza antes de esperar",
      () => {
        throw new Error("falló la espera");
      },
    ],
  ])("si la espera misma %s, también", async (_, antes) => {
    const { contestar, tocar } = montar([quedo(["Látex"])], antes);
    tocar(agregar("Látex"));
    await quieto();
    expect(contestar).toHaveBeenCalledTimes(1);
  });
  describe("si se queda sin respuesta", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    it.each([
      ["el «No se pudo»", () => conNoSePudo(nunca)],
      ["la espera misma", () => montar([quedo(["Látex"])], nunca)],
    ])("%s, lo contestado sale al llegar al tope", async (_, armar) => {
      const { contestar, tocar } = armar();
      tocar(agregar("Látex"));
      await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS - 1);
      expect(contestar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(contestar).toHaveBeenCalledTimes(1);
    });
    it("y cambia la persona, no se manda nada de la anterior, ni lo que venía detrás", async () => {
      const { contestar, tocar, cola, noSePudo } = conNoSePudo(nunca);
      tocar(agregar("Látex"));
      tocar(agregar("Penicilina"));
      await vi.advanceTimersByTimeAsync(1_000);
      cola.soltarTodo();
      noSePudo.soltarTodo();
      await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS * 2);
      expect(contestar).not.toHaveBeenCalled();
      expect(cola.vista().estados.size).toBe(0);
    });
  });
});

describe("falla la red y se cambia de pantalla", () => {
  it("lo que falta sigue a la vista con su paciente; desde otra pantalla va con la misma clave", async () => {
    const { contestar, pantalla, tocar, falta, cola, hay, s } = montar([
      null,
      quedo(["Penicilina"]),
      quedo(["Penicilina", "Látex"]),
    ]);
    const ficha = pantalla();
    const cerrarRenglon = cola.conRenglon("e-rosa", "alergias");
    tocar(agregar("Penicilina"));
    tocar(agregar("Látex"));
    await quieto();
    expect(falta()).toEqual([]); // lo dice su renglón
    cerrarRenglon();
    ficha.irse();
    // Mientras se ve «No sabemos si se guardó», ese aviso ya lo nombra; al cerrarlo, este.
    const [aviso] = enviosSinRespuesta();
    expect(aviso.nombre).toBe("Alergias, Penicilina (Rosa Prueba)");
    expect(aviso.detras).toBe("Látex");
    expect(sinRenglon(cola.vista(), [aviso.id])).toEqual([]);
    expect(falta()).toHaveLength(1);
    expect(falta()[0].de.paciente).toBe("Rosa Prueba");
    expect(falta()[0].s.cola.map((x) => x.cambio)).toEqual([
      agregar("Penicilina"),
      agregar("Látex"),
    ]);
    expect(hay).toEqual([true]);

    const hoy = pantalla();
    cola.seguir("e-rosa", "alergias");
    await vi.waitFor(() => expect(contestar).toHaveBeenCalledTimes(3));
    await quieto();
    const [primera, repetida, segunda] = contestar.mock.calls;
    expect(repetida).toEqual(primera); // idéntica, con su clave
    expect(segunda[0]).toBe("e-rosa");
    expect(segunda[2]).toEqual(["Penicilina", "Látex"]);
    expect(segunda[3].clave).not.toBe(primera[3].clave);
    expect(falta()).toEqual([]);
    expect(s().cola).toEqual([]);
    expect(hay).toEqual([true, false]);
    expect(ficha.p.avisar).not.toHaveBeenCalled();
    expect(hoy.p.avisar).toHaveBeenCalledTimes(2);
  });

  it("también si el servidor lo rechaza, con su motivo, aunque no haya pantalla del piso", async () => {
    const { tocar, falta } = montar([{ ok: false, error: "Pregunta no reconocida" }]);
    tocar(agregar("Penicilina"));
    await quieto();
    expect(falta()[0].s).toMatchObject({ detenida: true, motivo: "Pregunta no reconocida" });
  });

  it("lo que la base preguntó antes de quitar tampoco se pierde", async () => {
    const { tocar, falta, contestar, cola, pantalla } = montar([
      {
        ok: false,
        error: "Ya hay algo anotado",
        choque: {
          tipo: "confirmar",
          datos: [{ dato: "alergias", ahora: ["Penicilina", "Látex"], por: null, en: null }],
        },
      },
      quedo(["Látex"]),
    ]);
    const { irse } = pantalla();
    tocar({ tipo: "quitar", valor: "Penicilina" }, ["Penicilina"], { confirmado: ["Penicilina"] });
    await quieto();
    irse();
    expect(falta()[0].s.confirma?.hay).toEqual(["Penicilina", "Látex"]);
    cola.confirmar("e-rosa", "alergias");
    await quieto();
    expect(contestar.mock.calls[1][2]).toEqual(["Látex"]);
    expect(contestar.mock.calls[1][3].confirmado).toEqual(["Penicilina", "Látex"]);
    expect(falta()).toEqual([]);
  });

  it("al irse de la pantalla se cierran las opciones y lo que no se confirmó", () => {
    const { cola, pantalla, s, falta } = montar([]);
    const { irse } = pantalla();
    cola.poner(ROSA, {
      abierta: true,
      confirma: { cambio: { tipo: "ninguna" }, hay: ["Látex"], de: null },
    });
    irse();
    expect(s()).toMatchObject({ abierta: false, confirma: null });
    expect(falta()).toEqual([]);
  });
});

describe("otra persona contestó antes el anticoagulante", () => {
  const ANTI: DeQuien = { ...ROSA, pregunta: "anticoagulante" };
  const choque: Guardado = {
    ok: false,
    error: "Alguien lo cambió",
    choque: {
      tipo: "cambio",
      datos: [{ dato: "anticoagulante", ahora: ["Apixabán"], por: null, en: null }],
    },
  };
  const elegir = async (...respuestas: Guardado[]) => {
    const m = montar([choque, ...respuestas]);
    m.pantalla();
    m.cola.seguir("e-rosa", "anticoagulante", {
      de: ANTI,
      cambio: { tipo: "ninguna" },
      visto: null,
    });
    await quieto();
    const t = m.cola.vista().tarjeta!;
    expect(t).toMatchObject({ modo: "elegir", tuyo: [] });
    expect(m.falta()).toEqual([]); // se decide en la tarjeta
    m.cola.cerrarTarjeta(t);
    return m;
  };

  it("la X conserva lo elegido; guardarlo otra vez va con lo que ya se vio", async () => {
    const { cola, falta, contestar } = await elegir(quedo([]));
    expect(falta()[0].s.cola.map((x) => x.cambio)).toEqual([{ tipo: "ninguna" }]);
    cola.seguir("e-rosa", "anticoagulante");
    await quieto();
    expect(contestar.mock.calls[1][3]).toMatchObject({
      visto: { anticoagulante: ["Apixabán"] },
      ninguna: true,
    });
    expect(contestar.mock.calls[1][3].clave).not.toBe(contestar.mock.calls[0][3].clave);
    expect(falta()).toEqual([]);
  });

  it("«Dejar…» quita solo eso", async () => {
    const { cola, falta, contestar, tocar } = await elegir();
    tocar(agregar("Látex")); // otra pregunta, sin señal: esa sigue
    await quieto();
    cola.descartar("e-rosa", "anticoagulante");
    expect(falta().map((x) => x.de.pregunta)).toEqual(["alergias"]);
    expect(contestar).toHaveBeenCalledTimes(2);
  });
});

describe("cambia la sesión", () => {
  it("se suelta todo: ni se ve, ni se manda lo que seguía, ni avisa lo que conteste tarde", async () => {
    let cortar = () => {};
    const lenta = new Promise<Guardado>((_, no) => (cortar = () => no(new TypeError("sin red"))));
    const { cola, contestar, tocar, falta, pantalla, hay } = montar([lenta, quedo(["Látex"])]);
    const { p } = pantalla();
    tocar(agregar("Penicilina"));
    tocar(agregar("Látex"));
    await quieto();
    expect(cola.soltarTodo()).toBe(true);
    olvidarSinRespuesta();
    cortar();
    await quieto();
    expect(contestar).toHaveBeenCalledTimes(1);
    expect(cola.vista().estados.size).toBe(0);
    expect(falta()).toEqual([]);
    expect(enviosSinRespuesta()).toEqual([]);
    expect(p.avisar).not.toHaveBeenCalled();
    expect(hay.at(-1)).toBe(false);
    expect(cola.soltarTodo()).toBe(false);
  });
});

describe("«Ninguna» se dice; quitar lo último, no", () => {
  it("las dos mandan la lista vacía y solo una dice que ninguna", async () => {
    const { contestar, tocar, s, pantalla } = montar([quedo(null, true), quedo([])]);
    const { p } = pantalla();
    tocar({ tipo: "quitar", valor: "Látex" }, ["Látex"], { confirmado: ["Látex"] });
    await quieto();
    expect(contestar.mock.calls[0].slice(2)).toEqual([
      [],
      expect.objectContaining({ ninguna: false, confirmado: ["Látex"] }),
    ]);
    expect(s().base).toMatchObject({ quedo: null, abierta: true });
    expect(p.ocultar).not.toHaveBeenCalled();
    expect(p.avisar.mock.calls[0][0].titulo).toBe("Se quitó Látex. Alergias: Sin preguntar");
    tocar({ tipo: "ninguna" }, null);
    await quieto();
    expect(contestar.mock.calls[1].slice(2)).toEqual([
      [],
      expect.objectContaining({ ninguna: true }),
    ]);
  });
});

it("lo que contestó la base vale hasta que llega una lectura del censo hecha después", async () => {
  const { tocar, s } = montar([quedo(["Látex"])]);
  tocar(agregar("Látex"));
  await quieto();
  expect(baseVale(s(), "2026-12-26T09:59:59Z")).toBe(true);
  expect(baseVale(s(), "2026-12-26T10:00:00Z")).toBe(false);
  expect(baseVale(s(), undefined)).toBe(true);
});
