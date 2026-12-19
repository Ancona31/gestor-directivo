/**
 * Programación oficial de la semana (mesa-decisiones §13): por día → sala → turno, con horario
 * (minuto 59), servicio (siglas), paciente, código + complemento, cirujano y tiempo de sala. Solo
 * lo confirmado y lo extemporáneo autorizado (lo decide la base, `app.mesa_oficial`). Aquí solo se
 * agrupa y se pone en llano, igual para la vista previa y el PDF. Sin Next ni React.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { abrevTurno, jornadaDe } from "./horario";
import { textoQuedan } from "./suma";
import { diaCorto } from "./textos";
import type { FilaOficial, OficialMesa } from "./tipos";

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

/** «jue 7 ene · 14:10» de un instante en la zona de la unidad. */
export function momentoCorto(instante: string, zona?: string | null): string {
  if (!instante) return "";
  const p = paredEnZona(new Date(instante), zona);
  const d = fechaUTC(p.slice(0, 10));
  return `${diaCorto(p.slice(0, 10))} ${MESES_CORTOS[d.getUTCMonth()]} · ${p.slice(11, 16)}`;
}

/** TM / TV / TN entre semana; Mañana / Tarde / Noche en sábado y domingo. */
export const turnoOficial = (f: Pick<FilaOficial, "fecha" | "turno">) =>
  abrevTurno(f.turno, jornadaDe(f.fecha));

/** «1 h 30» · «45 min». */
export const tiempoDeSala = (min: number) => textoQuedan(min);

export interface DiaOficial {
  fecha: string;
  titulo: string;
  filas: FilaOficial[];
}

/** Las filas por día (en el orden que da la base: día, sala, turno, hora). */
export function diasOficial(o: Pick<OficialMesa, "filas">): DiaOficial[] {
  const dias: DiaOficial[] = [];
  for (const f of o.filas) {
    let d = dias.at(-1);
    if (!d || d.fecha !== f.fecha) {
      d = { fecha: f.fecha, titulo: diaLargo(f.fecha), filas: [] };
      dias.push(d);
    }
    d.filas.push(f);
  }
  return dias;
}

/** «Paciente Prueba Uno · NSS 12345678903» (o lo que haya). */
export function pacienteOficial(f: Pick<FilaOficial, "paciente" | "nss">): string {
  return [f.paciente ?? "—", f.nss ? `NSS ${f.nss}` : null].filter(Boolean).join(" · ");
}

/** Código + complemento («51.23 CPL»), nunca el nombre del catálogo. */
export function procedimientoOficial(f: Pick<FilaOficial, "codigo" | "complemento">): string {
  return [f.codigo, f.complemento].filter(Boolean).join(" ") || "—";
}

export interface EstadoImpresion {
  /** «Última impresión: jue 7 ene · 14:10» o «Sin imprimir». */
  titulo: string;
  /** «2 cambios autorizados desde entonces» / «Sin cambios desde entonces» / «Todavía no se imprime». */
  detalle: string;
  /** Al imprimir sale una versión nueva (o la primera). */
  nueva: boolean;
  /** Ya se imprimió alguna vez. */
  impresa: boolean;
}

export function estadoImpresion(
  o: Pick<OficialMesa, "ultimaImpresion" | "cambiosDesde" | "zona">,
): EstadoImpresion {
  const u = o.ultimaImpresion;
  if (!u)
    return {
      titulo: "Sin imprimir",
      detalle: "Todavía no se imprime",
      nueva: true,
      impresa: false,
    };
  const n = o.cambiosDesde;
  return {
    titulo: `Última impresión: ${momentoCorto(u.en, o.zona)}${u.por ? ` · ${u.por}` : ""}`,
    detalle:
      n > 0
        ? `${n} ${n === 1 ? "cambio autorizado" : "cambios autorizados"} desde entonces`
        : "Sin cambios desde entonces",
    nueva: n > 0,
    impresa: true,
  };
}

/** Nombre del PDF: «programacion-oficial-2027-01-11.pdf». */
export const archivoOficial = (lunes: string) => `programacion-oficial-${lunes}.pdf`;
