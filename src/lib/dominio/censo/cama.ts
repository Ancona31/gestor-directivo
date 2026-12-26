import { textoEsperaCama, type EsperaCama } from "./espera";

/**
 * Largo de la cama escrita a mano (decisión de Ángel, 4 dic): «Aislado de tercer piso» no cabe en
 * el recuadro de la cama y rompe los formatos. Toda captura de cama (ingreso, cambio de cama, otro
 * servicio, regreso, catálogo) admite hasta 8 caracteres; la base lo exige igual (0500). El lugar
 * «otro» de quien espera cama se lee donde iría la cama: hasta 12; el detalle de urgencias o
 * recuperación («Camilla 4», «Cubículo 2») va en el texto largo: hasta 20.
 */
export const LARGO_MAXIMO_CAMA = 8;
export const LARGO_MAXIMO_LUGAR_OTRO = 12;
export const LARGO_MAXIMO_DETALLE_ESPERA = 20;

/** Lo escrito como cama, recortado al máximo (lo que sobra no se teclea: `maxLength`). */
export function recortarCama(texto: string): string {
  return [...texto].slice(0, LARGO_MAXIMO_CAMA).join("");
}

/** «Cama: 5 de 8»: contador visible bajo el campo. */
export function contadorCama(texto: string, maximo = LARGO_MAXIMO_CAMA): string {
  return `${[...texto.trim()].length} de ${maximo}`;
}

/**
 * Qué tan ancha se ve una cama, en «letras promedio» (W y M cuentan más; dígitos, guion y espacio,
 * menos): decide el tamaño de letra de la insignia en pantalla sin medir el texto.
 */
export function anchoVisualCama(cama: string): number {
  let ancho = 0;
  for (const ch of cama) {
    if (/[WM]/.test(ch)) ancho += 1.35;
    else if (/[0-9]/.test(ch)) ancho += 0.85;
    else if (/[-\s.]/.test(ch)) ancho += 0.5;
    else if (/[IJ1l]/.test(ch)) ancho += 0.5;
    else ancho += 1;
  }
  return ancho;
}

/**
 * Escalón de letra de la insignia de la cama: «normal» hasta ~4 letras («305-B», «URG»), «media»
 * hasta ~6 («MI-214»), «chica» para lo demás («AISLADO3», «WWWWWWWW»). Cada insignia elige sus
 * tamaños; con «chica» aún cabe lo más ancho que se puede escribir (8 W).
 */
export function escalonCama(cama: string | null | undefined): "normal" | "media" | "chica" {
  const a = anchoVisualCama(cama ?? "");
  return a <= 4.6 ? "normal" : a <= 5.8 ? "media" : "chica";
}

/**
 * Cama para leer en voz alta: "Cama 305-B", "Espera cama · Urgencias", "MI-214 (otro servicio)",
 * "Sin cama (otro servicio)". `ajena`: la cama es de otro servicio (camaAjena de la fila);
 * `espera`: dónde espera cama (0410).
 */
export function textoCama(
  cama: string | null,
  ajena?: boolean,
  espera?: Pick<EsperaCama, "lugar" | "detalle"> | null,
  fuera?: boolean,
): string {
  if (ajena) return cama ? `${cama} (otro servicio)` : "Sin cama (otro servicio)";
  if (cama) return `Cama ${cama}`;
  if (espera) return textoEsperaCama(espera);
  return fuera ? "Fuera de la unidad, sin cama" : "Espera cama";
}

/**
 * Dos pacientes con la misma cama anotada (1359): uno sigue aquí y el otro está en otro servicio con una cama de aquí. La base
 * ya no deja que pase; lo de antes se ve así hasta que alguien cambie de cama a uno. Una cama prestada por otro servicio que
 * solo se llama igual no cuenta: la base no la trae en `porAclarar`. Devuelve, por estancia, los nombres con quien la comparte.
 */
export function camasCompartidas(
  pacientes: readonly {
    estancia_id: string;
    cama: string | null;
    paciente: { nombre: string };
    cama_ajena?: boolean | null;
  }[],
  porAclarar: readonly string[],
): Map<string, string> {
  const comparten = new Map<string, string>();
  if (!porAclarar.length) return comparten;
  const deAqui = pacientes.filter(
    (p) => p.cama && (!p.cama_ajena || porAclarar.includes(p.estancia_id)),
  );
  const igual = (a: string | null, b: string | null) =>
    a?.trim().toUpperCase() === b?.trim().toUpperCase();
  for (const p of deAqui) {
    const otros = deAqui.filter((x) => x.estancia_id !== p.estancia_id && igual(x.cama, p.cama));
    if (otros.length) comparten.set(p.estancia_id, otros.map((x) => x.paciente.nombre).join(" y "));
  }
  return comparten;
}
