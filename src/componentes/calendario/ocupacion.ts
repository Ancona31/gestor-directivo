/**
 * Ocupación de quirófano: lógica pura, sin React ni FullCalendar.
 *
 * Reglas (plan maestro §5.2 y §11.3):
 * - 2 cirugías por turno sin aviso.
 * - Aviso desde la 3.ª: leve si las tres son menores (es el máximo cuando son
 *   pequeñas), fuerte si alguna no lo es o si ya son 4 o más.
 * - Una de alta complejidad ocupa el turno completo: con cualquier otra, aviso.
 * - Tiempo muerto de 45 min entre cirugías; si la estimación pasa del fin del
 *   turno, aviso de horario.
 * - Nunca bloquea: el resultado solo informa.
 */

import type { Complejidad } from "./tipos";

export type EstadoCirugiaRejilla =
  "programada" | "lista" | "falta_material" | "realizada" | "suspendida";

export interface TurnoQuirofano {
  clave: string;
  etiqueta: string;
  /** HH:MM */
  inicio: string;
  /** HH:MM */
  fin: string;
}

export interface Quirofano {
  id: string;
  nombre: string;
}

export interface CirugiaRejilla {
  id: string;
  /** AAAA-MM-DD */
  fecha: string;
  quirofanoId: string;
  turno: string;
  /** Orden dentro del turno; desempata la hora de programación. */
  orden: number;
  paciente: string;
  procedimiento: string;
  cirujanoId: string;
  cirujano: string;
  complejidad: Complejidad;
  estado: EstadoCirugiaRejilla;
  /** Si no viene, se estima por complejidad (ver `DURACION_POR_COMPLEJIDAD`). */
  duracionMin?: number;
}

export interface AusenciaRejilla {
  personaId: string;
  persona: string;
  /** AAAA-MM-DD, inclusivo. */
  desde: string;
  /** AAAA-MM-DD, inclusivo. */
  hasta: string;
  /** Null si quien mira no es el jefe ni la propia persona: solo «ausente» (0270). */
  motivo: string | null;
}

/** Quién tiene asignado un quirófano y turno un día de la semana (§6.2). */
export interface AsignacionQuirofano {
  /** 1 = lunes … 7 = domingo (ISO). */
  diaSemana: number;
  turno: string;
  quirofanoId: string;
  cirujanoId: string;
  cirujano: string;
}

export interface ReglasCupo {
  /** Cirugías por turno sin aviso. */
  sinAviso: number;
  /** Máximo tolerable si todas son menores (aviso leve). */
  maximoMenores: number;
  /** Tiempo muerto entre cirugías, en minutos. */
  tiempoMuertoMin: number;
}

export const REGLAS_PREDETERMINADAS: ReglasCupo = {
  sinAviso: 2,
  maximoMenores: 3,
  tiempoMuertoMin: 45,
};

export const TURNOS_PREDETERMINADOS: TurnoQuirofano[] = [
  { clave: "matutino", etiqueta: "Matutino", inicio: "08:00", fin: "14:00" },
  { clave: "vespertino", etiqueta: "Vespertino", inicio: "14:00", fin: "20:00" },
];

/** Estimación cuando la cirugía no trae duración. Editable al integrar el catálogo. */
export const DURACION_POR_COMPLEJIDAD: Record<Complejidad, number> = {
  menor: 60,
  mayor: 120,
  alta: 300,
};

export type NivelCupo = "libre" | "disponible" | "completo" | "aviso" | "excedido";

export type CodigoAviso = "tercera_menor" | "sobrecupo" | "alta_complejidad" | "excede_horario";

export interface AvisoCupo {
  codigo: CodigoAviso;
  texto: string;
}

export interface CirugiaProgramada extends CirugiaRejilla {
  /** HH:MM estimada de entrada. `null` si no cuenta para el cupo. */
  horaEstimada: string | null;
  /** Cuenta para el cupo (las suspendidas no). */
  cuenta: boolean;
}

export interface Ausente {
  personaId: string;
  persona: string;
  motivo: string | null;
  /** Viene de la asignación semanal (y no de una cirugía ya puesta). */
  esAsignado: boolean;
}

