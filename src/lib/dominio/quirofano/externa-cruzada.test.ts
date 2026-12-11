/**
 * Prueba cruzada SQL ↔ TS de las reglas de la consulta externa (0890): vigencia de cada punto del
 * protocolo (fecha + meses, vencida desde ese día, «por vencer» a 30 días o menos), días de
 * incapacidad y «prolongada» (MÁS del umbral, el día de inicio cuenta 0) y el semáforo de espera.
 *
 * `supabase/tests/lib/externa-casos.txt` es el acuerdo: esta prueba exige que el espejo en TS
 * (`vigencias.ts`, `incapacidad.ts`, `dias-habiles.ts`) lo reproduzca, y
 * `supabase/tests/externa_cruzada.sh` exige lo mismo a la base (`app.vence_protocolo`,
 * `app.estado_vigencia`, `app.dias_de_incapacidad`, `app.semaforo_espera`), que es lo que usan
 * `app.fn_solicitar_externa` y `app.cola_externa`. Si los dos pasan, dan lo mismo.
 *
 * Renglones: `V|fecha|meses|hoy|vence|días|estado` · `I|inicio|hoy|umbral|días|prolongada` ·
 * `S|días|umbral|color`. Para regenerarlo tras cambiar una regla a propósito (y en el mismo cambio
 * la base): `ACTUALIZAR_EXTERNA=1 npx vitest run externa-cruzada`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fechaDe, sumarDias } from "./dia";
import { semaforoEspera } from "./dias-habiles";
import { diasDeIncapacidad, esProlongada } from "./incapacidad";
import { vigenciaPunto } from "./vigencias";

const ARCHIVO = join(process.cwd(), "supabase/tests/lib/externa-casos.txt");

/** Fechas de estudio: fines de mes (31, 30, 29 de febrero) y días sueltos de 2026 a 2028. */
function fechas(): string[] {
  const l: string[] = [];
  for (let a = 2026; a <= 2028; a++)
    for (let m = 1; m <= 12; m++) {
      for (const d of [1, 15, 28, 29, 30, 31]) {
        const f = fechaDe(a, m, d);
        if (Number(f.slice(5, 7)) === m) l.push(f);
      }
    }
  return l;
}

function generar(): string {
  const r: string[] = [
    "# Prueba cruzada SQL ↔ TS de la consulta externa (0890). Lo leen",
    "# src/lib/dominio/quirofano/externa-cruzada.test.ts y supabase/tests/externa_cruzada.sh.",
    "# V|fecha|meses|hoy|vence|días|estado · I|inicio|hoy|umbral|días|prolongada · S|días|umbral|color",
  ];
  for (const f of fechas())
    for (const meses of [1, 2, 3, 6, 12]) {
      const vence = vigenciaPunto("laboratorios", f, f, {
        laboratorios: meses,
        vpo: 6,
        vpa: 3,
      }).vence;
      for (const k of [-31, -30, -29, -1, 0, 1]) {
        const hoy = sumarDias(vence, k);
        const v = vigenciaPunto("laboratorios", f, hoy, { laboratorios: meses, vpo: 6, vpa: 3 });
        r.push(`V|${f}|${meses}|${hoy}|${v.vence}|${v.dias}|${v.estado}`);
      }
    }
  for (const inicio of ["2026-01-31", "2026-08-02", "2027-02-28", "2028-02-29"])
    for (const umbral of [90, 100, 120])
      for (const k of [-1, 0, 1, umbral - 1, umbral, umbral + 1, umbral + 30]) {
        const hoy = sumarDias(inicio, k);
        const inc = { tipo: "RT" as const, inicio };
        r.push(
          `I|${inicio}|${hoy}|${umbral}|${diasDeIncapacidad(inc, hoy)}|${esProlongada(inc, hoy, umbral)}`,
        );
      }
  for (const umbral of [5, 7, 10, 19, 20, 21, 33, 60])
    for (let d = 0; d <= umbral + 3; d++) r.push(`S|${d}|${umbral}|${semaforoEspera(d, umbral)}`);
  return r.join("\n") + "\n";
}

describe("prueba cruzada de la consulta externa", () => {
  it("el espejo en TS reproduce el archivo que también comprueba la base", () => {
    const generado = generar();
    if (process.env.ACTUALIZAR_EXTERNA === "1") writeFileSync(ARCHIVO, generado);
    expect(generado).toBe(readFileSync(ARCHIVO, "utf8"));
  });

  it("el acuerdo trae los bordes que importan", () => {
    const t = readFileSync(ARCHIVO, "utf8");
    // Fin de mes: 31 de agosto + 6 meses = 28 de febrero; 30 de noviembre de 2027 + 3 = 29 de febrero.
    expect(t).toContain("V|2026-08-31|6|2027-02-28|2027-02-28|0|vencida");
    expect(t).toContain("V|2027-11-30|3|2028-02-29|2028-02-29|0|vencida");
    // 100 días no es prolongada; 101 sí.
    expect(t).toContain("I|2026-08-02|2026-11-10|100|100|false");
    expect(t).toContain("I|2026-08-02|2026-11-11|100|101|true");
    expect(t).toContain("S|18|20|rojo");
    expect(t).toContain("S|11|20|verde");
  });
});
