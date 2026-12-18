/**
 * Buscador de procedimientos de Quirófano: solo cirugías (pedido del jefe, 15-dic: «solo quiero
 * que se queden literalmente las cirugías, procedimientos quirúrgicos, no diagnósticos»).
 *
 * El catálogo CIE-9-MC (cat_cie9, el «109») es de toda la app y trae también radiografías,
 * entrevistas, pruebas, terapias y biopsias con aguja. La DGIS clasifica cada código de cuatro
 * posiciones con un tipo: Q quirúrgico, D diagnóstico, T terapéutico (no quirúrgico). La regla:
 *
 *   un código se ofrece en Quirófano si y solo si
 *     1. es válido (procedimiento de cuatro posiciones; los títulos nunca),
 *     2. su capítulo es 00–86 (87–99 son radiología, entrevistas, pruebas, terapias no
 *        quirúrgicas…; ahí la DGIS marca Q solo la radiocirugía 92.3x, los electrones
 *        intraoperatorios 92.41 y la foto de fondo de ojo 95.10: fuera todos),
 *     3. y su tipo es Q, salvo dos listas explícitas:
 *        - EXCLUIDOS_PESE_A_Q: los Q que en realidad son diagnósticos (81.98 «otros procedimientos
 *          diagnósticos sobre estructura de articulación»);
 *        - BIOPSIAS_EN_QUIROFANO: las biopsias que se hacen abiertas en la sala aunque la DGIS las
 *          marque D (toda «biopsia abierta» del catálogo, la de hueso 77.4x, la de articulación
 *          80.3x y la de tejido blando 83.21). Las cerradas (aguja, endoscopia) quedan fuera.
 *
 * Con el catálogo cargado (0883) quedan 2 726 de 3 968 códigos válidos; salen 1 242 (la prueba lo
 * cuenta contra el archivo de la migración).
 *
 * La regla vale para todas las especialidades (la colegiada usará el mismo buscador); ortopedia
 * solo sale primero (`ordenarParaQuirofano`).
 */
import { repiteDescripcionOficial } from "../censo/diagnostico";
import { nombreDelCatalogo, type OpcionCie } from "./cie";

/** Lo que se necesita saber de un código del catálogo para decidir. */
export interface FilaCie9 {
  codigo: string;
  descripcion: string;
  /** Tipo de la DGIS: Q, D o T (nulo en los títulos). */
  tipo: string | null;
  valido: boolean;
}

/** Último capítulo quirúrgico del CIE-9-MC vol. 3 (86: piel y tejido subcutáneo). */
export const ULTIMO_CAPITULO_QUIRURGICO = 86;

/** Q de la DGIS que son diagnósticos: fuera. */
export const EXCLUIDOS_PESE_A_Q: readonly string[] = ["81.98"];

/**
 * Biopsias que la DGIS marca D pero se hacen abiertas, en la sala: dentro. Prefijos de tres
 * caracteres («77.4» = 77.40–77.49) o códigos completos.
 */
export const BIOPSIAS_EN_QUIROFANO: readonly string[] = [
  // Hueso, articulación y tejido blando (ortopedia).
  "77.4",
  "80.3",
  "83.21",
  // Toda «biopsia abierta» del catálogo.
  "01.12",
  "01.14",
  "04.12",
  "22.12",
  "25.02",
  "26.12",
  "31.45",
  "33.25",
  "33.28",
  "34.26",
  "41.33",
  "42.25",
  "44.15",
  "45.15",
  "45.26",
  "50.12",
  "51.13",
  "52.12",
  "55.24",
  "56.34",
  "57.34",
  "60.12",
  "60.14",
  "62.12",
  "68.13",
  "68.14",
  "85.12",
];

/** Capítulo (dos primeras posiciones) de un código canónico; NaN si no lo es. */
export function capitulo(codigo: string): number {
  return /^\d{2}/.test(codigo) ? Number(codigo.slice(0, 2)) : Number.NaN;
}

function enLista(codigo: string, lista: readonly string[]): boolean {
  return lista.some((x) => (x.length === 4 ? codigo.startsWith(x) : codigo === x));
}

/** ¿Se ofrece este código en Quirófano? (la regla de arriba). */
export function esProcedimientoQuirurgico(
  f: Pick<FilaCie9, "codigo" | "tipo" | "valido">,
): boolean {
  if (!f.valido) return false;
  const cap = capitulo(f.codigo);
  if (!(cap >= 0 && cap <= ULTIMO_CAPITULO_QUIRURGICO)) return false;
  if (enLista(f.codigo, EXCLUIDOS_PESE_A_Q)) return false;
  if (f.tipo === "Q") return true;
  return f.tipo === "D" && enLista(f.codigo, BIOPSIAS_EN_QUIROFANO);
}

/**
 * Ortopedia y traumatología: el capítulo del aparato musculoesquelético (76–84), la columna
 * (03.0x descompresión, 03.5x fractura vertebral) y las revisiones de cadera y rodilla (00.7x,
 * 00.8x). Salen primero en Quirófano; el resto del catálogo sigue disponible.
 */
