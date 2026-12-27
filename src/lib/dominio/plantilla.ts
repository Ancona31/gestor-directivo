/**
 * Reglas puras de la plantilla del servicio (personal, días y rol de médico tratante). Sin red:
 * las usan las pantallas de la jefatura y sus pruebas. Los mismos límites que la base (0003,
 * 0016, 0030), para avisar antes de enviar.
 */

import { horaDe } from "@/lib/acceso/cuando";
import { sumarDias } from "./guardias";

export type TipoPersonal =
  | "jefe"
  | "medico_base"
  | "residente"
  // Acceso (0800): la colegiada y su moderador viven en el servicio anfitrión; Piso no los usa.
  | "colegiada_medico"
  | "colegiada_asistente"
  | "moderador"
  // Acceso (0818): el proveedor de material vive en el servicio que lo da de alta; Piso no lo usa.
  | "proveedor";
export type TurnoLaboral = "matutino" | "vespertino" | "nocturno" | "jornada_acumulada";
/** Grado de residencia: R1 a R8 (ortopedia llega a R4; otras especialidades, a R5–R8). */
export type Grado = "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7" | "R8";
export type ActividadSemanal = "quirofano" | "consulta";
export type TipoAusencia = "vacaciones" | "incapacidad" | "permiso" | "comision" | "curso" | "otro";

export const TIPOS_PERSONAL: Record<TipoPersonal, string> = {
  jefe: "Jefe de servicio",
  medico_base: "Médico de base",
  residente: "Residente",
  colegiada_medico: "Médico de la colegiada",
  colegiada_asistente: "Asistente de la colegiada",
  moderador: "Moderador de la colegiada",
  proveedor: "Proveedor",
};

export const TURNOS_LABORALES: Record<TurnoLaboral, string> = {
  matutino: "Matutino",
  vespertino: "Vespertino",
  nocturno: "Nocturno",
  jornada_acumulada: "Jornada acumulada",
};

export const GRADOS: Grado[] = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"];

export const TIPOS_AUSENCIA: Record<TipoAusencia, string> = {
  vacaciones: "Vacaciones",
  incapacidad: "Incapacidad",
  permiso: "Permiso",
  comision: "Comisión",
  curso: "Curso o congreso",
  otro: "Otra ausencia",
};

/**
 * Cómo se nombra una ausencia en pantalla. La base solo manda el motivo al jefe (y su suplente) y a
 * la propia persona (0270); para los demás llega nulo y se dice «Ausente», sin el porqué.
 */
export function textoAusencia(motivo: string | null | undefined): string {
  if (!motivo) return "Ausente";
  return TIPOS_AUSENCIA[motivo as TipoAusencia] ?? motivo;
}

export const ACTIVIDADES: Record<ActividadSemanal, string> = {
  quirofano: "Quirófano",
  consulta: "Consulta",
};

/** Días ISO: 1 = lunes … 7 = domingo. */
export const DIAS_SEMANA = [
  { dia: 1, nombre: "Lunes", corto: "Lun" },
  { dia: 2, nombre: "Martes", corto: "Mar" },
  { dia: 3, nombre: "Miércoles", corto: "Mié" },
  { dia: 4, nombre: "Jueves", corto: "Jue" },
  { dia: 5, nombre: "Viernes", corto: "Vie" },
  { dia: 6, nombre: "Sábado", corto: "Sáb" },
  { dia: 7, nombre: "Domingo", corto: "Dom" },
] as const;

/** Nombre: espacios simples; al menos 3 letras (personal_check de 0003). */
export function limpiarNombre(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

export function nombreValido(texto: string): boolean {
  return limpiarNombre(texto).length >= 3 && limpiarNombre(texto).length <= 120;
}

/** Matrícula: solo dígitos, de 5 a 12 (check de 0003). Quita espacios y guiones al capturar. */
export function normalizarMatricula(texto: string): string {
  return texto.replace(/[\s.-]/g, "");
}

export function matriculaValida(texto: string): boolean {
  return /^[0-9]{5,12}$/.test(normalizarMatricula(texto));
}

/** Iniciales para el avatar: sin "Dr."/"Dra." y a lo más dos letras. */
export function iniciales(nombre: string): string {
  const palabras = limpiarNombre(nombre)
    // El tratamiento no cuenta («Lic. Pablo Representante Demo» → «PD»; también Enf., Ing.…).
    .replace(/^(dr|dra|enf|lic|ing|mtro|mtra|psic|qfb|nut|sr|sra|srita)\.?\s+/i, "")
    .split(" ")
    .filter(Boolean);
  const letras = [palabras[0], palabras.length > 1 ? palabras[palabras.length - 1] : ""]
    .map((p) => (p ? p[0] : ""))
    .join("");
  return letras.toUpperCase() || "?";
}

/** Mueve a alguien del rol `delta` lugares (−1 sube, +1 baja). Fuera de rango no cambia nada. */
export function moverEnRol(orden: readonly string[], id: string, delta: number): string[] {
  const i = orden.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= orden.length) return [...orden];
  const nuevo = [...orden];
  [nuevo[i], nuevo[j]] = [nuevo[j], nuevo[i]];
  return nuevo;
}

/** Entra al final del rol (si ya estaba, no se repite). */
export function agregarAlRol(orden: readonly string[], id: string): string[] {
  return orden.includes(id) ? [...orden] : [...orden, id];
}

