/**
 * Lo de Quirófano que Piso muestra del paciente (encargos E1 y Q3B, i4-integracion-etapa3.md):
 * - «Operado»: cada cirugía realizada del internamiento (también la urgencia ligada), la más
 *   reciente primero, con su día en la zona de la unidad y el procedimiento realizado (Ángel,
 *   15 dic: «debe agregarse una sección donde diga operado tal día, tal procedimiento»).
 * - La programación viva: «3 de diciembre, turno matutino, primera hora» (`app.cirugia_programada_de`).
 * - La suspensión o cancelación vigente con su causa oficial (`app.causa_con_grupo`) y, si fue por
 *   causa del paciente, la detención de «Programar» que dejó Quirófano (0941): su pendiente.
 * Reglas puras; la lectura está en `src/lib/datos/censo/quirofano-en-piso.ts`.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { causaConGrupo, esInherente } from "@/lib/dominio/quirofano/causas";
import { textoEstadoConFecha } from "./cirugia-programada";

export interface OperacionEnPiso {
  cirugia_id: string;
  /** Instante de la cirugía (entrada a quirófano; si no hay, salida o cierre). */
  cuando: string | null;
  procedimiento: string | null;
  urgencia: boolean;
  /** Requería material de osteosíntesis (o ya se pidió). */
  material?: boolean;
}

export interface ProgramacionEnPiso {
  /** Día quirúrgico «AAAA-MM-DD». */
  fecha: string;
  turno: string | null;
  inicio: string;
  /** «3 de diciembre, turno matutino, primera hora» (lo arma la base). */
  texto: string;
  /** La cirugía programada (`cirugias.id`, no la programación): para reimprimir su hoja. */
  cirugia_id?: string | null;
}

export interface SuspensionEnPiso {
  cirugia_id: string;
  tipo: "suspendida" | "cancelada";
  /** Clave oficial (`no_se_presento`…). */
  causa: string;
  registrada_en: string;
}

export interface QuirofanoEnPiso {
  operaciones: OperacionEnPiso[];
  programacion: ProgramacionEnPiso | null;
  suspension: SuspensionEnPiso | null;
  /** Zona de la unidad (la pone el censo); sin ella, la de fábrica. */
  zona?: string | null;
}

/** Fila de `public.cirugias` tal como la lee Piso (RLS del servicio de la sesión). */
export interface CirugiaLeida {
  id: string;
  estancia_id: string | null;
  estado: string;
  origen: string;
  entrada_quirofano: string | null;
  salida_quirofano: string | null;
  cerrada_en: string | null;
  procedimiento: string | null;
  requiere_material?: boolean | null;
}

/** El día (en la zona de la unidad) de un instante: «14 de diciembre». */
export function diaEnZona(iso: string, zona?: string | null): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return fechaDiaMes(paredEnZona(new Date(t), zona).slice(0, 10));
}

