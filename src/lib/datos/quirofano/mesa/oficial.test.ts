import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  cargarOficial,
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
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "x" } });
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

describe("cargarOficial: la huella va antes que los datos", () => {
  /** Una base con su versión; cada lectura de `mesa_oficial` devuelve los días dados. */
  function base(dias: string[]) {
    const b = { version: 1, orden: [] as string[], rangos: [] as string[][] };
    rpc.mockImplementation(async (f: string, a: Record<string, string>) => {
      b.orden.push(f);
      if (f === "huella_de_quirofano") {
        b.rangos.push([a.p_desde, a.p_hasta]);
        return { data: `v${b.version}`, error: null };
      }
      const leida = b.version;
      // Otra persona cambia algo justo después de leer.
      b.version++;
      return {
        data: { dia: dias[0], paquete: [], leida, dias: dias.map((fecha) => ({ fecha })) },
        error: null,
      };
    });
    return b;
  }

  it("si algo cambia a media lectura, la huella es la de lo que se pinta (nunca una más nueva)", async () => {
    const b = base(["2027-01-11", "2027-01-17"]);
    const c = await cargarOficial(cliente, { dia: "2027-01-14" });
    expect(b.orden).toEqual(["huella_de_quirofano", "mesa_oficial"]);
    expect(c?.huella).toBe(`v${(c!.lectura as unknown as { leida: number }).leida}`);
    // El rango que se vigila cubre los días que se ven.
    expect(c!.desde <= "2027-01-11" && c!.hasta >= "2027-01-17").toBe(true);
  });

  it("un paquete que se sale del rango se lee otra vez, con la huella que lo cubre", async () => {
    const b = base(["2027-01-11", "2027-01-30"]);
    const c = await cargarOficial(cliente, { dia: "2027-01-14" });
    expect(b.orden.indexOf("huella_de_quirofano")).toBe(0);
    expect(b.rangos).toHaveLength(2);
    expect(c).toMatchObject({ hasta: "2027-01-30" });
    expect(c?.huella).toBe(`v${(c!.lectura as unknown as { leida: number }).leida}`);
  });
});
