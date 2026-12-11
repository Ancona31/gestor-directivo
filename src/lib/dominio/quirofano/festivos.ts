/**
 * Festivos del contrato colectivo IMSS–SNTSS (quirofano-dia.md §6; referencia
 * `docs/referencias/imss-festivos-y-jornada-acumulada.md`). Espejo en TS de
 * `app.festivos_de_fabrica(p_anio)` (plan técnico §1.3): las mismas reglas y las mismas pruebas.
 *
 * De fábrica: 1 de enero; primer lunes de febrero; tercer lunes de marzo; jueves, viernes y sábado
 * santos (por la Pascua); 1 y 10 de mayo; 15 y 16 de septiembre; tercer lunes de noviembre;
 * 25 de diciembre; 1 de octubre cada seis años (transmisión del Poder Ejecutivo: 2030, 2036…).
 * La jornada electoral NO se calcula (cambia por estado): la unidad la agrega a mano.
 */

import { diaSemana, fechaDe, sumarDias } from "./dia";

export interface Festivo {
  /** «AAAA-MM-DD». */
  fecha: string;
  nombre: string;
}

/** Cambio de la unidad sobre los de fábrica (tabla `festivos`: solo los cambios). */
export interface CambioFestivo {
  fecha: string;
  nombre: string;
  cambio: "agregado" | "quitado";
}

/** Domingo de Pascua (algoritmo anónimo gregoriano, Meeus/Jones/Butcher). */
export function domingoDePascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return fechaDe(anio, mes, dia);
}

/** El n-ésimo lunes (1 = primero) de un mes. */
export function nEsimoLunes(anio: number, mes: number, n: number): string {
  const primero = fechaDe(anio, mes, 1);
  const desfase = (8 - diaSemana(primero)) % 7; // días hasta el primer lunes
  return sumarDias(primero, desfase + (n - 1) * 7);
}

/** ¿Hay transmisión del Poder Ejecutivo el 1 de octubre de ese año? (cada seis años desde 2024). */
export function hayTransmisionDePoder(anio: number): boolean {
  return anio >= 2030 && (anio - 2024) % 6 === 0;
}

/** Los festivos de fábrica de un año, en orden de fecha. */
export function festivosDeFabrica(anio: number): Festivo[] {
  const pascua = domingoDePascua(anio);
  const l: Festivo[] = [
    { fecha: fechaDe(anio, 1, 1), nombre: "Año nuevo" },
    { fecha: nEsimoLunes(anio, 2, 1), nombre: "Día de la Constitución" },
    { fecha: nEsimoLunes(anio, 3, 3), nombre: "Natalicio de Benito Juárez" },
    { fecha: sumarDias(pascua, -3), nombre: "Jueves santo" },
    { fecha: sumarDias(pascua, -2), nombre: "Viernes santo" },
    { fecha: sumarDias(pascua, -1), nombre: "Sábado santo" },
    { fecha: fechaDe(anio, 5, 1), nombre: "Día del trabajo" },
    { fecha: fechaDe(anio, 5, 10), nombre: "Día de las madres" },
    { fecha: fechaDe(anio, 9, 15), nombre: "Noche del grito" },
    { fecha: fechaDe(anio, 9, 16), nombre: "Día de la independencia" },
    { fecha: nEsimoLunes(anio, 11, 3), nombre: "Revolución mexicana" },
    { fecha: fechaDe(anio, 12, 25), nombre: "Navidad" },
  ];
  if (hayTransmisionDePoder(anio))
    l.push({ fecha: fechaDe(anio, 10, 1), nombre: "Transmisión del Poder Ejecutivo" });
  return l.sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0));
}

/**
 * Festivos vigentes entre dos fechas (inclusivas): los de fábrica, menos los quitados, más los
 * agregados por la unidad (un agregado sobre uno de fábrica le cambia el nombre).
 */
export function festivosEntre(
  desde: string,
  hasta: string,
  cambios: readonly CambioFestivo[] = [],
): Map<string, string> {
  const out = new Map<string, string>();
  const a0 = Number(desde.slice(0, 4));
  const a1 = Number(hasta.slice(0, 4));
  for (let a = a0; a <= a1; a++)
    for (const f of festivosDeFabrica(a))
      if (f.fecha >= desde && f.fecha <= hasta) out.set(f.fecha, f.nombre);
  for (const c of cambios) {
    if (c.fecha < desde || c.fecha > hasta) continue;
    if (c.cambio === "quitado") out.delete(c.fecha);
    else out.set(c.fecha, c.nombre);
  }
  return new Map([...out].sort(([x], [y]) => (x < y ? -1 : 1)));
}
