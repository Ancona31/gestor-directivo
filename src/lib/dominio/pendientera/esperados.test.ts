import { describe, expect, it } from "vitest";
import {
  CERRADO,
  CUENTA_NUEVA,
  juzgar,
  parteDelJefe,
  type Acto,
  type Esperado,
  type Partes,
} from "./esperados";

const jefe = (quien: string | null, x: { noSePudo?: string; para?: string; nota?: string } = {}) =>
  parteDelJefe({
    loTengo: quien === "yo",
    loTiene: quien ? { id: quien } : null,
    noSePudo: x.noSePudo ? { en: x.noSePudo } : null,
    para: x.para ? { id: x.para } : null,
    marcadaEn: "09:00",
    nota: x.nota ?? null,
  });
const con = (...actos: Acto[]): Esperado[] => actos.map((a, n) => ({ ...a, n }));
/** Las lecturas que van llegando: de cada una, si fue ajena (`!`), propia (`mío`) o las dos. */
function leer(esperados: Esperado[], ...lecturas: Partes[]): string[] {
  let cuenta = CUENTA_NUEVA;
  return lecturas.slice(1).map((ahora, i) => {
    const r = juzgar(lecturas[i], ahora, esperados, cuenta);
    cuenta = r.cuenta;
    return `${r.propio ? "mío" : ""}${r.ajeno ? "!" : ""}`;
  });
}
const base: Partes = { "p:1": "301 Uno", "p:2": "302 Dos" };
const EMPEZAR: Acto = { acto: "empezar", ids: ["1"], llevaba: ["2"] };
const TARDE: Acto = { acto: "mas_tarde", ids: ["1"] };

