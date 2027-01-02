import { expect, it } from "vitest";
import type { RenglonesDelCenso } from "@/lib/datos/censo/renglones";
import { SIN_SUELTOS } from "@/lib/datos/censo/renglones";
import { sumar, traeA } from "./por-paciente";

const cursor = (n: number) => `${"a".repeat(16)}.${n}:${n}:`;
const de = (que: string, ...estancias: string[]) =>
  ({
    servicio: { generadoEn: que },
    contado: {},
    orden: [que],
    prioritarios: { generadoEn: "", activos: [], avisos: [] },
    pacientes: estancias.map((e) => ({ estancia_id: e, nota: que })),
  }) as unknown as RenglonesDelCenso;
const NADA = { sueltos: SIN_SUELTOS, resto: null as string | null };

it("con red lenta, la respuesta vieja que llega después no tapa la nueva; lo que solo ella trae, sí entra", () => {
  const nueva = sumar(NADA, { renglones: de("nueva", "a"), resto: "nueva" }, cursor(12));
  const junta = sumar(nueva, { renglones: de("vieja", "a", "b"), resto: "vieja" }, cursor(11));
  expect(junta.resto).toBe("nueva");
  expect(junta.sueltos.ultimo).toBe(nueva.sueltos.ultimo);
  const nota = (e: string) =>
    (junta.sueltos.renglones.get(e)!.p as unknown as { nota: string }).nota;
  expect([nota("a"), nota("b")]).toEqual(["nueva", "vieja"]);
  // En orden, entra completa.
  const otra = sumar(junta, { renglones: de("otra", "a"), resto: "otra" }, cursor(13));
  expect([otra.resto, otra.sueltos.ultimo!.orden]).toEqual(["otra", ["otra"]]);
});

it("también si la vieja es de otro paciente: su renglón entra y lo demás de la pantalla no regresa", () => {
  const nueva = sumar(NADA, { renglones: de("nueva", "a"), resto: "nueva" }, cursor(12));
  const junta = sumar(nueva, { renglones: de("vieja", "b"), resto: "vieja" }, cursor(11));
  expect([junta.resto, junta.sueltos.ultimo!.orden]).toEqual(["nueva", ["nueva"]]);
  const conRenglon = [...junta.sueltos.renglones].flatMap(([e, r]) => (r.p ? [e] : []));
  expect(conRenglon).toEqual(["a", "b"]);
});

it("de quien ya no está no hay renglón, y no hace falta; de quien sí está, sí", () => {
  const r = { ...de("hoy", "a"), orden: ["a", "b"] };
  expect(traeA(r, ["a"])).toBe(true);
  expect(traeA(r, ["a", "salio"])).toBe(true);
  expect(traeA(r, ["a", "b"])).toBe(false);
  expect(traeA(r, [])).toBe(true);
});

it("quien salió queda anotado: un renglón suyo de antes que llegue tarde no lo regresa", () => {
  const salio = sumar(NADA, { renglones: de("nueva"), resto: "nueva" }, cursor(12), ["a"]);
  expect(salio.sueltos.renglones.get("a")).toEqual({ p: null, cursor: cursor(12) });
  const tarde = sumar(salio, { renglones: de("vieja", "a"), resto: "vieja" }, cursor(11), ["a"]);
  expect(tarde.sueltos.renglones.get("a")!.p).toBeNull();
});
