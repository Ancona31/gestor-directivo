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
 * La cama como se compara, igual que app.clave_de_cama (1359): sin mayúsculas ni espacios («S 6» es la «S6»), salvo que el
 * catálogo tenga las dos («1 A» y «1A»). Solo para avisar antes: la base decide.
 */
export function claveDeCama(cama: string, catalogo: readonly string[] = []): string {
  const junta = (c: string) => c.replace(/[\s\u0085\u200b-\u200f\u2060]+/g, "").toUpperCase();
  const suelta = (c: string) =>
    c
      .replace(/[\s\u0085\u200b-\u200f\u2060]+/g, " ")
      .trim()
      .toUpperCase();
  const iguales = new Set(catalogo.filter((c) => junta(c) === junta(cama)).map(suelta));
  return iguales.size > 1 ? suelta(cama) : junta(cama);
}

/**
 * Dos pacientes con la misma cama anotada (1359): uno sigue aquí y el otro está en otro servicio con una cama de aquí. La base
 * ya no deja que pase; lo de antes se ve así hasta que alguien cambie de cama a uno. Quién con quién lo dice la base
 * (`porAclarar`): una cama prestada por otro servicio que solo se llama igual no viene. Devuelve, por estancia, los nombres con
 * quien la comparte.
 */
export function camasCompartidas(
  pacientes: readonly { estancia_id: string; paciente: { nombre: string } }[],
  porAclarar: Readonly<Record<string, readonly string[]>>,
): Map<string, string> {
  const con = new Map<string, Set<string>>();
  const anotar = (a: string, b: string) => con.set(a, (con.get(a) ?? new Set()).add(b));
  for (const [a, otros] of Object.entries(porAclarar))
    for (const b of otros) {
      anotar(a, b);
      anotar(b, a);
    }
  const comparten = new Map<string, string>();
  if (!con.size) return comparten;
  for (const p of pacientes) {
    const nombres = pacientes.filter((x) => con.get(p.estancia_id)?.has(x.estancia_id));
    if (nombres.length)
      comparten.set(p.estancia_id, nombres.map((x) => x.paciente.nombre).join(" y "));
  }
  return comparten;
}