export function quitarDelRol(orden: readonly string[], id: string): string[] {
  return orden.filter((x) => x !== id);
}

/**
 * Mi orden con lo que otra persona hizo mientras lo veía (app.mezclar_orden, 1324): los que ella
 * agregó van al final y los que quitó no vuelven. Es lo que se propone cuando los dos movieron el
 * orden: nadie sale solo porque mi pantalla no lo traía.
 */
export function ordenConLoDeOtros(
  visto: readonly string[],
  ahora: readonly string[],
  mio: readonly string[],
): string[] {
  return [
    ...mio.filter((id) => ahora.includes(id) || !visto.includes(id)),
    ...ahora.filter((id) => !visto.includes(id) && !mio.includes(id)),
  ];
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "12 dic" o "12 dic 2027" si no es el año de referencia. Entrada AAAA-MM-DD. */
export function fechaCorta(iso: string, anioReferencia?: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  if (!a || !m || !d) return iso;
  return `${d} ${MESES[m - 1]}${anioReferencia !== undefined && a !== anioReferencia ? ` ${a}` : ""}`;
}

/** Cuándo vale un cambio de guardia que empieza ese día: «mañana a las 07:00», «el 3 ene a las 07:00». */
export function aLasSiete(dia: string, hoy: string): string {
  const cuando =
    dia <= hoy
      ? "hoy"
      : dia === sumarDias(hoy, 1)
        ? "mañana"
        : `el ${fechaCorta(dia, Number(hoy.slice(0, 4)))}`;
  return `${cuando} a las 07:00`;
}

/** «Entra a la A mañana a las 07:00» o, si hoy tiene otra, «Pasa a la A…». Null si no tiene una guardia por empezar. */
export function entraA(
  p: { guardia: unknown; proximaGuardia: { nombre: string; desde: string } | null },
  hoy: string,
): string | null {
  const g = p.proximaGuardia;
  return g ? `${p.guardia ? "Pasa" : "Entra"} a la ${g.nombre} ${aLasSiete(g.desde, hoy)}` : null;
}

/** «empieza el 5 ene»: aún no llega su primer día (antes no entra ni sale en la lista, 1434) y su guardia no lo dice ya. */
export function empiezaEl(
  p: { inicioRotacion: string | null; proximaGuardia: unknown },
  hoy: string,
): string | null {
  return p.inicioRotacion && p.inicioRotacion > hoy && !p.proximaGuardia
    ? `empieza el ${fechaCorta(p.inicioRotacion, Number(hoy.slice(0, 4)))}`
    : null;
}

/** ¿Ya terminó su rotación? Sale solo de su guardia y no se cuenta; se le puede reactivar (1434). */
export function terminoRotacion(p: { finRotacion: string | null }, hoy: string): boolean {
  return p.finRotacion !== null && p.finRotacion < hoy;
}

/** «Rotante del 1 al 30 dic», «Rotante hasta el 30 dic», «Rotante sin fecha» o «De planta». */
export function textoPeriodo(
  p: { rotante: boolean; inicioRotacion: string | null; finRotacion: string | null },
  anio: number,
): string {
  if (!p.rotante) return "De planta";
  if (!p.finRotacion) return "Rotante sin fecha";
  return p.inicioRotacion
    ? `Rotante ${periodo(p.inicioRotacion, p.finRotacion, anio)}`
    : `Rotante hasta el ${fechaCorta(p.finRotacion, anio)}`;
}

/** Cuándo se cierra el acceso de un rotante (app.cierre_de_rotacion, 1434). */
export interface CierreDeRotacion {
  /** Instante en que deja de entrar. */
  en: string;
  /** Su último día está de guardia: entra hasta la hora de corte del siguiente, para entregarla. */
  deGuardia: boolean;
}

/** «al terminar el 4 ene» o, si su último día está de guardia, «el 5 ene a las 09:00». */
export function cuandoCierra(
  p: { finRotacion: string; cierre: CierreDeRotacion | null },
  anio: number,
  zona: string,
): string {
  return p.cierre?.deGuardia
    ? `el ${fechaCorta(sumarDias(p.finRotacion, 1), anio)} a las ${horaDe(p.cierre.en, zona)}`
    : `al terminar el ${fechaCorta(p.finRotacion, anio)}`;
}

/** "del 1 al 15 dic", "del 28 dic al 3 ene 2027", "solo el 5 dic". */
export function periodo(desde: string, hasta: string, anioReferencia?: number): string {
  if (desde === hasta) return `solo el ${fechaCorta(desde, anioReferencia)}`;
  const [ad, md] = desde.split("-").map(Number);
  const [ah, mh] = hasta.split("-").map(Number);
  const inicio =
    ad === ah && md === mh ? String(Number(desde.slice(8, 10))) : fechaCorta(desde, anioReferencia);
  return `del ${inicio} al ${fechaCorta(hasta, anioReferencia)}`;
}

/** Días de la semana de una persona en una línea: "Mar y Jue". */
export function listaDias(dias: readonly number[]): string {
  const nombres = [...new Set(dias)]
    .sort((a, b) => a - b)
    .map((d) => DIAS_SEMANA.find((x) => x.dia === d)?.corto)
    .filter((x): x is (typeof DIAS_SEMANA)[number]["corto"] => Boolean(x));
  if (nombres.length === 0) return "Sin días";
  if (nombres.length === 1) return nombres[0];
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}
