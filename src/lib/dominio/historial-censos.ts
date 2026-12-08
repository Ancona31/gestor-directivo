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

// ── Exportar, depurar y límite (m1, 0691; Ángel, 8 dic) ─────────────────────────

/** Ruta del ZIP de un mes (un PDF por día). */
export function rutaDelZipDelMes(anio: number, mes: number): string {
  return `/api/censo/historial/mes/${anio}-${String(mes).padStart(2, "0")}/zip`;
}

/** PDF de un día, para bajarlo como archivo (queda registrado como exportación). */
export function rutaDeDescarga(fecha: string): string {
  return `${rutaDelImpreso(fecha)}?descargar=1`;
}

/** «2026-12» del pedido → año y mes; null si no lo es. */
export function mesDePeriodo(periodo: string): { anio: number; mes: number } | null {
  if (!/^\d{4}-\d{2}$/.test(periodo)) return null;
  const [anio, mes] = periodo.split("-").map(Number);
  return anio >= 2000 && anio <= 2999 && mes >= 1 && mes <= 12 ? { anio, mes } : null;
}

/** Primer y último día de un mes (AAAA-MM-DD). */
export function rangoDelMes(anio: number, mes: number): { desde: string; hasta: string } {
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return { desde: fechaDe(anio, mes, 1), hasta: fechaDe(anio, mes, ultimo) };
}

/** «Ortopedia E2E 3fa» → «ortopedia-e2e-3fa»: para el nombre del archivo, sin acentos ni espacios. */
export function parteDeArchivo(texto: string): string {
  return (
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "servicio"
  );
}

/** «censo-ortopedia-2026-12-06.pdf». */
export function archivoDelDia(servicio: string, fecha: string): string {
  return `censo-${parteDeArchivo(servicio)}-${fecha}.pdf`;
}

/** «censos-ortopedia-2026-12.zip». */
export function archivoDelMes(servicio: string, anio: number, mes: number): string {
  return `censos-${parteDeArchivo(servicio)}-${anio}-${String(mes).padStart(2, "0")}.zip`;
}

/** «12.4 MB», «850 KB», «1.2 GB». */
export function textoTamano(bytes: number): string {
  const uno = (x: number) => x.toLocaleString("es-MX", { maximumFractionDigits: 1 });
  if (bytes >= 1024 ** 3) return `${uno(bytes / 1024 ** 3)} GB`;
  if (bytes >= 1024 ** 2) return `${uno(bytes / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(bytes / 1024)).toLocaleString("es-MX")} KB`;
}

/** Límite de fábrica del archivo de censos por servicio (0691). */
export const LIMITE_CENSOS_FABRICA_MB = 500;
/** Desde aquí se avisa (Ángel: «avisar y seguir guardando»). */
export const AVISO_LIMITE_PORCENTAJE = 80;

export interface Almacenamiento {
  usadoBytes: number;
  limiteMb: number;
  copias: number;
  desde: string | null;
  hasta: string | null;
  /** Hoy − 12 meses en el día de guardia del servicio: lo que termina antes se puede depurar. */
  corte: string | null;
  /** Quien mira es el jefe titular (el suplente no depura). */
  titular: boolean;
  /** Tiene PIN de la computadora (lo pide la depuración). */
  tienePin: boolean;
}

/**
 * Cómo va el archivo: «normal», «aviso» (80 % o más) o «lleno» (100 % o más). Nunca detiene la
 * copia diaria: solo cambia lo que se dice.
 */
export function nivelAlmacenamiento(a: Pick<Almacenamiento, "usadoBytes" | "limiteMb">): {
  porcentaje: number;
  nivel: "normal" | "aviso" | "lleno";
} {
  const limite = Math.max(1, a.limiteMb) * 1024 * 1024;
  const exacto = (a.usadoBytes / limite) * 100;
  const porcentaje = exacto > 0 && exacto < 1 ? 1 : Math.floor(exacto);
  return {
    porcentaje,
    nivel: exacto >= 100 ? "lleno" : exacto >= AVISO_LIMITE_PORCENTAJE ? "aviso" : "normal",
  };
}

const numero = (x: unknown) =>
  typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN;

/** Lectura defensiva de app.almacenamiento_censos(). */
export function leerAlmacenamiento(crudo: unknown): Almacenamiento | null {
  if (!crudo || typeof crudo !== "object") return null;
  const c = crudo as Record<string, unknown>;
  const usado = numero(c.usado_bytes);
  const limite = numero(c.limite_mb);
  const copias = numero(c.copias);
  if (![usado, limite, copias].every(Number.isFinite)) return null;
  const fecha = (x: unknown) => (typeof x === "string" && esFechaDeCenso(x) ? x : null);
  return {
    usadoBytes: usado,
    limiteMb: limite,
    copias,
    desde: fecha(c.desde),
    hasta: fecha(c.hasta),
    corte: fecha(c.corte),
    titular: c.titular === true,
    tienePin: c.tiene_pin === true,
  };
}

/** Un mes del archivo con lo que ocupa y cuánto está exportado (app.meses_de_censos()). */
export interface MesDelArchivo {
  anio: number;
  mes: number;
  copias: number;
  exportadas: number;
  bytes: number;
  ultimaExportacion: string | null;
}

