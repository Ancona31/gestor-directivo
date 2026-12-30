import { describe, expect, it } from "vitest";
import {
  cierreDelRecorrido,
  faltaAnterior,
  retomarCompletar,
  siguienteFalta,
} from "./flujo-completar";

describe("recorrido de «Completar ingreso»", () => {
  it("avanza solo por lo que falta y termina sin regresar a lo saltado", () => {
    const faltan = ["lado", "alergias", "tratante"] as const;
    expect(siguienteFalta(faltan, "lado")).toBe("alergias");
    // «Seguir después» en alergias: sigue el tratante; lado y alergias siguen faltando.
    expect(siguienteFalta(faltan, "alergias")).toBe("tratante");
    expect(siguienteFalta(faltan, "tratante")).toBeNull();
  });

  it("«Atrás» vuelve a lo saltado; lo contestado no se vuelve a preguntar", () => {
    expect(faltaAnterior(["lado", "tratante"], "tratante")).toBe("lado");
    expect(faltaAnterior(["tratante"], "tratante")).toBeNull();
  });

  it("al terminar dice si quedó completo o qué falta", () => {
    expect(cierreDelRecorrido("Paciente Prueba", [], null)).toEqual({
      titulo: "Ingreso completo",
      detalle: "Paciente Prueba",
    });
    expect(cierreDelRecorrido("Paciente Prueba", ["tratante"], null)).toEqual({
      titulo: "Falta 1 del ingreso",
      detalle: "Paciente Prueba · Médico tratante",
    });
    expect(cierreDelRecorrido("Paciente Prueba", [], "Quedó Dr. X.").detalle).toBe(
      "Quedó Dr. X. · Paciente Prueba",
    );
  });

  it("al volver, lo escrito sigue en su paso; si otra persona ya lo contestó, no se pregunta otra vez", () => {
    const d = { paso: "alergias", marcadas: ["Penicilina"], otroMotivo: null } as const;
    const escrito = { ...d, marcadas: [...d.marcadas] };
    expect(retomarCompletar(escrito, ["lado", "alergias"])).toEqual(escrito);
    expect(retomarCompletar(escrito, ["lado"])).toBe("ya_contestado");
    expect(retomarCompletar({ ...escrito, paso: null }, ["lado"])).toBeNull();
  });
});
