/**
 * ¿Quedó lo que se mandó guardar? Cuando se pierde la respuesta (o la base rechaza un reintento por
 * versión), la pantalla vuelve a leer y aquí se compara lo pedido con lo que hay. Sin React ni red.
 */
import { datosDeFicha, mismoDato, type DatoFicha } from "./datos-ficha";
import type { CirugiaMs, ColaMs, LecturaMiServicio, LugarMs, TurnoMs } from "./tipos";
import type { OperacionMs, PasoDeshacer, RefMs } from "./deshacer";

/** Lo que se manda a la base: lo de «Deshacer», el tiempo de sala y los datos de la ficha. */
export type OpComprobable =
  | OperacionMs
  | { op: "duracion"; programacionId: string; duracionMin: number }
  | {
      op: "datos";
      programacionId: string;
      cirujanoId: string | null;
      sangre: { paquetes: number; tipo: string } | null;
      notas: string;
      /** Lo que la persona cambió; sin él, los tres. Lo demás pudo cambiarlo otra. */
      tocados?: readonly DatoFicha[];
    };

/** Lo que la pantalla necesita de una operación que quedó (como si hubiera llegado su respuesta). */
export interface QuedoMs {
  programacionId: string;
  inicio: string;
  fin: string;
  prestamoId?: string;
  version?: number;
  /** Al quitarle la fecha, volvió a suspendida (y su cirugía). */
  suspendida?: boolean;
  cirugiaId?: string;
}

/** `si`: quedó · `no`: sigue sin estar · `no_se_sabe`: con esto no alcanza para afirmarlo. */
export type Comprobacion = { quedo: "si"; datos: QuedoMs } | { quedo: "no" | "no_se_sabe" };

const NADA: QuedoMs = { programacionId: "", inicio: "", fin: "" };
const NO = { quedo: "no" } as const;
const NO_SE_SABE = { quedo: "no_se_sabe" } as const;
const si = (c?: CirugiaMs, mas?: Partial<QuedoMs>): Comprobacion => ({
  quedo: "si",
  datos: {
    ...NADA,
    ...(c
      ? { programacionId: c.programacionId, inicio: c.inicio, fin: c.fin, version: c.version }
      : {}),
    ...mas,
  },
});

const turnoDe = (
  l: LecturaMiServicio | null,
  x: { salaId: string; fecha: string; turno: string },
) => l?.turnos.find((t) => t.salaId === x.salaId && t.fecha === x.fecha && t.turno === x.turno);

/** Las vivas del servicio, en su espacio (lo prestado a otro no). */
const colocadas = (t: TurnoMs | undefined) =>
  (t?.espacios ?? [])
    .filter((e) => e.cirugia && !e.prestamo)
    .sort((a, b) => a.espacio - b.espacio)
    .map((e) => ({ espacio: e.espacio, cirugia: e.cirugia! }));

const vivas = (l: LecturaMiServicio): CirugiaMs[] => [
  ...l.turnos.flatMap((t) => colocadas(t).map((x) => x.cirugia)),
  ...l.fueraDeTurno,
];
const porId = (l: LecturaMiServicio | null, id: string) =>
  l ? vivas(l).find((c) => c.programacionId === id) : undefined;

const esDe = (c: CirugiaMs, ref: RefMs) => c.cirugiaId === ref.id || c.ref.id === ref.id;

function enSuLugar(l: LecturaMiServicio, lugar: LugarMs, es: (c: CirugiaMs) => boolean) {
  return colocadas(turnoDe(l, lugar)).find(
    ({ espacio, cirugia }) =>
      es(cirugia) &&
      (lugar.completo
        ? cirugia.turnoCompleto
        : !cirugia.turnoCompleto && espacio === lugar.espacio),
  )?.cirugia;
}

/** Lo que ya se sabe de lo que se deshace (puede ser de una semana que no está a la vista). */
export interface PistaMs {
  fecha: string;
  ref?: RefMs;
}
export const pistaDePaso = (p: PasoDeshacer): PistaMs =>
  p.tipo === "programar" || p.tipo === "desprogramar"
    ? { fecha: p.lugar.fecha, ref: p.ref }
    : { fecha: p.tipo === "mover" ? p.desde.fecha : p.fecha };

