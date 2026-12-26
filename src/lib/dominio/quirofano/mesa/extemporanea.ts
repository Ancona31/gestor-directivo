/**
 * Lo extemporáneo de la mesa (mesa-decisiones §4.7 y §12): después del cierre, lo que un jefe
 * aparta, mueve o libera queda «por autorizar»; el lugar anterior de un movimiento queda bloqueado
 * hasta que el moderador decide. Aquí solo hay datos y textos (sin Next ni React): las señales que
 * la mesa pinta en el chip, la etiqueta de cada solicitud de la bandeja y los motivos de «No
 * autorizar». La regla que manda es la de la base (1152–1153).
 */
import { diaCorto } from "./textos";
import type {
  AccionPorAutorizar,
  AvisoMesa,
  CirugiaMesa,
  EspacioMesa,
  SolicitudPorAutorizar,
} from "./tipos";

/**
 * Cómo se pinta un lugar con algo por autorizar:
 *  - `por_autorizar`: rayado diagonal + aro ámbar (lo apartado o movido después del cierre, y lo
 *    que pidió liberarse: sigue en su lugar hasta que se decida).
 *  - `bloqueado`: el lugar anterior de un movimiento por autorizar: el chip de su servicio, aro
 *    ámbar y la flecha «mover por autorizar» (nadie lo toma mientras tanto).
 */
export type VarianteExtemporanea = "por_autorizar" | "bloqueado";

export interface SenalExtemporanea {
  variante: VarianteExtemporanea;
  /** La flecha (arriba a la derecha) del lugar que se pidió dejar. */
  flecha: boolean;
  /** Lo que dice la burbuja (y el nombre accesible). */
  texto: string;
}

const TEXTO_POR_AUTORIZAR: Record<AccionPorAutorizar, string> = {
  apartar: "Apartado después del cierre · por autorizar",
  mover: "Se pidió mover aquí · por autorizar",
  liberar: "Se pidió liberar · por autorizar",
};

/** La señal del chip de una cirugía con algo por autorizar (o null). */
export function senalDeCirugia(c: Pick<CirugiaMesa, "porAutorizar">): SenalExtemporanea | null {
  if (!c.porAutorizar) return null;
  return { variante: "por_autorizar", flecha: false, texto: TEXTO_POR_AUTORIZAR[c.porAutorizar] };
}

/**
 * La señal de un espacio bloqueado (el lugar que dejó una cirugía al moverse después del cierre).
 * `destino`: la cirugía movida, para decir a dónde pidió ir.
 */
export function senalDeBloqueo(
  e: Pick<EspacioMesa, "bloqueo">,
  destino?: Pick<CirugiaMesa, "fecha" | "turno"> & { sala?: string | null },
): SenalExtemporanea | null {
  if (!e.bloqueo) return null;
  const a = destino ? [destino.sala, diaCorto(destino.fecha)].filter(Boolean).join(" · ") : "";
  return {
    variante: "bloqueado",
    flecha: true,
    texto: a
      ? `Pidió moverse a ${a} · su lugar se guarda hasta que se autorice`
      : "Pidió moverse · su lugar se guarda hasta que se autorice",
  };
}

/** Etiqueta corta de la acción («Apartar» / «Mover» / «Liberar»). */
export const ACCION_TEXTO: Record<AccionPorAutorizar, string> = {
  apartar: "Apartar",
  mover: "Mover",
  liberar: "Liberar",
};

/** Lo que pide una solicitud en una línea: «Mover de Sala 2 · lun 11 · TM a Sala 4 · mar 12 · TM». */
export function etiquetaSolicitud(s: Pick<SolicitudPorAutorizar, "accion" | "de" | "a">): string {
  if (s.accion === "mover") return `Mover de ${s.de ?? "su lugar"} a ${s.a ?? "otro lugar"}`;
  if (s.accion === "liberar") return `Liberar ${s.de ?? s.a ?? "su lugar"}`;
  return `Apartar ${s.a ?? "un lugar"}`;
}

/** Motivos de «No autorizar» (un toque; sin motivo = «Otro»). Espejo de 1153. */
export const MOTIVOS_NO_AUTORIZAR_TEXTO = [
  { motivo: "sin_hueco", texto: "Sin espacio" },
  { motivo: "afecta_otro_servicio", texto: "Afecta a otro servicio" },
  { motivo: "falta_material", texto: "Falta material" },
  { motivo: "otro", texto: "Otro" },
] as const;

/** Lo que se le dice a quien hizo un cambio después del cierre (según lo que contestó la base). */
export function textoResultadoExtemporaneo(
  accion: AccionPorAutorizar,
  r: { porAutorizar: boolean },
): string {
  if (!r.porAutorizar)
    return accion === "liberar"
      ? "Lugar liberado."
      : accion === "mover"
        ? "Cirugía movida."
        : "Lugar apartado.";
  return accion === "liberar"
    ? "Pediste liberarlo: queda por autorizar."
    : accion === "mover"
      ? "Pediste moverla: su lugar se guarda hasta que el moderador decida."
      : "Lugar apartado: queda por autorizar.";
}

/** «hace un momento» no: la hora corta del pedido («mié 13 · 10:21») en la zona dada. */
export function cuandoCorto(instante: string, pared: (d: Date) => string): string {
  if (!instante) return "";
  const p = pared(new Date(instante));
  return `${diaCorto(p.slice(0, 10))} · ${p.slice(11, 16)}`;
}

/**
 * Los avisos que van en la lista de la mesa (y en la cifra de «Autorizar» o «Me piden» del teléfono:
 * las dos salen de aquí). El de liberar la programación tiene su lugar propio, arriba de la mesa
 * (la franja, `FranjaLiberar`): ni se repite en la lista ni cuenta.
 */
export function avisosEnLista(avisos: readonly AvisoMesa[]): AvisoMesa[] {
  return avisos.filter((a) => a.tipo !== "mesa_oficial");
}
