import { describe, expect, it } from "vitest";
import { alternarModulo, guionModulos, llaveModulos, modulosCerrados } from "./modulos-cerrados";

const MODULOS = ["piso", "quirofano"];

describe("módulos cerrados de la barra lateral", () => {
  it("sin nada guardado, todo abierto", () => {
    expect(modulosCerrados(null, MODULOS).size).toBe(0);
    expect(modulosCerrados("", MODULOS).size).toBe(0);
  });

  it("lo roto o de un módulo que ya no existe se ignora", () => {
    expect([...modulosCerrados('{"piso":1} otro quirofano quirofano  ', MODULOS)]).toEqual([
      "quirofano",
    ]);
  });

  it("el encabezado cierra y abre solo el suyo", () => {
    const a = alternarModulo(null, "quirofano", MODULOS);
    expect(a).toBe("quirofano");
    const b = alternarModulo(a, "piso", MODULOS);
    expect(b).toBe("piso quirofano");
    expect(alternarModulo(b, "quirofano", MODULOS)).toBe("piso");
    expect(alternarModulo("piso", "piso", MODULOS)).toBe("");
  });

  it("cada persona tiene su llave, sin su nombre", () => {
    expect(llaveModulos("id-1")).toBe("gd_barra_modulos:id-1");
    expect(llaveModulos("id-1")).not.toBe(llaveModulos("id-2"));
  });

  function correr(persona: string, guardado: Record<string, string> | null) {
    const modulos = MODULOS.map((clave) => {
      const atributos: Record<string, string> = { "data-modulo": clave };
      const boton: Record<string, string> = { "aria-expanded": "true" };
      return {
        atributos,
        boton,
        getAttribute: (k: string) => atributos[k],
        setAttribute: (k: string, v: string) => void (atributos[k] = v),
        querySelector: () => ({ setAttribute: (k: string, v: string) => void (boton[k] = v) }),
      };
    });
    const ventana = {
      get localStorage() {
        if (!guardado) throw new Error("bloqueado");
        return { getItem: (k: string) => guardado[k] ?? null };
      },
    };
    new Function("document", "window", guionModulos(persona))(
      { currentScript: { previousElementSibling: { querySelectorAll: () => modulos } } },
      ventana,
    );
    return modulos
      .filter((m) => "data-cerrado" in m.atributos && m.boton["aria-expanded"] === "false")
      .map((m) => m.atributos["data-modulo"]);
  }

  it("el guion cierra antes de pintar solo lo de esa persona", () => {
    const guardado = { [llaveModulos("a")]: "quirofano", [llaveModulos("b")]: "piso basura" };
    expect(correr("a", guardado)).toEqual(["quirofano"]);
    expect(correr("b", guardado)).toEqual(["piso"]);
    expect(correr("c", guardado)).toEqual([]);
  });

  it("con el almacenamiento bloqueado no truena: todo abierto", () => {
    expect(correr("a", null)).toEqual([]);
  });

  it("nada del id puede cerrar el guion", () => {
    expect(guionModulos("</script><b>")).not.toContain("</script>");
  });
});
