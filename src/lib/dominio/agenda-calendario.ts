/**
 * El Calendario del servicio (fase 11): cómo se acomoda en Día, Semana y Mes lo que ya leyó la base
 * (`Agenda` de la 1409, más cirugías y festivos del tablero). Puro: sin React ni red. Fechas
 * «AAAA-MM-DD» y minutos del día, siempre del hospital. Solo enseña: no decide ni guarda nada.
 */
import { nombreCorto } from "@/lib/acceso/nombres";
import type { NombreIcono } from "./iconos";
import {
  TIPOS_EVENTO_AGENDA,
  type Agenda,
  type AusenciaAgenda,
  type DecisionR1,
  type EventoAgenda,
  type FechasSinVacaciones,
  type GuardiaAgenda,
} from "./agenda";
import { textoAusencia } from "./plantilla";
import {
  diaSemana,
  DIAS_SEMANA_CORTOS,
  diasEntre,
  esFecha,
  inicioDeMes,
  lunesDe,
  mayuscula,
  MESES,
  sumarDias,
  sumarMeses,
  tituloMes,
} from "./quirofano/dia";
import { esDiaHabil } from "./quirofano/dias-habiles";

// ── Lo que se enseña ────────────────────────────────────────────────────────────────────────────

/** Una cirugía del servicio: solo lo que el calendario enseña (sin el nombre del paciente). */
export interface CirugiaCalendario {
  id: string;
  cirugiaId: string;
  /** Su día quirúrgico: la de la 01:00 es del día anterior, con `inicio` de 1440 o más. */
  dia: string;
  inicio: number;
  duracion: number;
  sala: string;
  /** Falso: está en una sala de la colegiada y se cambia en la mesa. */
  salaPropia: boolean;
  estado: "programada" | "propuesta" | "realizada";
  cirujanoId: string | null;
  cirujano: string;
  procedimiento: string;
  /** «Cama 302», «Consulta externa» o «Urgencia». */
  referencia: string;
}

export interface Calendario {
  agenda: Agenda;
  /** Suplentes que no son del servicio: solo entran en las ausencias que suplen. */
  deFuera?: string[];
  /** Nulo: no se pudieron leer las cirugías ni los festivos. */
  quirofano: {
    cirugias: CirugiaCalendario[];
    festivos: Record<string, string>;
    /** Las salas del servicio, en su orden. */
    salas: string[];
  } | null;
}

export type VistaCalendario = "dia" | "semana" | "mes";
export const VISTAS_CALENDARIO: { valor: VistaCalendario; etiqueta: string }[] = [
  { valor: "dia", etiqueta: "Día" },
  { valor: "semana", etiqueta: "Semana" },
  { valor: "mes", etiqueta: "Mes" },
];

export type CapaCalendario = "festivos" | "eventos" | "guardias" | "cirugias" | "ausencias";
export const CAPAS_CALENDARIO: {
  clave: CapaCalendario;
  etiqueta: string;
  icono: NombreIcono;
  color: "gris" | "morado" | "indigo" | "azul" | "turquesa";
}[] = [
  { clave: "festivos", etiqueta: "Festivos", icono: "bandera", color: "gris" },
  { clave: "eventos", etiqueta: "Eventos", icono: "personas", color: "morado" },
  { clave: "guardias", etiqueta: "Guardias", icono: "portapapeles", color: "indigo" },
  { clave: "cirugias", etiqueta: "Cirugías", icono: "bisturi", color: "azul" },
  { clave: "ausencias", etiqueta: "Ausencias", icono: "calendario", color: "turquesa" },
];
export type Capas = Record<CapaCalendario, boolean>;
export const TODAS_LAS_CAPAS: Capas = {
  festivos: true,
  eventos: true,
  guardias: true,
  cirugias: true,
  ausencias: true,
};

/** Quién mira, y qué día y minuto es en el hospital. */
export interface Mirada {
  esJefe: boolean;
  hoy: string;
  /** Nulo mientras no se sabe (al hidratar): cuenta como las 00:00. */
  minuto: number | null;
}

// ── Periodos ────────────────────────────────────────────────────────────────────────────────────

export const vistaValida = (v: unknown): VistaCalendario | null =>
  v === "dia" || v === "semana" || v === "mes" ? v : null;

