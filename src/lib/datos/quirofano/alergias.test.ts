import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerAlergias } from "./alergias";

function cliente(respuesta: () => Promise<unknown>) {
  const pedir = vi.fn(respuesta);
  const consulta = { eq: () => consulta, in: pedir };
  return {
    pedir,
    c: {
      from: () => ({ select: () => consulta }),
    } as unknown as ClienteSupabase,
  };
}
/** `estancia`: el internamiento abierto del paciente; `pregunta`: si la suya sigue abierta. */
const fila = (
  id: string,
  estancia: string | null,
  alergias: string[],
  sin = false,
  pregunta = false,
) => ({
  id,
  cirugias: {
    estado: "programada",
    // Sin ligar: cuenta el internamiento del paciente, no el de la cirugía.
    estancia_id: null,
    pacientes: {
      alergias,
      sin_alergias_conocidas: sin,
      unidades: { zona_horaria: "America/Tijuana" },
      estancias: estancia
        ? [
            {
              id: estancia,
              creado_en: "2026-12-20T18:00:00Z",
              egreso_en: null,
              invalidada_en: null,
              pendientes: pregunta ? [{ estado: "abierto", cerrado_en: null }] : [],
            },
          ]
        : [],
    },
  },
});

describe("leer las alergias de las programaciones", () => {
  it("en una sola lectura, cada quien con lo suyo", async () => {
    const { c, pedir } = cliente(async () => ({
      data: [
        fila("a", "e1", ["Penicilina", "Látex"]),
        fila("b", "e2", []),
        fila("c", null, []),
        fila("d", "e4", [], true),
        { id: "e", cirugias: null },
        fila("g", "e7", [], true, true),
      ],
      error: null,
    }));
    const de = await leerAlergias(c, ["a", "b", "c", "d", "e", "f", "g"]);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(de("a")).toEqual(["Penicilina", "Látex"]);
    expect(de("b")).toBeNull();
    expect(de("c")).toBe("sin_dato");
    expect(de("d")).toEqual([]);
    expect(de("g")).toEqual({ porConfirmar: [], internado: true });
    // A medias, no se da por que no tiene.
    expect(de("e")).toBe("no_leido");
    expect(de("f")).toBe("no_leido");
  });

  it("en una lista con las de otros servicios, la que no vuelve no se enseña", async () => {
    const { c } = cliente(async () => ({ data: [fila("a", "e1", [])], error: null }));
    const de = await leerAlergias(c, ["a", "x"], { conAjenas: true });
    expect(de("a")).toBeNull();
    expect(de("x")).toBeUndefined();
  });

  it("si falla, ninguna queda como que no tiene; sin nada que leer, no pregunta", async () => {
    const conError = cliente(async () => ({ data: null, error: { message: "x" } }));
    expect((await leerAlergias(conError.c, ["a"]))("a")).toBe("no_leido");
    const sinRed = cliente(() => Promise.reject(new Error("sin red")));
    expect((await leerAlergias(sinRed.c, ["a"]))("a")).toBe("no_leido");
    const nada = cliente(async () => ({ data: [], error: null }));
    await leerAlergias(nada.c, []);
    expect(nada.pedir).not.toHaveBeenCalled();
  });
});
