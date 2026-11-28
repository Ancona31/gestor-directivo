import { describe, expect, it } from "vitest";
import {
  CABECERAS_SIN_RASTRO,
  destinoTrasCanje,
  esRutaPersonal,
  ipDeCabeceras,
  tokenConFormaValida,
} from "./canje";

describe("tokenConFormaValida", () => {
  it("acepta 43 caracteres base64url", () => {
    expect(tokenConFormaValida("a".repeat(40) + "-_9")).toBe(true);
  });
  it("rechaza longitudes distintas, relleno y caracteres fuera de base64url", () => {
    expect(tokenConFormaValida("a".repeat(42))).toBe(false);
    expect(tokenConFormaValida("a".repeat(44))).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "=")).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "+")).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "/")).toBe(false);
    expect(tokenConFormaValida("")).toBe(false);
  });
});

describe("esRutaPersonal", () => {
  it("protege las rutas del grupo y sus subrutas", () => {
    expect(esRutaPersonal("/inicio")).toBe(true);
    expect(esRutaPersonal("/inicio/algo")).toBe(true);
    expect(esRutaPersonal("/elige-nombre")).toBe(true);
  });
  it("no confunde prefijos ni rutas públicas", () => {
    expect(esRutaPersonal("/iniciouno")).toBe(false);
    expect(esRutaPersonal("/")).toBe(false);
    expect(esRutaPersonal("/sin-acceso")).toBe(false);
    expect(esRutaPersonal("/e/abc")).toBe(false);
  });
});

describe("ipDeCabeceras", () => {
  it("toma la primera IP de x-forwarded-for", () => {
    expect(ipDeCabeceras(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
  });
  it("acepta IPv6 y cae a x-real-ip", () => {
    expect(ipDeCabeceras(new Headers({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(ipDeCabeceras(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
  });
  it("devuelve null con basura o sin cabeceras", () => {
    expect(ipDeCabeceras(new Headers({ "x-forwarded-for": "no-es-ip" }))).toBeNull();
    expect(ipDeCabeceras(new Headers())).toBeNull();
  });
});

describe("destinoTrasCanje", () => {
  it("pide el nombre en ámbitos personales sin declarar", () => {
    expect(destinoTrasCanje("personal", null)).toBe("/elige-nombre");
    expect(destinoTrasCanje("quirofano", null)).toBe("/elige-nombre");
  });
  it("va a inicio si ya hay nombre o el ámbito no lleva nombre", () => {
    expect(destinoTrasCanje("personal", "00000000-0000-0000-0000-000000000001")).toBe("/inicio");
    expect(destinoTrasCanje("kiosko", null)).toBe("/inicio");
  });
});

describe("CABECERAS_SIN_RASTRO", () => {
  it("impide Referer y caché", () => {
    expect(CABECERAS_SIN_RASTRO["Referrer-Policy"]).toBe("no-referrer");
    expect(CABECERAS_SIN_RASTRO["Cache-Control"]).toContain("no-store");
  });
});
