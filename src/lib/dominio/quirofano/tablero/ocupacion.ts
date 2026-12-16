/**
 * Ocupación del tablero del servicio: lógica pura sobre los tipos de vista. Usa `../tiempo.ts`
 * para la regla de oro (nada se encima) y los avisos que no impiden.
 *
 * Las cirugías de una sala se comparan en minutos desde la medianoche de la fecha que se revisa,
 * incluidas las del día anterior y del siguiente: el nocturno que se alarga ocupa la mañana.
 */

import { esFinDeSemana, sumarDias } from "../dia";
import { nombreCirugia } from "../nombre-cirugia";
import {
  cabeEnTurno,
  huecosLibres,
  minutoAbsoluto,
  NO_ALCANZA,
  NOMBRE_TURNO,
  revisarLugar,
  textoAviso,
  textoAvisoCorto,
  turnoDelMinuto,
  ventanaDeTurno,
  type AvisoLugar,
  type Intervalo,
  type TurnoQuirurgico,
} from "../tiempo";
import type { CirugiaTablero, ContextoTablero, LugarSala, SalaTablero } from "./tipos";

/** Huecos de menos de esto no se dibujan («Libre»). */
export const HUECO_MINIMO_MIN = 30;

/** Duraciones de un toque en la hoja de programar. */
export const DURACIONES_RAPIDAS = [30, 60, 90, 120, 150, 180, 240] as const;

export interface Tramo {
  salaId: string;
  turno: TurnoQuirurgico;
  ventana: Intervalo;
}

const horarioDe = (ctx: Pick<ContextoTablero, "turnos">, turno: TurnoQuirurgico) =>
  ctx.turnos.find((t) => t.turno === turno) ?? null;

/** Clave de un tramo del servicio en `ContextoTablero.tramos`. */
export const claveTramo = (salaId: string, fecha: string, turno: TurnoQuirurgico) =>
  `${salaId}|${fecha}|${turno}`;

/**
 * ¿Opera esa sala ese turno ese día? Día sin quirófano (excepción que cierra la sala) o fin de
 * semana sin jornada acumulada: no. Un FESTIVO sí opera: no bloquea, solo pide confirmación
 * (quirofano-dia.md §6: «Es día festivo. ¿Seguro que quieres programar aquí?»).
 */
export function ventanaEnSala(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano"> &
    Partial<Pick<ContextoTablero, "tramos">>,
  sala: SalaTablero,
  fecha: string,
  turno: TurnoQuirurgico,
): Intervalo | null {
  if (ctx.sinQuirofano?.[fecha]) return null;
  // Con los tramos de la base (Q2A): solo los del servicio (lo demás es de la colegiada u otro).
  if (ctx.tramos && !ctx.tramos.has(claveTramo(sala.id, fecha, turno))) return null;
  if (esFinDeSemana(fecha) && !sala.finDeSemana) return null;
  if (!sala.turnos.includes(turno)) return null;
  const h = horarioDe(ctx, turno);
  return h ? ventanaDeTurno(h) : null;
}

/** Los tramos (sala y turno) que operan ese día, en orden de sala y turno. */
export function tramosDelDia(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano">,
  salas: readonly SalaTablero[],
  fecha: string,
): Tramo[] {
  const out: Tramo[] = [];
  for (const s of salas)
    for (const h of ctx.turnos) {
      const v = ventanaEnSala(ctx, s, fecha, h.turno);
      if (v) out.push({ salaId: s.id, turno: h.turno, ventana: v });
    }
  return out;
}

export type Ocupada = Intervalo & { cirugia: CirugiaTablero };

/** Cirugías de la sala alrededor de `fecha`, en minutos desde su medianoche. */
export function ocupadasDeSala(
  cirugias: readonly CirugiaTablero[],
  salaId: string,
  fecha: string,
  excluirId?: string,
): Ocupada[] {
  const antes = sumarDias(fecha, -1);
  const despues = sumarDias(fecha, 1);
  return cirugias
    .filter(
      (c) =>
        c.salaId === salaId &&
        c.id !== excluirId &&
        (c.fecha === fecha || c.fecha === antes || c.fecha === despues),
    )
    .map((c) => {
      const inicio = minutoAbsoluto(fecha, c.fecha, c.inicioMin);
      return { inicio, fin: inicio + c.duracionMin, cirugia: c };
    })
    .sort((a, b) => a.inicio - b.inicio);
}

