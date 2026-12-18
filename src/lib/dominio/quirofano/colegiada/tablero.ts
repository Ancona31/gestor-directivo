/**
 * Tablero colegiado (E4B; especificación `quirofano-colegiada.md` §2–§7, maqueta aprobada
 * `quirofano-colegiada.html`: `vTablero`, `semana`, `tablero`, `canAddAt`, `revisar`, `colores`).
 *
 * Tipos de la pantalla y su lectura desde `app.tablero_colegiado` (0989), y la lógica pura que la
 * pantalla usa para no ofrecer lo que la base va a rechazar: quién carga dónde (espejo de
 * `app.colegiada_lugar`, 0986), huecos y avisos (regla de oro: nada se encima; preparación y fin
 * de turno solo avisan) y colores que no se repiten entre los servicios que comparten sala ese día.
 * La base es la que manda: esto solo decide qué se ofrece y qué se dice antes de intentarlo.
 */
import { colorDe, coloresSinChoque, PALETA_SERVICIOS, type ColorServicio } from "../colores";
import { esFinDeSemana, sumarDias } from "../dia";
import { esTipoSangre, type Sangre } from "../sangre";
import {
  huecosLibres,
  minutoAbsoluto,
  NOMBRE_TURNO,
  revisarLugar,
  textoAviso,
  turnoDelMinuto,
  ventanaDeTurno,
  type HorarioTurno,
  type Intervalo,
  type TurnoQuirurgico,
} from "../tiempo";
import type { EstadoMaterial, FaseCiclo } from "../tipos";
import { MOTIVO_FASE, type GrupoSesion } from "../ciclo";
import { noRealizadaDeLaBase, type NoRealizadaBd } from "../tablero/adaptador";
import type { NoRealizada } from "../tablero/tipos";

/* ── Tipos ─────────────────────────────────────────────────────────────── */

export type Asignacion = "servicio" | "colegiada" | "sin_turno" | "cerrada";

/** Respecto del servicio que opera: su sala, colegiada, hueco que otro ofrece, de otro, sin turno. */
export type ClaseTramo = "propio" | "colegiada" | "disponible" | "ajeno" | "sin_turno";

export interface ServicioColegiado {
  id: string;
  nombre: string;
  abreviatura: string;
  color: number;
  opera: boolean;
  /** Usa Argus (tiene Piso y registra sus suspendidas en la app). */
  argus: boolean;
}

export interface SalaColegiada {
  id: string;
  nombre: string;
  orden: number;
  turnos: TurnoQuirurgico[];
  finDeSemana: boolean;
  admite: "todos" | "lista";
  permitidos: string[];
  ofreceHuecos: boolean;
  /** Servicio del hospital dueño (sala fija), o null. */
  fija: string | null;
}

export interface TramoSala {
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico;
  asignacion: Asignacion;
  servicioHospitalId: string | null;
  ofrecido: boolean;
}

export interface CicloVista {
  id: string;
  desde: string;
  hasta: string;
  fase: FaseCiclo;
  juntaEn: string;
  version: number;
}

export interface CirugiaColegiada {
  /** id de `programaciones_quirofano`. */
  id: string;
  version: number;
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  inicioMin: number;
  duracionMin: number;
  estado: "propuesta" | "programada" | "realizada";
  /** Propuesta que la junta ya autorizó. */
  autorizada: boolean;
  tramo: ClaseTramo;
  servicioHospitalId: string;
  /** De un servicio de Argus (cirugía con Piso o consulta externa) o del formulario corto. */
  tipo: "argus" | "otro";
  paciente: string;
  nss: string;
  agregado: string;
  edad: number | null;
  diagnostico: string;
  diagnosticoCie10: string;
  procedimiento: string;
  procedimientoCie9: string;
  cirujano: string;
  material: { nombre: string; estado: EstadoMaterial } | null;
  sangre: Sangre | null;
  /** Paciente de Piso: para el aviso antes de moverlo. */
  hospitalizado: { cama: string | null; dias: number } | null;
  /** Piso 0960: programado con laboratorios alterados: sus textos (letrero rojo). */
  labsAlterados: string[] | null;
  cambioPosterior: boolean;
  /** Compromisos pendientes de la junta sobre esta cirugía. */
  compromisos: number;
  /** La sesión es responsable de alguno de sus compromisos. */
  misCompromisos: boolean;
  solicitud: { id: string; tipo: "mover" | "cancelar" | "agregar" } | null;
  /** La sesión la puede mover o quitar (lo decide la base con la fase y el servicio). */
  movible: boolean;
}

