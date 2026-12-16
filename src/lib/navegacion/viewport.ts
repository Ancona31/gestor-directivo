/**
 * Viewport desfasado (b1, 6 dic): en la app instalada del iPhone (PWA standalone), tras girar el
 * aparato, WebKit puede quedarse con el alto del viewport de diseño de la orientación anterior.
 * Todo lo que va fijo con `bottom` (barra de pestañas, pastilla del pase, barra «Sigue») se pinta
 * entonces contra ese alto viejo: a media pantalla, y desplazar no lo arregla.
 *
 * La comprobación es geométrica y no depende de cómo se llegó ahí: un centinela fijo con
 * `bottom: 0` debe tener su borde en el fondo de lo que se ve (visualViewport). Solo se compara
 * cuando son comparables: sin zoom con los dedos y sin teclado en pantalla (ambos encogen o mueven
 * lo visible sin que el viewport de diseño esté mal).
 */

/** Evento que avisa a quien mide contra el fondo (barra «Sigue») que el ancla corrigió el viewport. */
export const EVENTO_VIEWPORT = "gestor:viewport";

/** Diferencia (px) a partir de la cual el viewport de diseño se considera desfasado. */
export const TOLERANCIA_DESFASE_PX = 2;

export interface MedidaViewport {
  /** `getBoundingClientRect().top` del centinela fijo con `bottom: 0` y alto 0. */
  centinela: number;
  /** visualViewport.height (o innerHeight si no hay visualViewport). */
  altoVisible: number;
  /** visualViewport.offsetTop (0 si no hay visualViewport). */
  desplazamientoVisible: number;
  /** visualViewport.scale (1 si no hay visualViewport). */
  escala: number;
  /** Hay un campo de texto enfocado (el teclado en pantalla encoge lo visible). */
  escribiendo: boolean;
  /** window.scrollY: fuera de [0, desplazamientoMaximo] la página está rebotando. */
  desplazamiento?: number;
  /** scrollHeight − innerHeight del documento. */
  desplazamientoMaximo?: number;
}

/**
 * Cuántos px separan el fondo del viewport de diseño (donde se anclan los fijos) del fondo de lo
 * que se ve:
 *  - 0 si coinciden, o con zoom o teclado (no son comparables y no hay nada que compensar);
 *  - null si la medida no es fiable ahora: la página rebota (desplazamiento fuera de sus límites,
 *    lo visible movido sin zoom ni teclado) o el resultado es absurdo (centinela arriba del todo o a más de dos pantallas).
 *    Con null no se toca nada. El rebote de iOS (estirar más allá del principio o del final)
 *    daba aquí valores de cientos de px y mandaba la barra de pestañas a media pantalla.
 */
export function desfaseDelViewport(m: MedidaViewport): number | null {
  if (m.escribiendo || Math.abs(m.escala - 1) > 0.01) return 0;
  if (!Number.isFinite(m.centinela) || !Number.isFinite(m.altoVisible)) return 0;
  if (Math.abs(m.desplazamientoVisible) > TOLERANCIA_DESFASE_PX) return null;
  if (
    m.desplazamiento !== undefined &&
    (m.desplazamiento < -TOLERANCIA_DESFASE_PX ||
      (m.desplazamientoMaximo !== undefined &&
        m.desplazamiento > Math.max(0, m.desplazamientoMaximo) + TOLERANCIA_DESFASE_PX))
  )
    return null;
  const d = Math.round(m.altoVisible + m.desplazamientoVisible - m.centinela);
  if (Math.abs(d) <= TOLERANCIA_DESFASE_PX) return 0;
  // El centinela vive en el fondo de un viewport de diseño: nunca arriba del todo ni a más de dos
  // pantallas del fondo visible.
  if (m.centinela <= 0 || Math.abs(d) > 2 * m.altoVisible) return null;
  return d;
}

/**
 * Dos medidas separadas por un par de cuadros: solo cuentan si las dos son fiables y casi iguales.
 * Un rebote o una animación del sistema cambian de un cuadro a otro; un viewport viejo, no.
 */
export function desfaseEstable(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.abs(a - b) <= TOLERANCIA_DESFASE_PX ? b : null;
}

/**
 * El `content` del meta viewport con una variante que no cambia nada (`shrink-to-fit=no` ya no
 * tiene efecto en iOS): reasignarlo obliga a WebKit a recalcular el viewport de diseño. Alterna
 * entre la forma original y la variante para que cada reasignación sea un cambio real.
 */
export function contenidoAlterno(contenido: string): string {
  const variante = ", shrink-to-fit=no";
  return contenido.endsWith(variante) ? contenido.slice(0, -variante.length) : contenido + variante;
}

/**
 * Solo en la app instalada de iPhone/iPad (donde vive el defecto de WebKit). En Safari con barras y
 * en Android las barras del navegador se animan al desplazar: ahí el fondo fijo y el visible
 * difieren unos cuadros a propósito y compensarlos daría saltos.
 */
export function anclajeAplica(a: {
  agente: string;
  puntosTactiles: number;
  instalada: boolean;
}): boolean {
  const ios =
    /iP(hone|ad|od)/.test(a.agente) || (/Macintosh/.test(a.agente) && a.puntosTactiles > 1);
  return ios && a.instalada;
}
