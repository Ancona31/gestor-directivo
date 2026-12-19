/**
 * Reparto de las salas del hospital (Q1, 0860–0862): de quién es cada tramo (sala × día × turno)
 * y las reglas de la configuración de una sala. Lógica pura, sin React ni red.
 *
 * Espejo de `app.tramos_de_la_unidad` / `app.dueno_del_tramo` (0862) con las mismas reglas:
 *   1. Una excepción vigente de esa fecha (la del turno manda sobre la del día completo).
 *   2. Un turno que la sala no opera, o sábado y domingo si la sala no opera fin de semana: sin turno.
 *   3. Sala fija de un solo servicio: ese servicio.
 *   4. La semana tipo (día ISO × turno); sin casilla: sin turno.
 *   «Ofrecido» = tramo de un servicio en una sala que ofrece sus huecos libres: lo que no llene su
 *   dueño sale «Disponible» para los demás.
 *
 * Y de las transiciones de `app.fn_guardar_sala` (0861), para que la pantalla anticipe lo que hará
 * la base (volverse fija, pasar a lista, quitar un servicio de la lista).
 *
 * Fechas «AAAA-MM-DD»; ids opacos (uuid).
 */

import { diaSemanaIso, esFinDeSemana, sumarDias, diasEntre } from "./dia";
import { ORDEN_TURNOS, type TurnoQuirurgico } from "./tiempo";
import type { AdmiteSala, AsignacionTramo } from "./tipos";

/** Una casilla de la semana tipo: día ISO (lunes 1 … domingo 7) × turno. */
export interface CasillaSemana {
  dia: number;
  turno: TurnoQuirurgico;
  asignacion: "servicio" | "colegiada" | "sin_turno";
  servicioHospitalId: string | null;
}

/** Una sala tal como la configura el hospital (forma de `app.configuracion_quirofano()`). */
export interface SalaConfig {
  id: string;
  nombre: string;
  orden: number;
  /** «¿Esta sala es fija de un solo servicio?»: el servicio del hospital, o null. */
  fija: string | null;
  admite: AdmiteSala;
  /** Solo cuenta con `admite = "lista"`. */
  permitidos: readonly string[];
  ofreceHuecos: boolean;
  turnos: readonly TurnoQuirurgico[];
  operaFinDeSemana: boolean;
  version: number;
  semana: readonly CasillaSemana[];
}

/** Excepción por fecha: turno null = el día completo. «cerrada» = sin quirófano en esa sala. */
export interface ExcepcionSala {
  id: string;
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  asignacion: "servicio" | "colegiada" | "cerrada";
  servicioHospitalId: string | null;
  motivo: string | null;
}

export interface DuenoTramo {
  asignacion: AsignacionTramo;
  servicioHospitalId: string | null;
  ofrecido: boolean;
  excepcionId: string | null;
}

export interface Tramo extends DuenoTramo {
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico;
}

/** Los días ISO de la semana tipo. */
export const DIAS_SEMANA_TIPO = [1, 2, 3, 4, 5, 6, 7] as const;

/** La excepción que manda en ese tramo (la del turno sobre la del día completo), o null. */
export function excepcionDelTramo(
  excepciones: readonly ExcepcionSala[],
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
): ExcepcionSala | null {
  let delDia: ExcepcionSala | null = null;
  for (const e of excepciones) {
    if (e.salaId !== salaId || e.fecha !== fecha) continue;
    if (e.turno === turno) return e;
    if (e.turno === null) delDia = e;
  }
  return delDia;
}

/** ¿Opera la sala ese turno ese día según su configuración (sin excepciones)? */
export function operaElTramo(sala: SalaConfig, fecha: string, turno: TurnoQuirurgico): boolean {
  if (!sala.turnos.includes(turno)) return false;
  return !(esFinDeSemana(fecha) && !sala.operaFinDeSemana);
}