export interface SesionTablero {
  grupo: GrupoSesion | null;
  moderador: boolean;
  /** El servicio del hospital que opera la sesión (jefe, suplente o médico de la colegiada). */
  servicioHospitalId: string | null;
  personalId: string | null;
  /** Programa de su lista de listos (jefe o suplente de un servicio de Argus). */
  listos: boolean;
}

export interface TableroColegiado {
  hoy: string;
  zona: string;
  desde: string;
  hasta: string;
  estrenado: boolean;
  sesion: SesionTablero;
  preparacionMin: number;
  turnos: HorarioTurno[];
  servicios: ServicioColegiado[];
  salas: SalaColegiada[];
  tramos: TramoSala[];
  /** Días sin quirófano: fecha → motivo. */
  cerrados: Record<string, string>;
  festivos: Record<string, string>;
  pausada: boolean;
  ciclos: CicloVista[];
  cirugias: CirugiaColegiada[];
  /**
   * 1139: suspendidas y canceladas de hoy y de días pasados, en el lugar que tenían (solo
   * informativas: nunca están en `cirugias` ni se mueven).
   */
  noRealizadas?: NoRealizadaColegiada[];
}

/** Una suspendida o cancelada del tablero colegiado (1139): la cirugía como se ve y su causa. */
export interface NoRealizadaColegiada {
  cirugia: CirugiaColegiada;
  datos: NoRealizada;
}

/* ── Lectura de la base ────────────────────────────────────────────────── */

