import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  comoBytea,
  hmacPin,
  huellaCodigo,
  leerPimienta,
  pimientaActual,
  pimientaAnterior,
} from "./pimienta";

const PERSONA = "00000000-0000-0000-0000-0000000000a1";

describe("pimienta del PIN", () => {
  const pimienta = randomBytes(32);
  const base64 = pimienta.toString("base64");

  it("prehash = HMAC-SHA256(pimienta, persona:PIN) en hex de 64", () => {
    const h = hmacPin(pimienta, PERSONA, "246810");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(createHmac("sha256", pimienta).update(`${PERSONA}:246810`).digest("hex"));
  });

  it("cambia con la persona, el PIN y la pimienta", () => {
    const h = hmacPin(pimienta, PERSONA, "246810");
    expect(hmacPin(pimienta, "00000000-0000-0000-0000-0000000000a2", "246810")).not.toBe(h);
    expect(hmacPin(pimienta, PERSONA, "246811")).not.toBe(h);
    expect(hmacPin(randomBytes(32), PERSONA, "246810")).not.toBe(h);
    expect(hmacPin(pimienta, PERSONA.toUpperCase(), "246810")).toBe(h);
  });

  it("solo PIN de 6 y persona con forma de uuid", () => {
    expect(() => hmacPin(pimienta, PERSONA, "2468")).toThrow();
    expect(() => hmacPin(pimienta, "x", "246810")).toThrow();
  });

  it("falla cerrada sin pimienta o con una mal formada", () => {
    expect(() => pimientaActual({})).toThrow(/ACCESO_PIMIENTA/);
    expect(() => pimientaActual({ ACCESO_PIMIENTA: "  " })).toThrow(/ACCESO_PIMIENTA/);
    expect(() => pimientaActual({ ACCESO_PIMIENTA: randomBytes(16).toString("base64") })).toThrow(
      /32 bytes/,
    );
    expect(() => leerPimienta("no es base64!")).toThrow(/base64/);
    expect(pimientaActual({ ACCESO_PIMIENTA: base64 }).equals(pimienta)).toBe(true);
  });

  it("la anterior es opcional", () => {
    expect(pimientaAnterior({})).toBeNull();
    expect(pimientaAnterior({ ACCESO_PIMIENTA_ANTERIOR: base64 })?.equals(pimienta)).toBe(true);
  });

  it("huella del código = HMAC-SHA256(pimienta, 'codigo:' ‖ código) de 32 bytes", () => {
    const h = huellaCodigo(pimienta, "7KQM4DXP");
    expect(h).toHaveLength(32);
    expect(h.equals(createHmac("sha256", pimienta).update("codigo:7KQM4DXP").digest())).toBe(true);
    expect(huellaCodigo(pimienta, "K7QM4D").equals(h)).toBe(false);
    expect(huellaCodigo(randomBytes(32), "7KQM4DXP").equals(h)).toBe(false);
    expect(comoBytea(h)).toBe(`\\x${h.toString("hex")}`);
  });

  it("la huella solo acepta códigos normalizados del alfabeto", () => {
    expect(() => huellaCodigo(pimienta, "7kqm-4dxp")).toThrow();
    expect(() => huellaCodigo(pimienta, "7KQM4DX0")).toThrow();
    expect(() => huellaCodigo(pimienta, "K7QM")).toThrow();
  });
});
