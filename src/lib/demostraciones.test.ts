import { describe, expect, it } from "vitest";
import {
  demostracionesDisponibles,
  demostracionNoDisponible,
  esRutaDeDemostracion,
} from "./demostraciones";

describe("demostraciones (/muestra, /api/pdf/demo)", () => {
  it("solo en producción de Vercel no existen", () => {
    expect(demostracionesDisponibles({ VERCEL_ENV: "production" })).toBe(false);
    expect(demostracionesDisponibles({ VERCEL_ENV: "preview" })).toBe(true);
    expect(demostracionesDisponibles({ VERCEL_ENV: "development" })).toBe(true);
    expect(demostracionesDisponibles({})).toBe(true);
  });

  it("reconoce sus rutas y no otras", () => {
    for (const r of [
      "/muestra",
      "/muestra/censo",
      "/muestra-calendario",
      "/api/pdf/demo/censo",
      "/api/pdf/demo/prueba-motor",
    ])
      expect(esRutaDeDemostracion(r)).toBe(true);
    for (const r of ["/", "/muestras", "/censo", "/api/censo/impreso", "/api/pdf/democenso"])
      expect(esRutaDeDemostracion(r)).toBe(false);
  });

  it("el diagnóstico del marco (sin datos) existe también en producción", () => {
    expect(esRutaDeDemostracion("/muestra/diagnostico")).toBe(false);
    expect(esRutaDeDemostracion("/muestra/diagnostico/otra")).toBe(true);
  });

  it("en producción responde 404 sin caché", () => {
    const r = demostracionNoDisponible();
    expect(r.status).toBe(404);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
});
