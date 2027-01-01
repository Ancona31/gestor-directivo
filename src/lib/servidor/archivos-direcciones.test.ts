import { describe, expect, it, vi } from "vitest";
import { urlsDeLectura } from "./archivos";

vi.mock("@/lib/servidor/privilegiado/archivos", () => ({ confirmarArchivoSubido: vi.fn() }));
const conClave = vi.hoisted(() => ({ firmar: vi.fn() }));
vi.mock("@/lib/servidor/privilegiado/cliente", () => ({
  clientePrivilegiado: () => ({ storage: { from: () => ({ createSignedUrls: conClave.firmar }) } }),
}));

/** La sesión abre y la clave firma: «ajeno» no se puede ver y Storage no firma «sin-firma». */
function cliente() {
  const abrir = vi.fn(async (_fn: string, a: { p_archivo: string; p_accion: string }) =>
    a.p_archivo === "ajeno"
      ? { data: null, error: { code: "P0002", message: "Archivo no disponible" } }
      : { data: [{ bucket: "evidencia", ruta: `r/${a.p_archivo}`, mime: "image/jpeg" }] },
  );
  const firmar = conClave.firmar
    .mockReset()
    .mockImplementation(async (rutas: string[], segundos: number) => ({
      data: rutas.map((path) => ({
        path,
        signedUrl: path === "r/sin-firma" ? null : `https://prueba/${path}?s=${segundos}`,
      })),
    }));
  return {
    abrir,
    firmar,
    // Sin `storage`: con la sesión no se firma nada.
    c: { schema: () => ({ rpc: abrir }) } as never,
  };
}

describe("urlsDeLectura", () => {
  it("abre cada archivo por separado (una lectura «ver» cada uno) y firma todo en un viaje", async () => {
    const { abrir, firmar, c } = cliente();
    expect(await urlsDeLectura(c, ["a", "ajeno", "b", "sin-firma"])).toEqual({
      a: { url: "https://prueba/r/a?s=60", mime: "image/jpeg" },
      b: { url: "https://prueba/r/b?s=60", mime: "image/jpeg" },
    });
    expect(abrir.mock.calls.map(([, a]) => a)).toEqual(
      ["a", "ajeno", "b", "sin-firma"].map((p_archivo) => ({ p_archivo, p_accion: "ver" })),
    );
    expect(firmar.mock.calls).toEqual([[["r/a", "r/b", "r/sin-firma"], 60]]);
  });

  it("si nada se puede ver, no le pide nada a Storage", async () => {
    const { firmar, c } = cliente();
    expect(await urlsDeLectura(c, ["ajeno"])).toEqual({});
    expect(firmar).not.toHaveBeenCalled();
  });
});
