import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { abrirSello, sellarCodigo } from "./sello-codigo";

const entorno = { ACCESO_PIMIENTA: randomBytes(32).toString("base64") };
const otra = { ACCESO_PIMIENTA: randomBytes(32).toString("base64") };
const ahora = new Date("2026-12-10T16:00:00Z");
const datos = {
  personaId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  codigo: "73041952",
  tipo: "pin" as const,
  venceEn: "2026-12-10T16:10:00Z",
};

describe("sello del código (para «No le llegó: ver el código»)", () => {
  it("no deja leer el código y solo este servidor lo abre", () => {
    const sello = sellarCodigo(datos, entorno);
    expect(sello).not.toContain("73041952");
    expect(Buffer.from(sello, "base64url").toString("latin1")).not.toContain("73041952");
    expect(abrirSello(sello, ahora, entorno)).toEqual(datos);
    expect(abrirSello(sello, ahora, otra)).toBeNull();
  });

  it("alterado o vencido: nada", () => {
    const sello = sellarCodigo(datos, entorno);
    const bytes = Buffer.from(sello, "base64url");
    bytes[bytes.length - 1] ^= 1;
    expect(abrirSello(bytes.toString("base64url"), ahora, entorno)).toBeNull();
    expect(abrirSello(sello, new Date("2026-12-10T16:11:00Z"), entorno)).toBeNull();
    expect(abrirSello("basura", ahora, entorno)).toBeNull();
  });

  it("solo códigos de 8 números", () => {
    expect(() => sellarCodigo({ ...datos, codigo: "7KQM4DXP" }, entorno)).toThrow();
  });
});