/** «Operado el 14 de diciembre · Osteosíntesis de tibia · urgencia». */
export function lineaOperado(o: OperacionEnPiso, zona?: string | null): string {
  const dia = o.cuando ? diaEnZona(o.cuando, zona) : null;
  return [
    dia ? `Operado el ${dia}` : "Operado",
    o.procedimiento?.trim() || null,
    o.urgencia ? "urgencia" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «Suspendida el 14 de diciembre · Paciente · no se presentó». */
export function lineaSuspension(s: SuspensionEnPiso, zona?: string | null): string {
  const dia = diaEnZona(s.registrada_en, zona);
  return [
    `${s.tipo === "suspendida" ? "Suspendida" : "Cancelada"}${dia ? ` el ${dia}` : ""}`,
    causaConGrupo(s.causa) ?? s.causa,
  ].join(" · ");
}

/**
 * La detención de «Programar» que dejó una suspensión por causa del paciente (0941): su pendiente
 * abierto (`otro`, con `datos.detencion_id` y `datos.causa`). Mientras exista, la base no deja
 * reprogramar (app.protocolo_juicio); al cerrarlo, se levanta.
 */
export function detencionDeSuspension(
  s: SuspensionEnPiso | null,
  pendientes: readonly { id: string; tipo: string; datos: Record<string, unknown> | null }[],
): { pendiente_id: string } | null {
  if (!s || s.tipo !== "suspendida" || !esInherente(s.causa)) return null;
  const p = pendientes.find(
    (x) =>
      x.tipo === "otro" && x.datos?.causa === s.causa && typeof x.datos?.detencion_id === "string",
  );
  return p ? { pendiente_id: p.id } : null;
}

/** Junta lo leído por estancia: realizadas (más reciente primero) y la no realizada vigente. */
export function armarQuirofanoEnPiso(
  cirugias: readonly CirugiaLeida[],
  suspensiones: readonly SuspensionEnPiso[],
  programaciones: ReadonlyMap<string, ProgramacionEnPiso>,
): Map<string, QuirofanoEnPiso> {
  const porEstancia = new Map<string, QuirofanoEnPiso>();
  const de = (id: string) => {
    let q = porEstancia.get(id);
    if (!q) {
      q = { operaciones: [], programacion: programaciones.get(id) ?? null, suspension: null };
      porEstancia.set(id, q);
    }
    return q;
  };
  const suspensionDe = new Map<string, SuspensionEnPiso>();
  for (const s of suspensiones) {
    const previa = suspensionDe.get(s.cirugia_id);
    if (!previa || previa.registrada_en < s.registrada_en) suspensionDe.set(s.cirugia_id, s);
  }
  for (const c of cirugias) {
    if (!c.estancia_id) continue;
    const q = de(c.estancia_id);
    if (c.estado === "realizada") {
      q.operaciones.push({
        cirugia_id: c.id,
        cuando: c.entrada_quirofano ?? c.salida_quirofano ?? c.cerrada_en,
        procedimiento: c.procedimiento,
        urgencia: c.origen === "urgencia",
        ...(c.requiere_material ? { material: true } : null),
      });
    } else if (c.estado === "suspendida" || c.estado === "cancelada") {
      const s = suspensionDe.get(c.id);
      // 1525: suspendida y luego operada de urgencia: cuenta la operación, no la suspensión.
      if (s?.tipo === "suspendida" && c.estado === "cancelada") continue;
      if (s && (!q.suspension || q.suspension.registrada_en < s.registrada_en)) q.suspension = s;
    }
  }
  for (const [id, p] of programaciones) if (!porEstancia.has(id)) de(id).programacion = p;
  for (const q of porEstancia.values()) {
    q.operaciones.sort((a, b) => (b.cuando ?? "").localeCompare(a.cuando ?? ""));
    // Ya reprogramada: la suspensión vieja no se muestra como vigente.
    if (q.programacion && q.suspension?.tipo === "suspendida") q.suspension = null;
  }
  return porEstancia;
}

/**
 * «Imprimir hoja quirúrgica» en la ficha: la ruta del PDF de Quirófano por el id de la cirugía
 * programada. Solo con programación viva (la base ya excluye cerradas, suspendidas y canceladas);
 * sin ella, nulo y no hay botón. Quién puede imprimirla lo decide el servidor.
 */
export function rutaReimprimirHoja(
  q: Pick<QuirofanoEnPiso, "programacion"> | null | undefined,
): string | null {
  const id = q?.programacion?.cirugia_id;
  return id ? `/api/quirofano/pdf?tipo=hoja_quirurgica&cirugia=${encodeURIComponent(id)}` : null;
}

/**
 * El estado como se lee en la ficha y el pase: con programación de Quirófano, «Programado · 3 de
 * diciembre, turno matutino, primera hora» (E1); sin ella, como siempre («Programado · mañana»).
 */
export function textoEstadoProgramado(
  etiqueta: string,
  estado: string,
  q: Pick<QuirofanoEnPiso, "programacion"> | null | undefined,
  fecha: string | null | undefined,
  ahora: Date,
  corta = true,
): string {
  if (estado === "programado" && q?.programacion?.texto)
    return `${etiqueta} · ${q.programacion.texto}`;
  return textoEstadoConFecha(etiqueta, estado, fecha, ahora, corta);
}

/** Solo el cuándo de `textoEstadoProgramado`, para ir junto al chip que ya dice «Programado». */
export function cuandoProgramado(
  estado: string,
  q: Pick<QuirofanoEnPiso, "programacion"> | null | undefined,
  fecha: string | null | undefined,
  ahora: Date,
): string | null {
  return textoEstadoProgramado("", estado, q, fecha, ahora, false).replace(/^ · /, "") || null;
}
