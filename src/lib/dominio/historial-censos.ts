/**
 * Reglas puras del historial de censos (0680; docs/especificacion/origen/historial-de-censos.md):
 * cómo se agrupan las copias por año, mes y día, y cómo se dice cuándo se tomó cada una. Sin React
 * ni red. Las horas se leen en la zona de la unidad que guardó la copia (`zonaHoraria`), nunca en
 * una fija.
 */
import { paredEnZona } from "./fechas";

export const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

const DIAS_SEMANA = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

/** Lo que estas reglas necesitan de una copia (la lista no trae su contenido). */
export interface CopiaBreve {
  fecha: string;
  tomadoEn: string;
  programadoPara: string;
  zonaHoraria: string;
  pacientes: number;
}

/** Más de 15 minutos después de las 07:00: se tomó tarde (la tarea no corrió a su hora). */
export const TOLERANCIA_TARDE_MS = 15 * 60_000;

export function tomadoTarde(c: Pick<CopiaBreve, "tomadoEn" | "programadoPara">): boolean {
  return Date.parse(c.tomadoEn) - Date.parse(c.programadoPara) > TOLERANCIA_TARDE_MS;
}

/** AAAA-MM-DD válido (el único dato que llega del pedido). */
export function esFechaDeCenso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

export function partesDeFecha(fecha: string): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return { anio, mes, dia };
}

export function fechaDe(anio: number, mes: number, dia: number): string {
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** «6 de diciembre de 2026». */
export function fechaEnPalabras(fecha: string): string {
  const { anio, mes, dia } = partesDeFecha(fecha);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}

/** «Sábado 6». */
export function diaEnPalabras(fecha: string): string {
  const { anio, mes, dia } = partesDeFecha(fecha);
  const semana = DIAS_SEMANA[new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay()];
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)} ${dia}`;
}

/** «Diciembre de 2026». */
export function mesEnPalabras(anio: number, mes: number): string {
  const m = MESES[mes - 1];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${anio}`;
}

/** «7:00», «9:14», «13:05»: la hora de pared de un instante en la zona de la copia. */
export function horaEnZona(instante: string, zona: string): string {
  const pared = paredEnZona(new Date(instante), zona);
  const [h, m] = pared.slice(11, 16).split(":");
  return `${Number(h)}:${m}`;
}

/** «a las 7:00» · «a la 1:05». */
function aLas(hora: string): string {
  return hora.startsWith("1:") ? `a la ${hora}` : `a las ${hora}`;
}

/**
 * Cuándo se tomó, en palabras: «tomado a las 7:00»; si la tarea no corrió a su hora, «tomado tarde,
 * a las 9:14», y si ya era otro día del calendario, «tomado tarde, el 7 de diciembre a la 1:05».
 */
export function textoDeToma(c: Pick<CopiaBreve, "tomadoEn" | "programadoPara" | "zonaHoraria">) {
  const hora = horaEnZona(c.tomadoEn, c.zonaHoraria);
  if (!tomadoTarde(c)) return `tomado ${aLas(hora)}`;
  const diaToma = paredEnZona(new Date(c.tomadoEn), c.zonaHoraria).slice(0, 10);
  const diaPrevisto = paredEnZona(new Date(c.programadoPara), c.zonaHoraria).slice(0, 10);
  if (diaToma === diaPrevisto) return `tomado tarde, ${aLas(hora)}`;
  const { mes, dia } = partesDeFecha(diaToma);
  return `tomado tarde, el ${dia} de ${MESES[mes - 1]} ${aLas(hora)}`;
}

/** Renglón del papel: «Copia del censo del 6 de diciembre de 2026, tomado a las 7:00 · solo lectura». */
export function marcaDeCopia(
  c: Pick<CopiaBreve, "fecha" | "tomadoEn" | "programadoPara" | "zonaHoraria">,
) {
  return `Copia del censo del ${fechaEnPalabras(c.fecha)}, ${textoDeToma(c)} · solo lectura`;
}

export interface MesDelHistorial {
  anio: number;
  mes: number;
  copias: number;
}

export interface AnioDelHistorial {
  anio: number;
  copias: number;
  /** Del mes más reciente al más viejo. */
  meses: MesDelHistorial[];
}

/** Años (del más reciente al más viejo) con sus meses que tienen al menos una copia. */
export function agruparPorAnio(copias: readonly Pick<CopiaBreve, "fecha">[]): AnioDelHistorial[] {
  const porMes = new Map<string, MesDelHistorial>();
  for (const c of copias) {
    const { anio, mes } = partesDeFecha(c.fecha);
    const clave = `${anio}-${mes}`;
    const m = porMes.get(clave) ?? { anio, mes, copias: 0 };
    m.copias += 1;
    porMes.set(clave, m);
  }
  const anios = new Map<number, AnioDelHistorial>();
  for (const m of porMes.values()) {
    const a = anios.get(m.anio) ?? { anio: m.anio, copias: 0, meses: [] };
    a.copias += m.copias;
    a.meses.push(m);
    anios.set(m.anio, a);
  }
  return [...anios.values()]
    .map((a) => ({ ...a, meses: a.meses.sort((x, y) => y.mes - x.mes) }))
    .sort((x, y) => y.anio - x.anio);
}

export interface DiaDelMes<C> {
  fecha: string;
  /** La copia de ese día; null: ese día no se tomó (se muestra sin enlace). */
  copia: C | null;
}

/**
 * Los días de un mes que caen dentro del historial: desde la primera copia (o el día 1) hasta
 * `hoy` (o el último del mes), del 1 en adelante. Cada uno con su copia o sin ella.
 */
export function diasDelMes<C extends Pick<CopiaBreve, "fecha">>(
  anio: number,
  mes: number,
  copias: readonly C[],
  hoy: string,
  inicio: string | null,
): DiaDelMes<C>[] {
  const porFecha = new Map(copias.map((c) => [c.fecha, c]));
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const dias: DiaDelMes<C>[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const fecha = fechaDe(anio, mes, d);
    if (fecha > hoy) break;
    if (inicio && fecha < inicio) continue;
    dias.push({ fecha, copia: porFecha.get(fecha) ?? null });
  }
  return dias;
}

/** El día anterior y el siguiente que SÍ tienen copia (para pasar de uno a otro con un toque). */
export function vecinos<C extends Pick<CopiaBreve, "fecha">>(
  copias: readonly C[],
  fecha: string,
): { anterior: C | null; siguiente: C | null } {
  const orden = [...copias].sort((a, b) => a.fecha.localeCompare(b.fecha));
  let anterior: C | null = null;
  let siguiente: C | null = null;
  for (const c of orden) {
    if (c.fecha < fecha) anterior = c;
    else if (c.fecha > fecha && !siguiente) siguiente = c;
  }
  return { anterior, siguiente };
}

/** Ruta de la pantalla de un día, de un mes o del índice. */
export const RUTA_CENSOS_ANTERIORES = "/jefatura/censos";

export function rutaDelMes(anio: number, mes: number): string {
  return `${RUTA_CENSOS_ANTERIORES}/${anio}/${String(mes).padStart(2, "0")}`;
}

export function rutaDelDia(fecha: string): string {
  const { anio, mes, dia } = partesDeFecha(fecha);
  return `${rutaDelMes(anio, mes)}/${String(dia).padStart(2, "0")}`;
}

/** PDF de la copia de un día (src/app/api/censo/historial/[fecha]/impreso/route.ts). */
export function rutaDelImpreso(fecha: string): string {
  return `/api/censo/historial/${fecha}/impreso`;
}
