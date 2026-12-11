import { describe, expect, it } from "vitest";
import { sugerenciasDeLlenado, tieneSugerencia, tocarSugerencia } from "./sugerencias";

describe("sugerencias de llenado del complemento", () => {
  it("placa: orificios y lado", () => {
    const s = sugerenciasDeLlenado("placa", "Placa anatómica de radio distal volar");
    expect(s).toContain("4 orificios");
    expect(s).toContain("5, 6 y 7 orificios");
    expect(s).toContain("izquierda");
    expect(s).toContain("derecha");
  });

  it("placa DHS: orificios de la placa de cadera", () => {
    expect(sugerenciasDeLlenado("placa", "Placa DHS 135° cilindro estándar")).toEqual([
      "4 orificios",
      "4 y 6 orificios",
      "6 y 8 orificios",
    ]);
  });

  it("clavo: diámetro, largo y lado", () => {
    const s = sugerenciasDeLlenado("clavo intramedular", "Clavo de tibia");
    expect(s).toContain("diámetro 9, 10 y 11");
    expect(s).toContain("largo 340");
    expect(s).toContain("izquierdo");
    expect(s).toContain("derecho");
  });

  it("prótesis: talla y lado; cabeza femoral: diámetro", () => {
    const s = sugerenciasDeLlenado("prótesis de cadera", "Vástago femoral no cementado");
    expect(s[0]).toBe("talla…");
    expect(s).toContain("izquierda");
    expect(s).toContain("derecha");
    expect(sugerenciasDeLlenado("prótesis de cadera", "Cabeza femoral")).toContain(
      "diámetro 28 mm",
    );
    expect(sugerenciasDeLlenado("prótesis de rodilla", "Componente tibial")).toContain("talla…");
  });

  it("tornillo, clavillo, columna, cemento y lo demás", () => {
    expect(sugerenciasDeLlenado("tornillo", "Tornillo cortical 3.5")[0]).toBe("todas las medidas");
    expect(sugerenciasDeLlenado("clavillo o alambre", "Clavillo de Kirschner")).toContain(
      "1.6 y 2.0 mm",
    );
    expect(sugerenciasDeLlenado("columna", "Tornillo pedicular")).toContain("2 niveles");
    expect(sugerenciasDeLlenado("cemento o sustituto óseo", "Cemento óseo")).toContain("1 sobre");
    expect(sugerenciasDeLlenado("otro", "Rondana")).toEqual(["todas las medidas"]);
    expect(sugerenciasDeLlenado(null)).toEqual(["todas las medidas"]);
    // Sin tipo, por el nombre.
    expect(sugerenciasDeLlenado(null, "Placa DCP 3.5")).toContain("5, 6 y 7 orificios");
  });

  it("nunca repite", () => {
    for (const t of ["placa", "clavo intramedular", "prótesis de hombro o codo", "tornillo"]) {
      const s = sugerenciasDeLlenado(t, "x");
      expect(new Set(s).size).toBe(s.length);
    }
  });
});

describe("tocar una sugerencia", () => {
  it("vacío: la pone; otra vez: la quita", () => {
    expect(tocarSugerencia("", "4 orificios")).toBe("4 orificios");
    expect(tocarSugerencia("4 orificios", "4 orificios")).toBe("");
  });

  it("con algo escrito: la agrega con coma, y la quita sin dejar comas sueltas", () => {
    const t = tocarSugerencia("5, 6 y 7 orificios", "izquierda");
    expect(t).toBe("5, 6 y 7 orificios, izquierda");
    expect(tocarSugerencia(t, "izquierda")).toBe("5, 6 y 7 orificios");
    expect(tocarSugerencia(t, "5, 6 y 7 orificios")).toBe("izquierda");
  });

  it("marca la que ya está, sin acentos ni mayúsculas", () => {
    expect(tieneSugerencia("Diámetro 9, 10 y 11", "diámetro 9, 10 y 11")).toBe(true);
    expect(tieneSugerencia("", "izquierda")).toBe(false);
    expect(tieneSugerencia("derecha", "izquierda")).toBe(false);
  });
});
