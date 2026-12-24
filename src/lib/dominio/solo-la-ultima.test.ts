import { describe, expect, it, vi } from "vitest";
import { soloLaUltima } from "./solo-la-ultima";

/** Un servidor de mentira: cada búsqueda contesta cuando se le dice. */
function servidor(cancelable: boolean) {
  const pedidas: string[] = [];
  const contestar = new Map<string, (r: string | Error) => void>();
  const buscar = (texto: string, senal: AbortSignal) =>
    new Promise<string>((ok, mal) => {
      pedidas.push(texto);
      contestar.set(texto, (r) => (r instanceof Error ? mal(r) : ok(r)));
      if (cancelable)
        senal.addEventListener("abort", () => mal(new DOMException("", "AbortError")));
    });
  return { pedidas, contestar, buscar };
}
const respirar = () => new Promise((r) => setTimeout(r));

describe("soloLaUltima", () => {
  it("una acción (no se cancela): espera a la que va y después sale solo la última", async () => {
    const s = servidor(false);
    const llegar = vi.fn();
    const b = soloLaUltima(s.buscar, llegar, vi.fn());
    for (const t of ["fra", "frac", "fract", "fractura"]) b.pedir(t);
    expect(s.pedidas).toEqual(["fra"]);
    s.contestar.get("fra")!("viejo");
    await respirar();
    expect(s.pedidas).toEqual(["fra", "fractura"]);
    s.contestar.get("fractura")!("nuevo");
    await respirar();
    // Lo viejo llega con su propio texto: nunca pasa por respuesta de lo nuevo.
    expect(llegar.mock.calls).toEqual([
      ["fra", "viejo"],
      ["fractura", "nuevo"],
    ]);
  });

  it("una ruta (se cancela): la última sale de inmediato y lo cancelado no es un fallo", async () => {
    const s = servidor(true);
    const llegar = vi.fn();
    const fallar = vi.fn();
    const b = soloLaUltima(s.buscar, llegar, fallar);
    b.pedir("fra");
    b.pedir("fractura");
    await respirar();
    expect(s.pedidas).toEqual(["fra", "fractura"]);
    s.contestar.get("fractura")!("nuevo");
    await respirar();
    expect(llegar.mock.calls).toEqual([["fractura", "nuevo"]]);
    expect(fallar).not.toHaveBeenCalled();
  });

  it("si falla lo dice con su texto y la siguiente búsqueda sale normal", async () => {
    const s = servidor(true);
    const llegar = vi.fn();
    const fallar = vi.fn();
    const b = soloLaUltima(s.buscar, llegar, fallar);
    b.pedir("femur");
    s.contestar.get("femur")!(new Error("sin red"));
    await respirar();
    expect(fallar).toHaveBeenCalledWith("femur", expect.any(Error));
    b.pedir("tibia");
    s.contestar.get("tibia")!("ok");
    await respirar();
    expect(llegar).toHaveBeenCalledWith("tibia", "ok");
  });

  it("soltar olvida lo que esperaba turno", async () => {
    const s = servidor(false);
    const b = soloLaUltima(s.buscar, vi.fn(), vi.fn());
    b.pedir("fra");
    b.pedir("frac");
    b.soltar();
    s.contestar.get("fra")!("viejo");
    await respirar();
    expect(s.pedidas).toEqual(["fra"]);
  });
});
