import { describe, expect, it } from "vitest";
import { fueraDelCentro, lugarLibre, seEnciman, zonaDeToque, type Caja } from "./acomodo";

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

  it("con etiquetas pegadas a la hora, después de ellas en el mismo renglón: no las recorre", () => {
    const etiqueta = caja(192, 108, 60, 18);
    const p = lugarLibre(PREFERIDO, M, TARJETA, [HORA, etiqueta, NOMBRE, CIRUGIA]);
    expect(p.left).toBeGreaterThanOrEqual(etiqueta.right);
    expect(Math.abs(p.top - PREFERIDO.top)).toBeLessThanOrEqual(4);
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

  it("la zona de toque deja libre el centro de la tarjeta, donde se abre la cirugía", () => {
    const baja = caja(100, 100, 200, 58);
    const b = caja(212, 104, 18, 18);
    const z = zonaDeToque(b, baja, [], 44, true);
    expect(z.left).toBeGreaterThanOrEqual(211);
    expect(z.left).toBeLessThanOrEqual(b.left);
    expect([z.right - z.left, z.bottom - z.top]).toEqual([44, 44]);
    // Del otro lado, igual.
    expect(zonaDeToque(caja(170, 104, 18, 18), baja, [], 44, true).right).toBeLessThanOrEqual(189);
  });

  /** Lo que queda libre alrededor del centro. */
  const aireDe = (z: Caja, t: Caja) => {
    const [x, y] = [(t.left + t.right) / 2, (t.top + t.bottom) / 2];
    return Math.max(z.left - x, x - z.right, z.top - y, y - z.bottom);
  };

  it("en cualquier punto de la tarjeta: el centro queda a 11 px de su zona, o tan lejos como la burbuja", () => {
    for (const alto of [44, 58, 74, 88, 93, 120])
      for (const libreHasta of [215, 230, 300])
        for (let y = 102; y <= 80 + alto; y += 1)
          for (let x = 102; x <= libreHasta - 18; x += 1) {
            const tarjeta = caja(100, 100, 200, alto);
            const otro = libreHasta < 300 ? [caja(libreHasta, 100, 300 - libreHasta, alto)] : [];
            const p = fueraDelCentro({ left: x, top: y }, M, tarjeta, otro, 44);
            const b = en(p);
            const z = zonaDeToque(b, tarjeta, otro, 44, true);
            const falta = Math.min(11, aireDe(b, tarjeta)) - aireDe(z, tarjeta);
            expect(falta, `${alto} ${libreHasta} ${x} ${y}`).toBeLessThan(0.01);
            expect(
              z.left <= b.left && z.right >= b.right && z.top <= b.top && z.bottom >= b.bottom,
            ).toBe(true);
            // Sin nada junto, conserva sus 44 y no se queda en el centro.
            if (!otro.length)
              expect([
                z.right - z.left >= 44 || Math.abs(b.top + 9 - 100 - alto / 2) > 9,
                aireDe(z, tarjeta) >= 11 - 0.01,
              ]).toEqual([true, true]);
          }
  });

  it("a media tarjeta se recorre a donde su zona de 44 cabe entera, a 11 px del centro", () => {
    // 93 es el alto de una tarjeta a 430: el renglón de arriba ya queda cerca del centro.
    for (const alto of [58, 93]) {
      const t = caja(100, 100, 200, alto);
      const p = fueraDelCentro({ left: 190, top: 104 }, M, t, [], 44);
      expect(p).toEqual({ left: 211, top: 104 });
      expect(zonaDeToque(en(p), t, [], 44, true)).toEqual(caja(211, 100, 44, 44));
    }
    const t = caja(100, 100, 200, 58);
    // Sin lugar, o lejos del centro, se queda.
    const texto = [caja(215, 104, 60, 18)];
    expect(fueraDelCentro({ left: 190, top: 104 }, M, t, texto, 44).left).toBe(190);
    expect(fueraDelCentro({ left: 120, top: 104 }, M, t, [], 44).left).toBe(120);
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
});
