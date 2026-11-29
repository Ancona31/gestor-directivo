import { afterEach, describe, expect, it, vi } from "vitest";
import { avanzarPorcentaje, descargarConProgreso, Preparacion, TOPE_ESTIMADO } from "./preparacion";

afterEach(() => vi.unstubAllGlobals());

/** Respuesta que entrega su cuerpo en pedazos. */
function respuestaEnPedazos(total: number, pedazo: number): Response {
  let enviados = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(c) {
        if (enviados >= total) return c.close();
        const n = Math.min(pedazo, total - enviados);
        enviados += n;
        c.enqueue(new Uint8Array(n));
      },
    }),
  );
}

describe("porcentaje mostrado", () => {
  it("sigue el avance real y nunca retrocede", () => {
    expect(avanzarPorcentaje(0, 0.3, 0, false)).toBe(30);
    expect(avanzarPorcentaje(30, 0.2, 0, false)).toBe(30);
  });

  it("si el real no se mueve, avanza estimado sin pasar del tope ni llegar a 100", () => {
    let v = 85;
    for (let i = 0; i < 200; i++) v = avanzarPorcentaje(v, 0.85, 2000, false);
    expect(v).toBe(TOPE_ESTIMADO);
    expect(avanzarPorcentaje(50, 0.5, 1600, false)).toBeGreaterThan(50);
    expect(avanzarPorcentaje(50, 0.5, 500, false)).toBe(50);
    expect(avanzarPorcentaje(90, 1, 0, false)).toBe(TOPE_ESTIMADO);
  });

  it("100 solo cuando está listo", () => {
    expect(avanzarPorcentaje(40, 0.4, 0, true)).toBe(100);
  });
});

describe("descarga con progreso", () => {
  it("cuenta bytes reales de cada archivo y avisa que hay descarga", async () => {
    vi.stubGlobal("caches", undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (ruta: string) => respuestaEnPedazos(ruta.endsWith("a") ? 1000 : 3000, 250)),
    );
    const avances: number[] = [];
    let anunciada = false;
    const [a, b] = await descargarConProgreso(
      [
        { ruta: "/ocr/a", bytes: 1000 },
        { ruta: "/ocr/b", bytes: 3000 },
      ],
      (f, descargando) => {
        avances.push(f);
        anunciada ||= descargando;
      },
    );
    expect(a.byteLength).toBe(1000);
    expect(b.byteLength).toBe(3000);
    expect(anunciada).toBe(true);
    expect(avances.at(-1)).toBe(1);
    expect(avances.length).toBeGreaterThan(10);
    for (let i = 1; i < avances.length; i++)
      expect(avances[i]).toBeGreaterThanOrEqual(avances[i - 1]);
  });

  it("si falla, la preparación queda en error y el siguiente intento vuelve a empezar", async () => {
    let intentos = 0;
    const prep = new Preparacion<string>(async () => {
      intentos++;
      if (intentos === 1) throw new Error("sin red");
      return "motor";
    });
    const estados: string[] = [];
    prep.suscribir((e) => estados.push(e.fase));
    await expect(prep.obtener()).rejects.toThrow("sin red");
    expect(prep.estado.fase).toBe("error");
    await expect(prep.obtener()).resolves.toBe("motor");
    expect(prep.estado.fase).toBe("lista");
    expect(estados).toEqual(["preparando", "error", "preparando", "lista"]);
  });
});
