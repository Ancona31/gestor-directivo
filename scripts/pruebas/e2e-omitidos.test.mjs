import { describe, expect, it } from "vitest";
import { archivosOmitidos, seOmiteEntero } from "../../e2e/apoyo/omitidos.ts";

describe("seOmiteEntero", () => {
  it.each([
    ["variable sin poner", 'test.skip(!haySupabase || !process.env.X, "a");', {}, true],
    ["variable puesta", 'test.skip(!haySupabase || !process.env.X, "a");', { X: "1" }, false],
    ["en varios renglones", 'test.skip(\n  !hay || !process.env.X,\n  "a",\n);', {}, true],
    ["valor exacto", 'test.skip(process.env.X !== "1", "a");', { X: "0" }, true],
    ["valor exacto, puesto", 'test.skip(process.env.X !== "1", "a");', { X: "1" }, false],
    ["por constante", 'const E = process.env.X;\ntest.skip(!E, "a");', {}, true],
    ["constante que no es del entorno", 'const E = f();\ntest.skip(!E, "a");', {}, false],
    ["solo si falta Supabase", "test.skip(!haySupabase, motivo);", {}, false],
    [
      "dentro de una prueba",
      'test("a", () => {\n  test.skip(!process.env.X, "a");\n});',
      {},
      false,
    ],
    ["con «y»", 'test.skip(!process.env.X && lento, "a");', {}, false],
    ["comentado", '/*\ntest.skip(!process.env.X, "a");\n*/', {}, false],
    ["sin nada", 'test("a", () => {});', {}, false],
  ])("%s", (_, codigo, entorno, espera) => {
    expect(seOmiteEntero(codigo, entorno)).toBe(espera);
  });
});

it("en el CI quita las capturas a mano y deja las pruebas", () => {
  const omitidos = archivosOmitidos("e2e", {});
  expect(omitidos).toContain("capturas-g1-censo.spec.ts");
  expect(omitidos).not.toContain("censo-contraido.spec.ts");
  expect(omitidos).not.toContain("primer-arranque.spec.ts");
});
