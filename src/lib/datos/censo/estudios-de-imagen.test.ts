import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { cerrarConFotos, deshacerHechoConFotos } from "./estudios-de-imagen";
import { sinRespuestaDeLaBase } from "./errores";

type Respuesta = { data?: unknown; error?: { code: string; message: string } };
/** Una base que contesta lo que se le diga a cada función. */
function base(contesta: Record<string, Respuesta>) {
  const llamadas: string[] = [];
  const rpc = vi.fn(async (n: string) => {
    llamadas.push(n);
    return { data: null, error: null, ...contesta[n] };
  });
  return { cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, llamadas };
}
const NO_EXISTE = { error: { code: "PGRST202", message: "Could not find the function" } };
const SE_CAYO = { error: { code: "", message: "TypeError: fetch failed" } };

describe("la app se publicó antes que la 1406", () => {
  it("cerrar con foto cierra como siempre", async () => {
    const { cliente } = base({ fn_cerrar_con_fotos: NO_EXISTE });
    const antes = { pendienteId: "p", estado: "resuelto" as const, nota: "Con foto", cambio: true };
    const d = { pendienteId: "p", archivos: ["a"], clave: "k" };
    expect(await cerrarConFotos(cliente, d, async () => antes)).toEqual(antes);
  });
  it("deshacer reabre y dice que la foto se queda", async () => {
    const { cliente, llamadas } = base({
      fn_deshacer_con_fotos: NO_EXISTE,
      fotos_guardadas: { data: 1 },
    });
    expect(await deshacerHechoConFotos(cliente, "p", "k")).toEqual({ fotoSeQueda: true });
    expect(llamadas).toEqual(["fn_deshacer_con_fotos", "fotos_guardadas", "fn_deshacer_hecho"]);
  });
});

it("si la base no contestó no se prueba otro camino, y el error no lleva texto técnico", async () => {
  const { cliente, llamadas } = base({ fn_deshacer_con_fotos: SE_CAYO });
  const e = await deshacerHechoConFotos(cliente, "p", "k").catch((x: unknown) => x);
  expect(sinRespuestaDeLaBase(e)).toBe(true);
  expect((e as Error).message).toBe("No hubo respuesta. Revisa la conexión y vuelve a intentarlo.");
  expect(llamadas).toEqual(["fn_deshacer_con_fotos"]);
});