type Crudo = Record<string, unknown>;
const obj = (v: unknown): Crudo => (v && typeof v === "object" ? (v as Crudo) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const bool = (v: unknown): boolean => v === true;
const TURNOS: readonly TurnoQuirurgico[] = ["matutino", "vespertino", "nocturno"];
const esTurno = (v: unknown): v is TurnoQuirurgico =>
  typeof v === "string" && (TURNOS as readonly string[]).includes(v);
const FASES: readonly FaseCiclo[] = [
  "por_abrir",
  "carga",
  "en_sesion",
  "congelada",
  "cerrada",
  "pausada",
];
const esFase = (v: unknown): v is FaseCiclo =>
  typeof v === "string" && (FASES as readonly string[]).includes(v);
const CLASES: readonly ClaseTramo[] = ["propio", "colegiada", "disponible", "ajeno", "sin_turno"];
const MATERIALES: readonly EstadoMaterial[] = ["solicitado", "confirmado", "sin_existencia"];

function sangreDe(v: unknown): Sangre | null {
  const s = obj(v);
  const p = num(s.paquetes, 0);
  const t = txt(s.tipo);
  return p >= 1 && esTipoSangre(t) ? { paquetes: p, tipo: t } : null;
}

export function cirugiaDeLaBase(v: unknown): CirugiaColegiada {
  const c = obj(v);
  const m = c.material ? obj(c.material) : null;
  const h = c.hospitalizado ? obj(c.hospitalizado) : null;
  const s = c.solicitud ? obj(c.solicitud) : null;
  const estado = txt(c.estado);
  const tramo = txt(c.tramo) as ClaseTramo;
  const ms = txt(m?.estado) as EstadoMaterial;
  const tipoSol = txt(s?.tipo);
  return {
    id: txt(c.id),
    version: num(c.version, 1),
    salaId: txt(c.sala_id),
    fecha: txt(c.fecha),
    turno: esTurno(c.turno) ? c.turno : null,
    inicioMin: num(c.inicio_min),
    duracionMin: num(c.duracion_min, 30),
    estado: estado === "propuesta" || estado === "realizada" ? estado : "programada",
    autorizada: bool(c.autorizada),
    tramo: CLASES.includes(tramo) ? tramo : "colegiada",
    servicioHospitalId: txt(c.servicio_hospital_id),
    tipo: c.tipo === "argus" ? "argus" : "otro",
    paciente: txt(c.paciente),
    nss: txt(c.nss),
    agregado: txt(c.agregado),
    edad: typeof c.edad === "number" ? c.edad : null,
    diagnostico: txt(c.diagnostico),
    diagnosticoCie10: txt(c.diagnostico_cie10),
    procedimiento: txt(c.procedimiento),
    procedimientoCie9: txt(c.procedimiento_cie9),
    cirujano: txt(c.cirujano),
    material: m
      ? { nombre: txt(m.nombre, "Material"), estado: MATERIALES.includes(ms) ? ms : "solicitado" }
      : null,
    sangre: sangreDe(c.sangre),
    hospitalizado: h
      ? { cama: typeof h.cama === "string" ? h.cama : null, dias: num(h.dias) }
      : null,
    labsAlterados: (() => {
      const l = lista(c.labs_alterados).filter((x): x is string => typeof x === "string");
      return l.length ? l : null;
    })(),
    cambioPosterior: bool(c.cambio_posterior),
    compromisos: num(c.compromisos),
    misCompromisos: bool(c.mis_compromisos),
    solicitud:
      s && (tipoSol === "mover" || tipoSol === "cancelar" || tipoSol === "agregar")
        ? { id: txt(s.id), tipo: tipoSol }
        : null,
    movible: bool(c.movible),
  };
}

export function tableroDeLaBase(crudo: unknown): TableroColegiado {
  const t = obj(crudo);
  const s = obj(t.sesion);
  const registro = (v: unknown): Record<string, string> =>
    Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, txt(x)]));
  return {
    hoy: txt(t.hoy),
    zona: txt(t.zona, "UTC"),
    desde: txt(t.desde),
    hasta: txt(t.hasta),
    estrenado: bool(t.estrenado),
    sesion: {
      grupo: (txt(s.grupo) || null) as GrupoSesion | null,
      moderador: bool(s.moderador),
      servicioHospitalId: txt(s.servicio_hospital_id) || null,
      personalId: txt(s.personal_id) || null,
      listos: bool(s.listos),
    },
    preparacionMin: num(t.preparacion_min, 45),
    turnos: lista(t.turnos)
      .map(obj)
      .filter((x) => esTurno(x.turno))
      .map((x) => ({
        turno: x.turno as TurnoQuirurgico,
        inicio: txt(x.inicio),
        fin: txt(x.fin),
      })),
    servicios: lista(t.servicios)
      .map(obj)
      .map((x) => ({
        id: txt(x.id),
        nombre: txt(x.nombre),
        abreviatura: txt(x.abreviatura),
        color: num(x.color),
        opera: bool(x.opera),
        argus: bool(x.argus),
      })),
    salas: lista(t.salas)
      .map(obj)
      .map((x) => ({
        id: txt(x.id),
        nombre: txt(x.nombre),
        orden: num(x.orden),
        turnos: lista(x.turnos).filter(esTurno),
        finDeSemana: bool(x.fin_de_semana),
        admite: x.admite === "lista" ? "lista" : "todos",
        permitidos: lista(x.permitidos).map((p) => txt(p)),
        ofreceHuecos: bool(x.ofrece_huecos),
        fija: txt(x.fija) || null,
      })),
    tramos: lista(t.tramos)
      .map(obj)
      .filter((x) => esTurno(x.turno))
      .map((x) => ({
        salaId: txt(x.sala_id),
        fecha: txt(x.fecha),
        turno: x.turno as TurnoQuirurgico,
        asignacion: (["servicio", "colegiada", "cerrada"].includes(txt(x.asignacion))
          ? txt(x.asignacion)
          : "sin_turno") as Asignacion,
        servicioHospitalId: txt(x.servicio_hospital_id) || null,
        ofrecido: bool(x.ofrecido),
      })),
    cerrados: registro(t.cerrados),
    festivos: registro(t.festivos),
    pausada: bool(t.pausada),
    ciclos: lista(t.ciclos)
      .map(obj)
      .map((x) => ({
        id: txt(x.id),
        desde: txt(x.desde),
        hasta: txt(x.hasta),
        fase: esFase(x.fase) ? x.fase : "por_abrir",
        juntaEn: txt(x.junta_en),
        version: num(x.version, 1),
      })),
    cirugias: lista(t.cirugias).map(cirugiaDeLaBase),
    noRealizadas: lista(t.no_realizadas).flatMap((v) => {
      const datos = noRealizadaDeLaBase(
        obj(v).no_realizada as NoRealizadaBd | null,
        txt(t.zona, "UTC"),
        false,
      );
      return datos ? [{ cirugia: { ...cirugiaDeLaBase(v), movible: false }, datos }] : [];
    }),
  };
}

