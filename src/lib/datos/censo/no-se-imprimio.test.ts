import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "../cookies";
import {
  marcarSolicitudesImpresas,
  marcarSolicitudImpresa,
  noSeImprimieron,
  solicitarVariasSinImprimir,
} from "./operaciones";

type Contesta = (args: Record<string, string>) => { data?: unknown; error?: unknown };
function base(contesta: Contesta) {
  const llamadas: [string, Record<string, string>][] = [];
  const cliente = {
    schema: () => ({
      rpc: async (f: string, args: Record<string, string>) => {
        llamadas.push([f, args]);
        return { data: null, error: null, ...contesta(args) };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas };
}
/** Un UUID ficticio por número. */
const u = (n: number) => `3f2504e0-4f89-41d3-9a0c-${String(n).padStart(12, "0")}`;
const solicitud = (repetida: boolean, clave: string | null, deshecha: string | null = null) => ({
  pendiente_id: "p",
  repetida,
  solicitud: { id: "s", clave_idempotencia: clave, deshecha_en: deshecha },
});

describe("«No se imprimió» y las impresas de varias", () => {
  it("dice si la marcó este toque, también cuando la respuesta llegó al segundo intento", async () => {
    const cambio = async (data: unknown) =>
      (await marcarSolicitudImpresa(base(() => ({ data })).cliente, "f", "k")).cambio;
    expect(await cambio(solicitud(false, "k"))).toBe(true);
    expect(await cambio(solicitud(true, "k"))).toBe(true);
    expect(await cambio(solicitud(true, "de-otro"))).toBe(false);
    // Se marcó con esta clave, pero ya la regresaron: no se ofrece regresarla otra vez.
    expect(await cambio(solicitud(true, "k", "2026-12-26T10:00:00Z"))).toBe(false);
  });

  it("una que la base rechaza no detiene a las demás, y dice por qué", async () => {
    const { cliente, llamadas } = base((x) =>
      x.p_solicitud === u(2)
        ? { error: { code: "P0001", message: "R1 Prueba ya le agregó una foto.", details: "" } }
        : {},
    );
    const r = await noSeImprimieron(
      cliente,
      [1, 2, 3].map((n) => ({ id: u(n), clave: u(n + 10) })),
    );
    expect(r.hechas).toEqual([u(1), u(3)]);
    expect(r.fallas).toHaveLength(1);
    expect(r.fallas[0].id).toBe(u(2));
    expect(r.fallas[0].error).toContain("ya le agregó una foto");
    expect(llamadas.map(([f]) => f)).toEqual(Array(3).fill("fn_no_se_imprimio"));
    expect(llamadas[2][1]).toEqual({ p_solicitud: u(3), p_clave: u(13) });
  });

  it("sin respuesta de la base se cae: no se sabe en qué quedó y se repite con sus claves", async () => {
    const { cliente } = base(() => ({ error: { code: "", message: "TypeError: fetch failed" } }));
    await expect(marcarSolicitudesImpresas(cliente, [{ id: u(1), clave: u(2) }])).rejects.toThrow(
      expect.objectContaining({ codigo: "desconocido" }),
    );
  });

  it("si una no se entiende, no se hace ninguna y lo dice, sin tocar la base", async () => {
    const buena = { id: u(1), clave: u(2) };
    const malas: unknown[] = [
      [],
      null,
      [buena, { id: "x", clave: u(3) }],
      [{ id: u(1) }],
      Array.from({ length: 401 }, () => buena),
    ];
    for (const hacer of [marcarSolicitudesImpresas, solicitarVariasSinImprimir, noSeImprimieron])
      for (const l of malas) {
        const { cliente, llamadas } = base(() => ({}));
        await expect(hacer(cliente, l as never)).rejects.toMatchObject({
          codigo: "dato_invalido",
          message: "No se entendió cuáles.",
        });
        expect(llamadas).toEqual([]);
      }
  });
});
