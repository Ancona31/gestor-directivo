/**
 * Reordenar dentro de un turno (§6, caso M4): el chip soltado ocupa el espacio destino y los demás se
 * recorren conservando su orden. Espejo de `app.fn_ms_ordenar_turno` (1202): las del servicio ocupan
 * los espacios 1..k saltando los préstamos y lo de otros servicios (que conservan el suyo); las que
 * cambian de espacio dejan la hora fija.
 */
import { horasDelTurno, type Intervalo } from "../mesa/cadena";
import type { HorarioMin } from "../mesa/tipos";
import type { FilaMs } from "./filas";
import type { TurnoMs } from "./tipos";

/** Las programaciones propias del turno (sin préstamos tomados), en orden de espacio. */
export function propiasDelTurno(turno: TurnoMs): { id: string; espacio: number }[] {
  return turno.espacios
    .filter((e) => e.cirugia && !e.prestamo)
    .map((e) => ({ id: e.cirugia!.programacionId, espacio: e.espacio }))
    .sort((a, b) => a.espacio - b.espacio);
}

/** El orden final (ids) tras soltar `arrastrada` en `destinoEspacio`. */
export function ordenTrasSoltar(
  turno: TurnoMs,
  arrastrada: string,
  destinoEspacio: number,
): string[] {
  const propias = propiasDelTurno(turno);
  const resto = propias.filter((p) => p.id !== arrastrada);
  if (resto.length === propias.length) return propias.map((p) => p.id);
  // El lugar del espacio destino entre los del servicio (al final si es un espacio libre más allá).
  const j = propias.findIndex((p) => p.espacio >= destinoEspacio);
  const i = j < 0 ? resto.length : j;
  const orden = resto.map((p) => p.id);
  orden.splice(i, 0, arrastrada);
  return orden;
}

/**
 * Vista previa de las horas tras reordenar: `filas` las del turno (con `id` las del servicio; sin id,
 * lo que conserva su espacio), `orden` los ids en su orden final. → id → intervalo.
 */
export function horasTrasOrden(
  h: HorarioMin,
  filas: readonly FilaMs[],
  n: number,
  orden: readonly string[],
): Map<string, Intervalo> {
  const fijos = new Set(filas.filter((f) => !f.id || !orden.includes(f.id)).map((f) => f.espacio));
  const libres: number[] = [];
  for (let e = 1; libres.length < orden.length && e <= 24; e++) if (!fijos.has(e)) libres.push(e);
  const porId = new Map(filas.filter((f) => f.id).map((f) => [f.id!, f]));
  const nuevas: FilaMs[] = filas.filter((f) => !f.id || !orden.includes(f.id));
  orden.forEach((id, i) => {
    const f = porId.get(id);
    if (!f) return;
    const cambia = f.espacio !== libres[i];
    nuevas.push({ ...f, espacio: libres[i], horaFija: cambia ? false : f.horaFija });
  });
  const horas = horasDelTurno(h, nuevas, n);
  const out = new Map<string, Intervalo>();
  orden.forEach((id, i) => {
    const x = horas.get(libres[i]);
    if (x) out.set(id, x);
  });
  return out;
}
