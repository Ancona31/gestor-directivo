/**
 * Festivos del contrato colectivo IMSS–SNTSS, cláusula 46 (quirofano-dia.md §6; referencia
 * `docs/referencias/imss-festivos-y-jornada-acumulada.md`). Espejo exacto en TS de
 * `app.festivos_de_fabrica(p_anio)` y `app.festivos_de_unidad` (0870): mismas reglas, mismas claves y
 * mismos nombres. La prueba cruzada de diez años (`festivos-cruzada.test.ts` y
 * `supabase/tests/festivos_cruzada.sh`) compara los dos contra `supabase/tests/lib/festivos-10-anios.txt`.
 *
 * De fábrica: 1 de enero; primer lunes de febrero; tercer lunes de marzo; jueves, viernes y sábado
 * santos (por la Pascua); 1 y 10 de mayo; 15 y 16 de septiembre; tercer lunes de noviembre;
 * 25 de diciembre; 1 de octubre cada seis años (transmisión del Poder Ejecutivo: 2030, 2036…).
 * La jornada electoral NO se calcula (cambia por estado): la base la siembra como `agregado` de
 * fábrica (la federal de 2027) y el jefe la quita o agrega la local.
 *
 * Un festivo NO bloquea programar: se marca y se pregunta.
 */

import { diaSemana, fechaDe, sumarDias } from "./dia";

/** Clave estable de cada festivo de fábrica (la misma que devuelve la base). */
export type ClaveFestivo =
  | "ano_nuevo"
  | "constitucion"
  | "juarez"
  | "jueves_santo"
  | "viernes_santo"
  | "sabado_santo"
  | "trabajo"
  | "madres"
  | "grito"
  | "independencia"
  | "transmision"
  | "revolucion"
  | "navidad";

/**
 * Los festivos de fábrica en el orden del año, con su nombre y, en los que cambian de fecha, la regla
 * en llano (para la pantalla de configuración: «primer lunes de febrero»).
 */
export const FESTIVOS_DE_FABRICA: readonly {
  clave: ClaveFestivo;
  nombre: string;
  regla: string | null;
}[] = [
  { clave: "ano_nuevo", nombre: "Año nuevo", regla: null },
  { clave: "constitucion", nombre: "Día de la Constitución", regla: "primer lunes de febrero" },
  { clave: "juarez", nombre: "Natalicio de Benito Juárez", regla: "tercer lunes de marzo" },
  { clave: "jueves_santo", nombre: "Jueves santo", regla: "cambia con la Semana Santa" },
  { clave: "viernes_santo", nombre: "Viernes santo", regla: "cambia con la Semana Santa" },
  { clave: "sabado_santo", nombre: "Sábado santo", regla: "cambia con la Semana Santa" },
  { clave: "trabajo", nombre: "Día del Trabajo", regla: null },
  { clave: "madres", nombre: "Día de las Madres", regla: null },
  { clave: "grito", nombre: "Víspera de la Independencia", regla: null },
  { clave: "independencia", nombre: "Día de la Independencia", regla: null },
  {
    clave: "transmision",
    nombre: "Transmisión del Poder Ejecutivo",
    regla: "1 de octubre, cada seis años",
  },
  { clave: "revolucion", nombre: "Día de la Revolución", regla: "tercer lunes de noviembre" },
  { clave: "navidad", nombre: "Navidad", regla: null },
];

const NOMBRE = Object.fromEntries(FESTIVOS_DE_FABRICA.map((f) => [f.clave, f.nombre])) as Record<
  ClaveFestivo,
  string
>;

/** La jornada electoral que la base siembra en cada unidad (`festivos.de_fabrica`). */
export const JORNADA_ELECTORAL_SEMBRADA = {
  fecha: "2027-06-06",
  nombre: "Jornada electoral federal",
} as const;

/** Largo máximo del nombre de un festivo agregado (como la base). */
export const NOMBRE_FESTIVO_MAX = 80;

export interface Festivo {
  /** «AAAA-MM-DD». */
  fecha: string;
  clave: ClaveFestivo;
  nombre: string;
}

/** Cambio vigente de la unidad sobre los de fábrica (tabla `festivos`: solo los cambios). */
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
  const fechas: [ClaveFestivo, string][] = [
    ["ano_nuevo", fechaDe(anio, 1, 1)],
    ["constitucion", nEsimoLunes(anio, 2, 1)],
    ["juarez", nEsimoLunes(anio, 3, 3)],
    ["jueves_santo", sumarDias(pascua, -3)],
    ["viernes_santo", sumarDias(pascua, -2)],
    ["sabado_santo", sumarDias(pascua, -1)],
    ["trabajo", fechaDe(anio, 5, 1)],
    ["madres", fechaDe(anio, 5, 10)],
    ["grito", fechaDe(anio, 9, 15)],
    ["independencia", fechaDe(anio, 9, 16)],
    ["revolucion", nEsimoLunes(anio, 11, 3)],
    ["navidad", fechaDe(anio, 12, 25)],
  ];
  if (hayTransmisionDePoder(anio)) fechas.push(["transmision", fechaDe(anio, 10, 1)]);
  return fechas
    .map(([clave, fecha]) => ({ fecha, clave, nombre: NOMBRE[clave] }))
    .sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0));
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

/** El festivo de fábrica de esa fecha, o null (solo esos se pueden «quitar»). */
export function festivoDeFabricaEn(fecha: string): Festivo | null {
  return festivosDeFabrica(Number(fecha.slice(0, 4))).find((f) => f.fecha === fecha) ?? null;
}
