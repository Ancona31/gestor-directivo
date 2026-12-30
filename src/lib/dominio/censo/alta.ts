/**
 * «Dar de alta» al paciente al corriente (0530; docs/especificacion/origen/dar-de-alta-al-corriente.md).
 *
 * «Cuando un paciente queda completamente al corriente —sin pendientes, sin protocolo, sin cirugía
 * pendiente, nada vivo— aparece el botón de dar de alta.» (Ángel, 4 dic). Una sola regla, la misma
 * que la base (`app.alta_bloqueos`): la base rechaza igual si el cliente se equivoca. Al tocarlo,
 * una pregunta («¿Para cuándo?»): hoy → listo para alta; otro día → prealta con esa fecha. No se
 * genera ningún pendiente. Puro.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import type { EstadoEstancia } from "./tipos";

/** Lo que impide iniciar el alta, en el orden de la base. */
export type BloqueoAlta =
  | { clave: "estado"; estado: EstadoEstancia }
  | { clave: "pendientes"; n: number }
  | { clave: "cirugia" }
  | { clave: "fuera" };

/** Lo mínimo del paciente que lee la regla (PacienteDelCenso lo cumple). */
export interface PacienteParaAlta {
  /** El estado guardado (el que manda la base). */
  estado: EstadoEstancia;
  /** Los pendientes abiertos (en la ficha y el pase, sin los recién resueltos con un toque). */
  pendientes: readonly unknown[];
  cirugia?: { estado: string } | null;
  fuera?: unknown;
}

/**
 * Lo que está vivo, igual que `app.alta_bloqueos` (0530): debe estar «en evolución», sin ningún
 * pendiente abierto (protocolo, valoración viva, programar cirugía, a cargo de otro servicio…), sin
 * cirugía en cola o programada y en la unidad. Vacío = al corriente.
 */
export function bloqueosDelAlta(f: PacienteParaAlta): BloqueoAlta[] {
  const b: BloqueoAlta[] = [];
  if (f.estado !== "en_evolucion") b.push({ clave: "estado", estado: f.estado });
  // La vuelta de un pendiente que se repite (0599) no cuenta: termina sola al egreso.
  const vivos = f.pendientes.filter((x) => !esVueltaDeSerie(x)).length;
  if (vivos > 0) b.push({ clave: "pendientes", n: vivos });
  if (tieneCirugiaPorDelante(f)) b.push({ clave: "cirugia" });
  if (f.fuera) b.push({ clave: "fuera" });
  return b;
}

/** ¿Tiene una cirugía en cola o programada? */
export const tieneCirugiaPorDelante = (f: Pick<PacienteParaAlta, "cirugia">) =>
  f.cirugia?.estado === "en_cola" || f.cirugia?.estado === "programada";

/** ¿Es la vuelta de una serie (lleva `datos.serie`, 0599)? */
function esVueltaDeSerie(x: unknown): boolean {
  const d = (x as { datos?: unknown } | null)?.datos;
  return Boolean(d && typeof d === "object" && "serie" in d && (d as { serie?: unknown }).serie);
}

/** ¿Está al corriente? (nada vivo: el botón «Dar de alta» se ve). */
export function alCorriente(f: PacienteParaAlta): boolean {
  return bloqueosDelAlta(f).length === 0;
}

/** El aviso de cualquier otro camino al alta cuando todavía hay algo vivo. */
export const TODAVIA_PENDIENTES = "Este paciente todavía tiene pendientes";
export const PRIMERO_SE_CIERRAN = "Para darlo de alta, primero se cierran o se cancelan.";

// ── ¿Para cuándo? ──────────────────────────────────────────────────────────────
/** Hasta cuántos días adelante (la base lo exige igual). */
export const MAX_DIAS_ALTA = 30;

/** Las opciones de un toque (palabras de Ángel). `dias` 0 es hoy. */
export const OPCIONES_PARA_CUANDO = [
  { dias: 0, titulo: "Hoy" },
  { dias: 1, titulo: "Mañana" },
  { dias: 2, titulo: "En 2 días" },
  { dias: 3, titulo: "En 3 días" },
] as const;

const DIA_SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

/** «AAAA-MM-DD» de hoy en la zona de la unidad (sin zona, la de fábrica). */
export function hoyEnZona(ahora: Date, zona?: string | null): string {
  return paredEnZona(ahora, zona).slice(0, 10);
}

