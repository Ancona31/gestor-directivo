import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerUrgenciasDeLaGuardia } from "./urgencias";

const A = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const B = "4f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const urgencia = (id: string, material: object | null) => ({ id, cirugia_id: id, material });

function cliente(estados: { data: unknown; error: unknown }, vacia = false) {
  const rpc = vi.fn(async (fn: string, args?: object) => {
    void args;
    return fn === "estados_material"
      ? estados
      : {
          data: {
            urgencias: vacia ? [] : [urgencia(A, { nombre: "DHS", estado: "solicitado" })],
            sin_cerrar: vacia ? [] : [urgencia(B, null)],
          },
          error: null,
        };
  });
  return { rpc, c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase };
}

describe("urgencias de la guardia", () => {
  it("lee el material de todas, también las sin cerrar, en una sola consulta", async () => {
    const fila = { opcion: null, estancia_id: null, sin_confirmar: true };
    const { c, rpc } = cliente({
      data: [
        { ...fila, cirugia_id: A, estado: "solicitado", nombre: "DHS" },
        { ...fila, cirugia_id: B, estado: "no_requiere", nombre: null },
      ],
      error: null,
    });
    const r = await leerUrgenciasDeLaGuardia(c);
    expect(r?.urgencias[0].materialPedido).toMatchObject({ estado: "solicitado", nombre: "DHS" });
    expect(r?.sinCerrar[0].materialPedido?.estado).toBe("no_requiere");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith("estados_material", {
      p_cirugias: [A, B],
      p_estancias: [],
    });
  });

  it("sin poder leerlo, la lista sale igual, con lo que se dejó escrito", async () => {
    const { c } = cliente({ data: null, error: { code: "57014", message: "tarde" } });
    const r = await leerUrgenciasDeLaGuardia(c);
    expect(r?.urgencias[0]).toMatchObject({ material: { nombre: "DHS" } });
    expect(r?.urgencias[0].materialPedido).toBeUndefined();
  });

  it("sin urgencias no pregunta por material", async () => {
    const { c, rpc } = cliente({ data: [], error: null }, true);
    await leerUrgenciasDeLaGuardia(c);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
