import { expect, it } from "vitest";
import { armarHoja } from "@/lib/dominio/atencion-incapacidad";
import { trazoQR } from "../trazo-qr";
import { renderizarPDF } from "../renderizar";
import { HojaDelPaciente } from "./hoja-del-paciente";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

it.each(["error", "cambio"])(
  "cabe en una hoja carta aunque todo sea lo más largo: %s",
  async (tipo) => {
    const largo = (n: number) => "Palabra larga ".repeat(40).slice(0, n).trim();
    const la = armarHoja(
      {
        estado: "abierta",
        identidad: {
          unidad: largo(110),
          servicio: largo(50),
          instituciones: [largo(60), largo(60)],
        },
        documento: {
          tipo,
          anio: 2026,
          numero: 1,
          fecha: "2026-12-28",
          vence: "2027-01-27",
          medico: largo(80),
          paciente: largo(80),
          nss: "0000000014",
          agregado: "1F1980OR",
          detalle: largo(tipo === "cambio" ? 400 : 240),
          empresa: largo(120),
        },
      },
      trazoQR(`https://ejemplo.mx/atencion/documento/${"x".repeat(43)}`),
    );
    if (la.estado !== "abierta") throw new Error("cerrada");
    for (const logos of [
      { principal: PNG, secundario: PNG },
      { principal: null, secundario: PNG },
      { principal: null, secundario: null },
    ]) {
      const pdf = await renderizarPDF(<HojaDelPaciente hoja={la.hoja} logos={logos} />);
      expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
    }
  },
  60_000,
);