/** De quién es el tramo (espejo de `app.dueno_del_tramo`). */
export function duenoDelTramo(
  sala: SalaConfig,
  fecha: string,
  turno: TurnoQuirurgico,
  excepciones: readonly ExcepcionSala[] = [],
): DuenoTramo {
  const ex = excepcionDelTramo(excepciones, sala.id, fecha, turno);
  let asignacion: AsignacionTramo;
  let servicioHospitalId: string | null;
  if (ex) {
    asignacion = ex.asignacion;
    servicioHospitalId = ex.servicioHospitalId;
  } else {
    const dia = diaSemanaIso(fecha);
    const c = sala.semana.find((x) => x.dia === dia && x.turno === turno);
    // «Sin turno» en la semana tipo cierra también la sala fija (1187: un solo lugar para abrir y
    // cerrar turnos, la rejilla de Colegiada).
    if (!operaElTramo(sala, fecha, turno) || c?.asignacion === "sin_turno") {
      asignacion = "sin_turno";
      servicioHospitalId = null;
    } else if (sala.fija) {
      asignacion = "servicio";
      servicioHospitalId = sala.fija;
    } else {
      asignacion = c?.asignacion ?? "sin_turno";
      servicioHospitalId = c?.servicioHospitalId ?? null;
    }
  }
  return {
    asignacion,
    servicioHospitalId,
    ofrecido: asignacion === "servicio" && sala.ofreceHuecos,
    excepcionId: ex?.id ?? null,
  };
}

