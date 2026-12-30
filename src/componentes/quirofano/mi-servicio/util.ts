/**
 * Piezas puras del tablero «Mi servicio» por bloques (S1): renglones de la rejilla, conteos del día,
 * órdenes de la cola y textos cortos. Cortesía para la pantalla: lo que manda es la base.
 */
import { textoDeSuspendida } from "@/lib/dominio/quirofano/mesa/cola";
import { hayLugar } from "@/lib/dominio/quirofano/mesa/lleno";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { esDirecta, textoOtraCirugia } from "@/lib/dominio/quirofano/mi-servicio/directo";
import {
  cirugiasDelDia,
  cirugiasDelTurno,
  confirmadas,
} from "@/lib/dominio/quirofano/mi-servicio/fuera-de-turno";
import { porReimprimir, textoCambio } from "@/lib/dominio/quirofano/publicacion";
import type {
  CirugiaMs,
  ItemColaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";

export const TURNOS: readonly Turno[] = ["matutino", "vespertino", "nocturno"];

export const claveTurnoMs = (salaId: string, fecha: string, turno: Turno) =>
  `${salaId}|${fecha}|${turno}`;

/** Los turnos de la semana por «sala|fecha|turno». */
export function mapaTurnos(l: LecturaMiServicio): Map<string, TurnoMs> {
  return new Map(l.turnos.map((t) => [claveTurnoMs(t.salaId, t.fecha, t.turno), t]));
}

/** Los turnos que abre la sala en algún día de `dias` (al menos el matutino). */
export function turnosDeSala(
  turnos: Map<string, TurnoMs>,
  salaId: string,
  dias: readonly string[],
): Turno[] {
  const out = TURNOS.filter((t) =>
    dias.some((f) => turnos.get(claveTurnoMs(salaId, f, t))?.abierto),
  );
  return out.length ? out : ["matutino"];
}

/** Cuántos renglones pide un turno: sus espacios (al menos N); un turno completo ocupa N. */
export function renglonesDeTurno(t: TurnoMs | undefined, n: number): number {
  if (!t || !t.abierto || t.turnoCompleto) return n;
  return Math.max(n, t.espacios.length);
}

/** Los espacios libres de un turno que se pueden ocupar (lleno o con 0 minutos, ninguno). */
export function libresDe(t: TurnoMs | undefined): number {
  if (!t || !hayLugar(t)) return 0;
  return t.espacios.filter((e) => !e.cirugia && !e.prestamo && !e.bloqueo).length;
}

/** Cirugías vivas (con lugar) del servicio en el turno (lo prestado a otro no cuenta). */
export const cirugiasDe = (t: TurnoMs | undefined): CirugiaMs[] =>
  t ? confirmadas(cirugiasDelTurno(t)) : [];

/** Resumen de un día: cirugías (también las de fuera de turno), operadas, libres (de hoy en adelante). */
export function resumenDia(
  l: LecturaMiServicio,
  fecha: string,
): { cirugias: number; operadas: number; libres: number } {
  const cs = confirmadas(cirugiasDelDia(l, fecha));
  return {
    cirugias: cs.length,
    operadas: cs.filter((c) => c.estadoChip === "operada").length,
    libres:
      fecha < l.hoy
        ? 0
        : l.turnos.filter((t) => t.fecha === fecha).reduce((n, t) => n + libresDe(t), 0),
  };
}

/** «3 cirugías», «1 cirugía», «no abre». */
export function textoSalaDia(turnos: Map<string, TurnoMs>, salaId: string, fecha: string): string {
  const ts = TURNOS.map((tn) => turnos.get(claveTurnoMs(salaId, fecha, tn))).filter(
    (t): t is TurnoMs => !!t,
  );
  if (!ts.some((t) => t.abierto) && !ts.some((t) => cirugiasDe(t).length)) return "no abre";
  const n = ts.reduce((a, t) => a + cirugiasDe(t).length, 0);
  return `${n} ${n === 1 ? "cirugía" : "cirugías"}`;
}

/**
 * El ancho de cada día en Semana: con el ancho visible, cuántos días ENTEROS caben (al menos uno, a lo
 * más `dias`) y cuánto mide cada uno para llenarlo sin cortar el siguiente.
 */
export function anchoDeDia(
  visible: number,
  { etiqueta, hueco, min, max }: { etiqueta: number; hueco: number; min: number; max: number },
  dias = 7,
): number {
  const disp = visible - etiqueta - 2;
  const n = Math.max(1, Math.min(dias, Math.floor((disp + hueco) / (min + hueco))));
  const w = (disp - hueco * (n - 1)) / n;
  return Math.max(min, Math.min(max, Math.floor(w * 100) / 100));
}

/** «2 h», «1 h 30», «45 min». */
export function duracionCorta(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export const duracionDeItem = (i: ItemColaMs) => i.duracionMin ?? i.duracionSugeridaMin;

export type PestanaCola = "piso" | "externa" | "suspendidas";
export type OrdenColaMs =
  { modo: "sugerido" } | { modo: "estancia" | "incapacidad" | "espera"; sentido: 1 | -1 };

const RANGO_INC = { RT: 0, EG: 1 } as const;

/**
 * La cola en el orden elegido. «Sugerido» es el de la base (el de siempre). Piso: «Estancia» (días
 * de estancia). Externa: «Incapacidad» (RT, luego EG, luego sin incapacidad) y «Espera» (días
 * esperando fecha). El filtro RT/EG: sin ninguno marcado, todos.
 */
export function ordenarCola(
  lista: readonly ItemColaMs[],
  orden: OrdenColaMs,
  filtro: { RT: boolean; EG: boolean } = { RT: false, EG: false },
): ItemColaMs[] {
  let l = [...lista];
  if (filtro.RT || filtro.EG) l = l.filter((i) => !!i.incapacidad && filtro[i.incapacidad]);
  if (orden.modo === "sugerido") return l;
  const pos = new Map(lista.map((x, k) => [x.ref.id, k]));
  const base = (a: ItemColaMs, b: ItemColaMs) => pos.get(a.ref.id)! - pos.get(b.ref.id)!;
  const s = orden.sentido;
  if (orden.modo === "estancia")
    return l.sort((a, b) => s * ((b.diasEstancia ?? 0) - (a.diasEstancia ?? 0)) || base(a, b));
  if (orden.modo === "espera")
    return l.sort((a, b) => s * ((b.esperaDias ?? 0) - (a.esperaDias ?? 0)) || base(a, b));
  return l.sort(
    (a, b) =>
      s *
        ((a.incapacidad ? RANGO_INC[a.incapacidad] : 2) -
          (b.incapacidad ? RANGO_INC[b.incapacidad] : 2)) || base(a, b),
  );
}

/** «Suspendida dom 21 dic · causa. Falta: …» (null si no está suspendida). */
export function textoSuspension(i: ItemColaMs): string | null {
  return i.suspension ? textoDeSuspendida(i.suspension) : null;
}

/** Lo que cambió de una programada después de publicar su día (null si nada, o ya se reimprimió). */
export function cambioTrasPublicar(l: LecturaMiServicio | null, c: CirugiaMs): string | null {
  if (c.estadoChip !== "programada") return null;
  const x = porReimprimir(l?.publicaciones?.[c.fecha]?.cambios ?? []).find(
    (y) => y.programacionId === c.programacionId,
  );
  if (!x) return null;
  return x.tipo === "nueva"
    ? "Se agregó después de publicar"
    : `Cambió después de publicar: ${textoCambio(x)}`;
}

/** Lo que impide tomar una de la cola (null si se puede). */
export function porQueNoSeToma(i: ItemColaMs): string | null {
  if (i.detenido)
    return `${i.detenido.titulo}${i.detenido.detalle ? ` · ${i.detenido.detalle}` : ""}`;
  if (i.material === "falta_pedir" && !esDirecta(i)) return "Falta elegir el material";
  return null;
}

/** Nadie ha contestado si esta cirugía lleva material (1510): se dice, no detiene. */
export const FALTA_DECIR_MATERIAL = "Falta decir si lleva material";

/** Lo que falta del protocolo, sin lo que ya tiene su propia marca: el material y los laboratorios alterados. */
export const faltaSinMaterial = (i: ItemColaMs): string[] =>
  i.protocolo.falta.filter(
    (x) =>
      x !== "Falta elegir el material" &&
      x !== FALTA_DECIR_MATERIAL &&
      !(i.labsAlterados && x === "Laboratorios alterados en Piso"),
  );

/** Marcas cortas de una de la cola (para el renglón y su burbuja). */
export function marcasItem(i: ItemColaMs): string[] {
  const out: string[] = [];
  const otra = textoOtraCirugia(i);
  if (otra) out.push(otra);
  if (i.relojHoras) out.push(`Reloj de cadera ${Math.round(i.relojHoras)} h`);
  if (i.sinCodigo) out.push("Sin código");
  const falta = faltaSinMaterial(i).filter(
    (x) => !(i.sinProtocolo && x === "Marcado «Sin protocolo completo» en Piso"),
  );
  if (!i.protocolo.completo && falta.length) out.push(textoDeFalta(falta));
  if (i.sinProtocolo) out.push("Sin protocolo completo");
  if (i.material === "falta_pedir" && esDirecta(i)) out.push("Falta elegir el material");
  if (i.material === "sin_contestar") out.push(FALTA_DECIR_MATERIAL);
  if (i.labsAlterados) out.push("Laboratorios alterados");
  return out;
}

/** Espera a que pase el tiempo de un doble toque desde `inicio` (`Date.now()`): lo que sigue ya es otro toque. */
export const trasElDobleToque = (inicio: number) =>
  new Promise<void>((r) => setTimeout(r, Math.max(0, 400 - (Date.now() - inicio))));

/** Por qué no quedó, cuando ya no se pregunta nada: el aviso no pide confirmar lo que ya no se puede. */
export const porQueNoQuedo = (r: { codigo: string | null; mensaje: string }) =>
  r.codigo === "festivo" ? "Es día festivo y faltó confirmarlo." : r.mensaje;