/** Turno en que empieza una cirugía; si empieza fuera de turno, el siguiente que empieza. */
export function turnoParaMostrar(
  ctx: Pick<ContextoTablero, "turnos">,
  inicioMin: number,
): TurnoQuirurgico {
  const t = turnoDelMinuto(inicioMin, ctx.turnos);
  if (t) return t;
  const siguientes = ctx.turnos
    .map((h) => ({ t: h.turno, v: ventanaDeTurno(h) }))
    .filter((x) => x.v.inicio > inicioMin % 1440)
    .sort((a, b) => a.v.inicio - b.v.inicio);
  return siguientes[0]?.t ?? ctx.turnos[0]?.turno ?? "matutino";
}

/** Cirugías de un turno de una sala (por hora de inicio). */
export function cirugiasDelTurno(
  ctx: Pick<ContextoTablero, "turnos">,
  cirugias: readonly CirugiaTablero[],
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
): CirugiaTablero[] {
  return cirugias
    .filter(
      (c) =>
        c.salaId === salaId && c.fecha === fecha && turnoParaMostrar(ctx, c.inicioMin) === turno,
    )
    .sort((a, b) => a.inicioMin - b.inicioMin);
}

/** Huecos libres de un turno (al menos `minimo` minutos). */
export function huecosDelTurno(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano" | "preparacionMin">,
  sala: SalaTablero,
  cirugias: readonly CirugiaTablero[],
  fecha: string,
  turno: TurnoQuirurgico,
  minimo: number = HUECO_MINIMO_MIN,
  excluirId?: string,
): Intervalo[] {
  const v = ventanaEnSala(ctx, sala, fecha, turno);
  if (!v) return [];
  return huecosLibres({
    ocupadas: ocupadasDeSala(cirugias, sala.id, fecha, excluirId),
    ventana: v,
    preparacionMin: ctx.preparacionMin,
    minimoMin: minimo,
  });
}

export type ElementoTurno =
  | { tipo: "cirugia"; inicio: number; cirugia: CirugiaTablero }
  | { tipo: "hueco"; inicio: number; fin: number };

/** Lo que se dibuja en una celda: cirugías y huecos «Libre», por hora. */
export function elementosDelTurno(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano" | "preparacionMin">,
  sala: SalaTablero,
  cirugias: readonly CirugiaTablero[],
  fecha: string,
  turno: TurnoQuirurgico,
): ElementoTurno[] {
  const L: ElementoTurno[] = [
    ...cirugiasDelTurno(ctx, cirugias, sala.id, fecha, turno).map((c) => ({
      tipo: "cirugia" as const,
      inicio: c.inicioMin,
      cirugia: c,
    })),
    ...huecosDelTurno(ctx, sala, cirugias, fecha, turno).map((h) => ({
      tipo: "hueco" as const,
      inicio: h.inicio,
      fin: h.fin,
    })),
  ];
  return L.sort((a, b) => a.inicio - b.inicio);
}

export interface EstadisticasDia {
  cirugias: number;
  piso: number;
  externa: number;
  /** Minutos de turno de las salas del servicio. */
  total: number;
  /** Minutos libres (huecos de al menos 30 min). */
  libre: number;
}

export function estadisticasDia(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano" | "preparacionMin">,
  salas: readonly SalaTablero[],
  cirugias: readonly CirugiaTablero[],
  fecha: string,
): EstadisticasDia {
  let total = 0;
  let libre = 0;
  for (const t of tramosDelDia(ctx, salas, fecha)) {
    total += t.ventana.fin - t.ventana.inicio;
    const s = salas.find((x) => x.id === t.salaId)!;
    for (const h of huecosDelTurno(ctx, s, cirugias, fecha, t.turno)) libre += h.fin - h.inicio;
  }
  const del = cirugias.filter((c) => c.fecha === fecha);
  return {
    cirugias: del.length,
    piso: del.filter((c) => c.origen === "piso").length,
    externa: del.filter((c) => c.origen === "externa").length,
    total,
    libre,
  };
}

export interface LugarPropuesto extends LugarSala {
  turno: TurnoQuirurgico;
  /** Hasta cuándo está libre ese hueco. */
  finMin: number;
}

