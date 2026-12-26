import { describe, expect, it } from "vitest";
import { lugarLibre, renglones, seEnciman, zonaDeToque, type Caja } from "./acomodo";

const caja = (left: number, top: number, ancho: number, alto: number): Caja => ({
  left,
  top,
  right: left + ancho,
  bottom: top + alto,
});
const M = { ancho: 18, alto: 18 };
const TARJETA = caja(100, 100, 200, 80);
const HORA = caja(114, 110, 72, 15);
const NOMBRE = caja(114, 129, 120, 19);
const CIRUGIA = caja(114, 151, 150, 17);
const PREFERIDO = { left: 191, top: 108.5 };
const en = (p: { left: number; top: number }) => caja(p.left, p.top, 18, 18);

describe("dónde va la burbuja de alergias", () => {
  it("junto a la hora si hay lugar", () => {
    expect(lugarLibre(PREFERIDO, M, TARJETA, [HORA, NOMBRE])).toEqual(PREFERIDO);
  });

  it("con el renglón lleno de avisos, al hueco libre más cercano y sin tapar nada", () => {
    const avisos = caja(192, 108, 94, 18);
    const ocupados = [HORA, avisos, NOMBRE, CIRUGIA];
    const p = lugarLibre(PREFERIDO, M, TARJETA, ocupados);
    expect(ocupados.some((o) => seEnciman(en(p), o))).toBe(false);
    // Al final del nombre, en el renglón de abajo.
    expect(p.left).toBeGreaterThanOrEqual(NOMBRE.right);
    expect(en(p).bottom).toBeLessThanOrEqual(TARJETA.bottom);
  });

  it("en una tarjeta llena, se asoma por la orilla sin tapar ningún texto", () => {
    const llena = [caja(106, 106, 188, 17), caja(106, 124, 188, 17), caja(106, 142, 188, 32)];
    const p = lugarLibre({ left: 276, top: 106 }, M, TARJETA, llena);
    expect(llena.some((o) => seEnciman(en(p), o))).toBe(false);
    expect(en(p).bottom).toBeGreaterThan(TARJETA.top);
  });

  it("la zona de toque mide 44, dentro de su tarjeta y sin llegar al otro botón", () => {
    const b = caja(191, 104, 18, 18);
    const z = zonaDeToque(b, TARJETA, [], 44);
    expect([z.right - z.left, z.bottom - z.top]).toEqual([44, 44]);
    expect(z.top).toBe(TARJETA.top);
    const cerrar = caja(215, 100, 40, 40);
    const junto = zonaDeToque(b, TARJETA, [cerrar], 44);
    expect(junto.right).toBe(215);
    expect(junto.right - junto.left).toBe(44);
  });

  it("cuenta los renglones de un encabezado con etiquetas", () => {
    expect(renglones([80, 60, 50], 6, 210)).toBe(1);
    expect(renglones([80, 60, 50], 6, 200)).toBe(2);
    expect(renglones([80], 6, 40)).toBe(1);
  });
});
