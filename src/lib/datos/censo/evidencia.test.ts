import { describe, expect, it, vi } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { leerEvidenciaDelPase } from "./evidencia";

const AHORA = "2026-12-23T15:00:00Z";
const foto = (id: string, mime = "image/jpeg") => ({
  id,
  archivo_id: `archivo-${id}`,
  tipo: mime.startsWith("image/") ? "estudio" : "documento",
  modalidad: "rx",
  titulo: "Prueba",
  mime,
  creado_en: AHORA,
  subido_en: AHORA,
});
const cliente = (sinEvolucion = false) => {
  const datos: Record<string, unknown> = {
    adjuntos_de_estancia: [
      foto("a"),
      foto("b", "application/pdf"),
      foto("c"),
      foto("d"),
      foto("e"),
    ],
    evolucion_de_fotos: { hoy: "2026-12-23", zona: ZONA_HORARIA, series: [] },
    ultimo_pase_de: { desde: "2026-12-22T15:00:00Z", de_pase: true, dia: null, por: null },
  };
  const rpc = async (n: string) =>
    sinEvolucion && n === "evolucion_de_fotos"
      ? { data: null, error: { code: "P0001", message: "falló" } }
      : { data: datos[n], error: null };
  return { schema: () => ({ rpc }) } as never;
};

describe("leerEvidenciaDelPase", () => {
  it("con la tarjeta a la vista, las miniaturas de su tira en la misma respuesta", async () => {
    const ver = vi.fn(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, "mini"])));
    const r = await leerEvidenciaDelPase(cliente(), "e", { ver });
    // Las cuatro de la tira, sin el PDF.
    expect(ver.mock.calls).toEqual([[["archivo-a", "archivo-c", "archivo-d"]]]);
    expect(Object.keys(r.miniaturas)).toHaveLength(3);
  });

  it("las vecinas llegan sin miniaturas, y si algo falla la evidencia se ve igual", async () => {
    expect((await leerEvidenciaDelPase(cliente(), "e")).miniaturas).toEqual({});
    const ver = vi.fn(async () => Promise.reject(new Error("sin base")));
    expect(await leerEvidenciaDelPase(cliente(), "e", { ver })).toMatchObject({ miniaturas: {} });
    const r = await leerEvidenciaDelPase(cliente(true), "e", { ver });
    expect(r.adjuntos).toHaveLength(5);
    expect(r.evolucion).toBeNull();
  });
});
