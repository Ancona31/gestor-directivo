import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLASES } from "./cursor";
import { CLASES_DE, type PantallaQueMira } from "./por-cambios";

/**
 * La prueba 1557 de la base recorre las tablas que lee cada pantalla de Quirófano y comprueba que la
 * pantalla oiga lo que anotan. Sus clases están copiadas ahí: aquí, que sigan siendo las mismas.
 */
describe("las clases de Quirófano son las que comprueba la prueba 1557", () => {
  const sql = readFileSync("supabase/tests/1557_huella_de_quirofano.sql", "utf8");
  const enLaBase = (pantalla: string) =>
    sql
      .match(new RegExp(`^  \\('${pantalla.replace("+", "\\+")}', '\\{([a-z_,]+)\\}'`, "m"))?.[1]
      .split(",")
      .sort();
  it.each<[string, PantallaQueMira[]]>([
    ["miServicio+cirujanos", ["miServicio", "cirujanos"]],
    ["mesa", ["mesa"]],
    ["oficial", ["oficial"]],
    ["configuracionQuirofano", ["configuracionQuirofano"]],
    ["ciclo", ["ciclo"]],
  ])("%s", (nombre, pantallas) => {
    expect(enLaBase(nombre)).toEqual(pantallas.flatMap((p) => [...CLASES_DE[p]]).sort());
  });
  it("la franja de Mi servicio oye lo suyo y lo que relee la pantalla entera", () => {
    const todas = [...CLASES_DE.miServicio, ...CLASES_DE.franjaOficial];
    for (const c of CLASES_DE.franjaOficial) expect(enLaBase("franja de Mi servicio")).toContain(c);
    expect(todas).toEqual(expect.arrayContaining(enLaBase("franja de Mi servicio")!));
  });
});

it("la base y la app conocen las mismas clases", () => {
  // La última migración que toca la lista la escribe completa; una clase que falte rechazaría guardados.
  const de = (f: string) => readFileSync(`supabase/migrations/${f}`, "utf8");
  const ultima = readdirSync("supabase/migrations")
    .sort()
    .findLast((f) => /add constraint registro_cambios_clase_check/.test(de(f)))!;
  const lista = de(ultima).match(/registro_cambios_clase_check\s+check \(clase in \(([^)]+)\)/)![1];
  expect([...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...CLASES].sort());
});

/**
 * La prueba 1559 de la base lee todo Quirófano antes y después de los pendientes que se anotan como «tarea». Las
 * lecturas que van directo a las tablas están copiadas ahí: una nueva se agrega en las dos.
 */
it("Quirófano lee directo de los pendientes solo la pregunta de alergias, que sí lo despierta", () => {
  const raiz = "src/lib/datos/quirofano";
  const directas = readdirSync(raiz, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .filter((f) => /\bpendientes!|from\("pendientes"\)/.test(readFileSync(`${raiz}/${f}`, "utf8")));
  // El cierre busca la radiografía que acaba de dejar: es la respuesta de un guardado, no una lectura de pantalla.
  expect(directas.sort()).toEqual(["alergias.ts", "cierre-operaciones.ts"]);
  const [ultima] = readdirSync("supabase/migrations")
    .filter((f) =>
      readFileSync(`supabase/migrations/${f}`, "utf8").includes(
        "function app.clase_del_pendiente(",
      ),
    )
    .sort()
    .reverse();
  const sql = readFileSync(`supabase/migrations/${ultima}`, "utf8");
  const tareas = sql.match(/p_tipo in \(([^)]+)\)/)?.[1] ?? "";
  expect(tareas).toContain("'curacion'");
  expect(tareas).not.toContain("preguntar_alergias");
});
