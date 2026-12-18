import { describe, expect, it } from "vitest";
import { cancelPropio } from "./cancelar-dialogo";

describe("cancelPropio", () => {
  const tarjeta = {} as EventTarget;
  const capa = {} as EventTarget;

  it("el Escape del propio diálogo lo atiende ese diálogo", () => {
    expect(cancelPropio({ target: tarjeta, currentTarget: tarjeta })).toBe(true);
  });

  it("el Escape de una capa abierta encima (que React hace subir) no cierra la de abajo", () => {
    expect(cancelPropio({ target: capa, currentTarget: tarjeta })).toBe(false);
  });
});
