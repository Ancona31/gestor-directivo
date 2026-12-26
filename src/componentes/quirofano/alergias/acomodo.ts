/**
 * Dónde va la burbuja de alergias en una tarjeta sin mover ni tapar nada: junto a su texto si hay
 * lugar; si no, el hueco libre más cercano; y si la tarjeta va llena, asomada por la orilla. Puro.
 */
export interface Caja {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Punto {
  left: number;
  top: number;
}
interface Medida {
  ancho: number;
  alto: number;
}

/** Lo que se perdona al redondear. */
const PELO = 0.2;
/** Aire con lo que tenga al lado. */
const AIRE = 2;
/** Cuánto puede asomarse fuera de una tarjeta llena. */
const ASOMO = 14;

export const seEnciman = (a: Caja, b: Caja): boolean =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > PELO &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > PELO;

const cajaDe = ({ left, top }: Punto, m: Medida): Caja => ({
  left,
  top,
  right: left + m.ancho,
  bottom: top + m.alto,
});
const crecer = (c: Caja, n: number): Caja => ({
  left: c.left - n,
  top: c.top - n,
  right: c.right + n,
  bottom: c.bottom + n,
});
const dentroDe = (a: Caja, c: Caja): boolean =>
  a.left >= c.left - PELO &&
  a.top >= c.top - PELO &&
  a.right <= c.right + PELO &&
  a.bottom <= c.bottom + PELO;

export function lugarLibre(
  preferido: Punto,
  medida: Medida,
  caja: Caja,
  ocupados: readonly Caja[],
): Punto {
  for (const limite of [crecer(caja, -AIRE), crecer(caja, ASOMO)]) {
    const sirve = (p: Punto) => {
      const c = cajaDe(p, medida);
      return dentroDe(c, limite) && !ocupados.some((o) => seEnciman(c, o));
    };
    if (sirve(preferido)) return preferido;
    // El hueco más cercano siempre toca a algo (o a la orilla).
    const xs = [
      preferido.left,
      limite.right - medida.ancho,
      ...ocupados.flatMap((o) => [o.right + AIRE, o.left - AIRE - medida.ancho]),
    ];
    const ys = [
      preferido.top,
      limite.top,
      limite.bottom - medida.alto,
      ...ocupados.flatMap((o) => [
        o.bottom,
        o.top - medida.alto,
        // A media altura de su renglón.
        (o.top + o.bottom - medida.alto) / 2,
      ]),
    ];
    let mejor: Punto | null = null;
    let menos = Infinity;
    for (const top of ys)
      for (const left of xs) {
        const lejos = Math.hypot(left - preferido.left, top - preferido.top);
        if (lejos < menos && sirve({ left, top })) {
          mejor = { left, top };
          menos = lejos;
        }
      }
    if (mejor) return mejor;
  }
  return preferido;
}

/**
 * La zona de toque: `lado` × `lado` alrededor de la burbuja, recorrida para no salirse de su tarjeta ni
 * taparle nada a otro botón.
 */
export function zonaDeToque(
  burbuja: Caja,
  caja: Caja,
  botones: readonly Caja[],
  lado: number,
): Caja {
  // Un DOMRect no se copia con «...».
  const limite: Caja = crecer(caja, 0);
  const cx = (burbuja.left + burbuja.right) / 2;
  const cy = (burbuja.top + burbuja.bottom) / 2;
  for (const b of botones) {
    if (b.bottom <= cy - lado || b.top >= cy + lado) continue;
    if (b.left >= burbuja.right) limite.right = Math.min(limite.right, b.left);
    else if (b.right <= burbuja.left) limite.left = Math.max(limite.left, b.right);
  }
  const en = (centro: number, desde: number, hasta: number): [number, number] => {
    const tam = Math.min(lado, Math.max(hasta - desde, 0));
    const inicio = Math.min(Math.max(centro - tam / 2, desde), hasta - tam);
    return [inicio, inicio + tam];
  };
  const [left, right] = en(cx, limite.left, limite.right);
  const [top, bottom] = en(cy, limite.top, limite.bottom);
  // Asomada, la burbuja misma también se toca.
  return {
    left: Math.min(left, burbuja.left),
    top: Math.min(top, burbuja.top),
    right: Math.max(right, burbuja.right),
    bottom: Math.max(bottom, burbuja.bottom),
  };
}

/** En cuántos renglones quedan esas piezas (un `flex-wrap`). */
export function renglones(anchos: readonly number[], hueco: number, ancho: number): number {
  let n = 1;
  let x = 0;
  for (const a of anchos) {
    if (x > 0 && x + hueco + a > ancho + PELO) {
      n++;
      x = a;
    } else x += (x > 0 ? hueco : 0) + a;
  }
  return n;
}
