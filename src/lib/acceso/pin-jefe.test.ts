import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { describirEquipo } from "./equipo";
import {
  avisoIntento,
  cuandoIntento,
  entroConContrasena,
  esPinJefe,
  largoPinJefe,
  mensajeBloqueoPin,
  mensajePinIncorrecto,
  minutosRestantes,
  pinObvio,
  textoConfirmacionVencida,
  textoSinPin,
} from "./pin-jefe";

describe("PIN obvios (0603)", () => {
  it("rechaza los obvios y deja los demás", () => {
    for (const p of [
      "0000",
      "7777",
      "1234",
      "0123",
      "6789",
      "4321",
      "9876",
      "3210",
      "1212",
      "2020",
      "6969",
      "1122",
      "7788",
      "2580",
      "0852",
      "1470",
      "3690",
      "1987",
      "2001",
      "1900",
      "2099",
    ])
      expect(pinObvio(p), p).toBe(true);
    for (const p of ["4831", "7294", "1357", "2468", "1221", "0911", "1890", "2101", "8520"])
      expect(pinObvio(p), p).toBe(false);
    expect(pinObvio("12a4")).toBe(false);
    expect(pinObvio("12345")).toBe(false);
  });

  it("son 408 de 10 000, igual que app.pin_es_obvio (supabase/tests/603)", () => {
    let n = 0;
    for (let i = 0; i < 10_000; i++) if (pinObvio(String(i).padStart(4, "0"))) n++;
    expect(n).toBe(408);
  });

  it("de 6 (0821): seis iguales, seguidos o repetidos; 1100 de 1 000 000 como en la base", () => {
    for (const p of [
      "000000",
      "777777",
      "123456",
      "456789",
      "654321",
      "121212",
      "123123",
      "090909",
    ])
      expect(pinObvio(p), p).toBe(true);
    for (const p of ["583190", "274915", "908172", "482648"]) expect(pinObvio(p), p).toBe(false);
    expect(pinObvio("1234567")).toBe(false);
    let n = 0;
    for (let i = 0; i < 1_000_000; i++) if (pinObvio(String(i).padStart(6, "0"))) n++;
    expect(n).toBe(1100);
  });

  it("el PIN del jefe es de 4 o de 6 (0821)", () => {
    for (const p of ["4831", "583190"]) expect(esPinJefe(p), p).toBe(true);
    for (const p of ["", "483", "48319", "5831904", "48a1", "4831 "])
      expect(esPinJefe(p), p).toBe(false);
    expect(largoPinJefe(6)).toBe(6);
    expect(largoPinJefe(4)).toBe(4);
    expect(largoPinJefe(null)).toBe(4);
  });

  it("el renglón explica por qué no se puede usar el PIN y la confirmación vencida", () => {
    expect(textoSinPin("sin_contrasena")).toBe(
      "Entra con tu correo y contraseña para crear tu PIN",
    );
    expect(textoSinPin("fallo")).toMatch(/vuelve a intentarlo/);
    expect(textoConfirmacionVencida(false)).toMatch(/^Pasaron 12 horas sin usar Argus/);
    expect(textoConfirmacionVencida(true)).toMatch(/cada 7 días/);
  });
});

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
