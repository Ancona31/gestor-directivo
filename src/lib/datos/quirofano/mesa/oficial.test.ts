import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  leerOficial,
  leerPapelOficial,
  liberarOficial,
  ponerAnestesiologo,
  sacarVersionOficial,
} from "./oficial";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";
beforeEach(() => rpc.mockReset());

describe("programación oficial: casos de uso", () => {
  it("validan la forma antes de ir a la base", async () => {
    const mal = [
      liberarOficial(cliente, { dias: [] }),
      liberarOficial(cliente, { dias: ["mañana"] }),
      sacarVersionOficial(cliente, { dia: "2027-01-14", version: 0 }),
      leerPapelOficial(cliente, { dias: ["14/01"] }),
      ponerAnestesiologo(cliente, {
        fecha: "2027-01-14",
        salaId: "x",
        turno: null,
        programacionId: null,
        nombre: "",
      }),
    ];
    for (const r of await Promise.all(mal)) expect(r).toMatchObject({ ok: false, codigo: "datos" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sin permiso no hay lectura; los mensajes de la base llegan", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect(await leerOficial(cliente, {})).toBeNull();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "Todavía no es hora de liberar ese día", hint: "temprano" },
    });
    expect(await liberarOficial(cliente, { dias: ["2027-01-14"] })).toMatchObject({
      ok: false,
      mensaje: "Todavía no es hora de liberar ese día.",
    });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001", message: "x" } });
    expect(await sacarVersionOficial(cliente, { dia: "2027-01-14", version: 1 })).toMatchObject({
      codigo: "conflicto",
    });
  });

  it("el nombre va limpio y los nulos se conservan", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    await ponerAnestesiologo(cliente, {
      fecha: "2027-01-14",
      salaId: ID,
      turno: "matutino",
      programacionId: null,
      nombre: "  Dra.  Ana ",
    });
    expect(rpc).toHaveBeenCalledWith("fn_mesa_poner_anestesiologo", {
      p_fecha: "2027-01-14",
      p_sala: ID,
      p_turno: "matutino",
      p_programacion: null,
      p_nombre: "Dra. Ana",
    });
  });
});
