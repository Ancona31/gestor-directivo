import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ahoraDelServidor,
  horaEnDuda,
  olvidarHoraDelServidor,
  ponerHoraDelServidor,
} from "@/lib/dominio/reloj";
import { confirmarHora } from "./hora-del-servidor";

const SERVIDOR = "2026-12-10T06:05:00.000Z";
const HORA = 3_600_000;
let aparato = 0;
const respuesta = (hora?: string) =>
  new Response("{}", { headers: hora ? { date: new Date(hora).toUTCString() } : {} });

beforeEach(() => {
  olvidarHoraDelServidor();
  aparato = Date.parse(SERVIDOR);
  vi.stubGlobal("window", {});
  vi.spyOn(Date, "now").mockImplementation(() => aparato);
  vi.spyOn(performance, "now").mockReturnValue(1_000);
  ponerHoraDelServidor(SERVIDOR);
});
afterEach(() => {
  olvidarHoraDelServidor();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("confirmarHora", () => {
  it("con red: el servidor quita la duda y manda su hora", async () => {
    vi.stubGlobal("fetch", async () => respuesta(SERVIDOR));
    aparato += 24 * HORA;
    expect(horaEnDuda()).toBe(true);
    expect(await confirmarHora()).toBe(true);
    expect(horaEnDuda()).toBe(false);
    expect(ahoraDelServidor().toISOString()).toBe(SERVIDOR);
  });

  it("sin red, con error del servidor o sin hora: la duda sigue", async () => {
    aparato += 24 * HORA;
    for (const falla of [
      async () => Promise.reject(new TypeError("sin red")),
      async () => new Response("", { status: 503 }),
      async () => respuesta(),
    ]) {
      vi.stubGlobal("fetch", falla);
      expect(await confirmarHora()).toBe(false);
      expect(horaEnDuda()).toBe(true);
    }
  });

  it("si se durmió a media pregunta, la repite", async () => {
    const pedir = vi
      .fn()
      .mockImplementationOnce(async () => {
        aparato += 8 * HORA;
        return respuesta(SERVIDOR);
      })
      .mockImplementationOnce(async () => respuesta("2026-12-10T14:05:00.000Z"));
    vi.stubGlobal("fetch", pedir);
    expect(await confirmarHora()).toBe(true);
    expect(pedir).toHaveBeenCalledTimes(2);
    expect(ahoraDelServidor().toISOString()).toBe("2026-12-10T14:05:00.000Z");
  });

  it("varios a la vez: una sola pregunta", async () => {
    const pedir = vi.fn(async () => respuesta(SERVIDOR));
    vi.stubGlobal("fetch", pedir);
    await Promise.all([confirmarHora(), confirmarHora()]);
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
