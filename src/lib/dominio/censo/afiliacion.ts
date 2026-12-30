/** El número de afiliación como lo pide el papel: el NSS completo y su agregado. */
export interface Afiliacion {
  /** El NSS separado para leerlo («9900», «00», «0001», «0»). Es solo a la vista: se copia corrido. */
  grupos: string[];
  agregado: string | null;
  /** Lo que se copia: «99000000010 1M1980OR». */
  texto: string;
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
  return { grupos, agregado, texto: [nss, agregado].filter(Boolean).join(" ") };
}
