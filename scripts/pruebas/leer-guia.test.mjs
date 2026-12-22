import { describe, expect, it } from "vitest";
import { direccion, indice, limpiar, secciones, tomarSeccion } from "../leer-guia.mjs";

const PAGINA = `<!-- {"title":"Barras"} -->
# Barras
![foto](a.png)
Intro.
## Plataformas
### iOS, iPadOS
Abajo.
### tvOS
Arriba.
#### Detalle de tvOS
Más.
### watchOS
Nada.
## Código
\`\`\`
# esto no es un título
\`\`\`
## Resources
Ligas.
## Change log
|Date|Changes|
|---|---|
|June 8, 2026|Cambio nuevo.|
|May 1, 2025|Cambio viejo.|
`;

describe("leer-guia", () => {
  it("arma la dirección oficial de cada sitio y rechaza lo demás", () => {
    expect(direccion("apple", "tab-bars")).toBe(
      "https://developer.apple.com/design/human-interface-guidelines/tab-bars.md",
    );
    expect(direccion("android", "/design/ui/mobile/")).toBe(
      "https://developer.android.com/design/ui/mobile.md.txt",
    );
    for (const [sitio, pagina] of [
      ["otro", "x"],
      ["constructor", "x"],
      ["apple", "../x"],
      ["apple", "x?y=1"],
      ["apple", "https://ejemplo.test"],
      ["apple", undefined],
    ]) {
      expect(() => direccion(sitio, pagina)).toThrow();
    }
  });

  it("en Apple quita otras plataformas y dice cuáles, y da la fecha del último cambio", () => {
    const { partes, omitidas, actualizada } = limpiar(PAGINA, "apple");
    const titulos = partes.map((p) => p.titulo);
    expect(titulos).toEqual(["Barras", "Plataformas", "iOS, iPadOS", "Código"]);
    expect(omitidas).toEqual(["tvOS", "watchOS"]);
    expect(actualizada).toBe("June 8, 2026");
    expect(partes[0].texto).not.toContain("foto");
  });

  it("en los demás sitios conserva todas las secciones", () => {
    expect(limpiar(PAGINA, "expo").partes).toHaveLength(9);
  });

  it("en Android omite los bloques de código", () => {
    const { partes } = limpiar(PAGINA, "android");
    const codigo = partes.find((p) => p.titulo === "Código").texto;
    expect(codigo).toContain("(código omitido)");
    expect(codigo).not.toContain("esto no es un título");
  });

  it("toma las secciones que coinciden con sus subsecciones y lista los títulos", () => {
    const partes = secciones(`Antes.\n${PAGINA}`);
    expect(tomarSeccion(partes, "(inicio)").map((p) => p.titulo)).toEqual(["(inicio)"]);
    expect(tomarSeccion(partes, "OS").map((p) => p.titulo)).toEqual([
      "iOS, iPadOS",
      "tvOS",
      "Detalle de tvOS",
      "watchOS",
    ]);
    expect(tomarSeccion(partes, "tvos").map((p) => p.titulo)).toEqual(["tvOS", "Detalle de tvOS"]);
    expect(tomarSeccion(partes, "no existe")).toEqual([]);
    expect(indice(partes)).toContain("  - Plataformas (");
  });
});
