/**
 * Prueba cruzada SQL ↔ TS de festivos y días hábiles, diez años (2026–2035).
 *
 * El archivo `supabase/tests/lib/festivos-10-anios.txt` es el acuerdo entre los dos lados: esta
 * prueba exige que el espejo en TS lo reproduzca renglón por renglón, y
 * `supabase/tests/festivos_cruzada.sh` exige lo mismo a la base (`app.festivos_de_fabrica`,
 * `app.festivos_de_unidad`, `app.dias_habiles_entre_unidad`). Si los dos pasan, dan lo mismo.
 *
 * Renglones: `C` cambios de la unidad de prueba (los anulados no cuentan); `F` festivos de fábrica;
 * `D` días hábiles sin cambios; `U` festivos vigentes con los cambios; `H` días hábiles con ellos.
 * Para regenerarlo tras cambiar una regla a propósito (y en el mismo cambio, la base):
 * `ACTUALIZAR_FESTIVOS=1 npx vitest run festivos-cruzada`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fechaDe, sumarDias } from "./dia";
import { diasHabilesEntre } from "./dias-habiles";
import {
  festivoDeFabricaEn,
  festivosDeFabrica,
  festivosEntre,
  type CambioFestivo,
} from "./festivos";

const ARCHIVO = join(process.cwd(), "supabase/tests/lib/festivos-10-anios.txt");
const DESDE = 2026;
const HASTA = 2035;

/** Cambios de la unidad de prueba (fecha, cambio, nombre, vigente). */
const CAMBIOS: [string, CambioFestivo["cambio"], string, boolean][] = [
  ["2026-09-15", "quitado", "Víspera de la Independencia", false],
  ["2026-12-25", "agregado", "Navidad del hospital", true],
  ["2027-05-10", "quitado", "Día de las Madres", true],
  ["2027-06-06", "agregado", "Jornada electoral federal", true],
  ["2028-01-06", "agregado", "Fumigación de quirófanos", true],
  ["2030-10-01", "quitado", "Transmisión del Poder Ejecutivo", true],
  ["2031-11-17", "quitado", "Día de la Revolución", true],
  ["2033-07-04", "agregado", "Día sin quirófano", false],
  ["2035-12-24", "agregado", "Nochebuena", true],
];

/** Ventanas: cada mes completo y una espera de 45 días desde el 10 de cada mes. */
function ventanas(): [string, string][] {
  const l: [string, string][] = [];
  for (let a = DESDE; a <= HASTA; a++)
    for (let m = 1; m <= 12; m++) {
      const primero = fechaDe(a, m, 1);
      const siguiente = m === 12 ? fechaDe(a + 1, 1, 1) : fechaDe(a, m + 1, 1);
      l.push([sumarDias(primero, -1), sumarDias(siguiente, -1)]);
      const diez = fechaDe(a, m, 10);
      if (sumarDias(diez, 45) <= `${HASTA}-12-31`) l.push([diez, sumarDias(diez, 45)]);
    }
  return l;
}

function generar(): string {
  const r: string[] = [
    "# Prueba cruzada SQL ↔ TS de festivos y días hábiles (2026–2035). Lo leen",
    "# src/lib/dominio/quirofano/festivos-cruzada.test.ts y supabase/tests/festivos_cruzada.sh.",
    "# C|fecha|cambio|nombre|vigente o anulado · F|fecha|clave|nombre (fábrica)",
    "# D|desde|hasta|días hábiles sin cambios · U|fecha|nombre (con cambios) · H|desde|hasta|días hábiles con cambios",
  ];
  for (const [fecha, cambio, nombre, vigente] of CAMBIOS)
    r.push(`C|${fecha}|${cambio}|${nombre}|${vigente ? "vigente" : "anulado"}`);
  for (let a = DESDE; a <= HASTA; a++)
    for (const f of festivosDeFabrica(a)) r.push(`F|${f.fecha}|${f.clave}|${f.nombre}`);
  const fabrica = festivosEntre(`${DESDE - 1}-01-01`, `${HASTA + 1}-12-31`);
  for (const [d, h] of ventanas()) r.push(`D|${d}|${h}|${diasHabilesEntre(d, h, fabrica)}`);
  const vigentes = CAMBIOS.filter((c) => c[3]).map(([fecha, cambio, nombre]) => ({
    fecha,
    cambio,
    nombre,
  }));
  for (const [fecha, nombre] of festivosEntre(`${DESDE}-01-01`, `${HASTA}-12-31`, vigentes))
    r.push(`U|${fecha}|${nombre}`);
  const unidad = festivosEntre(`${DESDE - 1}-01-01`, `${HASTA + 1}-12-31`, vigentes);
  for (const [d, h] of ventanas()) r.push(`H|${d}|${h}|${diasHabilesEntre(d, h, unidad)}`);
  return r.join("\n") + "\n";
}

describe("prueba cruzada de diez años", () => {
  it("los «quitado» de la unidad de prueba son festivos de fábrica", () => {
    for (const [fecha, cambio, nombre] of CAMBIOS)
      if (cambio === "quitado") expect(festivoDeFabricaEn(fecha)?.nombre).toBe(nombre);
  });

  it("el espejo en TS reproduce el archivo que también comprueba la base", () => {
    const generado = generar();
    if (process.env.ACTUALIZAR_FESTIVOS === "1") writeFileSync(ARCHIVO, generado);
    expect(generado).toBe(readFileSync(ARCHIVO, "utf8"));
  });
});
