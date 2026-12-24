import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearPuestaAlDia } from "./al-dia";
import type { Lote } from "./aplicador";

const X = "0b0e0a0c-0000-4000-8000-00000000000a";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Una lectura de la huella que la prueba suelta cuando quiere (como la red). */
function lecturas() {
  const pendientes: ((v: string | null) => void)[] = [];
  const leer = vi.fn(
    () =>
      new Promise<string | null>((r) => {
        pendientes.push(r);
      }),
  );
  /** Suelta la lectura más vieja con esta huella y deja correr las promesas. */
  const soltar = async (v: string | null) => {
    pendientes.shift()?.(v);
    await vi.advanceTimersByTimeAsync(0);
  };
  return { leer, soltar, enCamino: () => pendientes.length };
}

function armar(inicial: { pintada?: string | null; visible?: boolean; seguro?: boolean } = {}) {
  const estado = {
    pintada: inicial.pintada === undefined ? "A" : inicial.pintada,
    visible: inicial.visible ?? true,
    seguro: inicial.seguro ?? true,
  };
  const lotes: Lote[] = [];
  const l = lecturas();
  const al = crearPuestaAlDia({
    visible: () => estado.visible,
    seguro: () => estado.seguro,
    pintada: () => estado.pintada,
    leerHuella: l.leer,
    aplicar: (lote) => lotes.push(lote),
  });
  /** El refresco aterriza con la huella del servidor de ese momento. */
  const aterriza = (huella: string) => {
    estado.pintada = huella;
    al.refrescoTermino();
  };
  return { estado, lotes, al, ...l, aterriza };
}