/** Una fecha de la dirección: nula si no es un día de verdad. */
export const fechaValida = (v: unknown): string | null =>
  typeof v === "string" && esFecha(v) ? v : null;

/** Los lunes de las semanas que tocan el mes. */
export function semanasDelMes(fecha: string): string[] {
  const ultimo = sumarDias(sumarMeses(inicioDeMes(fecha), 1), -1);
  const lunes: string[] = [];
  for (let l = lunesDe(inicioDeMes(fecha)); l <= ultimo; l = sumarDias(l, 7)) lunes.push(l);
  return lunes;
}

export const diasDeLaSemana = (lunes: string): string[] =>
  Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));

/** Lo que se lee de una vez: las semanas completas del mes. Día y Semana caben ahí. */
export function periodoDeLectura(fecha: string): { desde: string; hasta: string } {
  const lunes = semanasDelMes(fecha);
  return { desde: lunes[0], hasta: sumarDias(lunes[lunes.length - 1], 6) };
}

/** Lo que ocupa una vista en pantalla. */
export function periodoDeVista(
  vista: VistaCalendario,
  fecha: string,
): { desde: string; hasta: string } {
  if (vista === "dia") return { desde: fecha, hasta: fecha };
  if (vista === "semana") return { desde: lunesDe(fecha), hasta: sumarDias(lunesDe(fecha), 6) };
  return periodoDeLectura(fecha);
}

/** La fecha tras ‹ o ›. En Mes cae en el día 1: el mismo día puede no existir en el otro mes. */
export function moverFecha(vista: VistaCalendario, fecha: string, pasos: 1 | -1): string {
  if (vista === "dia") return sumarDias(fecha, pasos);
  if (vista === "semana") return sumarDias(fecha, 7 * pasos);
  return sumarMeses(inicioDeMes(fecha), pasos);
}

// ── Textos ──────────────────────────────────────────────────────────────────────────────────────

const mesCorto = (fecha: string) => MESES[Number(fecha.slice(5, 7)) - 1].slice(0, 3);
const numero = (fecha: string) => Number(fecha.slice(8, 10));
/** «21 dic». */
export const diaYMes = (fecha: string) => `${numero(fecha)} ${mesCorto(fecha)}`;

/** En una guardia que ya pasó, de quien llegó después. */
export const entroALaGuardia = (desde: string) => `Entró a la guardia el ${diaYMes(desde)}`;
/** «lun 21 dic». */
export const conDia = (fecha: string) =>
  `${DIAS_SEMANA_CORTOS[diaSemana(fecha)]} ${diaYMes(fecha)}`;

/** «del 21 al 31 dic», «del 28 dic al 3 ene» o «solo el 21 dic». */
export function textoDelAl(desde: string, hasta: string): string {
  if (desde === hasta) return `solo el ${diaYMes(desde)}`;
  return desde.slice(0, 7) === hasta.slice(0, 7)
    ? `del ${numero(desde)} al ${diaYMes(hasta)}`
    : `del ${diaYMes(desde)} al ${diaYMes(hasta)}`;
}

/** «Diciembre 2026», «21 al 27 dic 2026», «28 dic al 3 ene 2027» o «Sáb 26 dic 2026». */
export function tituloPeriodo(vista: VistaCalendario, fecha: string): string {
  if (vista === "mes") return tituloMes(fecha);
  if (vista === "dia") return `${mayuscula(conDia(fecha))} ${fecha.slice(0, 4)}`;
  const a = lunesDe(fecha);
  const b = sumarDias(a, 6);
  const inicio = a.slice(0, 7) === b.slice(0, 7) ? numero(a) : diaYMes(a);
  return `${inicio} al ${diaYMes(b)} ${b.slice(0, 4)}`;
}

/** «07:30». Pasada la medianoche sigue siendo la hora del reloj: 1500 → «01:00». */
export const textoMinuto = (minuto: number): string =>
  `${String(Math.floor(minuto / 60) % 24).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`;

const minutoDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/**
 * El nombre que cabe en una pastilla: «Dra. Ficción» con título; sin él, nombre y primer apellido
 * (con cuatro palabras, la tercera), para no confundir a dos residentes que se llaman igual.
 */
export function nombreBreve(nombre: string): string {
  if (/^(dra?|enf)\.?\s/i.test(nombre.trim())) return nombreCorto(nombre);
  const p = nombre.trim().split(/\s+/);
  return [p[0], p.length > 3 ? p[2] : p[1]].filter(Boolean).join(" ");
}

