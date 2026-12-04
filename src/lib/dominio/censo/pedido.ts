/**
 * Lo que se pide al agregar un pendiente (u2, Ángel 4-dic; docs/especificacion/origen/pendientes-con-categoria.md):
 *
 *  - Uno rápido de la lista, por su tipo (un toque), salvo dos que preguntan algo más:
 *    · «Valoración o interconsulta»: «¿A qué servicio?» y «¿Dentro o fuera de la unidad?» (dentro →
 *      4-30-200; fuera → 4-30-8). Se llama con el servicio: «Interconsulta a Medicina Interna».
 *    · «Donadores»: «¿Cuántos paquetes?» y, si no está en el expediente, el tipo de sangre. Su hoja
 *      es la «Solicitud de donación» (la de hemoderivados con su leyenda).
 *  - Uno escrito a mano con su CATEGORÍA: Laboratorio · Estudio de imagen · Interconsulta o
 *    valoración · Envío a otra unidad · Pendiente simple. Con categoría de formato conserva el texto
 *    como nombre y nace en sus dos tiempos (imprimir la solicitud con el texto ya escrito → recabar),
 *    igual que los rápidos de esa categoría; el simple es de un solo paso (al cerrarlo, una nota
 *    opcional).
 *
 * Cada pedido se guarda con un tipo que ya existe (mismo ciclo, mismo formato, misma clase en el modo
 * pendientes) y lo propio en `pendientes.datos`:
 *   · servicio, ambito ('dentro'|'fuera') y formato ('servicios'|'referencia'): la interconsulta;
 *   · escrito (true): el texto es el nombre del pendiente;
 *   · paquetes (1–10) y tipo_sangre: los donadores.
 * La base vuelve a validar cada llave (0565, app.pendiente_datos_pedido). Puro.
 */
import type { Json } from "@/tipos/bd";
import type { TipoPendiente } from "./tipos";

// ── Categorías del pendiente escrito ──────────────────────────────────────────
export type CategoriaEscrita =
  "simple" | "laboratorio" | "imagen" | "interconsulta" | "otra_unidad";

export const CATEGORIAS_ESCRITAS: readonly {
  valor: CategoriaEscrita;
  titulo: string;
  tipo: TipoPendiente;
  /** Lo que pasa con esa categoría, en una línea (bajo los chips). */
  ayuda: string;
}[] = [
  {
    valor: "simple",
    titulo: "Pendiente simple",
    tipo: "otro",
    ayuda: "Un solo paso. Al cerrarlo puedes dejar una nota corta.",
  },
  {
    valor: "laboratorio",
    titulo: "Laboratorio",
    tipo: "lab_especial",
    ayuda: "Imprime la solicitud de laboratorio con este texto; después se recaba el resultado.",
  },
  {
    valor: "imagen",
    titulo: "Estudio de imagen",
    tipo: "rx_control",
    ayuda: "Imprime la solicitud de rayos X con este texto; después se recaba el estudio.",
  },
  {
    valor: "interconsulta",
    titulo: "Interconsulta o valoración",
    tipo: "interconsulta",
    ayuda: "Imprime la 4-30-200 (dentro) o la 4-30-8 (fuera); después se revisa si ya contestó.",
  },
  {
    valor: "otra_unidad",
    titulo: "Envío a otra unidad",
    tipo: "otra_unidad",
    ayuda: "Imprime la 4-30-8 con este texto; después se espera la respuesta de la unidad.",
  },
];

/** La que va elegida al abrir: la de hoy (escribir y «Agregar», sin un toque más). */
export const CATEGORIA_INICIAL: CategoriaEscrita = "simple";

export function esCategoria(x: unknown): x is CategoriaEscrita {
  return CATEGORIAS_ESCRITAS.some((c) => c.valor === x);
}

export function tipoDeCategoria(c: CategoriaEscrita): TipoPendiente {
  return CATEGORIAS_ESCRITAS.find((x) => x.valor === c)!.tipo;
}

// ── Interconsulta ─────────────────────────────────────────────────────────────
export type AmbitoInterconsulta = "dentro" | "fuera";
export const AMBITOS: readonly { valor: AmbitoInterconsulta; titulo: string; formato: string }[] = [
  { valor: "dentro", titulo: "Dentro de la unidad", formato: "4-30-200" },
  { valor: "fuera", titulo: "Fuera de la unidad", formato: "4-30-8" },
];
/** «La interconsulta debe preguntar así: dentro de la unidad → 4-30-200» (Ángel): dentro por omisión. */
export const AMBITO_INICIAL: AmbitoInterconsulta = "dentro";

export interface Interconsulta {
  servicio: string;
  ambito: AmbitoInterconsulta;
}

