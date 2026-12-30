/** El número de afiliación como lo pide el papel: el NSS completo y su agregado. */
export interface Afiliacion {
  /** El NSS separado para leerlo («9900», «00», «0001», «0»). Es solo a la vista: se copia corrido. */
  grupos: string[];
  agregado: string | null;
  /** Lo que se copia: solo el número corrido, «99000000010». */
  copia: string;
}

/** Un agregado pegado al final del número: «… 1M1980OR». */
const AGREGADO_AL_FINAL = /\s*[1-6][MF]\d{4}[A-Z]{2}\s*$/i;

/**
 * Lo que copia todo botón de «Copiar» el número de afiliación (Ángel, 30-dic-2026): solo los
 * dígitos, sin espacios, guiones ni agregado. Es texto: los ceros del inicio se conservan.
 */
export function afiliacionParaCopiar(numero: string | null | undefined): string {
  return (numero ?? "").replace(AGREGADO_AL_FINAL, "").replace(/\D/g, "");
}

/** Null: el paciente todavía no tiene NSS (provisional). */
export function afiliacionDe(p: {
  nss?: string | null;
  nss_completo?: string | null;
  agregado?: string | null;
}): Afiliacion | null {
  const nss = (p.nss_completo ?? p.nss ?? "").trim();
  if (!nss) return null;
  const agregado = p.agregado?.trim() || null;
  const grupos = /^\d{10,11}$/.test(nss)
    ? [nss.slice(0, 4), nss.slice(4, 6), nss.slice(6, 10), nss.slice(10)].filter(Boolean)
    : [nss];
  return { grupos, agregado, copia: afiliacionParaCopiar(nss) };
}
