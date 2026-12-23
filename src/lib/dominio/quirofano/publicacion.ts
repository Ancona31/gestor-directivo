/**
 * Publicar el día y sus impresos (Q3A; quirofano-dia.md §1 y §2; plan técnico §7.4). Reglas puras:
 * leen lo que devuelve la base (`app.publicaciones_rango`, `app.fn_emitir_hoja_del_dia`,
 * `app.fn_emitir_hojas_quirurgicas`) y lo dejan en tipos de la app, con los textos de la banda y de
 * los impresos. Nada de zonas fijas: las horas locales ya vienen hechas de la base (zona de la
 * unidad) y los instantes se muestran con la zona que manda el servidor.
 */
import { paredEnZona } from "../fechas";
import { DIAS_SEMANA_CORTOS, MESES, diaSemana } from "./dia";
import { esRhNegativo, esTipoSangre, tipoVisible, type Sangre } from "./sangre";
import type { TurnoQuirurgico } from "./tiempo";

// ── Tipos ──────────────────────────────────────────────────────────────────────────────────────

export type TipoCambio = "movida" | "datos" | "nueva" | "quitada";

export interface LugarImpreso {
  sala: string;
  horaInicio: string;
  horaFin: string;
}

/** Lo que cambió de una cirugía desde la última publicación del día. */
export interface CambioTrasPublicar {
  cirugiaId: string;
  programacionId: string;
  paciente: string;
  tipo: TipoCambio;
  antes: LugarImpreso | null;
  ahora: LugarImpreso | null;
  /** Su hoja ya se reimprimió como está ahora. */
  reimpresa: boolean;
  /**
   * Quitada porque se suspendió o se canceló (0963): ya no va, pero no es un cambio de la
   * programación (sin «reimprimir» ni «cambió después de publicar»).
   */
  motivo?: MotivoQuitada | null;
}

export type MotivoQuitada = "suspendida" | "cancelada";

export interface PublicacionDia {
  id: string;
  version: number;
  publicadaEn: string;
  publicadaPor: string | null;
  cambios: CambioTrasPublicar[];
}

export interface EstadoPublicaciones {
  hoy: string | null;
  puedePublicar: boolean;
  /** Solo los días publicados (fecha → última versión). */
  dias: Record<string, PublicacionDia>;
}

export type EstadoMaterialImpreso = "solicitado" | "confirmado" | "sin_existencia";

/** Un renglón de la hoja del día (y el contenido de una hoja quirúrgica). */
export interface RenglonHoja {
  /** id de la programación. */
  id: string;
  cirugiaId: string;
  salaId: string;
  sala: string;
  salaOrden: number;
  fecha: string;
  turno: TurnoQuirurgico | null;
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  estado: string;
  origen: "piso" | "externa";
  paciente: string;
  nss: string;
  agregado: string;
  edad: number | null;
  sexo: "M" | "F" | null;
  alergias: string[];
  diagnostico: string;
  diagnosticoCie10: string;
  procedimiento: string;
  procedimientoCie9: string;
  cirujano: string;
  cirujanoMatricula: string | null;
  cama: string | null;
  mandadaPor: string | null;
  material: { nombre: string; estado: EstadoMaterialImpreso } | null;
  sangre: Sangre | null;
  notas: string | null;
  /** «11 de diciembre, turno matutino, primera hora». */
  nombre: string;
  folio: number | null;
  /** «ORT-000017»: lo que lleva el código de barras. */
  folioTexto: string | null;
}

export interface TurnoImpreso {
  turno: TurnoQuirurgico;
  inicio: string;
  fin: string;
}

export interface HojaDelDia {
  fecha: string;
  servicio: string;
  servicioHospital: string | null;
  turnos: TurnoImpreso[];
  salas: { id: string; nombre: string; orden: number }[];
  festivo: string | null;
  publicacion: Omit<PublicacionDia, "cambios"> | null;
  cambios: CambioTrasPublicar[];
  cirugias: RenglonHoja[];
  generadaEn: string;
}

export interface HojaQuirurgica extends RenglonHoja {
  /** El QR de la cirugía (0966: el mismo en cada impresión; va en `/q/<código>`). */
  token: string;
  cambio: CambioTrasPublicar | null;
}

