/**
 * El pendiente «Laboratorio» con su lista de estudios (t1; Ángel, 11 dic:
 * docs/especificacion/origen/labs-por-pendiente-y-listo.md; base: 0962).
 *
 * Al elegir el tipo «Laboratorio» se marcan varios estudios a la vez (primero Hb, TP, plaquetas,
 * glucosa, creatinina, TSH; después INR, TTPa, PCR, procalcitonina) y, si hace falta, se escribe a
 * mano el estudio raro. Varios marcados = UN pendiente («Labs: Hb, glucosa»). Al recabarlo, los
 * marcados piden su número y entran a laboratorios por la captura de siempre; el raro, como antes,
 * con su texto o foto. Se puede capturar por partes: lo capturado lo anota la base en
 * `datos.capturados`.
 *
 * Si en el campo del raro se escribe algo que ya tiene botón («hemoglobina», «hb», «glucosa»), se
 * sugiere el botón (el reconocimiento de los «otros» del histórico, claveDeNombre, más los cinco de
 * siempre). Puro.
 */
import { claveDeNombre, nombreNormal } from "../historico-labs";
import type { FijoBateria } from "./bateria";

/** Los estudios con botón, en el orden que dio Ángel (espejo de app.estudios_de_pendiente). */
export const ESTUDIOS_DEL_PENDIENTE: readonly FijoBateria[] = [
  "hb",
  "tp",
  "plaquetas",
  "glucosa",
  "creatinina",
  "tsh",
  "inr",
  "ttpa",
  "pcr",
  "procalcitonina",
];

/** Los primeros (a la vista); los demás, debajo. */
export const ESTUDIOS_PRIMEROS: readonly FijoBateria[] = ESTUDIOS_DEL_PENDIENTE.slice(0, 6);

/** Como se dicen en el botón y en el título (espejo de app.estudio_etiqueta). */
export const ETIQUETA_ESTUDIO: Readonly<Record<FijoBateria, string>> = {
  hb: "Hb",
  tp: "TP",
  plaquetas: "plaquetas",
  glucosa: "glucosa",
  creatinina: "creatinina",
  tsh: "TSH",
  inr: "INR",
  ttpa: "TTPa",
  pcr: "PCR",
  procalcitonina: "procalcitonina",
};