export function esDeOrtopedia(codigo: string): boolean {
  const cap = capitulo(codigo);
  if (cap >= 76 && cap <= 84) return true;
  return /^(03\.0|03\.5|00\.7|00\.8|86\.22|86\.28)/.test(codigo);
}

// ── Texto ────────────────────────────────────────────────────────────────────────

/** minúsculas, sin acentos, solo letras, números y espacios sencillos. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Palabras que no cuentan al comparar («RAFI de radio» = «RAFI radio»). */
const VACIAS = new Set([
  "a",
  "al",
  "con",
  "de",
  "del",
  "el",
  "en",
  "la",
  "las",
  "lo",
  "los",
  "o",
  "para",
  "por",
  "se",
  "su",
  "un",
  "una",
  "y",
]);

/** Palabras con significado de un texto (normalizado). */
export function palabras(texto: string): string[] {
  return normalizar(texto)
    .split(" ")
    .filter((p) => p && !VACIAS.has(p));
}

/**
 * Código canónico CIE-9 (como app.normalizar_cie9): «7935» → «79.35», «80.6x» → «80.6X»; null si
 * no tiene forma de código.
 */
export function normalizarCodigoCie9(texto: string): string | null {
  const c = texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[0-9]{2}[0-9A-Z]{0,2}$/.test(c)) return null;
  return c.length > 2 ? `${c.slice(0, 2)}.${c.slice(2)}` : c;
}

/** ¿El texto parece un código («79.35», «7935», «79.3»)? */
export function pareceCodigo(texto: string): boolean {
  return /^\s*\d{2}/.test(texto);
}

/**
 * ¿La descripción trae todas las palabras de la consulta (cada una como inicio de alguna palabra,
 * sin acentos)? Es el «trae todas las palabras» de la base, calculado aquí para ordenar.
 */
export function traeTodas(consulta: string, descripcion: string): boolean {
  const q = palabras(consulta);
  if (q.length === 0) return false;
  const d = normalizar(descripcion).split(" ");
  return q.every((p) => d.some((w) => w.startsWith(p)));
}

// ── Orden ────────────────────────────────────────────────────────────────────────

/**
 * Orden de Quirófano sobre lo que ya pasó el filtro (estable dentro de cada grupo):
 *   0) diccionario del cirujano (ya vienen en su orden),
 *   1) procedimientos del servicio,
 *   2) ortopedia con todas las palabras, 3) el resto con todas las palabras,
 *   4) ortopedia que solo se parece, 5) el resto que solo se parece.
 * Si se tecleó un código, el orden de la base se respeta (el código exacto ya va primero).
 */
export function ordenarParaQuirofano(consulta: string, opciones: OpcionCie[]): OpcionCie[] {
  if (pareceCodigo(consulta)) return opciones;
  const grupo = (o: OpcionCie): number => {
    if (o.origen === "jerga") return 0;
    if (o.delServicio) return 1;
    const todas = o.completa ?? traeTodas(consulta, o.descripcion);
    const orto = esDeOrtopedia(o.codigo);
    return todas ? (orto ? 2 : 3) : orto ? 4 : 5;
  };
  return opciones
    .map((o, i) => ({ o, i, g: grupo(o) }))
    .sort((a, b) => a.g - b.g || a.i - b.i)
    .map((x) => x.o);
}

/** Quita repetidos por código (se queda el primero). */
export function sinRepetidos(opciones: OpcionCie[]): OpcionCie[] {
  const vistos = new Set<string>();
  return opciones.filter((o) => (vistos.has(o.codigo) ? false : (vistos.add(o.codigo), true)));
}

// ── Cuándo pedir sugerencias (capa 2) ─────────────────────────────────────────────

/**
 * Un procedimiento de los varios que traía el texto («cole lap y plastia inguinal»): su nombre
 * claro (el encabezado del grupo) y sus códigos sugeridos, en orden. Solo en la respuesta.
 */
export interface GrupoSugerencias {
  interpretacion: string;
  codigos: string[];
}

/** Respuesta de la capa de sugerencias (src/lib/servidor/quirofano/sugerencias-procedimiento.ts). */
export type ResultadoSugerencias =
  | {
      estado: "ok";
      opciones: OpcionCie[];
      /**
       * Solo si el texto traía dos procedimientos o más: las opciones agrupadas por procedimiento
       * (cada código de `opciones` en un grupo a lo más). Se elige UNO como principal.
       */
      grupos?: GrupoSugerencias[];
    }
  /** Sin llave, error o tardó: el buscador avisa en corto y sigue con la capa 1. */
  | { estado: "no_disponible" }
  /** Pasó el freno por persona. */
  | { estado: "frenado" }
  | { estado: "sin_sesion" };

