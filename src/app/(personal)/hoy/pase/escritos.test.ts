import { describe, expect, it, vi } from "vitest";
import { crearEscritos } from "./escritos";

const [A, B] = ["paciente-a", "paciente-b"];

describe("Lo escrito en «Agregar pendiente…» del pase", () => {
  it("al cancelar regresa a su renglón, con lo corregido en la hoja", () => {
    const e = crearEscritos();
    e.poner(A, "Tomar química ");
    e.devolver(A, "Tomar química", "Tomar química de control");
    expect(e.de(A)).toBe("Tomar química de control");
    expect(e.de(B)).toBe("");
  });

  it("al cancelar con el campo vacío, regresa lo que abrió la hoja", () => {
    const e = crearEscritos();
    e.poner(A, "Tomar química");
    e.devolver(A, "Tomar química", "");
    expect(e.de(A)).toBe("Tomar química");
  });

  it("al mandarse, su renglón queda libre; si no se guardó y se cancela, regresa", () => {
    const e = crearEscritos();
    e.poner(A, "Tomar química");
    e.salio(A, "Tomar química");
    expect(e.de(A)).toBe("");
    e.devolver(A, "Tomar química", "Tomar química");
    expect(e.de(A)).toBe("Tomar química");
  });

  it("lo nuevo del renglón no lo pisa ni lo borra una hoja anterior", () => {
    const e = crearEscritos();
    e.poner(A, "Otra cosa");
    e.devolver(A, "Tomar química", "Tomar química");
    e.salio(A, "Tomar química");
    expect(e.de(A)).toBe("Otra cosa");
  });

  it("dos hojas seguidas: la primera que regresa no toca lo que devolvió la segunda", () => {
    for (const reenviar of [false, true]) {
      const e = crearEscritos();
      e.poner(A, "Primero");
      e.salio(A, "Primero");
      e.poner(A, "Segundo");
      e.devolver(A, "Segundo", "Segundo");
      if (reenviar) e.salio(A, "Primero");
      else e.devolver(A, "Primero", "Primero");
      expect(e.de(A)).toBe("Segundo");
    }
  });

  it("la hoja de «＋ Pendiente» no toca el renglón", () => {
    const e = crearEscritos();
    e.poner(A, "Tomar química");
    e.devolver(A, undefined, "Desde la hoja");
    e.salio(A, undefined);
    expect(e.de(A)).toBe("Tomar química");
  });

  it("avisa solo cuando cambia, y deja de avisar", () => {
    const e = crearEscritos();
    const avisar = vi.fn();
    const dejar = e.suscribir(avisar);
    e.poner(A, "x");
    e.poner(A, "x");
    expect(avisar).toHaveBeenCalledTimes(1);
    dejar();
    e.poner(A, "y");
    expect(avisar).toHaveBeenCalledTimes(1);
  });
});
