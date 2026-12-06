/**
 * Pendientes que pide el médico de base (0352; entrevista del 2 dic, punto 17): llevan la leyenda
 * «Solicitado por Dra. Cámara» y, si él quiso, van asignados a un residente. No son prioritarios
 * ni urgentes: entran como uno más. Distinto de «Del jefe» (`del_jefe`).
 *
 * - La leyenda sale de `pendientes.datos.solicitado_por` ({id, nombre}), que solo escribe
 *   `app.fn_pedir_pendiente` al crear el pendiente. Viaja en toda lectura que ya trae `datos`
 *   (censo, ficha, entrega), por eso `textoPendiente` la pinta donde ya se pinta el pendiente.
 * - La asignación vive aparte (`public.pendiente_asignaciones`) y llega con
 *   `app.asignaciones_de_pendientes()`: el residente asignado lee «Para ti · lo pidió Dra. Cámara»;
 *   los demás, a quién se asignó.
 *
 * Puro.
 */
import { medicoCorto, nombresCortosMedicos } from "./medicos";

/** Quién pidió el pendiente (médico de base), tal como lo guardó la base. */
export interface SolicitantePendiente {
  id: string;
  nombre: string;
}

/** A quién se asignó un pendiente y quién lo asignó (0352). */
export interface AsignacionPendiente {
  a: { id: string; nombre: string; grado: string | null };
  por: { id: string; nombre: string };
  /** Es para quien mira. */
  paraMi: boolean;
  /** La asignó quien mira (0602): solo a él se le dice si ya la vio el residente. */
  porMi?: boolean;
  /** «14:32», en la hora de la unidad, cuando el residente vio el aviso (0602); null si no. */
  vistaHora?: string | null;
}

/** `datos.solicitado_por` si es válido; null si no lo trae. */
export function solicitantePendiente(datos: unknown): SolicitantePendiente | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const s = (datos as Record<string, unknown>).solicitado_por;
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const { id, nombre } = s as Record<string, unknown>;
  if (typeof id !== "string" || typeof nombre !== "string" || !nombre.trim()) return null;
  return { id, nombre: nombre.trim() };
}

/** «Dra. Ana Cámara Ruiz» → «Dra. Cámara»; «Luis Felipe Tun Cauich» → «Tun». */
export function nombreCorto(nombre: string): string {
  return medicoCorto(nombresCortosMedicos([nombre]), nombre) ?? nombre;
}

/** «R2 Tun» (o «Tun» sin grado). */
export function residenteCorto(a: AsignacionPendiente["a"]): string {
  const corto = nombreCorto(a.nombre);
  return a.grado ? `${a.grado} ${corto}` : corto;
}

/**
 * La leyenda que acompaña al texto del pendiente, o null:
 * - para el residente asignado: «Para ti · lo pidió Dra. Cámara»;
 * - para los demás: «Solicitado por Dra. Cámara · para R2 Tun»;
 * - sin asignar: «Solicitado por Dra. Cámara».
 * A quien asignó, cuando el residente ya vio el aviso, se le agrega discreto «visto 14:32» (0602,
 * Ángel 6 dic); a los demás, no.
 */
export function leyendaPendiente(p: {
  datos?: unknown;
  asignacion?: AsignacionPendiente | null;
}): string | null {
  const s = solicitantePendiente(p.datos);
  const a = p.asignacion ?? null;
  const quien = s ? nombreCorto(s.nombre) : a ? nombreCorto(a.por.nombre) : null;
  if (a?.paraMi) return quien ? `Para ti · lo pidió ${quien}` : "Para ti";
  if (a) {
    const base = quien
      ? `Solicitado por ${quien} · para ${residenteCorto(a.a)}`
      : `Para ${residenteCorto(a.a)}`;
    return a.porMi && a.vistaHora ? `${base} · visto ${a.vistaHora}` : base;
  }
  return quien ? `Solicitado por ${quien}` : null;
}

/**
 * Las asignaciones como las devuelve la base (`app.asignaciones_de_pendientes`), por pendiente.
 * Lo que no tenga la forma esperada se descarta. Nunca falla.
 */
export function asignacionesPorPendiente(entrada: unknown): Map<string, AsignacionPendiente> {
  const salida = new Map<string, AsignacionPendiente>();
  if (!Array.isArray(entrada)) return salida;
  for (const x of entrada) {
    if (!x || typeof x !== "object") continue;
    const f = x as Record<string, unknown>;
    const a = f.asignada_a as Record<string, unknown> | null | undefined;
    const por = f.asignada_por as Record<string, unknown> | null | undefined;
    if (
      typeof f.pendiente_id !== "string" ||
      !a ||
      typeof a.id !== "string" ||
      typeof a.nombre !== "string" ||
      !por ||
      typeof por.id !== "string" ||
      typeof por.nombre !== "string"
    )
      continue;
    salida.set(f.pendiente_id, {
      a: { id: a.id, nombre: a.nombre, grado: typeof a.grado === "string" ? a.grado : null },
      por: { id: por.id, nombre: por.nombre },
      paraMi: f.para_mi === true,
      porMi: f.por_mi === true,
      vistaHora:
        typeof f.vista_hora === "string" && /^\d{2}:\d{2}$/.test(f.vista_hora)
          ? f.vista_hora
          : null,
    });
  }
  return salida;
}
