/**
 * Mesa de la colegiada en el teléfono (P2): las cuentas que la pantalla necesita a partir de la
 * lectura de la base, sin otra lógica de negocio. La regla que manda (fase, protocolo, suma, «el
 * primero gana») es la de la base; esto solo decide qué se pinta y qué cabe, con el dominio de P0.
 */
import {
  admiteServicio,
  claseDeLibre,
  porQueNoEnEspacio,
} from "@/lib/dominio/quirofano/mesa/salas";
import {
  horasDelTurno,
  textoHoras,
  hhmm,
  type FilaTurno,
} from "@/lib/dominio/quirofano/mesa/cadena";
import { duracionDe, ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { libresEnLaMesa } from "@/lib/dominio/quirofano/mesa/contadores";
import { abrevTurno, jornadaDe, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { cabe, conNueva, type Nueva } from "@/lib/dominio/quirofano/mesa/suma";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  CirugiaMesa,
  EspacioMesa,
  ItemCola,
  LecturaMesa,
  ServicioMesa,
  Turno,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";

export { TURNOS };

/** Lo vivo del turno para la cadena: cirugías y lugares bloqueados. */
export function filasDeTurno(t: TurnoMesa): FilaTurno[] {
  const filas: FilaTurno[] = [];
  for (const e of t.espacios) {
    if (e.cirugia) {
      filas.push({
        espacio: e.espacio,
        duracionMin: e.cirugia.duracionMin,
        turnoCompleto: e.cirugia.turnoCompleto,
        horaFija: e.cirugia.horaFija,
        inicioMin: e.cirugia.inicioMin,
        finMin: e.cirugia.finMin,
      });
    } else if (e.bloqueo) {
      filas.push({
        espacio: e.espacio,
        duracionMin: e.bloqueo.duracionMin,
        turnoCompleto: false,
        horaFija: e.inicioMin !== null && e.finMin !== null,
        inicioMin: e.inicioMin ?? undefined,
        finMin: e.finMin ?? undefined,
      });
    }
  }
  return filas;
}

/**
 * Sin cirugías ni bloqueos: solo así se ofrece el turno completo. S4: en una sala propia, solo si la
 * ofrece con la junta iniciada (lo prestado por espacio no se funde).
 */
export const turnoVacio = (t: TurnoMesa): boolean =>
  t.abierto &&
  !t.turnoCompleto &&
  (!t.propiaDe || !!t.ofrecidoAbierto) &&
  t.espacios.every((e) => !e.cirugia && !e.bloqueo);

/** Un espacio vacío donde se puede tocar «+» (base vacío o el extra que se ofrece). */
export const espacioLibre = (e: EspacioMesa): boolean => !e.cirugia && !e.bloqueo;

export interface Encaje {
  cabe: boolean;
  /** Minuto en que terminaría lo del turno con la nueva (fin de la cadena). */
  terminaMin: number;
  /** Horas que tendría la nueva, si se puede calcular. */
  inicio: number | null;
  fin: number | null;
}

/** ¿Cabe una cirugía de `duracionMin` en ese espacio (o en el turno completo)? Regla de la suma. */
export function encaje(t: TurnoMesa, n: number, nueva: Nueva, duracionMin: number): Encaje {
  const espacio = "completo" in nueva ? 1 : nueva.espacio;
  const filas = filasDeTurno(t);
  // S4: lo prestado y libre de otros espacios reserva su tiempo de sala (como la base).
  for (const e of t.espacios)
    if (e.prestamo && !e.prestamo.tomado && !e.cirugia && e.espacio !== espacio)
      filas.push({
        espacio: e.espacio,
        duracionMin: e.prestamo.reservaMin ?? 120,
        turnoCompleto: e.prestamo.completo,
        horaFija: false,
      });
  const r = cabe(t.horario, filas, n, nueva, duracionMin);
  const h = horasDelTurno(t.horario, conNueva(filas, nueva, duracionMin), n).get(espacio);
  return { cabe: r.cabe, terminaMin: r.terminaMin, inicio: h?.inicio ?? null, fin: h?.fin ?? null };
}

/** «Cabe · 15:00–16:29» o «No cabe · terminaría 14:20». */
export function textoEncaje(x: Encaje): string {
  if (x.cabe)
    return x.inicio !== null && x.fin !== null ? `Cabe · ${textoHoras(x.inicio, x.fin)}` : "Cabe";
  return `No cabe · terminaría ${hhmm(x.terminaMin - 1)}`;
}

/**
 * ¿Quien mira puede tocar «+» en ese turno (y espacio)? Cortesía de pantalla con las reglas de la
 * base: su rol y la fase, que el turno abra, que su servicio quepa en la sala, que el día no haya
 * pasado y que caiga en los días que reparte la colegiada. S4: una sala propia solo da lo prestado y lo
 * ofrecido (con la junta iniciada), nunca a su dueño (lo suyo va en «Mi servicio»).
 */
export function puedeApartarEn(
  lectura: LecturaMesa,
  t: TurnoMesa,
  hoy: string,
  espacio: number | null = null,
): boolean {
  if (!t.abierto || t.fecha < hoy) return false;
  const libreCompleto =
    t.turnoCompleto &&
    espacio !== null &&
    t.espacios.some((e) => e.espacio === espacio && !e.cirugia && !e.bloqueo);
  if (t.turnoCompleto && !libreCompleto) return false;
  const mi = lectura.miServicioHospitalId;
  const moderador = lectura.rol === "moderador";
  if (!moderador && !mi) return false;
  if (mi && t.propiaDe === mi) return false;
  const clase = claseDeLibre(t, espacio);
  if (clase === "propia" || clase === "candado") return false;
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo: false, turnoDeSuServicio: false });
  if (!p.apartar) return false;
  // 1186: en la colegiada, solo los chips de la sala deciden; lo prestado u ofrecido, cualquiera.
  if (!moderador && clase === "colegiada" && !admiteServicio(t, mi!)) return false;
  const c = lectura.ciclo;
  if (c && (t.fecha < c.desde || t.fecha > c.hasta)) return false;
  return true;
}