export const juntar = (nombres: readonly string[]): string =>
  nombres.length < 2
    ? nombres.join("")
    : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;

const NOMBRE_EVENTO: Partial<Record<EventoAgenda["tipo"], string>> = {
  sesion: "Sesión del servicio",
  clase: "Clase de residentes",
};

/** El nombre completo de un evento; `corto`, el que cabe en una pastilla. */
export function nombreEvento(e: Pick<EventoAgenda, "tipo" | "nombre">, corto = false): string {
  return (
    e.nombre?.trim() || ((corto ? undefined : NOMBRE_EVENTO[e.tipo]) ?? TIPOS_EVENTO_AGENDA[e.tipo])
  );
}

/** El motivo solo llega al jefe y a la propia persona: los demás leen «Ausente». */
export const motivoAusencia = (a: Pick<AusenciaAgenda, "tipo">): string =>
  a.tipo ? textoAusencia(a.tipo) : "Ausente";

export const textoCirugias = (n: number): string => `${n} ${n === 1 ? "cirugía" : "cirugías"}`;

/** ¿Ya pasó su hora de terminar? La de la 01:00 es del día quirúrgico anterior: al dar las 00:00 aún no empieza. */
const yaTermino = (
  c: Pick<CirugiaCalendario, "dia" | "inicio" | "duracion">,
  { hoy, minuto }: Pick<Mirada, "hoy" | "minuto">,
): boolean => diasEntre(c.dia, hoy) * 1440 + (minuto ?? 0) >= c.inicio + c.duracion;

/** Lo que dice el estado de una cirugía. La de un día pasado que nadie cerró no se da por hecha. */
export function estadoCirugia(
  c: Pick<CirugiaCalendario, "estado" | "dia" | "inicio" | "duracion">,
  mirada: Pick<Mirada, "hoy" | "minuto">,
): { texto: string; clase: "realizada" | "programada" | "tentativa" | "sin-cerrar" } {
  if (c.estado === "realizada") return { texto: "Realizada", clase: "realizada" };
  if (c.estado === "propuesta") return { texto: "Tentativa", clase: "tentativa" };
  if (c.dia < mirada.hoy && yaTermino(c, mirada))
    return { texto: "Sin cerrar", clase: "sin-cerrar" };
  return { texto: "Por operar", clase: "programada" };
}

// ── Lo de cada día ──────────────────────────────────────────────────────────────────────────────

const toca = (x: { desde: string; hasta: string }, dia: string) => dia >= x.desde && dia <= x.hasta;

/** Un médico de base sin suplente, mientras no haya terminado. Solo lo ve el jefe. */
export const sinSuplente = (a: AusenciaAgenda, { esJefe, hoy }: Mirada): boolean =>
  esJefe && a.persona.tipo !== "residente" && !a.suplente && a.hasta >= hoy;

/** Los que están en la guardia, con el suplente, y cuántos son sin que falte nadie. */
export function cuentaDeGuardia(g: GuardiaAgenda): { estan: number; total: number } {
  return {
    estan: g.cubren.length + (g.suplente ? 1 : 0),
    total: g.cubren.length + g.faltan.length,
  };
}

/** «Falta: Marea · suple Duna»; vacío si está completa. */
export function textoFaltan(g: GuardiaAgenda): string {
  if (!g.faltan.length) return "";
  const nombres = juntar(g.faltan.map((r) => nombreBreve(r.nombre)));
  return `${g.faltan.length > 1 ? "Faltan" : "Falta"}: ${nombres}${
    g.suplente ? ` · suple ${nombreBreve(g.suplente.nombre)}` : ""
  }`;
}

/** «Queda 1, nadie de R3 o más»: por qué está corta. Vacío si no lo está (o si no es el jefe). */
export function textoCorta(g: GuardiaAgenda, reglas: Agenda["reglas"]): string {
  if (!g.corta) return "";
  const estan = g.suplente ? [...g.cubren, g.suplente] : g.cubren;
  if (!estan.length) return "No queda nadie";
  const alto = reglas?.grado_alto;
  const sinAlto = alto && !estan.some((r) => r.grado !== null && r.grado >= alto);
  return `${estan.length === 1 ? "Queda 1" : `Quedan ${estan.length}`}${
    sinAlto ? `, nadie de ${alto} o más` : ""
  }`;
}

