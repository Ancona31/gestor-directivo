import { describe, expect, it } from "vitest";
import {
  esClienteDesactualizado,
  hayVersionNueva,
  leerRecargaHacia,
  puedeRecargarHacia,
  puedeRecargarSola,
  VENTANA_MISMA_VERSION_MS,
  VENTANA_SIN_CICLO_MS,
  VERSION_APP,
} from "./version-nueva";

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

describe("hayVersionNueva (comparación con /api/version)", () => {
  it("otra versión en el servidor: sí", () => {
    expect(hayVersionNueva("dpl_aaa", "dpl_bbb")).toBe(true);
    expect(hayVersionNueva("local", "otra")).toBe(true);
  });

  it("la misma (con espacios de más): no", () => {
    expect(hayVersionNueva("dpl_aaa", "dpl_aaa")).toBe(false);
    expect(hayVersionNueva("dpl_aaa", " dpl_aaa\n")).toBe(false);
  });

  it("sin dato del servidor o respuesta rara: no (nunca se recarga a ciegas)", () => {
    for (const v of [undefined, null, "", "   ", 7, {}, ["x"]])
      expect(hayVersionNueva("dpl_aaa", v)).toBe(false);
    expect(hayVersionNueva("", "dpl_bbb")).toBe(false);
  });

  it("fuera de Vercel la compilación se llama «local»", () => {
    expect(VERSION_APP).toBe("local");
  });
});

describe("puedeRecargarHacia (sin bucles de recarga)", () => {
  const ahora = 1_000_000;
  it("primera vez hacia una versión: sí", () => {
    expect(puedeRecargarHacia("v2", null, ahora)).toBe(true);
  });

  it("ya se recargó hacia esa misma versión hace poco y no llegó: no", () => {
    expect(puedeRecargarHacia("v2", { hacia: "v2", en: ahora - 1_000 }, ahora)).toBe(false);
    expect(
      puedeRecargarHacia("v2", { hacia: "v2", en: ahora - VENTANA_MISMA_VERSION_MS + 1 }, ahora),
    ).toBe(false);
  });

  it("otra versión más nueva, o pasó el lapso: sí", () => {
    expect(puedeRecargarHacia("v3", { hacia: "v2", en: ahora - 1_000 }, ahora)).toBe(true);
    expect(
      puedeRecargarHacia("v2", { hacia: "v2", en: ahora - VENTANA_MISMA_VERSION_MS }, ahora),
    ).toBe(true);
  });

  it("lee lo guardado y descarta lo roto", () => {
    expect(leerRecargaHacia(JSON.stringify({ hacia: "v2", en: 5 }))).toEqual({
      hacia: "v2",
      en: 5,
    });
    expect(leerRecargaHacia(null)).toBeNull();
    expect(leerRecargaHacia("{roto")).toBeNull();
    expect(leerRecargaHacia(JSON.stringify({ hacia: 3, en: 5 }))).toBeNull();
    expect(leerRecargaHacia(JSON.stringify({ hacia: "v2", en: "ayer" }))).toBeNull();
  });
});
