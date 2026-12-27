import { loHizoQuienMira, type Actos } from "./propio";

/**
 * Lo elegido en la mesa del modo pendientes, por su id. La lista cambia sola: el que ocupa el lugar
 * del que se fue nunca queda elegido para el teclado, salvo que lo haya hecho quien mira o sea del
 * mismo paciente. Puro.
 */
export interface Objetivo {
  clave: string;
  pacientes: readonly string[];
  /** Lo que quien mira ya tenía hecho en cada uno de sus pendientes. */
  actos: Actos;
}
export interface Elegido extends Objetivo {
  /** Dónde estaba, para seguir de ahí. */
  lugar: number;
  /** El de antes se fue solo: el teclado espera a que la persona escoja. */
  suelto: boolean;
}

/** Devuelve el mismo objeto si nada cambió. */
export function siguienteElegido(
  antes: Elegido | null,
  ahora: readonly Objetivo[],
  actosDe: (pendienteId: string) => readonly string[],
): Elegido | null {
  const deLosMismos = (o: Objetivo) => o.pacientes.every((p) => antes?.pacientes.includes(p));
  const n = antes ? ahora.findIndex((o) => o.clave === antes.clave) : -1;
  if (antes && n >= 0) {
    const suelto = antes.suelto || !deLosMismos(ahora[n]);
    const igual =
      antes.lugar === n &&
      antes.suelto === suelto &&
      antes.pacientes.length === ahora[n].pacientes.length &&
      JSON.stringify(antes.actos) === JSON.stringify(ahora[n].actos);
    return igual ? antes : { ...ahora[n], lugar: n, suelto };
  }
  if (!ahora.length) {
    // Al corriente: lo que llegue después llega solo.
    return antes === null || antes.clave === "" ? antes : NADA;
  }
  const lugar = Math.min(antes?.lugar ?? 0, ahora.length - 1);
  const sigue = ahora[lugar];
  const seguido = antes !== null && (loHizoQuienMira(antes.actos, actosDe) || deLosMismos(sigue));
  return { ...sigue, lugar, suelto: antes?.suelto || !seguido };
}

const NADA: Elegido = { clave: "", pacientes: [], actos: {}, lugar: 0, suelto: true };
