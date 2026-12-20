/**
 * Textos cortos de las piezas de préstamo de «Mi servicio» (S4): el lugar «Sala 1 · mié 23 · TV» y el
 * paciente ajeno en lectura («P.F.U. · Colecistectomía»). Sin lógica de negocio.
 */
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { abrevTurno, jornadaDe } from "@/lib/dominio/quirofano/mesa/horario";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { LecturaMiServicio, PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { paredEnZona } from "@/lib/dominio/fechas";

/** «Sala 1 · mié 23 · TV». */
export function lugarPrestamo(
  p: Pick<PrestamoMs, "salaId" | "fecha" | "turno">,
  lectura: Pick<LecturaMiServicio, "salas"> | null,
): string {
  const sala = lectura?.salas.find((s) => s.id === p.salaId)?.nombre ?? "Sala";
  return `${sala} · ${diaCorto(p.fecha)} · ${abrevTurno(p.turno, jornadaDe(p.fecha))}`;
}

/** «P.F.U. · Colecistectomía» (iniciales: es de otro servicio). */
export function cirugiaAjena(t: NonNullable<PrestamoMs["tomado"]>): string {
  const quien = t.cirugia.paciente.nombre ?? t.cirugia.paciente.iniciales;
  const que = t.cirugia.complemento || t.cirugia.codigo || "Cirugía";
  return quien ? `${quien} · ${que}` : que;
}

/** «10:30–11:59» de la cirugía que lo tomó (minuto 59), en la zona de la unidad. */
export function horasAjenas(t: NonNullable<PrestamoMs["tomado"]>, zona?: string | null): string {
  const min = (iso: string) => {
    const p = paredEnZona(new Date(iso), zona);
    return Number(p.slice(11, 13)) * 60 + Number(p.slice(14, 16));
  };
  if (!t.cirugia.inicio || !t.cirugia.fin) return "";
  const a = min(t.cirugia.inicio);
  let b = min(t.cirugia.fin);
  if (b <= a) b += 1440;
  return textoHoras(a, b);
}
