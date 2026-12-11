import { describe, expect, it } from "vitest";
import {
  esPinAnterior,
  esPinValido,
  MENSAJE_PIN_LARGO,
  MENSAJE_PIN_OBVIO,
  pinObvio,
  problemaPinNuevo,
} from "./pin";

describe("PIN de 6", () => {
  it("son exactamente 6 números", () => {
    expect(esPinValido("246810")).toBe(true);
    expect(esPinValido("24681")).toBe(false);
    expect(esPinValido("2468100")).toBe(false);
    expect(esPinValido("24681a")).toBe(false);
    expect(esPinValido(" 246810")).toBe(false);
    expect(esPinAnterior("2468")).toBe(true);
    expect(esPinAnterior("246810")).toBe(false);
  });

  it.each([
    ["repetidos", ["000000", "111111", "999999"]],
    ["secuencias que suben", ["123456", "012345", "456789", "890123"]],
    ["secuencias que bajan", ["654321", "987654", "210987", "543210"]],
    ["pares repetidos", ["121212", "909090", "101010"]],
    ["tríos repetidos", ["123123", "007007", "852852"]],
    ["pares seguidos", ["112233", "778899", "001122"]],
    ["tres y tres", ["111222", "999000"]],
    ["teclado", ["147258", "258369", "159753", "789456", "963852", "357159", "258000", "085212"]],
    ["fechas DDMMAA", ["150590", "311299", "290200", "010101"]],
    ["fechas AAMMDD", ["900515", "991231", "000229"]],
    ["fechas con año completo", ["151990", "932004", "051990", "122025"]],
    ["comunes", ["102030", "121314", "123321", "112358", "696969"]],
  ])("rechaza %s", (_, pines) => {
    for (const pin of pines) expect(pinObvio(pin), pin).toBe(true);
  });

  it("acepta PIN sin patrón (incluido el de las pruebas)", () => {
    for (const pin of ["246810", "583920", "482615", "738291", "604938", "385172"])
      expect(pinObvio(pin), pin).toBe(false);
  });

  it("fechas imposibles no cuentan como fecha", () => {
    // 31 de febrero (DDMMAA), mes 13 (AAMMDD) y año fuera de 1900–2099.
    expect(pinObvio("310283")).toBe(false);
    expect(pinObvio("831348")).toBe(false);
  });

  it("problema del PIN nuevo: largo y obvio, con los textos de la maqueta", () => {
    expect(problemaPinNuevo("1234")).toBe(MENSAJE_PIN_LARGO);
    expect(problemaPinNuevo("123456")).toBe(MENSAJE_PIN_OBVIO);
    expect(MENSAJE_PIN_OBVIO).toBe("Ese PIN es fácil de adivinar. Prueba con otro.");
    expect(problemaPinNuevo("583920")).toBeNull();
    expect(pinObvio("1234")).toBe(false);
  });
});
