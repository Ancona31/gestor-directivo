import { describe, expect, it } from "vitest";
import {
  claveOpcion,
  consultaCie,
  esTeclaResaltado,
  opcionConEnter,
  codigoConTexto,
  nombreDelCatalogo,
  pareceCodigoCie,
  siguienteResaltado,
  textoParaMostrar,
  type OpcionCie,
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

  it("la clave distingue el mismo código del servicio y del catálogo", () => {
    const g = { codigo: "79.35", descripcion: "Reducción abierta…" };
    const s = { ...g, delServicio: true, procedimientoId: "p1" };
    expect(claveOpcion(g)).not.toBe(claveOpcion(s));
  });
});

describe("código y complemento (decisión de Ángel, 18-dic)", () => {
  const estenosis: OpcionCie = { codigo: "M48.0", descripcion: "Estenosis espinal" };

  it("al elegir se ve el nombre OFICIAL aunque el renglón traiga el del servicio", () => {
    expect(
      nombreDelCatalogo({
        descripcion: "RAFI de antebrazo con placa",
        nombreCatalogo: "Reducción abierta…",
      }),
    ).toBe("Reducción abierta…");
    expect(nombreDelCatalogo(estenosis)).toBe("Estenosis espinal");
  });

  it("lo que se muestra: código + complemento; sin complemento, código + nombre del catálogo", () => {
    expect(textoParaMostrar("Estenosis L4-L5 Schizas C", "Estenosis espinal")).toBe(
      "Estenosis L4-L5 Schizas C",
    );
    expect(textoParaMostrar("", "Estenosis espinal")).toBe("Estenosis espinal");
    expect(textoParaMostrar(null, "Estenosis espinal")).toBe("Estenosis espinal");
    expect(codigoConTexto("M48.0", "  ", "Estenosis espinal")).toBe("M48.0 · Estenosis espinal");
    expect(codigoConTexto("M48.0", "Estenosis L4-L5", "Estenosis espinal")).toBe(
      "M48.0 · Estenosis L4-L5",
    );
    expect(codigoConTexto(null, "Lavado quirúrgico", null)).toBe("Lavado quirúrgico");
  });

  it("reconoce códigos CIE-10 y CIE-9, no palabras", () => {
    for (const c of ["S72.0", "s720", "M48", "79.35", "7935", "81.05", " 81 "]) {
      expect(pareceCodigoCie(c)).toBe(true);
    }
    for (const t of ["RAFI", "rafi radio", "LCA", "OTB 2"]) expect(pareceCodigoCie(t)).toBe(false);
  });
});
