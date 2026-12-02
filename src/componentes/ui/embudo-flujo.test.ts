import { describe, expect, it } from "vitest";
import {
  avanzar,
  editarDesdeResumen,
  estadoFlujoValido,
  iniciarFlujo,
  irAlResumen,
  marcar,
  pasosRestantes,
  posicionEnFlujo,
  retroceder,
  type DefinicionFlujo,
} from "./embudo-flujo";
import { aplicarTecla, valorDeTexto } from "./EmbudoPiezas";

interface D {
  conLado: boolean;
}
const def: DefinicionFlujo<D> = {
  pasos: (d) => ["a", "dx", ...(d.conLado ? ["lado"] : []), "b", "c", "resumen"],
  dependencias: { dx: ["lado"] },
};

describe("embudo-flujo", () => {
  it("avanza en orden, salta lo que ya venía resuelto y Atrás sigue el historial", () => {
    let e = iniciarFlujo("a");
    e = marcar(e, "dx", "previo");
    e = avanzar(def, { conLado: false }, marcar(e, "a", "hecho"));
    expect(e.actual).toBe("b");
    expect(retroceder(def, { conLado: false }, e)?.actual).toBe("a");
    expect(retroceder(def, { conLado: false }, iniciarFlujo("a"))).toBeNull();
  });

  it("sin «Pregunta N de M» ni «Faltan K» (D4); la cuenta sin lo previo ni el resumen", () => {
    const e = { ...iniciarFlujo("b"), marcas: { dx: "previo" as const } };
    const p = posicionEnFlujo(def, { conLado: false }, e);
    expect(p.texto).toBe("");
    expect(p.textoFaltan).toBe("");
    expect(p.faltan).toBe(1);
    expect(p.fraccion).toBeCloseTo(1 / 3);
    expect(pasosRestantes(def, { conLado: false }, e)).toBe(2);
    expect(posicionEnFlujo(def, { conLado: false }, iniciarFlujo("resumen")).texto).toBe(
      "Revisión final",
    );
  });

  it("corregir desde el resumen pasa solo por lo que el cambio vuelve necesario", () => {
    let e = irAlResumen(
      def,
      { conLado: false },
      marcar(marcar(iniciarFlujo("a"), "a", "hecho"), "dx", "hecho"),
    );
    expect(e.actual).toBe("resumen");
    e = editarDesdeResumen(def, { conLado: true }, e, "dx");
    expect(posicionEnFlujo(def, { conLado: true }, e).corrigiendo).toBe(true);
    e = avanzar(def, { conLado: true }, marcar(e, "dx", "hecho"));
    expect(e.actual).toBe("lado");
    e = avanzar(def, { conLado: true }, marcar(e, "lado", "hecho"));
    expect(e.actual).toBe("resumen");
    expect(e.regreso).toBeNull();
  });

  it("un paso que solo se abre desde el resumen pasa por lo que vuelve necesario", () => {
    const d2: DefinicionFlujo<{ g: boolean }> = {
      pasos: (d) => ["a", ...(d.g ? ["motivo"] : []), "resumen"],
      dependencias: { grave: ["motivo"] },
    };
    let e = editarDesdeResumen(d2, { g: false }, iniciarFlujo("resumen"), "grave");
    e = avanzar(d2, { g: true }, marcar(e, "grave", "hecho"));
    expect(e.actual).toBe("motivo");
  });

  it("valida un estado guardado", () => {
    expect(estadoFlujoValido(iniciarFlujo("a"))).toBe(true);
    expect(estadoFlujoValido({ actual: 1 })).toBe(false);
    expect(estadoFlujoValido(null)).toBe(false);
  });
});

describe("teclado numérico", () => {
  it("respeta decimales y largo", () => {
    let t = "";
    for (const k of ["1", "2", ".", "1", "5"]) t = aplicarTecla(t, k, 1);
    expect(t).toBe("12.1");
    expect(aplicarTecla("12", ".", 0)).toBe("12");
    expect(aplicarTecla("", ".", 2)).toBe("0.");
    expect(aplicarTecla("0", "7", 0)).toBe("7");
    expect(aplicarTecla("99999", "1", 0)).toBe("99999");
    expect(aplicarTecla("12", "borrar", 0)).toBe("1");
    expect(valorDeTexto(".")).toBeNull();
    expect(valorDeTexto("7.6")).toBe(7.6);
  });
});
