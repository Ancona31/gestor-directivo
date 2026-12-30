/**
 * Capturar en la agenda del servicio (fase 11): lo que la hoja calcula mientras se escribe, con los
 * meses que ya se leyeron. Puro: sin React ni red. Es ayuda para decidir; la regla que manda es la de
 * la base. Fechas «AAAA-MM-DD» del hospital.
 */
import type {
  AusenciaAgenda,
  DatosAusenciaAgenda,
  GuardiaAgenda,
  ReglasResidentes,
  ResidenteAgenda,
  SuplenteDeFuera,
  SuplentesDeGuardia,
  DatosEvento,
} from "./agenda";
import { TIPOS_EVENTO_AGENDA } from "./agenda";
import type { FechasSinVacaciones } from "./agenda";
import {
  conDia,
  horarioEvento,
  nombreEvento,
  textoDuracion,
  type Calendario,
  type CirugiaCalendario,
} from "./agenda-calendario";
import { textoAusencia } from "./plantilla";
import { esFinDeSemana, inicioDeMes, sumarDias, sumarMeses } from "./quirofano/dia";
import { festivosDeFabrica } from "./quirofano/festivos";
import { destinosDeTurno } from "./quirofano/mi-servicio/destinos";
import { claveDestino } from "./quirofano/mi-servicio/filas";
import type { LecturaMiServicio, LugarMs } from "./quirofano/mi-servicio/tipos";
import type { Turno } from "./quirofano/mesa/tipos";

// ── Personas ────────────────────────────────────────────────────────────────────────────────────

export interface PersonaCaptura {
  id: string;
  nombre: string;
  tipo: "jefe" | "medico_base" | "residente";
  grado: string | null;
  /** Primer y último día de su rotación; sin ellos, siempre está. */
  desde?: string | null;
  hasta?: string | null;
  /** No es del servicio: solo entra en las ausencias que suple. */
  deFuera?: boolean;
}

export interface ParaCapturar {
  /** Activas, por nombre. */
  personas: PersonaCaptura[];
  /** Las últimas a quienes se les puso una ausencia. */
  recientes: string[];
  /** Vacaciones desde el año pasado, para contar los periodos. */
  vacaciones: { id: string; persona: string; desde: string }[];
  /** Días de quirófano de cada quien (1 = lunes … 7 = domingo). */
  quirofano: Record<string, number[]>;
}

export const esResidente = (p: Pick<PersonaCaptura, "tipo">) => p.tipo === "residente";

const llano = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const porGrado = <T extends { grado: string | null; nombre: string }>(a: T, b: T) =>
  (b.grado ?? "").localeCompare(a.grado ?? "") || a.nombre.localeCompare(b.nombre, "es");

/** A quién elegir: con texto, los que lo llevan en el nombre; sin él, recientes, médicos y residentes. */
export function personasParaElegir(
  { personas: todas, recientes }: ParaCapturar,
  texto: string,
): { titulo: string | null; personas: PersonaCaptura[] }[] {
  const personas = todas.filter((p) => !p.deFuera);
  const q = llano(texto.trim());
  if (q) return [{ titulo: null, personas: personas.filter((p) => llano(p.nombre).includes(q)) }];
  const ultimas = recientes.flatMap((id) => personas.filter((p) => p.id === id));
  const resto = personas.filter((p) => !recientes.includes(p.id));
  return [
    { titulo: "Recientes", personas: ultimas },
    { titulo: "Médicos de base", personas: resto.filter((p) => !esResidente(p)) },
    { titulo: "Residentes", personas: resto.filter(esResidente).sort(porGrado) },
  ].filter((g) => g.personas.length);
}

/** Cuántos periodos de vacaciones llevaría ese año con este. */
export const periodoDelAnio = (
  { vacaciones }: ParaCapturar,
  persona: string,
  desde: string,
  menos: string | null = null,
): number =>
  1 +
  vacaciones.filter(
    (v) => v.persona === persona && v.id !== menos && v.desde.slice(0, 4) === desde.slice(0, 4),
  ).length;

const ORDINALES = ["primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo"];
export const ordinal = (n: number): string => ORDINALES[n - 1] ?? `${n}.º`;

// ── Lo leído ────────────────────────────────────────────────────────────────────────────────────

