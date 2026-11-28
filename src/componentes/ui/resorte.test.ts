import { describe, expect, it } from "vitest";
import {
  elastico,
  estadoResorte,
  masCercano,
  proyectar,
  Resorte,
  RESORTES,
  velocidadDeMuestras,
} from "./resorte";

const critico = { amortiguacion: 1, respuesta: 0.35 };

describe("estadoResorte", () => {
  it("parte exactamente del valor y la velocidad iniciales", () => {
    const e = estadoResorte(100, 0, 250, critico, 0);
    expect(e.valor).toBeCloseTo(100);
    expect(e.velocidad).toBeCloseTo(250);
  });

  it("el crítico llega sin pasarse del destino", () => {
    let minimo = Infinity;
    for (let t = 0; t <= 1.5; t += 0.005)
      minimo = Math.min(minimo, estadoResorte(100, 0, 0, critico, t).valor);
    expect(minimo).toBeGreaterThanOrEqual(-1e-6);
    expect(estadoResorte(100, 0, 0, critico, 1.5).valor).toBeCloseTo(0, 3);
  });

  it("con amortiguación 0.8 rebota un poco y se asienta", () => {
    let minimo = Infinity;
    for (let t = 0; t <= 2; t += 0.005)
      minimo = Math.min(
        minimo,
        estadoResorte(100, 0, 0, { amortiguacion: 0.8, respuesta: 0.35 }, t).valor,
      );
    expect(minimo).toBeLessThan(0);
    expect(minimo).toBeGreaterThan(-5);
    expect(estadoResorte(100, 0, 0, { amortiguacion: 0.8, respuesta: 0.35 }, 2).valor).toBeCloseTo(
      0,
      2,
    );
  });

  it("la velocidad es la derivada de la posición (continuidad al interrumpir)", () => {
    const t = 0.12;
    const dt = 1e-5;
    const a = estadoResorte(0, 300, -800, critico, t);
    const b = estadoResorte(0, 300, -800, critico, t + dt);
    expect((b.valor - a.valor) / dt).toBeCloseTo(a.velocidad, 0);
  });

  it("una respuesta menor llega antes", () => {
    const rapido = estadoResorte(0, 100, 0, { amortiguacion: 1, respuesta: 0.2 }, 0.1).valor;
    const lento = estadoResorte(0, 100, 0, { amortiguacion: 1, respuesta: 0.5 }, 0.1).valor;
    expect(rapido).toBeGreaterThan(lento);
  });
});

describe("gestos", () => {
  it("proyecta la inercia como el scroll de iOS", () => {
    expect(proyectar(1000)).toBeCloseTo(499, 0);
    expect(proyectar(-500)).toBeCloseTo(-249.5, 0);
    expect(proyectar(0)).toBe(0);
  });

  it("el elástico resiste cada vez más y conserva el signo", () => {
    const a = elastico(50, 600);
    const b = elastico(200, 600);
    expect(a).toBeLessThan(50);
    expect(b - a).toBeLessThan(150);
    expect(elastico(-50, 600)).toBeCloseTo(-a);
  });

  it("elige el detente más cercano al punto proyectado", () => {
    expect(masCercano(130, [0, 300, 700])).toBe(0);
    expect(masCercano(520, [0, 300, 700])).toBe(700);
  });

  it("mide la velocidad solo con las muestras recientes", () => {
    const muestras = [
      { valor: 0, t: 0 },
      { valor: 10, t: 900 },
      { valor: 30, t: 950 },
      { valor: 60, t: 1000 },
    ];
    expect(velocidadDeMuestras(muestras, 1000)).toBeCloseTo(500);
    expect(velocidadDeMuestras([{ valor: 1, t: 0 }], 10)).toBe(0);
  });
});

describe("Resorte vivo", () => {
  it("llega al destino avanzando a 60 o a 120 Hz por igual", () => {
    const a: number[] = [];
    const b: number[] = [];
    const r60 = new Resorte(0, RESORTES.modal, (x) => a.push(x));
    const r120 = new Resorte(0, RESORTES.modal, (x) => b.push(x));
    r60.destino = 1;
    r120.destino = 1;
    for (let i = 0; i < 30; i++) r60.avanzar(1 / 60);
    for (let i = 0; i < 60; i++) r120.avanzar(1 / 120);
    expect(r60.x).toBeCloseTo(r120.x, 6);
  });

  it("el de amortiguación 0.8 se pasa un poco; el crítico no", () => {
    const sub = new Resorte(0, RESORTES.modal, () => {});
    const cri = new Resorte(0, RESORTES.control, () => {});
    sub.destino = 1;
    cri.destino = 1;
    let maxSub = 0;
    let maxCri = 0;
    for (let i = 0; i < 120; i++) {
      sub.avanzar(1 / 120);
      cri.avanzar(1 / 120);
      maxSub = Math.max(maxSub, sub.x);
      maxCri = Math.max(maxCri, cri.x);
    }
    expect(maxSub).toBeGreaterThan(1.001);
    expect(maxCri).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("al redirigir conserva la velocidad (no hay frenazo)", () => {
    const r = new Resorte(0, RESORTES.empuje, () => {});
    r.destino = 1;
    for (let i = 0; i < 10; i++) r.avanzar(1 / 120);
    const v = r.v;
    r.destino = 0;
    expect(r.v).toBe(v);
  });
});