export interface HojasQuirurgicas {
  fecha: string;
  servicio: string;
  servicioHospital: string | null;
  publicacion: Omit<PublicacionDia, "cambios"> | null;
  hojas: HojaQuirurgica[];
  generadaEn: string;
}

// ── Lectura de lo que manda la base ─────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {};
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const txt = (x: unknown): string => (typeof x === "string" ? x : "");
const txtONulo = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const num = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x)
    ? x
    : typeof x === "string" && x !== "" && Number.isFinite(Number(x))
      ? Number(x)
      : null;
const TURNOS: readonly string[] = ["matutino", "vespertino", "nocturno"];
const turnoDe = (x: unknown): TurnoQuirurgico | null =>
  typeof x === "string" && TURNOS.includes(x) ? (x as TurnoQuirurgico) : null;
const TIPOS_CAMBIO: readonly string[] = ["movida", "datos", "nueva", "quitada"];

function lugar(x: unknown): LugarImpreso | null {
  const o = obj(x);
  if (!Object.keys(o).length) return null;
  return { sala: txt(o.sala), horaInicio: txt(o.hora_inicio), horaFin: txt(o.hora_fin) };
}

export function cambioDeLaBase(x: unknown): CambioTrasPublicar | null {
  const o = obj(x);
  const tipo = txt(o.tipo);
  if (!TIPOS_CAMBIO.includes(tipo) || !txt(o.cirugia_id)) return null;
  return {
    cirugiaId: txt(o.cirugia_id),
    programacionId: txt(o.programacion_id),
    paciente: txt(o.paciente),
    tipo: tipo as TipoCambio,
    antes: lugar(o.antes),
    ahora: lugar(o.ahora),
    reimpresa: o.reimpresa === true,
    motivo: o.motivo === "suspendida" || o.motivo === "cancelada" ? o.motivo : null,
  };
}

const cambios = (x: unknown) =>
  arr(x)
    .map(cambioDeLaBase)
    .filter((c): c is CambioTrasPublicar => c !== null);

function publicacion(x: unknown): Omit<PublicacionDia, "cambios"> | null {
  const o = obj(x);
  if (!txt(o.id)) return null;
  return {
    id: txt(o.id),
    version: num(o.version) ?? 1,
    publicadaEn: txt(o.publicada_en),
    publicadaPor: txtONulo(o.publicada_por),
  };
}

export function estadoPublicacionesDeLaBase(x: unknown): EstadoPublicaciones {
  const o = obj(x);
  const dias: Record<string, PublicacionDia> = {};
  for (const [fecha, d] of Object.entries(obj(o.dias))) {
    const p = publicacion(d);
    if (p && /^\d{4}-\d{2}-\d{2}$/.test(fecha))
      dias[fecha] = { ...p, cambios: cambios(obj(d).cambios) };
  }
  return { hoy: txtONulo(o.hoy), puedePublicar: o.puede_publicar === true, dias };
}

function sangre(x: unknown): Sangre | null {
  const o = obj(x);
  const paquetes = num(o.paquetes);
  const tipo = txt(o.tipo);
  if (!paquetes || !esTipoSangre(tipo)) return null;
  return { paquetes, tipo };
}

const ESTADOS_MATERIAL: readonly string[] = ["solicitado", "confirmado", "sin_existencia"];

export function renglonDeLaBase(x: unknown): RenglonHoja {
  const o = obj(x);
  const m = obj(o.material);
  return {
    id: txt(o.id),
    cirugiaId: txt(o.cirugia_id),
    salaId: txt(o.sala_id),
    sala: txt(o.sala),
    salaOrden: num(o.sala_orden) ?? 0,
    fecha: txt(o.fecha),
    turno: turnoDe(o.turno),
    horaInicio: txt(o.hora_inicio),
    horaFin: txt(o.hora_fin),
    duracionMin: num(o.duracion_min) ?? 0,
    estado: txt(o.estado),
    origen: o.origen === "piso" ? "piso" : "externa",
    paciente: txt(o.paciente),
    nss: txt(o.nss),
    agregado: txt(o.agregado),
    edad: num(o.edad),
    sexo: o.sexo === "M" || o.sexo === "F" ? o.sexo : null,
    alergias: arr(o.alergias).filter((a): a is string => typeof a === "string" && a.trim() !== ""),
    diagnostico: txt(o.diagnostico),
    diagnosticoCie10: txt(o.diagnostico_cie10),
    procedimiento: txt(o.procedimiento),
    procedimientoCie9: txt(o.procedimiento_cie9),
    cirujano: txt(o.cirujano),
    cirujanoMatricula: txtONulo(o.cirujano_matricula),
    cama: txtONulo(o.cama),
    mandadaPor: txtONulo(o.mandada_por),
    material:
      txt(m.nombre) && ESTADOS_MATERIAL.includes(txt(m.estado))
        ? { nombre: txt(m.nombre), estado: txt(m.estado) as EstadoMaterialImpreso }
        : null,
    sangre: sangre(o.sangre),
    notas: txtONulo(o.notas),
    nombre: txt(o.nombre),
    folio: num(o.folio),
    folioTexto: txtONulo(o.folio_texto),
  };
}

