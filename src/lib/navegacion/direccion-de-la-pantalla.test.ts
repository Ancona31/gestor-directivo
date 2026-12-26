import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anotarNavegacion, mismaDireccion } from "./direccion-de-la-pantalla";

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
});
