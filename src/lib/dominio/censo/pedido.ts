/**
 * Lo que se pide al agregar un pendiente. Desde n1 (Ángel, 6-dic; docs/especificacion/origen/
 * agregar-pendiente-ordenado.md, «Segunda vuelta»): UN solo camino, sin rápidos. Se escribe el
 * pendiente (siempre obligatorio: «no nos sirve de nada un pendiente aplicado rápido si los demás no
 * saben qué es») y se elige su TIPO de la lista completa:
 *   Pendiente simple · Laboratorio · Hb posquirúrgica · Estudio de imagen · Valoración o
 *   interconsulta · Transfundir · Curación · Material de osteosíntesis · Envío a otra unidad ·
 *   Donadores.
 * Cada tipo se guarda con el tipo de pendiente que ya tenía su comportamiento (ciclo en dos tiempos,
 * formato, captura, foto, serie, bloqueo de duplicados) y el texto como su nombre:
 *   · «Valoración o interconsulta» pregunta además «¿Dentro o fuera?» (dentro → 4-30-200; fuera →
 *     4-30-8) y «¿A qué servicio?»;
 *   · «Donadores» pregunta cuántos paquetes y, si no está en el expediente, el tipo de sangre.
 *
 * Lo propio va en `pendientes.datos` (la base vuelve a validar cada llave: 0565, 0604):
 *   · escrito (true): el texto es el nombre del pendiente (todos los tipos salvo el simple, que
 *     siempre se leyó por su texto);
 *   · servicio, ambito ('dentro'|'fuera') y formato ('servicios'|'referencia'): la interconsulta;
 *   · paquetes (1–10) y tipo_sangre: los donadores;
 *   · estudios (las claves marcadas) y raro (lo escrito): el «Laboratorio» con lista (t1, 0962; Ángel,
 *     11 dic). Con estudios marcados el texto es opcional: es el estudio raro; el nombre del pendiente
 *     es «Labs: Hb, glucosa» (· el raro).
 *
 * Cómo se lee el texto (regla de n1, `nombreEscrito`): tal cual, como los escritos de u2 («si el jefe
 * desea poner “Solicitar PCR de tuberculosis”, para que salga con dicho nombre»). Solo si empieza con
 * un conector («de», «para», «cada»…) o con un número, se antepone el nombre del tipo para que se lea
 * natural: Curación + «de herida quirúrgica cada 24 h» → «Curación de herida quirúrgica cada 24 h».
 * Se guarda ya compuesto en `descripcion`: la ficha, el pase, el censo, el modo pendientes, los avisos
 * y las hojas impresas leen exactamente lo mismo. Puro.
 */
import type { Json } from "@/tipos/bd";
import type { FijoBateria } from "./bateria";
import { estudiosOrdenados, tituloLabs } from "./estudios-pendiente";
import type { TipoPendiente } from "./tipos";

// ── Tipos del pendiente ───────────────────────────────────────────────────────
export type CategoriaEscrita =
  | "simple"
  | "laboratorio"
  | "hb_posquirurgica"
  | "imagen"
  | "interconsulta"
  | "transfundir"
  | "curacion"
  | "material"
  | "otra_unidad"
  | "donadores";

export interface TipoDeLaLista {
  valor: CategoriaEscrita;
  /** Como se ve en la lista «Tipo». */
  titulo: string;
  tipo: TipoPendiente;
  /** Lo que pasa con ese tipo, en una línea (debajo del renglón «Tipo»). */
  ayuda: string;
  /** Lo que se antepone al texto cuando empieza con un conector o un número. */
  nombre: string;
}