describe("cada acto propio justifica un cambio", () => {
  it("«Empezar» aquí es propio; que el jefe lo marque después, no", () => {
    const mia = { ...base, "t:1": "yo" };
    expect(leer(con(EMPEZAR), base, mia, { ...mia, "j:1": jefe(null) })).toEqual(["mío", "!"]);
    expect(leer(con(EMPEZAR), base, { ...mia, "j:1": jefe(null) })).toEqual(["mío!"]);
  });
  it("«Empezar» aquí y «Más tarde» en el otro aparato: ajeno, aunque sea el mismo pendiente y la misma persona", () => {
    const mia = { ...base, "t:1": "yo" };
    const tarde = { ...base, "a:1": "yo 11:00" };
    expect(leer(con(EMPEZAR), base, mia, tarde)).toEqual(["mío", "!"]);
    expect(leer(con(EMPEZAR), base, tarde)).toEqual(["!"]);
  });
  it("se gasta: soltarlo y volverlo a tomar en el otro aparato ya no es de aquí", () => {
    const mia = { ...base, "t:1": "yo" };
    expect(leer(con(EMPEZAR), base, mia, base, mia)).toEqual(["mío", "!", "!"]);
  });
  it("«Empezar» suelta lo que llevaba; no lo de otros, ni toma lo que no se tocó", () => {
    const llevo = { ...base, "t:2": "yo" };
    expect(leer(con(EMPEZAR), llevo, { ...base, "t:1": "yo" })).toEqual(["mío"]);
    const de3 = { ...base, "t:3": "yo" };
    expect(leer(con(EMPEZAR), de3, { ...base, "t:1": "yo" })).toEqual(["mío!"]);
    expect(leer(con(EMPEZAR), base, { ...base, "t:1": "otro" })).toEqual(["!"]);
    expect(leer(con(EMPEZAR), base, { ...base, "t:2": "yo" })).toEqual(["!"]);
  });
  it("«Más tarde» aquí es una vez; la de otra persona o la segunda, no", () => {
    const uno = { ...base, "a:1": "yo 11:00" };
    const dos = { ...base, "a:1": "yo 12:00,yo 11:00" };
    expect(leer(con(TARDE), { ...base, "t:1": "yo" }, uno, dos)).toEqual(["mío", "!"]);
    expect(leer(con(TARDE), base, { ...base, "a:1": "otro 11:00" })).toEqual(["!"]);
    expect(leer(con(TARDE, TARDE), base, uno, dos)).toEqual(["mío", "!"]);
    expect(leer(con(TARDE), base, dos)).toEqual(["!"]);
  });
  it("«Hecho»: se va con lo suyo o queda cerrado; lo que cambie después o a la vez es ajeno", () => {
    const hecho = con({ acto: "hecho", id: "1" });
    const abierto = { ...base, "t:1": "yo", "a:1": "yo 10:00", "j:1": jefe("yo") };
    const sin = { "p:2": "302 Dos" };
    const cerrado = { ...base, "p:1": `${CERRADO}301 Uno` };
    expect(leer(hecho, abierto, sin)).toEqual(["mío"]);
    expect(leer(hecho, base, cerrado, { ...base, "p:1": `${CERRADO}301 Uno, con foto` })).toEqual([
      "mío",
      "!",
    ]);
    expect(leer(hecho, base, cerrado, sin)).toEqual(["mío", "!"]);
    expect(leer(hecho, base, { "p:2": "305 Dos" })).toEqual(["mío!"]);
    expect(leer(hecho, base, { ...sin, "p:3": "301 Otro" })).toEqual(["mío!"]);
    // Aquí se tocó «Hecho», pero lo que llegó es que el otro aparato lo tomó o que cambió de cama.
    expect(leer(hecho, base, { ...base, "t:1": "yo" })).toEqual(["!"]);
    expect(leer(hecho, base, { ...base, "p:1": "305 Uno" })).toEqual(["!"]);
    expect(leer(hecho, base, { "p:1": "301 Uno" })).toEqual(["!"]);
  });
  it("«Voy yo»: solo si queda en quien mira y lo demás igual", () => {
    const voy = con({ acto: "voy_yo", id: "1" });
    const con1 = (j: string) => ({ ...base, "j:1": j });
    const libre = con1(jefe(null));
    expect(leer(voy, libre, con1(jefe("yo")), libre)).toEqual(["mío", "!"]);
    expect(leer(voy, libre, con1(jefe("otro")))).toEqual(["!"]);
    expect(leer(voy, libre, con1(jefe("yo", { para: "otro" })))).toEqual(["!"]);
    expect(leer(voy, base, con1(jefe("yo")))).toEqual(["!"]);
    // En el otro aparato: aquí no se tocó nada.
    expect(leer([], libre, con1(jefe("yo")))).toEqual(["!"]);
    const no = con({ acto: "voy_yo", id: "1" }, { acto: "no_se_pudo", id: "1" });
    const dicho = con1(jefe(null, { noSePudo: "11:00" }));
    expect(leer(no, con1(jefe("yo")), dicho, libre)).toEqual(["mío", "!"]);
    expect(leer(voy, libre, con1(jefe("yo")), dicho)).toEqual(["mío", "!"]);
  });
  it("«Voy yo» aquí y «No se pudo» en el otro aparato: ajeno, y no se lleva al prioritario que sigue", () => {
    const voy = con({ acto: "voy_yo", id: "1" });
    const libres = { ...base, "j:1": jefe(null), "j:2": jefe(null) };
    const mio = { ...libres, "j:1": jefe("yo") };
    const dicho = { ...libres, "j:1": jefe(null, { noSePudo: "11:00" }) };
    expect(leer(voy, libres, mio, dicho)).toEqual(["mío", "!"]);
    expect(leer(voy, libres, dicho)).toEqual(["!"]);
  });
  it("imprimir: aparece su solicitud, una vez", () => {
    const pedido = con({ acto: "pedido", id: "1" });
    const llevo = { ...base, "t:1": "yo" };
    const impresa = { ...base, "s:1": "11:00" };
    expect(leer(pedido, llevo, impresa, { ...base, "s:1": "12:00" })).toEqual(["mío", "!"]);
    expect(leer(pedido, base, { ...base, "s:2": "11:00" })).toEqual(["!"]);
  });
  it("la foto propia se reconoce por cuándo se guardó; la de otra persona en el mismo pendiente frena", () => {
    const foto = con({ acto: "foto", id: "1", desde: "2026-12-29T10:00:05.5+00:00" });
    const con1 = (f: string) => ({ ...base, "f:1": f, "f:2": "0" });
    // Cada lectura: a qué segundo se hizo y cuántas fotos traía.
    const llegan = (esperados: Esperado[][], ...l: [seg: string, partes: Partes][]) => {
      let cuenta = CUENTA_NUEVA;
      return l.slice(1).map(([seg, ahora], i) => {
        const r = juzgar(
          l[i][1],
          ahora,
          esperados[Math.min(i, esperados.length - 1)],
          cuenta,
          `2026-12-29T10:00:${seg}+00:00`,
        );
        cuenta = r.cuenta;
        return `${r.propio ? "mío" : ""}${r.ajeno ? "!" : ""}`;
      });
    };
    const antes: [string, Partes] = ["01", con1("0")];
    expect(llegan([foto], antes, ["06", con1("1")], ["07", con1("2")])).toEqual(["mío", "!"]);
    // La propia aún se guarda y llega primero la ajena: frena; la propia después, no.
    expect(llegan([[], foto], antes, ["03", con1("1")], ["06", con1("2")])).toEqual(["!", "mío"]);
    // Lo leído antes de guardarse la propia, aunque llegue después de que contestó.
    expect(llegan([foto], antes, ["05.2", con1("1")], ["06", con1("2")])).toEqual(["!", "mío"]);
    // Las dos juntas.
    expect(llegan([foto], antes, ["06", con1("2")])).toEqual(["!"]);
    // Sin las horas no se sabe cuál es.
    expect(leer(foto, con1("0"), con1("1"))).toEqual(["!"]);
    expect(llegan([con({ acto: "foto", id: "1", desde: null })], antes, ["06", con1("1")])).toEqual(
      ["!"],
    );
    expect(llegan([foto], antes, ["06", { ...con1("0"), "f:2": "1" }])).toEqual(["!"]);
    expect(llegan([foto], antes, ["06", { ...con1("1"), "p:2": "305 Dos" }])).toEqual(["mío!"]);
  });
  it("«Deshacer»: regresa con otro id y lo mismo que tenía; otro igual después, ajeno", () => {
    const actos = con({ acto: "hecho", id: "1" }, { acto: "vuelve", id: "1" });
    const llevo = { ...base, "t:1": "yo" };
    const sin = { "p:2": "302 Dos" };
    const otra = { ...sin, "p:9": "301 Uno", "t:9": "yo" };
    expect(leer(actos, llevo, sin, otra)).toEqual(["mío", "mío"]);
    expect(leer(actos.slice(1), llevo, otra)).toEqual(["mío"]);
    expect(leer(actos, llevo, sin, otra, { ...otra, "p:10": "301 Uno" })).toEqual([
      "mío",
      "mío",
      "!",
    ]);
    expect(leer(actos, llevo, sin, { ...sin, "p:9": "301 Otro" })).toEqual(["mío", "!"]);
    expect(leer(actos, llevo, sin, { ...otra, "t:9": "otro" })).toEqual(["mío", "mío!"]);
  });
  it("lo demás (cama, estado, entrega pedida) siempre es ajeno, y nada distinto no es nada", () => {
    expect(leer(con(EMPEZAR), { entrega: "" }, { entrega: "11:00" })).toEqual(["!"]);
    expect(leer(con(EMPEZAR), { "e:1": "301" }, { "e:1": "302" })).toEqual(["!"]);
    expect(leer(con(EMPEZAR), base, { ...base })).toEqual([""]);
  });
});
