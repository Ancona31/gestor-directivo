/**
 * Lo precargado de un embudo (p. ej. «Alta», porque estaba listo) sigue a lo que hay ahora mientras la persona no lo haya
 * contestado; lo que sí contestó se conserva. Puro.
 */
import {
  avanzar,
  desmarcar,
  iniciarFlujo,
  irA,
  marcar,
  type EstadoFlujo,
} from "@/componentes/ui/embudo-flujo";
import { RESUMEN, type Respuestas } from "./flujo-salidas";

export function flujoInicial(ids: readonly string[], inicial: Respuestas): EstadoFlujo {
  let f = iniciarFlujo(ids.find((id) => inicial[id] === undefined) ?? RESUMEN);
  for (const id of ids) if (inicial[id] !== undefined) f = marcar(f, id, "previo");
  return f;
}

/** ¿Contestó algo? Lo precargado no cuenta. */
export const hayContestado = (a: Respuestas, precargado: Respuestas, f: EstadoFlujo) =>
  f.historial.length > 0 || Object.keys(a).some((k) => precargado[k] !== a[k]);

/**
 * Cambió lo precargado, de `antes` a `ahora`. `soltadas`: las que se vuelven a preguntar, con lo que traían, para no olvidar lo
 * que dependía de ellas si se contesta lo mismo.
 */
export function seguirLoVigente(
  { a, f }: { a: Respuestas; f: EstadoFlujo },
  antes: Respuestas,
  ahora: Respuestas,
  pasos: (a: Respuestas) => readonly { id: string }[],
): { a: Respuestas; f: EstadoFlujo; soltadas: Respuestas } {
  if (!hayContestado(a, antes, f))
    return {
      a: ahora,
      f: flujoInicial(
        pasos(ahora).map((p) => p.id),
        ahora,
      ),
      soltadas: {},
    };
  const n: Record<string, string | undefined> = { ...a };
  const soltadas: Record<string, string | undefined> = {};
  let fl = f;
  for (const k of new Set([...Object.keys(antes), ...Object.keys(ahora)])) {
    const suya = fl.marcas[k.replace(/_txt$/, "")] === "hecho" || a[k] !== antes[k];
    if (suya || antes[k] === ahora[k]) continue;
    if (ahora[k] === undefined) {
      delete n[k];
      soltadas[k] = antes[k];
      fl = desmarcar(fl, [k]);
    } else {
      n[k] = ahora[k];
      if (k !== fl.actual) fl = marcar(fl, k, "previo");
    }
  }
  const r = n as Respuestas;
  const ids = pasos(r).map((p) => p.id);
  const def = { pasos: () => [...ids, RESUMEN] };
  const falta = ids.find((id) => id in soltadas);
  if (falta) fl = irA(def, r, fl, falta);
  // Se estaba en una pregunta que con esto ya no se hace.
  else if (fl.actual !== RESUMEN && !ids.includes(fl.actual)) fl = avanzar(def, r, fl);
  return { a: r, f: fl, soltadas: soltadas as Respuestas };
}