/**
 * El complemento tras elegir una opción: si ya se había escrito algo, se respeta; si no, se
 * precarga con lo que el médico tecleó en el buscador («instrumentación transpedicular de T9 a
 * T11»: los niveles y el lado viven aquí). Nunca con la descripción oficial (1136: no es un
 * complemento): si tecleó un código, o lo tecleado es ese nombre, queda vacío para que lo escriba.
 */
export function complementoTrasElegir(
  opcion: OpcionCie,
  complementoActual: string,
  escrito: string,
): string {
  if (complementoActual.trim()) return complementoActual;
  const e = escrito.trim();
  if (!e || pareceCodigo(e) || repiteDescripcionOficial(e, nombreDelCatalogo(opcion))) return "";
  return e;
}

/**
 * Varios procedimientos en un texto: al elegir el principal, los demás («Plastia inguinal con
 * malla (53.05)») se ofrecen para el Complemento con un toque. Vacío si no hay grupos o el elegido
 * no está en ninguno.
 */
export function restoParaComplemento(
  elegido: string,
  grupos: readonly GrupoSugerencias[] | undefined,
): string {
  if (!grupos || grupos.length < 2) return "";
  if (!grupos.some((g) => g.codigos.includes(elegido))) return "";
  return grupos
    .filter((g) => !g.codigos.includes(elegido))
    .map((g) => (g.codigos[0] ? `${g.interpretacion} (${g.codigos[0]})` : g.interpretacion))
    .join("; ");
}

/** El complemento con lo demás añadido al final, sin pasar del tope (nada se escribe solo). */
export function complementoConResto(actual: string, resto: string, maximo: number): string {
  const a = actual.trim();
  if (!resto || a.includes(resto)) return actual;
  return (a ? `${a}; ${resto}` : resto).slice(0, maximo);
}

/**
 * La lista del buscador cuando hay sugerencias (pedido del jefe, 17-dic: «que las sugerencias
 * aparezcan al principio y no al final»): primero lo sugerido, en el orden de sus grupos si el
 * texto traía varios procedimientos, y debajo lo que encontró el catálogo, sin repetir un código
 * ya sugerido. Lo sugerido que también salió del catálogo del servicio conserva su renglón del
 * servicio (nombre y procedimiento) con el motivo y la confianza de la sugerencia. Sin
 * sugerencias, lo del catálogo tal cual.
 */
export function opcionesConSugerencias(
  propias: readonly OpcionCie[],
  sugerencias: readonly OpcionCie[],
  grupos: readonly GrupoSugerencias[] | undefined,
): OpcionCie[] {
  if (sugerencias.length === 0) return [...propias];
  const enGrupos =
    grupos && grupos.length >= 2
      ? grupos.flatMap((g) => g.codigos.flatMap((c) => sugerencias.filter((s) => s.codigo === c)))
      : [];
  const delServicio = new Map(propias.filter((o) => o.delServicio).map((o) => [o.codigo, o]));
  const sugeridas = sinRepetidos([...enGrupos, ...sugerencias]).map((s): OpcionCie => {
    const l = delServicio.get(s.codigo);
    return l ? { ...l, origen: "sugerida", motivo: s.motivo, confianza: s.confianza } : s;
  });
  const ya = new Set(sugeridas.map((o) => o.codigo));
  return [...sugeridas, ...sinRepetidos(propias.filter((o) => !ya.has(o.codigo)))];
}

/** Pausa extra (tras llegar lo local) antes de pedir sugerencias solas. */
export const ESPERA_SUGERENCIAS_MS = 600;

/**
 * Desde cuántas letras tiene sentido pedir sugerencias: tres, para las siglas («OTB», «LUI»,
 * «LCA»; pedido del jefe, 17-dic). La búsqueda normal tiene su propio mínimo (el de Piso).
 */
export const MINIMO_SUGERENCIAS = 3;

/** ¿Vale la pena ofrecer el botón «Buscar con sugerencias» para esta consulta? */
export function admiteSugerencias(consulta: string): boolean {
  return (
    !pareceCodigo(consulta) && normalizar(consulta).replace(/ /g, "").length >= MINIMO_SUGERENCIAS
  );
}

/**
 * ¿Las opciones locales son pobres y conviene pedir sugerencias solas, sin que el médico toque
 * nada? Sí cuando el diccionario no reconoció nada y menos de dos opciones traen todas las
 * palabras de lo que escribió (ninguna coincidencia, o solo parecidas por letras). Lo que solo se
 * parece por letras (trigramas: «SAFENECTOMIA» → «bunionectomía», «tendonectomía») nunca cuenta
 * como buena opción, aunque sea del servicio; y cuando llegan las sugerencias, esas parecidas van
 * debajo (opcionesConSugerencias).
 */
export function pideSugerencias(consulta: string, opciones: readonly OpcionCie[]): boolean {
  if (!admiteSugerencias(consulta)) return false;
  if (opciones.some((o) => o.origen === "jerga")) return false;
  const completas = opciones.filter((o) => o.completa ?? traeTodas(consulta, o.descripcion)).length;
  return completas < 2;
}
