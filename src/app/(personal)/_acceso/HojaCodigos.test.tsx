import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import { trazoQr } from "@/lib/acceso/qr";
import { HojaCodigos, type DatosHoja, type TiraCodigo } from "./HojaCodigos";

// Datos ficticios (maqueta K).
const TIRAS: TiraCodigo[] = [
  {
    persona: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    nombre: "Dra. Wendy Recién Llegada",
    grupo: "Residente",
    codigo: "6157",
    venceEn: "2026-12-17T16:00:00Z",
    fin: "2027-01-31",
  },
  {
    persona: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
    nombre: "Dr. Alan Nuevo Ingreso",
    grupo: "Residente",
    codigo: "4829",
    venceEn: "2026-12-17T16:00:00Z",
  },
];
const DATOS: DatosHoja = {
  hospital: "Hospital General de Zona (demo)",
  servicio: "Cirugía General",
  codigoHospital: "hgz-demo",
  origen: "https://entrar.ejemplo.mx",
};

const pinta = (hoja: ReactNode, zona = "America/Mexico_City") =>
  renderToStaticMarkup(<ZonaDeLaUnidad zona={zona}>{hoja}</ZonaDeLaUnidad>);

describe("hoja imprimible de códigos (maqueta K)", () => {
  it("una tira por persona con su nombre, su código, la vigencia, la dirección y los 3 pasos", () => {
    const html = pinta(<HojaCodigos tiras={TIRAS} datos={DATOS} />);
    expect(html.match(/data-tira=""/g)).toHaveLength(2);
    expect(html).toContain("Hospital General de Zona (demo) · Cirugía General");
    expect(html).toContain("Dra. Wendy Recién Llegada");
    expect(html).toContain("Residente · Cirugía General · hasta el 31 ene");
    expect(html).toContain("6157");
    expect(html).toContain("Válido hasta el 17 dic · sirve una sola vez");
    expect(html).toContain(
      "Escanea el QR con la cámara de tu teléfono (o entra a la dirección, toca «Tengo un código», escribe tu nombre y el código).",
    );
    // La dirección da vuelta solo después de cada «/» (360 px): <wbr> entre las partes.
    expect(html.replace(/<[^>]+>/g, "")).toContain("entrar.ejemplo.mx/h/hgz-demo");
    expect(html).toContain("entrar.ejemplo.mx/<wbr/>");
    expect(html).toContain("Crea tu PIN de 6 números.");
    expect(html).toContain(
      "Recorta por la línea punteada y entrega cada tira en persona. No las dejes en el escritorio.",
    );
    // Un QR de verdad por tira (trazo del código, no un dibujo).
    expect(html.match(/aria-label="QR del código de [^"]+"/g)).toHaveLength(2);
    expect(html).toMatch(/<path d="M\d+ \d+h\d+v1h-\d+z/);
  });

  it("el QR lleva a la persona y su código en el fragmento (#), nunca en la consulta (?c=)", () => {
    const html = pinta(<HojaCodigos tiras={TIRAS.slice(0, 1)} datos={DATOS} />);
    const { d } = trazoQr(
      "https://entrar.ejemplo.mx/h/hgz-demo#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=6157",
    );
    expect(html).toContain(`d="${d}"`);
    expect(html).not.toContain("?c=");
  });

  it("sin dirección fija del hospital: sin QR ni dirección", () => {
    const html = pinta(
      <HojaCodigos tiras={TIRAS.slice(0, 1)} datos={{ ...DATOS, codigoHospital: null }} />,
    );
    expect(html).not.toContain("QR del código");
    expect(html).not.toContain("/h/");
    expect(html).toContain("6157");
  });

  it("el día en que vence es el del hospital", () => {
    const tiras = [{ ...TIRAS[1], venceEn: "2026-12-17T06:30:00Z" }];
    expect(pinta(<HojaCodigos tiras={tiras} datos={DATOS} />)).toContain("Válido hasta el 17 dic");
    expect(pinta(<HojaCodigos tiras={tiras} datos={DATOS} />, "America/Tijuana")).toContain(
      "Válido hasta el 16 dic",
    );
  });
});
