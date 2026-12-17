import { describe, expect, it } from "vitest";
import {
  camasEnLinea,
  fraccionDeGuardia,
  marcasDeGuardia,
  ocupacionCompacta,
  pestanaInicial,
  sucesosEnLaRegla,
} from "./tablero";

const DESDE = "2026-12-16T13:00:00.000Z"; // 07:00 en el servicio de prueba
const HASTA = "2026-12-17T13:00:00.000Z";

describe("avance de la guardia", () => {
  it("va de 0 a 1 entre las 07:00 y las 07:00 siguientes", () => {
    expect(fraccionDeGuardia(DESDE, HASTA, DESDE)).toBe(0);
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-17T01:00:00.000Z")).toBe(0.5);
    expect(fraccionDeGuardia(DESDE, HASTA, HASTA)).toBe(1);
  });
  it("no se sale de la regla antes ni después", () => {
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-16T10:00:00.000Z")).toBe(0);
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-18T10:00:00.000Z")).toBe(1);
  });
  it("sin fin válido, la guardia dura 24 h; sin instante, 0", () => {
    expect(fraccionDeGuardia(DESDE, "", "2026-12-16T19:00:00.000Z")).toBe(0.25);
    expect(fraccionDeGuardia(DESDE, HASTA, "no")).toBe(0);
  });
});

describe("marcas de la regla", () => {
  it("cinco marcas cada 6 h", () => {
    const m = marcasDeGuardia(DESDE, HASTA);
    expect(m.map((x) => x.fraccion)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(m[1].iso).toBe("2026-12-16T19:00:00.000Z");
    expect(m[4].iso).toBe(HASTA);
  });
});

describe("sucesos sobre la regla", () => {
  it("solo los de la guardia que ya ocurrieron, en orden", () => {
    const s = sucesosEnLaRegla(
      [
        { en: "2026-12-16T19:00:00.000Z", id: "b" },
        { en: "2026-12-16T14:00:00.000Z", id: "a" },
        { en: "2026-12-16T12:00:00.000Z", id: "antes" },
        { en: "2026-12-17T03:00:00.000Z", id: "despues-de-la-lectura" },
      ],
      DESDE,
      HASTA,
      "2026-12-16T20:00:00.000Z",
    );
    expect(s.map((x) => x.id)).toEqual(["a", "b"]);
    expect(s[1].fraccion).toBe(0.25);
  });
});

describe("pestaña de Quirófano al entrar", () => {
  const p = (rojo: boolean, vacia: boolean) => ({ rojo, vacia });
  it("la primera con algo urgente", () => {
    expect(
      pestanaInicial([
        { clave: "manana", ...p(false, false) },
        { clave: "programados", ...p(false, false) },
        { clave: "listos", ...p(true, false) },
        { clave: "les-falta", ...p(true, false) },
      ]),
    ).toBe("listos");
  });
  it("sin urgencias, la primera que tiene algo", () => {
    expect(
      pestanaInicial([
        { clave: "manana", ...p(false, true) },
        { clave: "programados", ...p(false, false) },
        { clave: "listos", ...p(false, false) },
        { clave: "les-falta", ...p(false, true) },
      ]),
    ).toBe("programados");
  });
  it("todas vacías: Mañana", () => {
    expect(pestanaInicial([{ clave: "listos", ...p(false, true) }])).toBe("listos");
    expect(pestanaInicial([])).toBe("manana");
  });
});

describe("camas en una línea", () => {
  it("corta con «y N más»", () => {
    expect(camasEnLinea(["312", "322"])).toBe("312 · 322");
    expect(camasEnLinea(["1", "2", "3", "4", "5", null], 4)).toBe("1 · 2 · 3 · 4 y 2 más");
    expect(camasEnLinea([null])).toBe("s/c");
  });
});

describe("ocupación compacta", () => {
  it("porcentaje de la base y carga/camas", () => {
    expect(ocupacionCompacta({ carga: 33, camas: 30, porcentaje: 110 })).toEqual({
      porcentaje: 110,
      detalle: "33/30",
    });
  });
  it("sin porcentaje de la base, se calcula", () => {
    expect(ocupacionCompacta({ carga: 3, camas: 30, porcentaje: null }).porcentaje).toBe(10);
  });
  it("sin camas, solo pacientes", () => {
    expect(ocupacionCompacta({ carga: 1, camas: null, porcentaje: null })).toEqual({
      porcentaje: null,
      detalle: "paciente",
    });
  });
});
