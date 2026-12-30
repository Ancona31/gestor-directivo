import { describe, expect, it } from "vitest";
import { esDelGesto, loDeslizado, loDesliza } from "./recorte";

/** Una caja de 600 px con mil de contenido, bajada hasta donde se diga. */
const caja = (scrollTop: number, scrollHeight = 1_000) => ({
  scrollLeft: 0,
  scrollTop,
  scrollWidth: 390,
  scrollHeight,
  clientWidth: 390,
  clientHeight: 600,
  isConnected: true,
});

describe("loDeslizado", () => {
  it("se acorta con la lista hasta el final: lo regresó el navegador", () => {
    const [d, e] = [loDeslizado<ReturnType<typeof caja>>(), caja(400)];
    d.apuntar(e);
    Object.assign(e, { scrollHeight: 917, scrollTop: 317 });
    expect(d.hayRecorte()).toBe(true);
    expect(d.saltos()).toEqual([{ de: e, x: 0, y: -83, recorte: true }]);
    expect(d.hayRecorte()).toBe(false);
    expect(d.saltos()).toEqual([]);
  });

  it("también si crece lo que se ve (se cierra el teclado, gira)", () => {
    const [d, e] = [loDeslizado<ReturnType<typeof caja>>(), caja(400)];
    d.apuntar(e);
    Object.assign(e, { clientHeight: 800, scrollTop: 200 });
    expect(d.saltos()).toEqual([{ de: e, x: 0, y: -200, recorte: true }]);
  });

  it("deslizar no es recorte, ni acortarse lejos del final", () => {
    const [d, e] = [loDeslizado<ReturnType<typeof caja>>(), caja(400)];
    d.apuntar(e);
    e.scrollTop = 150;
    expect(d.hayRecorte()).toBe(false);
    expect(d.saltos()).toEqual([{ de: e, x: 0, y: -250, recorte: false }]);
    e.scrollHeight = 917;
    expect(d.hayRecorte()).toBe(false);
  });

  it("el rebote del iPhone, que pasa del final y regresa, tampoco", () => {
    const [d, e] = [loDeslizado<ReturnType<typeof caja>>(), caja(460)];
    d.apuntar(e);
    e.scrollTop = 400;
    expect(d.hayRecorte()).toBe(false);
    expect(d.saltos()).toEqual([]);
  });

  it("lo que ya no está en la página no es recorte, y se olvida", () => {
    const [d, e] = [loDeslizado<ReturnType<typeof caja>>(), caja(400)];
    d.apuntar(e);
    Object.assign(e, { isConnected: false, scrollTop: 0, scrollHeight: 0, clientHeight: 0 });
    expect(d.hayRecorte()).toBe(false);
    expect(d.saltos()).toEqual([{ de: e, x: 0, y: -400, recorte: false }]);
    expect(d.saltos()).toEqual([]);
  });
});

describe("esDelGesto", () => {
  const NUNCA = Number.NEGATIVE_INFINITY;
  const base = { ahora: 1_000, gesto: 1_000, ajeno: NUNCA, enElGesto: true, soloRecorte: false };

  it("lo que se mueve en el instante de plegar es de quien mira", () => {
    expect(esDelGesto(base)).toBe(true);
  });

  it("si en ese mismo instante llega algo de otra persona, es ajeno", () => {
    expect(esDelGesto({ ...base, ajeno: 1_000 })).toBe(false);
    expect(esDelGesto({ ...base, ahora: 1_003, ajeno: 1_002, soloRecorte: true })).toBe(false);
  });

  it("plegar y que la lista se regrese un momento después también es del gesto", () => {
    const tarde = { ...base, ahora: 1_120, enElGesto: false, soloRecorte: true };
    expect(esDelGesto(tarde)).toBe(true);
    expect(esDelGesto({ ...tarde, ahora: 1_700 })).toBe(false);
    // Si algo cambió de lugar en la página, no fue solo acortarse.
    expect(esDelGesto({ ...tarde, soloRecorte: false })).toBe(false);
  });

  it("si otra persona cambió algo antes, durante o después del gesto, es ajeno", () => {
    const tarde = { ...base, ahora: 1_120, enElGesto: false, soloRecorte: true };
    for (const ajeno of [500, 950, 1_000, 1_001, 1_100, 1_120])
      expect(esDelGesto({ ...tarde, ajeno }), `a los ${ajeno}`).toBe(false);
    expect(esDelGesto({ ...tarde, ajeno: 300 })).toBe(true);
  });

  it("sin gesto nunca es de quien mira", () => {
    expect(esDelGesto({ ...base, gesto: NUNCA, enElGesto: false, soloRecorte: true })).toBe(false);
  });
});

describe("loDesliza", () => {
  const nodo = (nombre: string, dentroDe?: Falso): Falso => {
    const yo: Falso = {
      nombre,
      dentroDe,
      isConnected: true,
      contains: (x) => {
        for (let y = x as unknown as Falso | undefined; y; y = y.dentroDe)
          if (y === yo) return true;
        return false;
      },
    };
    return yo;
  };
  type Falso = Pick<Node, "contains" | "isConnected"> & { nombre: string; dentroDe?: Falso };
  const pagina = nodo("página");
  const camas = nodo("lista de camas", pagina);
  const cama = nodo("cama", camas);
  const pendiente = nodo("pendiente", pagina);

  it("que la página se acorte recorre los pendientes, no la lista de camas pegada a la pantalla", () => {
    expect(loDesliza(pagina, pendiente, null)).toBe(true);
    expect(loDesliza(pagina, cama, camas)).toBe(false);
  });

  it("deslizar la lista de camas sí recorre sus camas, y a nadie más", () => {
    expect(loDesliza(camas, cama, camas)).toBe(true);
    expect(loDesliza(camas, pendiente, null)).toBe(false);
  });
});