/** Espacios libres de un día (todas las salas y turnos abiertos). */
export function libresDelDia(lectura: LecturaMesa, fecha: string): number {
  const n = lectura.reglas.espaciosPorTurno;
  return lectura.turnos
    .filter((t) => t.fecha === fecha)
    .reduce((s, t) => s + libresEnLaMesa(t, n), 0);
}

export function libresDeSala(lectura: LecturaMesa, salaId: string, fecha: string): number {
  const n = lectura.reglas.espaciosPorTurno;
  return lectura.turnos
    .filter((t) => t.fecha === fecha && t.salaId === salaId)
    .reduce((s, t) => s + libresEnLaMesa(t, n), 0);
}

export const libresDeLaSemana = (lectura: LecturaMesa): number =>
  lectura.dias.reduce((s, d) => s + libresDelDia(lectura, d), 0);

/** El turno de una sala en un día (o null si la sala no tiene ese tramo). */
export function turnoDe(
  lectura: LecturaMesa,
  salaId: string,
  fecha: string,
  turno: Turno,
): TurnoMesa | null {
  return (
    lectura.turnos.find((t) => t.salaId === salaId && t.fecha === fecha && t.turno === turno) ??
    null
  );
}

/** Las salas que tienen al menos un tramo esa semana (las quitadas no vienen). */
export function salasConTurnos(lectura: LecturaMesa) {
  const con = new Set(lectura.turnos.map((t) => t.salaId));
  return [...lectura.salas].filter((s) => con.has(s.id)).sort((a, b) => a.orden - b.orden);
}

/** Lo puesto en la mesa de un servicio, en el orden de la semana (día, sala, turno, espacio). */
export function cirugiasDe(lectura: LecturaMesa, servicioHospitalId: string): CirugiaMesa[] {
  const orden = new Map(lectura.salas.map((s) => [s.id, s.orden]));
  const vistas = new Set<string>();
  const out: CirugiaMesa[] = [];
  for (const t of lectura.turnos)
    for (const e of t.espacios)
      if (
        e.cirugia &&
        e.cirugia.servicioHospitalId === servicioHospitalId &&
        !vistas.has(e.cirugia.programacionId)
      ) {
        vistas.add(e.cirugia.programacionId);
        out.push(e.cirugia);
      }
  return out.sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) ||
      (orden.get(a.salaId) ?? 0) - (orden.get(b.salaId) ?? 0) ||
      TURNOS.indexOf(a.turno ?? "nocturno") - TURNOS.indexOf(b.turno ?? "nocturno") ||
      (a.espacio ?? 0) - (b.espacio ?? 0),
  );
}

