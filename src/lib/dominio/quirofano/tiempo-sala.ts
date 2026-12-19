/**
 * «Tiempo de sala» (mesa-decisiones §1): lo que se captura como duración de una cirugía en los
 * formularios de Quirófano. Una sola fuente para la etiqueta, su explicación y el nombre accesible
 * de los botones de duración (las pruebas lo buscan por aquí). Piso no la usa.
 */
export const ETIQUETA_TIEMPO_SALA = "Tiempo de sala";
export const AYUDA_TIEMPO_SALA =
  "Desde que entra el paciente hasta que la sala queda limpia: anestesia, cirugía, salida y aseo";
/** La etiqueta completa, como se lee de corrido. */
export const ETIQUETA_TIEMPO_SALA_COMPLETA = `${ETIQUETA_TIEMPO_SALA} (${AYUDA_TIEMPO_SALA.charAt(0).toLowerCase()}${AYUDA_TIEMPO_SALA.slice(1)})`;
