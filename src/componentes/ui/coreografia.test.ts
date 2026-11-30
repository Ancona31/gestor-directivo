import { describe, expect, it } from "vitest";
import {
  alfaEntrante,
  alfaSaliente,
  estiloEntrante,
  estiloSaliente,
  FIN_SALIDA,
  INICIO_ENTRADA,
} from "./coreografia";
import { estadoResorte, HZ_COMPOSITOR, muestrasResorte } from "./resorte";

const paso = { amortiguacion: 1, respuesta: 0.38 };

describe("coreografía del cambio de pantalla", () => {
  it("nunca hay dos pantallas visibles a la vez (también interrumpida)", () => {
    for (let p = -0.1; p <= 1.2; p += 0.001) {
      for (const a0 of [1, 0.6, 0.2])
        expect(Math.min(alfaSaliente(p, a0), alfaEntrante(p))).toBe(0);
    }
    expect(FIN_SALIDA).toBeLessThan(INICIO_ENTRADA);
  });

  it("ni entre dos fotogramas clave: el resorte avanza menos que el hueco en cada cuadro", () => {
    const m = muestrasResorte(0, 1, 0, paso, 0.0008, HZ_COMPOSITOR);
    const mayor = Math.max(...m.slice(1).map((x, i) => x - m[i]));
    expect(mayor).toBeLessThan(INICIO_ENTRADA - FIN_SALIDA);
  });

  it("la saliente termina antes de que la entrante sea legible (< 90 ms vs ~150 ms)", () => {
    const t = (p: number) => {
      for (let s = 0; s < 1; s += 0.001) if (estadoResorte(0, 1, 0, paso, s).valor >= p) return s;
      return 1;
    };
    expect(t(FIN_SALIDA)).toBeLessThan(0.09);
    expect(t(INICIO_ENTRADA)).toBeGreaterThan(t(FIN_SALIDA));
  });

  it("solo transform y opacity; sin desplazamiento con movimiento reducido", () => {
    const o = { direccion: 1, ancho: 520, soloFundido: true };
    expect(Object.keys(estiloEntrante(0.5, o)).sort()).toEqual(["opacity", "transform"]);
    expect(estiloEntrante(0.5, o).transform).toBe("translate3d(0.00px,0,0)");
    expect(estiloSaliente(0.9, o).transform).toBe("translate3d(0.00px,0,0)");
  });

  it("recorridos cortos: la entrante ≤ 160 px y la saliente ≤ 28 px", () => {
    const o = { direccion: 1, ancho: 2000, soloFundido: false };
    expect(estiloEntrante(0, o).transform).toBe("translate3d(160.00px,0,0)");
    expect(estiloSaliente(1, o).transform).toBe("translate3d(-28.00px,0,0)");
  });
});
