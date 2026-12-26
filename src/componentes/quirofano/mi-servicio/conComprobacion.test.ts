import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LecturaMiServicio, ResultadoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

const leerSemana = vi.hoisted(() => vi.fn());
vi.mock("@/lib/servidor/quirofano/mi-servicio/acciones", () => ({
  leerMiServicioSemanaAccion: leerSemana,
  leerColaMiServicioAccion: vi.fn(),
}));

import { CAMBIO, conComprobacion, NO_QUEDO, seQueda, SIN_SABER } from "./conComprobacion";

const lugar = {
  salaId: "s1",
  fecha: "2027-01-05",
  turno: "matutino",
  espacio: 1,
} as const;
const op = { op: "mover", programacionId: "a", lugar } as const;
const semana = (id: string | null) =>
  ({
    fueraDeTurno: [],
    turnos: [
      {
        ...lugar,
        espacios: [
          {
            espacio: 1,
            prestamo: null,
            cirugia: id
              ? { programacionId: id, inicio: "i", fin: "f", turnoCompleto: false }
              : null,
          },
        ],
      },
    ],
  }) as unknown as LecturaMiServicio;

const correr = async (
  lanzar: () => Promise<ResultadoMs<object>>,
  o: { dudas?: Set<string>; soloRevisar?: boolean } = {},
) => {
  const p = conComprobacion({ op, lanzar, antes: null, dudas: o.dudas ?? new Set(), ...o });
  await vi.runAllTimersAsync();
  return p;
};
const sinRed = () => Promise.reject(new TypeError("Failed to fetch"));
const rechazo = (codigo: "conflicto" | "regla" | null) => () =>
  Promise.resolve({ ok: false as const, mensaje: "la base dijo que no", codigo });

beforeEach(() => {
  vi.useFakeTimers();
  leerSemana.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("conComprobacion: no afirma lo que no sabe", () => {
  it("con respuesta no lee nada de más", async () => {
    expect(await correr(async () => ({ ok: true, avisos: ["x"] }))).toEqual({
      ok: true,
      avisos: ["x"],
    });
    expect(await correr(rechazo("regla"))).toMatchObject({ mensaje: "la base dijo que no" });
    expect(leerSemana).not.toHaveBeenCalled();
  });

  it("se perdió la respuesta y quedó: sale bien", async () => {
    leerSemana.mockResolvedValue(semana("a"));
    expect(await correr(sinRed)).toMatchObject({ ok: true, programacionId: "a" });
    expect(leerSemana).toHaveBeenCalledWith({ lunes: "2027-01-04" });
    // Igual si el servidor no supo qué contestó la base.
    expect(await correr(rechazo(null))).toMatchObject({ ok: true });
  });

  it("aparece en la segunda lectura (la base aún guardaba)", async () => {
    leerSemana.mockResolvedValueOnce(semana(null)).mockResolvedValue(semana("a"));
    expect(await correr(sinRed)).toMatchObject({ ok: true });
  });

  it("dice «No quedó» solo tras leer dos veces sin él", async () => {
    leerSemana.mockResolvedValue(semana(null));
    const r = await correr(sinRed);
    expect(r).toMatchObject({ ok: false, pista: NO_QUEDO });
    expect(seQueda(r)).toBe(true);
    expect(leerSemana).toHaveBeenCalledTimes(2);
  });

  it("sin red no afirma nada; el siguiente rechazo se comprueba y «Revisar» no vuelve a mandar", async () => {
    const dudas = new Set<string>();
    leerSemana.mockImplementation(sinRed);
    const r = await correr(sinRed, { dudas });
    expect(r).toMatchObject({ ok: false, pista: SIN_SABER });
    expect(dudas.size).toBe(1);

    leerSemana.mockReset().mockResolvedValue(semana("a"));
    const lanzar = vi.fn(sinRed);
    expect(await correr(lanzar, { dudas, soloRevisar: true })).toMatchObject({ ok: true });
    expect(lanzar).not.toHaveBeenCalled();
    expect(dudas.size).toBe(0);

    dudas.add("a");
    expect(await correr(rechazo("regla"), { dudas })).toMatchObject({ ok: true });
  });

  it("rechazo por versión: quedó, o «revisa si ya quedó»", async () => {
    leerSemana.mockResolvedValue(semana("a"));
    expect(await correr(rechazo("conflicto"))).toMatchObject({ ok: true });
    leerSemana.mockResolvedValue(semana(null));
    const r = await correr(rechazo("conflicto"));
    expect(r).toMatchObject({ ok: false, pista: CAMBIO, codigo: "conflicto" });
    expect(!r.ok && r.mensaje).toContain("Revisa si ya quedó");
  });

  it("otra persona cambió el mismo dato: lo dice tal cual, sin volver a leer", async () => {
    const choque = {
      tipo: "cambio" as const,
      datos: [{ dato: "notas", ahora: "Torre", por: null, en: null }],
    };
    const r = await correr(async () => ({ ok: false, mensaje: "x", codigo: "conflicto", choque }), {
      dudas: new Set(["a"]),
    });
    expect(r).toMatchObject({ ok: false, choque });
    expect(leerSemana).not.toHaveBeenCalled();
  });
});