describe("al quedar suscrito: la huella con que se pintó contra la de ahora", () => {
  it("pintada con A → suscrito → B: se pone al día UNA vez (todo)", async () => {
    const { lotes, al, leer, soltar, aterriza } = armar();
    al.estado(true);
    expect(leer).toHaveBeenCalledTimes(1);
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
    aterriza("B");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lotes).toHaveLength(1);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("huella igual: no pide nada", async () => {
    const { lotes, al, leer, soltar } = armar();
    al.estado(true);
    await soltar("A");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lotes).toEqual([]);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("sin poder leer la huella de ahora no decide nada (ni lectura de más)", async () => {
    const { lotes, al, soltar } = armar();
    al.estado(true);
    await soltar(null);
    expect(lotes).toEqual([]);
  });

  it("si el servidor no pudo dar la pintada, se pone al día una vez y luego compara con lo leído", async () => {
    const { lotes, al, soltar, aterriza, leer } = armar({ pintada: null });
    al.estado(true);
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
    // El refresco tampoco trajo huella: la base es la última leída.
    aterriza(null as unknown as string);
    al.revisar();
    expect(leer).toHaveBeenCalledTimes(2);
    await soltar("B");
    expect(lotes).toHaveLength(1);
  });
});

describe("sin carreras: un aviso mientras se compara", () => {
  it("no se pierde ni duplica la lectura (huella cambiada): una sola, con todo", async () => {
    const { lotes, al, soltar } = armar();
    al.estado(true);
    al.aviso(X);
    // La ráfaga del aviso se cumple mientras la comparación sigue en camino: espera.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(lotes).toEqual([]);
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lotes).toHaveLength(1);
  });

  it("huella igual: el aviso sale al terminar de comparar, una vez, solo su paciente", async () => {
    const { lotes, al, soltar } = armar();
    al.estado(true);
    al.aviso(X);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(lotes).toEqual([]);
    await soltar("A");
    expect(lotes).toHaveLength(1);
    expect([...(lotes[0] as ReadonlySet<string>)]).toEqual([X]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lotes).toHaveLength(1);
  });

  it("un aviso que llega antes de que la comparación termine y dentro de su ráfaga se junta", async () => {
    const { lotes, al, soltar } = armar();
    al.estado(true);
    al.aviso(X);
    await soltar("B"); // antes de que se cumpla la ráfaga
    expect(lotes).toEqual(["todos"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lotes).toHaveLength(1);
  });

  it("con un refresco nuestro en camino, la comparación espera a que aterrice y usa la huella nueva", async () => {
    const { lotes, al, leer, soltar, aterriza } = armar();
    // Un aviso del canal antes de suscribirse esta pantalla (otra de la pestaña ya lo estaba).
    al.aviso(X);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(lotes).toHaveLength(1);
    // Se suscribe mientras ese refresco viaja: no se lee nada todavía.
    al.estado(true);
    expect(leer).not.toHaveBeenCalled();
    aterriza("B");
    expect(leer).toHaveBeenCalledTimes(1);
    await soltar("B");
    expect(lotes).toHaveLength(1);
  });

  it("dos pedidos seguidos (volver a la pestaña y reconectar) no piden dos lecturas de datos", async () => {
    const { lotes, al, leer, soltar, aterriza } = armar();
    al.estado(true);
    await soltar("A");
    al.estado(false);
    al.revisar(); // volvió a la pestaña mientras la de estado(false) iba en camino
    expect(leer).toHaveBeenCalledTimes(2);
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
    // La segunda espera al refresco y compara con lo nuevo.
    expect(leer).toHaveBeenCalledTimes(2);
    aterriza("B");
    expect(leer).toHaveBeenCalledTimes(3);
    await soltar("B");
    al.estado(true);
    await soltar("B");
    expect(lotes).toHaveLength(1);
  });
});

describe("el mismo camino al reconectar, al volver a la pestaña y sin canal", () => {
  it("reconectar con cambios: una lectura; sin cambios: ninguna", async () => {
    const { lotes, al, soltar, aterriza } = armar();
    al.estado(true);
    await soltar("A");
    al.estado(false);
    await soltar("A");
    expect(lotes).toEqual([]);
    al.estado(true);
    await soltar("C");
    expect(lotes).toEqual(["todos"]);
    aterriza("C");
    al.estado(false);
    await soltar("C");
    al.estado(true);
    await soltar("C");
    expect(lotes).toHaveLength(1);
  });

  it("con la pestaña oculta no lee; al volver, compara", async () => {
    const { estado, lotes, al, leer, soltar } = armar({ visible: false });
    al.estado(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(leer).not.toHaveBeenCalled();
    estado.visible = true;
    al.revisar();
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
  });

  it("sin canal, el sondeo compara con la pintada desde la primera vez (no toma su lectura como base)", async () => {
    const { lotes, al, leer, soltar, aterriza } = armar();
    al.estado(false);
    // Aún dentro de la gracia de entrada: nada.
    await vi.advanceTimersByTimeAsync(4_000);
    expect(leer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(leer).toHaveBeenCalledTimes(1);
    await soltar("B");
    expect(lotes).toEqual(["todos"]);
    aterriza("B");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(leer).toHaveBeenCalledTimes(2);
    await soltar("B");
    expect(lotes).toHaveLength(1);
    // Ya suscrito, el sondeo se detiene.
    al.estado(true);
    await soltar("B");
    const n = leer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(leer).toHaveBeenCalledTimes(n);
  });

  it("modo cuidadoso: si cambió pero no es momento seguro, espera; luego una lectura", async () => {
    const { estado, lotes, al, soltar } = armar({ seguro: false });
    al.estado(true);
    await soltar("B");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lotes).toEqual([]);
    estado.seguro = true;
    al.yaMismo();
    expect(lotes).toEqual(["todos"]);
  });

  it("cancelar suelta todo: ni lecturas ni relojes", async () => {
    const { lotes, al, leer, soltar } = armar();
    al.estado(true);
    al.aviso(X);
    al.cancelar();
    await soltar("B");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lotes).toEqual([]);
    expect(leer).toHaveBeenCalledTimes(1);
  });
});

describe("al volver a la pestaña: qué contesta la comparación", () => {
  it("igual: nada que leer; cambió: la lectura ya la pidió el en vivo, una vez", async () => {
    const { lotes, al, soltar } = armar();
    al.estado(true);
    await soltar("A");
    const igual = al.comparar();
    await soltar("A");
    expect(await igual).toBe("igual");
    expect(lotes).toEqual([]);
    const cambio = al.comparar();
    await soltar("B");
    expect(await cambio).toBe("cambio");
    expect(lotes).toEqual(["todos"]);
  });

  it("no se pudo: sin canal, oculta, sin la huella de ahora, sin la pintada o al irse", async () => {
    const { al, soltar, estado } = armar();
    expect(await al.comparar()).toBe("no-se-pudo");
    al.estado(true);
    await soltar("A");
    estado.visible = false;
    expect(await al.comparar()).toBe("no-se-pudo");
    estado.visible = true;
    const sinAhora = al.comparar();
    await soltar(null);
    expect(await sinAhora).toBe("no-se-pudo");
    estado.pintada = null;
    const sinPintada = al.comparar();
    await soltar("A");
    expect(await sinPintada).toBe("no-se-pudo");
    const alIrse = al.comparar();
    al.cancelar();
    expect(await alIrse).toBe("no-se-pudo");
  });

  it("sin la pintada y con una hoja abierta (el en vivo espera): tampoco se da por leído", async () => {
    const { al, soltar, lotes } = armar({ pintada: null, seguro: false });
    al.estado(true);
    const r = al.comparar();
    await soltar("B");
    expect(await r).toBe("no-se-pudo");
    expect(lotes).toEqual([]);
  });

  it("usa la comparación que ya va en camino, no otra", async () => {
    const { al, leer, soltar } = armar();
    al.estado(true);
    const r = al.comparar();
    await soltar("A");
    expect(await r).toBe("igual");
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("si la que va en camino es la de un aviso propio, contesta la siguiente", async () => {
    const { al, leer, soltar } = armar();
    al.estado(true);
    await soltar("A");
    al.aviso(X, true);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(leer).toHaveBeenCalledTimes(2);
    const r = al.comparar();
    await soltar("A");
    await soltar("A");
    expect(await r).toBe("igual");
    expect(leer).toHaveBeenCalledTimes(3);
  });
});
