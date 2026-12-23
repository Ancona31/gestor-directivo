/**
 * Buscador de códigos CIE-10 (diagnóstico) y CIE-9 (operación) de Quirófano: la lógica sin
 * pantalla. Se comporta como el buscador de diagnósticos de Piso (pedido de Ángel, 9-dic): se
 * escribe, salen al instante las opciones que traen todas las palabras (sin importar acentos ni
 * orden; eso lo hace la base) y se elige el código.
 *
 * Lo que se guarda (decidido por Ángel, 18-dic): dos datos por cada uno, diagnóstico y operación.
 *   - El CÓDIGO del catálogo: es lo que estandariza la estadística (qué se opera, quién opera).
 *     Su nombre oficial vive UNA vez en el catálogo y se obtiene por el código; no se copia.
 *   - El COMPLEMENTO: lo que escribe el médico para identificarlo («Estenosis L4-L5 Schizas C»).
 *     Opcional; empieza vacío y nada se escribe solo en él. Lo que se tecleó en la búsqueda se
 *     OFRECE con un toque («También escribiste: …»).
 * Lo que se muestra: código + complemento; sin complemento, código + nombre del catálogo.
 */

import { errorComplemento } from "../complemento";

import { consultaBuscable } from "@/lib/dominio/busqueda-cie";

/** Catálogo del que se elige el código. */
export type CatalogoCie = "cie10" | "cie9";

/** Una opción del buscador. */
export interface OpcionCie {
  /** Código canónico: «S72.0» (CIE-10) o «79.35» (CIE-9). */
  codigo: string;
  /**
   * Lo que dice el renglón de la lista: el nombre del catálogo o, en los procedimientos del
   * servicio, su nombre de siempre.
   */
  descripcion: string;
  /**
   * El nombre oficial del catálogo (cat_cie9 / cat_diagnosticos) cuando `descripcion` no lo es
   * (procedimientos del servicio). Es lo que se ve al elegir, para confirmar el código.
   */
  nombreCatalogo?: string;
  /** CIE-10: el diagnóstico lleva lado (cat_diagnosticos.admite_lado) y se pregunta. */
  admiteLado?: boolean;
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

/** El nombre oficial del catálogo de una opción (el que se ve junto al código elegido). */
export function nombreDelCatalogo(o: Pick<OpcionCie, "descripcion" | "nombreCatalogo">): string {
  return o.nombreCatalogo ?? o.descripcion;
}

/** Para comparar textos: minúsculas, sin acentos, solo letras y números con un espacio. */
export function textoComparable(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** ¿El texto parece un código CIE («S72.0», «S720», «79.35», «7935»)? Entonces no es complemento. */
export function pareceCodigoCie(texto: string): boolean {
  return /^\s*([a-z]\d{2}|\d{2})(\.?[0-9a-z]{0,2})?\s*$/i.test(texto);
}

/** Un código con su complemento (el campo del formulario). */
export interface CodigoYComplemento {
  codigo: OpcionCie | null;
  texto: string;
}

/**
 * Elegir (o cambiar) el código: el código y su nombre pasan a ser los de la opción, siempre. El
 * complemento es del médico y se queda como está (también al cambiar de código), con UNA
 * excepción: si es idéntico al nombre del catálogo del código anterior, era ese nombre y no un
 * complemento, y se vacía; así nunca queda un código con el nombre de otro.
 */
export function trasElegir(actual: CodigoYComplemento, opcion: OpcionCie): CodigoYComplemento {
  const anterior = actual.codigo;
  const era =
    anterior &&
    anterior.codigo !== opcion.codigo &&
    textoComparable(actual.texto) !== "" &&
    (textoComparable(actual.texto) === textoComparable(nombreDelCatalogo(anterior)) ||
      textoComparable(actual.texto) === textoComparable(anterior.descripcion));
  return { codigo: opcion, texto: era ? "" : actual.texto };
}

/**
 * Lo que se OFRECE para el complemento tras elegir: lo que se tecleó en la búsqueda («RAFI de
 * radio distal»), salvo que sea un código, que diga lo mismo que el nombre OFICIAL del código o
 * que ya esté en el complemento. Vacío = nada que ofrecer. Nunca se escribe solo: se añade con un
 * toque. El nombre común de la lista del servicio («Artroplastia total de rodilla») SÍ se ofrece:
 * es como lo dice el médico (1136: la lista solo ayuda a encontrar el código).
 */
export function escritoParaOfrecer(
  opcion: OpcionCie,
  escrito: string,
  complemento: string,
): string {
  const e = escrito.replace(/\s+/g, " ").trim();
  const ce = textoComparable(e);
  if (!ce || pareceCodigoCie(e)) return "";
  if (ce === textoComparable(nombreDelCatalogo(opcion))) return "";
  if (textoComparable(complemento).includes(ce)) return "";
  return e;
}

/** El complemento con lo ofrecido añadido al final (una vez y sin pasar del tope). */
export function complementoConOfrecido(actual: string, ofrecido: string, maximo: number): string {
  const a = actual.trim();
  if (!ofrecido || textoComparable(a).includes(textoComparable(ofrecido))) return actual;
  return (a ? `${a}; ${ofrecido}` : ofrecido).slice(0, maximo);
}

/**
 * Lo que se muestra de un código guardado: el complemento o, si no hay, el nombre del catálogo
 * (nunca un código solo). El código va aparte (se pinta en su propia letra).
 */
export function textoParaMostrar(
  complemento: string | null | undefined,
  catalogo: string | null | undefined,
): string {
  return (complemento ?? "").trim() || (catalogo ?? "").trim();
}

/** «79.35 · RAFI de radio distal» (o con el nombre del catálogo si no hay complemento). */
export function codigoConTexto(
  codigo: string | null | undefined,
  complemento: string | null | undefined,
  catalogo: string | null | undefined,
): string {
  const t = textoParaMostrar(complemento, catalogo);
  const c = (codigo ?? "").trim();
  return c && t ? `${c} · ${t}` : c || t;
}

/** Clave estable de una opción (un código puede venir del servicio y del catálogo global). */
export function claveOpcion(o: OpcionCie): string {
  return `${o.delServicio ? (o.procedimientoId ?? "s") : "g"}:${o.codigo}`;
}

/**
 * El complemento de un código elegido, con la regla común (src/lib/dominio/complemento.ts):
 * obligatorio y no igual al nombre oficial del código. Sin código, null (lo que falta es el código).
 */
export function errorComplementoDe(
  catalogo: CatalogoCie,
  valor: { codigo: OpcionCie | null; texto: string },
): string | null {
  if (!valor.codigo) return null;
  return errorComplemento(catalogo, valor.texto, [nombreDelCatalogo(valor.codigo)]);
}
