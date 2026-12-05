import { describe, expect, it } from "vitest";
import { haceCuantoYa, leerDetalleYaHecho, mensajeYaHecho, yaHechoDeHint } from "./ya-hecho";

const AHORA = Date.parse("2026-12-04T15:00:00Z");
const hace = (s: number) => new Date(AHORA - s * 1000).toISOString();

describe("candado contra el doble trabajo (0591)", () => {
  it("reconoce el hint de la base", () => {
    expect(yaHechoDeHint("ya_cerrado")).toBe("cerrado");
    expect(yaHechoDeHint("ya_avanzado")).toBe("avanzado");
    expect(yaHechoDeHint("cama_ocupada")).toBeNull();
    expect(yaHechoDeHint(undefined)).toBeNull();
  });

  it("dice cuánto pasó sin zona horaria", () => {
    expect(haceCuantoYa(hace(20), AHORA)).toBe("hace un momento");
    expect(haceCuantoYa(hace(130), AHORA)).toBe("hace 2 min");
    expect(haceCuantoYa(hace(3 * 3600 + 5), AHORA)).toBe("hace 3 h");
    expect(haceCuantoYa(hace(30 * 3600), AHORA)).toBe("hace 1 día");
    expect(haceCuantoYa(hace(3 * 86400), AHORA)).toBe("hace 3 días");
    // Reloj del aparato adelantado: nunca «hace -1 min».
    expect(haceCuantoYa(hace(-90), AHORA)).toBe("hace un momento");
  });

  it("arma el aviso corto con quién y cuándo", () => {
    const d = leerDetalleYaHecho(
      JSON.stringify({
        ya: "cerrado",
        por: { id: "x", nombre: "Dra. Lucía Cámara Peniche", tipo: "medico_base", grado: null },
        en: hace(125),
      }),
    );
    expect(d && mensajeYaHecho(d, AHORA)).toBe("Ya lo cerró Dra. Cámara · hace 2 min");
    const r = leerDetalleYaHecho(
      JSON.stringify({
        ya: "impresa",
        por: { id: "y", nombre: "Luis Felipe Tun Cauich", tipo: "residente", grado: "R2" },
        en: hace(5),
      }),
    );
    expect(r && mensajeYaHecho(r, AHORA)).toBe("Ya la imprimió R2 Tun · hace un momento");
  });

  it("cubre no aplica, anulado, entregada y lo que cerró el sistema", () => {
    const de = (ya: string, por: unknown = null) =>
      mensajeYaHecho(leerDetalleYaHecho(JSON.stringify({ ya, por, en: hace(600) }))!, AHORA);
    const p = { nombre: "Dr. Ernesto Baeza Novelo", tipo: "jefe", grado: null };
    expect(de("no_aplica", p)).toBe("Ya lo cerró Dr. Baeza: no aplica · hace 10 min");
    expect(de("anulado", p)).toBe("Ya lo anuló Dr. Baeza · hace 10 min");
    expect(de("sin_imprimir", p)).toBe("Ya la entregó Dr. Baeza · hace 10 min");
    expect(de("cerrado")).toBe("Ya se cerró · hace 10 min");
  });

  it("no se fía de un detail raro", () => {
    expect(leerDetalleYaHecho(null)).toBeNull();
    expect(leerDetalleYaHecho("no es json")).toBeNull();
    expect(leerDetalleYaHecho(JSON.stringify({ ya: "borrado" }))).toBeNull();
    expect(leerDetalleYaHecho("[1]")).toBeNull();
    const sinFecha = leerDetalleYaHecho(
      JSON.stringify({ ya: "cerrado", por: { nombre: " " }, en: "x" }),
    );
    expect(sinFecha).toEqual({ ya: "cerrado", por: null, en: null });
    expect(mensajeYaHecho(sinFecha!, AHORA)).toBe("Ya se cerró");
  });
});
