/**
 * Geometría del zoom de una foto dentro de su vista (pedido 91; maqueta aprobada). Todo en px de la
 * vista, con el origen arriba a la izquierda: un punto `p` de la foto sin ampliar se ve en
 * `p * escala + (x, y)`. Sin DOM: lo usa la pieza de `componentes/fotos/zoom`.
 */

export interface Punto {
  x: number;
  y: number;
}
export interface Encaje extends Punto {
  escala: number;
}
export interface Medida {
  ancho: number;
  alto: number;
}
/** Dónde se ve la foto dentro de su vista, sin ampliar. */
export interface Caja extends Punto, Medida {}
/** Entre qué valores puede quedar el encaje, por eje. */
export interface Limites {
  x: [number, number];
  y: [number, number];
}

export const SIN_ZOOM: Encaje = { escala: 1, x: 0, y: 0 };
export const ZOOM_MAXIMO = 4;
/** Escalones de los botones − y +. */
export const PASOS_ZOOM = [1, 1.5, 2, 3, ZOOM_MAXIMO] as const;
/** A cuánto amplía el doble toque. */
export const ZOOM_DOBLE_TOQUE = 2.5;

export const acotar = (v: number, minimo: number, maximo: number) =>
  Math.max(minimo, Math.min(maximo, v));

/** ¿Está ampliada? (con holgura: un resorte llega a 1.0000x). */
export const estaAmpliada = (escala: number) => escala > 1.01;

/** Lo que de verdad ocupa la foto en su elemento con `object-contain`. */
export function cajaContenida(elemento: Caja, natural: Medida): Caja {
  if (!(natural.ancho > 0 && natural.alto > 0 && elemento.ancho > 0 && elemento.alto > 0))
    return elemento;
  const k = Math.min(elemento.ancho / natural.ancho, elemento.alto / natural.alto);
  const ancho = natural.ancho * k;
  const alto = natural.alto * k;
  return {
    x: elemento.x + (elemento.ancho - ancho) / 2,
    y: elemento.y + (elemento.alto - alto) / 2,
    ancho,
    alto,
  };
}

function limitesDelEje(vista: number, inicio: number, largo: number, s: number): [number, number] {
  const visto = largo * s;
  // Si cabe, centrada; si no, hasta que cada orilla toque la de la vista.
  if (visto <= vista) {
    const centrada = (vista - visto) / 2 - inicio * s;
    return [centrada, centrada];
  }
  return [vista - (inicio + largo) * s, 0 - inicio * s];
}

/** Hasta dónde se mueve: toda orilla de la foto se alcanza y ninguna se va de más. */
export function limitesDe(vista: Medida, caja: Caja, escala: number): Limites {
  return {
    x: limitesDelEje(vista.ancho, caja.x, caja.ancho, escala),
    y: limitesDelEje(vista.alto, caja.y, caja.alto, escala),
  };
}

/** Varias fotos que se mueven juntas: se alcanza la orilla de todas. */
export function unirLimites(varios: readonly Limites[]): Limites {
  if (varios.length === 0) return { x: [0, 0], y: [0, 0] };
  const eje = (k: "x" | "y"): [number, number] => [
    Math.min(...varios.map((l) => l[k][0])),
    Math.max(...varios.map((l) => l[k][1])),
  ];
  return { x: eje("x"), y: eje("y") };
}

export function dentroDe(e: Encaje, l: Limites): Encaje {
  return { escala: e.escala, x: acotar(e.x, ...l.x), y: acotar(e.y, ...l.y) };
}

/** Cambia la escala dejando quieto el punto `p` de la vista (los dedos, el cursor). */
export function escalarHacia(e: Encaje, escala: number, p: Punto): Encaje {
  const k = escala / e.escala;
  return { escala, x: p.x - (p.x - e.x) * k, y: p.y - (p.y - e.y) * k };
}

/** El escalón que sigue hacia arriba (1) o hacia abajo (−1). */
export function pasoDeZoom(escala: number, direccion: 1 | -1): number {
  return direccion > 0
    ? (PASOS_ZOOM.find((p) => p > escala + 0.02) ?? ZOOM_MAXIMO)
    : ([...PASOS_ZOOM].reverse().find((p) => p < escala - 0.02) ?? 1);
}