export function hojaDelDiaDeLaBase(x: unknown): HojaDelDia {
  const o = obj(x);
  return {
    fecha: txt(o.fecha),
    servicio: txt(o.servicio),
    servicioHospital: txtONulo(o.servicio_hospital),
    turnos: arr(o.turnos)
      .map((t) => {
        const r = obj(t);
        const turno = turnoDe(r.turno);
        return turno ? { turno, inicio: txt(r.inicio), fin: txt(r.fin) } : null;
      })
      .filter((t): t is TurnoImpreso => t !== null),
    salas: arr(o.salas).map((s) => {
      const r = obj(s);
      return { id: txt(r.id), nombre: txt(r.nombre), orden: num(r.orden) ?? 0 };
    }),
    festivo: txtONulo(o.festivo),
    publicacion: publicacion(o.publicacion),
    cambios: cambios(o.cambios),
    cirugias: arr(o.cirugias).map(renglonDeLaBase),
    generadaEn: txt(o.generada_en),
  };
}

export function hojasQuirurgicasDeLaBase(x: unknown): HojasQuirurgicas {
  const o = obj(x);
  return {
    fecha: txt(o.fecha),
    servicio: txt(o.servicio),
    servicioHospital: txtONulo(o.servicio_hospital),
    publicacion: publicacion(o.publicacion),
    hojas: arr(o.hojas).map((h) => ({
      ...renglonDeLaBase(h),
      token: txt(obj(h).token),
      cambio: cambioDeLaBase(obj(h).cambio),
    })),
    generadaEn: txt(o.generada_en),
  };
}

// ── Textos ──────────────────────────────────────────────────────────────────────────────────────

/** «jue 10 dic 13:05» de un instante, en la zona de la unidad. */
export function momentoCorto(instante: string, zona?: string | null): string {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return "";
  const p = paredEnZona(d, zona);
  const fecha = p.slice(0, 10);
  const mes = MESES[Number(p.slice(5, 7)) - 1]?.slice(0, 3) ?? "";
  return `${DIAS_SEMANA_CORTOS[diaSemana(fecha)]} ${Number(p.slice(8, 10))} ${mes} ${p.slice(11, 16)}`;
}

/** «10/12/2026 13:05» (pie de los impresos), en la zona de la unidad. */
export function momentoNumerico(instante: string, zona?: string | null): string {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return "";
  const p = paredEnZona(d, zona);
  return `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)} ${p.slice(11, 16)}`;
}

/** «Sala 1 · 11:15» o solo «11:15» si la sala no cambió. */
export function textoLugar(l: LugarImpreso, referencia?: LugarImpreso | null): string {
  return referencia && referencia.sala === l.sala ? l.horaInicio : `${l.sala} · ${l.horaInicio}`;
}

/** Lo que dice la banda de un cambio: «Ahora 14:00 (antes 11:15)». */
export function textoCambio(c: CambioTrasPublicar): string {
  if (c.tipo === "nueva") return "Se agregó después de publicar";
  if (c.tipo === "quitada")
    return c.motivo
      ? `Se ${c.motivo === "suspendida" ? "suspendió" : "canceló"}: su hoja impresa ya no aplica`
      : "Ya no está programada: su hoja impresa ya no aplica";
  if (c.tipo === "datos") return "Cambiaron sus datos: su hoja impresa ya no coincide";
  if (!c.antes || !c.ahora) return "Cambió de lugar";
  // Misma sala y misma hora: lo que cambió es cuánto dura.
  if (c.antes.sala === c.ahora.sala && c.antes.horaInicio === c.ahora.horaInicio)
    return `Ahora hasta ${c.ahora.horaFin} (antes hasta ${c.antes.horaFin})`;
  return `Ahora ${textoLugar(c.ahora, c.antes)} (antes ${textoLugar(c.antes, c.ahora)})`;
}