/* ── Consultas ─────────────────────────────────────────────────────────── */

export const claveTramo = (salaId: string, fecha: string, turno: TurnoQuirurgico) =>
  `${salaId}|${fecha}|${turno}`;

/** Índice de los tramos (sala, fecha, turno). */
export function indiceTramos(t: Pick<TableroColegiado, "tramos">): Map<string, TramoSala> {
  return new Map(t.tramos.map((x) => [claveTramo(x.salaId, x.fecha, x.turno), x]));
}

export function servicioDe(
  t: Pick<TableroColegiado, "servicios">,
  id: string | null | undefined,
): ServicioColegiado | null {
  return (id && t.servicios.find((s) => s.id === id)) || null;
}

/** El ciclo que reparte esa fecha (o null). */
export function cicloDe(t: Pick<TableroColegiado, "ciclos">, fecha: string): CicloVista | null {
  return t.ciclos.find((c) => c.desde <= fecha && fecha <= c.hasta) ?? null;
}

/** La fase que manda ese día (espejo de `app.colegiada_regla_carga`). */
export function faseDe(t: Pick<TableroColegiado, "ciclos" | "pausada">, fecha: string): FaseCiclo {
  const c = cicloDe(t, fecha);
  if (c) return c.fase;
  return t.pausada ? "pausada" : "por_abrir";
}

/** La clase de un tramo para el servicio que opera. */
export function claseDe(tramo: TramoSala | null | undefined, servicio: string | null): ClaseTramo {
  if (!tramo || tramo.asignacion === "sin_turno" || tramo.asignacion === "cerrada")
    return "sin_turno";
  if (tramo.asignacion === "colegiada") return "colegiada";
  if (servicio && tramo.servicioHospitalId === servicio) return "propio";
  return tramo.ofrecido ? "disponible" : "ajeno";
}

/** ¿Opera la sala ese turno ese día? (Un tramo de la base que no sea «sin turno» ni cerrado.) */
export function operaTramo(tramo: TramoSala | null | undefined): boolean {
  return !!tramo && tramo.asignacion !== "sin_turno" && tramo.asignacion !== "cerrada";
}

/** Dueño de un tramo a la vista: «Ortopedia», «Colegiada», «Disponible», «No se ofrece», «Sin turno». */
export function textoDueno(
  t: Pick<TableroColegiado, "servicios">,
  tramo: TramoSala | null | undefined,
  corto = false,
): string {
  if (!tramo || tramo.asignacion === "sin_turno") return "Sin turno";
  if (tramo.asignacion === "cerrada") return "Cerrada";
  if (tramo.asignacion === "colegiada") return corto ? "Col." : "Colegiada";
  const s = servicioDe(t, tramo.servicioHospitalId);
  const nombre = corto ? (s?.abreviatura ?? "—") : (s?.nombre ?? "Otro servicio");
  return tramo.ofrecido ? nombre : `${nombre}${corto ? "" : " · no se ofrece"}`;
}

export interface Permiso {
  ok: boolean;
  /** Por qué no (en llano), o el aviso del moderador. */
  motivo: string | null;
  /** El estado con que nacería: programada (sala propia, hospitalizado o tras el cierre) o propuesta. */
  estado?: "propuesta" | "programada";
  /** Después del cierre: el moderador pone motivo; el servicio solicita el cambio. */
  trasCierre?: boolean;
  /** Después del cierre, quien no modera lo pide como solicitud. */
  solicitud?: boolean;
}

/**
 * ¿Puede la sesión cargar (o mover) una cirugía de ese servicio en ese tramo? Espejo de
 * `app.colegiada_lugar`: el moderador, en cualquier lugar (sala de otro que no se ofrece o sin
 * turno, con aviso) salvo una sala cerrada; los demás, su sala propia siempre y la colegiada o el
 * hueco disponible según la fase; después del cierre, solo solicitando el cambio.
 */
