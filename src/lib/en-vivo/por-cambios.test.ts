import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLASES_DE, type PantallaQueMira } from "./por-cambios";

/**
 * La prueba 1554 de la base recorre las tablas que lee cada pantalla de Quirófano y comprueba que la
 * pantalla oiga lo que anotan. Sus clases están copiadas ahí: aquí, que sigan siendo las mismas.
 */
describe("las clases de Quirófano son las que comprueba la prueba 1554", () => {
  const sql = readFileSync("supabase/tests/1554_huella_de_quirofano.sql", "utf8");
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