export interface CeldaOcupacion {
  fecha: string;
  quirofanoId: string;
  turno: string;
  cirugias: CirugiaProgramada[];
  /** Cirugías que cuentan para el cupo. */
  ocupadas: number;
  /** Lugares libres sin aviso (0 si una de alta complejidad llena el turno). */
  libres: number;
  nivel: NivelCupo;
  avisos: AvisoCupo[];
  ausentes: Ausente[];
  asignado: AsignacionQuirofano | null;
  /** HH:MM estimada en que termina la última; `null` si no hay ninguna. */
  finEstimado: string | null;
}

/* ── Fechas ──────────────────────────────────────────────────────────────── */

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function aHora(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Día ISO de la semana (1 = lunes … 7 = domingo) de una fecha AAAA-MM-DD. */
export function diaSemanaIso(fecha: string): number {
  const d = new Date(`${fecha}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Suma días a una fecha AAAA-MM-DD sin pasar por la zona horaria local. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana a la que pertenece la fecha. */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, 1 - diaSemanaIso(fecha));
}

/** `cantidad` días seguidos desde el lunes de la semana de `fecha`. */
export function diasDeSemana(fecha: string, cantidad = 5): string[] {
  const lunes = lunesDe(fecha);
  return Array.from({ length: cantidad }, (_, i) => sumarDias(lunes, i));
}

/* ── Cupo ────────────────────────────────────────────────────────────────── */

const CUENTAN: ReadonlySet<EstadoCirugiaRejilla> = new Set([
  "programada",
  "lista",
  "falta_material",
  "realizada",
]);

export function ordenar(cirugias: CirugiaRejilla[]): CirugiaRejilla[] {
  return [...cirugias].sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id));
}

/**
 * Nivel y avisos de un turno a partir de sus cirugías que cuentan. Exportada
 * por separado para poder probar la regla sin armar la rejilla.
 */
export function evaluarCupo(
  complejidades: Complejidad[],
  reglas: ReglasCupo = REGLAS_PREDETERMINADAS,
): { nivel: NivelCupo; libres: number; avisos: AvisoCupo[] } {
  const n = complejidades.length;
  const hayAlta = complejidades.includes("alta");
  const avisos: AvisoCupo[] = [];

  if (n === 0) return { nivel: "libre", libres: reglas.sinAviso, avisos };

  if (hayAlta && n > 1) {
    avisos.push({
      codigo: "alta_complejidad",
      texto: "Una cirugía de alta complejidad ocupa el turno completo.",
    });
  }

  if (n > reglas.sinAviso) {
    const todasMenores = complejidades.every((c) => c === "menor");
    if (todasMenores && n <= reglas.maximoMenores) {
      avisos.push({
        codigo: "tercera_menor",
        texto: `${n} cirugías: solo alcanzan si todas son menores.`,
      });
    } else {
      avisos.push({
        codigo: "sobrecupo",
        texto: `${n} cirugías: quizá no alcancen a salir por los tiempos muertos.`,
      });
    }
  }

  const libres = hayAlta ? 0 : Math.max(0, reglas.sinAviso - n);
  const fuerte = avisos.some((a) => a.codigo !== "tercera_menor");
  const nivel: NivelCupo = fuerte
    ? "excedido"
    : avisos.length > 0
      ? "aviso"
      : libres === 0
        ? "completo"
        : "disponible";
  return { nivel, libres, avisos };
}

/** Horas estimadas de entrada encadenando duración + tiempo muerto. */
export function estimarHorario(
  cirugias: CirugiaRejilla[],
  turno: TurnoQuirofano,
  reglas: ReglasCupo = REGLAS_PREDETERMINADAS,
): { horas: string[]; fin: string | null; excede: boolean } {
  let reloj = aMinutos(turno.inicio);
  const horas: string[] = [];
  let fin: number | null = null;
  for (const c of cirugias) {
    if (horas.length > 0) reloj += reglas.tiempoMuertoMin;
    horas.push(aHora(reloj));
    reloj += c.duracionMin ?? DURACION_POR_COMPLEJIDAD[c.complejidad];
    fin = reloj;
  }
  return {
    horas,
    fin: fin === null ? null : aHora(fin),
    excede: fin !== null && fin > aMinutos(turno.fin),
  };
}

function ausenteEn(
  ausencias: AusenciaRejilla[],
  personaId: string,
  fecha: string,
): AusenciaRejilla | undefined {
  return ausencias.find((a) => a.personaId === personaId && a.desde <= fecha && fecha <= a.hasta);
}

export interface EntradaOcupacion {
  dias: string[];
  quirofanos: Quirofano[];
  turnos?: TurnoQuirofano[];
  cirugias: CirugiaRejilla[];
  ausencias?: AusenciaRejilla[];
  asignaciones?: AsignacionQuirofano[];
  reglas?: ReglasCupo;
}

export function calcularCelda(
  fecha: string,
  quirofanoId: string,
  turno: TurnoQuirofano,
  entrada: EntradaOcupacion,
): CeldaOcupacion {
  const reglas = entrada.reglas ?? REGLAS_PREDETERMINADAS;
  const ausencias = entrada.ausencias ?? [];
  const delTurno = ordenar(
    entrada.cirugias.filter(
      (c) => c.fecha === fecha && c.quirofanoId === quirofanoId && c.turno === turno.clave,
    ),
  );
  const queCuentan = delTurno.filter((c) => CUENTAN.has(c.estado));
  const { nivel, libres, avisos } = evaluarCupo(
    queCuentan.map((c) => c.complejidad),
    reglas,
  );
  const horario = estimarHorario(queCuentan, turno, reglas);
  if (horario.excede) {
    avisos.push({
      codigo: "excede_horario",
      texto: `La estimación termina a las ${horario.fin}, después del fin del turno (${turno.fin}).`,
    });
  }

  const horaDe = new Map(queCuentan.map((c, i) => [c.id, horario.horas[i]]));
  const cirugias: CirugiaProgramada[] = delTurno.map((c) => ({
    ...c,
    cuenta: CUENTAN.has(c.estado),
    horaEstimada: horaDe.get(c.id) ?? null,
  }));

  const diaSemana = diaSemanaIso(fecha);
  const asignado =
    entrada.asignaciones?.find(
      (a) => a.diaSemana === diaSemana && a.turno === turno.clave && a.quirofanoId === quirofanoId,
    ) ?? null;

  const ausentes: Ausente[] = [];
  const vistos = new Set<string>();
  const revisar = (personaId: string, persona: string, esAsignado: boolean) => {
    if (vistos.has(personaId)) return;
    const a = ausenteEn(ausencias, personaId, fecha);
    if (!a) return;
    vistos.add(personaId);
    ausentes.push({ personaId, persona, motivo: a.motivo, esAsignado });
  };
  if (asignado) revisar(asignado.cirujanoId, asignado.cirujano, true);
  for (const c of queCuentan) revisar(c.cirujanoId, c.cirujano, false);

  const nivelFinal: NivelCupo = horario.excede && nivel !== "excedido" ? "excedido" : nivel;

  return {
    fecha,
    quirofanoId,
    turno: turno.clave,
    cirugias,
    ocupadas: queCuentan.length,
    libres,
    nivel: nivelFinal,
    avisos,
    ausentes,
    asignado,
    finEstimado: horario.fin,
  };
}

/** Todas las celdas, indexadas por `claveCelda`. */
export function calcularOcupacion(entrada: EntradaOcupacion): Map<string, CeldaOcupacion> {
  const turnos = entrada.turnos ?? TURNOS_PREDETERMINADOS;
  const celdas = new Map<string, CeldaOcupacion>();
  for (const fecha of entrada.dias)
    for (const q of entrada.quirofanos)
      for (const t of turnos)
        celdas.set(claveCelda(fecha, q.id, t.clave), calcularCelda(fecha, q.id, t, entrada));
  return celdas;
}

export function claveCelda(fecha: string, quirofanoId: string, turno: string): string {
  return `${fecha}|${quirofanoId}|${turno}`;
}

/** Resumen de un conjunto de celdas: lugares libres y turnos con aviso. */
export function resumir(celdas: Iterable<CeldaOcupacion>): {
  libres: number;
  conAviso: number;
  conAusente: number;
  turnosVacios: number;
} {
  let libres = 0;
  let conAviso = 0;
  let conAusente = 0;
  let turnosVacios = 0;
  for (const c of celdas) {
    libres += c.libres;
    if (c.avisos.length > 0) conAviso++;
    if (c.ausentes.length > 0) conAusente++;
    if (c.nivel === "libre") turnosVacios++;
  }
  return { libres, conAviso, conAusente, turnosVacios };
}