/**
 * Los primeros lugares libres de mañana en adelante (como mucho dos por día, para no proponer un
 * solo día), con la duración dada; un paciente sin duración se busca con 60 min.
 */
export function proponerLugares(
  ctx: Pick<
    ContextoTablero,
    "turnos" | "festivos" | "sinQuirofano" | "preparacionMin" | "hoy" | "hasta"
  >,
  salas: readonly SalaTablero[],
  cirugias: readonly CirugiaTablero[],
  opciones: { duracionMin?: number; cuantos?: number; soloFecha?: string; excluirId?: string } = {},
): LugarPropuesto[] {
  const du = opciones.duracionMin ?? 60;
  const n = opciones.cuantos ?? 3;
  const out: LugarPropuesto[] = [];
  const desde = opciones.soloFecha ?? sumarDias(ctx.hoy, 1);
  const hasta = opciones.soloFecha ?? ctx.hasta;
  for (let f = desde; f <= hasta && out.length < n; f = sumarDias(f, 1)) {
    // Un festivo no se propone solo (se puede programar ahí soltando o eligiéndolo a mano).
    if (ctx.festivos[f] && !opciones.soloFecha) continue;
    let delDia = 0;
    for (const t of tramosDelDia(ctx, salas, f)) {
      if (out.length >= n || (!opciones.soloFecha && delDia >= 2)) break;
      const s = salas.find((x) => x.id === t.salaId)!;
      const h = huecosDelTurno(ctx, s, cirugias, f, t.turno, du, opciones.excluirId);
      if (!h.length) continue;
      out.push({
        fecha: f,
        salaId: t.salaId,
        inicioMin: h[0].inicio,
        turno: t.turno,
        finMin: h[0].fin,
      });
      delDia++;
    }
  }
  return out;
}

export interface RevisionProgramar {
  /** Texto del bloqueo (se encima o no hay turno ese día) o null. */
  bloqueo: string | null;
  /** Nombre del festivo: no bloquea, pide confirmación al programar o mover. */
  festivo: string | null;
  encima: CirugiaTablero | null;
  avisos: AvisoLugar[];
  /** Avisos en llano (no impiden). */
  textos: string[];
  turno: TurnoQuirurgico | null;
}

/** Revisión de un lugar con una duración (la hoja de programar y el mover). */
export function revisarProgramacion(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano" | "preparacionMin">,
  sala: SalaTablero,
  cirugias: readonly CirugiaTablero[],
  lugar: { fecha: string; inicioMin: number; duracionMin: number },
  excluirId?: string,
): RevisionProgramar {
  const turno = turnoDelMinuto(lugar.inicioMin, ctx.turnos);
  const festivo = ctx.festivos[lugar.fecha] ?? null;
  const cerrado = ctx.sinQuirofano?.[lugar.fecha];
  if (cerrado)
    return {
      bloqueo: `Ese día no hay quirófano: ${cerrado}.`,
      festivo,
      encima: null,
      avisos: [],
      textos: [],
      turno,
    };
  if (esFinDeSemana(lugar.fecha) && !sala.finDeSemana)
    return {
      bloqueo: `${sala.nombre} no opera sábado ni domingo.`,
      festivo,
      encima: null,
      avisos: [],
      textos: [],
      turno,
    };
  if (turno && !sala.turnos.includes(turno))
    return {
      bloqueo: `${sala.nombre} no tiene turno ${turno} ese día. Elige otra hora o sala.`,
      festivo,
      encima: null,
      avisos: [],
      textos: [],
      turno,
    };
  const ventana = turno ? ventanaEnSala(ctx, sala, lugar.fecha, turno) : null;
  const r = revisarLugar({
    ocupadas: ocupadasDeSala(cirugias, sala.id, lugar.fecha, excluirId),
    lugar: { inicio: lugar.inicioMin, fin: lugar.inicioMin + lugar.duracionMin },
    ventana,
    preparacionMin: ctx.preparacionMin,
  });
  if (r.encima)
    return {
      bloqueo: NO_ALCANZA,
      festivo,
      encima: r.encima.cirugia,
      avisos: [],
      textos: [],
      turno,
    };
  return {
    bloqueo: null,
    festivo,
    encima: null,
    avisos: r.avisos,
    textos: r.avisos.map((a) =>
      textoAviso(a, ctx.preparacionMin, turno ? NOMBRE_TURNO[turno] : undefined),
    ),
    turno,
  };
}

