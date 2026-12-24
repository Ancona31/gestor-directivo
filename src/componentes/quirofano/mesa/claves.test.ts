import { describe, expect, it } from "vitest";
import { crearClaves } from "./claves";

/** Una base que reconoce la clave repetida, como `fn_mesa_apartar` y `fn_generar_anexo`. */
function base() {
  const filas = new Map<string, unknown>();
  return {
    filas,
    guardar: (clave: string, datos: unknown) => {
      if (!filas.has(clave)) filas.set(clave, datos);
      return { ok: true as const };
    },
  };
}
const perdida = () => Promise.reject(new TypeError("Failed to fetch"));

describe("la clave de envío", () => {
  it("respuesta perdida y reintento: un solo registro", async () => {
    const b = base();
    const claves = crearClaves();
    const datos = { ref: "a", espacio: 1 };
    // La base guardó, pero la respuesta no llegó.
    await expect(
      claves.enviar(datos, (c) => {
        b.guardar(c, datos);
        return perdida();
      }),
    ).rejects.toThrow();
    await claves.enviar({ ...datos }, async (c) => b.guardar(c, datos));
    expect(b.filas.size).toBe(1);
  });

  it("cambia si cambia lo que se manda, y conserva la de antes", async () => {
    const claves = crearClaves();
    const vistas: string[] = [];
    const perder = (c: string) => {
      vistas.push(c);
      return perdida();
    };
    for (const espacio of [1, 2, 1])
      await claves.enviar({ espacio }, perder).catch(() => undefined);
    expect(vistas[1]).not.toBe(vistas[0]);
    expect(vistas[2]).toBe(vistas[0]);
  });

  it("conocido el resultado (o leída la mesa de nuevo), el siguiente envío es otro", async () => {
    const claves = crearClaves();
    const vistas: string[] = [];
    const ver = async (c: string) => {
      vistas.push(c);
      return { ok: true };
    };
    await claves.enviar({}, ver);
    await claves.enviar({}, ver);
    expect(vistas[1]).not.toBe(vistas[0]);
    const perder = (c: string) => {
      vistas.push(c);
      return perdida();
    };
    await claves.enviar({}, perder).catch(() => undefined);
    claves.olvidar();
    await claves.enviar({}, ver);
    expect(vistas[3]).not.toBe(vistas[2]);
  });

  it("un «no» no la gasta: repetir lo mismo lleva la misma", async () => {
    const claves = crearClaves();
    const vistas: string[] = [];
    const contestar = (ok: boolean) => async (c: string) => {
      vistas.push(c);
      return { ok };
    };
    for (const ok of [false, true, true]) await claves.enviar({}, contestar(ok));
    expect(vistas[1]).toBe(vistas[0]);
    expect(vistas[2]).not.toBe(vistas[1]);
  });
});
