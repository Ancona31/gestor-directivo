import { describe, expect, it } from "vitest";
import { MOTIVO_RETIRO_MAX, MOTIVOS_RETIRO, motivoDeRetiro } from "./solicitud-externa";

// QX (0891): retirar una solicitud de consulta externa mientras no tenga fecha, con motivo.
describe("retirar una solicitud de consulta externa", () => {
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
