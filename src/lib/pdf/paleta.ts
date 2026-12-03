/**
 * Colores de apoyo de los formatos impresos. Contenidos a propósito: el color
 * del membrete marca la identidad; estos solo comunican estado. Cada tono
 * trae su tinta (texto) y su fondo (pastilla o resalte) con contraste AA.
 */
export const TINTA = {
  principal: "#1D1D1F",
  secundaria: "#55555B",
  terciaria: "#86868C",
  linea: "#E2E2E7",
  lineaFuerte: "#C9C9CF",
  papel: "#FFFFFF",
} as const;

export interface Tono {
  tinta: string;
  fondo: string;
}

export const TONO = {
  rojo: { tinta: "#B42318", fondo: "#FDECEA" },
  ambar: { tinta: "#8A4B00", fondo: "#FFF2DC" },
  verde: { tinta: "#17663F", fondo: "#E5F4EB" },
  azul: { tinta: "#1E56A0", fondo: "#E7EFFA" },
  lila: { tinta: "#5E3F99", fondo: "#F1ECFA" },
  teal: { tinta: "#0B6B63", fondo: "#E0F3F1" },
  gris: { tinta: "#4A4A50", fondo: "#EFEFF2" },
} as const satisfies Record<string, Tono>;

/**
 * Tinta de impresión. "monocromo" (de fábrica): la mayoría de los censos de
 * hospital salen en impresora blanco y negro o en fotocopia, así que nada
 * puede depender del color; todo es negro sobre blanco y los grises se evitan
 * porque un umbral de 1 bit los borra o los ennegrece. "color": acentos de
 * color sobre la misma estructura (nunca tintes de fila).
 */
export type TintaImpresion = "monocromo" | "color";

export interface PaletaImpresion {
  monocromo: boolean;
  /** Texto principal, secundario y terciario. */
  principal: string;
  secundaria: string;
  terciaria: string;
  /** Reglas finas entre filas y reglas fuertes de encabezado. */
  linea: string;
  lineaFuerte: string;
  /** Tono por intención; en monocromo todos son negro sobre blanco. */
  tono: Record<keyof typeof TONO, Tono>;
}

const NEGRO: Tono = { tinta: "#000000", fondo: "#FFFFFF" };

export function paletaImpresion(tinta: TintaImpresion): PaletaImpresion {
  if (tinta === "color") {
    return {
      monocromo: false,
      principal: TINTA.principal,
      secundaria: TINTA.secundaria,
      terciaria: TINTA.terciaria,
      linea: TINTA.linea,
      lineaFuerte: TINTA.lineaFuerte,
      tono: TONO,
    };
  }
  return {
    monocromo: true,
    principal: "#000000",
    // Grises lo bastante oscuros para sobrevivir a un umbral del 50 %.
    secundaria: "#2B2B2B",
    terciaria: "#3C3C3C",
    linea: "#000000",
    lineaFuerte: "#000000",
    tono: {
      rojo: NEGRO,
      ambar: NEGRO,
      verde: NEGRO,
      azul: NEGRO,
      lila: NEGRO,
      teal: NEGRO,
      gris: NEGRO,
    },
  };
}
