import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  alternarEnRaiz,
  ATRIBUTOS_BARRA,
  CLAVES_BARRA,
  estadoBarra,
  guionBarraLateral,
} from "./barra-lateral";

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

  it("el guion marca la app instalada y el iPad (franja superior del sistema)", () => {
    const correr = (agente: string, puntos: number, instalada: boolean) => {
      const atributos: Record<string, string> = {};
      new Function("document", "window", "navigator", "matchMedia", guionBarraLateral())(
        { documentElement: { setAttribute: (k: string, v: string) => (atributos[k] = v) } },
        { localStorage: { getItem: () => null } },
        { userAgent: agente, maxTouchPoints: puntos, standalone: instalada },
        () => ({ matches: false }),
      );
      return atributos;
    };
    const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(correr(ipad, 5, true)).toEqual({ "data-instalada": "", "data-ipad": "" });
    expect(correr(ipad, 0, false)).toEqual({});
    expect(correr(iphone, 5, true)).toEqual({ "data-instalada": "" });
  });

  it("sin almacenamiento (ventana privada) no rompe: queda lo de fábrica", () => {
    expect(correrGuion({}, true)).toEqual({});
  });

  function raizFalsa(inicial: Record<string, string> = {}) {
    const atributos: Record<string, string> = { ...inicial };
    return {
      atributos,
      getAttribute: (k: string) => atributos[k] ?? null,
      setAttribute: (k: string, v: string) => void (atributos[k] = v),
    };
  }

  it("el toque pliega y despliega cada vez, desde lo de fábrica", () => {
    const raiz = raizFalsa();
    const guardado: Record<string, string> = {};
    const almacen = () => ({ setItem: (k: string, v: string) => void (guardado[k] = v) });
    expect(alternarEnRaiz(raiz, "angosta", almacen)).toBe("abierta");
    expect(alternarEnRaiz(raiz, "angosta", almacen)).toBe("plegada");
    expect(alternarEnRaiz(raiz, "amplia", almacen)).toBe("plegada");
    expect(alternarEnRaiz(raiz, "amplia", almacen)).toBe("abierta");
    expect(raiz.atributos).toEqual({
      [ATRIBUTOS_BARRA.angosta]: "plegada",
      [ATRIBUTOS_BARRA.amplia]: "abierta",
    });
    expect(guardado).toEqual({
      [CLAVES_BARRA.angosta]: "plegada",
      [CLAVES_BARRA.amplia]: "abierta",
    });
  });

  it("si el almacenamiento falla (Safari privado, app instalada), la barra cambia igual", () => {
    const raiz = raizFalsa();
    const sinAcceso = () => {
      throw new Error("SecurityError");
    };
    const lleno = () => ({
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(alternarEnRaiz(raiz, "angosta", sinAcceso)).toBe("abierta");
    expect(alternarEnRaiz(raiz, "angosta", lleno)).toBe("plegada");
    expect(alternarEnRaiz(raiz, "amplia", sinAcceso)).toBe("plegada");
    expect(raiz.atributos[ATRIBUTOS_BARRA.angosta]).toBe("plegada");
    expect(raiz.atributos[ATRIBUTOS_BARRA.amplia]).toBe("plegada");
  });

  it("globals.css: la barra queda fuera de la barra de estado y el contenido nunca debajo", () => {
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    const posicion = css.match(/\[data-barra-lateral\]\s*\{([^}]*)\}/)?.[1] ?? "";
    // Debajo de la franja del sistema: en la app instalada táctil, al menos 2rem aunque
    // env(safe-area-inset-top) valga 0 (ventana de iPadOS).
    expect(posicion).toMatch(/top:\s*calc\(var\(--zona-superior\)/);
    expect(css).toMatch(
      /@media \(display-mode: standalone\) and \(any-pointer: coarse\)\s*\{\s*:root\s*\{\s*--zona-superior:\s*max\(env\(safe-area-inset-top, 0px\), 2rem\)/,
    );
    // En tableta (y en cualquier ventana de iPad), al menos 3rem: la franja de iPadOS en modo
    // ventana (hora, fecha, nombre de la app) ocupa más de 2rem y difumina lo que pasa debajo.
    expect(css).toMatch(
      /@media \(display-mode: standalone\) and \(any-pointer: coarse\) and \(min-width: 48rem\) and \(min-height: 31\.25rem\)\s*\{\s*:root\s*\{\s*--zona-superior:\s*max\(env\(safe-area-inset-top, 0px\), 3rem\)/,
    );
    expect(css).toMatch(
      /:root\[data-instalada\]\[data-ipad\]\s*\{\s*--zona-superior:\s*max\(env\(safe-area-inset-top, 0px\), 3rem\)/,
    );
    // A todo el alto aunque WebKit se quede con un viewport viejo (la misma compensación).
    expect(posicion).toMatch(/bottom:[^;]*var\(--desfase-viewport/);
    expect(posicion).toMatch(/left:\s*calc\(env\(safe-area-inset-left/);
    expect(posicion).toMatch(/bottom:\s*calc\(env\(safe-area-inset-bottom/);
    // Cada regla que cambia el ancho cambia también la reserva, en valores directos.
    const anchos = [...css.matchAll(/--ancho-barra-lateral:\s*([^;]+);/g)].map((m) => m[1]);
    const reservas = [...css.matchAll(/--reserva-barra-lateral:\s*([^;]+);/g)].map((m) => m[1]);
    expect(anchos.length).toBeGreaterThan(0);
    for (const v of [...anchos, ...reservas]) expect(v).not.toContain("var(");
    const plegadas = [
      ...css.matchAll(
        /\{\s*--ancho-barra-lateral:\s*3\.75rem;\s*--reserva-barra-lateral:[^;]*safe-area-inset-left[^;]*;/g,
      ),
    ];
    expect(plegadas).toHaveLength(2);
  });
});
