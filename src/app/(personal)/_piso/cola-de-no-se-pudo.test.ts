import { afterEach, describe, expect, it, vi } from "vitest";
import {
  crearColaDeNoSePudo,
  ESPERA_MAXIMA_MS,
  type NoSePudoDicho,
  type RespuestaNoSePudo,
} from "./cola-de-no-se-pudo";

type Mandar = NoSePudoDicho["mandar"];
const OK: RespuestaNoSePudo = { ok: true };
const cerrado: RespuestaNoSePudo = { ok: false, error: "Ya no está abierto", abiertos: [] };

/** Cada envío se contesta a mano, en orden. */
function aMano() {
  const pendientes: ((r: RespuestaNoSePudo | null) => void)[] = [];
  const mandar = vi.fn<Mandar>(() => new Promise((r) => pendientes.push(r)));
  return {
    mandar,
    contesta: async (r: RespuestaNoSePudo | null) => {
      pendientes.shift()!(r);
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}
const dicho = (id: string, mandar: Mandar, pendientes = [id]): NoSePudoDicho => ({
  id,
  pendientes,
  de: `la ${id}`,
  motivo: "Sin material",
  mandar,
});
const conRelojes = () => vi.useFakeTimers();
afterEach(() => vi.useRealTimers());

describe("lo que cierra un pendiente espera a su «No se pudo»", () => {
  it("solo el del mismo pendiente", async () => {
    conRelojes();
    const cola = crearColaDeNoSePudo();
    const m = aMano();
    void cola.decir(dicho("301", m.mandar));
    const paso = vi.fn();
    void cola.esperar("301").then(paso);
    expect(await cola.esperar("302")).toBe(true);
    expect(paso).not.toHaveBeenCalled();
    await m.contesta(OK);
    expect(paso).toHaveBeenCalledWith(true);
    expect(cola.fallidos()).toEqual([]);
  });
  it("si falla, sigue; si nunca contesta, también", async () => {
    conRelojes();
    const cola = crearColaDeNoSePudo();
    const m = aMano();
    void cola.decir(dicho("301", m.mandar));
    const a = vi.fn();
    void cola.esperar("301").then(a);
    await m.contesta(cerrado);
    expect(a).toHaveBeenCalledWith(true);
    void cola.decir(dicho("302", () => new Promise(() => {})));
    const b = vi.fn();
    void cola.esperar("302").then(b);
    await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS - 1);
    expect(b).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(b).toHaveBeenCalledWith(true);
  });
  it("si cambia la persona mientras espera, no se manda", async () => {
    conRelojes();
    const cola = crearColaDeNoSePudo();
    const m = aMano();
    void cola.decir(dicho("301", m.mandar));
    const paso = vi.fn();
    void cola.esperar("301").then(paso);
    expect(cola.soltarTodo()).toBe(true);
    await m.contesta(null);
    expect(paso).toHaveBeenCalledWith(false);
    expect(cola.fallidos()).toEqual([]);
    // Tampoco se preguntó otra vez con la sesión de quien sigue.
    expect(m.mandar).toHaveBeenCalledTimes(1);
  });
});

describe("lo que no se guardó", () => {
  it("se perdió la respuesta: se pregunta otra vez, con la misma clave, antes de decir que no", async () => {
    const cola = crearColaDeNoSePudo();
    const mandar = vi.fn<Mandar>().mockResolvedValueOnce(null).mockResolvedValueOnce(OK);
    expect(await cola.decir(dicho("301", mandar))).toBe("guardado");
    const [una, otra] = mandar.mock.calls.map(([x]) => x);
    expect([una.otraVez, otra.otraVez]).toEqual([false, true]);
    expect(otra.clave).toBe(una.clave);
    expect(cola.fallidos()).toEqual([]);
  });
  it("«Reintentar» manda lo mismo una sola vez aunque se toque dos", async () => {
    conRelojes();
    const cola = crearColaDeNoSePudo();
    const m = aMano();
    void cola.decir(dicho("301", m.mandar));
    await m.contesta(null);
    await m.contesta(null);
    expect(cola.fallidos()).toMatchObject([{ de: "la 301", abiertos: ["301"], enviando: false }]);
    cola.reintentar("301");
    cola.reintentar("301");
    expect(m.mandar).toHaveBeenCalledTimes(3);
    expect(cola.fallidos()[0].enviando).toBe(true);
    const claves = m.mandar.mock.calls.map(([x]) => x.clave);
    expect(new Set(claves).size).toBe(1);
    await m.contesta(OK);
    expect(cola.fallidos()).toEqual([]);
  });
  it("ya lo cerró otra persona: sin «Reintentar»", async () => {
    const cola = crearColaDeNoSePudo();
    const mandar = vi.fn<Mandar>().mockResolvedValue(cerrado);
    await cola.decir(dicho("301", mandar));
    expect(cola.fallidos()).toMatchObject([{ abiertos: [], motivo: "Sin material", razon: null }]);
    cola.reintentar("301");
    expect(mandar).toHaveBeenCalledTimes(1);
  });
  it("de varios juntos, reintenta los que siguen abiertos; al cerrarse aquí, ya no", async () => {
    const cola = crearColaDeNoSePudo();
    const mandar = vi.fn<Mandar>().mockResolvedValue({ ...cerrado, abiertos: ["b"] });
    await cola.decir(dicho("x", mandar, ["a", "b"]));
    cola.reintentar("x");
    expect(mandar.mock.lastCall?.[0].pendientes).toEqual(["b"]);
    await vi.waitFor(() => expect(cola.fallidos()[0].enviando).toBe(false));
    cola.seCerro("b");
    expect(cola.fallidos()).toMatchObject([{ abiertos: [] }]);
  });
  it("quedan todos a la vista; el de la hoja abierta sale al cerrarla", async () => {
    const cola = crearColaDeNoSePudo();
    const nunca: Mandar = async () => null;
    const cerrar = cola.enHoja("302");
    await cola.decir(dicho("301", nunca));
    await cola.decir(dicho("302", nunca));
    expect(cola.fallidos().map((x) => x.id)).toEqual(["301"]);
    cerrar();
    expect(cola.fallidos().map((x) => x.id)).toEqual(["301", "302"]);
    cola.descartar("301");
    expect(cola.fallidos().map((x) => x.id)).toEqual(["302"]);
  });
  it("decirlo otra vez igual conserva la clave; ya guardado, es otro", async () => {
    const cola = crearColaDeNoSePudo();
    const mandar = vi.fn<Mandar>().mockResolvedValue(null);
    await cola.decir(dicho("301", mandar));
    mandar.mockResolvedValue(OK);
    await cola.decir(dicho("301", mandar));
    await cola.decir(dicho("301", mandar));
    const claves = mandar.mock.calls.map(([x]) => x.clave);
    expect(claves[2]).toBe(claves[0]);
    expect(claves[3]).not.toBe(claves[0]);
  });
  it("protege la página solo mientras haya algo que se pueda guardar", async () => {
    const alHaberPendientes = vi.fn();
    const cola = crearColaDeNoSePudo({ alHaberPendientes });
    await cola.decir(dicho("301", async () => null));
    cola.seCerro("301");
    expect(alHaberPendientes.mock.calls).toEqual([[true], [false]]);
  });
});
