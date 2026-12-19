/**
 * «Proponer espacios» del moderador (mesa-decisiones §5): recorre la cola del servicio en su orden
 * y pone cada cirugía lista en el primer espacio donde cabe, sin pasarse (días, salas en su orden,
 * turnos; base libres y luego el extra que toque). Si no cupo en ningún espacio y dura ≥ 240 min,
 * prueba turno completo en un turno vacío. Lo propuesto es un borrador: «Enviar» lo manda a
 * `app.fn_mesa_apartar_lote`, que vuelve a revisar todo (y es todo o nada).
 */
import type { FilaTurno } from "./cadena";
import { duracionDe, ordenarCola } from "./cola";
import { filasDeTurno } from "./espacios";
import { espacioExtra } from "./extra";
import { TURNOS } from "./horario";
import { cabe } from "./suma";
import type { ItemCola, LecturaMesa, RefCirugia, Turno, TurnoMesa } from "./tipos";

export interface Propuesta {
  ref: RefCirugia;
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo: boolean;
  duracionMin: number;
}

const COMPLETO_DESDE_MIN = 240;

const permitido = (t: TurnoMesa, sh: string) =>
  t.abierto && (t.permitidos === null || t.permitidos.includes(sh));

export function proponerEspacios(
  lectura: LecturaMesa,
  cola: ItemCola[],
  servicioHospitalId: string,
): Propuesta[] {
  const n = lectura.reglas.espaciosPorTurno;
  const umbral = lectura.reglas.extraSiSobranMin;
  const ordenSala = new Map(lectura.salas.map((s, i) => [s.id, s.orden * 1000 + i]));
  const desde = lectura.ciclo?.desde ?? null;
  const hasta = lectura.ciclo?.hasta ?? null;
  const turnos = lectura.turnos
    .filter((t) => permitido(t, servicioHospitalId))
    .filter((t) => (desde === null || t.fecha >= desde) && (hasta === null || t.fecha <= hasta))
    .sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) ||
        (ordenSala.get(a.salaId) ?? 0) - (ordenSala.get(b.salaId) ?? 0) ||
        TURNOS.indexOf(a.turno) - TURNOS.indexOf(b.turno),
    );
  const estado = new Map<TurnoMesa, FilaTurno[]>(turnos.map((t) => [t, filasDeTurno(t)]));
  const out: Propuesta[] = [];
  const items = ordenarCola(
    cola.filter((i) => i.servicioHospitalId === servicioHospitalId && i.protocolo.completo),
  );
  for (const item of items) {
    const dur = duracionDe(item);
    let puesta: Propuesta | null = null;
    for (const t of turnos) {
      const filas = estado.get(t)!;
      if (filas.some((f) => f.turnoCompleto)) continue;
      const candidatos: number[] = [];
      for (let e = 1; e <= n; e++) if (!filas.some((f) => f.espacio === e)) candidatos.push(e);
      const extra = espacioExtra(t.horario, filas, n, umbral);
      if (extra !== null) candidatos.push(extra);
      const e = candidatos.find((x) => cabe(t.horario, filas, n, { espacio: x }, dur).cabe);
      if (e !== undefined) {
        filas.push({ espacio: e, duracionMin: dur, turnoCompleto: false, horaFija: false });
        puesta = {
          ref: item.ref,
          salaId: t.salaId,
          fecha: t.fecha,
          turno: t.turno,
          espacio: e,
          completo: false,
          duracionMin: dur,
        };
        break;
      }
    }
    if (!puesta && dur >= COMPLETO_DESDE_MIN) {
      const t = turnos.find((x) => estado.get(x)!.length === 0 && dur <= x.horario.L);
      if (t) {
        estado.get(t)!.push({ espacio: 1, duracionMin: dur, turnoCompleto: true, horaFija: false });
        puesta = {
          ref: item.ref,
          salaId: t.salaId,
          fecha: t.fecha,
          turno: t.turno,
          espacio: 1,
          completo: true,
          duracionMin: dur,
        };
      }
    }
    if (puesta) out.push(puesta);
  }
  return out;
}
