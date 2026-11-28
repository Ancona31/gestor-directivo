/**
 * Membrete editable que comparten todos los formatos imprimibles (plan 4.10 y
 * 8.1). Lo configura cada unidad/servicio; el de fábrica es neutro a propósito:
 * sin logos ni nombre de ninguna institución.
 */
export interface Membrete {
  /** Color principal en hexadecimal (#RRGGBB). */
  color: string;
  /** Logo como data URI (PNG/JPG) o URL pública. Opcional. */
  logo?: string | null;
  /** Nombre de la unidad médica. */
  unidad: string;
  /** Nombre del servicio. */
  servicio: string;
  /** Responsable o jefe del servicio (nombre y cargo, texto libre). */
  responsable?: string | null;
}

export const MEMBRETE_DE_FABRICA: Membrete = {
  color: "#3D5A73",
  logo: null,
  unidad: "Unidad médica",
  servicio: "Servicio",
  responsable: null,
};

const HEX = /^#([0-9a-f]{6})$/i;

/** Devuelve el color si es #RRGGBB válido; si no, el de fábrica. */
export function colorSeguro(color: string): string {
  return HEX.test(color) ? color : MEMBRETE_DE_FABRICA.color;
}

/** Negro o blanco, el que contraste mejor sobre `fondo` (luminancia WCAG). */
export function textoSobre(fondo: string): "#000000" | "#FFFFFF" {
  const hex = colorSeguro(fondo).slice(1);
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
  // Contraste contra blanco (1.05/(l+0.05)) vs. contra negro ((l+0.05)/0.05)
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#FFFFFF" : "#000000";
}

/** Mezcla el color con blanco (0 = color, 1 = blanco). Para fondos suaves. */
export function aclarar(color: string, cantidad: number): string {
  const hex = colorSeguro(color).slice(1);
  const out = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(c + (255 - c) * cantidad)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${out.join("")}`;
}
