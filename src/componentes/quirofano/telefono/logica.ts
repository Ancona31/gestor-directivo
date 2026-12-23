/**
 * Lógica pura del calendario de teléfono del bloque Quirófano (Mi servicio y la colegiada). Sin React
 * ni reglas propias: qué se ofrece lo dice `mesa/lleno.ts`; aquí solo se arma lo que se pinta.
 */
import { espaciosALaVista } from "@/lib/dominio/quirofano/mesa/lleno";

export interface EspacioBase {
  espacio: number;
  cirugia?: unknown;
  bloqueo?: unknown;
  prestamo?: unknown;
}
export interface TurnoBase<E extends EspacioBase> {
  abierto: boolean;
  turnoCompleto: boolean;
  quedanMin: number;
  espacios: E[];
}

/** Un tramo del turno: algo que lo ocupa, o lo libre seguido (varios espacios, un solo «+»). */
export type TramoCal<E> = { tipo: "ocupado"; e: E } | { tipo: "libre"; espacios: E[] };

/** Los tramos de un turno, en orden. Lleno o sin minutos no trae ninguno libre. */
export function tramosDeTurno<E extends EspacioBase>(t: TurnoBase<E>): TramoCal<E>[] {
  const out: TramoCal<E>[] = [];
  if (!t.abierto) return out;
  for (const e of [...espaciosALaVista(t)].sort((a, b) => a.espacio - b.espacio)) {
    if (e.cirugia || e.bloqueo || e.prestamo) {
      out.push({ tipo: "ocupado", e });
      continue;
    }
    const ultimo = out[out.length - 1];
    if (ultimo?.tipo === "libre") ultimo.espacios.push(e);
    else out.push({ tipo: "libre", espacios: [e] });
  }
  return out;
}

/** Cuántos «+» muestra el turno (0 en un día pasado: ya no se ofrece). */
export const lugaresDeTurno = <E extends EspacioBase>(t: TurnoBase<E>, pasado = false): number =>
  pasado ? 0 : tramosDeTurno(t).filter((x) => x.tipo === "libre").length;

export type DestinoCal = { ok: true } | { ok: false; motivo: string };

/** Dónde cae lo que se suelta en un tramo libre: el primero que lo recibe o, si ninguno, su motivo. */
export function destinoDeEspacios(
  destinos: ReadonlyMap<string, DestinoCal>,
  claves: readonly string[],
): { clave: string; ok: boolean; motivo: string } | null {
  let no: { clave: string; ok: boolean; motivo: string } | null = null;
  for (const clave of claves) {
    const d = destinos.get(clave);
    if (d?.ok) return { clave, ok: true, motivo: "" };
    if (d && !no) no = { clave, ok: false, motivo: d.motivo };
  }
  return no;
}

/** La columna que se está viendo: la primera cuya mitad ya no quedó escondida a la izquierda. */
export function columnaVisible(desplazado: number, anchoColumna: number, n: number): number {
  if (anchoColumna <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.round(desplazado / anchoColumna)));
}

/** Alto mínimo de una tarjeta según su duración (px): crece con los minutos, siempre legible. */
export const altoDeMinutos = (min: number): number =>
  Math.round(Math.max(58, Math.min(300, min * 0.62)));

/** «1 h», «2 h 30», «45 min». */
export function duracionCal(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