/** Los meses leídos, juntos. */
export interface Leido {
  hoy: string;
  /** Los meses completos que ya están («AAAA-MM-01»). */
  meses: ReadonlySet<string>;
  /** Falta saber de cirugías o festivos en alguno. */
  sinQuirofano: boolean;
  guardias: ReadonlyMap<string, GuardiaAgenda>;
  ausencias: AusenciaAgenda[];
  sinVacaciones: FechasSinVacaciones[];
  cirugias: CirugiaCalendario[];
  /** Los de los días leídos; de los demás se usan los de fábrica. */
  festivos: Record<string, string>;
  dias: ReadonlySet<string>;
  reglas: ReglasResidentes;
}

const DE_FABRICA: ReglasResidentes = {
  periodos: 2,
  dias_periodo: 10,
  minimo_guardia: 2,
  grado_alto: "R3",
};

const unicos = <T extends { id: string }>(lista: T[]): T[] => [
  ...new Map(lista.map((x) => [x.id, x])).values(),
];

/** Junta lecturas; en lo repetido manda la última. */
export function juntarLeido(lecturas: readonly Calendario[]): Leido {
  const dias = new Set<string>();
  const meses = new Set<string>();
  for (const { agenda } of lecturas) {
    for (let d = agenda.desde; d <= agenda.hasta; d = sumarDias(d, 1)) dias.add(d);
    for (let m = inicioDeMes(agenda.desde); m <= agenda.hasta; m = sumarMeses(m, 1))
      if (m >= agenda.desde && sumarDias(sumarMeses(m, 1), -1) <= agenda.hasta) meses.add(m);
  }
  const ultima = lecturas.at(-1)?.agenda;
  return {
    hoy: ultima?.hoy ?? "",
    meses,
    sinQuirofano: lecturas.some((l) => !l.quirofano),
    guardias: new Map(lecturas.flatMap((l) => l.agenda.guardias.map((g) => [g.dia, g]))),
    ausencias: unicos(lecturas.flatMap((l) => l.agenda.ausencias)),
    sinVacaciones: unicos(lecturas.flatMap((l) => l.agenda.sin_vacaciones)),
    cirugias: unicos(lecturas.flatMap((l) => l.quirofano?.cirugias ?? [])),
    festivos: Object.assign({}, ...lecturas.map((l) => l.quirofano?.festivos ?? {})),
    dias,
    reglas: ultima?.reglas ?? DE_FABRICA,
  };
}

/** Una ausencia más larga no se revisa completa. */
export const MESES_REVISADOS = 13;

/** Los meses que tocan esas fechas, hasta el tope. */
export function mesesDe(desde: string, hasta: string): string[] {
  const r: string[] = [];
  for (let m = inicioDeMes(desde); m <= hasta && r.length < MESES_REVISADOS; m = sumarMeses(m, 1))
    r.push(m);
  return r;
}

// ── Días hábiles ────────────────────────────────────────────────────────────────────────────────

const fabrica = new Map<string, Map<string, string>>();
function deFabrica(dia: string): string | undefined {
  const anio = dia.slice(0, 4);
  let f = fabrica.get(anio);
  if (!f)
    fabrica.set(
      anio,
      (f = new Map(festivosDeFabrica(Number(anio)).map((x) => [x.fecha, x.nombre]))),
    );
  return f.get(dia);
}

type Festivos = Pick<Leido, "festivos" | "dias" | "sinQuirofano">;

export const festivoDe = (l: Festivos, dia: string): string | null =>
  l.festivos[dia] ?? (l.dias.has(dia) && !l.sinQuirofano ? null : (deFabrica(dia) ?? null));
export const esHabil = (l: Festivos, dia: string) => !esFinDeSemana(dia) && !festivoDe(l, dia);

/** Ese día o el hábil que sigue (o el anterior, con -1). */
export function habilDesde(l: Festivos, dia: string, paso: 1 | -1 = 1): string {
  let d = dia;
  while (!esHabil(l, d)) d = sumarDias(d, paso);
  return d;
}

/** El último día de un periodo de `n` días hábiles que empieza en `desde`. */
export function finDePeriodo(l: Festivos, desde: string, n: number): string {
  let d = habilDesde(l, desde);
  for (let i = 1; i < n; i++) d = habilDesde(l, sumarDias(d, 1));
  return d;
}

export function contarHabiles(l: Festivos, desde: string, hasta: string): number {
  let n = 0;
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (esHabil(l, d)) n++;
  return n;
}

// ── La ausencia que se escribe ──────────────────────────────────────────────────────────────────

