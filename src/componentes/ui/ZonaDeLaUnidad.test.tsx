import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useZona, ZonaDeLaUnidad } from "./ZonaDeLaUnidad";

const Pinta = () => <b>{useZona()}</b>;

describe("useZona", () => {
  it("da la zona de su unidad; dos a la vez no se mezclan", () => {
    expect(
      renderToStaticMarkup(
        <>
          <ZonaDeLaUnidad zona="America/Tijuana">
            <Pinta />
          </ZonaDeLaUnidad>
          <ZonaDeLaUnidad zona="America/Cancun">
            <Pinta />
          </ZonaDeLaUnidad>
        </>,
      ),
    ).toBe("<b>America/Tijuana</b><b>America/Cancun</b>");
  });

  it("también cuando llega como promesa, como la entrega el layout", async () => {
    const flujo = await renderToReadableStream(
      <ZonaDeLaUnidad zona={Promise.resolve("America/Tijuana")}>
        <Pinta />
      </ZonaDeLaUnidad>,
    );
    expect(await new Response(flujo).text()).toContain("<b>America/Tijuana</b>");
  });

  it("sin proveedor, o sin zona en él, falla y lo dice", async () => {
    expect(() => renderToStaticMarkup(<Pinta />)).toThrow("falta <ZonaDeLaUnidad>");
    await expect(
      renderToReadableStream(
        <ZonaDeLaUnidad zona={Promise.resolve(null)}>
          <Pinta />
        </ZonaDeLaUnidad>,
        { onError: () => {} },
      ),
    ).rejects.toThrow("falta <ZonaDeLaUnidad>");
  });
});
