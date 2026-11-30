import { describe, expect, it } from "vitest";
import { esClienteDesactualizado, puedeRecargarSola, VENTANA_SIN_CICLO_MS } from "./version-nueva";

function conNombre(name: string, message = "x") {
  const e = new Error(message);
  e.name = name;
  return e;
}

describe("esClienteDesactualizado", () => {
  it("acción de servidor de un despliegue anterior", () => {
    expect(esClienteDesactualizado(conNombre("UnrecognizedActionError"))).toBe(true);
    expect(
      esClienteDesactualizado(
        new Error(
          'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
        ),
      ),
    ).toBe(true);
  });

  it("fragmento de JavaScript que ya no existe (Chrome, Safari, Firefox)", () => {
    expect(esClienteDesactualizado(conNombre("ChunkLoadError"))).toBe(true);
    expect(
      esClienteDesactualizado(new Error("Failed to load chunk /_next/static/chunks/a1.js")),
    ).toBe(true);
    expect(
      esClienteDesactualizado(new TypeError("Failed to fetch dynamically imported module: /x.js")),
    ).toBe(true);
    expect(esClienteDesactualizado(new TypeError("Importing a module script failed."))).toBe(true);
    expect(
      esClienteDesactualizado(new TypeError("error loading dynamically imported module: /x.js")),
    ).toBe(true);
  });

  it("mira la causa encadenada", () => {
    expect(
      esClienteDesactualizado(new Error("envoltura", { cause: conNombre("ChunkLoadError") })),
    ).toBe(true);
  });

  it("los errores comunes no son de versión", () => {
    expect(esClienteDesactualizado(new TypeError("x is undefined"))).toBe(false);
    expect(esClienteDesactualizado(new TypeError("Failed to fetch"))).toBe(false);
    expect(esClienteDesactualizado(null)).toBe(false);
    expect(esClienteDesactualizado("Failed to load chunk")).toBe(false);
  });
});

describe("puedeRecargarSola", () => {
  it("la primera vez sí; otra vez enseguida no (sin ciclos de recarga)", () => {
    expect(puedeRecargarSola(null, 1000)).toBe(true);
    expect(puedeRecargarSola(1000, 1000 + VENTANA_SIN_CICLO_MS - 1)).toBe(false);
    expect(puedeRecargarSola(1000, 1000 + VENTANA_SIN_CICLO_MS)).toBe(true);
    expect(puedeRecargarSola(Number.NaN, 5)).toBe(true);
  });
});