export interface BorradorAusencia extends DatosAusenciaAgenda {
  /** La que se está cambiando; nula, es nueva. */
  edita: string | null;
  persona: PersonaCaptura;
  guardias: SuplentesDeGuardia;
}

const dentro = (x: { desde: string; hasta: string }, dia: string) =>
  dia >= x.desde && dia <= x.hasta;

/** ¿Está ausente ese día? Sin contar la que se está cambiando. */
export const ausenteEl = (l: Leido, persona: string, dia: string, menos: string | null = null) =>
  l.ausencias.find((a) => a.id !== menos && a.persona.id === persona && dentro(a, dia));

/** Otra ausencia suya que se encima: la base no la deja guardar. */
export const seEncima = (l: Leido, b: BorradorAusencia) =>
  l.ausencias.find(
    (a) =>
      a.id !== b.edita && a.persona.id === b.persona.id && a.desde <= b.hasta && a.hasta >= b.desde,
  );

/** ¿Es de la guardia de ese día, esté o falte? */
const esDeLaGuardia = (g: GuardiaAgenda | undefined, id: string) =>
  !!g && (g.cubren.some((r) => r.id === id) || g.faltan.some((r) => r.id === id));

/** La guardia de un día como quedaría con lo que se está escribiendo. */
export function guardiaCon(
  l: Leido,
  personas: readonly PersonaCaptura[],
  dia: string,
  b: BorradorAusencia | null,
): (GuardiaAgenda & { guardia: { id: string; nombre: string } }) | null {
  const g = l.guardias.get(dia);
  if (!g?.guardia) return null;
  let { cubren, faltan } = g;
  let suplente: ResidenteAgenda | null = g.suplente;
  if (b) {
    const yo = [...cubren, ...faltan].find((r) => r.id === b.persona.id);
    if (yo) {
      const otra = ausenteEl(l, b.persona.id, dia, b.edita);
      const falta = dentro(b, dia)
        ? !b.cubre.includes(dia)
        : faltan.some((r) => r.id === yo.id) && !!otra;
      cubren = cubren.filter((r) => r.id !== yo.id);
      faltan = faltan.filter((r) => r.id !== yo.id);
      if (falta) faltan = [...faltan, { ...yo, hasta: b.hasta }];
      else cubren = [...cubren, yo];
    }
    if (dia in b.guardias) {
      const p = personas.find((x) => x.id === b.guardias[dia]);
      suplente = p ? { id: p.id, nombre: p.nombre, grado: p.grado } : null;
    }
    if (suplente?.id === b.persona.id && dentro(b, dia)) suplente = null;
  }
  if (!faltan.length) suplente = null;
  const estan = suplente ? [...cubren, suplente] : cubren;
  const { minimo_guardia: minimo, grado_alto: alto } = l.reglas;
  return {
    ...g,
    guardia: g.guardia,
    cubren: [...cubren].sort(porGrado),
    faltan,
    suplente,
    corta: estan.length < minimo || (alto !== null && !estan.some((r) => (r.grado ?? "") >= alto)),
  };
}

/** Los días de su guardia dentro de la ausencia. */
export function guardiasSuyas(l: Leido, b: BorradorAusencia): string[] {
  const r: string[] = [];
  for (let d = b.desde; d <= b.hasta; d = sumarDias(d, 1))
    if (esDeLaGuardia(l.guardias.get(d), b.persona.id)) r.push(d);
  return r;
}

/** Fines de semana y festivos pegados a las vacaciones en que le toca guardia: esos sí los cubre. */
export function guardiasPegadas(l: Leido, b: BorradorAusencia): string[] {
  const r: string[] = [];
  for (let d = sumarDias(b.desde, -1); !esHabil(l, d); d = sumarDias(d, -1)) r.unshift(d);
  for (let d = sumarDias(b.hasta, 1); !esHabil(l, d); d = sumarDias(d, 1)) r.push(d);
  return r.filter(
    (d) =>
      esDeLaGuardia(l.guardias.get(d), b.persona.id) && !ausenteEl(l, b.persona.id, d, b.edita),
  );
}

export interface Candidato extends PersonaCaptura {
  /** «Sale de guardia ese día» o «Entra al día siguiente». */
  nota: string | null;
}

