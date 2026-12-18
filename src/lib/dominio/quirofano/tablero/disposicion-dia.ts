import { ventanaDeTurno, type Intervalo, type TurnoQuirurgico } from "../tiempo";
import { noRealizadasDelTurno, piezasDeLaCelda, type PiezaCelda } from "./no-realizadas";
import { elementosDelTurno, ventanaEnSala } from "./ocupacion";
import type { CirugiaTablero, ContextoTablero, SalaTablero } from "./tipos";

/**
 * Vista Día con las horas (QY; maqueta «quirofano-mi-servicio-tablero.html»): cada turno es una
 * franja de renglones cortados en las horas en punto y en el inicio y fin de cada cirugía y de cada
 * hueco. Cada pieza ocupa de su renglón de inicio a su renglón de fin, así que su alto sigue a su
 * duración; si su contenido pide más alto, el renglón crece (nunca se encima con la siguiente ni se
 * recorta: regla del jefe, «cero colisiones»). Dos piezas que se cruzan en una misma sala (no debería
 * pasar: la base no lo deja) se apilan juntas en un solo grupo.
 *
 * Suspendidas y canceladas (1141): van ancladas a la pieza en cuyo lugar caen (`piezasDeLaCelda`);
 * solo si no hay ninguna (un día que ya pasó) son pieza propia en su hora. No mueven nada más.
 */

export interface GrupoDia {
  /** Índices de corte (de `cortes`) donde empieza y donde acaba. */
  desde: number;
  hasta: number;
  elementos: PiezaCelda[];
}

export interface SalaEnSeccion {
  salaId: string;
  /** null: esa sala no tiene ese turno ese día. */
  ventana: Intervalo | null;
  grupos: GrupoDia[];
}

export interface SeccionDia {
  turno: TurnoQuirurgico;
  ventana: Intervalo;
  /** Minutos del día quirúrgico donde se corta un renglón (incluye el inicio y el fin). */
  cortes: number[];
  /** Índices de los cortes que llevan la hora a la izquierda (horas en punto y el inicio). */
  horas: number[];
  salas: SalaEnSeccion[];
}

/** Minutos de un renglón para dibujar 1 minuto ≈ `PX_POR_MINUTO` px (lo mínimo; crece si hace falta). */
export const PX_POR_MINUTO = 1;

export function disposicionDia(
  ctx: Pick<
    ContextoTablero,
    "turnos" | "festivos" | "sinQuirofano" | "preparacionMin" | "tramos" | "hoy"
  >,
  salas: readonly SalaTablero[],
  cirugias: readonly CirugiaTablero[],
  fecha: string,
  noRealizadas: readonly CirugiaTablero[] = [],
): SeccionDia[] {
  const out: SeccionDia[] = [];
  for (const h of ctx.turnos) {
    const conVentana = salas.filter((s) => ventanaEnSala(ctx, s, fecha, h.turno));
    if (!conVentana.length) continue;
    const W = ventanaDeTurno(h);
    const recorte = (m: number) => Math.min(W.fin, Math.max(W.inicio, m));
    const cortes = new Set<number>([W.inicio, W.fin]);
    for (let m = Math.ceil(W.inicio / 60) * 60; m < W.fin; m += 60) cortes.add(m);
    const porSala = salas.map((s) => {
      const v = ventanaEnSala(ctx, s, fecha, h.turno);
      if (!v)
        return {
          salaId: s.id,
          ventana: null,
          piezas: [] as { a: number; b: number; e: PiezaCelda }[],
        };
      // Lo de un día que ya pasó: solo las cirugías (los huecos ya no sirven).
      const L = piezasDeLaCelda(
        elementosDelTurno(ctx, s, cirugias, fecha, h.turno).filter(
          (e) => e.tipo === "cirugia" || fecha >= ctx.hoy,
        ),
        noRealizadasDelTurno(ctx, noRealizadas, s.id, fecha, h.turno),
      );
      const piezas = L.map((e) => {
        const a = recorte(e.inicio);
        let b = recorte(e.fin);
        if (b <= a) b = Math.min(W.fin, a + 15);
        return { a: b <= a ? a - 15 : a, b, e };
      });
      for (const p of piezas) {
        cortes.add(p.a);
        cortes.add(p.b);
      }
      return { salaId: s.id, ventana: v, piezas };
    });
    const orden = [...cortes].sort((x, y) => x - y);
    const indice = new Map(orden.map((m, i) => [m, i]));
    const horas = orden
      .slice(0, -1)
      .map((m, i) => (m % 60 === 0 || m === W.inicio ? i : -1))
      .filter((i) => i >= 0);
    out.push({
      turno: h.turno,
      ventana: W,
      cortes: orden,
      horas,
      salas: porSala.map(({ salaId, ventana, piezas }) => {
        const grupos: GrupoDia[] = [];
        let actual: { a: number; b: number; elementos: PiezaCelda[] } | null = null;
        for (const p of [...piezas].sort((x, y) => x.a - y.a || x.b - y.b)) {
          if (actual && p.a < actual.b) {
            actual.b = Math.max(actual.b, p.b);
            actual.elementos.push(p.e);
            continue;
          }
          if (actual)
            grupos.push({
              desde: indice.get(actual.a)!,
              hasta: indice.get(actual.b)!,
              elementos: actual.elementos,
            });
          actual = { a: p.a, b: p.b, elementos: [p.e] };
        }
        if (actual)
          grupos.push({
            desde: indice.get(actual.a)!,
            hasta: indice.get(actual.b)!,
            elementos: actual.elementos,
          });
        return { salaId, ventana, grupos };
      }),
    });
  }
  return out;
}
