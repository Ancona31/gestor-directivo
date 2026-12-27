/**
 * Lógica pura de la burbuja de los íconos (BurbujaIcono): cuándo se abre o se cierra y dónde se
 * coloca. Sin DOM, para probarla sola.
 */

/** Cerrada, abierta por pasar el cursor o el foco (se va al salir) o fija (por clic o toque). */
export type EstadoBurbuja = "cerrada" | "flotante" | "fija";

export type EventoBurbuja =
  /** Pasó el retardo con el cursor encima, o llegó el foco del teclado. */
  | "asomar"
  /** El cursor salió (del ícono y de la burbuja) o se fue el foco. */
  | "salir"
  /** Clic o toque en el ícono. */
  | "tocar"
  /** Tocar fuera, Esc, o el ícono quedó fuera de la vista al desplazar. */
  | "cerrar";

/** Medio segundo con el cursor encima (entrevista del 2 dic, punto 32). */
export const RETARDO_BURBUJA_MS = 500;

export function siguienteEstado(estado: EstadoBurbuja, evento: EventoBurbuja): EstadoBurbuja {
  switch (evento) {
    case "asomar":
      return estado === "fija" ? "fija" : "flotante";
    case "salir":
      // La fija solo se va al tocar fuera o con Esc.
      return estado === "fija" ? "fija" : "cerrada";
    case "tocar":
      // Clic sobre la fija la cierra; sobre la flotante (ya asomada) la deja fija.
      return estado === "fija" ? "cerrada" : "fija";
    case "cerrar":
      return "cerrada";
  }
}

export interface Caja {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PosicionBurbuja {
  left: number;
  top: number;
  /** Lado de la fila del que cuelga: la flecha apunta hacia ella. */
  lado: "abajo" | "arriba";
  /** Posición horizontal de la flecha dentro de la burbuja (px desde su borde izquierdo). */
  flecha: number;
}

/**
 * Dónde va la burbuja: debajo de la FILA (no del ícono, para no tapar la fila) o, si no cabe,
 * encima; centrada en el ícono y recorrida hacia dentro en los bordes de la ventana. Si la fila es
 * tan alta que no cabe ni arriba ni abajo, junto al ícono. `haciaArriba`: primero encima del ÍCONO
 * (en una tarjeta, debajo está el nombre).
 */
export function posicionarBurbuja(
  ancla: Caja,
  fila: Caja,
  medida: { ancho: number; alto: number },
  ventana: { ancho: number; alto: number },
  { haciaArriba = false, margen = 8, separacion = 6 } = {},
): PosicionBurbuja {
  const centro = (ancla.left + ancla.right) / 2;
  const maxLeft = Math.max(margen, ventana.ancho - margen - medida.ancho);
  const left = Math.min(Math.max(margen, centro - medida.ancho / 2), maxLeft);
  const flecha = Math.min(Math.max(12, centro - left), Math.max(12, medida.ancho - 12));
  const sobreAncla = ancla.top - separacion - medida.alto;
  if (haciaArriba && sobreAncla >= margen) return { left, top: sobreAncla, lado: "arriba", flecha };
  const abajo = fila.bottom + separacion;
  if (abajo + medida.alto <= ventana.alto - margen)
    return { left, top: abajo, lado: "abajo", flecha };
  const arriba = fila.top - separacion - medida.alto;
  if (arriba >= margen) return { left, top: arriba, lado: "arriba", flecha };
  // La fila no deja sitio: junto al ícono, donde quepa.
  const bajoAncla = ancla.bottom + separacion;
  if (bajoAncla + medida.alto <= ventana.alto - margen)
    return { left, top: bajoAncla, lado: "abajo", flecha };
  return {
    left,
    top: Math.max(margen, sobreAncla),
    lado: "arriba",
    flecha,
  };
}

/** El ícono sigue a la vista (si se desplazó fuera, la burbuja no se queda huérfana). */
export function anclaVisible(ancla: Caja, ventana: { ancho: number; alto: number }): boolean {
  return (
    ancla.bottom > 0 && ancla.top < ventana.alto && ancla.right > 0 && ancla.left < ventana.ancho
  );
}

/**
 * «Falta hemoglobina» → «hemoglobina»: el título ya dice «Le falta», la lista no lo repite.
 */
export function sinPrefijoFalta(texto: string): string {
  const limpio = texto.trim().replace(/^(le\s+)?faltan?\s+(el\s+|la\s+|los\s+|las\s+)?/i, "");
  return limpio || texto.trim();
}