export function permisoEn(
  t: Pick<TableroColegiado, "sesion" | "salas" | "ciclos" | "pausada" | "servicios">,
  tramo: TramoSala | null | undefined,
  servicio: string | null,
  piso = false,
): Permiso {
  const mod = t.sesion.moderador;
  if (!mod && (!t.sesion.servicioHospitalId || t.sesion.servicioHospitalId !== servicio))
    return {
      ok: false,
      motivo: t.sesion.servicioHospitalId
        ? "Solo cargas cirugías de tu servicio."
        : "Ves el tablero y tus compromisos; no cargas cirugías.",
    };
  if (!tramo) return { ok: false, motivo: "La sala no opera en ese turno." };
  if (tramo.asignacion === "cerrada") return { ok: false, motivo: "La sala está cerrada ese día." };
  const clase = claseDe(tramo, servicio);
  if (clase === "propio") return { ok: true, motivo: null, estado: "programada" };
  let aviso: string | null = null;
  if (clase === "sin_turno" || clase === "ajeno") {
    const no =
      clase === "sin_turno"
        ? "La sala no opera en ese turno."
        : "Ese turno es de otro servicio y no se ofrece.";
    if (!mod) return { ok: false, motivo: no };
    aviso = `${no.replace(/\.$/, "")}; como moderador sí puedes ponerla aquí.`;
  }
  const sala = t.salas.find((s) => s.id === tramo.salaId);
  if (
    sala &&
    sala.admite === "lista" &&
    (clase === "colegiada" || clase === "disponible") &&
    servicio &&
    !sala.permitidos.includes(servicio)
  ) {
    const no = "Esa sala solo la usan los servicios que eligió el hospital.";
    if (!mod) return { ok: false, motivo: no };
    aviso = `${no.replace(/\.$/, "")}; como moderador sí puedes ponerla aquí.`;
  }
  const fase = faseDe(t, tramo.fecha);
  if (piso) return { ok: true, motivo: aviso, estado: "programada" };
  if (mod)
    return fase === "cerrada"
      ? { ok: true, motivo: aviso, estado: "programada", trasCierre: true }
      : { ok: true, motivo: aviso, estado: "propuesta" };
  if (fase === "carga") return { ok: true, motivo: null, estado: "propuesta" };
  if (fase === "cerrada") return { ok: false, motivo: MOTIVO_FASE.cerrada, solicitud: true };
  return { ok: false, motivo: MOTIVO_FASE[fase] ?? "Ahora no se carga en salas colegiadas." };
}

/** Las cirugías de una sala alrededor de una fecha, en minutos desde la medianoche de esa fecha. */
export function ocupadasDe(
  t: Pick<TableroColegiado, "cirugias">,
  salaId: string,
  fecha: string,
  excluir?: string | readonly string[],
): (Intervalo & { cirugia: CirugiaColegiada })[] {
  const fuera = new Set(typeof excluir === "string" ? [excluir] : (excluir ?? []));
  const ayer = sumarDias(fecha, -1);
  const manana = sumarDias(fecha, 1);
  return t.cirugias
    .filter(
      (c) =>
        c.salaId === salaId &&
        !fuera.has(c.id) &&
        (c.fecha === fecha || c.fecha === ayer || c.fecha === manana),
    )
    .map((c) => {
      const inicio = minutoAbsoluto(fecha, c.fecha, c.inicioMin);
      return { inicio, fin: inicio + c.duracionMin, cirugia: c };
    });
}

export function ventanaDe(t: Pick<TableroColegiado, "turnos">, turno: TurnoQuirurgico) {
  const h = t.turnos.find((x) => x.turno === turno);
  return h ? ventanaDeTurno(h) : null;
}

/** Huecos libres de una celda (sala, día, turno) de al menos `minimo` minutos, con preparación. */
export function huecosDeCelda(
  t: Pick<TableroColegiado, "cirugias" | "turnos" | "preparacionMin">,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
  minimo = 30,
  excluir?: string,
): Intervalo[] {
  const v = ventanaDe(t, turno);
  if (!v) return [];
  return huecosLibres({
    ocupadas: ocupadasDe(t, salaId, fecha, excluir),
    ventana: v,
    preparacionMin: t.preparacionMin,
    minimoMin: minimo,
  });
}

/** El primer horario libre del tramo para esa duración (con preparación); si no, sin ella. */
export function primerLibre(
  t: Pick<TableroColegiado, "cirugias" | "turnos" | "preparacionMin">,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
  duracionMin: number,
  excluir?: string,
): number | null {
  const v = ventanaDe(t, turno);
  if (!v) return null;
  const h = huecosDeCelda(t, salaId, fecha, turno, duracionMin, excluir);
  if (h.length) return h[0].inicio;
  const oc = ocupadasDe(t, salaId, fecha, excluir);
  for (let a = v.inicio; a < v.fin; a += 15)
    if (!oc.some((o) => o.inicio < a + duracionMin && a < o.fin)) return a;
  return null;
}