/** Las cirugías por operar de un médico ausente entre esas fechas (solo para el jefe). */
export function cirugiasDelAusente(c: Calendario, a: AusenciaAgenda, mirada: Mirada) {
  return (c.quirofano?.cirugias ?? []).filter(
    (x) => x.cirujanoId === a.persona.id && toca(a, x.dia) && conMedicoAusente(x, c.agenda, mirada),
  );
}

/** Días hábiles de una ausencia; nulo si no se leyeron los festivos de todos sus días. */
export function habilesDe(c: Calendario, a: { desde: string; hasta: string }): number | null {
  if (!c.quirofano || a.desde < c.agenda.desde || a.hasta > c.agenda.hasta) return null;
  const festivos = new Set(Object.keys(c.quirofano.festivos));
  let n = 0;
  for (let d = a.desde; d <= a.hasta; d = sumarDias(d, 1)) if (esDiaHabil(d, festivos)) n++;
  return n;
}

export interface DiaCalendario {
  dia: string;
  festivo: string | null;
  eventos: EventoAgenda[];
  /** Nula: sin capa o sin rol de guardias. */
  guardia: (GuardiaAgenda & { guardia: { id: string; nombre: string } }) | null;
  /** Las de un médico ausente (solo el jefe las distingue). */
  alertas: CirugiaCalendario[];
  cirugias: CirugiaCalendario[];
  ausencias: AusenciaAgenda[];
  sinVacaciones: FechasSinVacaciones[];
  /** El recordatorio de los R1 (15 de febrero), solo para el jefe; `decision` nula, falta decidir. */
  r1: { anio: number; decision: DecisionR1 | null } | null;
}

const porOperar = (c: CirugiaCalendario, mirada: Mirada) =>
  mirada.esJefe && (c.dia >= mirada.hoy || !yaTermino(c, mirada)) && c.estado !== "realizada";

/** ¿El cirujano está ausente ese día y aún no se opera? */
const conMedicoAusente = (c: CirugiaCalendario, agenda: Agenda, mirada: Mirada) =>
  porOperar(c, mirada) &&
  agenda.ausencias.some((a) => a.persona.id === c.cirujanoId && toca(a, c.dia));

/** ¿Es de un suplente de fuera que ese día no suple a nadie? Entonces no tiene acceso. */
export const conMedicoSinAcceso = (
  c: CirugiaCalendario,
  { agenda, deFuera = [] }: Calendario,
  mirada: Mirada,
): boolean =>
  porOperar(c, mirada) &&
  c.cirujanoId !== null &&
  deFuera.includes(c.cirujanoId) &&
  !agenda.ausencias.some((a) => a.suplente?.id === c.cirujanoId && toca(a, c.dia));

/** Un día con las capas encendidas. */
export function diaDelCalendario(
  c: Calendario,
  capas: Capas,
  mirada: Mirada,
  dia: string,
): DiaCalendario {
  const { agenda, quirofano } = c;
  const g = capas.guardias ? agenda.guardias.find((x) => x.dia === dia) : undefined;
  const cirugias = (capas.cirugias ? (quirofano?.cirugias ?? []) : [])
    .filter((x) => x.dia === dia)
    .sort((a, b) => a.inicio - b.inicio || a.sala.localeCompare(b.sala, "es"));
  const alertas = cirugias.filter(
    (x) => conMedicoAusente(x, agenda, mirada) || conMedicoSinAcceso(x, c, mirada),
  );
  return {
    dia,
    festivo: (capas.festivos && quirofano?.festivos[dia]) || null,
    eventos: capas.eventos ? agenda.eventos.filter((e) => e.dia === dia) : [],
    guardia: g?.guardia ? { ...g, guardia: g.guardia } : null,
    alertas,
    cirugias: cirugias.filter((x) => !alertas.includes(x)),
    ausencias: capas.ausencias
      ? agenda.ausencias
          .filter((a) => toca(a, dia))
          .sort((a, b) => Number(esResidente(a)) - Number(esResidente(b)))
      : [],
    sinVacaciones: capas.ausencias ? agenda.sin_vacaciones.filter((f) => toca(f, dia)) : [],
    r1:
      mirada.esJefe && g?.guardia && dia.endsWith("-02-15")
        ? { anio: Number(dia.slice(0, 4)), decision: agenda.r1?.[dia.slice(0, 4)] ?? null }
        : null,
  };
}

