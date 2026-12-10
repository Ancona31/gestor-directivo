/**
 * Cómo se nombran los equipos de una persona en «Mi acceso» y en «Ya tienes 2 equipos» (maqueta de
 * Acceso, A1 y H): «iPhone», «Android», «Computadora (Chrome)»; «Este equipo · desde el 2 dic»,
 * «Desde el 15 nov · usado ayer», «usada hace 9 días». Las fechas llegan ya en la zona de la unidad
 * (app.mis_equipos: creado_dia, uso_dia y hoy, AAAA-MM-DD), así que aquí no se usa ninguna zona.
 */

/** Equipos recordados por persona si el servicio no fijó otro (`dispositivos_por_persona`). */
export const MAXIMO_EQUIPOS_DE_FABRICA = 2;

export interface EquipoDeLaBase {
  sesion_id: string;
  navegador: string | null;
  creado_en: string;
  ultimo_uso: string | null;
  es_este: boolean;
  recordado: boolean;
  huella: boolean;
  creado_dia: string;
  uso_dia: string | null;
  hoy: string;
}

export interface MiEquipo {
  id: string;
  /** «iPhone», «Android», «Computadora (Chrome)». */
  nombre: string;
  /** «Este equipo · desde el 2 dic», «Desde el 15 nov · usado ayer». */
  detalle: string;
  esEste: boolean;
  recordado: boolean;
  /** Huella o cara registrada desde ese equipo. */
  huella: boolean;
  /** Teléfono o tableta (ícono de teléfono) o computadora. */
  tipo: "telefono" | "computadora";
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function programa(ua: string): string | null {
  if (/Edg\//.test(ua)) return "Edge";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return null;
}

/** Nombre corto del equipo a partir del navegador. No identifica a nadie: solo ayuda a reconocerlo. */
export function nombreDelEquipo(ua: string | null | undefined): {
  nombre: string;
  tipo: MiEquipo["tipo"];
} {
  const u = ua ?? "";
  if (/iPhone/.test(u)) return { nombre: "iPhone", tipo: "telefono" };
  if (/iPad/.test(u)) return { nombre: "iPad", tipo: "telefono" };
  if (/Android/.test(u)) return { nombre: "Android", tipo: "telefono" };
  if (/Mac OS X|Macintosh|Windows|Linux|CrOS/.test(u)) {
    const p = programa(u);
    return { nombre: p ? `Computadora (${p})` : "Computadora", tipo: "computadora" };
  }
  return { nombre: "Equipo", tipo: "telefono" };
}

function dias(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000,
  );
}

/** «hoy», «ayer» o «el 2 dic» (con el año si no es el de hoy). */
function dia(fecha: string, hoy: string): string {
  const d = dias(fecha, hoy);
  if (d === 0) return "hoy";
  if (d === 1) return "ayer";
  const [a, m, n] = fecha.split("-").map(Number);
  const anio = a !== Number(hoy.slice(0, 4)) ? ` ${a}` : "";
  return `el ${n} ${MESES[m - 1]}${anio}`;
}

/** «usado hoy», «usado ayer», «usada hace 9 días». */
function uso(fecha: string, hoy: string, femenino: boolean): string {
  const d = Math.max(0, dias(fecha, hoy));
  const palabra = femenino ? "usada" : "usado";
  if (d === 0) return `${palabra} hoy`;
  if (d === 1) return `${palabra} ayer`;
  return `${palabra} hace ${d} días`;
}

/** «8 ene» (AAAA-MM-DD → día y mes cortos), como la maqueta de la transición. */
export function diaCorto(fecha: string): string {
  const [, m, d] = fecha.split("-").map(Number);
  return m >= 1 && m <= 12 && d ? `${d} ${MESES[m - 1]}` : fecha;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Una fila de app.mis_equipos, lista para pintar. */
export function describirMiEquipo(e: EquipoDeLaBase): MiEquipo {
  const { nombre, tipo } = nombreDelEquipo(e.navegador);
  const partes = [
    e.es_este ? "este equipo" : null,
    e.recordado ? null : "solo esta vez",
    `desde ${dia(e.creado_dia, e.hoy)}`,
    !e.es_este && e.uso_dia ? uso(e.uso_dia, e.hoy, tipo === "computadora") : null,
  ].filter(Boolean);
  return {
    id: e.sesion_id,
    nombre,
    detalle: capitalizar(partes.join(" · ")),
    esEste: e.es_este,
    recordado: e.recordado,
    huella: e.huella,
    tipo,
  };
}