/** Todos los tramos de las salas en el rango (inclusive), como `app.tramos_quirofano`. */
export function tramosDelRango(
  salas: readonly SalaConfig[],
  desde: string,
  hasta: string,
  excepciones: readonly ExcepcionSala[] = [],
): Tramo[] {
  const out: Tramo[] = [];
  const dias = diasEntre(desde, hasta);
  const ordenadas = [...salas].sort(
    (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"),
  );
  for (let i = 0; i <= dias; i++) {
    const fecha = sumarDias(desde, i);
    for (const s of ordenadas)
      for (const turno of ORDEN_TURNOS)
        out.push({ salaId: s.id, fecha, turno, ...duenoDelTramo(s, fecha, turno, excepciones) });
  }
  return out;
}

// ── Qué se ve de un tramo ────────────────────────────────────────────────────

/** Lo mínimo de un servicio del hospital para nombrarlo. */
export interface ServicioNombrado {
  id: string;
  nombre: string;
  abreviatura: string;
}

/**
 * Dueño a la vista: «Traumatología y Ortopedia», «Colegiada», «Sin turno», «Cerrada»; con nota
 * «No se ofrece» si el tramo es de un servicio que no ofrece sus huecos.
 */
export function etiquetaTramo(
  dueno: Pick<DuenoTramo, "asignacion" | "servicioHospitalId" | "ofrecido">,
  servicios: ReadonlyMap<string, ServicioNombrado>,
): { titulo: string; nota: string | null } {
  switch (dueno.asignacion) {
    case "colegiada":
      return { titulo: "Colegiada", nota: null };
    case "sin_turno":
      return { titulo: "Sin turno", nota: null };
    case "cerrada":
      return { titulo: "Cerrada", nota: null };
    case "servicio": {
      const s = dueno.servicioHospitalId ? servicios.get(dueno.servicioHospitalId) : undefined;
      return { titulo: s?.nombre ?? "Servicio", nota: dueno.ofrecido ? null : "No se ofrece" };
    }
  }
}

/**
 * Cómo se ve un hueco libre del tramo para quien mira: «Libre» (su tramo o colegiada),
 * «Disponible» (de otro servicio que ofrece sus huecos), «Solo ORT» (de otro que no los ofrece) o
 * null (sin turno o cerrada: no hay hueco).
 */
export function etiquetaHueco(
  dueno: Pick<DuenoTramo, "asignacion" | "servicioHospitalId" | "ofrecido">,
  servicioPropio: string | null,
  servicios: ReadonlyMap<string, ServicioNombrado>,
): string | null {
  if (dueno.asignacion === "sin_turno" || dueno.asignacion === "cerrada") return null;
  if (dueno.asignacion === "colegiada") return "Libre";
  if (dueno.servicioHospitalId === servicioPropio) return "Libre";
  if (dueno.ofrecido) return "Disponible";
  const s = dueno.servicioHospitalId ? servicios.get(dueno.servicioHospitalId) : undefined;
  return `Solo ${s?.abreviatura ?? "su servicio"}`;
}

// ── Reglas de la configuración de una sala (espejo de app.fn_guardar_sala) ──

/** ¿Puede ese servicio usar la sala (cargar en sus casillas o colegiada)? */
export function admiteServicio(sala: SalaConfig, servicioHospitalId: string): boolean {
  if (sala.fija) return sala.fija === servicioHospitalId;
  return sala.admite === "todos" || sala.permitidos.includes(servicioHospitalId);
}

/** Los servicios con alguna casilla en la semana tipo, en orden de aparición (lunes a domingo). */
export function serviciosEnSemana(sala: Pick<SalaConfig, "semana" | "turnos">): string[] {
  const out: string[] = [];
  const orden = [...sala.semana].sort(
    (a, b) => a.dia - b.dia || ORDEN_TURNOS.indexOf(a.turno) - ORDEN_TURNOS.indexOf(b.turno),
  );
  for (const c of orden)
    if (
      c.asignacion === "servicio" &&
      c.servicioHospitalId &&
      sala.turnos.includes(c.turno) &&
      !out.includes(c.servicioHospitalId)
    )
      out.push(c.servicioHospitalId);
  return out;
}

/** Semana tipo completa (7 × 3) de una sala fija: toda de ese servicio. */
export function semanaDeSalaFija(servicioHospitalId: string): CasillaSemana[] {
  return DIAS_SEMANA_TIPO.flatMap((dia) =>
    ORDEN_TURNOS.map((turno) => ({
      dia,
      turno,
      asignacion: "servicio" as const,
      servicioHospitalId,
    })),
  );
}

/** Semana tipo de una sala nueva: toda colegiada. */
export function semanaDeSalaNueva(): CasillaSemana[] {
  return DIAS_SEMANA_TIPO.flatMap((dia) =>
    ORDEN_TURNOS.map((turno) => ({
      dia,
      turno,
      asignacion: "colegiada" as const,
      servicioHospitalId: null,
    })),
  );
}

/** Lo de fábrica de una sala nueva (`app.fn_guardar_sala(null, {})`). */
export const SALA_NUEVA = {
  turnos: ["matutino", "vespertino"] as readonly TurnoQuirurgico[],
  operaFinDeSemana: true,
  ofreceHuecos: true,
  admite: "todos" as AdmiteSala,
} as const;

/** «Sala N»: el primer número libre a partir de cuántas salas hay + 1 (como la base). */
export function nombreSalaNueva(salas: readonly Pick<SalaConfig, "nombre">[]): string {
  const usados = new Set(salas.map((s) => s.nombre.toLowerCase()));
  let n = salas.length + 1;
  while (usados.has(`sala ${n}`)) n++;
  return `Sala ${n}`;
}

/** Volverse fija de un servicio (o cambiar de servicio): la semana pasa toda a él. */
export function fijarSala(sala: SalaConfig, servicioHospitalId: string): SalaConfig {
  return {
    ...sala,
    fija: servicioHospitalId,
    semana: semanaDeSalaFija(servicioHospitalId),
    // La primera vez apaga «ofrecer los huecos libres»; cambiar de servicio no lo toca.
    ofreceHuecos: sala.fija ? sala.ofreceHuecos : false,
  };
}

/** Dejar de ser fija: la semana se queda; en una sala de lista, el servicio entra a la lista. */
export function soltarSalaFija(sala: SalaConfig): SalaConfig {
  if (!sala.fija) return sala;
  const permitidos =
    sala.admite === "lista" && !sala.permitidos.includes(sala.fija)
      ? [...sala.permitidos, sala.fija]
      : sala.permitidos;
  return { ...sala, fija: null, permitidos };
}

/** Pasar a «lista»: entran los que ya tienen casillas (y el fijo, si lo hay). */
export function pasarALista(sala: SalaConfig): SalaConfig {
  if (sala.admite === "lista") return sala;
  const entran = sala.semana
    .filter((c) => c.asignacion === "servicio" && c.servicioHospitalId)
    .map((c) => c.servicioHospitalId!);
  if (sala.fija) entran.push(sala.fija);
  const permitidos = [...sala.permitidos];
  for (const s of entran) if (!permitidos.includes(s)) permitidos.push(s);
  return { ...sala, admite: "lista", permitidos };
}

/**
 * Quitar un servicio de la lista: sus casillas pasan a «Colegiada». Devuelve la sala y cuántas
 * casillas de turnos que opera cambiaron (para el aviso «Sus N casillas pasaron a Colegiada»). Las
 * excepciones de hoy en adelante de ese servicio también pasan a colegiada (las cambia la base).
 */
export function quitarPermitido(
  sala: SalaConfig,
  servicioHospitalId: string,
): { sala: SalaConfig; casillas: number } {
  const permitidos = sala.permitidos.filter((x) => x !== servicioHospitalId);
  if (sala.admite !== "lista" || sala.fija === servicioHospitalId)
    return { sala: { ...sala, permitidos }, casillas: 0 };
  let casillas = 0;
  const semana = sala.semana.map((c) => {
    if (c.servicioHospitalId !== servicioHospitalId) return c;
    if (sala.turnos.includes(c.turno)) casillas++;
    return { ...c, asignacion: "colegiada" as const, servicioHospitalId: null };
  });
  return { sala: { ...sala, permitidos, semana }, casillas };
}

/** Une dos listas en llano: «OFT, ORL y colegiada». */
export function yLista(partes: readonly string[]): string {
  if (partes.length < 2) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

/**
 * Resumen de una línea para la lista de salas (maqueta, `resumenTxt`): «Fija · ORT»,
 * «Fija · GIN · ofrece huecos», «OFT, ORL y colegiada», «Colegiada · todos»,
 * «ORT y colegiada · todos · no se ofrece», «Sin servicios elegidos», «Sin turnos».
 */
export function resumenSala(
  sala: SalaConfig,
  servicios: ReadonlyMap<string, ServicioNombrado>,
): string {
  const ab = (id: string) => servicios.get(id)?.abreviatura ?? "?";
  if (sala.fija) return `Fija · ${ab(sala.fija)}${sala.ofreceHuecos ? " · ofrece huecos" : ""}`;
  const enTurno = sala.semana.filter((c) => sala.turnos.includes(c.turno));
  const col = enTurno.some((c) => c.asignacion === "colegiada");
  const sv = serviciosEnSemana(sala);
  if (sala.admite === "lista") {
    const L = sala.permitidos.map(ab);
    return L.length ? yLista(col ? [...L, "colegiada"] : L) : "Sin servicios elegidos";
  }
  if (!sv.length) return col ? "Colegiada · todos" : "Sin turnos";
  return `${yLista([...sv.map(ab), ...(col ? ["colegiada"] : [])])} · todos${
    sala.ofreceHuecos ? "" : " · no se ofrece"
  }`;
}

// ── Lectura de la base ───────────────────────────────────────────────────────

/** Una sala como la devuelve `app.configuracion_quirofano()` (snake_case). */
export interface SalaBd {
  id: string;
  nombre: string;
  orden: number;
  fija: string | null;
  admite: AdmiteSala;
  permitidos: string[];
  ofrece_huecos: boolean;
  turnos: TurnoQuirurgico[];
  opera_fin_de_semana: boolean;
  version: number;
  semana: {
    dia: number;
    turno: TurnoQuirurgico;
    asignacion: CasillaSemana["asignacion"];
    servicio_hospital_id: string | null;
  }[];
}

export interface ExcepcionBd {
  id: string;
  sala_id: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  asignacion: ExcepcionSala["asignacion"];
  servicio_hospital_id: string | null;
  motivo: string | null;
}

export function salaDeLaBase(s: SalaBd): SalaConfig {
  return {
    id: s.id,
    nombre: s.nombre,
    orden: s.orden,
    fija: s.fija,
    admite: s.admite,
    permitidos: s.permitidos ?? [],
    ofreceHuecos: s.ofrece_huecos,
    turnos: s.turnos ?? [],
    operaFinDeSemana: s.opera_fin_de_semana,
    version: s.version,
    semana: (s.semana ?? []).map((c) => ({
      dia: c.dia,
      turno: c.turno,
      asignacion: c.asignacion,
      servicioHospitalId: c.servicio_hospital_id,
    })),
  };
}

export function excepcionDeLaBase(e: ExcepcionBd): ExcepcionSala {
  return {
    id: e.id,
    salaId: e.sala_id,
    fecha: e.fecha,
    turno: e.turno,
    asignacion: e.asignacion,
    servicioHospitalId: e.servicio_hospital_id,
    motivo: e.motivo,
  };
}

/** Casillas para `app.fn_guardar_semana_tipo` (snake_case). */
export function casillasParaGuardar(casillas: readonly CasillaSemana[]) {
  return casillas.map((c) => ({
    dia: c.dia,
    turno: c.turno,
    asignacion: c.asignacion,
    servicio_hospital_id: c.asignacion === "servicio" ? c.servicioHospitalId : null,
  }));
}
