import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { letraDe, libroDeExcel } from "./excel";

const libro = libroDeExcel(
  {
    nombre: "En espera: cirugía/2026",
    titulos: ["En espera de cirugía", "Servicio «A» & <B>", "Al 30 de diciembre de 2026"],
    encabezados: ["Paciente", "Espera desde", "Días naturales"],
    filas: [
      [
        { texto: '=HYPERLINK("x")\u0007' },
        { texto: "Vie 20 nov", fecha: "2026-11-20" },
        { texto: "40", numero: 40 },
      ],
      [{ texto: "" }, { texto: "" }, { texto: "0", numero: 0 }],
    ],
  },
  new Date("2026-12-30T12:00:00Z"),
);
const crudo = Buffer.from(libro).toString("utf8");

describe("libroDeExcel", () => {
  it("lo escrito va como texto, nunca como fórmula", () => {
    if (process.env.EXCEL_A) writeFileSync(process.env.EXCEL_A, libro);
    expect(crudo).toContain(
      '<c r="A6" s="0" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;x&quot;)</t></is></c>',
    );
    expect(crudo).not.toContain("<f>");
    expect(crudo).toContain("Servicio «A» &amp; &lt;B&gt;");
  });
  it("los números y las fechas llevan su valor", () => {
    expect(crudo).toContain('<c r="B6" s="3"><v>46346</v></c>');
    expect(crudo).toContain('<c r="C6" s="0"><v>40</v></c>');
    expect(crudo).toContain('<c r="C7" s="0"><v>0</v></c>');
  });
  it("letras de columna", () => {
    expect([0, 25, 26, 701, 702].map(letraDe)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});