/** La lista completa de «Tipo», en el orden que dio Ángel (6-dic). */
export const CATEGORIAS_ESCRITAS: readonly TipoDeLaLista[] = [
  {
    valor: "simple",
    titulo: "Pendiente simple",
    tipo: "otro",
    ayuda: "Un solo paso. Al cerrarlo puedes dejar una nota corta.",
    nombre: "",
  },
  {
    valor: "laboratorio",
    titulo: "Laboratorio",
    tipo: "lab_especial",
    ayuda:
      "Marca los estudios: al recabarlo piden su número y entran a laboratorios. Lo escrito va como estudio aparte, con su resultado o foto.",
    nombre: "Laboratorio",
  },
  {
    valor: "hb_posquirurgica",
    titulo: "Hb posquirúrgica",
    tipo: "hb_posquirurgica",
    ayuda: "Imprime la solicitud urgente; al capturar la Hb se marca posquirúrgica y se cierra.",
    nombre: "Hb posquirúrgica",
  },
  {
    valor: "imagen",
    titulo: "Estudio de imagen",
    tipo: "rx_control",
    ayuda: "Imprime la solicitud de rayos X con este texto; después se recaba el estudio.",
    nombre: "Estudio de imagen",
  },
  {
    valor: "interconsulta",
    titulo: "Valoración o interconsulta",
    tipo: "interconsulta",
    ayuda: "Imprime la 4-30-200 (dentro) o la 4-30-8 (fuera); después se revisa si ya contestó.",
    nombre: "Interconsulta",
  },
  {
    valor: "transfundir",
    titulo: "Transfundir",
    tipo: "transfundir",
    ayuda: "Imprime la solicitud de hemoderivados; después se confirma la transfusión.",
    nombre: "Transfundir",
  },
  {
    valor: "curacion",
    titulo: "Curación",
    tipo: "curacion",
    ayuda: "Un solo paso: se marca hecha y puede llevar foto de la herida.",
    nombre: "Curación",
  },
  {
    valor: "material",
    titulo: "Material de osteosíntesis",
    tipo: "material_osteosintesis",
    ayuda:
      "Se cumple al elegir el material en su panel, con este texto a la vista; imprimir es opcional.",
    nombre: "Material de osteosíntesis",
  },
  {
    valor: "otra_unidad",
    titulo: "Envío a otra unidad",
    tipo: "otra_unidad",
    ayuda: "Imprime la 4-30-8 con este texto; después se espera la respuesta de la unidad.",
    nombre: "Envío a otra unidad",
  },
  {
    valor: "donadores",
    titulo: "Donadores",
    tipo: "donadores",
    ayuda: "Imprime la solicitud de donación con los paquetes; después se confirma que llegaron.",
    nombre: "Donadores",
  },
];

/** La que va elegida al abrir: «Pendiente simple» (no bloquea; la lista abierta invita a revisarla). */
export const CATEGORIA_INICIAL: CategoriaEscrita = "simple";

export function esCategoria(x: unknown): x is CategoriaEscrita {
  return CATEGORIAS_ESCRITAS.some((c) => c.valor === x);
}

export function tipoDeCategoria(c: CategoriaEscrita): TipoPendiente {
  return CATEGORIAS_ESCRITAS.find((x) => x.valor === c)!.tipo;
}

/** Palabras con que el texto «sigue» al tipo: «de herida…», «para mañana», «cada 24 h». */
const CONECTORES = new Set([
  "a",
  "al",
  "antes",
  "cada",
  "con",
  "de",
  "del",
  "desde",
  "despues",
  "en",
  "hasta",
  "para",
  "por",
  "sin",
  "y",
]);

const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * El nombre con que todos leen un pendiente escrito (regla de n1): el texto tal cual; si empieza con
 * un conector o un número, el nombre del tipo y el texto («Curación de herida quirúrgica cada 24 h»,
 * «Transfundir 2 paquetes globulares»). El pendiente simple, siempre tal cual.
 */
export function nombreEscrito(categoria: CategoriaEscrita, texto: string): string {
  const t = texto.trim().replace(/\s+/g, " ");
  const c = CATEGORIAS_ESCRITAS.find((x) => x.valor === categoria);
  if (!t || !c || !c.nombre) return t;
  const primera = t.split(" ")[0];
  const sigue = /^\d/.test(primera) || CONECTORES.has(sinAcentos(primera));
  if (!sigue) return t;
  // «De herida…» → «Curación de herida…» (el teclado del teléfono pone mayúscula al empezar).
  const resto = /^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
  return `${c.nombre} ${resto}`.slice(0, MAX_TEXTO);
}

/** Largo del texto del pendiente (igual que la base: `left(…, 300)`). */
export const MAX_TEXTO = 300;
/** Largo del estudio raro (igual que la base, 0962: `left(…, 120)`). */
export const MAX_RARO = 120;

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
  "Neumología",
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
/**
 * Lo que manda «Agregar pendiente»: SIEMPRE el texto y su tipo (n1: ya no hay rápidos que se creen
 * solo con su tipo). La interconsulta lleva su servicio y su ámbito; los donadores, sus paquetes.
 */
export interface PedidoPendiente {
  texto: string;
  /** Sin tipo: pendiente simple. */
  categoria?: CategoriaEscrita;
  interconsulta?: Interconsulta;
  donacion?: Donacion;
  /** «Laboratorio» (0962): los estudios marcados; el texto, si lo hay, es el estudio raro. */
  estudios?: readonly FijoBateria[];
  /** «Con foto» (1315): no queda hecho sin ella. Lo decide la base. */
  conFoto?: boolean;
}

