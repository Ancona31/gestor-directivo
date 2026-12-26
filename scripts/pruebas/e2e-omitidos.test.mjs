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
    ["en una plantilla", 'const t = `\ntest.skip(!process.env.X, "a");\n`;', {}, false],
    ["en una cadena", "const t = 'test.skip(!process.env.X, \\'a\\');';", {}, false],
    ["en un renglón comentado", '// test.skip(!process.env.X, "a");', {}, false],
    [
      "constante solo en un comentario",
      '// const E = process.env.X;\ntest.skip(!E, "a");',
      {},
      false,
    ],
    [
      "constante solo en una plantilla",
      "t(`\nconst E = process.env.X;\n`);\ntest.skip(!E);",
      {},
      false,
    ],
    [
      "variable que puede cambiar",
      'let E = process.env.X;\nE = "1";\ntest.skip(!E, "a");',
      {},
      false,
    ],
    [
      "de verdad, junto a una plantilla",
      'const t = `/*`;\ntest.skip(!process.env.X, "a");',
      {},
      true,
    ],
    ["dentro de un if", 'if (lento) {\ntest.skip(!process.env.X, "a");\n}', {}, false],
    [
      "dentro de un grupo",
      'test.describe("g", () => {\ntest.skip(!process.env.X, "a");\n});',
      {},
      false,
    ],
    ["prueba omitida por título", 'test.skip("a", async () => {});', {}, false],
    ["código que no se entiende", "test.skip(!process.env.X &&& (", {}, false],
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
