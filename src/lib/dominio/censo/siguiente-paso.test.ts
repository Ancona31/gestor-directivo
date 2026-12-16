import { describe, expect, it } from "vitest";
import { destinoDePendiente, sePalomea } from "./siguiente-paso";

// «Cerrar la cirugía» tal como lo deja Quirófano (0941/0953).
const cierre = {
  tipo: "otro" as const,
  origen: "regla" as const,
  datos: { cirugia_id: "cx-1", guardia_dia: "2026-12-14" },
};

describe("pendientes que se cierran haciendo (p1)", () => {
  it("«Cerrar la cirugía» abre el cierre de Quirófano, no la ficha", () => {
    expect(destinoDePendiente(cierre, "e-1")).toEqual({
      href: "/quirofano/cierre/cx-1",
      etiqueta: "Abrir",
    });
    // Desde un prioritario (sin origen) también.
    expect(destinoDePendiente({ tipo: "otro", datos: cierre.datos }, "e-1")?.href).toBe(
      "/quirofano/cierre/cx-1",
    );
    // Los embudos de siempre siguen llevando a su pantalla.
    expect(destinoDePendiente({ tipo: "anotar_cama" }, "e-1")?.href).toBe("/censo/e-1/cama");
  });

  it("palomeable o no", () => {
    expect(sePalomea(cierre)).toBe(false);
    for (const tipo of [
      "programar_cirugia",
      "preguntar_cirugia",
      "anotar_cama",
      "preguntar_alergias",
      "codigo_cie10",
    ] as const)
      expect(sePalomea({ tipo })).toBe(false);
    // Lo escrito a mano (aunque traiga una cirugía en sus datos) y lo demás, sí.
    expect(sePalomea({ tipo: "otro", origen: "manual", datos: {} })).toBe(true);
    expect(sePalomea({ tipo: "otro", origen: "manual", datos: { cirugia_id: "cx-1" } })).toBe(true);
    expect(sePalomea({ tipo: "curacion", origen: "regla", datos: {} })).toBe(true);
    expect(destinoDePendiente({ tipo: "otro", origen: "manual", datos: {} }, "e-1")).toBeNull();
  });
});
