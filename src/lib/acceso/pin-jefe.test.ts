import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { describirEquipo } from "./equipo";
import {
  avisoIntento,
  cuandoIntento,
  entroConContrasena,
  mensajeBloqueoPin,
  mensajePinIncorrecto,
  minutosRestantes,
} from "./pin-jefe";

const AHORA = new Date("2026-12-05T20:00:00Z"); // 14:00 en Mérida

describe("PIN del jefe", () => {
  it("dice cuántos minutos quedan, nunca 0, y que la passkey sigue", () => {
    expect(minutosRestantes("2026-12-05T20:09:10Z", AHORA)).toBe(10);
    expect(minutosRestantes("2026-12-05T20:00:01Z", AHORA)).toBe(1);
    expect(minutosRestantes("2026-12-05T19:59:00Z", AHORA)).toBe(1);
    expect(mensajeBloqueoPin({ hasta: "2026-12-05T20:07:00Z", total: false }, AHORA)).toBe(
      "PIN bloqueado 7 min · entra con tu teléfono",
    );
    expect(mensajeBloqueoPin({ hasta: null, total: true }, AHORA)).toMatch(
      /entra con tu teléfono$/,
    );
  });

  it("cuenta los intentos que quedan", () => {
    expect(mensajePinIncorrecto(4)).toBe("PIN incorrecto. Te quedan 4 intentos.");
    expect(mensajePinIncorrecto(1)).toBe("PIN incorrecto. Te queda 1 intento.");
    expect(mensajePinIncorrecto(0)).toBe("PIN incorrecto.");
    expect(mensajePinIncorrecto(null)).toBe("PIN incorrecto.");
  });

  it("solo una sesión abierta con contraseña puede usar el PIN", () => {
    expect(entroConContrasena([{ method: "password", timestamp: 1 }])).toBe(true);
    expect(entroConContrasena(["password"])).toBe(true);
    expect(entroConContrasena([{ method: "anonymous", timestamp: 1 }])).toBe(false);
    expect(entroConContrasena([{ method: "otp" }, { method: "recovery" }])).toBe(false);
    expect(entroConContrasena(undefined)).toBe(false);
    expect(entroConContrasena("password")).toBe(false);
  });

  it("el aviso dice cuántas veces, en qué equipo y a qué hora (zona de la unidad)", () => {
    const i = {
      equipo: "Linux · Firefox",
      veces: 5,
      sinVer: 5,
      ultimo: "2026-12-05T19:32:00Z",
      bloqueadoHasta: null,
      bloqueoTotal: false,
      zona: ZONA_HORARIA,
    };
    expect(avisoIntento(i, AHORA)).toBe("Intentaron tu PIN 5 veces en Linux · Firefox a las 13:32");
    expect(avisoIntento({ ...i, veces: 1 }, AHORA)).toMatch(/^Intentaron tu PIN 1 vez en/);
    expect(cuandoIntento("2026-12-03T19:32:00Z", ZONA_HORARIA, AHORA)).toBe("el 03/12 a las 13:32");
    // Otra unidad, otra zona: la misma hora se dice en su reloj.
    expect(cuandoIntento("2026-12-05T19:32:00Z", "America/Tijuana", AHORA)).toBe("a las 11:32");
  });

  it("nombra el equipo por su navegador", () => {
    expect(
      describirEquipo(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
      ),
    ).toBe("Windows · Chrome");
    expect(describirEquipo(null)).toBe("Dispositivo");
  });
});
