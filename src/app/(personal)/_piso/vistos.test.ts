import { beforeEach, describe, expect, it, vi } from "vitest";

let m: typeof import("./vistos");
let ver: () => ReadonlySet<string>;
beforeEach(async () => {
  vi.resetModules();
  // Fuera de React, el estado se lee directo.
  vi.doMock("react", () => ({
    useSyncExternalStore: (_: unknown, leer: () => unknown) => leer(),
  }));
  m = await import("./vistos");
  ver = () => m.useVistos();
});

describe("la marca «nuevo» de lo que se acaba de ver", () => {
  const x = { id: "a", nuevo: true };
  it("se quita al verlo y vuelve si no se guardó", () => {
    expect(m.sigueNuevo(x, ver())).toBe(true);
    m.darPorVistos(["a", "b"]);
    expect(m.sigueNuevo(x, ver())).toBe(false);
    expect(m.sigueNuevo({ id: "c", nuevo: true }, ver())).toBe(true);
    m.volverANuevos(["a"]);
    expect(m.sigueNuevo(x, ver())).toBe(true);
    expect(ver().has("b")).toBe(true);
  });
  it("no inventa marcas y no pasa a la siguiente persona", async () => {
    expect(m.sigueNuevo({ id: "a", nuevo: false }, ver())).toBe(false);
    m.darPorVistos(["a"]);
    const { anotarRuta } = await import("./barra-sigue");
    anotarRuta("/censo");
    expect(ver().size).toBe(1);
    anotarRuta("/desbloquear");
    expect(ver().size).toBe(0);
  });
});