/** Lo que se manda a la base: tipo, descripción y datos, más su nombre para el aviso. */
export interface PedidoArmado {
  tipo: TipoPendiente;
  descripcion: string;
  datos?: Record<string, Json>;
  /** Cómo se va a llamar (el texto, con los paquetes de los donadores). */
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

/** «2 paquetes globulares» (· O+): lo que se agrega al texto de los donadores. */
export function paquetesDeDonacion(paquetes: number, tipoSangre?: string | null): string {
  return `${paquetes} ${paquetes === 1 ? "paquete globular" : "paquetes globulares"}${tipoSangre ? ` · ${tipoSangre}` : ""}`;
}

/**
 * Del pedido de la pantalla a lo que se guarda. Lo mal formado (o sin texto) da un error que se
 * puede decir. Nunca lleva servicio ni unidad de la sesión: eso sale de la sesión en la base.
 */
export function armarPedido(
  crudo: unknown,
): { ok: true; valor: PedidoArmado } | { ok: false; error: string } {
  if (!crudo || typeof crudo !== "object")
    return { ok: false, error: "No se entendió el pendiente." };
  const o = crudo as Record<string, unknown>;
  const texto = limpio(o.texto, MAX_TEXTO);
  const categoria = o.categoria === undefined ? CATEGORIA_INICIAL : o.categoria;
  if (!esCategoria(categoria)) return { ok: false, error: "Elige el tipo del pendiente." };
  const tipo = tipoDeCategoria(categoria);
  if (o.conFoto !== undefined && typeof o.conFoto !== "boolean")
    return { ok: false, error: "No se entendió si pide foto." };
  if (o.conFoto && categoria === "material")
    return { ok: false, error: "El material se cumple al elegirlo: no lleva foto." };
  const foto: Record<string, Json> = o.conFoto ? { exige_foto: true } : {};
  // «Laboratorio» con estudios marcados (0962): el texto es el estudio raro (opcional).
  if (categoria === "laboratorio" && o.estudios !== undefined) {
    if (!Array.isArray(o.estudios) || o.estudios.some((k) => !estudiosOrdenados([k]).length))
      return { ok: false, error: "Estudio desconocido." };
    const estudios = estudiosOrdenados(o.estudios);
    if (estudios.length) {
      const raro = texto ? texto.slice(0, MAX_RARO) : null;
      const descripcion = tituloLabs(estudios, raro).slice(0, MAX_TEXTO);
      const datos: Record<string, Json> = { escrito: true, estudios: [...estudios], ...foto };
      if (raro) datos.raro = raro;
      return { ok: true, valor: { tipo, descripcion, datos, nombre: descripcion } };
    }
  }
  if (!texto) return { ok: false, error: "Escribe el pendiente." };
  // También el simple lleva la marca de escrito (q1, 0605): lo escrito admite varios abiertos del
  // mismo tipo y texto; lo que evita duplicar un doble toque es la clave del envío.
  if (categoria === "simple")
    return {
      ok: true,
      valor: { tipo, descripcion: texto, datos: { escrito: true, ...foto }, nombre: texto },
    };
  const descripcion = nombreEscrito(categoria, texto);
  const datos: Record<string, Json> = { escrito: true, ...foto };
  if (categoria === "interconsulta") {
    const i = interconsultaValida(o.interconsulta);
    if (!i) return { ok: false, error: "Elige a qué servicio." };
    Object.assign(datos, datosInterconsulta(i));
  }
  if (categoria === "donadores") {
    const d = o.donacion as Record<string, unknown> | null | undefined;
    const n = typeof d?.paquetes === "number" ? d.paquetes : NaN;
    if (!Number.isInteger(n) || n < 1 || n > MAX_PAQUETES)
      return { ok: false, error: `Elige cuántos paquetes (1 a ${MAX_PAQUETES}).` };
    datos.paquetes = n;
    if (d?.tipoSangre !== undefined && d.tipoSangre !== null) {
      if (!esTipoSangre(d.tipoSangre)) return { ok: false, error: "Tipo de sangre no válido." };
      datos.tipo_sangre = d.tipoSangre;
    }
  }
  return {
    ok: true,
    valor: { tipo, descripcion, datos, nombre: nombreDelEscrito(descripcion, datos, tipo) },
  };
}

/**
 * El nombre de un pendiente escrito como se lee: su texto y, en los donadores, los paquetes («…
 * · 2 paquetes globulares»), salvo que el texto ya los diga.
 */
export function nombreDelEscrito(descripcion: string, datos: unknown, tipo: TipoPendiente): string {
  if (tipo !== "donadores") return descripcion;
  const d = donacionDe(datos);
  if (!d || /paquete/i.test(descripcion)) return descripcion;
  return `${descripcion} · ${paquetesDeDonacion(d.paquetes, d.tipoSangre)}`;
}

/** «Donadores de sangre · 2 paquetes globulares» (· O+). */
export function nombreDonadores(paquetes: number, tipoSangre?: string | null): string {
  return `Donadores de sangre · ${paquetesDeDonacion(paquetes, tipoSangre)}`;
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

/** El tipo de la lista con que se lee un pendiente escrito (los de texto de antes: pendiente simple). */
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
  // n1: los demás tipos también se escriben.
  hb_posquirurgica: "Recabar resultado",
  material_osteosintesis: "Confirmar que llegó",
  donadores: "Confirmar que llegaron",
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
