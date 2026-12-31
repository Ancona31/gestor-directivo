import { describe, expect, it } from "vitest";
import { AIRE, lugarLibre, seTocan, TAPA, type Caja } from "./lugar-libre";

const caja = (arriba: number, alto: number, izquierda = 20, ancho = 350): Caja => ({
  arriba,
  abajo: arriba + alto,
  izquierda,
  derecha: izquierda + ancho,
});
const aviso = caja(700, 40, 50, 290);
const zona = caja(10, 820, 16, 358);
type Cosas = Partial<Record<Exclude<keyof typeof TAPA, "nada">, Caja[]>>;
const buscar = (botones: Caja[], cosas: Cosas = {}) =>
  lugarLibre({
    aviso,
    botones,
    zona,
    queTapa: (c) =>
      Math.max(
        TAPA.nada,
        ...Object.entries(cosas).flatMap(([que, cajas]) =>
          cajas.some((x) => seTocan(c, x)) ? [TAPA[que as keyof Cosas]] : [],
        ),
      ),
  });

describe("lugar libre para un aviso", () => {
  it("si donde va no tapa nada, ahí se queda", () => {
    expect(buscar([caja(400, 50)])).toEqual(aviso);
  });
  it("encima de un botón, no: sube a donde cabe, con aire", () => {
    expect(buscar([caja(690, 60)])!.abajo + AIRE).toBeLessThanOrEqual(690);
  });
  it("prefiere no tapar tampoco texto", () => {
    expect(buscar([caja(690, 60)], { texto: [caja(500, 180)] })!.abajo).toBeLessThanOrEqual(500);
  });
  it("si arriba todo son botones, abajo", () => {
    expect(buscar([caja(0, 750)])!.arriba).toBeGreaterThanOrEqual(750 + AIRE);
  });
  it("antes tapa texto que un botón, y un botón apagado que el título", () => {
    const y = buscar([caja(0, 300), caja(500, 330)], { texto: [caja(300, 200)] })!;
    expect(y.arriba).toBeGreaterThanOrEqual(300 + AIRE);
    expect(y.abajo + AIRE).toBeLessThanOrEqual(500);
    const z = buscar([], { titulo: [caja(0, 100)], apagado: [caja(100, 740)] })!;
    expect(z.arriba).toBeGreaterThanOrEqual(100);
  });
  it("un botón en la orilla: se corre al otro lado", () => {
    const x = buscar([caja(110, 720), caja(10, 100, 314, 60)])!;
    expect(x.izquierda).toBe(zona.izquierda);
    expect(x.abajo + AIRE).toBeLessThanOrEqual(110);
  });
  it("todo son botones: lo dice", () => {
    expect(buscar([caja(0, 844)])).toBeNull();
  });
});
