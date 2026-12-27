/**
 * Programación quirúrgica oficial del hospital (maqueta aprobada por Ángel el 22-dic;
 * docs/especificacion/quirofano-colegiada-mesa.md). La base decide qué va (`app.oficial_filas`), qué
 * se libera cada día (`app.oficial_paquete`), qué cambió contra la copia liberada y quién puede; aquí
 * solo se agrupa y se pone en llano, igual para la pantalla y el papel. Sin Next ni React.
 */
import type { AlergiasQx } from "../alergias";
import { paredEnZona } from "@/lib/dominio/fechas";
import { textoQuedan } from "./suma";
import { diaCorto } from "./textos";
import type { Turno } from "./tipos";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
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
];
const MESES_CORTOS = MESES.map((m) => m.slice(0, 3));

const fechaUTC = (f: string) => {
  const [a, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const sumarDias = (f: string, n: number) =>
  new Date(fechaUTC(f).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** «Lunes 11 de enero». */
export function diaLargo(fecha: string): string {
  const d = fechaUTC(fecha);
  const t = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** «11–17 ene» (o «28 dic – 3 ene»). */
export function semanaCorta(lunes: string): string {
  const a = fechaUTC(lunes);
  const b = fechaUTC(sumarDias(lunes, 6));
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${MESES_CORTOS[b.getUTCMonth()]}`
    : `${a.getUTCDate()} ${MESES_CORTOS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MESES_CORTOS[b.getUTCMonth()]}`;
}

/** «1 h 30» · «45 min». */
export const tiempoDeSala = (min: number) => textoQuedan(min);

/* ── Lo que manda la base ─────────────────────────────────────────────────── */

export interface FilaOficial {
  /** Sigue a la cirugía aunque se quite de la mesa y se vuelva a poner. */
  clave: string;
  programacionId: string;
  salaId: string;
  sala: string;
  /** Siglas del servicio dueño, en las salas propias. */
  propiaDe: string | null;
  /** null: fuera de turno. */
  turno: Turno | null;
  /** «07:30–14:00». */
  horarioTurno: string | null;
  inicio: string;
  /** El último minuto («09:59»). */
  fin: string;
  servicio: string;
  /** «Cama 218» o «Externo». */
  procedencia: string | null;
  paciente: string | null;
  nss: string | null;
  agregado: string | null;
  edad: number | null;
  sexo: string | null;
  cie10: string | null;
  diagnostico: string | null;
  cie9: string | null;
  procedimiento: string | null;
  cirujano: string | null;
  anestesiologo: string | null;
  /** Lo que va en blanco («cirujano», «CIE-10», «cama»…). Solo en lo de hoy, no en las copias. */
  faltan?: string[];
  /** Desde la versión 2: qué cambió contra la anterior. */
  marca?: { tipo: "nueva" | "cambio" | "quitada"; de?: string | null; a?: string | null };
  /** Solo en la pantalla y en las del servicio de quien mira; la hoja y el enlace no las llevan. */
  alergias?: AlergiasQx;
}

export interface CambioOficial {
  clave: string;
  programacionId: string;
  tipo: "nueva" | "cambio" | "quitada";
  paciente: string | null;
  de: string | null;
  a: string | null;
}

export interface VersionOficial {
  version: number;
  en: string;
  por: string;
  cambios: number;
}

export interface DiaOficial {
  fecha: string;
  festivo: string | null;
  /** Todavía no se libera y ya se puede. */
  liberable: boolean;
  filas: FilaOficial[];
  /** De la última a la primera. */
  versiones: VersionOficial[];
  cambios: CambioOficial[];
}

export interface LecturaOficial {
  hospital: string;
  zona: string;
  ahora: string;
  hoy: string;
  /** El día que se pidió (o el primero de lo que toca). */
  dia: string;
  /** «14:00». */
  horaDeLiberar: string;
  /** Hoy ya pasó la hora de liberar. */
  yaEsHora: boolean;
  /** Lo que se libera hoy, junto. */
  paquete: string[];
  /** La jornada acumulada de la semana a la vista. */
  jornada: string[];
  /** Nombres ya usados, para elegir de un toque. */
  anestesiologos: string[];
  dias: DiaOficial[];
}

/** Un día como sale en papel: la copia de una versión o, sin versión, el borrador. */
export interface PapelDia {
  fecha: string;
  hospital: string;
  festivo: string | null;
  acumulada: boolean;
  version: number | null;
  /** Cuándo se liberó (o cuándo se sacó el borrador). */
  en: string;
  por: string | null;
  cambios: number;
  filas: FilaOficial[];
}
export interface PapelOficial {
  zona: string;
  dias: PapelDia[];
}

/* ── En llano ─────────────────────────────────────────────────────────────── */

export const contar = (n: number, uno: string, varios = `${uno}s`) =>
  `${n} ${n === 1 ? uno : varios}`;
const esFinDeSemana = (fecha: string) => [0, 6].includes(fechaUTC(fecha).getUTCDay());

const TURNOS_DE_SEMANA = {
  matutino: "Matutino",
  vespertino: "Vespertino",
  nocturno: "Nocturno",
} as const;
const TURNOS_ACUMULADA = { matutino: "Mañana", vespertino: "Tarde", nocturno: "Noche" } as const;
/** Matutino… entre semana; Mañana, Tarde y Noche en sábado y domingo. */
export const turnoOficial = (fecha: string, turno: Turno | null): string =>
  turno ? (esFinDeSemana(fecha) ? TURNOS_ACUMULADA : TURNOS_DE_SEMANA)[turno] : "Fuera de turno";

/** «jue 14 ene». */
export const diaMes = (fecha: string) =>
  `${diaCorto(fecha)} ${MESES_CORTOS[fechaUTC(fecha).getUTCMonth()]}`;

/** «mié 13 ene, 14:04», en la zona de la unidad. */
export function momentoOficial(instante: string, zona?: string | null): string {
  const p = paredEnZona(new Date(instante), zona);
  return `${diaMes(p.slice(0, 10))}, ${p.slice(11, 16)}`;
}

/** «sáb 16 – lun 18 ene» · «sáb 30 ene – mar 2 feb» · «jue 14 ene». */
export function rangoDias(dias: readonly string[]): string {
  const a = dias[0];
  const b = dias.at(-1);
  if (!a || !b) return "";
  if (a === b) return diaMes(a);
  return `${a.slice(0, 7) === b.slice(0, 7) ? diaCorto(a) : diaMes(a)} – ${diaMes(b)}`;
}

/** «9902 33 0398». */
export const nssOficial = (nss: string | null) =>
  nss ? nss.replace(/^(\d{4})(\d{2})(\d{4})/, "$1 $2 $3") : "";

export interface GrupoOficial {
  llave: string;
  salaId: string;
  sala: string;
  propiaDe: string | null;
  turno: Turno | null;
  horarioTurno: string | null;
  filas: FilaOficial[];
}

/** Por sala y turno, en el orden de la base. */
export function gruposOficial(filas: readonly FilaOficial[]): GrupoOficial[] {
  const g: GrupoOficial[] = [];
  for (const f of filas) {
    const llave = `${f.salaId}|${f.turno ?? ""}`;
    const u = g.at(-1);
    if (u?.llave === llave) u.filas.push(f);
    else
      g.push({
        llave,
        salaId: f.salaId,
        sala: f.sala,
        propiaDe: f.propiaDe,
        turno: f.turno,
        horarioTurno: f.horarioTurno,
        filas: [f],
      });
  }
  return g;
}

/** El anestesiólogo del grupo: el de todas, «Dra. X (2 de 3)», «Varios» o vacío. */
export function anestesiologoDeGrupo(g: Pick<GrupoOficial, "filas">): string {
  const con = g.filas.filter((f) => f.anestesiologo);
  const nombres = [...new Set(con.map((f) => f.anestesiologo))];
  if (!nombres.length) return "";
  if (nombres.length > 1) return "Varios";
  return con.length === g.filas.length
    ? nombres[0]!
    : `${nombres[0]} (${con.length} de ${g.filas.length})`;
}

/** Las que siguen en la programación (sin las tachadas de una versión). */
export const vigentes = (filas: readonly FilaOficial[]) =>
  filas.filter((f) => f.marca?.tipo !== "quitada");

/** Lo que falta, con sus cirugías: «cirujano» → 2, de más a menos. */
export function faltantes(
  dias: readonly Pick<DiaOficial, "fecha" | "filas">[],
): { que: string; filas: { fecha: string; fila: FilaOficial }[] }[] {
  const m = new Map<string, { fecha: string; fila: FilaOficial }[]>();
  for (const d of dias)
    for (const fila of d.filas)
      for (const q of fila.faltan ?? []) {
        if (!m.has(q)) m.set(q, []);
        m.get(q)!.push({ fecha: d.fecha, fila });
      }
  return [...m]
    .map(([que, filas]) => ({ que, filas }))
    .sort((a, b) => b.filas.length - a.filas.length);
}

/* ── Qué se puede hacer con el día elegido ────────────────────────────────── */

export interface SituacionOficial {
  /** Los días que van juntos: el paquete si el elegido está en él; si no, solo ese. */
  ambito: DiaOficial[];
  enPaquete: boolean;
  /** Los que se liberan con el toque. */
  porLiberar: string[];
  /** Los que ya cambiaron contra su copia. */
  conCambios: DiaOficial[];
  liberada: boolean;
  /** «Se libera hoy a las 14:00». */
  espera: boolean;
}

export function situacionOficial(l: LecturaOficial, fecha: string): SituacionOficial {
  const enPaquete = l.paquete.includes(fecha);
  const juntos = enPaquete ? l.paquete : [fecha];
  const ambito = l.dias.filter((d) => juntos.includes(d.fecha));
  const liberada = ambito.length > 0 && ambito.every((d) => d.versiones.length > 0);
  const porLiberar = ambito.filter((d) => d.liberable).map((d) => d.fecha);
  return {
    ambito,
    enPaquete,
    liberada,
    porLiberar,
    conCambios: ambito.filter((d) => d.cambios.length > 0),
    espera: enPaquete && !liberada && !porLiberar.length && !l.yaEsHora,
  };
}

/** De lunes a domingo, la semana de ese día. */
export function semanaDe(fecha: string): string[] {
  const lunes = sumarDias(fecha, -((fechaUTC(fecha).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
}

/** La tira de siete días: la semana del elegido o, si el paquete se pasa de ella, desde hoy. */
export function tiraOficial(l: LecturaOficial, fecha: string): string[] {
  const ultimo = l.paquete.at(-1);
  if (l.paquete.includes(fecha) && ultimo && ultimo > semanaDe(l.hoy)[6])
    return Array.from({ length: Math.max(7, l.paquete.length + 1) }, (_, i) =>
      sumarDias(l.hoy, i),
    ).slice(-7);
  return semanaDe(fecha);
}

export type AlcanceOficial = "dia" | "jornada" | "semana";

/** Día, jornada acumulada o semana completa, con sus fechas. */
export function alcancesOficial(
  l: LecturaOficial,
  fecha: string,
): { alcance: AlcanceOficial; titulo: string; dias: string[] }[] {
  return [
    { alcance: "dia", titulo: diaLargo(fecha), dias: [fecha] },
    ...(l.jornada.length
      ? [{ alcance: "jornada" as const, titulo: "Jornada acumulada", dias: l.jornada }]
      : []),
    {
      alcance: "semana",
      titulo: "Semana completa",
      dias: semanaDe(fecha),
    },
  ];
}

/** Nombre del PDF: «programacion-oficial-2027-01-16-a-2027-01-18.pdf» (o «…-v2.pdf»). */
export function archivoOficial(dias: readonly string[], version?: number | null): string {
  const a = dias[0] ?? "";
  const b = dias.at(-1) ?? a;
  return `programacion-oficial-${a}${b !== a ? `-a-${b}` : ""}${version ? `-v${version}` : ""}.pdf`;
}

/** La hora de liberar, en la zona de la unidad (la regla la aplica la base; aquí, para refrescar). */
export const HORA_DE_LIBERAR = "14:00";

/** Milisegundos hasta la próxima hora de liberar en esa zona (un poco después, ya con la base al día). */
export function msHastaLiberar(ahora: Date, zona?: string | null): number {
  const [h, m, s] = paredEnZona(ahora, zona).slice(11, 19).split(":").map(Number);
  const [hh, mm] = HORA_DE_LIBERAR.split(":").map(Number);
  const falta = hh * 3600 + mm * 60 - (h * 3600 + m * 60 + s);
  return (falta > 0 ? falta : falta + 86_400) * 1000 + 1500;
}
