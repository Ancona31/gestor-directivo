/**
 * El recorrido de «Completar ingreso»: solo lo que falta, en su orden, y cada respuesta se guarda en
 * el momento. «Seguir después» pasa a lo siguiente y lo saltado sigue faltando. Puro.
 */
import { FALTAS_INGRESO, listaDeFaltas, textoFaltan, type FaltaIngreso } from "@/lib/dominio/censo";

/** Lo que sigue después de este paso, de lo que falta; null: se terminó el recorrido. */
export function siguienteFalta(
  faltan: readonly FaltaIngreso[],
  paso: FaltaIngreso,
): FaltaIngreso | null {
  const i = FALTAS_INGRESO.indexOf(paso);
  return FALTAS_INGRESO.find((f, j) => j > i && faltan.includes(f)) ?? null;
}

/** «Atrás»: lo saltado antes de este paso; null: no hay a dónde volver (se cierra). */
export function faltaAnterior(
  faltan: readonly FaltaIngreso[],
  paso: FaltaIngreso,
): FaltaIngreso | null {
  const i = FALTAS_INGRESO.indexOf(paso);
  return FALTAS_INGRESO.findLast((f, j) => j < i && faltan.includes(f)) ?? null;
}

/** Lo que dice la barra «Sigue» al terminar. */
export function cierreDelRecorrido(
  nombre: string,
  faltan: readonly FaltaIngreso[],
  aviso: string | null,
): { titulo: string; detalle: string } {
  const n = textoFaltan(faltan.length);
  return {
    titulo: faltan.length ? `${n[0].toUpperCase()}${n.slice(1)} del ingreso` : "Ingreso completo",
    detalle: [aviso, nombre, listaDeFaltas(faltan) || null].filter(Boolean).join(" · "),
  };
}
