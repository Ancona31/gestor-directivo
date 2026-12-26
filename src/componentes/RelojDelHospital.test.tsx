import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { ProveedorReloj, useReloj } from "./RelojDelHospital";

function Hoy() {
  const { hoy, zona } = useReloj();
  return <p>{`${hoy} ${zona}`}</p>;
}
const pintar = (zona: string | null) =>
  renderToStaticMarkup(
    <ProveedorReloj instante="2026-12-10T06:05:00.000Z" zona={zona}>
      <Hoy />
    </ProveedorReloj>,
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("la zona del hospital", () => {
  it("con zona: el día de ese hospital", () => {
    expect(pintar(ZONA_HORARIA)).toBe(`<p>2026-12-10 ${ZONA_HORARIA}</p>`);
    expect(pintar("America/Tijuana")).toBe("<p>2026-12-09 America/Tijuana</p>");
  });

  it("sin zona, con una que no existe o fuera del proveedor: falla a la vista", () => {
    expect(() => pintar(null)).toThrow("Falta la zona horaria");
    expect(() => pintar("Marte/Olimpo")).toThrow("Marte/Olimpo");
    expect(() => renderToStaticMarkup(<Hoy />)).toThrow("ProveedorReloj");
  });

  it("en producción no tira la pantalla: se lee, avisa en la consola y queda sin zona", () => {
    vi.stubEnv("FALTA_ZONA", "tolerar");
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Con `zona` null, `useCuidarDia` no deja elegir ni guardar un día.
    expect(pintar(null)).toBe("<p>2026-12-10 null</p>");
    expect(consola).toHaveBeenCalled();
  });
});
