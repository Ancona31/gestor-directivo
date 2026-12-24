import type { AvisoQuirofano } from "./tipos";

/**
 * ¿El aviso de Quirófano es de quien mira y su huella (`app.quirofano_version(desde, hasta)`) lo
 * cubre? Sin fecha, sí: lo que avisa sin fecha (material, salas, cola…) entra completo a la huella.
 * Con fecha fuera del rango, no: la huella no se movería y un cambio hecho en otro equipo se
 * perdería («sin cierre» y la cola también enseñan lo de otras semanas), así que se relee.
 */
export function esPropioDeQuirofano(
  a: AvisoQuirofano,
  yo: string | null,
  desde: string,
  hasta: string,
): boolean {
  return (
    yo !== null && a.por === yo && (a.fecha === null || (a.fecha >= desde && a.fecha <= hasta))
  );
}
