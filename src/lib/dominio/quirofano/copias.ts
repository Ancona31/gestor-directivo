/**
 * Reglas puras de las copias fijas de la programación (1572; maqueta aprobada por Ángel, 27-dic): los
 * textos de cada copia, sus rutas y cómo se pasa de una a otra. Las horas se leen en la zona del
 * hospital que guardó la copia, nunca en una fija.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { horaEnZona } from "@/lib/dominio/historial-censos";
import { RUTA_ANTERIORES, RUTA_COLEGIADAS_ANTERIORES } from "@/lib/navegacion/bloques";
import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  diaSemana,
  fechaDe,
  mayuscula,
  MESES,
} from "./dia";

/** Cuándo se tomó (instantes) y con qué hora de pared se lee. */
export interface TomaDeCopia {
  tomadoEn: string;
  programadoPara: string;
  zonaHoraria: string;
}

/** La copia de un día de Mi servicio, sin su contenido. */
export interface CopiaDeDia extends TomaDeCopia {
  id: string;
  fecha: string;
  cirugias: number;
}

/** La copia de una colegiada, sin su contenido. */
export interface CopiaDeColegiada extends TomaDeCopia {
  id: string;
  cicloId: string;
  desde: string;
  hasta: string;
  cirugias: number;
}

const numero = (f: string) => Number(f.slice(8, 10));
const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1];
const anio = (f: string) => f.slice(0, 4);
const conDia = (f: string) => `${DIAS_SEMANA[diaSemana(f)]} ${numero(f)}`;
/** «lun 11». */
const corto = (f: string) => `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${numero(f)}`;

const cuando = (c: TomaDeCopia) => ({
  dia: paredEnZona(new Date(c.tomadoEn), c.zonaHoraria).slice(0, 10),
  hora: horaEnZona(c.tomadoEn, c.zonaHoraria),
});

/** «Guardada el lunes 11 a las 23:59». */
export function textoGuardada(c: TomaDeCopia): string {
  const { dia, hora } = cuando(c);
  return `Guardada el ${conDia(dia)} ${hora.startsWith("1:") ? "a la" : "a las"} ${hora}`;
}

/** «Guardada lun 11, 23:59» (listas y teléfono). */
export function textoGuardadaCorto(c: TomaDeCopia): string {
  const { dia, hora } = cuando(c);
  return `Guardada ${corto(dia)}, ${hora}`;
}

/** «sin cirugías», «1 cirugía», «4 cirugías». */
export const textoCirugias = (n: number): string =>
  n === 0 ? "sin cirugías" : n === 1 ? "1 cirugía" : `${n} cirugías`;

/** «Martes 12 de enero de 2027». */
export const tituloDelDia = (f: string): string =>
  `${mayuscula(conDia(f))} de ${mes(f)} de ${anio(f)}`;

/** «Lun 11», para pasar a la copia vecina. */
export const diaVecino = (f: string): string => mayuscula(corto(f));

/** «viernes 8 al jueves 14 de enero»; si cruza de mes, los dos; con otro año, también los años. */
function rango(desde: string, hasta: string, dia: (f: string) => string, conAnio: boolean): string {
  const otroAnio = anio(desde) !== anio(hasta);
  const deDonde =
    mes(desde) === mes(hasta) && !otroAnio
      ? ""
      : ` de ${mes(desde)}${otroAnio && conAnio ? ` de ${anio(desde)}` : ""}`;
  const inicio = `${dia(desde)}${deDonde}`;
  const fin = `${dia(hasta)} de ${mes(hasta)}${conAnio ? ` de ${anio(hasta)}` : ""}`;
  return desde === hasta ? fin : `${inicio} al ${fin}`;
}

type Dias = { desde: string; hasta: string };

/** «Viernes 8 al jueves 14 de enero», en la lista. */
export const rangoDeColegiada = (c: Dias): string =>
  mayuscula(rango(c.desde, c.hasta, conDia, false));

/** «Colegiada del viernes 8 al jueves 14 de enero de 2027». */
export const tituloDeColegiada = (c: Dias): string =>
  `Colegiada del ${rango(c.desde, c.hasta, conDia, true)}`;

/** «1 al 7 de enero», para pasar a la vecina. */
export const colegiadaVecina = (c: Dias): string =>
  rango(c.desde, c.hasta, (f) => String(numero(f)), false);

/** La anterior y la siguiente a `esta` entre las que hay, por su primer día. */
export function vecinasDe<C extends { id: string; desde: string }>(
  copias: readonly C[],
  id: string,
): { anterior: C | null; siguiente: C | null } {
  const orden = copias.toSorted((a, b) => a.desde.localeCompare(b.desde));
  const k = orden.findIndex((c) => c.id === id);
  if (k < 0) return { anterior: null, siguiente: null };
  return { anterior: orden[k - 1] ?? null, siguiente: orden[k + 1] ?? null };
}

// ── Rutas ─────────────────────────────────────────────────────────────────────

export { RUTA_ANTERIORES, RUTA_COLEGIADAS_ANTERIORES };
/** Las mismas colegiadas, para la gente de la colegiada (nombre y PIN) y el moderador sin jefatura. */
export const RUTA_COLEGIADAS_ANTERIORES_PIN = "/colegiada/tablero/anteriores";

export const rutaDelMesAnterior = (a: number, m: number): string =>
  `${RUTA_ANTERIORES}/${a}/${String(m).padStart(2, "0")}`;

export const rutaDelDiaAnterior = (f: string): string =>
  `${RUTA_ANTERIORES}/${f.replaceAll("-", "/")}`;

/** Año y mes de la ruta; null si no lo son. */
export function mesDeRuta(a: string, m: string): { anio: number; mes: number } | null {
  if (!/^\d{4}$/.test(a) || !/^\d{2}$/.test(m)) return null;
  const n = Number(m);
  return n >= 1 && n <= 12 ? { anio: Number(a), mes: n } : null;
}

/** El día de la ruta (AAAA-MM-DD); null si no es una fecha. */
export function diaDeRuta(a: string, m: string, d: string): string | null {
  const elegido = mesDeRuta(a, m);
  if (!elegido || !/^\d{2}$/.test(d)) return null;
  const f = `${a}-${m}-${d}`;
  // `fechaDe` pasa el 30 de febrero a marzo: solo vale la que se queda igual.
  return fechaDe(elegido.anio, elegido.mes, Number(d)) === f ? f : null;
}
