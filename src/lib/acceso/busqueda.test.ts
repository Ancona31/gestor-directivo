import { describe, expect, it } from "vitest";
import { filtrarSinPreguntar, letrasDe, nombreCoincide, palabrasDeBusqueda } from "./busqueda";

const p = (nombre: string) => ({ ref: nombre, nombre });

describe("palabras de búsqueda (como app.palabras_de_busqueda)", () => {
  it("sin acentos ni mayúsculas, solo letras y números", () => {
    expect(palabrasDeBusqueda("  Fícción,  REY ")).toEqual(["ficcion", "rey"]);
    expect(palabrasDeBusqueda("Muñoz-Pérez")).toEqual(["munoz", "perez"]);
    expect(palabrasDeBusqueda("a b c d e f g")).toHaveLength(5);
    expect(letrasDe("e. n")).toBe(2);
  });
});

describe("nombre que coincide (como app.nombre_coincide)", () => {
  it("cada palabra empieza una palabra del nombre, en cualquier orden", () => {
    expect(nombreCoincide("Dra. Nora Ficción Rey", ["fic"])).toBe(true);
    expect(nombreCoincide("Dra. Nora Ficción Rey", ["rey", "nor"])).toBe(true);
    expect(nombreCoincide("Dra. Nora Ficción Rey", ["cion"])).toBe(false);
    expect(nombreCoincide("Dra. Nora Ficción Rey", [])).toBe(false);
  });
});

describe("filtrar sin preguntar a la base", () => {
  const previa = {
    texto: "ens",
    personas: [p("Dr. Diego Ensayo Paz"), p("Dr. Óscar Ensayo Vela")],
  };

  it("si lo nuevo solo alarga una respuesta de menos de 6, filtra aquí", () => {
    expect(filtrarSinPreguntar(previa, "ensa")).toHaveLength(2);
    expect(filtrarSinPreguntar(previa, "ens ve")?.map((x) => x.nombre)).toEqual([
      "Dr. Óscar Ensayo Vela",
    ]);
    expect(filtrarSinPreguntar(previa, "Ensayo Pá")?.map((x) => x.nombre)).toEqual([
      "Dr. Diego Ensayo Paz",
    ]);
    expect(filtrarSinPreguntar(previa, "ensx")).toEqual([]);
  });

  it("pregunta otra vez si se borró, si cambió o si la respuesta venía llena", () => {
    expect(filtrarSinPreguntar(previa, "en")).toBeNull();
    expect(filtrarSinPreguntar(previa, "boc")).toBeNull();
    expect(filtrarSinPreguntar(null, "ensa")).toBeNull();
    const llena = { texto: "dra", personas: Array.from({ length: 6 }, (_, i) => p(`Dra. ${i}`)) };
    expect(filtrarSinPreguntar(llena, "dra a")).toBeNull();
    expect(filtrarSinPreguntar({ texto: "en", personas: [] }, "ens")).toBeNull();
  });
});
