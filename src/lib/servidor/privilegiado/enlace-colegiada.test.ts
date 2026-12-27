import { describe, expect, it, vi } from "vitest";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";

const llamada = vi.fn();
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => {
    llamada();
    throw new Error("No debió usar la clave");
  },
}));

const { hashDeToken, huellaDeLaColegiada, leerProgramacionPublica, tokenDeEnlace, urlDeEnlace } =
  await import("./enlace-colegiada");

describe("enlace público de la colegiada (E4C)", () => {
  const pimienta = Buffer.alloc(32, 7);
  it("el token es largo, con forma fija, distinto por enlace y por clave del servidor", () => {
    const a = tokenDeEnlace("11111111-1111-4111-8111-111111111111", pimienta);
    const b = tokenDeEnlace("22222222-2222-4222-8222-222222222222", pimienta);
    const c = tokenDeEnlace("11111111-1111-4111-8111-111111111111", Buffer.alloc(32, 8));
    expect(TOKEN_ENLACE.test(a)).toBe(true);
    expect(new Set([a, b, c]).size).toBe(3);
    // La base solo guarda su sha256 (32 bytes).
    expect(hashDeToken(a)).toHaveLength(32);
    expect(urlDeEnlace("https://ejemplo.mx/", a)).toBe(`https://ejemplo.mx/programacion/${a}`);
  });

  it("un token con otra forma ni llega a la base (no se usa la clave)", async () => {
    for (const t of ["", "corto", `${"a".repeat(42)}/`, "a".repeat(44), "../../etc"]) {
      expect(await leerProgramacionPublica(t, "198.51.100.7")).toEqual({ estado: "no_disponible" });
      expect(await huellaDeLaColegiada(t, null)).toBeNull();
    }
    expect(llamada).not.toHaveBeenCalled();
  });
});
