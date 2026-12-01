/**
 * Marca de autoría de la plataforma (pedido del dueño): una sola constante para todos los
 * lugares donde aparece, discreta, p. ej. al pie de cada hoja de los impresos.
 */
export const MARCA = {
  nombre: "Argus",
  version: "V1",
  firma: "by Dr. Ancona · TyO",
} as const;

/** "Argus V1 · by Dr. Ancona · TyO" */
export function marcaDePie(): string {
  return `${MARCA.nombre} ${MARCA.version} · ${MARCA.firma}`;
}
