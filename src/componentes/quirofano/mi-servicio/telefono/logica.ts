/**
 * Lógica pura de «Mi servicio» en el teléfono y el plegable (S3): qué turnos abre cada sala propia
 * un día, cuántos libres quedan, cómo se ordena y filtra la cola, el título del periodo y el orden
 * de un turno al subir o bajar una cirugía. Sin React (Vitest en logica.test.ts).
 */
import {
  DIAS_SEMANA_CORTOS,
  MESES,
  mayuscula,
  sumarDias,
  tituloMes,
  sinPartir,
} from "@/lib/dominio/quirofano/dia";
import { TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { hayLugar } from "@/lib/dominio/quirofano/mesa/lleno";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { textoOtraCirugia } from "@/lib/dominio/quirofano/mi-servicio/directo";
import { propiasDelTurno } from "@/lib/dominio/quirofano/mi-servicio/reordenar";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { FALTA_DECIR_MATERIAL, faltaSinMaterial } from "../util";

export type VistaTel = "dia" | "semana" | "mes";
export type ModoPantalla = "telefono" | "plegable";
export type PestanaCola = keyof ColaMs;

/** Bajo este ancho, el teléfono; hasta 999 px, el plegable abierto o la tableta. */
export const ANCHO_TELEFONO_MS = 700;
export const ANCHO_PLEGABLE_MS = 1000;

const ordenTurno = (t: TurnoMs) => TURNOS.indexOf(t.turno);

/** Los turnos de una sala un día (en orden matutino → nocturno). */
export function turnosDeSalaDia(l: LecturaMiServicio, salaId: string, fecha: string): TurnoMs[] {
  return l.turnos
    .filter((t) => t.salaId === salaId && t.fecha === fecha)
    .sort((a, b) => ordenTurno(a) - ordenTurno(b));
}

/**
 * Los turnos que se pintan ese día: los que abre (y el que se cerró por fecha si otro sigue abierto);
 * cerrada todo el día, uno solo («Cerrada»). Lo que la sala no abre no ocupa pantalla.
 */
export function turnosALaVista(l: LecturaMiServicio, salaId: string, fecha: string): TurnoMs[] {
  const ts = turnosDeSalaDia(l, salaId, fecha);
  if (ts.some((t) => t.abierto)) return ts.filter((t) => t.abierto || t.cerrado);
  return ts.filter((t) => t.cerrado).slice(0, 1);
}

/** ¿La sala abre algún turno ese día (o está cerrada por fecha)? Si no, no se muestra. */
export const salaAbreElDia = (l: LecturaMiServicio, salaId: string, fecha: string): boolean =>
  turnosDeSalaDia(l, salaId, fecha).some((t) => t.abierto || t.cerrado);

/** Los espacios libres de un turno (base y extra), sin préstamos ni bloqueos; 0 en el pasado. */
export function libresDeTurno(t: TurnoMs, hoy: string): number {
  if (!hayLugar(t) || t.fecha < hoy) return 0;
  return t.espacios.filter((e) => !e.cirugia && !e.prestamo && !e.bloqueo).length;
}

export const libresDelDia = (l: LecturaMiServicio, fecha: string): number =>
  l.turnos.filter((t) => t.fecha === fecha).reduce((s, t) => s + libresDeTurno(t, l.hoy), 0);

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «Lun 21». */
export function diaCorto(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  return `${mayuscula(DIAS_SEMANA_CORTOS[d.getUTCDay()])} ${d.getUTCDate()}`;
}

/** «Mié 23 dic» · «21–27 dic» (o «28 dic – 3 ene») · «Diciembre 2026». */
export function tituloPeriodo(vista: VistaTel, dia: string, lunes: string): string {
  if (vista === "mes") return tituloMes(dia);
  const mesCorto = (f: string) => MESES[Number(f.slice(5, 7)) - 1].slice(0, 3);
  if (vista === "dia") return `${diaCorto(dia)} ${mesCorto(dia)}`;
  const fin = sumarDias(lunes, 6);
  const d1 = Number(lunes.slice(8));
  const d2 = Number(fin.slice(8));
  return sinPartir(
    lunes.slice(5, 7) === fin.slice(5, 7)
      ? `${d1}–${d2} ${mesCorto(fin)}`
      : `${d1} ${mesCorto(lunes)} – ${d2} ${mesCorto(fin)}`,
  );
}

/** «desde 17:30 · quedan 3 h» de un espacio libre. */
export function textoLibre(
  inicioMin: number | null,
  quedanMin: number,
  hhmm: (m: number) => string,
) {
  const desde = inicioMin !== null ? `desde ${hhmm(inicioMin)}` : null;
  return [desde, quedanMin > 0 ? `quedan ${textoQuedan(quedanMin)}` : null]
    .filter(Boolean)
    .join(" · ");
}

// ── Cola «Por programar» ──────────────────────────────────────────────────────

export type OrdenPiso = "sugerido" | "estancia";
export type OrdenExterna = "sugerido" | "incapacidad" | "espera";
export interface FiltroCola {
  piso: OrdenPiso;
  externa: OrdenExterna;
  /** Incapacidad que se ve en Consulta externa. */
  rt: boolean;
  eg: boolean;
}
export const FILTRO_INICIAL: FiltroCola = {
  piso: "sugerido",
  externa: "sugerido",
  rt: true,
  eg: true,
};

/** La pestaña ordenada y filtrada como hoy (el orden sugerido es el de la base). */
export function colaVisible(cola: ColaMs, pestana: PestanaCola, f: FiltroCola): ItemColaMs[] {
  const lista = [...cola[pestana]];
  if (pestana === "piso" && f.piso === "estancia")
    return lista.sort((a, b) => (b.diasEstancia ?? 0) - (a.diasEstancia ?? 0));
  if (pestana !== "externa") return lista;
  const filtrada = lista.filter((i) =>
    i.incapacidad === "RT" ? f.rt : i.incapacidad === "EG" ? f.eg : true,
  );
  if (f.externa === "espera")
    return filtrada.sort((a, b) => (b.esperaDias ?? 0) - (a.esperaDias ?? 0));
  if (f.externa === "incapacidad")
    return filtrada.sort((a, b) => rango(a.incapacidad) - rango(b.incapacidad));
  return filtrada;
}
const rango = (x: ItemColaMs["incapacidad"]) => (x === "RT" ? 0 : x === "EG" ? 1 : 2);

export const totalCola = (c: ColaMs) => c.piso.length + c.externa.length + c.suspendidas.length;

/** La duración con la que se coloca: la de la cirugía o la sugerida (catálogo o tiempo de sala). */
export const duracionDeItem = (i: ItemColaMs) => i.duracionMin ?? i.duracionSugeridaMin;

/** Por qué no se puede tomar (null: se puede). */
export function porQueNoSeToma(i: ItemColaMs): string | null {
  if (i.detenido) return `Detenido · ${i.detenido.titulo}`;
  return null;
}

/** Marcas cortas de un renglón de la cola (para su burbuja y su lectura en voz). */
export function marcasDeItem(i: ItemColaMs): { clave: string; texto: string; corto: string }[] {
  const out: { clave: string; texto: string; corto: string }[] = [];
  const otra = textoOtraCirugia(i);
  if (otra) out.push({ clave: "otra", texto: otra, corto: otra });
  if (i.relojHoras)
    out.push({
      clave: "reloj",
      texto: `Reloj de cadera ${Math.round(i.relojHoras)} h`,
      corto: `Reloj de cadera ${Math.round(i.relojHoras)} h`,
    });
  if (i.urgente) out.push({ clave: "urgente", texto: "Urgente", corto: "Urgente" });
  if (i.sinCodigo)
    out.push({
      clave: "codigo",
      texto: "Sin código: se pide al colocarla",
      corto: "Sin código",
    });
  if (i.material === "falta_pedir")
    out.push({
      clave: "material",
      texto: "Falta elegir el material",
      corto: "Falta elegir material",
    });
  if (i.material === "sin_contestar")
    out.push({ clave: "material", texto: FALTA_DECIR_MATERIAL, corto: FALTA_DECIR_MATERIAL });
  const falta = faltaSinMaterial(i);
  if (!i.protocolo.completo && falta.length)
    out.push({
      clave: "protocolo",
      texto: `${textoDeFalta(falta)}. En tu sala propia se programa con aviso`,
      corto: textoDeFalta(falta),
    });
  if (i.labsAlterados)
    out.push({
      clave: "labs",
      texto: "Laboratorios alterados: pide confirmar",
      corto: "Laboratorios alterados",
    });
  return out;
}

// ── Reordenar con toques («Subir» / «Bajar» en el turno) ───────────────────────

/**
 * El orden final del turno al subir (−1) o bajar (+1) una cirugía un lugar entre las del servicio;
 * null si ya está en el borde (o no es del turno).
 */
export function ordenAlSubirBajar(
  t: TurnoMs,
  programacionId: string,
  paso: -1 | 1,
): { orden: string[]; antes: string[] } | null {
  const propias = propiasDelTurno(t);
  const i = propias.findIndex((p) => p.id === programacionId);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= propias.length) return null;
  const antes = propias.map((p) => p.id);
  const orden = [...antes];
  [orden[i], orden[j]] = [orden[j], orden[i]];
  return { orden, antes };
}

