import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { releerMiServicio, releerMs } from "./carga";

/**
 * Lo que se vuelve a leer tras guardar o con un aviso. Con el registro de cambios (la huella es un
 * cursor), lo leído debe traer todo lo que la huella dice que trae: la página no se vuelve a pedir.
 */
const CURSOR = `${"a".repeat(16)}.12:12:`;
const LUNES = "2027-01-04";
const URGENCIAS = { zona: "UTC", guardia: "A", guardia_texto: "", urgencias: [], sin_cerrar: [] };

let respuestas: Record<string, unknown>;
let pedidas: string[];
const cliente = {
  schema: () => ({
    rpc: async (f: string) => {
      pedidas.push(f);
      const data = respuestas[f];
      return data === undefined
        ? { data: null, error: { code: "57014", message: "tardó" } }
        : { data, error: null };
    },
  }),
} as unknown as ClienteSupabase;

beforeEach(() => {
  pedidas = [];
  respuestas = {
    huella_de_quirofano: CURSOR,
    ms_semana: { lunes: LUNES, turnos: [], salas: [], generadoEn: "1" },
    ms_cola: { piso: [], externa: [], suspendidas: [] },
    cola_piso: [],
    cola_suspendidas: [],
    sin_cierre_registrado: [],
    cirugias_sin_codigo: [],
    material_usado_pendiente: [],
    urgencias_de_la_guardia: URGENCIAS,
  };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const tablero = { vista: "semana" as const, dia: LUNES, programa: true };
const rango = { desde: LUNES, hasta: "2027-01-10" };

describe("releer «Mi servicio»", () => {
  it("con cursor trae también las urgencias y lo de las operadas; la huella, antes que todo", async () => {
    const r = await releerMiServicio(cliente, { lunes: LUNES, programa: true });
    expect(pedidas[0]).toBe("huella_de_quirofano");
    expect(r.huella).toBe(CURSOR);
    expect(r.semana?.lunes).toBe(LUNES);
    expect(r.resto).toMatchObject({ sinComoSale: [], sinIngresar: [], hojasImpresas: [] });
    expect(r.resto?.urgencias?.guardia).toBe("A");

    const c = await releerMs(cliente, { ...tablero, rango });
    expect(c?.huella).toBe(CURSOR);
    expect(c?.urgencias?.guardia).toBe("A");
  });

  it("con la huella de siempre lee lo mismo que antes", async () => {
    respuestas.huella_de_quirofano = "h1";
    const r = await releerMiServicio(cliente, { lunes: LUNES, programa: true });
    expect(r.semana?.lunes).toBe(LUNES);
    expect(r).not.toHaveProperty("resto");
    expect(await releerMs(cliente, { ...tablero, rango })).not.toHaveProperty("urgencias");
    expect(pedidas).not.toContain("urgencias_de_la_guardia");
  });

  it("si las urgencias fallan se quedan las de antes, no se vacían", async () => {
    delete respuestas.urgencias_de_la_guardia;
    const r = await releerMiServicio(cliente, { lunes: LUNES, programa: true });
    expect(r.resto).toBeDefined();
    expect(r.resto).not.toHaveProperty("urgencias");
    expect(await releerMs(cliente, { ...tablero, rango })).not.toHaveProperty("urgencias");
  });
});