/** A dónde se suelta: una celda (sala y turno), un hueco «Libre» o un día (semana o mes). */
export type ObjetivoSoltar =
  | {
      tipo: "turno";
      fecha: string;
      salaId: string;
      turno: TurnoQuirurgico;
      /** Se soltó encima de esta cirugía (id de la programación): «Intercambiar» o «Recorrer». */
      sobre?: string;
    }
  | { tipo: "hueco"; fecha: string; salaId: string; turno: TurnoQuirurgico; inicioMin: number }
  | { tipo: "dia"; fecha: string };

export type ResultadoSoltar =
  | {
      ok: true;
      fecha: string;
      salaId?: string;
      inicioMin?: number;
      /** Avisos cortos (mover al instante). */
      avisos: string[];
      mensaje: string;
      /** Nombre del festivo: se suelta, pero pide confirmación. */
      festivo: string | null;
    }
  | { ok: false; noAlcanza: boolean; mensaje: string };

/**
 * ¿Se puede soltar aquí? Una cirugía que se mueve necesita su duración sin encimarse (si no:
 * «No alcanza el tiempo quirúrgico para esta cirugía»); un paciente de la cola, al menos 30 min
 * libres del turno (la duración se elige en la hoja). Hoy también se programa (decisión del jefe,
 * 11 dic: «modificaciones de última hora»); solo los días que ya pasaron se rechazan. Una cirugía de
 * hoy cambia de sala o de hora, pero no de día (lo impone la base, `quirofano_puede_mover`).
 */
export function evaluarSoltar(
  ctx: Pick<ContextoTablero, "turnos" | "festivos" | "sinQuirofano" | "preparacionMin" | "hoy">,
  salas: readonly SalaTablero[],
  cirugias: readonly CirugiaTablero[],
  objetivo: ObjetivoSoltar,
  arrastrado: { tipo: "cirugia"; cirugia: CirugiaTablero } | { tipo: "paciente" },
  textoLugar: (l: LugarSala) => string,
): ResultadoSoltar {
  const f = objetivo.fecha;
  if (f < ctx.hoy) return { ok: false, noAlcanza: false, mensaje: DIA_PASADO };
  if (arrastrado.tipo === "cirugia" && arrastrado.cirugia.fecha === ctx.hoy && f !== ctx.hoy)
    return { ok: false, noAlcanza: false, mensaje: HOY_NO_CAMBIA_DE_DIA };
  if (ctx.sinQuirofano?.[f])
    return { ok: false, noAlcanza: false, mensaje: `Sin quirófano: ${ctx.sinQuirofano[f]}` };
  const festivo = ctx.festivos[f] ?? null;
  const moviendo = arrastrado.tipo === "cirugia" ? arrastrado.cirugia : null;
  const du = moviendo ? moviendo.duracionMin : HUECO_MINIMO_MIN;

  const cabeEn = (
    sala: SalaTablero,
    turno: TurnoQuirurgico,
    preferido?: number,
    soloConPreparacion = false,
  ): number | null => {
    const v = ventanaEnSala(ctx, sala, f, turno);
    if (!v) return null;
    const ocupadas = ocupadasDeSala(cirugias, sala.id, f, moviendo?.id);
    if (preferido !== undefined) {
      const r = revisarLugar({
        ocupadas,
        lugar: { inicio: preferido, fin: preferido + du },
        ventana: v,
        preparacionMin: ctx.preparacionMin,
      });
      if (!r.encima) return preferido;
    }
    if (!moviendo || soloConPreparacion) {
      const h = huecosLibres({
        ocupadas,
        ventana: v,
        preparacionMin: ctx.preparacionMin,
        minimoMin: du,
      });
      return h.length ? h[0].inicio : null;
    }
    return cabeEnTurno({
      ocupadas,
      ventana: v,
      duracionMin: du,
      preparacionMin: ctx.preparacionMin,
    });
  };

  const resultado = (sala: SalaTablero, inicio: number): ResultadoSoltar => {
    const lugar = { fecha: f, salaId: sala.id, inicioMin: inicio };
    let avisos: string[] = [];
    if (moviendo) {
      const r = revisarProgramacion(
        ctx,
        sala,
        cirugias,
        { fecha: f, inicioMin: inicio, duracionMin: du },
        moviendo.id,
      );
      avisos = r.avisos.map(textoAvisoCorto);
    }
    const base = textoLugar(lugar);
    const conFestivo = festivo ? `Festivo · ${base}` : base;
    return {
      ok: true,
      ...lugar,
      avisos,
      festivo,
      mensaje: avisos.length ? `${conFestivo} · ${avisos[0]}` : conFestivo,
    };
  };

  if (objetivo.tipo === "dia") {
    // Primero un hueco que respete la preparación en cualquier turno; si no, solo sin encimarse.
    const pasadas = moviendo ? [true, false] : [true];
    for (const conPrep of pasadas)
      for (const t of tramosDelDia(ctx, salas, f)) {
        const s = salas.find((x) => x.id === t.salaId)!;
        const a = cabeEn(s, t.turno, undefined, conPrep);
        if (a !== null)
          return moviendo
            ? resultado(s, a)
            : {
                ok: true,
                fecha: f,
                avisos: [],
                festivo,
                mensaje: `${textoLugar({ fecha: f, salaId: s.id, inicioMin: a })}: ver sus lugares libres`,
              };
      }
    return moviendo
      ? { ok: false, noAlcanza: true, mensaje: NO_ALCANZA }
      : { ok: false, noAlcanza: false, mensaje: "Ese día no hay tiempo libre" };
  }

  const sala = salas.find((s) => s.id === objetivo.salaId);
  if (!sala || !ventanaEnSala(ctx, sala, f, objetivo.turno))
    return { ok: false, noAlcanza: false, mensaje: "Sin turno" };
  const a = cabeEn(
    sala,
    objetivo.turno,
    objetivo.tipo === "hueco" ? objetivo.inicioMin : undefined,
  );
  if (a === null)
    return moviendo
      ? { ok: false, noAlcanza: true, mensaje: NO_ALCANZA }
      : { ok: false, noAlcanza: false, mensaje: `No cabe en el turno ${objetivo.turno}` };
  return resultado(sala, a);
}

