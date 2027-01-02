import { describe, expect, it, vi } from "vitest";
import type { Mirador } from "./desde";
import { mirarLectura } from "./lectura-por-cambios";

const cursor = (n: number) => `${"a".repeat(16)}.${n}:${n}:`;
/** Deja pasar lo que ya llegó. */
const pasa = () => new Promise((r) => setTimeout(r, 0));

function armar(inicial: string | null = cursor(10)) {
  const lecturas: ((r: { cursor: string; valor: string }) => void)[] = [];
  const recibido: string[] = [];
  const mirando = { pintado: vi.fn(), termino: vi.fn(), dejar: vi.fn() };
  let mirador: Mirador | null = null;
  const esta = mirarLectura<string>({
    clases: "asignados",
    cursor: inicial,
    leer: () => new Promise((r) => lecturas.push(r)),
    recibir: (v) => recibido.push(v),
    guardando: () => false,
    yo: null,
    mirar: (m) => {
      mirador = m;
      return mirando as never;
    },
  });
  const pedir = () => mirador!.aplicar("todo", { tx: [], cursor: null }, null);
  return { lecturas, recibido, mirando, esta, pedir, mira: () => mirador };
}

describe("una lista que se lee aparte, con red lenta", () => {
  it("la respuesta vieja que llega después de la nueva no la tapa, y suelta la lectura", async () => {
    const a = armar();
    a.pedir();
    a.pedir();
    a.lecturas[1]({ cursor: cursor(12), valor: "nueva" });
    await pasa();
    a.lecturas[0]({ cursor: cursor(11), valor: "vieja" });
    await pasa();
    expect(a.recibido).toEqual(["nueva"]);
    expect(a.mirando.pintado.mock.calls).toEqual([[cursor(12)]]);
    expect(a.mirando.termino).toHaveBeenCalledTimes(2);
  });

  it("tampoco tapa lo que ya trajo la página; lo que llega en orden sí se ve", async () => {
    const a = armar();
    a.pedir();
    a.esta.pintado(cursor(15));
    a.lecturas[0]({ cursor: cursor(14), valor: "vieja" });
    await pasa();
    a.pedir();
    a.lecturas[1]({ cursor: cursor(15), valor: "igual" });
    await pasa();
    a.pedir();
    a.lecturas[2]({ cursor: cursor(16), valor: "nueva" });
    await pasa();
    expect(a.recibido).toEqual(["igual", "nueva"]);
  });

  it("si la página llegó antes que la primera lectura, la lista queda mirando desde lo de la página", async () => {
    const a = armar(null);
    a.esta.pintado(cursor(15));
    a.lecturas[0]({ cursor: cursor(14), valor: "vieja" });
    await pasa();
    expect(a.recibido).toEqual([]);
    expect(a.mira()!.cursor).toBe(cursor(15));
  });
});