/** Formato imprimible de cada ámbito (nombres de `src/lib/dominio/formatos`). */
export function formatoDeAmbito(a: AmbitoInterconsulta): "servicios" | "referencia" {
  return a === "fuera" ? "referencia" : "servicios";
}

export const MAX_SERVICIO = 120;
/**
 * Servicios si el catálogo de interconsultas del servicio no trae ninguno o no se pudo leer: los
 * mismos que siembra el alta de un servicio (0007, cat_servicios_interconsulta).
 */
export const SERVICIOS_DE_FABRICA: readonly string[] = [
  "Anestesiología",
  "Angiología y cirugía vascular",
  "Cardiología",
  "Cirugía general",
  "Geriatría",
  "Infectología",
  "Medicina física y rehabilitación",
  "Medicina interna",
  "Nefrología",
  "Neurocirugía",
];

// ── Donadores ─────────────────────────────────────────────────────────────────
export const TIPOS_SANGRE = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"] as const;
export type TipoSangreDonacion = (typeof TIPOS_SANGRE)[number];
/** «Hay cirugías que piden 3 o 4» (Ángel): un toque; «Otro» lleva a 5–10. */
export const PAQUETES_RAPIDOS = [1, 2, 3, 4] as const;
export const MAX_PAQUETES = 10;

export interface Donacion {
  paquetes: number;
  /** Solo si no está en el expediente (el del paciente manda cuando existe). */
  tipoSangre?: TipoSangreDonacion | null;
}

export function esTipoSangre(x: unknown): x is TipoSangreDonacion {
  return typeof x === "string" && (TIPOS_SANGRE as readonly string[]).includes(x);
}

/** «Se requieren 2 paquetes globulares · gestionar donación de sangre» (Ángel, 4-dic). */
export function leyendaDonacion(paquetes: number, tipoSangre?: string | null): string {
  const n = Math.max(1, Math.round(paquetes));
  const base = `Se requieren ${n} ${n === 1 ? "paquete globular" : "paquetes globulares"} · gestionar donación de sangre`;
  return tipoSangre ? `${base} · tipo ${tipoSangre}` : base;
}

// ── El pedido ─────────────────────────────────────────────────────────────────
export type PedidoPendiente =
  /** Uno rápido sin preguntas. */
  | { tipo: TipoPendiente }
  /** «Valoración o interconsulta» rápido, con su servicio y su ámbito. */
  | { tipo: "interconsulta"; interconsulta: Interconsulta }
  /** «Donadores» con sus paquetes. */
  | { tipo: "donadores"; donacion: Donacion }
  /** Escrito a mano, con su categoría (sin categoría = pendiente simple). */
  | { texto: string; categoria?: CategoriaEscrita; interconsulta?: Interconsulta };

/** Lo que se manda a la base: tipo, descripción y datos, más su nombre para el aviso. */
export interface PedidoArmado {
  tipo: TipoPendiente;
  descripcion?: string;
  datos?: Record<string, Json>;
  /** Cómo se va a llamar («Interconsulta a Medicina Interna», el texto escrito…). */
  nombre: string;
}

const limpio = (x: unknown, max: number): string | null => {
  if (typeof x !== "string") return null;
  const t = x.trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
};

function interconsultaValida(x: unknown): Interconsulta | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const servicio = limpio(o.servicio, MAX_SERVICIO);
  const ambito = o.ambito === "fuera" ? "fuera" : o.ambito === "dentro" ? "dentro" : null;
  return servicio && ambito ? { servicio, ambito } : null;
}

function datosInterconsulta(i: Interconsulta): Record<string, Json> {
  return { servicio: i.servicio, ambito: i.ambito, formato: formatoDeAmbito(i.ambito) };
}

/** «Interconsulta a Medicina Interna» (· fuera de la unidad). */
export function nombreInterconsulta(servicio: string, ambito?: string | null): string {
  return `Interconsulta a ${servicio}${ambito === "fuera" ? " · fuera de la unidad" : ""}`;
}

/**
 * Del pedido de la pantalla a lo que se guarda. Lo mal formado da un error que se puede decir.
 * Nunca lleva servicio ni unidad de la sesión: eso sale de la sesión en la base.
 */
