/**
 * Nombre del producto y marca de autoría: el ÚNICO lugar donde viven el nombre, la versión y la
 * firma. De aquí salen el título de las pestañas (plantilla «%s · Argus» del layout raíz), el
 * manifest de la PWA, el nombre en la barra lateral, la marca de agua al pie (barra lateral,
 * final de las pantallas principales en el teléfono, pantallas de entrada) y el pie de los
 * documentos impresos. Para renombrar la app se cambia aquí y en ningún otro lado.
 * Reglas puras: sin React ni red.
 */
export const MARCA = {
  /** Nombre del producto. */
  nombre: "Argus",
  /** Versión que se muestra junto al nombre en la marca. */
  version: "V1",
  /** Firma de autoría. */
  firma: "by Dr. Ancona · TyO",
} as const;

/** Nombre del producto (títulos, manifest, encabezados). */
export const NOMBRE_PRODUCTO: string = MARCA.nombre;

/** Texto completo de la marca: «Argus V1 · by Dr. Ancona · TyO». */
export const TEXTO_MARCA = `${MARCA.nombre} ${MARCA.version} · ${MARCA.firma}`;

/**
 * Renglón listo para el pie de un documento (PDF impreso). Hoy es el mismo texto de la marca;
 * se expone aparte para que el documento no dependa de cómo se arma la marca en pantalla.
 */
export function pieDocumentoMarca(): string {
  return TEXTO_MARCA;
}

/** Mismo renglón, con el nombre que usan las plantillas de PDF. */
export const marcaDePie = pieDocumentoMarca;
