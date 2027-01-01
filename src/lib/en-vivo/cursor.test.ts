import { describe, expect, it } from "vitest";
import { cubre, incluye, leerAvisoDeCambios, leerDesde, paraPreguntar } from "./cursor";

const SELLO = "0123456789abcdef";
const ID = "0b0e0a0c-0000-4000-8000-000000000001";
const c = (foto: string, sello = SELLO) => `${sello}.${foto}`;

describe("lo que ya está en lo leído", () => {
  it("lo terminado sí; lo abierto al leer y lo de después, no", () => {
    const cursor = c("10:15:10,13");
    expect(["9", "11", "14"].map((tx) => incluye(cursor, tx))).toEqual([true, true, true]);
    expect(["10", "13", "15", "100"].map((tx) => incluye(cursor, tx))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
  it("con números que no caben en un `number`", () => {
    expect(incluye(c("9007199254740993:9007199254740993:"), "9007199254740992")).toBe(true);
    expect(incluye(c("9007199254740993:9007199254740993:"), "9007199254740993")).toBe(false);
    expect(incluye(c("99:100:"), "99")).toBe(true);
  });
  it("sin cursor, o con uno que no se entiende: no", () => {
    expect(incluye(null, "1")).toBe(false);
    expect(incluye("x", "1")).toBe(false);
  });
});

describe("una lectura cubre a otra", () => {
  it("más nueva, y lo que dejó abierto también lo estaba antes", () => {
    expect(cubre(c("12:20:"), c("10:15:10"))).toBe(true);
    expect(cubre(c("10:20:10,17"), c("10:15:10"))).toBe(true);
    expect(cubre(c("10:15:10"), c("10:15:10"))).toBe(true);
  });
  it("más vieja, o con algo abierto que antes ya se veía: no", () => {
    expect(cubre(c("10:14:"), c("10:15:"))).toBe(false);
    expect(cubre(c("12:20:12"), c("10:15:10"))).toBe(false);
  });
  it("de otra época o de otra persona no se comparan; sin nada antes, sí", () => {
    expect(cubre(c("12:20:"), c("10:15:", "f".repeat(16)))).toBe(false);
    expect(cubre(c("12:20:"), null)).toBe(true);
    expect(cubre(null, c("10:15:"))).toBe(false);
  });
});

describe("lo que llega de la base, sin fiarse de su forma", () => {
  it("la respuesta", () => {
    const cursor = c("1:2:");
    expect(leerDesde({ acceso: false })).toEqual({ acceso: false });
    expect(
      leerDesde({
        acceso: true,
        cursor,
        completa: false,
        cambios: [
          { clase: "paciente", sujeto: ID, nombre: "x" },
          { clase: "guardia" },
          { clase: "sala", sujeto: ID, dia: "2027-01-02" },
        ],
      }),
    ).toEqual({
      acceso: true,
      cursor,
      cambios: [
        { clase: "paciente", sujeto: ID, dia: null },
        { clase: "guardia", sujeto: null, dia: null },
        { clase: "sala", sujeto: ID, dia: "2027-01-02" },
      ],
    });
    expect(leerDesde({ acceso: true, cursor, completa: true, cambios: [] })).toMatchObject({
      cambios: "todo",
    });
    for (const x of [null, [], "x", {}, { acceso: true }, { acceso: true, cursor: "x" }])
      expect(leerDesde(x)).toBeNull();
  });
  it("si algo no se entiende, vale por todo", () => {
    for (const malo of [
      { clase: "nueva" },
      { clase: "paciente", sujeto: "x" },
      { clase: "sala", dia: 3 },
    ])
      expect(leerAvisoDeCambios({ tx: "5", completa: false, cambios: [malo] }).cambios).toBe(
        "todo",
      );
    expect(leerAvisoDeCambios({ tx: "5", completa: false })).toEqual({
      tx: "5",
      por: null,
      cambios: "todo",
    });
    for (const x of [null, "x", { tx: 5 }, { tx: "05" }, { tx: "-1" }])
      expect(leerAvisoDeCambios(x).tx).toBeNull();
  });
  it("un cursor que no cabe en la dirección pide todo", () => {
    expect(paraPreguntar(c("1:2:"))).toBe(c("1:2:"));
    expect(paraPreguntar(null)).toBeNull();
    expect(paraPreguntar("x")).toBeNull();
    expect(paraPreguntar(c(`1:9999:${Array(1_000).fill("1234").join(",")}`))).toBeNull();
  });
});