/** Busca una cirugía de la mesa por su programación (en los espacios o fuera de turno). */
export function cirugiaPorProgramacion(lectura: LecturaMesa, id: string): CirugiaMesa | null {
  for (const t of lectura.turnos)
    for (const e of t.espacios) if (e.cirugia?.programacionId === id) return e.cirugia;
  return lectura.fueraDeTurno.find((c) => c.programacionId === id) ?? null;
}

/** «Sala 2 · mar 12 · TM» de una cirugía puesta (sin espacio: poco texto). */
export function lugarCorto(
  lectura: LecturaMesa,
  c: Pick<CirugiaMesa, "salaId" | "fecha" | "turno">,
) {
  const sala = lectura.salas.find((s) => s.id === c.salaId)?.nombre ?? "Sala";
  const t = c.turno ? abrevTurno(c.turno, jornadaDe(c.fecha)) : null;
  return [sala, diaCorto(c.fecha), t].filter(Boolean).join(" · ");
}

export const horasDe = (c: Pick<CirugiaMesa, "inicioMin" | "finMin">) =>
  textoHoras(c.inicioMin, c.finMin);

/** Los avisos naranjas de una cirugía (esquina del chip y ficha). */
export function avisosNaranjas(c: CirugiaMesa): string[] {
  const out: string[] = [];
  if (!c.protocolo.completo)
    out.push(
      c.protocolo.falta.length
        ? `Ya no está lista: falta ${c.protocolo.falta.join(", ")}`
        : "Ya no está lista",
    );
  if (c.protocolo.material === "sin_confirmar") out.push("Material sin confirmar");
  if (c.forzada) out.push("Puede no caber en el turno");
  for (const a of c.avisos) if (!out.includes(a)) out.push(a);
  return out;
}

/** El texto del estado de un lugar, en corto. */
export function textoEstado(c: CirugiaMesa): string {
  if (c.porAutorizar === "liberar") return "Liberación por autorizar";
  if (c.porAutorizar === "mover") return "Cambio por autorizar";
  if (c.estado === "por_autorizar") return "Por autorizar";
  if (c.estado === "propuesto")
    return c.aceptacion === "desacuerdo" ? "Propuesto · no aceptaste" : "Propuesto";
  if (c.estado === "confirmado") return "Confirmado";
  return "Apartado";
}

/** «Falta: VPO, labs» o null si la cirugía está lista para apartar. */
export function faltaDe(i: Pick<ItemCola, "protocolo">): string | null {
  return i.protocolo.completo ? null : `Falta: ${i.protocolo.falta.join(", ") || "protocolo"}`;
}

/** La cola en su orden, solo lo de quien mira (el moderador: lo que la sala admite). */
export function colaPara(
  lectura: LecturaMesa,
  cola: ItemCola[],
  t: TurnoMesa | null,
  espacio: number | null = null,
): ItemCola[] {
  const mi = lectura.miServicioHospitalId;
  const moderador = lectura.rol === "moderador";
  return ordenarCola(
    cola.filter((i) => {
      if (!moderador) return i.servicioHospitalId === mi;
      if (!t) return true;
      return t.propiaDe
        ? porQueNoEnEspacio(t, i.servicioHospitalId, espacio) === null
        : admiteServicio(t, i.servicioHospitalId);
    }),
  );
}

export { duracionDe };

export const servicioDe = (lectura: LecturaMesa, id: string | null): ServicioMesa | null =>
  (id && lectura.servicios.find((s) => s.id === id)) || null;

/** Duración legible: «1 h 30», «2 h», «45 min». */
export function textoDuracion(min: number): string {
  const h = Math.floor(min / 60);
  const r = min % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, "0")}`;
}

/** Semanas (de lunes a domingo) que cubren un mes: cada día con su fecha o null fuera del mes. */
export function semanasDelMes(mes: string): (string | null)[][] {
  const [a, m] = mes.split("-").map(Number);
  const primero = new Date(Date.UTC(a, m - 1, 1));
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const desfase = (primero.getUTCDay() + 6) % 7;
  const celdas: (string | null)[] = Array(desfase).fill(null);
  for (let d = 1; d <= dias; d++)
    celdas.push(`${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  while (celdas.length % 7) celdas.push(null);
  const out: (string | null)[][] = [];
  for (let i = 0; i < celdas.length; i += 7) out.push(celdas.slice(i, i + 7));
  return out;
}

/** «AAAA-MM-01» del mes anterior o siguiente. */
export function otroMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
