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
