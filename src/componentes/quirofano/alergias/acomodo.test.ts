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
    const b = caja(206, 104, 18, 18);
    const z = zonaDeToque(b, baja, [], 44, true);
    expect(z.left).toBeGreaterThan(200);
    expect(z.left).toBeLessThanOrEqual(b.left);
    expect([z.right - z.left, z.bottom - z.top]).toEqual([44, 44]);
    // Del otro lado, igual.
    expect(zonaDeToque(caja(176, 104, 18, 18), baja, [], 44, true).right).toBeLessThan(200);
  });

  it("también con la burbuja a media tarjeta, en cualquier punto del renglón", () => {
    for (const alto of [44, 58, 74])
      for (let x = 104; x <= 278; x += 0.5) {
        const tarjeta = caja(100, 100, 200, alto);
        for (const b of [caja(x, 103, 18, 18), caja(x, 97 + alto - 18, 18, 18)]) {
          const z = zonaDeToque(b, tarjeta, [], 44, true);
          const tapa =
            z.left < 201 && 199 < z.right && z.top < 101 + alto / 2 && 99 + alto / 2 < z.bottom;
          expect(tapa, `${alto} ${x}`).toBe(false);
          expect(
            z.left <= b.left && z.right >= b.right && z.top <= b.top && z.bottom >= b.bottom,
          ).toBe(true);
          expect(z.right - z.left).toBeGreaterThanOrEqual(44);
        }
      }
  });

  it("en cualquier punto de la tarjeta, con texto o botón a la derecha: solo lo tapa la burbuja misma", () => {
    for (const alto of [44, 58, 88, 120])
      for (const libreHasta of [215, 230, 300])
        for (let y = 102; y <= 80 + alto; y += 1)
          for (let x = 102; x <= libreHasta - 18; x += 1) {
            const tarjeta = caja(100, 100, 200, alto);
            const otro = libreHasta < 300 ? [caja(libreHasta, 100, 300 - libreHasta, alto)] : [];
            const p = fueraDelCentro(
              { left: x, top: y },
              { ancho: 18, alto: 18 },
              tarjeta,
              otro,
              44,
            );
            const b = caja(p.left, p.top, 18, 18);
            const z = zonaDeToque(b, tarjeta, otro, 44, true);
            const tapa = (c: Caja) =>
              c.left < 200 && 200 < c.right && c.top < 100 + alto / 2 && 100 + alto / 2 < c.bottom;
            expect(tapa(z) && !tapa(b), `${alto} ${libreHasta} ${x} ${y}`).toBe(false);
          }
  });

  it("a media tarjeta se recorre a donde su zona de 44 cabe entera sin tapar el centro", () => {
    const t = caja(100, 100, 200, 58);
    const m = { ancho: 18, alto: 18 };
    const p = fueraDelCentro({ left: 190, top: 104 }, m, t, [], 44);
    expect(p).toEqual({ left: 204, top: 104 });
    expect(zonaDeToque(caja(p.left, p.top, 18, 18), t, [], 44, true)).toEqual(
      caja(204, 100, 44, 44),
    );
    // Sin lugar, o lejos del centro, se queda.
    const texto = [caja(215, 104, 60, 18)];
    expect(fueraDelCentro({ left: 190, top: 104 }, m, t, texto, 44).left).toBe(190);
    expect(fueraDelCentro({ left: 120, top: 104 }, m, t, [], 44).left).toBe(120);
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
