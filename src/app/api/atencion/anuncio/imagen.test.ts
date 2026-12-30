import { describe, expect, it } from "vitest";
import { cuerpoHasta } from "./imagen";

const cuerpo = (...partes: number[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      partes.forEach((n) => c.enqueue(new Uint8Array(n).fill(n)));
      c.close();
    },
  });

describe("cuerpoHasta", () => {
  it("junta lo que mandan, y se detiene al pasar del tope", async () => {
    expect([...(await cuerpoHasta(cuerpo(1, 2), 3))!]).toEqual([1, 2, 2]);
    expect(await cuerpoHasta(cuerpo(1, 2, 3), 3)).toBeNull();
    expect((await cuerpoHasta(null, 3))!.length).toBe(0);
  });
});