/** El botón con mayúscula inicial («Plaquetas»). */
export const botonEstudio = (k: FijoBateria) => {
  const t = ETIQUETA_ESTUDIO[k];
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function esEstudio(x: unknown): x is FijoBateria {
  return typeof x === "string" && (ESTUDIOS_DEL_PENDIENTE as readonly string[]).includes(x);
}

/** Los marcados sin repetir y en el orden de los botones. */
export function estudiosOrdenados(marcados: readonly unknown[]): FijoBateria[] {
  return ESTUDIOS_DEL_PENDIENTE.filter((k) => marcados.includes(k));
}

/** «Labs: Hb, glucosa» (· el raro). */
export function tituloLabs(estudios: readonly FijoBateria[], raro?: string | null): string {
  const r = raro?.trim().replace(/\s+/g, " ");
  const nombres = estudiosOrdenados(estudios).map((k) => ETIQUETA_ESTUDIO[k]);
  if (!nombres.length) return r ?? "";
  return `Labs: ${nombres.join(", ")}${r ? ` · ${r}` : ""}`;
}

// ── Reconocer lo escrito ──────────────────────────────────────────────────────
/** Los cinco de siempre con sus nombres (los nuevos ya los reconoce claveDeNombre). */
const NOMBRES_CLASICOS: Readonly<Record<string, FijoBateria>> = {
  hb: "hb",
  hemoglobina: "hb",
  hgb: "hb",
  "hemoglobina serica": "hb",
  bh: "hb",
  biometria: "hb",
  "biometria hematica": "hb",
  tp: "tp",
  "tiempo de protrombina": "tp",
  protrombina: "tp",
  plaquetas: "plaquetas",
  plt: "plaquetas",
  glucosa: "glucosa",
  glu: "glucosa",
  glicemia: "glucosa",
  glucemia: "glucosa",
  "glucosa serica": "glucosa",
  "glucosa central": "glucosa",
  dxtx: "glucosa",
  tsh: "tsh",
  "hormona estimulante de tiroides": "tsh",
  "perfil tiroideo": "tsh",
};

/** Palabras que acompañan al estudio sin cambiarlo («nueva hemoglobina», «tomar glucosa»). */
const RELLENO = new Set([
  "nueva",
  "nuevo",
  "otra",
  "otro",
  "control",
  "de",
  "del",
  "la",
  "el",
  "y",
  "e",
  "tomar",
  "toma",
  "pedir",
  "solicitar",
  "repetir",
  "hoy",
  "manana",
  "urgente",
  "labs",
  "laboratorio",
  "laboratorios",
]);

function claveDeTexto(t: string): FijoBateria | null {
  return NOMBRES_CLASICOS[t] ?? claveDeNombre(t);
}

/**
 * Los estudios con botón que se reconocen en lo escrito, en el orden de los botones. «nueva
 * hemoglobina» → Hb; «hb y glucosa» → Hb, glucosa; «ferritina» → ninguno. Reconoce el texto entero,
 * cada parte separada por comas o «y», y cada palabra.
 */
export function estudiosEnTexto(texto: string): FijoBateria[] {
  const n = nombreNormal(texto);
  if (!n) return [];
  const hallados = new Set<FijoBateria>();
  const entero = claveDeTexto(n);
  if (entero) hallados.add(entero);
  for (const parte of texto.split(/,|;|\/|\by\b|\be\b|\+/i)) {
    const palabras = nombreNormal(parte)
      .split(" ")
      .filter((w) => w && !RELLENO.has(w));
    const sinRelleno = palabras.join(" ");
    const k = sinRelleno ? claveDeTexto(sinRelleno) : null;
    if (k) hallados.add(k);
    for (const w of palabras) {
      const kw = claveDeTexto(w);
      if (kw) hallados.add(kw);
    }
  }
  return estudiosOrdenados([...hallados]);
}

/**
 * ¿Lo escrito es SOLO estudios con botón? Entonces marcar la sugerencia deja el campo vacío (no
 * queda un «raro» que en realidad era la Hb).
 */
export function textoSoloEstudios(texto: string): boolean {
  const resto = texto
    .split(/,|;|\/|\by\b|\be\b|\+/i)
    .map((p) =>
      nombreNormal(p)
        .split(" ")
        .filter((w) => w && !RELLENO.has(w))
        .join(" "),
    )
    .filter(Boolean);
  return (
    resto.length > 0 &&
    resto.every(
      (p) => claveDeTexto(p) !== null || p.split(" ").every((w) => claveDeTexto(w) !== null),
    )
  );
}

/** Lo reconocido que todavía no está marcado: lo que se sugiere marcar. */
export function sugerirEstudios(texto: string, marcados: readonly FijoBateria[]): FijoBateria[] {
  return estudiosEnTexto(texto).filter((k) => !marcados.includes(k));
}

// ── Lo que dice el pendiente ──────────────────────────────────────────────────
export interface EstudiosDelPendiente {
  estudios: FijoBateria[];
  raro: string | null;
  /** Los marcados ya capturados, con su valor. */
  capturados: Partial<Record<FijoBateria, number>>;
  /** Los marcados que faltan, en orden. */
  faltan: FijoBateria[];
}

const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

/** Los estudios de un pendiente «Laboratorio» con lista; null si es de los de solo texto. */
export function estudiosDePendiente(p: {
  tipo: string;
  datos?: unknown;
}): EstudiosDelPendiente | null {
  if (p.tipo !== "lab_especial") return null;
  const d = objeto(p.datos);
  if (!Array.isArray(d.estudios)) return null;
  const estudios = estudiosOrdenados(d.estudios);
  if (!estudios.length) return null;
  const cap = objeto(d.capturados);
  const capturados: Partial<Record<FijoBateria, number>> = {};
  for (const k of estudios) {
    const v = objeto(cap[k]).valor;
    if (typeof v === "number") capturados[k] = v;
    else if (k in cap) capturados[k] = Number(v);
  }
  const raro = typeof d.raro === "string" && d.raro.trim() ? d.raro.trim() : null;
  return { estudios, raro, capturados, faltan: estudios.filter((k) => !(k in capturados)) };
}

/** «falta glucosa» / «falta ferritina» / null si ya no le falta nada. */
export function faltaDelLaboratorio(e: EstudiosDelPendiente): string | null {
  const f = [...e.faltan.map((k) => ETIQUETA_ESTUDIO[k]), ...(e.raro ? [e.raro] : [])];
  return f.length ? `falta ${f.join(", ")}` : null;
}

/** «Hb 8 · glucosa 150»: lo ya capturado. */
export function capturadoDelLaboratorio(e: EstudiosDelPendiente): string | null {
  const t = e.estudios
    .filter((k) => k in e.capturados)
    .map((k) => `${ETIQUETA_ESTUDIO[k]} ${e.capturados[k]}`);
  return t.length ? t.join(" · ") : null;
}

/** Cómo se recaba ahora: los números que faltan (captura) o, ya con todos, el raro (texto o foto). */
export function siguienteDelLaboratorio(e: EstudiosDelPendiente): "numeros" | "raro" {
  return e.faltan.length ? "numeros" : "raro";
}
