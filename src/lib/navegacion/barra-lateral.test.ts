import { describe, expect, it } from "vitest";
import { ATRIBUTOS_BARRA, CLAVES_BARRA, estadoBarra, guionBarraLateral } from "./barra-lateral";

describe("barra lateral plegable", () => {
  it("de fábrica: plegada en angosto (iPad vertical), abierta en amplio", () => {
    expect(estadoBarra("angosta", null)).toBe("plegada");
    expect(estadoBarra("amplia", null)).toBe("abierta");
    expect(estadoBarra("amplia", "otra cosa")).toBe("abierta");
  });

  it("lo guardado manda, cada ancho con lo suyo", () => {
    expect(estadoBarra("angosta", "abierta")).toBe("abierta");
    expect(estadoBarra("amplia", "plegada")).toBe("plegada");
    expect(CLAVES_BARRA.angosta).not.toBe(CLAVES_BARRA.amplia);
  });

  function correrGuion(guardado: Record<string, string>, fallaAlmacen = false) {
    const atributos: Record<string, string> = {};
    const documento = {
      documentElement: { setAttribute: (k: string, v: string) => (atributos[k] = v) },
    };
    const ventana = {
      get localStorage() {
        if (fallaAlmacen) throw new Error("bloqueado");
        return { getItem: (k: string) => guardado[k] ?? null };
      },
    };
    new Function("document", "window", guionBarraLateral())(documento, ventana);
    return atributos;
  }

  it("el guion del <head> copia solo valores válidos a <html>", () => {
    expect(correrGuion({ [CLAVES_BARRA.angosta]: "abierta", [CLAVES_BARRA.amplia]: "x" })).toEqual({
      [ATRIBUTOS_BARRA.angosta]: "abierta",
    });
    expect(correrGuion({ [CLAVES_BARRA.amplia]: "plegada" })).toEqual({
      [ATRIBUTOS_BARRA.amplia]: "plegada",
    });
  });

  it("sin almacenamiento (ventana privada) no rompe: queda lo de fábrica", () => {
    expect(correrGuion({}, true)).toEqual({});
  });
});
