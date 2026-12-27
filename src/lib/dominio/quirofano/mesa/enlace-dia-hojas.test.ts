import { describe, expect, it } from "vitest";
import { repartirEnHojas, type SalaMedida } from "./enlace-dia-hojas";

const sala = (...turnos: number[][]): SalaMedida => ({
  nombre: 20,
  turnos: turnos.map((filas) => ({ celda: 40, filas })),
});
/** «sala.turno desde-hasta», con «N» si lleva el nombre y «…» si continúa. */
const leer = (salas: SalaMedida[], alto: number) =>
  repartirEnHojas(salas, alto).map((h) =>
    h.map(
      (t) =>
        `${t.sala}.${t.turno} ${t.desde}-${t.hasta}${t.nombra ? " N" : ""}${t.sigue ? "…" : ""}`,
    ),
  );

describe("las hojas de la programación pública", () => {
  it("el nombre de la sala va una vez, con sus turnos debajo", () => {
    expect(leer([sala([50, 50], [50]), sala([50])], 500)).toEqual([
      ["0.0 0-2 N", "0.1 0-1", "1.0 0-1 N"],
    ]);
  });

  it("una sala que cabe completa no se parte: pasa entera a la otra hoja", () => {
    expect(leer([sala([100, 100]), sala([100], [100])], 300)).toEqual([
      ["0.0 0-2 N"],
      ["1.0 0-1 N", "1.1 0-1"],
    ]);
  });

  it("si no cabe en una hoja, sigue en la otra y repite su nombre", () => {
    expect(leer([sala([100, 100, 100, 100], [100])], 250)).toEqual([
      ["0.0 0-2 N"],
      ["0.0 2-4 N…"],
      ["0.1 0-1 N…"],
    ]);
  });

  it("lo que mide la celda de la izquierda también cuenta", () => {
    // Dos cirugías de 10 no llenan la celda: 20 del nombre y 40 del turno.
    expect(leer([sala([10, 10]), sala([10])], 119)).toEqual([["0.0 0-2 N"], ["1.0 0-1 N"]]);
    expect(leer([sala([10, 10]), sala([10])], 120)).toEqual([["0.0 0-2 N", "1.0 0-1 N"]]);
  });

  it("una más alta que la hoja va sola, y sin cirugías queda una hoja", () => {
    expect(leer([sala([10, 900, 10])], 300)).toEqual([
      ["0.0 0-1 N"],
      ["0.0 1-2 N…"],
      ["0.0 2-3 N…"],
    ]);
    expect(leer([], 300)).toEqual([[]]);
  });

  it("nunca pierde ni repite una cirugía", () => {
    const salas = Array.from({ length: 9 }, (_, i) =>
      sala(
        Array.from({ length: (i * 5) % 11 || 1 }, (_, n) => 30 + ((n * 17) % 60)),
        Array.from({ length: (i * 3) % 5 || 1 }, (_, n) => 45 + ((n * 13) % 40)),
      ),
    );
    for (const alto of [150, 333, 620]) {
      const trozos = repartirEnHojas(salas, alto).flat();
      salas.forEach((s, i) =>
        s.turnos.forEach((t, j) => {
          const suyos = trozos.filter((x) => x.sala === i && x.turno === j);
          expect(
            suyos.flatMap((x) => Array.from({ length: x.hasta - x.desde }, (_, n) => x.desde + n)),
          ).toEqual(t.filas.map((_, n) => n));
        }),
      );
    }
  });
});
