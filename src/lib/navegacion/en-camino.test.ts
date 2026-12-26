import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anotarNavegacion, hayNavegacionEnCamino } from "./en-camino";

describe("navegación en camino", () => {
  const estarEn = (ruta: string) =>
    vi.stubGlobal("window", { location: new URL(ruta, "http://prueba.local") });
  beforeEach(() => {
    estarEn("/hoy");
    anotarNavegacion("/hoy");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lo está desde el toque hasta que cambia la dirección", () => {
    anotarNavegacion("/censo");
    expect(hayNavegacionEnCamino()).toBe(true);
    estarEn("/censo");
    expect(hayNavegacionEnCamino()).toBe(false);
  });

  it("releer la misma dirección no cuenta", () => {
    expect(hayNavegacionEnCamino()).toBe(false);
  });

  it("si el servidor lleva a otra dirección, también terminó", () => {
    anotarNavegacion("/hoy/pase");
    estarEn("/desbloquear");
    expect(hayNavegacionEnCamino()).toBe(false);
  });

  it("cambiar solo la consulta también es navegar", () => {
    anotarNavegacion("/hoy?paciente=1");
    expect(hayNavegacionEnCamino()).toBe(true);
  });
});
