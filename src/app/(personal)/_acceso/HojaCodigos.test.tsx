import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HojaCodigos, type DatosHoja, type TiraCodigo } from "./HojaCodigos";

// Datos ficticios (maqueta K).
const TIRAS: TiraCodigo[] = [
  {
    nombre: "Dra. Wendy Recién Llegada",
    grupo: "Residente",
    codigo: "7KQM-4DXP",
    venceEn: "2026-12-17T16:00:00Z",
    fin: "2027-01-31",
  },
  {
    nombre: "Dr. Alan Nuevo Ingreso",
    grupo: "Residente",
    codigo: "ACDE-FGHJ",
    venceEn: "2026-12-17T16:00:00Z",
  },
];
const DATOS: DatosHoja = {
  hospital: "Hospital General de Zona (demo)",
  servicio: "Cirugía General",
  codigoHospital: "hgz-demo",
  origen: "https://entrar.ejemplo.mx",
};

describe("hoja imprimible de códigos (maqueta K)", () => {
  it("una tira por persona con su nombre, su código, la vigencia, la dirección y los 3 pasos", () => {
    const html = renderToStaticMarkup(<HojaCodigos tiras={TIRAS} datos={DATOS} />);
    expect(html.match(/data-tira=""/g)).toHaveLength(2);
    expect(html).toContain("Hospital General de Zona (demo) · Cirugía General");
    expect(html).toContain("Dra. Wendy Recién Llegada");
    expect(html).toContain("Residente · Cirugía General · hasta el 31 ene");
    expect(html).toContain("7KQM-4DXP");
    expect(html).toContain("Válido hasta el 17 dic · sirve una sola vez");
    expect(html).toContain("entrar.ejemplo.mx/h/hgz-demo");
    expect(html).toContain("Crea tu PIN de 6 números.");
    expect(html).toContain(
      "Recorta por la línea punteada y entrega cada tira en persona. No las dejes en el escritorio.",
    );
    // Un QR de verdad por tira (trazo del código, no un dibujo).
    expect(html.match(/aria-label="QR para entrar con este código"/g)).toHaveLength(2);
    expect(html).toMatch(/<path d="M\d+ \d+h\d+v1h-\d+z/);
  });

  it("sin dirección fija del hospital: sin QR ni dirección", () => {
    const html = renderToStaticMarkup(
      <HojaCodigos tiras={TIRAS.slice(0, 1)} datos={{ ...DATOS, codigoHospital: null }} />,
    );
    expect(html).not.toContain("QR para entrar");
    expect(html).not.toContain("/h/");
    expect(html).toContain("7KQM-4DXP");
  });
});
