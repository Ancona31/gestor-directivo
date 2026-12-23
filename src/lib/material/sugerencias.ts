/**
 * Sugerencias de llenado del complemento de medidas (docs/especificacion/material-de-osteosintesis.md
 * §7; Ángel: «en el campo deben venir unas pequeñas sugerencias de llenado, para que el médico sepa
 * qué se puede poner en ese campo»). Salen del TIPO de la clave en el catálogo nacional («placa»,
 * «clavo intramedular», «prótesis de cadera»…) y, para afinar, de su nombre corto. Son solo
 * ejemplos que se tocan para llenar: el campo empieza vacío y lo escribe quien pide; el sistema
 * nunca impone medidas ni cantidades. Sin base de datos ni inteligencia artificial.
 */

const LADO = ["izquierda", "derecha"];
const LADO_M = ["izquierdo", "derecho"];

/** Sin acentos ni mayúsculas. */
const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Las sugerencias para una pieza, de la más común a la menos (sin repetir). */
export function sugerenciasDeLlenado(
  tipoClave: string | null | undefined,
  nombreCorto = "",
): string[] {
  const tipo = plano(tipoClave ?? "");
  const nombre = plano(nombreCorto);
  const lista = ((): string[] => {
    if (tipo === "placa" || (!tipo && /^placa/.test(nombre))) {
      if (/\b(dhs|dcs)\b/.test(nombre))
        return ["4 orificios", "4 y 6 orificios", "6 y 8 orificios"];
      if (/tercio|semitubular|reconstruccion|recta|dcp|lcp|compresion/.test(nombre))
        return ["4 orificios", "5, 6 y 7 orificios", "6, 7 y 8 orificios"];
      return ["4 orificios", "5, 6 y 7 orificios", ...LADO];
    }
    if (tipo === "clavo intramedular" || (!tipo && /^clavo/.test(nombre)))
      return ["diámetro 9, 10 y 11", "largo 340", "largo 360 a 400", ...LADO_M];
    if (tipo === "tornillo") {
      if (/deslizante|compresion|dhs|dcs/.test(nombre))
        return ["largo 80 a 100 mm", "todas las medidas"];
      return ["todas las medidas", "largo 20 a 40 mm", "largo 40 a 60 mm"];
    }
    if (tipo === "clavillo o alambre")
      return ["1.6 mm", "2.0 mm", "1.6 y 2.0 mm", "todas las medidas"];
    if (
      tipo.startsWith("protesis") ||
      /^protesis|^componente|^vastago|^copa|^cabeza/.test(nombre)
    ) {
      if (/cabeza/.test(nombre)) return ["diámetro 28 mm", "diámetro 32 mm", "talla…"];
      if (/vastago|femoral|tibial|humeral/.test(nombre))
        return ["talla…", "tallas 2, 3 y 4", ...LADO];
      return ["talla…", "tallas 2, 3 y 4", ...LADO];
    }
    if (tipo === "columna") return ["2 niveles", "diámetro 5.5 y 6.5", "largo 40 a 50 mm"];
    if (tipo === "fijador externo") return ["todas las medidas", "largo 150 a 200 mm"];
    if (tipo === "cemento o sustituto oseo") return ["1 sobre", "2 sobres", "5 cc", "10 cc"];
    if (tipo === "artroscopia") return ["todas las medidas", "diámetro 4.5 mm", "diámetro 5.5 mm"];
    return ["todas las medidas"];
  })();
  return [...new Set(lista)];
}

/**
 * Tocar una sugerencia: si el campo está vacío, la pone; si ya la tiene, la quita; si tiene otra
 * cosa, la agrega con coma («5, 6 y 7 orificios, izquierda»). Hasta `maximo` letras.
 */
export function tocarSugerencia(texto: string, sugerencia: string, maximo = 120): string {
  const partes = texto
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  // Una sugerencia puede traer comas («5, 6 y 7 orificios»): se busca en el texto entero.
  const actual = texto.trim();
  if (plano(actual) === plano(sugerencia)) return "";
  const i = plano(actual).indexOf(plano(sugerencia));
  if (i >= 0) {
    const sin = (actual.slice(0, i) + actual.slice(i + sugerencia.length))
      .replace(/\s*,\s*,\s*/g, ", ")
      .replace(/^\s*,\s*|\s*,\s*$/g, "")
      .trim();
    return sin;
  }
  const nuevo = partes.length ? `${actual}, ${sugerencia}` : sugerencia;
  return nuevo.slice(0, maximo);
}

/** ¿El texto ya trae esa sugerencia? (para marcarla como puesta). */
export function tieneSugerencia(texto: string, sugerencia: string): boolean {
  return texto.trim() !== "" && plano(texto).includes(plano(sugerencia));
}
