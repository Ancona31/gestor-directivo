/**
 * Dónde va la burbuja de alergias en una tarjeta sin mover ni tapar nada: junto a su texto si hay
 * lugar; si no, el hueco libre más cercano (antes en su mismo renglón, después de las etiquetas); y si
 * la tarjeta va llena, asomada por la orilla. Puro.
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
/** Lo que puede subir o bajar sin dejar de estar en su renglón. */
const MISMO_RENGLON = 4;
/** Lo que pesa salir de él: más que cualquier distancia dentro de una tarjeta. */
const OTRO_RENGLON = 10_000;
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
        const baja = Math.abs(top - preferido.top);
        const lejos =
          Math.hypot(left - preferido.left, baja) + (baja > MISMO_RENGLON ? OTRO_RENGLON : 0);
        if (lejos < menos && sirve({ left, top })) {
          mejor = { left, top };
          menos = lejos;
        }
      }
    if (mejor) return mejor;
  }
  return preferido;
}

/** Aire entre la zona de toque y el centro de la tarjeta. */
const aireDelCentro = (lado: number) => lado / 11;

/**
 * Si la burbuja cae justo a media tarjeta, su zona de toque taparía el centro, donde se toca para abrir la
 * cirugía: se recorre lo mínimo a la derecha, en su mismo renglón, si ahí hay lugar.
 */
export function fueraDelCentro(
  sitio: Punto,
  medida: Medida,
  caja: Caja,
  ocupados: readonly Caja[],
  lado: number,
): Punto {
  const mx = (caja.left + caja.right) / 2;
  const aire = aireDelCentro(lado);
  const aMedias = sitio.left < mx + aire && sitio.left + medida.ancho > mx - aire;
  // En una tarjeta alta, la zona de un renglón de arriba o de abajo ni llega al centro.
  const lejos =
    Math.abs(sitio.top + medida.alto / 2 - (caja.top + caja.bottom) / 2) >= lado / 2 + aire &&
    caja.bottom - caja.top >= 2 * lado;
  if (!aMedias || lejos || mx + aire + lado > caja.right) return sitio;
  const otro = { left: mx + aire, top: sitio.top };
  const c = cajaDe(otro, medida);
  return ocupados.some((o) => seEnciman(c, o)) ? sitio : otro;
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
  /** El centro de la tarjeta se deja libre: ahí se toca para abrir la cirugía. */
  centroLibre = false,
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
  // Donde no caben los 44 (un renglón del detalle), centrada en la burbuja: ahí no hay otra cosa que tocar.
  const en = (centro: number, desde: number, hasta: number): [number, number] => {
    const inicio =
      hasta - desde < lado
        ? centro - lado / 2
        : Math.min(Math.max(centro - lado / 2, desde), hasta - lado);
    return [inicio, inicio + lado];
  };
  let [left, right] = en(cx, limite.left, limite.right);
  let [top, bottom] = en(cy, limite.top, limite.bottom);
  const mx = (caja.left + caja.right) / 2;
  const my = (caja.top + caja.bottom) / 2;
  const aire = aireDelCentro(lado);
  // El navegador redondea la orilla al píxel: rozar el centro también es taparlo.
  const roce = aire / 4;
  if (
    centroLibre &&
    left < mx + roce &&
    mx - roce < right &&
    top < my + roce &&
    my - roce < bottom
  ) {
    if (burbuja.left >= mx + aire && mx + aire + lado <= limite.right)
      [left, right] = [mx + aire, mx + aire + lado];
    else if (burbuja.right <= mx - aire && mx - aire - lado >= limite.left)
      [left, right] = [mx - aire - lado, mx - aire];
    // A media tarjeta y sin lugar a los lados, se acorta. Abrir la cirugía va primero.
    else if (burbuja.bottom <= my) bottom = Math.max(burbuja.bottom, my - aire);
    else if (burbuja.top >= my) top = Math.min(burbuja.top, my + aire);
    // A medio alto, de un lado del centro.
    else if (burbuja.left >= mx) left = Math.min(burbuja.left, mx + aire);
    else if (burbuja.right <= mx) right = Math.max(burbuja.right, mx - aire);
  }
  // Asomada, la burbuja misma también se toca.
  return {
    left: Math.min(left, burbuja.left),
    top: Math.min(top, burbuja.top),
    right: Math.max(right, burbuja.right),
    bottom: Math.max(bottom, burbuja.bottom),
  };
}
