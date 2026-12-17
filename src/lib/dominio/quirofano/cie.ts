/**
 * Buscador de códigos CIE-10 (diagnóstico) y CIE-9 (operación) de Quirófano: la lógica sin
 * pantalla. Se comporta como el buscador de diagnósticos de Piso (pedido de Ángel, 9-dic): se
 * escribe, salen al instante las opciones que traen todas las palabras (sin importar acentos ni
 * orden; eso lo hace la base), se elige el código y después se escribe el texto como se quiera.
 */

import { consultaBuscable } from "@/lib/dominio/busqueda-cie";

/** Catálogo del que se elige el código. */
export type CatalogoCie = "cie10" | "cie9";

/** Una opción del buscador. */
export interface OpcionCie {
  /** Código canónico: «S72.0» (CIE-10) o «79.35» (CIE-9). */
  codigo: string;
  /** Texto del catálogo: solo para reconocer el código al elegirlo. */
  descripcion: string;
  /** CIE-9: viene del catálogo de procedimientos del servicio (con su nombre de siempre). */
  delServicio?: boolean;
  /** CIE-9 del servicio: su renglón en el catálogo de procedimientos. */
  procedimientoId?: string | null;
  /**
   * CIE-9 de Quirófano: de dónde salió la opción. «jerga» = el diccionario del cirujano
   * (procedimientos-jerga.ts); «sugerida» = la capa de sugerencias (validada contra el catálogo).
   */
  origen?: "jerga" | "catalogo" | "sugerida";
  /** La descripción trae todas las palabras de lo que se escribió. */
  completa?: boolean;
  /**
   * Solo las «sugerida»: por qué corresponde (una frase, se ve al tocar la marca) y qué tan segura
   * es. Viven en la respuesta a la pantalla; nunca se guardan.
   */
  motivo?: string;
  confianza?: ConfianzaSugerencia;
}

/** Qué tan segura es una sugerencia; «baja» lleva una marca discreta. */
export type ConfianzaSugerencia = "alta" | "media" | "baja";

/** Desde cuántas letras se busca, lo más que se manda y la espera: los de Piso (busqueda-cie). */
export { ESPERA_BUSQUEDA_MS, MAXIMO_BUSQUEDA } from "@/lib/dominio/busqueda-cie";
/** Cuántas opciones se muestran (como en Piso). */
export const OPCIONES_A_MOSTRAR = 8;

/** Lo que se busca, o null si todavía es muy corto para buscar (texto desde 3, código desde 2). */
export function consultaCie(texto: string): string | null {
  return consultaBuscable(texto);
}

/** Teclas que mueven la opción resaltada. */
export type TeclaResaltado = "ArrowDown" | "ArrowUp" | "Home" | "End";

export function esTeclaResaltado(tecla: string): tecla is TeclaResaltado {
  return tecla === "ArrowDown" || tecla === "ArrowUp" || tecla === "Home" || tecla === "End";
}

/**
 * Siguiente opción resaltada. Las flechas dan la vuelta (de la última a la primera y al revés),
 * como en las listas del sistema; -1 = ninguna.
 */
export function siguienteResaltado(actual: number, total: number, tecla: TeclaResaltado): number {
  if (total <= 0) return -1;
  switch (tecla) {
    case "Home":
      return 0;
    case "End":
      return total - 1;
    case "ArrowDown":
      return actual < 0 || actual >= total - 1 ? 0 : actual + 1;
    case "ArrowUp":
      return actual <= 0 || actual > total - 1 ? total - 1 : actual - 1;
  }
}

/** La opción que se elige con Enter: la resaltada o, si no hay, la primera. */
export function opcionConEnter<T>(opciones: readonly T[], resaltado: number): T | null {
  if (opciones.length === 0) return null;
  return opciones[resaltado >= 0 && resaltado < opciones.length ? resaltado : 0] ?? null;
}

/**
 * El texto tras elegir un código: si ya se había escrito algo, se respeta; si no, se parte del
 * texto del catálogo para que solo haya que corregirlo («después se escribe como se quiera»).
 */
export function textoTrasElegir(opcion: OpcionCie, textoActual: string): string {
  return textoActual.trim() ? textoActual : opcion.descripcion;
}

/** Clave estable de una opción (un código puede venir del servicio y del catálogo global). */
export function claveOpcion(o: OpcionCie): string {
  return `${o.delServicio ? (o.procedimientoId ?? "s") : "g"}:${o.codigo}`;
}
