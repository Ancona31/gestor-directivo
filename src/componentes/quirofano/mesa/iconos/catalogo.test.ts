import { describe, expect, it } from "vitest";
import { buscarIconos, CATALOGO_ICONOS, ICONO_DE_FABRICA, iconoDe, sinAcentos } from "./catalogo";

const todos = CATALOGO_ICONOS.flatMap((c) => c.iconos);
const claves = (q: string) => buscarIconos(q).flatMap((c) => c.iconos.map((i) => i.clave));

describe("catálogo de iconos de los servicios", () => {
  it("seis categorías, entre 40 y 46 iconos, claves únicas y válidas para la base", () => {
    expect(CATALOGO_ICONOS).toHaveLength(6);
    expect(todos.length).toBeGreaterThanOrEqual(40);
    expect(todos.length).toBeLessThanOrEqual(46);
    expect(new Set(todos.map((i) => i.clave)).size).toBe(todos.length);
    for (const i of todos) {
      expect(i.clave).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(i.d.length).toBeGreaterThan(0);
      expect(i.nombre.trim()).not.toBe("");
    }
  });

  it("todo icono de fábrica existe en el catálogo", () => {
    for (const clave of Object.values(ICONO_DE_FABRICA)) expect(iconoDe(clave)).not.toBeNull();
    expect(ICONO_DE_FABRICA.TYO).toBe("fractura");
    expect(ICONO_DE_FABRICA.GYO).toBe("utero");
    expect(ICONO_DE_FABRICA.BS).toBe("bolsa");
    expect(ICONO_DE_FABRICA.CEYE).toBe("instrumental");
    expect(ICONO_DE_FABRICA.ALM).toBe("paquete");
    expect(ICONO_DE_FABRICA.ANE).toBe("jeringa");
    expect(ICONO_DE_FABRICA.UTI).toBe("cama");
    expect(ICONO_DE_FABRICA.LAB).toBe("tubo");
    expect(ICONO_DE_FABRICA.IMG).toBe("rayosx");
  });

  it("«Sin icono» y claves desconocidas no pintan nada", () => {
    expect(iconoDe(null)).toBeNull();
    expect(iconoDe("")).toBeNull();
    expect(iconoDe("no-existe")).toBeNull();
  });

  it("el buscador no distingue acentos y entiende especialidades", () => {
    expect(sinAcentos("  Angiología ")).toBe("angiologia");
    expect(claves("angiología")).toContain("arteria");
    expect(claves("QUEMADOS")).toEqual(["llama"]);
    expect(claves("cardiotoracica")).toContain("cardiotorax");
    expect(claves("traumatologia")).toContain("fractura");
    expect(claves("hígado")).toEqual(["higado"]);
    expect(claves("banco de sangre")).toContain("bolsa");
    expect(claves("")).toHaveLength(todos.length);
    expect(buscarIconos("zzz")).toEqual([]);
  });
});