export interface RevisionColegiada {
  /** La cirugía con la que se encima (no se puede: nada se encima). */
  encima: CirugiaColegiada | null;
  /** Avisos que no impiden (preparación, fin de turno, fuera de turno, festivo). */
  avisos: string[];
}

/** ¿Cabe ahí? Bloquea solo si se encima; lo demás avisa (espejo de `app.quirofano_avisos`). */
export function revisarEn(
  t: Pick<TableroColegiado, "cirugias" | "turnos" | "preparacionMin" | "festivos">,
  salaId: string,
  fecha: string,
  inicioMin: number,
  duracionMin: number,
  excluir?: string,
): RevisionColegiada {
  const oc = ocupadasDe(t, salaId, fecha, excluir);
  const turno = turnoDelMinuto(inicioMin, t.turnos);
  const r = revisarLugar({
    ocupadas: oc,
    lugar: { inicio: inicioMin, fin: inicioMin + duracionMin },
    ventana: turno ? ventanaDe(t, turno) : null,
    preparacionMin: t.preparacionMin,
  });
  if (r.encima) return { encima: r.encima.cirugia, avisos: [] };
  const avisos = r.avisos.map((a) =>
    textoAviso(a, t.preparacionMin, turno ? NOMBRE_TURNO[turno] : undefined),
  );
  if (t.festivos[fecha]) avisos.push(`Es día festivo: ${t.festivos[fecha]}.`);
  return { encima: null, avisos };
}

/* ── Colores ───────────────────────────────────────────────────────────── */

/**
 * Colores de un día: cada servicio conserva el suyo salvo que lo tenga otro con quien comparte
 * sala ese día; entonces toma uno libre (como la maqueta, `colores(d)`). La abreviatura identifica.
 */
export function coloresDelDia(
  t: Pick<TableroColegiado, "cirugias" | "servicios">,
  fecha: string,
): Map<string, number> {
  const porSala = new Map<string, Set<string>>();
  for (const c of t.cirugias)
    if (c.fecha === fecha) {
      const s = porSala.get(c.salaId) ?? new Set<string>();
      s.add(c.servicioHospitalId);
      porSala.set(c.salaId, s);
    }
  const vecinos = new Map<string, Set<string>>();
  for (const s of porSala.values())
    for (const a of s)
      for (const b of s)
        if (a !== b) {
          const v = vecinos.get(a) ?? new Set<string>();
          v.add(b);
          vecinos.set(a, v);
        }
  const out = new Map<string, number>();
  for (const sv of t.servicios) {
    const otros = vecinos.get(sv.id);
    if (!sv.opera || !otros) {
      out.set(sv.id, sv.color);
      continue;
    }
    const usados = [...otros].map((b) => out.get(b) ?? null).filter((x): x is number => x !== null);
    const deseados = [...otros]
      .filter((b) => !out.has(b))
      .map((b) => servicioDe(t, b)?.color)
      .filter((x): x is number => x !== undefined);
    if (!usados.includes(sv.color)) {
      out.set(sv.id, sv.color);
      continue;
    }
    const evitar = new Set([...usados, ...deseados]);
    const libre = PALETA_SERVICIOS.findIndex((_, i) => !evitar.has(i));
    out.set(sv.id, libre >= 0 ? libre : sv.color);
  }
  return out;
}

/** El color con que se pinta un servicio ese día (gris si solo asiste o si se resalta otro). */
export function colorEn(
  t: Pick<TableroColegiado, "servicios">,
  servicioId: string,
  colores: Map<string, number> | null,
  gris = false,
): ColorServicio {
  const s = servicioDe(t, servicioId);
  if (!s || gris) return colorDe({ color: 0, opera: false });
  const c = colores?.get(servicioId) ?? s.color;
  return colorDe({ color: c, opera: s.opera });
}

/** Colores de los servicios de una lista (leyenda): sin choque entre ellos. */
export function coloresDeLista(servicios: readonly ServicioColegiado[]): Map<string, number> {
  return coloresSinChoque(servicios.filter((s) => s.opera));
}

