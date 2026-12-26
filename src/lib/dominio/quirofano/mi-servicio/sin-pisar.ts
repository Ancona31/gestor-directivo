/**
 * Guardar en «Mi servicio» sin pisar lo de otra persona (1472): qué se veía de lo que se manda y qué dice la tarjeta si
 * otra ya lo cambió. Puro; el guardado y la tarjeta son de `componentes/quirofano/mi-servicio/useSinPisar`.
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import {
  EN_LA_COLA,
  lugarBd,
  textoLugar,
  textosDeLugar,
  textosDeTiempo,
  vistoDeLugar,
  type LugarVisto,
} from "../lugar";
import { duracionCorta } from "../tiempo";
import { textosDelOrden } from "./cola";
import type { OperacionMs } from "./deshacer";
import { propiasDelTurno } from "./reordenar";
import type { CirugiaMs, LecturaMiServicio } from "./tipos";

export type OpSinPisar =
  OperacionMs | { op: "duracion"; programacionId: string; duracionMin: number; visto?: number };

const cirugiaDe = (l: LecturaMiServicio | null, id: string): CirugiaMs | undefined =>
  l
    ? [
        ...l.turnos.flatMap((t) => t.espacios.flatMap((e) => (e.cirugia ? [e.cirugia] : []))),
        ...l.fueraDeTurno,
      ].find((c) => c.programacionId === id)
    : undefined;

/** Lo que se veía al mandarla; undefined si no se sabe (se guarda como antes, con la versión). */
export function vistoDe(op: OpSinPisar, l: LecturaMiServicio | null): Visto<object> | undefined {
  switch (op.op) {
    case "programar":
      return op.visto ?? EN_LA_COLA;
    case "mover":
    case "desprogramar": {
      const c = cirugiaDe(l, op.programacionId);
      return op.visto ?? (c && vistoDeLugar(c));
    }
    case "duracion": {
      const tiempo = op.visto ?? cirugiaDe(l, op.programacionId)?.duracionMin;
      return tiempo === undefined ? undefined : congelar({ tiempo });
    }
    case "ordenarTurno": {
      const t = l?.turnos.find(
        (x) => x.salaId === op.salaId && x.fecha === op.fecha && x.turno === op.turno,
      );
      const orden = op.visto ?? (t && propiasDelTurno(t).map((p) => p.id));
      return orden && congelar({ orden });
    }
    case "prestar":
      return congelar({ prestado: false });
    case "recuperar":
      return congelar({ prestado: op.prestamoId });
  }
}

/** Lo que cambia el envío: con otra cosa es otro guardado. Ni las confirmaciones ni lo visto. */
export const envioDe = (op: OpSinPisar): unknown => {
  switch (op.op) {
    case "programar":
      return [op.op, op.ref.id, op.lugar, op.duracionMin];
    case "mover":
      return [op.op, op.programacionId, op.lugar];
    case "desprogramar":
      return [op.op, op.programacionId];
    case "duracion":
      return [op.op, op.programacionId, op.duracionMin];
    case "ordenarTurno":
      return [op.op, op.salaId, op.fecha, op.turno, op.orden];
    case "prestar":
      return [op.op, op.salaId, op.fecha, op.turno, op.espacio, op.completo];
    case "recuperar":
      return [op.op, op.prestamoId];
  }
};

export interface QuienEs {
  lectura: LecturaMiServicio | null;
  /** El nombre de la que se programa (ya no está en la cola pintada). */
  nombre?: string;
}

const nombreDe = (l: LecturaMiServicio | null, id: string) => {
  const p = cirugiaDe(l, id)?.paciente;
  return p && (p.nombre ?? p.iniciales);
};
const salaDe = (l: LecturaMiServicio | null) => (id: string) =>
  l?.salas.find((s) => s.id === id)?.nombre;

/** La tarjeta de «alguien ya lo cambió». */
export function textosDeOp(
  op: OpSinPisar,
  d: DatoCambiado,
  visto: object,
  { lectura: l, nombre }: QuienEs,
) {
  const sala = salaDe(l);
  if (op.op === "duracion")
    return textosDeTiempo(
      d,
      (visto as { tiempo: number }).tiempo,
      op.duracionMin,
      duracionCorta,
      nombre ?? nombreDe(l, op.programacionId),
    );
  if (op.op === "ordenarTurno") {
    const donde = { ...op, espacio: null, turno_completo: false };
    const turno = textoLugar({ ...donde, sala_id: op.salaId }, sala);
    if (d.dato === "lugar") {
      // La que se tomó ya no está en ese turno: no se vuelve a traer.
      const arrastrada = op.orden.find(
        (id) => (op.visto ?? []).indexOf(id) !== op.orden.indexOf(id),
      );
      return {
        titulo: "Ya la cambiaron de lugar",
        ahora: textoLugar(d.ahora, sala),
        tuyo: `Acomodarla en ${turno}`,
        textoDejar: "Dejar el de ahora",
        sinPoner: "Ya no está en este turno.",
        descripcion: nombre ?? (arrastrada && nombreDe(l, arrastrada)),
      };
    }
    return {
      ...textosDelOrden(d, op.orden, (id) => nombreDe(l, id)),
      titulo: "El turno ya cambió de orden",
      descripcion: turno,
    };
  }
  if (op.op === "prestar" || op.op === "recuperar")
    return {
      titulo: "El préstamo ya cambió",
      ahora: d.ahora ? "Prestado otra vez" : "Recuperado",
      tuyo: op.op === "prestar" ? "Prestarlo" : "Recuperarlo",
      textoDejar: "Dejar lo de ahora",
      sinPoner: d.ahora ? "Recupéralo desde el espacio." : "Préstalo desde el espacio.",
      descripcion: nombre,
    };
  return textosDeLugar(
    d,
    visto as LugarVisto,
    op.op === "desprogramar" ? null : lugarBd(op.lugar),
    sala,
    nombre ?? (op.op === "programar" ? undefined : nombreDe(l, op.programacionId)),
  );
}

/** «Deshacer» cuando otra persona ya la cambió: cómo la dejó esta persona y cómo está. No se ofrece pisarla. */
export function textosDeDeshecho(
  op: OpSinPisar,
  d: DatoCambiado,
  visto: object,
  quien: QuienEs,
): { tuyo: string; ahora: string; descripcion?: string } {
  const t = textosDeOp(op, d, visto, quien);
  const l = quien.lectura;
  const dejo =
    op.op === "ordenarTurno"
      ? textosDelOrden(d, (visto as { orden: string[] }).orden, (id) => nombreDe(l, id)).tuyo
      : op.op === "duracion"
        ? duracionCorta((visto as { tiempo: number }).tiempo)
        : op.op === "recuperar"
          ? "Prestado por ti"
          : op.op === "prestar"
            ? "Recuperado"
            : textoLugar((visto as LugarVisto).lugar, salaDe(l));
  return { tuyo: dejo, ahora: t.ahora, descripcion: t.descripcion || undefined };
}
