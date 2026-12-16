import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { QuirofanoEnPiso } from "@/lib/dominio/censo/quirofano-en-piso";
import { QuirofanoEnFicha } from "./QuirofanoEnFicha";

// Datos ficticios.
const CIRUGIA = "0f6a3c1e-1111-4222-8333-944455556666";
const programado: QuirofanoEnPiso = {
  operaciones: [],
  suspension: null,
  programacion: {
    fecha: "2026-12-16",
    turno: "matutino",
    inicio: "2026-12-16T14:00:00+00:00",
    texto: "16 de diciembre, turno matutino, primera hora",
    cirugia_id: CIRUGIA,
  },
};

describe("Imprimir hoja quirúrgica en la ficha", () => {
  it("con cirugía programada se ve, a la vista, para cualquiera del servicio", () => {
    const html = renderToStaticMarkup(<QuirofanoEnFicha q={programado} pendientes={[]} />);
    expect(html).toContain("data-reimprimir-hoja-quirurgica");
    expect(html).toContain("Imprimir hoja quirúrgica");
    expect(html).not.toContain("Reimprimir");
  });

  it("sin programación vigente no hay botón", () => {
    expect(
      renderToStaticMarkup(
        <QuirofanoEnFicha q={{ ...programado, programacion: null }} pendientes={[]} />,
      ),
    ).not.toContain("data-reimprimir-hoja-quirurgica");
    expect(renderToStaticMarkup(<QuirofanoEnFicha q={null} pendientes={[]} />)).toBe("");
  });
});
