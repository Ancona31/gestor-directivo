/**
 * Diagnóstico del paciente en dos partes (decisión del 30-nov, docs/decisiones/2026-11-30-entrevista-3.md):
 *
 *   · Código CIE-10 del catálogo (obligatorio al ingresar y al corregir, 1137; los internados de
 *     antes sin código conservan su pendiente «Anotar código CIE-10»).
 *   · Complemento diagnóstico: texto libre, como lo maneja el servicio (obligatorio).
 *
 * Donde se MUESTRA el diagnóstico (censo, ficha, Hoy en el piso, entrega de guardia, resúmenes,
 * PDF) sale `CÓDIGO - Complemento` ("S52.0 - Fractura de olécranon derecho"). La descripción
 * oficial del CIE-10 solo sirve en el buscador para elegir el código; aquí únicamente es el
 * respaldo de los pacientes de antes que tienen código y aún no tienen complemento.
 *
 * Una sola función de formato para todo el sistema: `formatoDiagnostico`.
 */
import { ETIQUETA_LADO } from "./etiquetas";
import type { LadoDiagnostico, TipoPendiente } from "./tipos";

export interface PartesDiagnostico {
  cie10?: string | null;
  /** Complemento diagnóstico (en la base: estancias.diagnostico_texto). */
  complemento?: string | null;
  /** Igual que `complemento`, con el nombre de la fila del censo (diagnostico.texto). */
  texto?: string | null;
  /** Descripción oficial del CIE-10: solo respaldo cuando falta el complemento. */
  descripcion?: string | null;
  lado?: LadoDiagnostico | null;
}

/** Separador entre código y complemento: guion entre espacios. */
export const SEPARADOR_DIAGNOSTICO = " - ";

export const SIN_DIAGNOSTICO = "Sin diagnóstico";

const limpio = (t: string | null | undefined) => (t ?? "").trim().replace(/\s+/g, " ");

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Lado escrito en un texto libre ("Fractura de olécranon derecho"), igual que app.lado_de_texto:
 * bilateral, o derecho/izquierdo cuando solo aparece uno de los dos. null si no se entiende.
 */
export function ladoDeTexto(texto: string | null | undefined): LadoDiagnostico | null {
  const x = sinAcentos(limpio(texto).toLowerCase());
  if (!x) return null;
  if (/\bbilateral/.test(x)) return "bilateral";
  const der = /\b(derech[oa]s?|der\.?)(?![a-z])/.test(x);
  const izq = /\b(izquierd[oa]s?|izq\.?)(?![a-z])/.test(x);
  if (der && !izq) return "derecho";
  if (izq && !der) return "izquierdo";
  return null;
}

/**
 * El lado guardado se agrega al final solo si el texto no lo dice ya ("Fractura de olécranon" +
 * derecho → "Fractura de olécranon derecho"; "Fractura de olécranon derecho" queda igual).
 */
function conLado(texto: string, lado: LadoDiagnostico | null | undefined): string {
  if (!lado || lado === "no_aplica" || ladoDeTexto(texto) !== null) return texto;
  return `${texto} ${ETIQUETA_LADO[lado].toLowerCase()}`;
}

/**
 * `CÓDIGO - Complemento`. Sin código: solo el complemento. Sin complemento (pacientes de antes):
 * el código y su descripción oficial como respaldo. Sin nada: "Sin diagnóstico".
 */
export function formatoDiagnostico(d: PartesDiagnostico, sinNada = SIN_DIAGNOSTICO): string {
  const cie10 = limpio(d.cie10).toUpperCase();
  const complemento = limpio(d.complemento ?? d.texto);
  const texto = complemento || limpio(d.descripcion);
  if (!texto) return cie10 || sinNada;
  const conElLado = conLado(texto, d.lado);
  return cie10 ? `${cie10}${SEPARADOR_DIAGNOSTICO}${conElLado}` : conElLado;
}

/**
 * El procedimiento con su código, como el diagnóstico: `CÓDIGO - Complemento` ("81.54 - ATR
 * derecha"). El texto ya viene resuelto por la base (complemento o, sin él, el nombre oficial del
 * código: app.procedimiento_de_cirugia, 1137). Sin código: solo el texto; sin texto: el código; sin
 * nada: `sinNada`.
 */
export function formatoProcedimiento(
  p: { cie9?: string | null; texto?: string | null },
  sinNada = "",
): string {
  const cie9 = limpio(p.cie9);
  const texto = limpio(p.texto);
  if (!texto) return cie9 || sinNada;
  return cie9 ? `${cie9}${SEPARADOR_DIAGNOSTICO}${texto}` : texto;
}

/** ¿Falta escribir el complemento? (obligatorio; los de antes pueden no tenerlo). */
export function faltaComplemento(d: PartesDiagnostico): boolean {
  return limpio(d.complemento ?? d.texto) === "";
}

/** Largo máximo del complemento (check de estancias.diagnostico_texto: 500). */
export const COMPLEMENTO_MAX = 300;

/** El complemento es válido: tiene al menos 3 letras y no pasa del máximo. */
export function complementoValido(t: string | null | undefined): boolean {
  const x = limpio(t);
  return x.length >= 3 && x.length <= COMPLEMENTO_MAX;
}

/** Para comparar textos: sin mayúsculas, acentos ni espacios de sobra. */
const comparable = (t: string | null | undefined) => sinAcentos(limpio(t)).toLowerCase();

/** ¿El complemento es solo el nombre oficial del código elegido (sin contar mayúsculas ni acentos)? */
export function repiteDescripcionOficial(
  texto: string | null | undefined,
  descripcionOficial: string | null | undefined,
): boolean {
  const x = comparable(texto);
  return x !== "" && x === comparable(descripcionOficial);
}

/**
 * Complemento obligatorio de un código (p. ej. el procedimiento CIE-9): la misma regla que el
 * complemento diagnóstico (3 a 300 letras) y, además, no puede ser solo el nombre oficial del
 * código: es lo que escribe el médico, no la copia del catálogo.
 */
export function complementoDeCodigoValido(
  texto: string | null | undefined,
  descripcionOficial: string | null | undefined,
): boolean {
  return complementoValido(texto) && !repiteDescripcionOficial(texto, descripcionOficial);
}

/**
 * Pendientes que se resuelven corrigiendo el diagnóstico (no con un toque): la ficha abre
 * "Corregir diagnóstico" y la base los cierra al guardar (app.fn_corregir_diagnostico).
 */
export const PENDIENTES_DE_DIAGNOSTICO: readonly TipoPendiente[] = [
  "codigo_cie10",
  "complemento_diagnostico",
];
export const esPendienteDeDiagnostico = (t: TipoPendiente) => PENDIENTES_DE_DIAGNOSTICO.includes(t);
