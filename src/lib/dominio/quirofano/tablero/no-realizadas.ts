/**
 * Suspendidas y canceladas en el tablero (1139; Ángel, 18-dic-2026: «Atenuadas en su hueco»).
 *
 * Se ven atenuadas en el lugar que tenían, solo hoy y en días pasados (la lectura ya no trae las de
 * días futuros), y son SOLO informativas: no ocupan el hueco, no cuentan para «nada se encima», ni
 * para «No alcanza el tiempo quirúrgico», ni para el arrastre, la hoja del día o la publicación. Por
 * eso viajan aparte de las cirugías y nada de `ocupacion.ts` las ve: aquí solo se decide DÓNDE se
 * dibujan dentro de una celda (sala × día × turno).
 *
 * Apilado (el mismo en Semana y en Día): cada pieza de la celda (cirugía real, hueco «Libre» o
 * nada) lleva debajo, en su borde, una franja compacta con las no realizadas que caen en ella; la
 * real manda y se ve completa, la franja nunca tapa su texto. Una no realizada se ancla:
 *   1. a la cirugía real con la que más se cruza (alguien ya tomó su lugar);
 *   2. si no, al hueco «Libre» con el que más se cruza (su lugar quedó libre);
 *   3. si no (un día que ya pasó, donde los huecos no se dibujan), queda sola en su hora; las que se
 *      cruzan entre sí comparten una sola franja.
 * La franja dice la primera y «+N» con las demás; tocarla abre el detalle de todas. Lógica pura.
 */

import { cirugiasDelTurno, type ElementoTurno } from "./ocupacion";
import type { CirugiaTablero, ContextoTablero } from "./tipos";
import type { TurnoQuirurgico } from "../tiempo";

/** Una pieza de la celda con las no realizadas que lleva en su borde. */
export type PiezaCelda =
  | {
      tipo: "cirugia";
      inicio: number;
      fin: number;
      cirugia: CirugiaTablero;
      noRealizadas: CirugiaTablero[];
    }
  | { tipo: "hueco"; inicio: number; fin: number; noRealizadas: CirugiaTablero[] }
  /** Solo no realizadas (nada más en su lugar a la vista). */
  | { tipo: "no_realizada"; inicio: number; fin: number; noRealizadas: CirugiaTablero[] };

/** Las no realizadas de una celda, por hora (la misma regla de turno que las cirugías). */
export function noRealizadasDelTurno(
  ctx: Pick<ContextoTablero, "turnos">,
  noRealizadas: readonly CirugiaTablero[] | undefined,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
): CirugiaTablero[] {
  return noRealizadas?.length ? cirugiasDelTurno(ctx, noRealizadas, salaId, fecha, turno) : [];
}

const cruce = (a: number, b: number, c: number, d: number) => Math.min(b, d) - Math.max(a, c);

/** Las piezas de una celda con sus no realizadas ancladas (ver el encabezado). */
export function piezasDeLaCelda(
  elementos: readonly ElementoTurno[],
  noRealizadas: readonly CirugiaTablero[],
): PiezaCelda[] {
  const piezas: PiezaCelda[] = elementos.map((e) =>
    e.tipo === "cirugia"
      ? {
          tipo: "cirugia",
          inicio: e.inicio,
          fin: e.inicio + e.cirugia.duracionMin,
          cirugia: e.cirugia,
          noRealizadas: [],
        }
      : { tipo: "hueco", inicio: e.inicio, fin: e.fin, noRealizadas: [] },
  );
  const solas: PiezaCelda[] = [];
  const orden = [...noRealizadas].sort((a, b) => a.inicioMin - b.inicioMin || cmp(a.id, b.id));
  for (const n of orden) {
    const a = n.inicioMin;
    const b = n.inicioMin + Math.max(1, n.duracionMin);
    const mejor = (tipo: "cirugia" | "hueco") => {
      let elegida: PiezaCelda | null = null;
      let max = 0;
      for (const p of piezas) {
        if (p.tipo !== tipo) continue;
        const c = cruce(a, b, p.inicio, p.fin);
        if (c > max) {
          max = c;
          elegida = p;
        }
      }
      return elegida;
    };
    const ancla = mejor("cirugia") ?? mejor("hueco");
    if (ancla) {
      ancla.noRealizadas.push(n);
      continue;
    }
    const ultima = solas.at(-1);
    if (ultima && a < ultima.fin) {
      ultima.fin = Math.max(ultima.fin, b);
      ultima.noRealizadas.push(n);
    } else solas.push({ tipo: "no_realizada", inicio: a, fin: b, noRealizadas: [n] });
  }
  // Por hora; a la misma hora, lo real primero (manda).
  const rango = (p: PiezaCelda) => (p.tipo === "no_realizada" ? 1 : 0);
  return [...piezas, ...solas].sort((x, y) => x.inicio - y.inicio || rango(x) - rango(y));
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Las franjas de una pieza: en una cirugía real, una sola (la real manda; «+N» con las demás); en
 * un hueco «Libre» o solas, una por cada grupo de las que se cruzan entre sí (dos suspendidas a
 * distinta hora en un mismo hueco se ven cada una en su franja).
 */
export function franjasDeLaPieza(p: PiezaCelda): CirugiaTablero[][] {
  if (!p.noRealizadas.length) return [];
  if (p.tipo === "cirugia") return [p.noRealizadas];
  const out: { fin: number; l: CirugiaTablero[] }[] = [];
  for (const n of p.noRealizadas) {
    const ultima = out.at(-1);
    const fin = n.inicioMin + Math.max(1, n.duracionMin);
    if (ultima && n.inicioMin < ultima.fin) {
      ultima.fin = Math.max(ultima.fin, fin);
      ultima.l.push(n);
    } else out.push({ fin, l: [n] });
  }
  return out.map((x) => x.l);
}

/** De qué es la franja: solo suspendidas, solo canceladas o de las dos («mixta»). */
export function tipoDeLaFranja(l: readonly CirugiaTablero[]): "suspendida" | "cancelada" | "mixta" {
  const tipos = new Set(l.map((c) => c.noRealizada?.tipo ?? c.estado));
  if (tipos.size === 1 && tipos.has("cancelada")) return "cancelada";
  if (tipos.size === 1) return "suspendida";
  return "mixta";
}