/** El día `dias` después de `hoy` («AAAA-MM-DD»). */
export function sumarDias(hoy: string, dias: number): string {
  return new Date(Date.parse(`${hoy}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Días de `hoy` a `fecha` (ambas «AAAA-MM-DD»). */
export function diasHasta(hoy: string, fecha: string): number {
  return Math.round(
    (Date.parse(`${fecha}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000,
  );
}

/** «vie 11/12». */
export function fechaCortaAlta(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  return `${DIA_SEMANA[d.getUTCDay()]} ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
}

/** «hoy», «mañana», «en 2 días», «el vie 11/12». */
export function textoParaCuando(dias: number, fecha: string): string {
  if (dias <= 0) return "hoy";
  if (dias === 1) return "mañana";
  if (dias <= 3) return `en ${dias} días`;
  return `el ${fechaCortaAlta(fecha)}`;
}

/** Lo que pasa con cada opción, en una línea. */
export function detalleParaCuando(dias: number, fecha?: string): string {
  if (dias <= 0) return "Queda listo para alta";
  // Corto, que quepa en un renglón a 320: ese día aparece entre las altas.
  return fecha
    ? `Prealta · altas del ${fechaCortaAlta(fecha)}`
    : "Prealta · entre las altas de ese día";
}

/** «Otra fecha»: por qué no sirve (la base dice lo mismo), o null. */
export function motivoFechaAlta(fecha: string, hoy: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) return "Elige el día.";
  const d = diasHasta(hoy, fecha);
  if (d < 0) return "Ese día ya pasó.";
  if (d > MAX_DIAS_ALTA) return `Hasta ${MAX_DIAS_ALTA} días adelante.`;
  return null;
}

// ── El alta iniciada (lectura aparte: app.altas_iniciadas_vigentes) ────────────
export interface AltaIniciada {
  altaId: string;
  estanciaId: string;
  /** Día de egreso tentativo («AAAA-MM-DD», calendario de la unidad). */
  fecha: string;
  /** Días de hoy a esa fecha (lo calcula la base con su calendario). */
  dias: number;
  iniciadaEn: string;
  por: string | null;
}

/** Las altas iniciadas como las devuelve la base, por estancia. Lo que no se entiende, se omite. */
export function altasDesdeBase(x: unknown): Map<string, AltaIniciada> {
  const m = new Map<string, AltaIniciada>();
  if (!Array.isArray(x)) return m;
  for (const r of x as Record<string, unknown>[]) {
    if (!r || typeof r.alta_id !== "string" || typeof r.estancia_id !== "string") continue;
    if (typeof r.fecha !== "string") continue;
    const por = r.por as { nombre?: unknown } | null | undefined;
    m.set(r.estancia_id, {
      altaId: r.alta_id,
      estanciaId: r.estancia_id,
      fecha: r.fecha,
      dias: typeof r.dias === "number" ? r.dias : 0,
      iniciadaEn: typeof r.iniciada_en === "string" ? r.iniciada_en : "",
      por: typeof por?.nombre === "string" ? por.nombre : null,
    });
  }
  return m;
}

/** Los días que faltan, contados desde `hoy`: con la pantalla abierta, «mañana» pasa a «hoy» solo. */
export function altaAlDia(a: AltaIniciada, hoy: string): AltaIniciada {
  return { ...a, dias: diasHasta(hoy, a.fecha) };
}

/** «Alta para hoy», «Alta para mañana», «Alta para el vie 11/12». */
export function tituloAltaIniciada(a: Pick<AltaIniciada, "dias" | "fecha">): string {
  const t = textoParaCuando(a.dias, a.fecha);
  return a.dias <= 1 ? `Alta para ${t}` : `Alta ${t}`;
}

/** El aviso al iniciar o cambiar el día: «Listo para alta» o «Prealta · mañana». */
export function avisoAlta(dias: number, fecha: string): string {
  return dias <= 0 ? "Listo para alta" : `Prealta · se va ${textoParaCuando(dias, fecha)}`;
}

// ── Diferir alta (0550) ────────────────────────────────────────────────────────
/**
 * «Cuando un paciente está de alta y se complica debe haber opción de diferir alta» (Ángel, 4 dic).
 * «De alta» = estado guardado prealta (la del operado o la de «Dar de alta» con fecha), listo para
 * alta o alta demorada. Espejo de `app.estados_de_alta()`: la base rechaza igual si no lo está.
 */
export const ESTADOS_DE_ALTA: readonly EstadoEstancia[] = [
  "prealta",
  "listo_para_alta",
  "alta_demorada",
];

/** ¿Está de alta (y se puede diferir)? Con el estado guardado y sin egresar. */
export function deAlta(f: { estado: EstadoEstancia; egreso_en?: string | null }): boolean {
  return !f.egreso_en && ESTADOS_DE_ALTA.includes(f.estado);
}

/** «Prealta», «Listo para alta», «Alta demorada»: la tarjeta del paciente de alta sin alta iniciada. */
export function tituloDeAlta(estado: EstadoEstancia): string {
  return estado === "prealta"
    ? "Prealta"
    : estado === "alta_demorada"
      ? "Alta demorada"
      : "Listo para alta";
}

/** El aviso al diferir: «En evolución» o «En evolución · grave». */
export function avisoDiferida(grave: boolean): string {
  return grave ? "En evolución · grave" : "En evolución";
}

/** El aviso al deshacerlo. `graveDeOtro`: alguien cambió después el grave y se queda como lo dejó; null, volvió al de antes. */
export function avisoSigueDeAlta(graveDeOtro: boolean | null): string {
  if (graveDeOtro === null) return "Sigue de alta";
  return `Sigue de alta · ${graveDeOtro ? "Sigue grave" : "Ya no está grave"}`;
}