const esResidente = (a: AusenciaAgenda) => a.persona.tipo === "residente";

/** ¿No hay nada que enseñar? La guardia sola no cuenta: la hay casi todos los días. */
export const diaVacio = (d: DiaCalendario): boolean =>
  !d.festivo &&
  !d.eventos.length &&
  !d.alertas.length &&
  !d.cirugias.length &&
  !d.ausencias.length &&
  !d.sinVacaciones.length &&
  !d.r1;

// ── Barras de varios días ───────────────────────────────────────────────────────────────────────

export type Barra =
  | { tipo: "ausencia"; ausencia: AusenciaAgenda }
  | { tipo: "sinVacaciones"; fechas: FechasSinVacaciones };

export interface BarraAcomodada {
  barra: Barra;
  /** Columnas de la semana (0 = lunes), las dos incluidas. */
  de: number;
  a: number;
  carril: number;
  /** Viene de la semana anterior o sigue en la otra. */
  viene: boolean;
  sigue: boolean;
}

const tramoDe = (b: Barra) => (b.tipo === "ausencia" ? b.ausencia : b.fechas);

/** Las barras de una semana, cada una en el primer carril libre: antes las fechas sin vacaciones y los médicos. */
export function barrasDeLaSemana(c: Calendario, capas: Capas, lunes: string): BarraAcomodada[] {
  if (!capas.ausencias) return [];
  const domingo = sumarDias(lunes, 6);
  const orden = (b: Barra) =>
    b.tipo === "sinVacaciones" ? 0 : b.ausencia.persona.tipo === "residente" ? 2 : 1;
  const barras: Barra[] = [
    ...c.agenda.sin_vacaciones.map((fechas): Barra => ({ tipo: "sinVacaciones", fechas })),
    ...c.agenda.ausencias.map((ausencia): Barra => ({ tipo: "ausencia", ausencia })),
  ];
  const ocupados: [number, number][][] = [];
  return barras
    .filter((b) => tramoDe(b).hasta >= lunes && tramoDe(b).desde <= domingo)
    .map((barra) => {
      const { desde, hasta } = tramoDe(barra);
      return {
        barra,
        de: Math.max(0, diasEntre(lunes, desde)),
        a: Math.min(6, diasEntre(lunes, hasta)),
        viene: desde < lunes,
        sigue: hasta > domingo,
      };
    })
    .sort((x, y) => orden(x.barra) - orden(y.barra) || x.de - y.de || y.a - x.a)
    .map((b) => {
      let carril = 0;
      while ((ocupados[carril] ??= []).some(([de, a]) => b.de <= a && de <= b.a)) carril++;
      ocupados[carril].push([b.de, b.a]);
      return { ...b, carril };
    });
}

/** En Mes cada celda tiene cinco renglones; las barras usan, a lo más, los tres primeros. */
export const RENGLONES_CELDA = 5;
export const CARRILES_MES = 3;

/**
 * Qué cabe en una celda del mes: el renglón de cada pastilla y cuántas cosas quedan en «+n».
 * `columna`, el día de la semana; `pastillas`, cuántas tiene el día aparte de las barras.
 */
export function renglonesDeCelda(
  barras: readonly BarraAcomodada[],
  columna: number,
  pastillas: number,
): { renglones: number[]; ocultas: number; renglonMas: number | null } {
  const aqui = barras.filter((b) => columna >= b.de && columna <= b.a);
  const ocupados = new Set(aqui.filter((b) => b.carril < CARRILES_MES).map((b) => b.carril));
  const tapadas = aqui.filter((b) => b.carril >= CARRILES_MES).length;
  const libres = Array.from({ length: RENGLONES_CELDA }, (_, i) => i).filter(
    (i) => !ocupados.has(i),
  );
  if (pastillas + tapadas <= libres.length && !tapadas)
    return { renglones: libres.slice(0, pastillas), ocultas: 0, renglonMas: null };
  // El «+n» toma un renglón.
  const caben = Math.min(pastillas, libres.length - 1);
  return {
    renglones: libres.slice(0, caben),
    ocultas: pastillas - caben + tapadas,
    renglonMas: libres[caben],
  };
}

// ── Por hora ────────────────────────────────────────────────────────────────────────────────────

