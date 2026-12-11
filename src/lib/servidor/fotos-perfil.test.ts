import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { BUCKET_PERFILES, SEGUNDOS_URL_FOTO, fotosDelServicio } from "./fotos-perfil";

/** Cliente de mentira: solo lo que usa fotosDelServicio (ids y rutas ficticias). */
function cliente(filas: { personal_id: string; ruta: string }[] | null, firmar = true) {
  const rpc = vi.fn(async () => ({ data: filas, error: filas ? null : { code: "42501" } }));
  const createSignedUrls = vi.fn(async (rutas: string[]) => ({
    data: firmar
      ? rutas.map((r) => ({ path: r, signedUrl: `https://ejemplo.invalid/${r}?t=1`, error: null }))
      : null,
    error: firmar ? null : { message: "sin permiso" },
  }));
  const from = vi.fn(() => ({ createSignedUrls }));
  const c = { schema: () => ({ rpc }), storage: { from } } as unknown as ClienteSupabase;
  return { c, rpc, from, createSignedUrls };
}

describe("fotosDelServicio (0809, avatares de Piso)", () => {
  it("una URL firmada corta por persona con foto; sin repetir ni vacíos", async () => {
    const { c, rpc, from, createSignedUrls } = cliente([
      { personal_id: "p1", ruta: "u/s/p1/a.webp" },
    ]);
    const fotos = await fotosDelServicio(c, ["p1", "p2", "p1", ""]);
    expect(rpc).toHaveBeenCalledWith("fotos_de", { p_personas: ["p1", "p2"] });
    expect(from).toHaveBeenCalledWith(BUCKET_PERFILES);
    expect(createSignedUrls).toHaveBeenCalledWith(["u/s/p1/a.webp"], SEGUNDOS_URL_FOTO);
    expect(fotos).toEqual({ p1: "https://ejemplo.invalid/u/s/p1/a.webp?t=1" });
  });

  it("sin personas no consulta; con error o sin firma, mapa vacío (caen a iniciales)", async () => {
    const vacio = cliente([]);
    expect(await fotosDelServicio(vacio.c, [])).toEqual({});
    expect(vacio.rpc).not.toHaveBeenCalled();
    expect(await fotosDelServicio(cliente(null).c, ["p1"])).toEqual({});
    expect(
      await fotosDelServicio(cliente([{ personal_id: "p1", ruta: "r" }], false).c, ["p1"]),
    ).toEqual({});
  });
});