export function leerMesesDelArchivo(crudo: unknown): MesDelArchivo[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((x): MesDelArchivo[] => {
    if (!x || typeof x !== "object") return [];
    const c = x as Record<string, unknown>;
    const [anio, mes, copias, exportadas, bytes] = [
      c.anio,
      c.mes,
      c.copias,
      c.exportadas,
      c.bytes,
    ].map(numero);
    if (![anio, mes, copias, exportadas, bytes].every(Number.isFinite) || mes < 1 || mes > 12)
      return [];
    return [
      {
        anio,
        mes,
        copias,
        exportadas,
        bytes,
        ultimaExportacion: typeof c.ultima_exportacion === "string" ? c.ultima_exportacion : null,
      },
    ];
  });
}

/** «Exportado» si todas sus copias lo están; «3 de 31 exportados»; «Sin exportar». */
export function textoExportado(m: Pick<MesDelArchivo, "copias" | "exportadas">): string {
  if (m.copias > 0 && m.exportadas >= m.copias) return "Exportado";
  if (m.exportadas > 0) return `${m.exportadas} de ${m.copias} exportados`;
  return "Sin exportar";
}

/** Por qué no se puede depurar un periodo (app.fn_depurar_censos / depuracion_censos_posible). */
export type MotivoDepuracion =
  | "reciente"
  | "vacio"
  | "sin_exportar"
  | "suplente"
  | "palabra"
  | "pin_incorrecto"
  | "pin_bloqueado"
  | "pin_bloqueo_total"
  | "pin_sin_pin";

/**
 * El último mes que ya se puede depurar con este corte (hoy − 12 meses): el periodo entero debe
 * terminar antes del corte, y el mes del corte nunca termina antes de él; el anterior, siempre.
 */
export function ultimoMesDepurable(corte: string): { anio: number; mes: number } {
  const { anio, mes } = partesDeFecha(corte);
  return mes === 1 ? { anio: anio - 1, mes: 12 } : { anio, mes: mes - 1 };
}

/**
 * Si un periodo (un mes, o un año con `mes` nulo) se puede depurar con lo que ya se sabe en la
 * pantalla (el corte y lo exportado de cada mes); la base lo vuelve a comprobar todo al depurar.
 */
export function candadoDelPeriodo(
  meses: readonly MesDelArchivo[],
  corte: string | null,
  anio: number,
  mes: number | null,
): {
  motivo: MotivoDepuracion | null;
  copias: number;
  exportadas: number;
  bytes: number;
} {
  const del = meses.filter((m) => m.anio === anio && (mes === null || m.mes === mes));
  const copias = del.reduce((n, m) => n + m.copias, 0);
  const exportadas = del.reduce((n, m) => n + Math.min(m.exportadas, m.copias), 0);
  const bytes = del.reduce((n, m) => n + m.bytes, 0);
  const hasta = mes === null ? fechaDe(anio, 12, 31) : rangoDelMes(anio, mes).hasta;
  const motivo: MotivoDepuracion | null =
    !corte || hasta >= corte
      ? "reciente"
      : copias === 0
        ? "vacio"
        : exportadas < copias
          ? "sin_exportar"
          : null;
  return { motivo, copias, exportadas, bytes };
}

/** El porqué de un candado, en palabras para el jefe. */
export function textoMotivoDepuracion(
  motivo: MotivoDepuracion,
  extra: {
    copias?: number;
    exportadas?: number;
    corte?: string | null;
    restantes?: number | null;
  } = {},
): string {
  switch (motivo) {
    case "reciente": {
      if (!extra.corte) return "Los últimos 12 meses no se depuran.";
      const u = ultimoMesDepurable(extra.corte);
      return `Los últimos 12 meses no se depuran. Hoy se puede depurar hasta ${MESES[u.mes - 1]} de ${u.anio}.`;
    }
    case "vacio":
      return "Ese periodo no tiene censos guardados.";
    case "sin_exportar": {
      const faltan = Math.max(0, (extra.copias ?? 0) - (extra.exportadas ?? 0));
      return `Primero expórtalo: ${faltan === 1 ? "falta 1 censo" : `faltan ${faltan} censos`} por exportar. Solo se borra lo que ya está exportado.`;
    }
    case "suplente":
      return "Solo el jefe titular depura el archivo de censos.";
    case "palabra":
      return "Escribe DEPURAR para confirmar.";
    case "pin_sin_pin":
      return "Para depurar necesitas tu PIN de la computadora. Créalo en Configuración › PIN de la computadora.";
    case "pin_incorrecto":
      return extra.restantes != null && extra.restantes > 0
        ? `PIN incorrecto. Te ${extra.restantes === 1 ? "queda 1 intento" : `quedan ${extra.restantes} intentos`} en este equipo.`
        : "PIN incorrecto.";
    case "pin_bloqueado":
      return "Tu PIN quedó bloqueado 10 minutos en este equipo.";
    case "pin_bloqueo_total":
      return "Tu PIN está apagado por demasiados intentos. Entra con tu teléfono y desbloquéalo en Configuración.";
  }
}
