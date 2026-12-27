/**
 * El pendiente «Laboratorio» con su lista de estudios (t1; Ángel, 11 dic:
 * docs/especificacion/origen/labs-por-pendiente-y-listo.md; base: 0962).
 *
 * Al elegir el tipo «Laboratorio» se marcan varios estudios a la vez (primero Hb, TP, plaquetas,
 * glucosa, creatinina, TSH; después INR, TTPa, PCR, procalcitonina) y, si hace falta, se escribe a
 * mano el estudio raro. Varios marcados = UN pendiente («Labs: Hb, glucosa»). Se puede capturar por
 * partes: lo capturado lo anota la base en `datos.capturados` y `datos.raro_capturados`.
 *
 * Desde el pedido 98 (Ángel, 26 dic: «Sí, propuesta 3») todo lo que pide un «Laboratorio» entra a
 * laboratorios por la misma captura, también lo que pidió quien valora y lo escrito a mano: la base
 * saca del texto lo que se reconoce con seguridad (`estudios`) y deja lo demás en `raro`
 * (`del_texto`). Lo dudoso («Hb pre», «PCR de tuberculosis») lo contesta la persona en la hoja.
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
  "biometria hematica completa": "hb",
  "citometria hematica": "hb",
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
  "glucemia central": "glucosa",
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
  "en",
  "ayunas",
  "ayuno",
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
  /** Lo pedido sin renglón propio que falta, parte por parte (pedido 98). */
  rarosFaltan: string[];
  /** Lo capturado sin renglón propio: «proBNP 1450 pg/mL». */
  rarosCapturados: string[];
  /** Salió del texto y no de los botones: se puede cerrar con pura foto (pedido 98). */
  delTexto: boolean;
}

const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

/** Las partes de lo escrito: «proBNP, ferritina» (espejo de app.lab_piezas). */
export function piezasDelPedido(texto: string | null | undefined): string[] {
  const vistas = new Set<string>();
  return (texto ?? "")
    .replace(/^\s*(labs?|laboratorios?)\s*:/i, "")
    .split(/,(?!\d)|;|·|\n/)
    .map((t) => t.trim().replace(/\s+/g, " "))
    .filter((t) => t && !vistas.has(t.toLowerCase()) && vistas.add(t.toLowerCase()));
}

/** Lo que pide un «Laboratorio»; null si no lo dice (los cerrados antes del pedido 98, de solo texto). */
export function estudiosDePendiente(p: {
  tipo: string;
  datos?: unknown;
}): EstudiosDelPendiente | null {
  if (p.tipo !== "lab_especial") return null;
  const d = objeto(p.datos);
  const estudios = Array.isArray(d.estudios) ? estudiosOrdenados(d.estudios) : [];
  const raro = typeof d.raro === "string" && d.raro.trim() ? d.raro.trim() : null;
  if (!estudios.length && !raro) return null;
  const cap = objeto(d.capturados);
  const capturados: Partial<Record<FijoBateria, number>> = {};
  for (const k of estudios) {
    const v = objeto(cap[k]).valor;
    if (typeof v === "number") capturados[k] = v;
    else if (k in cap) capturados[k] = Number(v);
  }
  const deRaros = objeto(d.raro_capturados);
  const piezas = piezasDelPedido(raro);
  return {
    estudios,
    raro,
    capturados,
    faltan: estudios.filter((k) => !(k in capturados)),
    rarosFaltan: piezas.filter((t) => !(t in deRaros)),
    rarosCapturados: piezas.flatMap((t) =>
      (Array.isArray(deRaros[t]) ? (deRaros[t] as unknown[]) : []).map((x) => {
        const v = objeto(x);
        return [v.nombre, v.valor, v.unidad].filter(Boolean).join(" ");
      }),
    ),
    delTexto: d.del_texto === true,
  };
}

/** ¿Todavía le falta algún resultado? */
export const leFaltaResultado = (e: EstudiosDelPendiente) =>
  e.faltan.length + e.rarosFaltan.length > 0;

/** «falta glucosa» / «falta ferritina» / null si ya no le falta nada. */
export function faltaDelLaboratorio(e: EstudiosDelPendiente): string | null {
  const f = [...e.faltan.map((k) => ETIQUETA_ESTUDIO[k]), ...e.rarosFaltan];
  return f.length ? `falta ${f.join(", ")}` : null;
}

/** «Hb 8 · glucosa 150 · proBNP 1450 pg/mL»: lo ya capturado. */
export function capturadoDelLaboratorio(e: EstudiosDelPendiente): string | null {
  const t = [
    ...e.estudios
      .filter((k) => k in e.capturados)
      .map((k) => `${ETIQUETA_ESTUDIO[k]} ${e.capturados[k]}`),
    ...e.rarosCapturados,
  ];
  return t.length ? t.join(" · ") : null;
}

/** Con pura foto no se cierra lo marcado con botón (Ángel, 11 dic); lo demás, sí (pedido 98). */
export const cierraConFoto = (e: EstudiosDelPendiente) => e.delTexto || !e.faltan.length;

