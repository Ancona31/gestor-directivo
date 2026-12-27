import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "./cookies";
import { leerDetallesDeResidentes } from "./personal-lista";

/** Un cliente que contesta lo mismo a cualquier filtro de cada tabla. */
function cliente(tablas: Record<string, unknown[]>, pedidas: string[] = []) {
  const consulta = (data: unknown[]) => {
    const c: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) => Promise.resolve({ data, error: null }).then(listo),
    };
    for (const m of ["select", "eq", "in", "is", "order"]) c[m] = () => c;
    return c;
  };
  return {
    from: (tabla: string) => {
      pedidas.push(tabla);
      return consulta(tablas[tabla] ?? []);
    },
  } as unknown as ClienteSupabase;
}

describe("leerDetallesDeResidentes", () => {
  it("quien terminó su rotación conserva su grado y su última guardia", async () => {
    const detalles = await leerDetallesDeResidentes(
      cliente({
        personal_lista: [{ id: "sigue", grado: "R1", guardia: "A" }],
        residentes: [
          { personal_id: "sigue", grado: "R1" },
          { personal_id: "termino", grado: "R2" },
          { personal_id: "sin-guardia", grado: "R3" },
        ],
        guardia_asignaciones: [
          { residente_id: "termino", guardias: { nombre: "B" } },
          { residente_id: "termino", guardias: { nombre: "C" } },
        ],
      }),
    );
    expect(detalles).toEqual({
      sigue: "R1 · Guardia A",
      termino: "R2 · Guardia C",
      "sin-guardia": "R3",
    });
  });

  it("si todos siguen, no pide las guardias de antes", async () => {
    const pedidas: string[] = [];
    await leerDetallesDeResidentes(
      cliente(
        {
          personal_lista: [{ id: "a", grado: "R1", guardia: null }],
          residentes: [{ personal_id: "a", grado: "R1" }],
        },
        pedidas,
      ),
    );
    expect(pedidas).toEqual(["personal_lista", "residentes"]);
  });
});
