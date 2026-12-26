import { describe, expect, it } from "vitest";
import { conPendientesAbiertos, enOtraSeccion } from "./pendientes-abiertos";

describe("los pendientes abiertos: una sola cuenta para el censo y la ficha", () => {
  const p = {
    nombre: "Prueba",
    pendientes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    pendientesTexto: ["Alergias", "VPO", "Curación"],
  };
  it("quita lo resuelto con un toque, con su texto", () => {
    expect(conPendientesAbiertos(p, (id) => id === "b")).toEqual({
      nombre: "Prueba",
      pendientes: [{ id: "a" }, { id: "c" }],
      pendientesTexto: ["Alergias", "Curación"],
    });
  });
  it("sin nada resuelto, el mismo objeto", () => {
    expect(conPendientesAbiertos(p, () => false)).toBe(p);
  });
  it("dice dónde están los que no se enseñan en la lista", () => {
    expect(enOtraSeccion({ protocolo: 0, antecedentes: 0, imagenes: 0 })).toBeNull();
    expect(enOtraSeccion({ protocolo: 0, antecedentes: 3, imagenes: 0 })).toBe(
      "En su sección: 3 de antecedentes",
    );
    expect(enOtraSeccion({ protocolo: 4, antecedentes: 2, imagenes: 1 })).toBe(
      "En su sección: 4 de protocolo, 2 de antecedentes y 1 de imágenes",
    );
  });
});
