import { describe, expect, it } from "vitest";
import { ETIQUETA_RESULTADO, resultadoDe, tonoEvento } from "./estado-evento";

describe("tonoEvento (QC1: el color del evento es el de su estado)", () => {
  it("«Mi servicio»: programada de piso azul y de consulta externa turquesa, como siempre", () => {
    expect(tonoEvento({ estado: "programada", origen: "piso" }, "servicio")).toBe("piso");
    expect(tonoEvento({ estado: "programada", origen: "externa" }, "servicio")).toBe("externa");
    expect(tonoEvento({ estado: "propuesta", origen: "externa" }, "servicio")).toBe("externa");
    expect(tonoEvento({ estado: "autorizada", origen: "piso" }, "servicio")).toBe("piso");
  });

  it("operada verde, suspendida y cancelada rojas, sea de piso o de consulta externa", () => {
    for (const modo of ["servicio", "colegiado"] as const)
      for (const origen of ["piso", "externa"] as const) {
        expect(tonoEvento({ estado: "realizada", origen }, modo)).toBe("operada");
        expect(tonoEvento({ estado: "suspendida", origen }, modo)).toBe("suspendida");
        expect(tonoEvento({ estado: "cancelada", origen }, modo)).toBe("cancelada");
      }
  });

  it("colegiado: el servicio ya no pinta el evento; programada pizarra y propuesta morada", () => {
    expect(tonoEvento({ estado: "programada", origen: "piso" }, "colegiado")).toBe("programada");
    expect(tonoEvento({ estado: "autorizada", origen: "externa" }, "colegiado")).toBe("programada");
    expect(tonoEvento({ estado: "propuesta", origen: "externa" }, "colegiado")).toBe("propuesta");
  });

  it("el resultado se dice con palabra (no solo con color)", () => {
    expect(resultadoDe({ estado: "programada" })).toBeNull();
    expect(ETIQUETA_RESULTADO[resultadoDe({ estado: "realizada" })!]).toBe("Operada");
    expect(ETIQUETA_RESULTADO[resultadoDe({ estado: "suspendida" })!]).toBe("Suspendida");
    expect(ETIQUETA_RESULTADO[resultadoDe({ estado: "cancelada" })!]).toBe("Cancelada");
  });
});
