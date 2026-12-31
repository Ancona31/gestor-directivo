import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alVolverEnLaBarra, ponerDireccion } from "./direccion-propia";
import { ocupar } from "./momento-seguro";
import {
  anotarCancelacion,
  anotarLeidaTrasEsperar,
  anotarNavegacion,
  anotarLlegada,
  devolverRelectura,
  mismaDireccion,
  releer,
  yaSeLeyo,
} from "./direccion-de-la-pantalla";

describe("la dirección con que se armó la pantalla", () => {
  const estarEn = (ruta: string) =>
    vi.stubGlobal("window", { location: new URL(ruta, "http://prueba.local") });
  beforeEach(() => {
    estarEn("/hoy");
    anotarNavegacion("/hoy", "push");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("es la de la barra al llegar", () => {
    expect(mismaDireccion()).toBe(true);
  });

  it("con un toque en camino, no; al llegar, sí", () => {
    anotarNavegacion("/censo", "push");
    expect(mismaDireccion()).toBe(false);
    estarEn("/censo");
    expect(mismaDireccion()).toBe(true);
  });

  it("si la pantalla cambió la consulta sin navegar, no", () => {
    estarEn("/hoy?paciente=1");
    expect(mismaDireccion()).toBe(false);
  });

  it("si el servidor llevó a otra, no", () => {
    anotarNavegacion("/hoy/pase", "push");
    estarEn("/desbloquear");
    expect(mismaDireccion()).toBe(false);
  });

  it("con ancla, no", () => {
    anotarNavegacion("/hoy#fin", "push");
    estarEn("/hoy#fin");
    expect(mismaDireccion()).toBe(false);
  });

  it("con «atrás» no se sabe", () => {
    anotarNavegacion("/hoy", "traverse");
    expect(mismaDireccion()).toBe(false);
  });

  it("al llegar con «atrás» a una que se armó así, sí; si la pantalla la cambió, no", () => {
    anotarNavegacion("/personas?de=1", "push");
    estarEn("/personas?de=1");
    expect(anotarLlegada()).toBe(false);
    estarEn("/personas?de=2"); // sin navegar
    expect(anotarLlegada()).toBe(false);
    for (const [ruta, tal] of [
      ["/personas?de=1", true],
      ["/personas?de=2", false],
      ["/nunca-vista", false],
    ] as const) {
      estarEn(ruta);
      anotarNavegacion(ruta, "traverse");
      expect(mismaDireccion()).toBe(false);
      expect(anotarLlegada()).toBe(true);
      expect(mismaDireccion()).toBe(tal);
    }
  });

  it("al volver con «atrás» a una que puso la pantalla, relee una vez, ya con la que se leyó", () => {
    const estarCon = (href: string) =>
      vi.stubGlobal("window", {
        location: new URL(href, "http://prueba.local"),
        history: { state: {}, replaceState: (_: unknown, __: string, u: string) => estarCon(u) },
      });
    estarCon("/hoy");
    ponerDireccion("/hoy?paciente=1", "/hoy");
    anotarNavegacion("/censo", "push");
    estarCon("/censo");
    anotarLlegada("/censo");

    estarCon("/hoy?paciente=1");
    anotarNavegacion("/hoy?paciente=1", "traverse");
    alVolverEnLaBarra();
    expect(anotarLlegada("/hoy?paciente=1")).toBe(false);
    expect(anotarLlegada("/hoy")).toBe(true);
    expect(anotarLlegada("/hoy")).toBe(false);
    expect(mismaDireccion()).toBe(false);
  });

  it("el regreso se contesta una vez, y otra navegación lo olvida", () => {
    anotarNavegacion("/hoy", "traverse");
    expect([anotarLlegada(), anotarLlegada()]).toEqual([true, false]);
    anotarNavegacion("/hoy", "traverse");
    anotarNavegacion("/censo", "push");
    expect(anotarLlegada()).toBe(false);
  });

  it("lo que se leyó al volver la red vale hasta la siguiente navegación", () => {
    anotarLeidaTrasEsperar();
    expect(yaSeLeyo()).toBe(true);
    anotarNavegacion("/hoy", "traverse");
    expect(yaSeLeyo()).toBe(false);
  });

  describe("con un toque en camino", () => {
    const router = { refresh: vi.fn(), replace: vi.fn() };
    beforeEach(() => {
      vi.useFakeTimers();
      vi.clearAllMocks();
      vi.stubGlobal("document", { querySelectorAll: () => [], activeElement: null });
      anotarLlegada();
      anotarNavegacion("/censo", "push");
      expect(releer(router)).toBe(false);
    });
    afterEach(() => vi.useRealTimers());
    const pedidas = () => [router.refresh.mock.calls.length, router.replace.mock.calls.length];

    it("no se pide nada y se relee al llegar", () => {
      expect(pedidas()).toEqual([0, 0]);
      estarEn("/censo");
      expect(anotarLlegada()).toBe(true);
      vi.advanceTimersByTime(60_000);
      expect(pedidas()).toEqual([0, 0]);
    });

    it("si se cancela, se relee ya y otra vez es la de la barra", () => {
      anotarCancelacion();
      expect(pedidas()).toEqual([1, 0]);
      expect(mismaDireccion()).toBe(true);
      expect(releer(router)).toBe(true);
      expect(pedidas()).toEqual([1, 1]);
      vi.advanceTimersByTime(60_000);
      expect(pedidas()).toEqual([1, 1]);
    });

    it("tras dos toques cancelados, la dirección es la de la pantalla que se ve", () => {
      anotarNavegacion("/pendientes", "push");
      anotarCancelacion();
      expect(mismaDireccion()).toBe(true);
    });

    it("si nunca llega, se relee donde se quedó", () => {
      vi.advanceTimersByTime(60_000);
      expect(pedidas()).toEqual([1, 0]);
      expect(releer(router)).toBe(true);
      expect(pedidas()).toEqual([2, 0]);
    });
  });

  it("«atrás» antes de atender la llegada a otra: la relectura es de la pantalla a la que se vuelve", () => {
    estarEn("/censo/1/grave");
    anotarNavegacion("/censo/1/grave", "push");
    anotarLlegada("/censo/1/grave?");
    anotarNavegacion("/mas", "push");
    anotarNavegacion("/censo/1/grave", "traverse");
    expect(anotarLlegada("/mas?")).toBe(false);
    expect(anotarLlegada("/censo/1/grave?")).toBe(true);
    expect(mismaDireccion()).toBe(true);
    expect(anotarLlegada("/censo/1/grave?")).toBe(false);
  });

  it("si la pantalla cambia su dirección antes de releer, la relectura sigue pendiente, y una sola vez", () => {
    anotarNavegacion("/hoy", "traverse");
    expect(anotarLlegada("/hoy?")).toBe(true);
    devolverRelectura();
    estarEn("/hoy?paso=2");
    expect(anotarLlegada("/hoy?paso=2")).toBe(true);
    expect(anotarLlegada("/hoy?paso=2")).toBe(false);
  });

  it("con un envío en curso relee haciendo fila, sin navegar", () => {
    vi.stubGlobal("document", { querySelectorAll: () => [], activeElement: null });
    const router = { refresh: vi.fn(), replace: vi.fn() };
    releer(router);
    expect(router.replace).toHaveBeenCalledTimes(1);
    const soltar = ocupar("envio");
    releer(router);
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    soltar();
    releer(router);
    expect(router.replace).toHaveBeenCalledTimes(2);
  });

  it("con un botón «cargando» en una hoja ya cerrada también hace fila: puede ser un guardado en camino", () => {
    const boton = { closest: (s: string) => (s === "dialog:not([open])" ? {} : null) };
    vi.stubGlobal("document", {
      querySelectorAll: (s: string) => (s === 'button[aria-busy="true"]' ? [boton] : []),
      activeElement: null,
    });
    const router = { refresh: vi.fn(), replace: vi.fn() };
    expect(releer(router)).toBe(true);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
