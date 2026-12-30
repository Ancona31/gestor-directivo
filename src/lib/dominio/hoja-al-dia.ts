/**
 * ¿La hoja que ya tenía folio sigue diciendo lo de hoy? (Ángel, 30 dic: «Sí, que avise»). Se compara solo lo
 * que sale en el papel, sin contar espacios ni orden, para no pedir revisar de más. El nombre, la cama, la
 * edad o la fecha no cuentan: siempre salen con lo de hoy. Puro.
 */
import type { ContenidoPorFormato, DatosFormato, Formato } from "./formatos";

const QUE_CAMBIO = {
  pedido: "lo que se pide",
  estudios: "los estudios",
  prioridad: "la prioridad",
  datos_clinicos: "los datos clínicos",
  para: "el servicio que atiende",
  motivo: "el motivo",
  diagnostico: "el diagnóstico",
  especialidad: "la especialidad",
  destino: "la unidad de destino",
  resumen: "el resumen",
  cirugia: "la cirugía",
  riesgos: "los riesgos y beneficios",
  producto: "el producto",
  cantidad: "la cantidad",
  transfusiones: "las transfusiones previas",
  tipo_sangre: "el tipo de sangre",
} as const;

export type CampoDeHoja = keyof typeof QUE_CAMBIO;

/** En qué parte de la hoja cae cada dato; el que no está aquí se llama igual o es «lo que se pide». */
const PARTE: Record<string, CampoDeHoja> = {
  otros: "estudios",
  regiones: "estudios",
  proyecciones: "estudios",
  unidad_destino: "destino",
  delegacion_destino: "destino",
  tipo: "cirugia",
  procedimiento: "cirugia",
  fecha_operacion: "cirugia",
  hora_operacion: "cirugia",
  beneficios: "riesgos",
  producto_otro: "producto",
  paquetes: "cantidad",
  inmediata_ml: "cantidad",
  reserva_ml: "cantidad",
  transfusiones_previas: "transfusiones",
  reacciones: "transfusiones",
};

export const esCampoDeHoja = (x: string): x is CampoDeHoja => Object.hasOwn(QUE_CAMBIO, x);
const parteDe = (dato: string): CampoDeHoja =>
  PARTE[dato] ?? (esCampoDeHoja(dato) ? dato : "pedido");

/** Las frases de un texto, en cualquier orden. «11.5» y «250,000» no se parten. */
const frases = (t: string) =>
  t
    .split(/[\n;·]|[.,](?!\d)|\sy\s/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .sort();

const loQueDice = (x: unknown): string =>
  Array.isArray(x)
    ? JSON.stringify(x.map(loQueDice).sort())
    : typeof x === "string"
      ? JSON.stringify(frases(x))
      : JSON.stringify(x);

const vacio = (x: unknown) =>
  x === undefined || x === null || x === "" || x === false || (Array.isArray(x) && !x.length);

/** Cada dato de la hoja con su valor; los que van dentro de un bloque (`laboratorio`, `rayos`), sueltos. */
function datosDe(o: object, dentro = ""): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const [k, v] of Object.entries(o)) {
    if (vacio(v)) continue;
    if (typeof v === "object" && !Array.isArray(v))
      for (const [a, b] of datosDe(v, `${dentro}${k}.`)) m.set(a, b);
    else m.set(dentro + k, v);
  }
  return m;
}

/**
 * Qué partes de la hoja guardada ya no dicen lo de hoy; ninguna si sale igual. Los dos contenidos llegan ya
 * normalizados (`normalizarContenido`).
 */
export function queCambioEnLaHoja<F extends Formato>(
  formato: F,
  guardado: ContenidoPorFormato[F],
  hoy: ContenidoPorFormato[F],
  datos: DatosFormato,
): CampoDeHoja[] {
  const a = datosDe(guardado);
  const b = datosDe(hoy);
  // Sin diagnóstico escrito, la 4-30-200 imprime el de hoy.
  if (formato === "servicios" && !a.has("diagnostico")) b.delete("diagnostico");
  // Con el tipo de sangre en el expediente, sale ese.
  if (datos.paciente.tipoSangre) for (const m of [a, b]) m.delete("tipo_sangre");
  const partes = new Set<CampoDeHoja>();
  for (const k of new Set([...a.keys(), ...b.keys()]))
    if (loQueDice(a.get(k)) !== loQueDice(b.get(k))) partes.add(parteDe(k.split(".").at(-1)!));
  return [...partes];
}

/** «el motivo y el diagnóstico»; con muchas, las dos primeras y «otros datos». */
export function textoDeLoQueCambio(partes: readonly CampoDeHoja[]): string {
  const t = partes.map((x) => QUE_CAMBIO[x]);
  if (t.length > 3) return `${t[0]}, ${t[1]} y otros datos`;
  return t.length > 1 ? `${t.slice(0, -1).join(", ")} y ${t.at(-1)}` : (t[0] ?? QUE_CAMBIO.pedido);
}
