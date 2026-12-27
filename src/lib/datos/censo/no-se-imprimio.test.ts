import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "../cookies";
import { marcarSolicitudesImpresas, marcarSolicitudImpresa, noSeImprimieron } from "./operaciones";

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
      x.p_solicitud === "2"
        ? { error: { code: "P0001", message: "R1 Prueba ya le agregó una foto.", details: "" } }
        : {},
    );
    const r = await noSeImprimieron(
      cliente,
      ["1", "2", "3"].map((id) => ({ id, clave: `k${id}` })),
    );
    expect(r.hechas).toEqual(["1", "3"]);
    expect(r.fallas).toHaveLength(1);
    expect(r.fallas[0].id).toBe("2");
    expect(r.fallas[0].error).toContain("ya le agregó una foto");
    expect(llamadas.map(([f]) => f)).toEqual(Array(3).fill("fn_no_se_imprimio"));
    expect(llamadas[2][1]).toEqual({ p_solicitud: "3", p_clave: "k3" });
  });

  it("sin respuesta de la base se cae: no se sabe en qué quedó y se repite con sus claves", async () => {
    const { cliente } = base(() => ({ error: { code: "", message: "TypeError: fetch failed" } }));
    await expect(marcarSolicitudesImpresas(cliente, [{ id: "f", clave: "k" }])).rejects.toThrow();
  });
});
