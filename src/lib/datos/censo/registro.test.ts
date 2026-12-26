import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerRegistroEstancia } from "./lectura";

const cerrado = (id: string, nota: string) => ({
  id,
  tipo: "otro",
  descripcion: `Pendiente ${id}`,
  estado: "resuelto",
  cerrado_en: "2026-12-26T10:00:00Z",
  cierre_nota: nota,
});

/** Contesta cada tabla con sus filas, sin mirar los filtros. */
function clienteFalso(filas: Record<string, unknown[]>, deshechos: string[]) {
  const consulta = (tabla: string) => {
    const r = { data: filas[tabla] ?? [], error: null };
    const c: object = new Proxy(
      {},
      {
        get: (_, k) => (k === "then" ? (f: (x: typeof r) => unknown) => f(r) : () => c),
      },
    );
    return c;
  };
  return {
    from: consulta,
    schema: () => ({ from: consulta, rpc: async () => ({ data: deshechos, error: null }) }),
  } as unknown as ClienteSupabase;
}

describe("registro de cambios de la ficha", () => {
  it("lo que se deshizo no sale como hecho, ni con su nota", async () => {
    const r = await leerRegistroEstancia(
      clienteFalso({ pendientes: [cerrado("a", "Hb 6.5"), cerrado("b", "Listo")] }, ["a"]),
      "e",
    );
    expect(r.map((x) => x.detalle)).toEqual(["Listo"]);
  });
});