// ── Cómo se captura lo que no tiene renglón propio (pedido 98) ─────────────────────
/** Un renglón ya puesto con su nombre; la unidad, solo si no hay duda de cuál es. */
export interface RenglonPedido {
  nombre: string;
  unidad: string;
}

export type PiezaPedida =
  /** Se captura con estos renglones. `todos`: se pidieron por su nombre, ninguno se salta. */
  | { pieza: string; clase: "renglones"; renglones: RenglonPedido[]; todos: boolean }
  /** Se parece a un estudio con renglón: se pregunta cuál es. */
  | { pieza: string; clase: "duda"; claves: FijoBateria[] }
  /** No dice qué estudio («laboratorios de control»): lo que traiga el reporte. */
  | { pieza: string; clase: "abierta" };

/** Una sola unidad en uso: se pone sola. Con dos (troponina), se ofrecen. */
const UNIDADES: Readonly<Record<string, readonly string[]>> = {
  probnp: ["pg/mL"],
  "pro bnp": ["pg/mL"],
  "nt probnp": ["pg/mL"],
  "nt pro bnp": ["pg/mL"],
  hba1c: ["%"],
  "hb a1c": ["%"],
  "hemoglobina glucosilada": ["%"],
  "hemoglobina glicosilada": ["%"],
  "hemoglobina glicada": ["%"],
  "hb glucosilada": ["%"],
  "hb glicosilada": ["%"],
  sodio: ["mEq/L"],
  potasio: ["mEq/L"],
  cloro: ["mEq/L"],
  troponina: ["ng/mL", "ng/L"],
  "troponina i": ["ng/mL", "ng/L"],
  "troponina t": ["ng/mL", "ng/L"],
  "ck mb": ["U/L", "ng/mL"],
  ferritina: ["ng/mL"],
  "dimero d": ["ng/mL", "µg/mL"],
};
const PAQUETES: Readonly<Record<string, readonly string[]>> = {
  electrolitos: ["Sodio", "Potasio", "Cloro"],
  "electrolitos sericos": ["Sodio", "Potasio", "Cloro"],
  "enzimas cardiacas": ["Troponina", "CK-MB"],
};
const ABIERTAS = /^(perfil|paquete|panel|rutina|completos?|preoperatorios?|prequirurgicos?)\b/;

/** Las unidades en que suele venir un estudio (la primera se pone sola si es la única). */
export const unidadesDe = (nombre: string): readonly string[] => {
  const n = sinRelleno(nombre);
  return UNIDADES[n] ?? UNIDADES[n.replace(/ seric[oa]$/, "")] ?? [];
};
const conSuUnidad = (nombre: string): RenglonPedido => {
  const u = unidadesDe(nombre);
  return { nombre, unidad: u.length === 1 ? u[0] : "" };
};

const sinRelleno = (t: string) =>
  nombreNormal(t)
    .split(" ")
    .filter((w) => w && !RELLENO.has(w))
    .join(" ");

/**
 * El estudio con renglón que se llama así, sin adivinar (espejo de app.estudio_de_nombre): «Glucosa
 * central» → glucosa. «Proteína C» también es de coagulación: no cuenta.
 */
export function estudioSeguro(nombre: string | null | undefined): FijoBateria | null {
  const n = nombreNormal(nombre);
  if (n === "proteina c" || n === "dxtx" || n === "glu") return null;
  return claveDeTexto(n);
}

/** «Solicitar proBNP urgente» → «proBNP»: el nombre con que queda en laboratorios. */
export function nombreDelEstudio(t: string): string {
  const w = t.trim().split(/\s+/);
  const sobra = (x: string | undefined) => x !== undefined && RELLENO.has(nombreNormal(x));
  while (sobra(w[0])) w.shift();
  while (sobra(w.at(-1))) w.pop();
  return w.join(" ").slice(0, 60).trim();
}

/** Cómo se captura una parte de lo pedido que no tiene renglón propio. */
export function leerPieza(pieza: string): PiezaPedida {
  const n = sinRelleno(pieza);
  const paquete = PAQUETES[n];
  if (paquete)
    return { pieza, clase: "renglones", renglones: paquete.map(conSuUnidad), todos: false };
  if (!n || ABIERTAS.test(n)) return { pieza, clase: "abierta" };
  if (unidadesDe(pieza).length)
    return {
      pieza,
      clase: "renglones",
      renglones: [conSuUnidad(nombreDelEstudio(pieza))],
      todos: false,
    };
  const claves = estudiosEnTexto(pieza);
  if (claves.length) return { pieza, clase: "duda", claves };
  const partes = pieza
    .split(/\s+[ye]\s+/i)
    .map((t) => t.trim())
    .filter(Boolean);
  const nombres = partes.length > 1 ? partes : [pieza];
  return {
    pieza,
    clase: "renglones",
    renglones: nombres.map((t) => conSuUnidad(nombreDelEstudio(t))),
    todos: partes.length > 1,
  };
}

/** Lo que suele venir en la misma hoja y conviene ofrecer (la biometría trae las plaquetas). */
export function opcionalesDelPedido(descripcion: string | null | undefined): FijoBateria[] {
  return /biometr|citometr|\bbh\b/i.test(descripcion ?? "") ? ["plaquetas"] : [];
}