/** Texto del día que ya pasó (no «de mañana en adelante»: el jefe lo leyó como «por la mañana»). */
export const DIA_PASADO = "Ese día ya pasó";
/** Una cirugía de hoy se mueve de sala o de hora, nunca a otro día (regla de la base). */
export const HOY_NO_CAMBIA_DE_DIA = "Las cirugías de hoy no cambian de día: solo de sala o de hora";

/**
 * ¿Se puede mover? De hoy en adelante (hoy, solo de sala o de hora) y solo en salas del servicio.
 * Desprogramar es aparte: solo de mañana en adelante (las de hoy se suspenden al cerrarlas).
 */
export function sePuedeMover(c: CirugiaTablero, hoy: string): boolean {
  return c.salaId !== null && c.fecha >= hoy && c.estado !== "realizada";
}

/** ¿Se puede quitarle la fecha? Las de hoy no: se suspenden al cerrarlas. */
export function sePuedeDesprogramar(c: CirugiaTablero, hoy: string): boolean {
  return sePuedeMover(c, hoy) && c.fecha > hoy;
}

/** El nombre de la cirugía en toda la app («3 de diciembre, turno matutino, primera hora»). */
export function nombreDeCirugia(
  ctx: Pick<ContextoTablero, "turnos">,
  cirugias: readonly CirugiaTablero[],
  c: CirugiaTablero,
  conDiaSemana = true,
): string {
  if (c.salaId === null)
    return nombreCirugia({
      fecha: c.fecha,
      turno: null,
      inicioMin: c.inicioMin,
      orden: 0,
      salaColegiada: c.salaColegiada ?? "sala colegiada",
      conDiaSemana,
    });
  const turno = turnoDelMinuto(c.inicioMin, ctx.turnos);
  const delTurno = turno ? cirugiasDelTurno(ctx, cirugias, c.salaId, c.fecha, turno) : [];
  const h = turno ? horarioDe(ctx, turno) : null;
  return nombreCirugia({
    fecha: c.fecha,
    turno,
    inicioMin: c.inicioMin,
    orden: Math.max(
      0,
      delTurno.findIndex((x) => x.id === c.id),
    ),
    inicioTurnoMin: h ? ventanaDeTurno(h).inicio : undefined,
    conDiaSemana,
  });
}
