/**
 * Avisos de la agenda para el jefe (fase 11): qué falta resolver de hoy al fin de la siguiente
 * quincena, y el recordatorio de los R1. Puro: sin React ni red. Solo avisa: no decide ni guarda nada.
 */
import type { AusenciaAgenda, DecisionR1, PersonaAgenda } from "./agenda";
import {
  cirugiasDelAusente,
  conMedicoSinAcceso,
  diaYMes,
  juntar,
  nombreBreve,
  sinSuplente,
  textoCirugias,
  type Calendario,
  type CirugiaCalendario,
  type Mirada,
} from "./agenda-calendario";
import { inicioDeMes, sumarDias, sumarMeses } from "./quirofano/dia";

// ── Recordatorio de los R1 ──────────────────────────────────────────────────────────────────────

export const OPCIONES_R1: { valor: DecisionR1; texto: string }[] = [
  { valor: "rearmar", texto: "Rearmar todas" },
  { valor: "cambiar", texto: "Solo cambiar a quien entra y sale" },
];

/** Los R1 entran el 1 de marzo: se recuerda desde el 15 de febrero. */
export const diaDeR1 = (anio: number) => `${anio}-02-15`;

export const textoR1 = (d: DecisionR1 | null): string =>
  d
    ? `Guardias de marzo: ${d === "rearmar" ? "rearmar todas" : "solo quien entra y sale"}`
    : "Entran los R1 el 1 mar: decide las guardias";

/** El que cabe en una pastilla. */
export const textoR1Corto = (d: DecisionR1 | null): string =>
  d ? (d === "rearmar" ? "Rearmar guardias" : "Cambio de R1") : "Entran los R1";

// ── Lista por resolver ──────────────────────────────────────────────────────────────────────────

/** La quincena que sigue: del 1 al 15 o del 16 al último. */
export function siguienteQuincena(hoy: string): { desde: string; hasta: string } {
  const mes = inicioDeMes(hoy);
  const otro = sumarMeses(mes, 1);
  return Number(hoy.slice(8)) <= 15
    ? { desde: sumarDias(mes, 15), hasta: sumarDias(otro, -1) }
    : { desde: otro, hasta: sumarDias(otro, 14) };
}

/**
 * Lo que se lee para avisar; no depende del mes a la vista. Desde ayer: la cirugía de la 01:00 es del
 * día anterior. Lo demás se cuenta desde hoy.
 */
export const ventanaDeAvisos = (hoy: string) => ({
  desde: sumarDias(hoy, -1),
  hasta: siguienteQuincena(hoy).hasta,
});

export type AvisoAgenda = {
  clave: string;
  /** El primer día que toca: de más cercano a más lejano. */
  dia: string;
  texto: string;
} & (
  | { tipo: "cirugias" | "sin-suplente"; ausencia: AusenciaAgenda }
  | { tipo: "sin-acceso"; persona: PersonaAgenda; hasta: string }
  | { tipo: "guardias"; dias: string[] }
  | { tipo: "r1"; anio: number }
);

/** «el 29 dic», «el 29 y 30 dic», «el 31 dic y 2 ene» o, con cuatro días o más, «desde el 29 dic». */
function textoDias(dias: readonly string[]): string {
  if (dias.length > 3) return `desde el ${diaYMes(dias[0])}`;
  const mismoMes = new Set(dias.map((d) => d.slice(0, 7))).size === 1;
  return `el ${juntar(
    dias.map((d, i) => (mismoMes && i < dias.length - 1 ? `${Number(d.slice(8))}` : diaYMes(d))),
  )}`;
}

const tieneCirugias = (cirugias: readonly CirugiaCalendario[], dias: readonly string[]) =>
  `tiene ${cirugias.length === 1 ? "cirugía" : textoCirugias(cirugias.length)} ${textoDias(dias)}`;

const deCirugias = (a: AvisoAgenda) => Number(a.tipo === "cirugias" || a.tipo === "sin-acceso");

/** Lo que el jefe tiene por resolver: primero las cirugías de un ausente y luego por fecha. */
export function avisosDeLaAgenda(c: Calendario, mirada: Mirada): AvisoAgenda[] {
  const { hoy, esJefe } = mirada;
  if (!esJefe) return [];
  const { agenda } = c;
  const avisos: AvisoAgenda[] = [];
  const quincena = siguienteQuincena(hoy);

  for (const ausencia of agenda.ausencias) {
    const { id, desde, persona } = ausencia;
    const nombre = nombreBreve(persona.nombre);
    const cirugias = cirugiasDelAusente(c, ausencia, mirada);
    if (cirugias.length) {
      const dias = [...new Set(cirugias.map((x) => x.dia))].sort();
      avisos.push({
        tipo: "cirugias",
        clave: `cirugias-${id}`,
        dia: dias[0],
        ausencia,
        texto: `${nombre} está ausente y ${tieneCirugias(cirugias, dias)}`,
      });
    }
    if (sinSuplente(ausencia, mirada))
      avisos.push({
        tipo: "sin-suplente",
        clave: `suplente-${id}`,
        dia: desde,
        ausencia,
        texto:
          desde <= hoy
            ? `${nombre} está ausente, sin suplente`
            : desde >= quincena.desde
              ? `La siguiente quincena sale ${nombre}, sin suplente`
              : `${nombre} sale el ${diaYMes(desde)}, sin suplente`,
      });
  }

  // Suplentes de fuera con cirugías en días que no entran.
  const sinAcceso = new Map<string, CirugiaCalendario[]>();
  for (const x of c.quirofano?.cirugias ?? [])
    if (x.cirujanoId && conMedicoSinAcceso(x, c, mirada))
      sinAcceso.set(x.cirujanoId, [...(sinAcceso.get(x.cirujanoId) ?? []), x]);
  for (const [id, cirugias] of sinAcceso) {
    const dias = [...new Set(cirugias.map((x) => x.dia))].sort();
    const nombre = cirugias[0].cirujano ?? "El suplente";
    avisos.push({
      tipo: "sin-acceso",
      clave: `sin-acceso-${id}`,
      dia: dias[0],
      hasta: dias[dias.length - 1],
      persona: { id, nombre },
      texto: `${nombreBreve(nombre)} ya no tiene acceso y ${tieneCirugias(cirugias, dias)}`,
    });
  }

  const cortas = agenda.guardias
    .filter((g) => g.corta && g.faltan.length && g.dia >= hoy)
    .map((g) => g.dia)
    .sort();
  if (cortas.length)
    avisos.push({
      tipo: "guardias",
      clave: "guardias",
      dia: cortas[0],
      dias: cortas,
      texto:
        cortas.length === 1
          ? `Falta gente en la guardia del ${diaYMes(cortas[0])}`
          : `Falta gente en ${cortas.length} guardias, desde el ${diaYMes(cortas[0])}`,
    });

  const anio = Number(hoy.slice(0, 4));
  if (
    hoy >= diaDeR1(anio) &&
    hoy <= `${anio}-03-01` &&
    !agenda.r1?.[anio] &&
    agenda.guardias.some((g) => g.guardia)
  )
    avisos.push({ tipo: "r1", clave: "r1", dia: diaDeR1(anio), anio, texto: textoR1(null) });

  return avisos.sort((a, b) => deCirugias(b) - deCirugias(a) || a.dia.localeCompare(b.dia));
}
