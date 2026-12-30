import { describe, expect, it } from "vitest";
import { loDeslizado } from "./recorte";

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