/** «antes Sala 1 · 08:00» para la marca de la hoja y el aviso del renglón. */
export function antesDe(c: CambioTrasPublicar): string | null {
  return c.antes && c.ahora ? textoLugar(c.antes, c.ahora) : null;
}

/** Los cambios cuya hoja hay que (re)imprimir: siguen programadas y aún no se reimprimieron. */
export function porReimprimir(cs: readonly CambioTrasPublicar[]): CambioTrasPublicar[] {
  return cs.filter((c) => c.tipo !== "quitada" && !c.reimpresa);
}

/**
 * Cambios de la programación después de publicar: todo menos la suspendida o cancelada, que ya no va
 * pero no es un cambio de la programación (0963; la banda la dice aparte, sin «reimprimir»).
 */
export function cambiosDeProgramacion(cs: readonly CambioTrasPublicar[]): CambioTrasPublicar[] {
  return cs.filter((c) => !(c.tipo === "quitada" && c.motivo));
}

/** Ids de programación con un cambio tras publicar (para marcar las tarjetas). */
export function programacionesCambiadas(
  p: PublicacionDia | undefined,
): Map<string, CambioTrasPublicar> {
  const m = new Map<string, CambioTrasPublicar>();
  for (const c of p?.cambios ?? []) if (c.tipo !== "quitada") m.set(c.programacionId, c);
  return m;
}

const MATERIAL: Record<EstadoMaterialImpreso, string> = {
  confirmado: "Confirmado",
  solicitado: "Solicitado",
  sin_existencia: "Sin existencia",
};
export const textoMaterial = (e: EstadoMaterialImpreso) => MATERIAL[e];

export interface AvisoRenglon {
  texto: string;
  /** Alergia, Rh negativo, cambio: en rojo. */
  alerta: boolean;
}

/** Avisos de un renglón (hoja del día) o de una hoja quirúrgica. */
export function avisosDe(r: RenglonHoja, cambio?: CambioTrasPublicar | null): AvisoRenglon[] {
  const a: AvisoRenglon[] = [];
  if (r.alergias.length) a.push({ texto: `Alergia: ${r.alergias.join(", ")}`, alerta: true });
  if (r.sangre && esRhNegativo(r.sangre.tipo))
    a.push({
      texto: `Rh negativo: cruzar ${r.sangre.paquetes} paquete${r.sangre.paquetes === 1 ? "" : "s"} ${tipoVisible(r.sangre.tipo)}`,
      alerta: true,
    });
  if (r.material?.estado === "solicitado")
    a.push({ texto: "Material sin confirmar", alerta: false });
  if (r.material?.estado === "sin_existencia")
    a.push({ texto: "Material sin existencia", alerta: true });
  if (r.estado === "propuesta")
    a.push({ texto: "Propuesta en la colegiada, sin autorizar", alerta: false });
  if (cambio?.tipo === "nueva") a.push({ texto: "Se agregó después de publicar", alerta: true });
  else if (cambio && antesDe(cambio))
    a.push({ texto: `Cambió después de publicar: antes ${antesDe(cambio)}`, alerta: true });
  else if (cambio?.tipo === "datos")
    a.push({ texto: "Cambiaron sus datos después de publicar", alerta: true });
  return a;
}

/** «Hoja 3 de 6» · el nombre del archivo PDF. */
export function archivoImpreso(tipo: "hoja_dia" | "hoja_quirurgica", fecha: string): string {
  return `${tipo === "hoja_dia" ? "hoja-del-dia" : "hojas-quirurgicas"}-${fecha || "sin-fecha"}.pdf`;
}

/** El QR de la hoja: la dirección del cierre de la cirugía. */
export function urlDeCierre(origen: string, token: string): string {
  return `${origen.replace(/\/+$/, "")}/q/${encodeURIComponent(token)}`;
}

/** «67 años · M». */
export function edadYSexo(r: Pick<RenglonHoja, "edad" | "sexo">): string {
  return [r.edad !== null ? `${r.edad} años` : null, r.sexo].filter(Boolean).join(" · ");
}
