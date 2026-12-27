import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerMisSolicitudes } from "./solicitud-externa";

const cliente = (filas: unknown[]) =>
  ({
    schema: () => ({ rpc: async () => ({ data: filas, error: null }) }),
    from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: "x" } }) }) }),
  }) as unknown as ClienteSupabase;
const fila = (estado: string, programada: unknown) => ({
  solicitud_id: "s",
  cirugia_id: "c",
  estado,
  programada,
  retiro: null,
});
const fecha = { fecha: "2027-01-05", turno: "matutino", inicio: null };

describe("la fecha de una solicitud propia", () => {
  it("propuesta: sigue en cola y lo dice; firme: programada", async () => {
    const [p, f, sin] = await leerMisSolicitudes(
      cliente([
        fila("en_cola", { ...fecha, estado: "propuesta" }),
        fila("en_cola", { ...fecha, estado: "programada" }),
        fila("en_cola", null),
      ]),
    );
    expect(p).toMatchObject({ estado: "en_cola", programada: { propuesta: true } });
    expect(f).toMatchObject({ estado: "programada", programada: { propuesta: false } });
    expect(sin).toMatchObject({ estado: "en_cola", programada: null });
  });
});
