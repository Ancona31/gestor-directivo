import { describe, expect, it } from "vitest";
import {
  desplazarA,
  escalaDeDibujo,
  hayQueRedibujar,
  hojaEn,
  hojasEntre,
  kSinAmpliar,
  PIXELES_POR_HOJA,
  puntoBajo,
  tramosDe,
} from "./lector-pdf";

const CARTA = { ancho: 612, alto: 792 };
const ACOSTADA = { ancho: 792, alto: 612 };

describe("lector de PDF", () => {
  it("se ajusta al ancho, con tope según la forma de la hoja", () => {
    expect(kSinAmpliar(390, CARTA)).toBe(3.9);
    expect(kSinAmpliar(1280, CARTA)).toBe(8.2);
    expect(kSinAmpliar(1280, ACOSTADA)).toBe(10.8);
  });

  it("dice qué hojas se ven y en cuál va, también con hojas de distinta forma", () => {
    const t = tramosDe([CARTA, ACOSTADA, CARTA]);
    expect(hojasEntre(t, 0, 100)).toEqual([0]);
    expect(hojasEntre(t, 100, 140)).toEqual([0, 1]);
    expect(hojasEntre(t, t[2].inicio, 9999)).toEqual([2]);
    // Entre dos hojas no se ve ninguna; el número sigue siendo el de la de arriba.
    expect(hojasEntre(t, t[0].fin + 0.1, t[1].inicio - 0.1)).toEqual([]);
    expect(hojaEn(t, 0)).toBe(0);
    expect(hojaEn(t, t[1].inicio + 1)).toBe(1);
  });

  it("al ampliar, lo que está bajo los dedos no se mueve", () => {
    const p = { x: 120, y: 300 };
    const ancla = puntoBajo({ x: 0, y: 500 }, p, 390, 64, 3.9);
    const d = desplazarA(ancla, p, 390, 64, 3.9 * 2.5);
    expect(puntoBajo(d, p, 390, 64, 3.9 * 2.5).x).toBeCloseTo(ancla.x);
    expect(puntoBajo(d, p, 390, 64, 3.9 * 2.5).y).toBeCloseTo(ancla.y);
  });

  it("dibuja a la densidad de la pantalla sin pasar el tope de pixeles", () => {
    expect(escalaDeDibujo(CARTA, 612, 2)).toBe(2);
    const e = escalaDeDibujo(CARTA, 390 * 4, 3);
    expect(e * CARTA.ancho * (e * CARTA.alto)).toBeCloseTo(PIXELES_POR_HOJA);
    expect(hayQueRedibujar(1, 2)).toBe(true);
    expect(hayQueRedibujar(2, 2)).toBe(false);
    expect(hayQueRedibujar(4, 2)).toBe(true);
  });
});
