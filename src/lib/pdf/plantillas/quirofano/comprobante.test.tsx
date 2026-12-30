/** El comprobante del paciente (1491): una sola media carta, con lo suyo y nada más. Datos ficticios. */
import { execFileSync } from "node:child_process";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { comprobanteDeLaBase } from "@/lib/dominio/quirofano/comprobante";
import { contarHojasPDF } from "@/lib/servidor/censo-impreso";
import { renderizarPDF } from "../../renderizar";
import { PlantillaComprobante } from "./comprobante";
import { MEMBRETE_QUIROFANO_FABRICA } from "./hojas";

const URL_PACIENTE =
  "https://argus.ejemplo/atencion/pac_0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";
const DE_LA_BASE = {
  paciente: "Paciente Ficticia",
  cirugia: "Reemplazo total de cadera, lado izquierdo",
  medico: "Dra. Prueba Uno",
  solicitada_el: "2026-12-29",
  servicio: "Ortopedia",
};

async function hoja(cambio: Partial<typeof DE_LA_BASE> = {}, urlPaciente: string | null = null) {
  const comprobante = comprobanteDeLaBase({ ...DE_LA_BASE, ...cambio })!;
  const pdf = await renderizarPDF(
    createElement(PlantillaComprobante, {
      comprobante,
      urlPaciente,
      membrete: {
        ...MEMBRETE_QUIROFANO_FABRICA,
        unidad: "Hospital Ficticio",
        servicio: comprobante.servicio,
        zona: "America/Mexico_City",
      },
    }),
  );
  const leer = (orden: string, args: string[]) =>
    execFileSync(orden, args, { input: pdf }).toString();
  const cajas = [
    ...leer("pdftotext", ["-bbox", "-", "-"]).matchAll(/yMin="([\d.]+)".*?yMax="([\d.]+)"/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);
  return {
    pdf,
    texto: leer("pdftotext", ["-raw", "-", "-"]).replace(/\s+/g, " ").trim(),
    medida: /Page size:\s+(.*?) pts/.exec(leer("pdfinfo", ["-"]))?.[1],
    abajo: Math.max(...cajas.map((c) => c[1])),
  };
}

describe("comprobante del paciente", () => {
  it("dice lo de la maqueta en una media carta", async () => {
    const h = await hoja({}, URL_PACIENTE);
    expect(contarHojasPDF(h.pdf)).toBe(1);
    expect(h.medida).toBe("612 x 396");
    for (const t of [
      "Hospital Ficticio · Ortopedia",
      "Tu cirugía ya está solicitada",
      "Paciente Ficticia",
      "Reemplazo total de cadera, lado izquierdo",
      "Dra. Prueba Uno",
      "29 de diciembre de 2026",
      "Escanea este código para ver si ya tienes fecha tentativa. Te pide tu número de seguridad social.",
      "Este papel no es una fecha de cirugía. Guárdalo para revisar tu fecha.",
    ])
      expect(h.texto).toContain(t);
  });

  it("sin dirección para el paciente, sale sin el código ni su instrucción", async () => {
    const h = await hoja();
    expect(h.texto).not.toContain("Escanea");
    expect(h.texto).toMatch(/Este papel no es una fecha de cirugía\.$/);
  });

  it("con lo más largo que se puede escribir, todo cabe", async () => {
    const h = await hoja(
      {
        paciente: "Nombre Muy Largo ".repeat(7).trim(),
        cirugia: "Osteosíntesis de fractura ".repeat(11).slice(0, 285) + " última palabra",
        medico: "Dra. Apellidos Compuestos ".repeat(4).trim(),
      },
      URL_PACIENTE,
    );
    expect(contarHojasPDF(h.pdf)).toBe(1);
    expect(h.texto).toContain("última palabra");
    expect(h.texto).toContain("Guárdalo para revisar tu fecha.");
    expect(h.abajo).toBeLessThan(396 - 20);
  });

  it("lo que no es un comprobante no se imprime", () => {
    for (const x of [
      null,
      {},
      { ...DE_LA_BASE, paciente: "" },
      { ...DE_LA_BASE, solicitada_el: "ayer" },
    ])
      expect(comprobanteDeLaBase(x)).toBeNull();
  });
});
