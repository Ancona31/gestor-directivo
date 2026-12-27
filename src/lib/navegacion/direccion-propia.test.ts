import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  alVolverEnLaBarra,
  laPusoUnaPantalla,
  llegoNext,
  normal,
  oirPuesta,
  olvidarPropia,
  ponerDireccion,
  quitarDeLaBarra,
  sostener,
  verPuesta,
  vigente,
  yaSeQuito,
} from "./direccion-propia";

/** Lo que Next guarda en cada parada; con `null` es él quien se entera y pone el suyo. */
const DE_NEXT = { __NA: true };

describe("la dirección que pone la pantalla sin avisarle a Next", () => {
  let barra: URL;
  /** Direcciones de las que Next se enteró. */
  let avisadas: string[];
  const paradas = vi.fn();
  const escribir = (e: unknown, _: string, url: string | URL) => {
    barra = new URL(url, barra);
    if (e === null) avisadas.push(normal(barra.href));
  };
  const estarEn = (ruta: string) => void (barra = new URL(ruta, "http://prueba.local"));
  /** «Atrás» o «adelante» hasta esa parada. */
  const volverA = (ruta: string) => {
    estarEn(ruta);
    alVolverEnLaBarra();
  };
  const enLaBarra = () => barra.pathname + barra.search + barra.hash;

  beforeEach(() => {
    vi.useFakeTimers();
    estarEn("/mesa");
    avisadas = [];
    paradas.mockReset();
    vi.stubGlobal("window", {
      get location() {
        return barra;
      },
      history: {
        state: DE_NEXT,
        replaceState: escribir,
        pushState: (...a: Parameters<typeof escribir>) => {
          paradas();
          escribir(...a);
        },
      },
    });
    for (const u of ["/mesa", "/mesa?dia=1", "/mesa?dia=2", "/otra"]) olvidarPropia(u);
    llegoNext("/nada");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cambia la barra y la consulta, y Next no se entera", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    expect(enLaBarra()).toBe("/mesa?dia=1");
    expect(avisadas).toEqual([]);
    expect(paradas).not.toHaveBeenCalled();
    expect(vigente(verPuesta(), "/mesa")).toBe("/mesa?dia=1");
  });

  it("con `nueva` deja otra parada para «atrás»", () => {
    ponerDireccion("/mesa?dia=1", "/mesa", true);
    expect(paradas).toHaveBeenCalledTimes(1);
    expect(avisadas).toEqual([]);
  });

  it("lo que la pantalla quitó de la barra no se atiende otra vez al volver", () => {
    olvidarPropia("/mesa?tomar=A1");
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(false);
    ponerDireccion("/mesa", "/mesa?tomar=A1");
    // Cada lectura de Next vuelve a escribir la suya.
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    // Un toque a otra persona sí se atiende.
    olvidarPropia("/mesa?tomar=B2");
    estarEn("/mesa?tomar=B2");
    expect(yaSeQuito("tomar", "b2")).toBe(false);
    ponerDireccion("/mesa", "/mesa?tomar=B2");
    volverA("/otra");
    volverA("/mesa");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    expect(yaSeQuito("tomar", "b2")).toBe(true);
    // Next ya escribió la que leyó, antes de que la pantalla se monte.
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    // Un toque nuevo a «Programar» sí la toma.
    olvidarPropia("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(false);
  });

  it("si se salió antes de que cargara, al volver a ella todavía se atiende, una vez", () => {
    olvidarPropia("/mesa?tomar=A1");
    estarEn("/mesa?tomar=A1");
    volverA("/otra");
    // Al volver, la pantalla se relee con su misma dirección.
    olvidarPropia("/otra", true);
    volverA("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(false);
    quitarDeLaBarra("tomar");
    volverA("/otra");
    volverA("/mesa");
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    // Si después se tocó cualquier otro enlace, la de antes ya no.
    olvidarPropia("/mesa?tomar=A1");
    olvidarPropia("/otra");
    volverA("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    olvidarPropia("/mesa?tomar=A1");
    olvidarPropia("/mesa?tomar=B2");
    volverA("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
  });

  it("si mientras cargaba se tocó otro enlace, la primera ya no se atiende al llegar", () => {
    olvidarPropia("/mesa?tomar=A1");
    olvidarPropia("/mesa");
    // Next alcanza a pintar la primera antes que la segunda.
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    olvidarPropia("/mesa?tomar=B2");
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
    estarEn("/mesa?tomar=B2");
    expect(yaSeQuito("tomar", "b2")).toBe(false);
    // También si se tocó el enlace de la pantalla en que se seguía.
    estarEn("/otra");
    olvidarPropia("/mesa?tomar=A1");
    olvidarPropia("/otra");
    estarEn("/mesa?tomar=A1");
    expect(yaSeQuito("tomar", "a1")).toBe(true);
  });

  it("avisa a quien la oye, hasta que deja de oír", () => {
    const f = vi.fn();
    const soltar = oirPuesta(f);
    ponerDireccion("/mesa?dia=1", "/mesa");
    expect(f).toHaveBeenCalledTimes(1);
    soltar();
    ponerDireccion("/mesa?dia=2", "/mesa");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("si Next escribe la suya al releer, vuelve a poner la de la pantalla", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    estarEn("/mesa");
    sostener("/mesa");
    expect(enLaBarra()).toBe("/mesa?dia=1");
    expect(avisadas).toEqual([]);
  });

  it("si Next ya va en otra, no la toca", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    estarEn("/otra");
    sostener("/otra");
    expect(enLaBarra()).toBe("/otra");
    expect(vigente(verPuesta(), "/otra")).toBe("/otra");
    expect(llegoNext("/otra")).toBeNull();
    expect(verPuesta()).toBeNull();
  });

  it("al volver con «atrás» a la que puso, le devuelve a Next la que leyó y la barra no cambia", () => {
    ponerDireccion("/mesa?dia=1#fin", "/mesa");
    estarEn("/otra");
    llegoNext("/otra");

    volverA("/mesa?dia=1#fin");
    expect(laPusoUnaPantalla("/mesa?dia=1")).toBe(true);
    expect(vigente(verPuesta(), "/mesa")).toBe("/mesa?dia=1");
    // Next puede pintar antes la de la barra.
    expect(llegoNext("/mesa?dia=1")).toBe("sanando");
    sostener("/mesa?dia=1");
    expect(avisadas).toEqual([]);
    vi.runAllTimers();
    expect(avisadas).toEqual(["/mesa"]);
    expect(enLaBarra()).toBe("/mesa?dia=1#fin");
    expect(llegoNext("/mesa")).toBe("sanada");
    expect(llegoNext("/mesa")).toBeNull();
    expect(vigente(verPuesta(), "/mesa")).toBe("/mesa?dia=1");
  });

  it("si se vuelve otra vez antes de devolverla, ya no toca nada y esa llegada cuenta", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    volverA("/mesa?dia=1");
    volverA("/otra");
    vi.runAllTimers();
    expect(avisadas).toEqual([]);
    expect(enLaBarra()).toBe("/otra");
    expect(llegoNext("/otra")).toBeNull();
  });

  it("si Next la lee de nuevo con la de la barra, no se le devuelve la de antes", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    estarEn("/mesa?dia=1");
    llegoNext("/mesa?dia=1");
    sostener("/mesa?dia=1");
    vi.runAllTimers();
    expect(avisadas).toEqual([]);
  });

  it("si se navega de verdad a la que puso, Next la lee con ella y no hay nada que devolver", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    olvidarPropia("/mesa?dia=1");
    expect(laPusoUnaPantalla("/mesa?dia=1")).toBe(false);
    volverA("/mesa?dia=1");
    vi.runAllTimers();
    expect(avisadas).toEqual([]);
  });

  it("si se navega a la que Next leyó, la de la pantalla ya no vale", () => {
    ponerDireccion("/mesa?dia=1", "/mesa");
    olvidarPropia("/mesa");
    expect(vigente(verPuesta(), "/mesa")).toBe("/mesa");
  });

  it("«atrás» entre paradas de la misma pantalla: la consulta sigue a la barra", () => {
    ponerDireccion("/mesa?dia=1", "/mesa", true);
    ponerDireccion("/mesa?dia=2", "/mesa", true);
    volverA("/mesa?dia=1");
    expect(vigente(verPuesta(), "/mesa")).toBe("/mesa?dia=1");
    volverA("/otra");
    expect(verPuesta()).toBeNull();
  });
});
