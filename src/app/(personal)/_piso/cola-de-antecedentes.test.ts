import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enviosSinRespuesta, olvidarSinRespuesta } from "@/lib/navegacion/acciones";
import type { CambioAntecedente } from "@/lib/dominio/censo";
import type { contestarPreguntaAccion, Resultado } from "./acciones";
import {
  baseVale,
  crearColaDeAntecedentes,
  sinRenglon,
  type DeQuien,
  type PantallaDelPiso,
} from "./cola-de-antecedentes";

const acciones = vi.hoisted(() => ({
  contestarPreguntaAccion: vi.fn(),
  deshacerPreguntaAccion: vi.fn(),
}));
vi.mock("./acciones", () => acciones);

/** Lo que contesta la base, por turno; null: se perdió la señal. */
type Guardado = Awaited<ReturnType<typeof contestarPreguntaAccion>>;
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

function montar(respuestas: (Guardado | null | Promise<Guardado>)[]) {
  const contestar = vi.fn(
    async (...x: Parameters<typeof contestarPreguntaAccion>): Promise<Guardado> => {
      void x;
      const r = await respuestas.shift();
      if (!r) throw new TypeError("Failed to fetch");
      return r;
    },
  );
  acciones.contestarPreguntaAccion.mockImplementation(contestar);
  const hay: boolean[] = [];
  const cola = crearColaDeAntecedentes({
    alHaberPendientes: (x) => void hay.push(x),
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
