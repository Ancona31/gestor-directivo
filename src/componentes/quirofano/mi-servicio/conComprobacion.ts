import { lunesDe } from "@/lib/dominio/quirofano/dia";
import {
  comprobar,
  comprobarCola,
  fechaParaComprobar,
  type Comprobacion,
  type OpComprobable,
  type PistaMs,
  type QuedoMs,
} from "@/lib/dominio/quirofano/mi-servicio/comprobar";
import { SE_CORTO } from "@/lib/dominio/quirofano/sin-respuesta";
import type { LecturaMiServicio, ResultadoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { noSabemos, siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  leerColaMiServicioAccion,
  leerMiServicioSemanaAccion,
} from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * Guardar en «Mi servicio» sin afirmar lo que no se sabe. Si la respuesta se pierde, la base pudo
 * haber guardado: se vuelve a leer y se dice lo que hay. Si la base rechaza por versión (o rechaza un
 * segundo intento de algo que quedó en duda), también se lee antes: quizá ya quedó.
 */

/** Pistas de este archivo en `ResultadoMs` (las de la base son otras). */
export const SIN_SABER = "sin_saber";
export const NO_QUEDO = "no_quedo";
export const CAMBIO = "cambio";

export const REVISANDO = "Se cortó la conexión. Revisando si quedó…";
/** Al tocar una que dice «Guardando». */
export const SE_GUARDA = "Se está guardando";
const MENSAJES = {
  [SIN_SABER]: SE_CORTO,
  [NO_QUEDO]: "No quedó guardado. Vuelve a intentarlo.",
  [CAMBIO]: "Cambió mientras tanto. Revisa si ya quedó.",
} as const;

/** Los avisos que no se quitan solos: piden que alguien mire. */
export const seQueda = (r: ResultadoMs<object>) =>
  !r.ok && (r.pista === SIN_SABER || r.pista === NO_QUEDO || r.pista === CAMBIO);

const avisoDe = (pista: keyof typeof MENSAJES): ResultadoMs<QuedoMs> => ({
  ok: false,
  mensaje: MENSAJES[pista],
  codigo: pista === CAMBIO ? "conflicto" : null,
  pista,
});

/**
 * `.catch(sinRespuesta)` en cada acción que guarda aquí: se perdió la respuesta. No dice nada todavía;
 * `conComprobacion` mira si quedó.
 */
export function sinRespuesta(error: unknown): { ok: false; mensaje: string; codigo: null } {
  noSabemos(error);
  return { ok: false, mensaje: MENSAJES[SIN_SABER], codigo: null };
}

const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Tras perder la respuesta: enseguida y otra vez, por si apenas vuelve la red o la base aún guardaba. */
const REINTENTOS_MS = [0, 1500, 3000];

/** También el acomodo a mano de la cola, que no es de ninguna semana. */
export type OpGuardable =
  OpComprobable | { op: "ordenarCola"; cola: "piso" | "externa"; ids: readonly string[] };

const claveDe = (op: OpGuardable): string => {
  switch (op.op) {
    case "ordenarCola":
      return op.cola;
    case "programar":
      return op.ref.id;
    case "recuperar":
      return op.prestamoId;
    case "ordenarTurno":
      return `${op.salaId}|${op.fecha}|${op.turno}`;
    case "prestar":
      return `${op.salaId}|${op.fecha}|${op.turno}|${op.espacio}`;
    default:
      return op.programacionId;
  }
};

export interface OpcionesComprobacion<T extends object> {
  op: OpGuardable;
  lanzar: () => Promise<ResultadoMs<T>>;
  /** Lo que se veía al mandarla. */
  antes: LecturaMiServicio | null;
  pista?: PistaMs;
  /** Lo que quedó en duda en esta pantalla (la guarda quien llama, entre un intento y otro). */
  dudas: Set<string>;
  /** «Revisar»: no vuelve a mandar nada, solo mira si quedó. */
  soloRevisar?: boolean;
  /** Se perdió la respuesta y se va a leer. */
  alRevisar?: () => void;
}

export async function conComprobacion<T extends object>({
  op,
  lanzar,
  antes,
  pista,
  dudas,
  soloRevisar = false,
  alRevisar,
}: OpcionesComprobacion<T>): Promise<ResultadoMs<T & Partial<QuedoMs>> | ResultadoMs<QuedoMs>> {
  const clave = claveDe(op);
  const mirar = async (): Promise<Comprobacion> => {
    const nada = siFallaLaAccion(() => null);
    if (op.op === "ordenarCola") {
      const ya = await soloLeer(leerColaMiServicioAccion).catch(nada);
      return ya ? comprobarCola(op, ya) : { quedo: "no_se_sabe" };
    }
    const fecha = fechaParaComprobar(op, antes, pista);
    if (!fecha) return { quedo: "no_se_sabe" };
    const ahora = await soloLeer(leerMiServicioSemanaAccion, { lunes: lunesDe(fecha) }).catch(nada);
    if (!ahora) return { quedo: "no_se_sabe" };
    const cola =
      op.op === "desprogramar" ? await soloLeer(leerColaMiServicioAccion).catch(nada) : null;
    return comprobar(op, antes, ahora, cola, pista);
  };
  const quedo = (datos: QuedoMs): ResultadoMs<QuedoMs> => {
    dudas.delete(clave);
    return { ok: true, avisos: [], ...datos };
  };

  const r = soloRevisar ? null : await lanzar().catch(sinRespuesta);
  // Sin código, el servidor tampoco supo qué contestó la base.
  if (r && (r.ok || r.codigo !== null)) {
    if (r.ok) {
      dudas.delete(clave);
      return r;
    }
    // La base ya comparó con lo que hay (y una clave repetida la contesta como guardada).
    if (r.choque) {
      dudas.delete(clave);
      return r;
    }
    if (r.codigo !== "conflicto" && !dudas.has(clave)) return r;
    const c = await mirar();
    if (c.quedo === "si") return quedo(c.datos);
    return r.codigo === "conflicto" ? avisoDe(CAMBIO) : r;
  }

  alRevisar?.();
  dudas.add(clave);
  let ultima: Comprobacion = { quedo: "no_se_sabe" };
  for (const ms of REINTENTOS_MS) {
    await espera(ms);
    const antesNo = ultima.quedo === "no";
    ultima = await mirar();
    if (ultima.quedo === "si") return quedo(ultima.datos);
    // Dos lecturas seguidas sin él: no quedó.
    if (ultima.quedo === "no" && (antesNo || soloRevisar)) {
      dudas.delete(clave);
      return avisoDe(NO_QUEDO);
    }
  }
  return avisoDe(SIN_SABER);
}
