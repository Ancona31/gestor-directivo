import { describe, expect, it } from "vitest";
import { toquesEnFila } from "./toques-en-fila";

describe("toquesEnFila", () => {
  it("si en un dato quedó lo de otra persona, solo se sueltan los toques que venían detrás en ese dato", async () => {
    const enFila = toquesEnFila();
    const pasos: string[] = [];
    let contestar: (mio: boolean) => void = () => undefined;
    const toque = (que: string, r: Promise<boolean> | boolean) => async () => {
      pasos.push(que);
      return r;
    };
    void enFila("espacios", toque("espacios 3", new Promise<boolean>((r) => (contestar = r))));
    void enFila("espacios", toque("espacios 4", true));
    const ultimo = enFila("tiempo_sala", toque("sala 135", true));
    await Promise.resolve();
    // Espera a que se conteste la tarjeta.
    expect(pasos).toEqual(["espacios 3"]);
    contestar(false);
    await ultimo;
    expect(pasos).toEqual(["espacios 3", "sala 135"]);
    // Un toque de después parte de lo que ya se ve: sí se manda.
    await enFila("espacios", toque("espacios 5", true));
    expect(pasos).toEqual(["espacios 3", "sala 135", "espacios 5"]);
  });

  it("un toque que falla no detiene a los demás", async () => {
    const enFila = toquesEnFila();
    let llego = false;
    enFila("vpo", () => Promise.reject(new Error("sin red"))).catch(() => undefined);
    await enFila("vpa", async () => (llego = true));
    expect(llego).toBe(true);
  });
});