export function armarPedido(
  crudo: unknown,
  etiqueta: (t: TipoPendiente) => string,
): { ok: true; valor: PedidoArmado } | { ok: false; error: string } {
  if (!crudo || typeof crudo !== "object")
    return { ok: false, error: "No se entendió el pendiente." };
  const o = crudo as Record<string, unknown>;
  if ("texto" in o) {
    const texto = limpio(o.texto, 300);
    if (!texto) return { ok: false, error: "Escribe el pendiente." };
    const categoria = o.categoria === undefined ? CATEGORIA_INICIAL : o.categoria;
    if (!esCategoria(categoria)) return { ok: false, error: "Elige qué es el pendiente." };
    const tipo = tipoDeCategoria(categoria);
    if (categoria === "simple")
      return { ok: true, valor: { tipo, descripcion: texto, nombre: texto } };
    const datos: Record<string, Json> = { escrito: true };
    if (categoria === "interconsulta") {
      const i = interconsultaValida(o.interconsulta);
      if (!i) return { ok: false, error: "Elige a qué servicio." };
      Object.assign(datos, datosInterconsulta(i));
    }
    return { ok: true, valor: { tipo, descripcion: texto, datos, nombre: texto } };
  }
  const tipo = o.tipo as TipoPendiente;
  if (typeof tipo !== "string" || !tipo)
    return { ok: false, error: "No se entendió el pendiente." };
  if (tipo === "interconsulta") {
    const i = interconsultaValida(o.interconsulta);
    if (!i) return { ok: false, error: "Elige a qué servicio." };
    return {
      ok: true,
      valor: {
        tipo,
        // El servicio es su texto, como las interconsultas que pide un valorador (0468).
        descripcion: i.servicio,
        datos: datosInterconsulta(i),
        nombre: nombreInterconsulta(i.servicio, i.ambito),
      },
    };
  }
  if (tipo === "donadores" && o.donacion !== undefined) {
    const d = o.donacion as Record<string, unknown> | null;
    const n = typeof d?.paquetes === "number" ? d.paquetes : NaN;
    if (!Number.isInteger(n) || n < 1 || n > MAX_PAQUETES)
      return { ok: false, error: `Elige cuántos paquetes (1 a ${MAX_PAQUETES}).` };
    const datos: Record<string, Json> = { paquetes: n };
    if (d?.tipoSangre !== undefined && d.tipoSangre !== null) {
      if (!esTipoSangre(d.tipoSangre)) return { ok: false, error: "Tipo de sangre no válido." };
      datos.tipo_sangre = d.tipoSangre;
    }
    return {
      ok: true,
      valor: { tipo, datos, nombre: nombreDonadores(n, datos.tipo_sangre as string | undefined) },
    };
  }
  return { ok: true, valor: { tipo, nombre: etiqueta(tipo) } };
}

/** «Donadores de sangre · 2 paquetes globulares» (· O+). */
export function nombreDonadores(paquetes: number, tipoSangre?: string | null): string {
  return `Donadores de sangre · ${paquetes} ${paquetes === 1 ? "paquete globular" : "paquetes globulares"}${tipoSangre ? ` · ${tipoSangre}` : ""}`;
}

// ── Lectura de los datos de un pendiente ──────────────────────────────────────
const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

/** El texto es el nombre del pendiente (se escribió a mano con su categoría). */
export function esEscrito(datos: unknown): boolean {
  return objeto(datos).escrito === true;
}

/** Servicio y ámbito de una interconsulta pedida con ellos (rápida o escrita); null si no. */
export function interconsultaDe(datos: unknown): Interconsulta | null {
  return interconsultaValida(objeto(datos));
}

/** Paquetes y tipo de sangre pedidos para donación; null si no se dijo. */
export function donacionDe(datos: unknown): Donacion | null {
  const o = objeto(datos);
  const n = o.paquetes;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_PAQUETES) return null;
  return { paquetes: n, tipoSangre: esTipoSangre(o.tipo_sangre) ? o.tipo_sangre : null };
}

/** La categoría con que se lee un pendiente escrito (los de texto de antes: pendiente simple). */
export function categoriaDe(p: { tipo: TipoPendiente; datos?: unknown }): CategoriaEscrita | null {
  if (p.tipo === "otro") return "simple";
  if (!esEscrito(p.datos)) return null;
  return CATEGORIAS_ESCRITAS.find((c) => c.tipo === p.tipo)?.valor ?? null;
}

/** Qué se recaba de un pendiente escrito en su segundo tiempo («Recabar resultado: …»). */
export const RECABAR_ESCRITO: Partial<Record<TipoPendiente, string>> = {
  lab_especial: "Recabar resultado",
  rx_control: "Recabar estudio",
  interconsulta: "Revisar si ya contestó",
  otra_unidad: "Esperar respuesta",
};

/** Servicio de la lista que aparece en el texto («… a Hematología» → «Hematología»). */
export function servicioEnTexto(texto: string, servicios: readonly string[]): string | null {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const t = norm(texto);
  return (
    [...servicios]
      .sort((a, b) => b.length - a.length)
      .find((s) => s.trim() && t.includes(norm(s.trim()))) ?? null
  );
}
