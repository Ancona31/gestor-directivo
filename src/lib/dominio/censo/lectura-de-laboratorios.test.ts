import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bateriaEnBlanco,
  entradaDeBateria,
  pasarASusRenglones,
  preguntaDelOtro,
  problemaBateria,
  type BorradorBateria,
} from "./bateria";
import { leerPieza, piezasDelPedido } from "./estudios-pendiente";
import { esCapilar, estudiosEnValor, leerTexto, numerosEnValor } from "./lectura-de-laboratorios";

// Las tablas viven en la prueba de la base: los dos lados leen igual, forma por forma.
const PRUEBAS = join(process.cwd(), "supabase/tests");
const sql = readFileSync(
  join(
    PRUEBAS,
    readdirSync(PRUEBAS).find((f) => f.endsWith("_resultado_del_valorador.sql"))!,
  ),
  "utf8",
);
function tabla(desde: string, hasta: string): string[][] {
  const t = sql.slice(sql.indexOf(desde), sql.indexOf(hasta));
  return [...t.matchAll(/^ {4}\((.*)\),?$/gm)].map((m) =>
    [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]),
  );
}
const formas = tabla("-- texto · estudios con renglón", "-- fin de la tabla de formas");
const resultados = tabla("-- fin de la tabla de formas", "-- fin de la tabla de resultados");
const lista = (t: string) => (t ? t.split(",") : []);

describe("lo pedido, igual que en la base", () => {
  it("lee las dos tablas", () => {
    expect(formas.length).toBeGreaterThan(80);
    expect(resultados.length).toBeGreaterThan(15);
  });

  it.each(formas)("«%s»", (texto, estudios, demas, pregunta) => {
    const leidas = piezasDelPedido(texto).map((t) => ({ t, l: leerTexto(t) }));
    expect(new Set(leidas.flatMap((x) => x.l.seguros))).toEqual(new Set(lista(estudios)));
    const raros = leidas.flatMap((x) => (x.l.vacio ? [x.t] : x.l.raros));
    expect(raros.join(",")).toBe(demas);
    const dudas = raros.map(leerPieza).filter((x) => x.clase === "duda");
    expect(dudas.length > 0).toBe(pregunta !== "");
    if (pregunta && pregunta !== "?")
      expect(dudas.flatMap((d) => (d.clase === "duda" ? d.claves : []))).toEqual(lista(pregunta));
  });

  it.each(resultados)("resultado «%s»", (texto, estudios) => {
    expect(estudiosEnValor(texto)).toEqual(lista(estudios));
  });
});

describe("la red: un número con el nombre de un estudio va a su renglón", () => {
  const con = (o: Partial<BorradorBateria["otros"][number]>): BorradorBateria => ({
    ...bateriaEnBlanco(),
    fecha: "2026-12-20",
    atajo: "otra",
    otros: [{ id: "x", nombre: "Paraclínicos", valor: "", unidad: "", de: "Paraclínicos", ...o }],
  });

  it("lee el número solo si no hay duda", () => {
    expect(numerosEnValor("Hb 8.5 g/dL")).toEqual({ hb: "8.5" });
    expect(numerosEnValor("Hb 8,5, glucosa: 260 mg/dL")).toEqual({ hb: "8,5", glucosa: "260" });
    expect(numerosEnValor("260 mg/dL de glucosa")).toEqual({ glucosa: "260" });
    expect(numerosEnValor("260 glucosa 8.5 hb")).toEqual({ glucosa: "260", hb: "8.5" });
    expect(numerosEnValor("glucosa 14 mmol/L")).toEqual({});
    expect(numerosEnValor("glucosa > 400")).toEqual({});
    expect(numerosEnValor("Hb 8.5 y sodio 130")).toEqual({});
  });

  it("lo pasa a su renglón y dice a qué contesta", () => {
    const r = pasarASusRenglones(con({ valor: "Hb 8.5" }))!;
    expect(r.borrador.valores).toEqual({ hb: "8.5" });
    expect(r.borrador.asignados).toEqual({ hb: "Paraclínicos" });
    expect(r.borrador.otros).toEqual([]);
    expect(pasarASusRenglones(con({ valor: "plaquetas 90000" }))!.borrador.valores.plaquetas).toBe(
      "90",
    );
  });

  it("si no se lee sin duda, enseña el renglón y no guarda", () => {
    const b = con({ valor: "glucosa > 400" });
    expect(pasarASusRenglones(b)!.borrador.asignados).toEqual({ glucosa: "Paraclínicos" });
    expect(pasarASusRenglones(b)!.borrador.otros).toHaveLength(1);
    expect(
      problemaBateria(b, new Date("2026-12-19T12:00:00Z"), new Date("2026-12-26T12:00:00Z")),
    ).toMatch(/lleva Glucosa: escríbelo en su renglón/);
    expect(pasarASusRenglones(con({ valor: "Negativo" }))).toBeNull();
  });

  it("un nombre parecido con un número se pregunta, hasta que la persona dice que es otro", () => {
    const b = con({ nombre: "Azúcar en sangre", valor: "260", unidad: "mg/dL" });
    expect(preguntaDelOtro(b.otros[0])).toEqual(["glucosa"]);
    const ingreso = new Date("2026-12-19T12:00:00Z");
    const ahora = new Date("2026-12-26T12:00:00Z");
    expect(problemaBateria(b, ingreso, ahora)).toBe("Elige qué resultado es «Azúcar en sangre»");
    const dicho = con({ ...b.otros[0], confirmado: "Azúcar en sangre" });
    expect(problemaBateria(dicho, ingreso, ahora)).toBeNull();
    expect(entradaDeBateria(dicho, { ahora }).otros[0].confirmado).toBe(true);
  });
});

describe("glucosa capilar: solo avisa", () => {
  it("no es la de laboratorio y trae su unidad", () => {
    for (const t of ["Glucosa capilar", "glucemia capilar", "Dxtx", "Dextrostix", "capilar"])
      expect(esCapilar(t), t).toBe(true);
    for (const t of ["Glucosa", "Gasometría capilar", "Llenado capilar"])
      expect(esCapilar(t), t).toBe(false);
    expect(leerPieza("Glucosa capilar")).toEqual({
      pieza: "Glucosa capilar",
      clase: "renglones",
      renglones: [{ nombre: "Glucosa capilar", unidad: "mg/dL" }],
      todos: false,
    });
  });
});