/** Residentes que pueden suplir en la guardia de ese día. */
export function candidatosDeGuardia(
  l: Leido,
  personas: readonly PersonaCaptura[],
  dia: string,
  b: BorradorAusencia | null,
): Candidato[] {
  const g = l.guardias.get(dia);
  return personas
    .filter(
      (p) =>
        esResidente(p) &&
        (p.desde ?? dia) <= dia &&
        dia <= (p.hasta ?? dia) &&
        !esDeLaGuardia(g, p.id) &&
        !ausenteEl(l, p.id, dia, b?.edita) &&
        !(b?.persona.id === p.id && dentro(b, dia)),
    )
    .sort(porGrado)
    .map((p) => ({
      ...p,
      nota: esDeLaGuardia(l.guardias.get(sumarDias(dia, -1)), p.id)
        ? "Sale de guardia ese día"
        : esDeLaGuardia(l.guardias.get(sumarDias(dia, 1)), p.id)
          ? "Entra al día siguiente"
          : null,
    }));
}

/** Los datos que se guardan: «la cubre» y los suplentes, solo de días que siguen dentro. */
export function datosDelBorrador(
  l: Leido,
  personas: readonly PersonaCaptura[],
  b: BorradorAusencia,
): { datos: DatosAusenciaAgenda; guardias: SuplentesDeGuardia } {
  const residente = esResidente(b.persona);
  const suyas = residente ? guardiasSuyas(l, b) : [];
  return {
    datos: {
      tipo: b.tipo,
      desde: b.desde,
      hasta: b.hasta,
      suplente: residente ? null : b.suplente,
      cubre: b.cubre.filter((d) => residente && dentro(b, d)).sort(),
    },
    guardias: Object.fromEntries(
      Object.entries(b.guardias).filter(
        ([d, id]) =>
          suyas.includes(d) &&
          id !== (l.guardias.get(d)?.suplente?.id ?? null) &&
          guardiaCon(l, personas, d, b)?.suplente?.id === (id ?? undefined),
      ),
    ),
  };
}

/** Los suplentes de guardia que la base va a soltar al guardar, para regresarlos al deshacer. */
export function suplentesQueSeSueltan(
  l: Leido,
  personas: readonly PersonaCaptura[],
  b: BorradorAusencia,
  antes: { desde: string; hasta: string },
): SuplentesDeGuardia {
  const r: SuplentesDeGuardia = {};
  const hasta = antes.hasta > b.hasta ? antes.hasta : b.hasta;
  for (let d = antes.desde < b.desde ? antes.desde : b.desde; d <= hasta; d = sumarDias(d, 1)) {
    const habia = l.guardias.get(d)?.suplente?.id;
    if (habia && !(d in b.guardias) && !guardiaCon(l, personas, d, b)?.faltan.length) r[d] = habia;
  }
  return r;
}

/** Solo los datos que cambiaron. */
export const loTocado = <T extends object>(antes: T, ahora: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(ahora).filter(
      ([k, v]) => JSON.stringify(v) !== JSON.stringify(antes[k as keyof T]),
    ),
  ) as Partial<T>;

/** Los mismos datos, como estaban en `de`. */
export const losMismos = <T extends object>(datos: Partial<T>, de: T): Partial<T> =>
  Object.fromEntries(Object.keys(datos).map((k) => [k, de[k as keyof T]])) as Partial<T>;

/** Un dato de una ausencia en palabras, para la tarjeta de «ya cambió». */
export function escribirAusencia(
  personas: readonly { id: string; nombre: string }[],
): (dato: string, valor: unknown) => string {
  return (dato, valor) => {
    if (dato === "tipo") return textoAusencia(valor as string);
    if (dato === "desde") return `Desde el ${conDia(String(valor))}`;
    if (dato === "hasta") return `Hasta el ${conDia(String(valor))}`;
    if (dato === "suplente")
      return valor
        ? `Suplente: ${personas.find((p) => p.id === valor)?.nombre ?? "otro"}`
        : "Sin suplente";
    const dias = Array.isArray(valor) ? (valor as string[]) : [];
    return dias.length ? `Cubre ${dias.map(conDia).join(", ")}` : "No cubre sus guardias";
  };
}

export function escribirEvento(dato: string, valor: unknown): string {
  if (dato === "tipo") return TIPOS_EVENTO_AGENDA[valor as DatosEvento["tipo"]] ?? "Otro";
  if (dato === "dia") return conDia(String(valor));
  if (dato === "duracion") return `Dura ${textoDuracion(Number(valor))}`;
  if (dato === "semanal") return valor ? "Se repite cada semana" : "No se repite";
  return valor ? String(valor) : "Sin nombre propio";
}

