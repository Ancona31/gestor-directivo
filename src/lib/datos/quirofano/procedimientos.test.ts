import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { catalogoCie9DeLaMigracion } from "@/lib/dominio/quirofano/pruebas-catalogo-cie9";
import { buscarProcedimientosQuirofano, PEDIR_A_LA_BASE } from "./procedimientos";

const catalogo = catalogoCie9DeLaMigracion();

/** Cliente de mentira: buscar_cie9 responde lo que se le diga; cat_cie9 sale de la migración. */
function cliente(respuesta: { codigo: string; del_servicio?: boolean; descripcion?: string }[]) {
  const pedidos: { texto: string; limite: number }[] = [];
  const c = {
    schema: () => ({
      rpc: async (_f: string, args: { texto: string; limite: number }) => {
        pedidos.push(args);
        return {
          data: respuesta.map((r) => ({
            codigo: r.codigo,
            descripcion: r.descripcion ?? catalogo.get(r.codigo)?.descripcion ?? r.codigo,
            del_servicio: r.del_servicio ?? false,
            procedimiento_id: r.del_servicio ? "p1" : null,
            relevancia: 1,
          })),
          error: null,
        };
      },
    }),
    from: () => ({
      select: () => ({
        in: async (_col: string, codigos: string[]) => ({
          data: codigos.flatMap((x) => (catalogo.has(x) ? [catalogo.get(x)!] : [])),
          error: null,
        }),
      }),
    }),
  } as unknown as ClienteSupabase;
  return { c, pedidos };
}

describe("buscarProcedimientosQuirofano", () => {
  it("pide a la base más de lo que muestra y deja fuera lo que no es cirugía", async () => {
    const { c, pedidos } = cliente([
      { codigo: "87.44" }, // radiografía
      { codigo: "79.32" },
      { codigo: "78.83" }, // procedimiento diagnóstico sobre hueso
      { codigo: "93.11" }, // ejercicio asistido
      { codigo: "79.12" },
    ]);
    const r = await buscarProcedimientosQuirofano(c, "radio cubito");
    expect(pedidos[0]!.limite).toBe(PEDIR_A_LA_BASE);
    expect(r.map((o) => o.codigo)).toEqual(["79.32", "79.12"]);
  });

  it("el diccionario del cirujano sale primero y no se repite", async () => {
    const { c } = cliente([{ codigo: "79.12" }, { codigo: "79.32" }]);
    const r = await buscarProcedimientosQuirofano(c, "RAFI de radio y cúbito");
    expect(r[0]).toMatchObject({ codigo: "79.32", origen: "jerga" });
    expect(r.filter((o) => o.codigo === "79.32")).toHaveLength(1);
  });

  it("un código exacto que no es cirugía no se ofrece", async () => {
    const { c } = cliente([{ codigo: "87.44" }]);
    expect(await buscarProcedimientosQuirofano(c, "87.44")).toEqual([]);
  });

  it("los procedimientos del servicio van antes que el catálogo general", async () => {
    const { c } = cliente([
      { codigo: "80.26" },
      { codigo: "80.6X", del_servicio: true, descripcion: "Meniscectomía artroscópica" },
    ]);
    const r = await buscarProcedimientosQuirofano(c, "artroscop");
    expect(r.map((o) => o.codigo)).toEqual(["80.6X", "80.26"]);
  });
});
