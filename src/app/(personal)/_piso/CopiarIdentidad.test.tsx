import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AfiliacionQueSeCopia, NombreQueSeCopia } from "./CopiarIdentidad";

const nada = () => undefined;
const texto = (html: string) => html.replace(/<[^>]+>/g, "");

// Datos ficticios.
describe("copiar desde el encabezado de la ficha", () => {
  it("el nombre es un botón y no lee nada más", () => {
    const html = renderToStaticMarkup(
      <NombreQueSeCopia nombre="Paciente Uno Ficticio" alCopiar={nada} />,
    );
    expect(html).toMatch(/^<button[^>]*data-copiar-nombre/);
    expect(texto(html)).toBe("Paciente Uno Ficticio");
  });

  it("el NSS está a la vista, corrido y con su agregado", () => {
    const html = renderToStaticMarkup(
      <AfiliacionQueSeCopia
        paciente={{ nss: "9900000001", nss_completo: "99000000010", agregado: "1M1980OR" }}
        alCopiar={nada}
      />,
    );
    expect(html).toContain("data-copiar-nss");
    expect(texto(html)).toBe("NSS99000000010 1M1980OR");
  });

  it("sin NSS dice «Provisional» y no hay botón", () => {
    const html = renderToStaticMarkup(
      <AfiliacionQueSeCopia paciente={{ nss: null }} alCopiar={nada} />,
    );
    expect(texto(html)).toBe("NSSProvisional");
    expect(html).not.toContain("<button");
  });
});