/** El turno al que pertenece una programación (y su espacio) en la lectura. */
export function turnoDeProgramacion(
  l: LecturaMiServicio,
  programacionId: string,
): { turno: TurnoMs; espacio: number; cirugia: CirugiaMs } | null {
  for (const t of l.turnos)
    for (const e of t.espacios)
      if (e.cirugia?.programacionId === programacionId)
        return { turno: t, espacio: e.espacio, cirugia: e.cirugia };
  return null;
}

/** Una cirugía de la lectura por su programación (también no realizadas y fuera de turno). */
export function cirugiaPorId(l: LecturaMiServicio, programacionId: string): CirugiaMs | null {
  const enTurno = turnoDeProgramacion(l, programacionId);
  if (enTurno) return enTurno.cirugia;
  for (const t of l.turnos)
    for (const c of t.noRealizadas) if (c.programacionId === programacionId) return c;
  return l.fueraDeTurno.find((c) => c.programacionId === programacionId) ?? null;
}

/** ¿Se puede cambiar (mover, tiempo de sala, desprogramar)? Solo programadas de hoy en adelante. */
export const editable = (l: LecturaMiServicio, c: CirugiaMs): boolean =>
  l.puedeProgramar && c.estadoChip === "programada" && c.fecha >= l.hoy;

/** ¿Es la única del turno (para «Turno completo»)? */
export const unicaDelTurno = (t: TurnoMs, programacionId: string): boolean =>
  t.espacios.every(
    (e) => !e.prestamo && !e.bloqueo && (!e.cirugia || e.cirugia.programacionId === programacionId),
  );
