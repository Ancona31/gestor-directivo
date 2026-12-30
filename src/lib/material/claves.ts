/**
 * Lógica pura del catálogo de claves de material de osteosíntesis (etapa 1; migraciones 1265–1267):
 * lo que el usuario teclea, la clave de 10 dígitos, el nombre corto y los «otros nombres con que la
 * buscan». La base vuelve a validar todo (app.fn_editar_clave_material); aquí se avisa antes, con
 * las mismas reglas, para no gastar un viaje.
 */

/** Máximo de letras de la búsqueda que se manda (la base corta en 200). */
import { codigoDeSqlstate } from "@/lib/datos/errores";
export const LARGO_BUSQUEDA = 200;
export const NOMBRE_CORTO_MIN = 2;
export const NOMBRE_CORTO_MAX = 80;
export const OTRO_NOMBRE_MIN = 2;
export const OTRO_NOMBRE_MAX = 60;
export const OTROS_NOMBRES_MAX = 20;

/** Lo que agregó la jefatura de este servicio (1485); las demás son del catálogo nacional. */
export const CATEGORIA_PROPIA = "Propias del servicio";
/** Las categorías de la pantalla, en el orden de la maqueta (las mismas de la base). */
export const CATEGORIAS_MATERIAL = [
  CATEGORIA_PROPIA,
  "Placas",
  "Tornillos y rondanas",
  "Clavos intramedulares",
  "Agujas, alambres y cable",
  "Fijadores externos",
  "Columna",
  "Prótesis de cadera",
  "Prótesis de rodilla",
  "Prótesis de hombro, codo y pie",
  "Prótesis tumoral",
  "Cirugía de pie",
  "Artroscopia",
  "Injerto y cemento",
  "Brocas, fresas y guías",
] as const;

export type CategoriaMaterial = (typeof CATEGORIAS_MATERIAL)[number];

export function esCategoria(texto: unknown): texto is CategoriaMaterial {
  return typeof texto === "string" && (CATEGORIAS_MATERIAL as readonly string[]).includes(texto);
}

/** Espacios repetidos fuera y orilla limpia. */
export function limpiarTexto(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/** Lo que se manda a buscar: sin orillas ni espacios dobles, acotado. */
export function normalizarConsulta(texto: unknown): string {
  return typeof texto === "string" ? limpiarTexto(texto).slice(0, LARGO_BUSQUEDA) : "";
}

/** Sin acentos ni mayúsculas, para comparar como la base (app.sin_acentos + lower). */
export function comparable(texto: string): string {
  return limpiarTexto(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** ¿Vale la pena preguntar? Dos letras, una medida («4.5») o tres dígitos de una clave. */
export function consultaSuficiente(texto: string): boolean {
  const t = normalizarConsulta(texto);
  if (/^\d+[.,]\d+$/.test(t)) return true;
  if (/^[\d\s.-]+$/.test(t)) return t.replace(/\D/g, "").length >= 3;
  return t.replace(/[^\p{L}\p{N}]/gu, "").length >= 2;
}

/** Clave canónica «060.899.1808» desde lo tecleado con o sin puntos; null si no son 10 dígitos. */
export function formatearClave(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const d = texto.replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : null;
}

export const CLAVE_MATERIAL = /^\d{3}\.\d{3}\.\d{4}$/;

export const CLAVE_PROPIA_MAX = 20;
export const DESCRIPCION_PROPIA_MIN = 4;
export const DESCRIPCION_PROPIA_MAX = 200;

/**
 * Cualquier clave del catálogo del servicio, nacional o propia, como la guarda la base (app.clave_de_material): diez dígitos,
 * con sus puntos; otra, en mayúsculas y sin espacios de más. null si no puede ser una clave.
 */
export function claveDeMaterial(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const nacional = /[^0-9.\s-]/.test(texto) ? null : formatearClave(texto);
  if (nacional) return nacional;
  const t = limpiarTexto(texto).toUpperCase();
  return /^[A-Z0-9][A-Z0-9 ./-]{0,18}[A-Z0-9]$/.test(t) ? t : null;
}

/** Nombre corto listo para guardar, o el error en llano. Vacío = volver al de fábrica. */
export function validarNombreCorto(
  texto: string,
): { ok: true; valor: string | null } | { ok: false; error: string } {
  const t = limpiarTexto(texto);
  if (!t) return { ok: true, valor: null };
  if (t.length < NOMBRE_CORTO_MIN || t.length > NOMBRE_CORTO_MAX)
    return {
      ok: false,
      error: `El nombre corto lleva de ${NOMBRE_CORTO_MIN} a ${NOMBRE_CORTO_MAX} letras.`,
    };
  return { ok: true, valor: t };
}

/** Agrega un otro nombre a la lista (sin repetir sin acentos ni mayúsculas), o dice por qué no. */
export function agregarOtroNombre(
  lista: readonly string[],
  nuevo: string,
): { ok: true; lista: string[] } | { ok: false; error: string } {
  const t = limpiarTexto(nuevo);
  if (t.length < OTRO_NOMBRE_MIN || t.length > OTRO_NOMBRE_MAX)
    return {
      ok: false,
      error: `Cada nombre lleva de ${OTRO_NOMBRE_MIN} a ${OTRO_NOMBRE_MAX} letras.`,
    };
  if (lista.length >= OTROS_NOMBRES_MAX)
    return { ok: false, error: `Caben hasta ${OTROS_NOMBRES_MAX} nombres por clave.` };
  if (lista.some((o) => comparable(o) === comparable(t)))
    return { ok: false, error: `«${t}» ya está en la lista.` };
  return { ok: true, lista: [...lista, t] };
}

export function quitarOtroNombre(lista: readonly string[], nombre: string): string[] {
  return lista.filter((o) => o !== nombre);
}

/** ¿La lista es válida tal cual llega del cliente? (la acción la revisa antes de mandarla). */
export function otrosNombresValidos(lista: unknown): lista is string[] {
  if (!Array.isArray(lista) || lista.length > OTROS_NOMBRES_MAX) return false;
  const vistos = new Set<string>();
  for (const o of lista) {
    if (typeof o !== "string") return false;
    const t = limpiarTexto(o);
    if (t.length < OTRO_NOMBRE_MIN || t.length > OTRO_NOMBRE_MAX) return false;
    const c = comparable(t);
    if (vistos.has(c)) return false;
    vistos.add(c);
  }
  return true;
}

/** «1 clave», «548 claves». */
export function contarClaves(n: number): string {
  return `${n.toLocaleString("es-MX")} ${n === 1 ? "clave" : "claves"}`;
}

/** Errores de la base, en llano. */
export function mensajeDeErrorMaterial(error: { code?: string; message?: string }): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return "Solo el jefe del servicio o su suplente cambian el catálogo. Si lo eres, vuelve a entrar.";
    case "conflicto_version":
      return "Alguien cambió esta clave al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.";
    case "dato_invalido":
      // Los mensajes de validación de la base ya están en español llano.
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo guardar. Vuelve a intentarlo.";
  }
}
