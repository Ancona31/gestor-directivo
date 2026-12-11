import { describe, expect, it } from "vitest";
import {
  estadoVisible,
  MOTIVO_RETIRO_MAX,
  MOTIVOS_RETIRO,
  motivoDeRetiro,
  sePuedeRetirar,
  textoRetiro,
} from "./solicitud-externa";

// QX (0891): retirar una solicitud de consulta externa mientras no tenga fecha, con motivo.
describe("retirar una solicitud de consulta externa", () => {
  const retiro = { en: "2026-12-03T15:00:00Z", motivo: "Se resolvió sin cirugía", porMi: true };

  it("solo en la cola, sin fecha y sin retirar", () => {
    expect(sePuedeRetirar({ estado: "en_cola", programada: null, retiro: null })).toBe(true);
    expect(sePuedeRetirar({ estado: "en_cola", programada: { fecha: "2026-12-20" } })).toBe(false);
    for (const estado of ["programada", "suspendida", "realizada", "cancelada"] as const)
      expect(sePuedeRetirar({ estado, programada: null })).toBe(false);
    expect(sePuedeRetirar({ estado: "en_cola", programada: null, retiro })).toBe(false);
  });

  it("una retirada se ve «Retirada», con fecha, quién y motivo", () => {
    expect(estadoVisible({ estado: "cancelada", retiro })).toBe("retirada");
    expect(estadoVisible({ estado: "cancelada", retiro: null })).toBe("cancelada");
    expect(textoRetiro(retiro, "2026-12-03")).toBe(
      "Retirada el 3 de diciembre · Se resolvió sin cirugía",
    );
    expect(textoRetiro({ ...retiro, porMi: false }, "2026-12-03")).toBe(
      "Retirada el 3 de diciembre por la jefatura · Se resolvió sin cirugía",
    );
  });

  it("el motivo es obligatorio: uno de un toque u «Otro» escrito", () => {
    expect(motivoDeRetiro(null, "")).toBeNull();
    expect(motivoDeRetiro("Otro", "   ")).toBeNull();
    expect(motivoDeRetiro(MOTIVOS_RETIRO[0], "")).toBe(MOTIVOS_RETIRO[0]);
    expect(motivoDeRetiro("Otro", "  Lo valorará   otro servicio ")).toBe(
      "Lo valorará otro servicio",
    );
    expect(motivoDeRetiro("Otro", "x".repeat(400))).toHaveLength(MOTIVO_RETIRO_MAX);
  });
});