/** «Sesión, lun 21 dic, 08:00 a 09:00». */
export const textoEvento = (d: DatosEvento): string =>
  `${nombreEvento(d)}, ${conDia(d.dia)}, ${horarioEvento(d)}`;

/** Lo escrito, dato por dato. */
export const enPalabras = (
  datos: object,
  escribir: (dato: string, valor: unknown) => string,
): string =>
  Object.entries(datos)
    .map(([k, v]) => escribir(k, v))
    .join(" · ");

export const textoGuardias = (n: number): string => `${n} ${n === 1 ? "guardia" : "guardias"}`;

/** ¿Entra ese día? El de fuera, solo si suple a alguien. */
export const entraEl = (l: Leido, p: Pick<PersonaCaptura, "id" | "deFuera">, dia: string) =>
  !p.deFuera || l.ausencias.some((a) => a.suplente?.id === p.id && dentro(a, dia));

/** Lo mismo que pide la base para darlo de alta (app.suplente_de_fuera, 1446). */
export const fueraListo = ({ nombre, matricula }: SuplenteDeFuera): boolean =>
  nombre.trim().length >= 3 && /^\d{5,12}$/.test(matricula.replace(/[\s.-]/g, ""));

/** Las cirugías por operar de una persona en esas fechas, en orden. `sinAcceso`: solo de los días que no entra. */
export const cirugiasPorOperar = (
  l: Leido,
  persona: string,
  fechas: { desde: string; hasta: string },
  sinAcceso = false,
): CirugiaCalendario[] =>
  l.cirugias
    .filter(
      (c) =>
        c.cirujanoId === persona &&
        c.dia >= l.hoy &&
        c.estado !== "realizada" &&
        dentro(fechas, c.dia) &&
        !(sinAcceso && entraEl(l, { id: persona, deFuera: true }, c.dia)),
    )
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.inicio - b.inicio);

/** Otra cirugía suya a la misma hora. */
export const operaAEsaHora = (l: Leido, persona: string, c: CirugiaCalendario): boolean =>
  l.cirugias.some(
    (o) =>
      o.id !== c.id &&
      o.cirujanoId === persona &&
      o.dia === c.dia &&
      o.estado !== "realizada" &&
      c.inicio < o.inicio + o.duracion &&
      o.inicio < c.inicio + c.duracion,
  );

// ── Cambiar una cirugía de día ──────────────────────────────────────────────────────────────────

export interface CirugiaPorMover {
  programacionId: string;
  salaId: string;
  turno: Turno | null;
  completo: boolean;
  duracionMin: number;
  /** La hora de ahora en el hospital: hoy no se ofrece un turno que ya empezó. */
  minuto: number;
}

const TURNOS: Turno[] = ["matutino", "vespertino", "nocturno"];

/** El primer lugar libre ese día: antes su misma sala y turno, luego las otras salas y los otros turnos. */
export function lugarLibre(
  lectura: LecturaMiServicio,
  fecha: string,
  c: CirugiaPorMover,
): { lugar: LugarMs } | { motivo: string } {
  const orden = (t: { salaId: string; turno: Turno }) =>
    (t.turno === (c.turno ?? "matutino") ? 0 : 10 + TURNOS.indexOf(t.turno)) +
    (t.salaId === c.salaId ? 0 : 1);
  const delDia = lectura.turnos.filter((t) => t.fecha === fecha);
  const turnos = delDia
    .filter((t) => fecha !== lectura.hoy || t.horario.P > c.minuto)
    .sort((a, b) => orden(a) - orden(b));
  if (delDia.some((t) => t.abierto) && !turnos.some((t) => t.abierto))
    return { motivo: "Los turnos de hoy ya empezaron. Elige otro día." };
  let motivo: string | null = null;
  for (const t of turnos) {
    const destinos = destinosDeTurno(
      t,
      lectura,
      c.duracionMin,
      c.completo ? "completo" : "espacio",
      c.programacionId,
    );
    const { salaId, turno } = t;
    const espacios = [...t.espacios.map((e) => e.espacio), t.espacios.length + 1];
    for (const espacio of [...new Set([1, ...espacios])].sort((a, b) => a - b)) {
      const d = destinos.get(claveDestino(salaId, fecha, turno, espacio));
      if (d?.ok) return { lugar: { salaId, fecha, turno, espacio, completo: c.completo } };
      if (d && t.abierto) motivo ??= d.motivo;
    }
  }
  return { motivo: motivo ? `Sin lugar ese día. ${motivo}.` : "Ese día no hay sala abierta." };
}