/* ── Textos ────────────────────────────────────────────────────────────── */

/** «Este paciente lleva 6 días hospitalizado y está en la cama 12. ¿Desea moverlo?» */
export function avisoHospitalizado(c: Pick<CirugiaColegiada, "hospitalizado">): string | null {
  if (!c.hospitalizado) return null;
  const d = c.hospitalizado.dias;
  const dias = `${d} ${d === 1 ? "día" : "días"}`;
  const cama = c.hospitalizado.cama ? ` y está en la cama ${c.hospitalizado.cama}` : "";
  return `Este paciente lleva ${dias} hospitalizado${cama}. ¿Desea moverlo?`;
}

/** Marca de estado de una cirugía en el tablero. */
export function marcaEstado(
  c: Pick<CirugiaColegiada, "estado" | "autorizada" | "tramo" | "hospitalizado">,
): { texto: string; tono: "linea" | "verde" | "gris" } {
  // QC1: el verde es de la operada (Ángel, 17-dic); programada y autorizada van en neutro.
  if (c.estado === "realizada") return { texto: "Operada", tono: "verde" };
  if (c.hospitalizado) return { texto: "Programado", tono: "gris" };
  if (c.estado === "propuesta") return { texto: "Propuesta", tono: "linea" };
  if (c.autorizada) return { texto: "Autorizada", tono: "gris" };
  return { texto: c.tramo === "propio" ? "Sala propia" : "Programada", tono: "gris" };
}

/** Apellidos (o el nombre corto) para la vista de semana. */
export function nombreCorto(paciente: string): string {
  const p = paciente.trim().split(/\s+/);
  return p.length > 2 ? p.slice(-2).join(" ") : paciente.trim();
}

/** Los turnos que se muestran de una sala esa semana: mañana y tarde siempre; noche si hay. */
export function turnosDeSala(
  t: Pick<TableroColegiado, "turnos" | "cirugias">,
  indice: Map<string, TramoSala>,
  sala: SalaColegiada,
  dias: readonly string[],
): TurnoQuirurgico[] {
  return t.turnos
    .map((h) => h.turno)
    .filter(
      (tr) =>
        tr !== "nocturno" ||
        dias.some(
          (f) =>
            operaTramo(indice.get(claveTramo(sala.id, f, tr))) ||
            t.cirugias.some((c) => c.salaId === sala.id && c.fecha === f && c.turno === tr),
        ),
    );
}

/** El turno en que se dibuja una cirugía (el suyo; fuera de turno, el que empieza después). */
export function turnoDeCirugia(
  t: Pick<TableroColegiado, "turnos">,
  c: Pick<CirugiaColegiada, "turno" | "inicioMin">,
): TurnoQuirurgico {
  if (c.turno) return c.turno;
  const despues = t.turnos
    .map((h) => ({ t: h.turno, v: ventanaDeTurno(h) }))
    .filter((x) => x.v.inicio > c.inicioMin)
    .sort((a, b) => a.v.inicio - b.v.inicio)[0];
  return despues?.t ?? "matutino";
}

/** ¿El día opera en fin de semana? (Para la etiqueta de jornada acumulada.) */
export const esJornadaAcumulada = esFinDeSemana;

/** Rápidos de compromiso (maqueta, «A qué»). */
export const RAPIDOS_COMPROMISO = [
  "Material listo",
  "Sangre disponible",
  "Cama de terapia",
  "Equipo",
  "Personal",
] as const;

/** Rechazo de una solicitud de cambio: un toque. */
export const MOTIVOS_RECHAZO = [
  { clave: "sin_hueco", texto: "Sin hueco" },
  { clave: "afecta_otro_servicio", texto: "Afecta a otro servicio" },
  { clave: "falta_material", texto: "Falta material" },
  { clave: "otro", texto: "Otro" },
] as const;
export type MotivoRechazo = (typeof MOTIVOS_RECHAZO)[number]["clave"];

/** Causas de un toque para la suspendida anotada a mano (maqueta, «Pendientes»). */
export const CAUSAS_SUSPENDIDA = [
  "Falta de tiempo quirúrgico",
  "No apto por Anestesiología",
  "Falta de material",
  "Falta de cama",
  "Otra",
] as const;

/** Duraciones de un toque en el formulario corto. */
export const DURACIONES_CORTO = [30, 45, 60, 90, 120, 150, 180, 240] as const;
