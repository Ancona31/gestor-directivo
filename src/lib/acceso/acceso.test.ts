import { describe, expect, it } from "vitest";
import { pasoDeCuenta, type EstadoCuenta } from "@/lib/datos/sesion";
import { destinoTrasDesbloquear, esRutaPersonal, rutaDeAcceso } from "./canje";

describe("rutaDeAcceso", () => {
  it("solo desbloquear y proteger se abren con el dispositivo bloqueado", () => {
    expect(rutaDeAcceso("/desbloquear")).toBe(true);
    expect(rutaDeAcceso("/proteger")).toBe(true);
    expect(rutaDeAcceso("/proteger/algo")).toBe(true);
    expect(rutaDeAcceso("/mi-acceso")).toBe(false);
    expect(rutaDeAcceso("/desbloquearx")).toBe(false);
    expect(rutaDeAcceso("/inicio")).toBe(false);
  });

  it("las pantallas de acceso son del personal", () => {
    expect(esRutaPersonal("/desbloquear")).toBe(true);
    expect(esRutaPersonal("/mi-acceso")).toBe(true);
    expect(esRutaPersonal("/proteger")).toBe(true);
  });
});

describe("destinoTrasDesbloquear", () => {
  it("vuelve a la pantalla del personal de donde venía", () => {
    expect(destinoTrasDesbloquear("/mi-acceso")).toBe("/mi-acceso");
    expect(destinoTrasDesbloquear("/inicio?x=1")).toBe("/inicio?x=1");
  });

  it("nunca a otro origen, a una pantalla de acceso ni fuera del personal", () => {
    expect(destinoTrasDesbloquear(null)).toBe("/inicio");
    expect(destinoTrasDesbloquear("https://otro.example")).toBe("/inicio");
    expect(destinoTrasDesbloquear("//otro.example/inicio")).toBe("/inicio");
    expect(destinoTrasDesbloquear("/desbloquear")).toBe("/inicio");
    expect(destinoTrasDesbloquear("/proteger")).toBe("/inicio");
    expect(destinoTrasDesbloquear("/api/actividad")).toBe("/inicio");
  });
});

describe("pasoDeCuenta", () => {
  const base: EstadoCuenta = {
    personaId: "p",
    nombre: "Dra. Prueba",
    titular: true,
    suplenciaVigente: false,
    requiereSegundoFactor: true,
    tienePasskey: true,
    verificada: true,
    grupo: "jefe",
    zonaHoraria: "America/Tijuana",
  };

  it("jefe con contraseña y huella verificada entra directo", () => {
    expect(pasoDeCuenta(base)).toBeNull();
  });

  it("sin huella registrada pide registrarla; con huella sin verificar, verificarla", () => {
    expect(pasoDeCuenta({ ...base, tienePasskey: false, verificada: false })).toBe(
      "/entrar/segundo-factor",
    );
    expect(pasoDeCuenta({ ...base, verificada: false })).toBe("/entrar/verificar");
  });

  it("un suplente fuera de su periodo no tiene paso: no es jefe", () => {
    expect(
      pasoDeCuenta({ ...base, titular: false, suplenciaVigente: false, verificada: false }),
    ).toBeNull();
  });

  it("el suplente en su periodo también da segundo factor", () => {
    expect(
      pasoDeCuenta({ ...base, titular: false, suplenciaVigente: true, verificada: false }),
    ).toBe("/entrar/verificar");
  });

  it("el moderador de la colegiada sin jefatura da el mismo segundo factor (0810)", () => {
    const moderador = { ...base, titular: false, grupo: "moderador" };
    expect(pasoDeCuenta({ ...moderador, verificada: false })).toBe("/entrar/verificar");
    expect(pasoDeCuenta({ ...moderador, tienePasskey: false, verificada: false })).toBe(
      "/entrar/segundo-factor",
    );
    expect(pasoDeCuenta(moderador)).toBeNull();
  });
});
