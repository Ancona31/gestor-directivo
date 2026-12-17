import { describe, expect, it } from "vitest";
import {
  claveOpcion,
  consultaCie,
  esTeclaResaltado,
  opcionConEnter,
  siguienteResaltado,
  textoTrasElegir,
} from "./cie";

describe("buscador CIE de Quirófano: lógica", () => {
  it("busca texto desde tres letras y código desde dos, sin espacios sobrantes y con tope", () => {
    expect(consultaCie("")).toBeNull();
    expect(consultaCie(" f ")).toBeNull();
    expect(consultaCie(" fx ")).toBeNull();
    expect(consultaCie("fra")).toBe("fra");
    expect(consultaCie(" S7 ")).toBe("S7");
    expect(consultaCie("79")).toBe("79");
    expect(consultaCie("  fx cadera ")).toBe("fx cadera");
    expect(consultaCie("x".repeat(300))).toHaveLength(120);
  });

  it("las flechas recorren y dan la vuelta; Inicio y Fin van a los extremos", () => {
    expect(siguienteResaltado(-1, 3, "ArrowDown")).toBe(0);
    expect(siguienteResaltado(0, 3, "ArrowDown")).toBe(1);
    expect(siguienteResaltado(2, 3, "ArrowDown")).toBe(0);
    expect(siguienteResaltado(-1, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(0, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(2, 3, "ArrowUp")).toBe(1);
    expect(siguienteResaltado(1, 3, "Home")).toBe(0);
    expect(siguienteResaltado(1, 3, "End")).toBe(2);
    expect(siguienteResaltado(1, 0, "ArrowDown")).toBe(-1);
    // Si la lista se acortó, no se queda fuera.
    expect(siguienteResaltado(7, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(7, 3, "ArrowDown")).toBe(0);
    expect(esTeclaResaltado("ArrowDown")).toBe(true);
    expect(esTeclaResaltado("Enter")).toBe(false);
  });

  it("Enter elige la resaltada o, sin resaltar, la primera", () => {
    expect(opcionConEnter(["a", "b"], 1)).toBe("b");
    expect(opcionConEnter(["a", "b"], -1)).toBe("a");
    expect(opcionConEnter(["a", "b"], 5)).toBe("a");
    expect(opcionConEnter([], 0)).toBeNull();
  });

  it("al elegir, el texto escrito se respeta; si no hay, parte del catálogo", () => {
    const o = { codigo: "S72.0", descripcion: "Fractura del cuello del fémur" };
    expect(textoTrasElegir(o, "")).toBe("Fractura del cuello del fémur");
    expect(textoTrasElegir(o, "  ")).toBe("Fractura del cuello del fémur");
    expect(textoTrasElegir(o, "Fx cadera derecha")).toBe("Fx cadera derecha");
  });

  it("la clave distingue el mismo código del servicio y del catálogo", () => {
    const g = { codigo: "79.35", descripcion: "Reducción abierta…" };
    const s = { ...g, delServicio: true, procedimientoId: "p1" };
    expect(claveOpcion(g)).not.toBe(claveOpcion(s));
  });
});