/** De cuánto a cuánto va un evento: «08:00 a 09:30». */
export const horarioEvento = (e: Pick<EventoAgenda, "hora" | "duracion">): string =>
  `${e.hora} a ${textoMinuto(minutoDe(e.hora) + e.duracion)}`;

const FIN_DEL_DIA = 1440;
/** Lo que puede durar uno que empieza a esa hora: cada media hora hasta 12 h, sin pasar de medianoche, más lo que ya duraba. */
export const duracionesDesde = (hora: string, suya: number): number[] =>
  [...new Set([...Array.from({ length: 24 }, (_, i) => (i + 1) * 30), suya])]
    .filter((d) => minutoDe(hora) + d <= FIN_DEL_DIA)
    .sort((a, b) => a - b);

/** «30 min», «1 h», «1 h 30 min». */
export const textoDuracion = (minutos: number): string =>
  [minutos >= 60 ? `${Math.floor(minutos / 60)} h` : "", minutos % 60 ? `${minutos % 60} min` : ""]
    .filter(Boolean)
    .join(" ");

export type EnRejilla =
  | { tipo: "cirugia"; cirugia: CirugiaCalendario; alerta: boolean }
  | { tipo: "evento"; evento: EventoAgenda };

export interface BloqueRejilla {
  item: EnRejilla;
  inicio: number;
  fin: number;
  /** Su lugar entre los que se enciman: columna `columna` de `columnas`. */
  columna: number;
  columnas: number;
}

export function itemsDelDia(d: DiaCalendario): EnRejilla[] {
  return [
    ...d.alertas.map((cirugia): EnRejilla => ({ tipo: "cirugia", cirugia, alerta: true })),
    ...d.cirugias.map((cirugia): EnRejilla => ({ tipo: "cirugia", cirugia, alerta: false })),
    ...d.eventos.map((evento): EnRejilla => ({ tipo: "evento", evento })),
  ];
}

/** Los bloques de una columna; los que se enciman se reparten el ancho. */
export function acomodarPorHora(items: readonly EnRejilla[]): BloqueRejilla[] {
  const bloques = items
    .map((item) => {
      const inicio = item.tipo === "cirugia" ? item.cirugia.inicio : minutoDe(item.evento.hora);
      const dura =
        item.tipo === "cirugia" ? Math.max(15, item.cirugia.duracion) : item.evento.duracion;
      return { item, inicio, fin: inicio + dura, columna: 0, columnas: 1 };
    })
    .sort((a, b) => a.inicio - b.inicio || b.fin - a.fin);
  let grupo: BloqueRejilla[] = [];
  let fines: number[] = [];
  const cerrar = () => grupo.forEach((b) => (b.columnas = fines.length));
  for (const b of bloques) {
    if (grupo.length && b.inicio >= Math.max(...fines)) {
      cerrar();
      grupo = [];
      fines = [];
    }
    const libre = fines.findIndex((f) => f <= b.inicio);
    b.columna = libre < 0 ? fines.length : libre;
    fines[b.columna] = b.fin;
    grupo.push(b);
  }
  cerrar();
  return bloques;
}

/** Las horas de la rejilla: de 07:00 a 20:00, o más si algo cae fuera. */
export function horasDeRejilla(bloques: readonly BloqueRejilla[]): { de: number; a: number } {
  return {
    de: Math.min(7, ...bloques.map((b) => Math.floor(b.inicio / 60))),
    a: Math.max(20, ...bloques.map((b) => Math.ceil(b.fin / 60))),
  };
}

/** Las columnas de Día: las salas del servicio, las otras donde opera ese día y los eventos. */
export function columnasDelDia(
  c: Calendario,
  capas: Capas,
  d: DiaCalendario,
): { titulo: string; items: EnRejilla[] }[] {
  const items = itemsDelDia(d);
  const salas = capas.cirugias
    ? [
        ...new Set([
          ...(c.quirofano?.salas ?? []),
          ...items.flatMap((i) => (i.tipo === "cirugia" ? [i.cirugia.sala] : [])),
        ]),
      ]
    : [];
  return [
    ...salas.map((sala) => ({
      titulo: sala,
      items: items.filter((i) => i.tipo === "cirugia" && i.cirugia.sala === sala),
    })),
    ...(capas.eventos || !salas.length
      ? [{ titulo: "Eventos", items: items.filter((i) => i.tipo === "evento") }]
      : []),
  ];
}
