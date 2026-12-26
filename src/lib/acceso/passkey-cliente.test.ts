import { beforeEach, describe, expect, it, vi } from "vitest";

/** Lo que se dice cuando el equipo no da la huella o cara: cancelar no es lo mismo que fallar. */

const nav = vi.hoisted(() => ({ registrar: vi.fn(), autenticar: vi.fn() }));
vi.mock("@simplewebauthn/browser", async (original) => ({
  ...(await original<object>()),
  startRegistration: nav.registrar,
  startAuthentication: nav.autenticar,
}));

import { WebAuthnError } from "@simplewebauthn/browser";
import { autenticarCon, registrarPasskey, usarPasskey } from "./passkey-cliente";

const CANCELADO = "Se canceló. Vuelve a intentarlo cuando quieras.";
const FALLO = "No se pudo confirmar. Vuelve a intentarlo.";
const causa = (name: string) => Object.assign(new Error("x"), { name });
/** Como lo entrega la biblioteca: envuelto, con el nombre de su causa. */
const envuelto = (name: string) =>
  new WebAuthnError({
    message: "x",
    code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
    cause: causa(name),
  });
const verificar = vi.fn();
const opciones = (authenticatorSelection?: object) => async () =>
  ({ ok: true, valor: { opciones: { authenticatorSelection }, reto: "r" } }) as never;
const enEsteEquipo = opciones({ authenticatorAttachment: "platform" });

beforeEach(() => vi.clearAllMocks());

describe("huella o cara: por qué no se pudo", () => {
  it.each([
    ["NotAllowedError", CANCELADO],
    ["AbortError", CANCELADO],
    ["SecurityError", FALLO],
    ["UnknownError", FALLO],
  ])("%s", async (nombre, texto) => {
    for (const error of [causa(nombre), envuelto(nombre)]) {
      nav.registrar.mockRejectedValue(error);
      nav.autenticar.mockRejectedValue(error);
      expect(await registrarPasskey(enEsteEquipo, verificar)).toBe(texto);
      expect(await usarPasskey(opciones(), verificar)).toBe(texto);
      expect(await autenticarCon(opciones(), verificar)).toEqual({ ok: false, error: texto });
    }
    expect(verificar).not.toHaveBeenCalled();
  });

  it("ya registrada: solo se afirma de este equipo si solo pudo ser este", async () => {
    nav.registrar.mockRejectedValue(envuelto("InvalidStateError"));
    expect(await registrarPasskey(enEsteEquipo, verificar)).toBe(
      "Este equipo ya tiene tu huella o cara.",
    );
    expect(await registrarPasskey(opciones(), verificar)).toBe(CANCELADO);
  });
});
