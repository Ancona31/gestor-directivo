import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuscadorCie } from "./BuscadorCie";

const buscar = async () => [];
const nada = () => {};

describe("BuscadorCie", () => {
  it("sin código: un campo de búsqueda con lista accesible por teclado", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie catalogo="cie10" buscar={buscar} codigo={null} texto="" alCambiar={nada} />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('role="listbox"');
    expect(html).toContain("CIE-10");
    expect(html).toContain("fractura húmero");
    // Hasta elegir el código no se pide el texto.
    expect(html).not.toContain("como quieres que aparezca");
  });

  it("con código: queda a la vista con «Cambiar» y el texto libre para escribir", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        codigo={{
          codigo: "79.35",
          descripcion: "Reducción abierta de fractura con fijación interna, fémur",
        }}
        texto="RAFI de fémur con placa"
        alCambiar={nada}
      />,
    );
    expect(html).toContain("79.35");
    expect(html).toContain("Cambiar");
    expect(html).toContain("Operación como quieres que aparezca");
    expect(html).toMatch(/<textarea[^>]*>RAFI de fémur con placa<\/textarea>/);
    expect(html).not.toContain('role="combobox"');
  });

  it("procedimientos de Quirófano: el texto libre es el «Complemento»", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        sugerir={async () => ({ estado: "no_disponible" })}
        codigo={{ codigo: "81.05", descripcion: "Fusión dorsal y dorsolumbar, técnica posterior" }}
        texto="Instrumentación transpedicular de T9 a T11"
        alCambiar={nada}
      />,
    );
    expect(html).toContain("Complemento");
    expect(html).not.toContain("como quieres que aparezca");
    expect(html).toMatch(/<textarea[^>]*>Instrumentación transpedicular de T9 a T11<\/textarea>/);
  });
});
