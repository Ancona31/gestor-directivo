import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerAntecedentesSinContestar } from "./sin-contestar";

const cliente = (r: unknown) =>
  ({
    schema: () => ({
      rpc: async () => {
        if (r instanceof Error) throw r;
        return r;
      },
    }),
  }) as unknown as ClienteSupabase;

describe("preguntas cerradas sin respuesta", () => {
  it("por estancia, solo las que se conocen", async () => {
    const m = await leerAntecedentesSinContestar(
      cliente({ data: { "e-1": ["anticoagulante", "otra"], "e-2": null }, error: null }),
    );
    expect(m?.get("e-1")).toEqual(["anticoagulante"]);
    expect(m?.get("e-2")).toEqual([]);
  });

  it("si no se pudo leer es null, no «todas contestadas»", async () => {
    for (const r of [{ data: null, error: { message: "x" } }, { data: [] }, new Error("sin red")])
      expect(await leerAntecedentesSinContestar(cliente(r))).toBeNull();
  });
});