/** El día cuya semana hay que leer para saberlo; null si no se puede saber desde aquí. */
export function fechaParaComprobar(
  op: OpComprobable,
  antes: LecturaMiServicio | null,
  pista?: PistaMs,
): string | null {
  switch (op.op) {
    case "programar":
    case "mover":
      return op.lugar.fecha;
    case "ordenarTurno":
    case "prestar":
      return op.fecha;
    case "desprogramar":
    case "duracion":
    case "datos":
      return porId(antes, op.programacionId)?.fecha ?? pista?.fecha ?? null;
    case "recuperar":
      return (
        antes?.turnos.find((t) => t.espacios.some((e) => e.prestamo?.id === op.prestamoId))
          ?.fecha ??
        pista?.fecha ??
        null
      );
  }
}

/**
 * `antes`: lo que se veía al mandarla; `ahora`: la semana de `fechaParaComprobar`, recién leída, y la
 * cola (solo hace falta al desprogramar: que ya no esté en su lugar no basta, otro pudo moverla).
 */
export function comprobar(
  op: OpComprobable,
  antes: LecturaMiServicio | null,
  ahora: LecturaMiServicio,
  cola: ColaMs | null = null,
  pista?: PistaMs,
): Comprobacion {
  switch (op.op) {
    case "programar": {
      const c = enSuLugar(ahora, op.lugar, (x) => esDe(x, op.ref));
      return c ? si(c) : NO;
    }
    case "mover": {
      const c = enSuLugar(ahora, op.lugar, (x) => x.programacionId === op.programacionId);
      return c ? si(c) : NO;
    }
    case "ordenarTurno": {
      const ids = colocadas(turnoDe(ahora, op)).map((x) => x.cirugia.programacionId);
      return ids.join() === op.orden.join() ? si() : NO;
    }
    case "duracion": {
      const c = porId(ahora, op.programacionId);
      return !c ? NO_SE_SABE : c.duracionMin === op.duracionMin ? si(c) : NO;
    }
    case "datos": {
      const c = porId(ahora, op.programacionId);
      if (!c) return NO_SE_SABE;
      const hay = datosDeFicha(c);
      const pedido = { cirujano: op.cirujanoId, sangre: op.sangre, notas: op.notas };
      const igual = (op.tocados ?? (["cirujano", "sangre", "notas"] as const)).every((d) =>
        mismoDato(d, hay[d], pedido[d]),
      );
      return igual ? si(c) : NO;
    }
    case "desprogramar": {
      if (porId(ahora, op.programacionId)) return NO;
      const c = porId(antes, op.programacionId);
      const es = (ref: RefMs) => (c ? esDe(c, ref) : ref.id === pista?.ref?.id);
      const { programacionId } = op;
      const suspendida = cola?.suspendidas.find((i) => es(i.ref));
      if (suspendida)
        return si(undefined, { programacionId, suspendida: true, cirugiaId: suspendida.ref.id });
      const enCola = !!cola && [...cola.piso, ...cola.externa].some((i) => es(i.ref));
      return enCola ? si(undefined, { programacionId }) : NO_SE_SABE;
    }
    case "recuperar": {
      const sigue = ahora.turnos.some((t) =>
        t.espacios.some((e) => e.prestamo?.id === op.prestamoId),
      );
      return sigue ? NO : si(undefined, { prestamoId: op.prestamoId });
    }
    case "prestar": {
      const eran = turnoDe(antes, op);
      if (!eran) return NO_SE_SABE;
      const viejos = new Set(eran.espacios.map((e) => e.prestamo?.id));
      const nuevo = turnoDe(ahora, op)?.espacios.find(
        (e) =>
          e.prestamo &&
          e.espacio === op.espacio &&
          e.prestamo.turnoCompleto === op.completo &&
          !viejos.has(e.prestamo.id),
      )?.prestamo;
      return nuevo ? si(undefined, { prestamoId: nuevo.id }) : NO;
    }
  }
}

/** El acomodo a mano: las que siguen en la cola, en ese orden y antes que las demás; sin ids, ninguno. */
export function comprobarCola(
  op: { cola: "piso" | "externa"; ids: readonly string[] },
  ahora: ColaMs,
): Comprobacion {
  const lista = ahora[op.cola];
  const puestas = lista.filter((i) => i.posicion !== null).map((i) => i.ref.id);
  const pedidas = op.ids.filter((id) => lista.some((i) => i.ref.id === id));
  return puestas.join() === pedidas.join() ? si() : NO;
}
